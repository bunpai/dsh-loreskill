/**
 * log —— 运行日志收集：结构化 JSONL 落盘，用于他机安装后的远程排障。
 *
 * 位置：<DSH_HOME|~/.dsh>/loreskill/logs/loreskill.jsonl——插件自留地内
 * （repo/stats/settings/logs 全在 loreskill/ 下，与宿主日志区分离）。
 * beta.10 之前在宿主 logs/ 区，首次写入时一次性拷贝迁移（不删旧文件）。
 * 按大小轮转：单文件超 512 KiB 改名 .1（只留一代，总量封顶 ~1 MB）。
 *
 * 纪律：
 * - 绝不写技能正文 / 会话 transcript / 用户消息内容——只写元数据
 *   （动作名、技能名、会话 id、计数、耗时、截断的错误消息）。
 * - 绝不写密钥；配置里的 apiKeyEnv 只是环境变量名，可写。
 * - 一切异常吞掉：日志不能影响插件主功能。
 */
import { appendFileSync, copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
const MAX_BYTES = 512 * 1024;
export function dshHome() {
    return process.env.DSH_HOME ?? path.join(homedir(), '.dsh');
}
export function logDir() {
    return path.join(dshHome(), 'loreskill', 'logs');
}
/** 一次性迁移：beta.10 前日志在 <home>/logs/loreskill/，拷贝过来保留历史
 *  （转化统计读日志聚合，丢了可惜）。拷贝不删除——旧文件原样留底。 */
let migrated = false;
function migrateLegacyLog() {
    if (migrated)
        return;
    migrated = true;
    try {
        const target = logFile();
        if (existsSync(target))
            return;
        const legacyDir = path.join(dshHome(), 'logs', 'loreskill');
        const legacy = path.join(legacyDir, 'loreskill.jsonl');
        if (!existsSync(legacy))
            return;
        mkdirSync(logDir(), { recursive: true });
        copyFileSync(legacy, target);
        const legacyRotated = legacy + '.1';
        if (existsSync(legacyRotated))
            copyFileSync(legacyRotated, target + '.1');
    }
    catch { /* 迁移失败不影响主流程 */ }
}
export function logFile() {
    return path.join(logDir(), 'loreskill.jsonl');
}
/** 截断字符串字段，防失控体积 */
function clip(v, n) {
    return typeof v === 'string' && v.length > n ? v.slice(0, n) + '…(' + v.length + 'ch)' : v;
}
/** 实例标记：'direct'=裸 import（测试/脚本）；插件 apply() 后改为 'plugin@<version>'。
 *  面板聚合只认 plugin@* ——测试进程无 DSH_HOME 时会写进 live 同一文件，
 *  没有这层标记就会把测试夹具的 inject/skip 算进真实漏斗（beta.13 前的污染事故）。 */
let logSource = 'direct';
export function markPluginInstance(version) {
    logSource = 'plugin@' + version;
}
/** 写一条日志。fields 值会被截断（字符串 300 字符）。任何失败静默。 */
export function logEvent(level, event, fields) {
    try {
        migrateLegacyLog();
        const dir = logDir();
        mkdirSync(dir, { recursive: true });
        const file = logFile();
        try {
            const st = statSync(file);
            if (st.size > MAX_BYTES) {
                try {
                    renameSync(file, file + '.1');
                }
                catch { /* 轮转失败就继续追加 */ }
            }
        }
        catch { /* 文件不存在 → 正常路径 */ }
        const entry = { ts: new Date().toISOString(), level, event, src: logSource };
        if (fields !== undefined)
            for (const [k, v] of Object.entries(fields))
                entry[k] = clip(v, 300);
        appendFileSync(file, JSON.stringify(entry) + '\n', 'utf8');
    }
    catch { /* 日志永远不炸主流程 */ }
}
/** 读尾部 N 条（含 .1 轮转文件的尾部，新的在前）。坏行跳过。 */
export function readLogTail(n) {
    const file = logFile();
    const out = [];
    let bytes = 0;
    let rotatedBytes = 0;
    const readOne = (f) => {
        try {
            const raw = readFileSync(f, 'utf8');
            return raw.split('\n').filter(Boolean);
        }
        catch {
            return [];
        }
    };
    try {
        bytes = statSync(file).size;
    }
    catch { /* 缺失 */ }
    try {
        rotatedBytes = statSync(file + '.1').size;
    }
    catch { /* 缺失 */ }
    // 先当前文件（尾部优先），不够再补 .1
    const current = readOne(file);
    const lines = current.slice(-n).reverse();
    if (lines.length < n) {
        const older = readOne(file + '.1');
        lines.push(...older.slice(-(n - lines.length)).reverse().reverse()); // 保持各自文件内倒序、两文件间新的在前
    }
    // 重新整理：当前文件倒序在前，.1 倒序在后
    const ordered = [...current.slice(-n).reverse()];
    if (ordered.length < n)
        ordered.push(...readOne(file + '.1').slice(-(n - ordered.length)).reverse());
    for (const ln of ordered.slice(0, n)) {
        try {
            out.push(JSON.parse(ln));
        }
        catch { /* 坏行 */ }
    }
    return { entries: out, file, bytes, rotatedBytes };
}
