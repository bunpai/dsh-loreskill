/**
 * session —— DSH 会话蒸馏入口。
 *
 * 扫描 <sessionsDir>/<workspace>/<session>/session.v4.jsonl.zstd：
 *   sessions()    只解每条文件的头几 KB 拿 session header（快）。
 *   transcript()  全量解压 → 浓缩摘要（user/assistant 文本、tool 名+参数
 *                 截断、tool 报错），封顶 maxChars，作为蒸馏输入。
 * 解调用本机 zstd CLI（macOS 自带/brew），找不到时尝试 python3 -m zstd。
 */
import { execFile, spawn } from 'node:child_process';
import { createReadStream } from 'node:fs';
import { readdir, stat } from 'node:fs/promises';
import { createInterface } from 'node:readline';
import path from 'node:path';
import { expandHome } from './repo.js';
const HEADER_BYTES = 4096;
/** 流式读 zstd 解压输出的前 bytes 字符；拿到即杀子进程，不全量解压 */
function zstdHead(file, bytes) {
    return new Promise((resolve) => {
        const child = spawn('zstd', ['-dc', file], { stdio: ['ignore', 'pipe', 'ignore'] });
        let buf = '';
        const done = (s) => { try {
            child.kill();
        }
        catch { } ; resolve(s); };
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
async function readHeader(file) {
    const raw = file.endsWith('.zstd')
        ? await zstdHead(file, HEADER_BYTES)
        : await new Promise((resolve) => {
            execFile('head', ['-c', String(HEADER_BYTES), file], { maxBuffer: HEADER_BYTES * 2 }, (err, stdout) => resolve(err ? '' : stdout));
        });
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
                    const h = await readHeader(fp);
                    if (h === null)
                        break;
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
export async function transcript(file, maxChars) {
    const lines = [];
    let events = 0, truncated = false, size = 0;
    const stream = file.endsWith('.zstd')
        ? spawn('zstd', ['-dc', file], { stdio: ['ignore', 'pipe', 'ignore'] }).stdout
        : createReadStream(file, 'utf8');
    if (stream === null)
        throw new Error('zstd 解调用失败');
    const rl = createInterface({ input: stream, crlfDelay: Infinity });
    for await (const line of rl) {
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
            size += row.length + 1;
            lines.push(row);
        }
    }
    rl.close();
    stream.destroy();
    // 头尾采样（顾问审核修正版）：长会话纠正/决策多在尾部，纯头部截断会漏——
    // 超预算时保留前 55% + 后 45%，中间以省略标记衔接。
    const full = lines.join('\n');
    if (full.length <= maxChars)
        return { text: full, events, truncated: false };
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
    return { text: headLines.join('\n') + '\n' + marker + '\n' + tailLines.join('\n'), events, truncated };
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
