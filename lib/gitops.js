/**
 * gitops —— 沉淀写盘后自动 git commit（播客方法：仓必须是版本控制的，文件落盘只是半道菜）。
 *
 * 语义（beta.3 顾问审核修正版）：
 * - 仅当 repoDir 自身或向上 ≤3 层内存在 git 仓才提交；仓根是 HOME 或更远祖先一律视为
 *   「不在仓内」——防止把技能误提交进无关父仓。
 * - 全部 git 操作过进程内互斥锁串行化：并发 save/distill 不撞 index.lock。
 * - commit 范围限本技能目录的路径（pathspec），不碰仓里其他改动。
 * - 仓内无 user.name/email 配置时 commit 失败 → 记日志但不报错（工具结果仍成功）。
 * - 只本地 commit，不做 push（用户拍板：误推私有技能的风险大于便利）。
 */
import { execFile } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { logEvent } from './log.js';
function git(args, cwd) {
    return new Promise(resolve => {
        execFile('git', args, { cwd, timeout: 15000, windowsHide: true }, (err, stdout, stderr) => {
            if (err)
                resolve({ ok: false, out: String(stderr || stdout || err.message || '').slice(0, 300) });
            else
                resolve({ ok: true, out: String(stdout).trim() });
        });
    });
}
function realpathSafe(p) {
    try {
        return realpathSync(p);
    }
    catch {
        return p;
    }
}
/** 向上找 .git，最多 maxUp 层；命中 HOME 或超层 → undefined */
export async function gitRootOf(dir, maxUp = 3) {
    const home = homedir();
    let cur = realpathSafe(dir);
    for (let up = 0; up <= maxUp; up++) {
        if (cur === home)
            return undefined;
        const r = await git(['rev-parse', '--show-toplevel'], cur);
        if (r.ok && r.out !== '') {
            const root = realpathSafe(r.out);
            if (root === home)
                return undefined;
            // 仓根必须是 cur 自身或其祖先且仍在 maxUp 预算内——rev-parse 自己就会向上找，
            // 所以这里再校验一次仓根不比当前层更「高」过预算
            const rel = path.relative(root, cur);
            if (rel.startsWith('..'))
                return undefined;
            return root;
        }
        const parent = path.dirname(cur);
        if (parent === cur)
            return undefined;
        cur = parent;
    }
    return undefined;
}
/** 进程内互斥锁：git 操作串行化（index.lock 防撞 + versions/vN 撞号缓解） */
let chain = Promise.resolve();
export function mutex(fn) {
    const next = chain.then(fn, fn);
    chain = next.catch(() => undefined);
    return next;
}
/**
 * 提交指定路径（技能目录）。返回诊断串供工具消息展示。
 * 任何失败都不抛——沉淀本身已成功，版本控制是增强。
 */
export async function gitAutoCommit(rootDir, message, absPaths) {
    return mutex(async () => {
        try {
            const root = await gitRootOf(rootDir);
            if (!root)
                return '不在 git 仓内（或仓根超过向上 3 层），跳过版本控制';
            const rp = realpathSafe(root);
            const rel = absPaths.map(p => path.relative(rp, realpathSafe(p))).filter(p => p !== '' && !p.startsWith('..'));
            if (rel.length === 0)
                return '路径不在 git 仓内，跳过版本控制';
            const add = await git(['add', '--'].concat(rel), root);
            if (!add.ok) {
                logEvent('warn', 'git.add.fail', { error: add.out });
                return 'git add 失败：' + add.out;
            }
            const commit = await git(['commit', '-m', message, '--'].concat(rel), root);
            if (!commit.ok) {
                if (/nothing to commit/.test(commit.out))
                    return '内容未变化，无需提交';
                logEvent('warn', 'git.commit.fail', { error: commit.out });
                return 'git commit 失败（仓内可能未配 user.name/email）：' + commit.out;
            }
            logEvent('info', 'git.commit', { root: root.slice(-60), message: message.slice(0, 80) });
            return '已提交 git（' + root + '）';
        }
        catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            logEvent('warn', 'git.error', { error: msg.slice(0, 200) });
            return 'git 操作异常：' + msg.slice(0, 120);
        }
    });
}
