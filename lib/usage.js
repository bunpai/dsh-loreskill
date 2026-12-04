/**
 * usage —— 技能加载计数（v3.1 重建模型版）。
 *
 * 解析会话日志文件（session.v4.jsonl[.zstd]），三条加载路径全覆盖：
 *
 *   agent 路径        type='tool/call' 且 data.name='skill' → arguments.name 计 agentLoads
 *   agent 路径（PTC） type='tool/ptc-dispatch' 且 data.name='skill' —— PTC 会话里
 *                     run_code 内嵌套的 tools.skill() 不产生顶层 tool/call，只落
 *                     dispatch 完成事件（subCallId/arguments/isError）；本机实证嵌套
 *                     dispatch 量（3848）甚至超过顶层 tool/call（2543），不补漏大半
 *   用户路径          data.source.kind='skill-invocation' → source.name 计 userLoads
 *
 * 重建模型（为什么不是增量累加）：每文件存 {水印, hits[全部命中清单]}，usage.json
 * 是聚合产物而非累加账本——
 *   1. 解析器升级（PARSER_VERSION bump）时全量重解析也不会双计；
 *   2. fork 复制的会话按 key（callId/subCallId/message-id）聚合时全局去重；
 *   3. 文件被删除其命中自然退出统计（数字=当前磁盘会话日志的真实统计，可解释）。
 * 增量性能：size+mtime 不变的文件整跳（连解压都省）；变化的文件只解析水印后的
 * 新行（append-only），文件缩水则该文件命中清零重扫。
 *
 * 产物两个文件（都在 <dshHome>/loreskill/）：
 *   usage.json            技能名 → {count, agentLoads, userLoads, lastLoadedAt}——面板数据源
 *   usage-scan-state.json 扫描状态（机器本地，不分享）
 *
 * 扫描触发：启动一次 + 10 分钟间隔 + 面板读取过期重扫（60s 节流）。
 * 一切异常静默——计数是增强，绝不炸 turn。
 */
import { readdir, readFile, stat, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { dshHome, logEvent } from './log.js';
import { tmpName, renameRetry, expandHome } from './repo.js';
import { readSessionLines } from './session.js';
/** 解析逻辑变更时 bump——scan-state 版本不匹配即全量重解析（升级路径的关键）。 */
const PARSER_VERSION = 2;
export function usageFile() {
    return path.join(dshHome(), 'loreskill', 'usage.json');
}
function scanStateFile() {
    return path.join(dshHome(), 'loreskill', 'usage-scan-state.json');
}
/** 读 usage.json；缺失/损坏当空表（计数是增强不是关键路径）。 */
export async function readUsage() {
    try {
        const j = JSON.parse(await readFile(usageFile(), 'utf8'));
        if (j !== null && typeof j === 'object' && !Array.isArray(j))
            return j;
    }
    catch { /* 缺失/损坏 → 空 */ }
    return {};
}
async function readScanState() {
    try {
        const j = JSON.parse(await readFile(scanStateFile(), 'utf8'));
        if (j !== null && typeof j === 'object' && typeof j.files === 'object') {
            // 解析器版本不匹配 → 抛弃全部水印与命中，全量重解析
            if (j.version === PARSER_VERSION)
                return j;
        }
    }
    catch { /* 缺失 → 初始 */ }
    return { version: PARSER_VERSION, files: {} };
}
async function atomicWriteJson(file, value) {
    await mkdir(path.dirname(file), { recursive: true });
    const tmp = tmpName(file);
    await writeFile(tmp, JSON.stringify(value, null, 1) + '\n', 'utf8');
    await renameRetry(tmp, file);
}
// ---------- 扫描 ----------
/** 枚举全部会话日志文件：<root>/<ws>/<sess>/session.v*.jsonl[.zstd] */
async function enumerateSessionFiles(root) {
    const out = [];
    let wss = [];
    try {
        wss = await readdir(root);
    }
    catch {
        return out;
    }
    for (const ws of wss) {
        const wsd = path.join(root, ws);
        let sdirs = [];
        try {
            sdirs = await readdir(wsd);
        }
        catch {
            continue;
        }
        for (const sd of sdirs) {
            const sdd = path.join(wsd, sd);
            let files = [];
            try {
                files = await readdir(sdd);
            }
            catch {
                continue;
            }
            for (const f of files) {
                if (/^session\.v\d+\.jsonl(\.zstd)?$/.test(f))
                    out.push(path.join(sdd, f));
            }
        }
    }
    return out;
}
/** arguments 可能是 JSON 字符串或对象——两种情况都容忍。 */
function skillNameFromArgs(args) {
    if (typeof args === 'string') {
        try {
            const parsed = JSON.parse(args);
            return String(parsed?.name ?? '');
        }
        catch {
            return '';
        } // 截断的 arguments 流
    }
    if (args !== null && typeof args === 'object') {
        return String(args.name ?? '');
    }
    return '';
}
/** 从单行事件中提取技能加载命中；非加载事件返回 undefined。
 *  调用方已做 'skill' 子串预筛，但这里仍要忍耐任意畸形行。 */
function extractHit(line) {
    let ev;
    try {
        ev = JSON.parse(line);
    }
    catch {
        return undefined;
    }
    if (ev === null || typeof ev !== 'object')
        return undefined;
    const data = (ev.data ?? {});
    const type = String(ev.type ?? '');
    // agent 路径：tool/call name='skill'
    if (type === 'tool/call' && data.name === 'skill') {
        const skillName = skillNameFromArgs(data.arguments);
        const callId = String(data.callId ?? '');
        const t = typeof ev.time === 'number' ? ev.time : undefined;
        if (skillName !== '' && callId !== '')
            return { key: 'tc:' + callId, name: skillName, agent: true, ...(t === undefined ? {} : { time: t }) };
        return undefined;
    }
    // agent 路径（PTC 嵌套）：dispatch 完成事件带 subCallId/isError——
    // 加载失败（isError）不计；subCallId 全局唯一，天然防 fork 复制双计
    if (type === 'tool/ptc-dispatch' && data.name === 'skill') {
        if (data.isError === true)
            return undefined;
        const skillName = skillNameFromArgs(data.arguments);
        const subCallId = String(data.subCallId ?? '');
        const t = typeof ev.time === 'number' ? ev.time : undefined;
        if (skillName !== '' && subCallId !== '')
            return { key: 'pd:' + subCallId, name: skillName, agent: true, ...(t === undefined ? {} : { time: t }) };
        return undefined;
    }
    // 用户路径：source.kind='skill-invocation'（事件类型不限，取 message id 去重）
    const src = (data.source ?? (data.message ?? {}).source ?? {});
    if (src.kind === 'skill-invocation' && typeof src.name === 'string' && src.name !== '') {
        const msgId = String(data.id ?? (data.message ?? {}).id ?? '');
        const t = typeof ev.time === 'number' ? ev.time : undefined;
        if (msgId !== '')
            return { key: 'si:' + msgId, name: src.name, agent: false, ...(t === undefined ? {} : { time: t }) };
    }
    return undefined;
}
let scanning = false;
let lastScanFinishedAt = 0;
export function usageScanStale() {
    return Date.now() - lastScanFinishedAt > 60000;
}
/** 聚合全部文件的命中清单 → usage 表。跨文件 fork 复制按 key 去重（排序后先到先得，
 *  顺序稳定因此结果确定）。 */
function aggregate(state) {
    const usage = {};
    const seen = new Set();
    for (const fp of Object.keys(state.files).sort()) {
        for (const hit of state.files[fp].hits) {
            if (seen.has(hit.key))
                continue;
            seen.add(hit.key);
            const row = usage[hit.name] ?? { count: 0, agentLoads: 0, userLoads: 0 };
            row.count += 1;
            if (hit.agent)
                row.agentLoads += 1;
            else
                row.userLoads += 1;
            const hitAt = hit.time ?? 0;
            const prevAt = row.lastLoadedAt !== undefined ? new Date(row.lastLoadedAt).getTime() : 0;
            if (hit.time !== undefined && hitAt >= prevAt)
                row.lastLoadedAt = new Date(hitAt).toISOString();
            usage[hit.name] = row;
        }
    }
    return usage;
}
/** 扫描会话日志聚合计数。并发调用自动合并（在进行中直接返回 false）。
 *  返回 true=本轮真扫了。 */
export async function scanUsage(sessionsDir) {
    if (scanning)
        return false;
    scanning = true;
    const started = Date.now();
    try {
        const root = expandHome(sessionsDir);
        const files = await enumerateSessionFiles(root);
        const state = await readScanState();
        const versionFlipped = Object.keys(state.files).length === 0 && files.length > 0;
        let changed = 0;
        let hits = 0;
        const livePaths = new Set(files);
        for (const fp of files) {
            let st;
            try {
                st = await stat(fp);
            }
            catch {
                continue;
            }
            if (!st.isFile())
                continue;
            const prev = state.files[fp];
            if (prev !== undefined && prev.size === st.size && prev.mtimeMs === st.mtimeMs)
                continue;
            changed++;
            let lines;
            try {
                lines = await readSessionLines(fp);
            }
            catch {
                continue;
            }
            // 文件缩水（重写/搬迁手术）：命中清单与水印全部作废，从零重扫该文件
            const shrunk = prev !== undefined && st.size < prev.size;
            const fileHits = shrunk || prev === undefined ? [] : prev.hits;
            const fileKeys = new Set(fileHits.map(h => h.key));
            const skip = shrunk || prev === undefined ? 0 : Math.min(prev.linesProcessed, lines.length);
            for (let i = skip; i < lines.length; i++) {
                const line = lines[i];
                // 快路径预筛：绝大多数行（模型输出/工具结果）不含 'skill'
                if (!line.includes('skill'))
                    continue;
                const hit = extractHit(line);
                if (hit === undefined)
                    continue;
                if (fileKeys.has(hit.key))
                    continue; // 水印边界重读防双计（聚合层还有全局去重）
                fileKeys.add(hit.key);
                fileHits.push(hit);
                hits++;
            }
            // 水印 = lines.length - 1：split 的尾元素要么是 '\n' 后的空串（追加的新行
            // 会落在那个位置），要么是未写完的半行（下次补完后需重读）——两种情形都
            // 不能进水印。重读靠 key 去重，不会双计。
            state.files[fp] = { size: st.size, mtimeMs: st.mtimeMs, linesProcessed: Math.max(0, lines.length - 1), hits: fileHits };
        }
        // 清理已消失文件的状态——其命中随之退出统计（数字=磁盘现况的真实统计）
        let removed = 0;
        for (const fp of Object.keys(state.files)) {
            if (!livePaths.has(fp)) {
                delete state.files[fp];
                removed++;
            }
        }
        if (changed > 0 || removed > 0 || versionFlipped) {
            const usage = aggregate(state);
            await atomicWriteJson(usageFile(), usage);
            await atomicWriteJson(scanStateFile(), state);
            logEvent('info', 'usage.scan', { files: files.length, changed, hits, ms: Date.now() - started });
        }
        lastScanFinishedAt = Date.now();
        return true;
    }
    catch (e) {
        logEvent('warn', 'usage.scan.error', { error: String(e).slice(0, 200) });
        lastScanFinishedAt = Date.now();
        return true;
    }
    finally {
        scanning = false;
    }
}
/** 后台触发一次扫描（若过期且没在扫）——面板读取时调用，fire-and-forget。 */
export function usageScanIfStale(sessionsDir) {
    if (!usageScanStale())
        return;
    void scanUsage(sessionsDir);
}
