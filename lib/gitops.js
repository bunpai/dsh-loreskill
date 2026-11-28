/**
 * gitops —— 沉淀写盘后自动 git commit（播客方法：仓必须是版本控制的，文件落盘只是半道菜）。
 *
 * 语义：
 * - 仅当 repoDir 位于某个 git 仓内才生效（git rev-parse 判定）；不在仓内静默跳过。
 * - commit 范围限本技能目录的路径（pathspec），不碰仓里其他改动。
 * - 仓内无 user.name/email 配置时 commit 失败 → 记日志但不报错（工具结果仍成功）。
 * - gitPush=true 且仓有远端时才 push；push 失败同样只记日志。
 */
import { execFile } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { logEvent } from './log.js';
function git(args, cwd) {
    return new Promise(resolve => {
        execFile('git', args, { cwd, timeout: 15000 }, (err, stdout, stderr) => {
            if (err)
                resolve({ ok: false, out: String(stderr || stdout || err.message || '').slice(0, 300) });
            else
                resolve({ ok: true, out: String(stdout).trim() });
        });
    });
}
/** repoDir（或任一上层目录）所属 git 仓根；不在仓内回 undefined */
export async function gitRootOf(dir) {
    const r = await git(['rev-parse', '--show-toplevel'], dir);
    if (!r.ok || r.out === '')
        return undefined;
    // 守卫：仓根是用户 HOME 本身时视为「不在仓内」——避免把技能提交进奇怪的 dotfiles 仓外层
    if (r.out === homedir())
        return undefined;
    return r.out;
}
/**
 * 提交指定相对路径（相对 git 仓根）。返回诊断串供工具消息展示。
 * 任何失败都不抛——沉淀本身已成功，版本控制是增强。
 */
export async function gitAutoCommit(rootDir, message, absPaths, push) {
    try {
        const root = await gitRootOf(rootDir);
        if (!root)
            return '不在 git 仓内，跳过版本控制';
        // macOS /tmp→/private/tmp 等符号链接：git 返回真实路径，absPaths 也得 realpath 后再算相对
        const real = (p) => { try {
            return realpathSync(p);
        }
        catch {
            return p;
        } };
        const rel = absPaths.map(p => path.relative(real(root), real(p))).filter(p => p !== '' && !p.startsWith('..'));
        if (rel.length === 0)
            return '路径不在 git 仓内，跳过版本控制';
        const add = await git(['add', '--'].concat(rel), root);
        if (!add.ok) {
            logEvent('warn', 'git.add.fail', { error: add.out });
            return 'git add 失败：' + add.out;
        }
        const commit = await git(['commit', '-m', message, '--'].concat(rel), root);
        if (!commit.ok) {
            // 常见：nothing to commit（内容未变）或缺 user 配置
            if (/nothing to commit/.test(commit.out))
                return '内容未变化，无需提交';
            logEvent('warn', 'git.commit.fail', { error: commit.out });
            return 'git commit 失败（仓内可能未配 user.name/email）：' + commit.out;
        }
        let suffix = '';
        if (push) {
            const remotes = await git(['remote'], root);
            if (remotes.ok && remotes.out !== '') {
                const up = await git(['push'], root);
                suffix = up.ok ? '，已推送远端' : '，推送失败：' + up.out;
                if (!up.ok)
                    logEvent('warn', 'git.push.fail', { error: up.out });
            }
            else {
                suffix = '，无远端跳过推送';
            }
        }
        logEvent('info', 'git.commit', { root: root.slice(-60), message: message.slice(0, 80) });
        return '已提交 git（' + root + '）' + suffix;
    }
    catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        logEvent('warn', 'git.error', { error: msg.slice(0, 200) });
        return 'git 操作异常：' + msg.slice(0, 120);
    }
}
