/**
 * session —— DSH 会话蒸馏入口。
 *
 * 扫描 <sessionsDir>/<workspace>/<session>/session.v4.jsonl.zstd：
 *   sessions()    只解每条文件的头几 KB 拿 session header（快）。
 *   transcript()  全量解压 → 浓缩摘要（user/assistant 文本、tool 名+参数
 *                 截断、tool 报错），封顶 maxChars，作为蒸馏输入。
 *
 * zstd 解压链（Windows 修复版，issue #1）：
 *   1. node:zlib 原生 createZstdDecompress（Node ≥22.15，零外部依赖）
 *   2. PATH 上的 zstd CLI（spawn）
 *   3. 都没有 → decompressorKind()=none，sessions 动作必须显式 warning，
 *      绝不静默返空（beta.1 在 Windows 的全部会话静默跳过事故）。
 * 扫描健康度由 lastScanHealth() 暴露：文件数/头解析成功/zstd 失败计数。
 */
import { spawn } from 'node:child_process';
import { open as fsOpen, readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import * as nodeZlib from 'node:zlib';
// 命名空间引用：Node <22.15 无此导出，直接命名导入会在加载期崩掉整个插件
const createZstdDecompress = nodeZlib.createZstdDecompress;
const zstdDecompressSync = nodeZlib.zstdDecompressSync;
// ---------- 多帧 zstd 支持（Windows 修复版核心，issue #1 追加发现） ----------
// DSH 会话日志是多帧串联 zstd：每次 flush 一个独立帧。node:zlib 的流式解压到第一帧
// 末尾就 end——必须自己走帧表逐帧 zstdDecompressSync 拼接。帧格式：
//   magic(4) FHD(1) [windowDesc(1)] [dictID(0/1/2/4)] [FCS(0/1/2/4/8)] block*(3字节头+内容) [checksum(4)]
const ZSTD_MAGIC = Buffer.from([0x28, 0xB5, 0x2F, 0xFD]);
/** 返回 off 处帧的总字节长；数据不完整或魔数不对返回 -1 */
function zstdFrameLen(buf, off) {
    if (buf.length - off < 6)
        return -1;
    for (let i = 0; i < 4; i++)
        if (buf[off + i] !== ZSTD_MAGIC[i])
            return -1;
    const fhd = buf[off + 4];
    const fcsFlag = fhd >>> 6, single = (fhd & 0x20) !== 0, checksum = (fhd & 0x04) !== 0, dictFlag = fhd & 0x03;
    let pos = off + 5;
    if (!single)
        pos += 1;
    pos += [0, 1, 2, 4][dictFlag];
    const fcsBytes = fcsFlag === 0 ? (single ? 1 : 0) : fcsFlag === 1 ? 2 : fcsFlag === 2 ? 4 : 8;
    pos += fcsBytes;
    if (pos + 3 > buf.length)
        return -1;
    let last = false, guard = 0;
    while (!last) {
        if (pos + 3 > buf.length)
            return -1;
        const bh = buf[pos] | (buf[pos + 1] << 8) | (buf[pos + 2] << 16);
        last = (bh & 1) !== 0;
        const btype = (bh >>> 1) & 3, bsize = bh >>> 3;
        pos += 3;
        pos += btype === 1 ? 1 : bsize;
        if (++guard > 200000)
            return -1;
    }
    if (checksum)
        pos += 4;
    if (pos > buf.length)
        return -1;
    return pos - off;
}
/** 逐帧解压整个 zstd buffer（帧串联感知的 zstd -dc 等价物） */
export function decompressZstdBuffer(buf) {
    if (typeof zstdDecompressSync !== 'function')
        throw new Error('node:zlib zstd unavailable');
    const parts = [];
    let off = 0;
    while (off < buf.length) {
        if (buf.length - off < 4)
            break;
        const len = zstdFrameLen(buf, off);
        if (len <= 0)
            break;
        parts.push(zstdDecompressSync(buf.subarray(off, off + len)));
        off += len;
    }
    return parts.length === 1 ? parts[0] : Buffer.concat(parts);
}
import { expandHome } from './repo.js';
const HEADER_BYTES = 4096;
let probeCache;
/** 探测可用的 zstd 解压链，结果缓存（node-zlib 是编译进运行时的，恒可用即返回） */
export async function decompressorKind() {
    if (probeCache !== undefined)
        return probeCache;
    if (typeof createZstdDecompress === 'function') {
        probeCache = 'node-zlib';
        return probeCache;
    }
    probeCache = await new Promise((resolve) => {
        try {
            const child = spawn('zstd', ['--version'], { stdio: ['ignore', 'ignore', 'ignore'], windowsHide: true });
            child.on('close', (code) => resolve(code === 0 ? 'zstd-cli' : 'none'));
            child.on('error', () => resolve('none'));
            setTimeout(() => { try {
                child.kill();
            }
            catch { } ; resolve('none'); }, 3000);
        }
        catch {
            resolve('none');
        }
    });
    return probeCache;
}
let health = { filesSeen: 0, headersOk: 0, zstdNeeded: 0, zstdFailed: 0 };
export function lastScanHealth() { return { ...health }; }
/** 读 zstd 文件的帧 0（header 帧）解压内容——DSH 写入器约定首帧恰为 header 一行，
 *  只需读文件头几十~几百字节，无需全量解压。优先原生逐帧解压，回退 zstd CLI。 */
async function zstdHead(file, bytes) {
    if (typeof zstdDecompressSync === 'function') {
        try {
            const fh = await fsOpen(file, 'r');
            try {
                // 帧 0 压缩后通常 <1KB；先读 8KB，不够（巨型 cwd 头）再倍增
                for (const cap of [8192, 65536, 1048576]) {
                    const buf = Buffer.alloc(cap);
                    const { bytesRead } = await fh.read(buf, 0, cap, 0);
                    const slice = buf.subarray(0, bytesRead);
                    const len = zstdFrameLen(slice, 0);
                    if (len > 0) {
                        const frame0 = zstdDecompressSync(slice.subarray(0, len));
                        return frame0.toString('utf8').slice(0, Math.max(bytes, HEADER_BYTES));
                    }
                    if (bytesRead < cap)
                        break; // 文件就这么大还解不出 → 坏文件，放弃
                }
                return '';
            }
            finally {
                await fh.close();
            }
        }
        catch {
            return '';
        }
    }
    // zstd CLI 回退（Node <22.15）
    return new Promise((resolve) => {
        let buf = '';
        let child;
        try {
            child = spawn('zstd', ['-dc', file], { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true });
        }
        catch {
            resolve('');
            return;
        }
        const done = (s2) => { try {
            child.kill();
        }
        catch { } ; resolve(s2); };
        if (child.stdout === null) {
            resolve('');
            return;
        }
        child.stdout.on('data', (chunk) => {
            buf += chunk.toString('utf8');
            if (buf.indexOf('\n') !== -1 || buf.length >= bytes)
                done(buf);
        });
        child.on('error', () => done(buf));
        child.on('close', () => done(buf));
        setTimeout(() => done(buf), 8000);
    });
}
/** 纯 Node 读文件头 bytes——替代 head -c（Windows 没有该命令） */
async function plainHead(file, bytes) {
    try {
        const fh = await fsOpen(file, 'r');
        try {
            const buf = Buffer.alloc(bytes);
            const { bytesRead } = await fh.read(buf, 0, bytes, 0);
            return buf.subarray(0, bytesRead).toString('utf8');
        }
        finally {
            await fh.close();
        }
    }
    catch {
        return '';
    }
}
async function readHeader(file) {
    const isZstd = file.endsWith('.zstd');
    const raw = isZstd ? await zstdHead(file, HEADER_BYTES) : await plainHead(file, HEADER_BYTES);
    const firstLine = raw.split('\n', 1)[0];
    try {
        const d = JSON.parse(firstLine);
        return d.type === 'session' ? d : null;
    }
    catch {
        return null;
    }
}
export async function listSessions(sessionsDir, limit) {
    const root = expandHome(sessionsDir);
    const out = [];
    health = { filesSeen: 0, headersOk: 0, zstdNeeded: 0, zstdFailed: 0 };
    let workspaces = [];
    try {
        workspaces = await readdir(root);
    }
    catch {
        return out;
    }
    for (const ws of workspaces) {
        let sdirs = [];
        try {
            sdirs = await readdir(path.join(root, ws));
        }
        catch {
            continue;
        }
        for (const sd of sdirs) {
            for (const fn of ['session.v4.jsonl.zstd', 'session.v4.jsonl']) {
                const fp = path.join(root, ws, sd, fn);
                try {
                    const st = await stat(fp);
                    if (!st.isFile())
                        continue;
                    health.filesSeen++;
                    if (fn.endsWith('.zstd'))
                        health.zstdNeeded++;
                    const h = await readHeader(fp);
                    if (h === null) {
                        if (fn.endsWith('.zstd'))
                            health.zstdFailed++;
                        break;
                    }
                    health.headersOk++;
                    out.push({
                        id: String(h.id ?? sd), file: fp,
                        createdAt: Number(h.createdAt ?? st.mtimeMs),
                        cwd: String(h.cwd ?? ''), agentPreset: String(h.agentPreset ?? ''),
                        origin: String(h.origin ?? ''), bytes: st.size,
                    });
                    break;
                }
                catch { /* 文件不存在就试下一个名 */ }
            }
        }
    }
    out.sort((a, b) => b.createdAt - a.createdAt);
    return out.slice(0, Math.max(1, limit));
}
function trunc(s, n) {
    const t = s.replace(/\s+/g, ' ').trim();
    return t.length <= n ? t : t.slice(0, n) + '…';
}
function partsText(parts) {
    if (!Array.isArray(parts))
        return '';
    return parts
        .filter(p => p && p.type === 'text' && typeof p.text === 'string')
        .map(p => p.text).join('\n');
}
/** 读出会话日志全部行：.zstd 逐帧整解压（原生）或 CLI 回退；普通文件直读。
 *  大文件内存峰值 ≈ 解压后大小——distill 是低频操作，可接受；扫描路径不吃这个成本。 */
export async function readSessionLines(file) {
    if (file.endsWith('.zstd') && typeof zstdDecompressSync === 'function') {
        const compressed = await readFile(file);
        return decompressZstdBuffer(compressed).toString('utf8').split('\n');
    }
    if (file.endsWith('.zstd')) {
        // zstd CLI 回退（Node <22.15）——CLI 原生支持多帧串联
        const out = await new Promise((resolve, reject) => {
            let child;
            try {
                child = spawn('zstd', ['-dc', file], { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true });
            }
            catch (e) {
                reject(e);
                return;
            }
            if (child.stdout === null) {
                reject(new Error('zstd spawn stdout null'));
                return;
            }
            const chunks = [];
            child.stdout.on('data', (c) => chunks.push(c));
            child.on('error', reject);
            child.on('close', () => resolve(Buffer.concat(chunks).toString('utf8')));
            setTimeout(() => { try {
                child.kill();
            }
            catch { } }, 120000);
        });
        return out.split('\n');
    }
    return (await readFile(file, 'utf8')).split('\n');
}
export async function transcript(file, maxChars) {
    const lines = [];
    let events = 0, truncated = false, pluginFiltered = 0;
    const sessionLines = await readSessionLines(file);
    for (const line of sessionLines) {
        let d;
        try {
            d = JSON.parse(line);
        }
        catch {
            continue;
        }
        const type = String(d.type ?? '');
        const data = (d.data ?? {});
        let row = '';
        if (type === 'user/message') {
            // 插件注入消息不进蒸馏输入（beta.22 顾问修正①）：召回指针/反思提醒是
            // 元流程指引不是会话内容——污染根因是它们原样喂给沉淀模型被抄进技能正文。
            // stripLoreskillBoilerplate 只是兜底，这里堵输入端。
            const srcKind = String((data.source ?? {}).kind ?? '');
            // 机器注入的上下文类消息同样不是会话内容（beta.29）：原生投影后 skill-catalog
            // 会带全量技能正文进会话，不过滤会把蒸馏输入淹没。user/schedule/goal/agent-message 保留。
            const MACHINE_KINDS = new Set(['skill-catalog', 'runtime-context', 'time-context', 'dsh-mnemon', 'ptc-mode', 'compact-checkpoint', 'tool-jobs', 'subagent-settled', 'user-approval', 'model-selection']);
            if (srcKind === 'plugin' || srcKind.startsWith('plugin:') || MACHINE_KINDS.has(srcKind)) {
                pluginFiltered++;
                continue;
            }
            row = 'USER: ' + trunc(partsText(data.content), 600);
        }
        else if (type === 'assistant/message') {
            const msg = (data.message ?? {});
            const txt = partsText(msg.content);
            const calls = Array.isArray(msg.content)
                ? msg.content.filter(p => p.type === 'tool-call').map(p => String(p.name ?? '?')).join(',')
                : '';
            row = (txt !== '' ? 'ASSISTANT: ' + trunc(txt, 400) + '\n' : '')
                + (calls !== '' ? 'CALLS: ' + calls : '');
            row = row.trimEnd();
        }
        else if (type === 'tool/result') {
            const msg = (data.message ?? {});
            if (msg.isError === true)
                row = 'TOOL-ERR: ' + trunc(partsText(msg.content), 250);
        }
        else if (type === 'turn/end') {
            const reason = (data.reason ?? {});
            row = '— TURN END (' + String(reason.kind ?? '?') + ') —';
        }
        if (row !== '') {
            events++;
            lines.push(row);
        }
    }
    // 头尾采样：长会话纠正/决策多在尾部，纯头部截断会漏——
    // 超预算时保留前 55% + 后 45%，中间以省略标记衔接。
    const full = lines.join('\n');
    if (full.length <= maxChars)
        return { text: full, events, truncated: false, pluginFiltered };
    truncated = true;
    const headBudget = Math.floor(maxChars * 0.55);
    const tailBudget = Math.max(1, maxChars - headBudget - 60);
    const headLines = [];
    let hs = 0;
    for (const row of lines) {
        if (hs + row.length > headBudget)
            break;
        headLines.push(row);
        hs += row.length + 1;
    }
    const tailLines = [];
    let ts = 0;
    for (let i = lines.length - 1; i >= 0; i--) {
        const row = lines[i];
        if (ts + row.length > tailBudget)
            break;
        tailLines.unshift(row);
        ts += row.length + 1;
    }
    const omitted = events - headLines.length - tailLines.length;
    const marker = '[... 省略中段约 ' + Math.max(0, omitted) + ' 条事件 ...]';
    return { text: headLines.join('\n') + '\n' + marker + '\n' + tailLines.join('\n'), events, truncated, pluginFiltered };
}
/** name 可以是完整 id、id 前缀，或 'last' = 最新一条 */
export async function resolveSession(sessionsDir, name) {
    const all = await listSessions(sessionsDir, 200);
    if (name === 'last' || name === '')
        return all[0] ?? null;
    const low = name.toLowerCase();
    // 兼容完整 id、裸 UUID（去 session- 前缀）、前缀三种写法
    const bare = (v) => v.toLowerCase().replace(/^session-/, '');
    const lowBare = bare(name);
    return all.find(s => s.id === name)
        ?? all.find(s => s.id.toLowerCase() === low)
        ?? all.find(s => bare(s.id) === lowBare)
        ?? all.find(s => s.id.toLowerCase().startsWith(low))
        ?? all.find(s => bare(s.id).startsWith(lowBare))
        ?? null;
}
