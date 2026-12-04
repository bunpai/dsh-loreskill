/**
 * usage —— 技能加载计数（v3.1 日志扫描版）。
 *
 * 设计变更（用户 m08971 拍板）：不再用 tools/result 事件钩子——那只能覆盖
 * agent 调 skill 工具一条路径，且依赖宿主钩子链。改为照 dsh-context 的方式
 * 解析会话日志文件（session.v4.jsonl[.zstd]），两条加载路径全覆盖：
 *
 *   agent 路径  type='tool/call' 且 data.name='skill' → arguments.name 计 agentLoads
 *   用户路径    data.source.kind='skill-invocation'    → source.name  计 userLoads
 *
 * 增量扫描：每文件记录 {size, mtimeMs, linesProcessed}——size+mtime 不变直接
 * 跳过；变化则全量重读但只解析 linesProcessed 之后的新行（日志是 append-only）。
 * fork 的会话复制了父会话事件流——用 callId/message-id 全局去重（seen 集，
 * 封顶 20000 FIFO；水印本身防同文件重复，seen 只防跨文件复制）。
 *
 * 产物两个文件（都在 <dshHome>/loreskill/）：
 *   usage.json            技能名 → {count, agentLoads, userLoads, lastLoadedAt}——面板数据源
 *   usage-scan-state.json 扫描状态（机器本地，不分享）
 *
 * 扫描触发：启动一次 + 10 分钟间隔 + 面板读取过期重扫（60s 节流）。
 * 全量首扫在后台跑，逐行 'skill' 子串预筛后 JSON.parse 的行 <5%，代价可接受。
 * 一切异常静默——计数是增强，绝不炸 turn。
 */
import { readdir, readFile, stat, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { dshHome, logEvent } from './log.js';
import { tmpName, renameRetry, expandHome } from './repo.js';
import { readSessionLines } from './session.js';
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
        if (j !== null && typeof j === 'object' && typeof j.files === 'object' && Array.isArray(j.seen))
            return j;
    }
    catch { /* 缺失 → 初始 */ }
    return { version: 1, files: {}, seen: [] };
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
    // agent 路径：tool/call name='skill'，arguments 可能是 JSON 字符串或对象
    if (type === 'tool/call' && data.name === 'skill') {
        let skillName = '';
        const args = data.arguments;
        if (typeof args === 'string') {
            try {
                const parsed = JSON.parse(args);
                skillName = String(parsed?.name ?? '');
            }
            catch { /* 截断的 arguments 流——忽略 */ }
        }
        else if (args !== null && typeof args === 'object') {
            skillName = String(args.name ?? '');
        }
        const callId = String(data.callId ?? '');
        const t = typeof ev.time === 'number' ? ev.time : undefined;
        if (skillName !== '' && callId !== '')
            return { key: 'tc:' + callId, name: skillName, agent: true, ...(t === undefined ? {} : { time: t }) };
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
        if (files.length === 0) {
            lastScanFinishedAt = Date.now();
            return true;
        }
        const state = await readScanState();
        const usage = await readUsage();
        const seenSet = new Set(state.seen);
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
            // 文件被重写缩水（罕见，如搬迁手术）：水印失效——保守起见从当前末尾
            // 重新起水印，宁漏记不重复记（历史计数早已落进 usage.json）。
            const skip = prev !== undefined && prev.linesProcessed <= lines.length ? prev.linesProcessed : 0;
            for (let i = skip; i < lines.length; i++) {
                const line = lines[i];
                // 快路径预筛：绝大多数行（模型输出/工具结果）不含 'skill'
                if (!line.includes('skill'))
                    continue;
                const hit = extractHit(line);
                if (hit === undefined)
                    continue;
                if (seenSet.has(hit.key))
                    continue;
                seenSet.add(hit.key);
                hits++;
                const row = usage[hit.name] ?? { count: 0, agentLoads: 0, userLoads: 0 };
                row.count += 1;
                if (hit.agent)
                    row.agentLoads += 1;
                else
                    row.userLoads += 1;
                // lastLoadedAt 用事件真实时间；乱序/重扫时保留较大者
                const hitAt = hit.time ?? Date.now();
                const prevAt = row.lastLoadedAt !== undefined ? new Date(row.lastLoadedAt).getTime() : 0;
                if (hitAt >= prevAt)
                    row.lastLoadedAt = new Date(hitAt).toISOString();
                usage[hit.name] = row;
            }
            // 水印 = lines.length - 1：split 的尾元素要么是 '\n' 后的空串（追加的新行
            // 会落在那个位置），要么是未写完的半行（下次补完后需重读）——两种情形都
            // 不能进水印。重读靠 seen 集去重，不会双计。
            state.files[fp] = { size: st.size, mtimeMs: st.mtimeMs, linesProcessed: Math.max(0, lines.length - 1) };
        }
        // 清理已消失文件的状态（计数是历史事实，保留）
        for (const fp of Object.keys(state.files)) {
            if (!livePaths.has(fp))
                delete state.files[fp];
        }
        // seen FIFO 封顶
        state.seen = [...seenSet].slice(-20000);
        if (changed > 0) {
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
