/**
 * skills —— 技能仓文件系统原语（v3.0）。
 *
 * v3.0 极简转向：沉淀模型与 LLM 合并机械全部退役——会话里的 agent 自己就是
 * 最好的作者与合并者（它亲历了会话、看得见原生 catalog 里的既有技能）。
 * 本模块只剩纯文件系统 plumbing：
 *
 *   saveSkill()    校验名字 → 重名告警 → 原子写 <repoDir>/<name>/SKILL.md
 *                  （overwrite 时旧版自动归档 versions/v<N+1>）
 *   scopeSkill()   global ↔ workspace 双向切换（frontmatter 键改写）
 *   crystallize()  已有 skill 上建 scripts/cli.py argparse 脚手架（幂等）
 *   deleteSkill()  删除技能——移入 <repoDir>/.trash/<name>-<ts>/ 可恢复，
 *                  支撑 LLM 合并工作流：save(overwrite 幸存者) + delete(被吸收者)
 *
 * 智能全在调用方（会话 agent），这里只做安全的磁盘操作。
 */
import { mkdir, readdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { expandHome, renameRetry, tmpName } from './repo.js';
import { mutex } from './gitops.js';
const SKILL_NAME_RE = /^[a-z0-9][a-z0-9-]{0,63}$/;
/**
 * setFrontmatterKeys —— 在 SKILL.md 全文的 frontmatter 里写/删简单键。
 * value=null 删键；仅适合单行值键（scope/workspace/originWorkspace/status），
 * 不处理块标量值的续行。
 */
export function setFrontmatterKeys(body, kv) {
    const m = body.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n/);
    if (!m)
        return body;
    const lines = m[1].split(/\r?\n/);
    for (const [key, val] of Object.entries(kv)) {
        const re = new RegExp('^' + key + '\\s*:');
        const idx = lines.findIndex(l => re.test(l));
        if (val === null) {
            if (idx >= 0)
                lines.splice(idx, 1);
            continue;
        }
        const safe = /[:#]/.test(val) || val !== val.trim() ? JSON.stringify(val) : val;
        const line = key + ': ' + safe;
        if (idx >= 0)
            lines[idx] = line;
        else
            lines.push(line);
    }
    while (lines.length > 0 && lines[lines.length - 1].trim() === '')
        lines.pop();
    return '---\n' + lines.join('\n') + '\n---\n' + body.slice(m[0].length);
}
/** saveSkill 的导出壳：与 git 操作同一把进程内互斥锁串行化——
 *  防止并发 save 时 versions/vN 扫描竞态与 index.lock 撞车 */
export async function saveSkill(repo, repoDir, name, body, opts = {}) {
    return mutex(() => saveSkillImpl(repo, repoDir, name, body, opts));
}
async function saveSkillImpl(repo, repoDir, name, body, opts = {}) {
    if (!SKILL_NAME_RE.test(name)) {
        return { ok: false, message: '技能名 ' + JSON.stringify(name) + ' 不合法：须小写字母/数字/连字符开头。' };
    }
    if (!/^---[\s\S]*name:/.test(body.trim())) {
        return { ok: false, message: 'body 须以 --- frontmatter 开头且含 name: 字段。' };
    }
    if (opts.scope !== undefined && opts.scope !== '' && opts.scope !== 'global' && opts.scope !== 'workspace') {
        return { ok: false, message: 'scope 只能是 global 或 workspace。' };
    }
    const existing = await repo.list();
    const dupe = existing.find(e => e.name === name);
    if (dupe !== undefined && opts.overwrite !== true) {
        return { ok: false, message: '技能 ' + JSON.stringify(name) + ' 已存在：' + dupe.dir + '。纠正/更新已有技能时用 overwrite=true（旧版自动归档 versions/vN）；若与既有技能同主题，应 overwrite 更新它而不是新建碎片。' };
    }
    // scope 元数据合成：显式 opts 优先；overwrite 时未指定的键继承旧版
    // （overwrite 是更新正文，不该把已有标签冲掉）
    const effScope = (opts.scope ?? '') !== '' ? (opts.scope ?? '') : (dupe?.scope ?? '');
    const effWorkspace = (opts.workspace ?? '') !== '' ? (opts.workspace ?? '') : (dupe?.workspace ?? '');
    const effOrigin = (opts.originWorkspace ?? '') !== '' ? (opts.originWorkspace ?? '') : (dupe?.originWorkspace ?? '');
    if (effScope === 'workspace' && effWorkspace === '') {
        return { ok: false, message: 'scope=workspace 需要 workspace（工作区绝对路径）。' };
    }
    const root = expandHome(repoDir);
    const dir = path.join(root, name);
    if (dupe === undefined) {
        try {
            const st = await stat(dir);
            if (st.isDirectory())
                return { ok: false, message: '目录已存在：' + dir };
        }
        catch { /* 可写 */ }
    }
    // scope 键写入 frontmatter（global 时清掉 workspace 键；originWorkspace 尽量留痕）
    let finalBody = body;
    if (effScope !== '') {
        const kv = { scope: effScope };
        kv.workspace = effScope === 'workspace' ? effWorkspace : null;
        if (effOrigin !== '')
            kv.originWorkspace = effOrigin;
        finalBody = setFrontmatterKeys(finalBody, kv);
    }
    else if (effOrigin !== '') {
        finalBody = setFrontmatterKeys(finalBody, { originWorkspace: effOrigin });
    }
    // overwrite：先把旧 SKILL.md 归档 versions/v<N+1>/
    let archived = 0;
    if (dupe !== undefined) {
        let cur = '';
        try {
            cur = await readFile(path.join(dir, 'SKILL.md'), 'utf8');
        }
        catch { /* 无旧文件 */ }
        if (cur !== '') {
            const vroot = path.join(dir, 'versions');
            let maxV = 0;
            try {
                for (const e of await readdir(vroot)) {
                    const mm = /^v(\d+)$/.exec(e);
                    if (mm)
                        maxV = Math.max(maxV, parseInt(mm[1], 10));
                }
            }
            catch { /* versions 不存在 → v1 */ }
            archived = maxV + 1;
            const vdir = path.join(vroot, 'v' + String(archived));
            await mkdir(vdir, { recursive: true });
            await writeFile(path.join(vdir, 'SKILL.md'), cur, 'utf8');
        }
    }
    await mkdir(dir, { recursive: true });
    const target = path.join(dir, 'SKILL.md');
    const tmp = tmpName(target);
    const content = finalBody.trimEnd() + '\n';
    await writeFile(tmp, content, 'utf8');
    await renameRetry(tmp, target);
    // 体内结晶：cli 脚本随技能一并落盘（覆盖写——agent 交代的版本就是最新版）
    if (opts.cli !== undefined && opts.cli.trim() !== '') {
        const scriptsDir = path.join(dir, 'scripts');
        await mkdir(scriptsDir, { recursive: true });
        const cliTarget = path.join(scriptsDir, 'cli.py');
        const cliTmp = tmpName(cliTarget);
        await writeFile(cliTmp, opts.cli, 'utf8');
        await renameRetry(cliTmp, cliTarget);
    }
    const verb = dupe !== undefined
        ? '已更新 ' + name + (archived > 0 ? '（旧版归档 versions/v' + String(archived) + '）' : '')
        : '已沉淀 ' + name;
    return { ok: true, message: verb + ' → ' + target + '（' + content.length + ' 字符）。约 15s 后投影进原生 catalog 可见。', path: target };
}
/**
 * scopeSkill —— 变更已有技能的 scope 标签（通用 ↔ 工作区限定双向切换）。
 * scope=workspace 时绑定路径优先取传入 workspace，其次技能已有的 workspace/originWorkspace。
 * 转 global 时删掉 workspace 键但保留 originWorkspace 备查。
 */
export async function scopeSkill(repo, name, scope, workspace) {
    if (scope !== 'global' && scope !== 'workspace') {
        return { ok: false, message: 'scope 只能是 global 或 workspace。' };
    }
    const entries = await repo.list();
    const entry = entries.find(e => e.name === name);
    if (!entry)
        return { ok: false, message: '技能 ' + JSON.stringify(name) + ' 不在仓里。' };
    const kv = { scope };
    if (scope === 'workspace') {
        const ws = (workspace ?? '').trim() || entry.workspace || entry.originWorkspace || '';
        if (ws === '')
            return { ok: false, message: 'scope=workspace 需要绑定工作区：传 workspace 参数（该技能无 originWorkspace 记录）。' };
        kv.workspace = ws;
        if (!entry.originWorkspace)
            kv.originWorkspace = ws;
    }
    else {
        kv.workspace = null;
    }
    const target = path.join(entry.dir, 'SKILL.md');
    let cur = '';
    try {
        cur = await readFile(target, 'utf8');
    }
    catch {
        return { ok: false, message: 'SKILL.md 不可读：' + target };
    }
    const next = setFrontmatterKeys(cur, kv);
    const tmp = tmpName(target);
    await writeFile(tmp, next, 'utf8');
    await renameRetry(tmp, target);
    const desc = scope === 'workspace' ? 'workspace（绑定 ' + String(kv.workspace) + '）' : 'global';
    return { ok: true, message: name + ' scope → ' + desc + '。约 15s 后投影同步。', path: target };
}
/**
 * deleteSkill —— 删除技能（v3.0 新增）：把整个技能目录移入
 * <repoDir>/.trash/<name>-<时间戳>/——可恢复（git 历史+手动移回都行），
 * 不是毁灭操作。仓扫描只读根下一层目录，.trash 无 SKILL.md 天然隐身。
 *
 * 主要支撑 LLM 合并工作流：agent 判断两个技能同主题时，
 * save(overwrite 幸存者, 融合正文) + delete(被吸收者) 两步完成合并——
 * 合并的智能在 agent，这里只做安全搬迁。
 */
export async function deleteSkill(repo, repoDir, name) {
    return mutex(async () => {
        const entries = await repo.list();
        const entry = entries.find(e => e.name === name);
        if (!entry)
            return { ok: false, message: '技能 ' + JSON.stringify(name) + ' 不在仓里。' };
        const root = expandHome(repoDir);
        const trash = path.join(root, '.trash');
        await mkdir(trash, { recursive: true });
        const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '');
        const dest = path.join(trash, name + '-' + stamp);
        try {
            await rename(entry.dir, dest);
        }
        catch (e) {
            return { ok: false, message: '搬迁失败：' + String(e) };
        }
        return { ok: true, message: '已删除 ' + name + '（移入 .trash/' + name + '-' + stamp + '，可恢复）。约 15s 后投影同步移除。', path: dest };
    });
}
/** 元流程污染剥离：召回提示/插件指引不是技能内容（历史教训：beta 时代
 *   distill 曾把召回指引原文抄进技能正文，模型按指引调不存在的工具）。 */
export function stripLoreskillBoilerplate(body) {
    const lines = body.split('\n');
    const bad = /(?:^|\s)(?:loreskill|skillclaw)\s+action=|LoreSkill 召回|LoreSkill 沉淀提醒|若有技能召回|auto-distill|召回指针/i;
    const kept = [];
    let stripped = 0;
    for (const ln of lines) {
        if (bad.test(ln)) {
            stripped++;
            continue;
        }
        kept.push(ln);
    }
    // 剥离可能留下的连续空行塌缩
    const out = kept.join('\n').replace(/\n{3,}/g, '\n\n');
    return { body: out, stripped };
}
const CLI_SCAFFOLD = "#!/usr/bin/env python3\n\"\"\"<NAME> —— 固化 CLI。由 dsh-loreskill crystallize 生成。\n\n把 skill 里稳定、可重复的命令固化成子命令；模型只需\n  python3 scripts/cli.py <subcommand> [args]\n调用，不再复述长命令。\n\"\"\"\nimport argparse\nimport sys\n\n\ndef cmd_example(args: argparse.Namespace) -> int:\n    \"\"\"示例子命令：替换成你的固化操作。\"\"\"\n    print(\"example subcommand, arg =\", args.arg)\n    return 0\n\n\ndef main() -> int:\n    p = argparse.ArgumentParser(prog=\"<NAME>\")\n    sub = p.add_subparsers(dest=\"cmd\", required=True)\n\n    s = sub.add_parser(\"example\", help=\"示例子命令\")\n    s.add_argument(\"arg\", nargs=\"?\", default=\"\")\n    s.set_defaults(func=cmd_example)\n\n    args = p.parse_args()\n    return args.func(args)\n\n\nif __name__ == \"__main__\":\n    sys.exit(main())\n";
/** crystallize —— 已有 skill 上建 scripts/cli.py argparse 脚手架（幂等）。 */
export async function crystallize(repo, name) {
    const entries = await repo.list();
    const entry = entries.find(e => e.name === name);
    if (!entry)
        return { ok: false, message: '技能 ' + JSON.stringify(name) + ' 不在仓里。先 loreskill save 沉淀。' };
    const scriptsDir = path.join(entry.dir, 'scripts');
    const cliPath = path.join(scriptsDir, 'cli.py');
    let existed = false;
    try {
        const st = await stat(cliPath);
        existed = st.isFile();
    }
    catch { }
    if (!existed) {
        await mkdir(scriptsDir, { recursive: true });
        const cliTmp = tmpName(cliPath);
        await writeFile(cliTmp, CLI_SCAFFOLD.replaceAll('<NAME>', name), 'utf8');
        await renameRetry(cliTmp, cliPath);
    }
    const skill = await readFile(path.join(entry.dir, 'SKILL.md'), 'utf8');
    const hasScriptsRef = /scripts\/cli\.py/.test(skill);
    return {
        ok: true, cliPath,
        message: (existed ? 'cli.py 已存在（未覆盖）：' : '已生成脚手架：') + cliPath + '\n\n' +
            '下一步：1) 把固定命令搬进 scripts/cli.py 子命令；2) SKILL.md 正文把那段换成一行 python3 scripts/cli.py <cmd>；3) frontmatter status 改 cli（可选）。' +
            (hasScriptsRef ? '（SKILL.md 已引用 cli.py）' : '（SKILL.md 尚未引用 cli.py）'),
    };
}
/** 列出技能的归档版本（versions/vN，新→旧）。 */
export async function listVersions(entryDir) {
    const vroot = path.join(entryDir, 'versions');
    const out = [];
    let dirs = [];
    try {
        dirs = await readdir(vroot);
    }
    catch {
        return out;
    }
    for (const d of dirs) {
        const mm = /^v(\d+)$/.exec(d);
        if (!mm)
            continue;
        const vf = path.join(vroot, d, 'SKILL.md');
        try {
            const st = await stat(vf);
            if (!st.isFile())
                continue;
            const raw = await readFile(vf, 'utf8');
            const fmEnd = raw.match(/^---\r?\n[\s\S]*?\r?\n---\r?\n/);
            const bodyText = fmEnd ? raw.slice(fmEnd[0].length) : raw;
            const firstLine = (bodyText.split('\n').find(l => l.trim() !== '') ?? '').trim().slice(0, 80);
            out.push({ version: parseInt(mm[1], 10), mtimeMs: st.mtimeMs, size: st.size, preview: firstLine });
        }
        catch { /* 缺文件跳过 */ }
    }
    out.sort((a, b) => b.version - a.version);
    return out;
}
/**
 * rollbackSkill —— 回滚到 versions/v<version> 的内容。
 * 纪律与 overwrite 相同：先把当前 SKILL.md 归档进 versions/v<max+1>（回滚本身
 * 也可再回滚，链不断），再把归档内容原子写回。版本号只涨不跌——「当前版本」
 * 始终是 archivedCount+1，回滚后内容等于旧版但版本号继续往前。
 */
export async function rollbackSkill(repo, name, version) {
    return mutex(async () => {
        const entries = await repo.list();
        const entry = entries.find(e => e.name === name);
        if (!entry)
            return { ok: false, message: '技能 ' + JSON.stringify(name) + ' 不在仓里。' };
        if (!Number.isInteger(version) || version < 1)
            return { ok: false, message: '版本号须为正整数。' };
        const vfile = path.join(entry.dir, 'versions', 'v' + String(version), 'SKILL.md');
        let archivedBody = '';
        try {
            archivedBody = await readFile(vfile, 'utf8');
        }
        catch {
            return { ok: false, message: '版本 v' + String(version) + ' 不存在：' + vfile };
        }
        const target = path.join(entry.dir, 'SKILL.md');
        let cur = '';
        try {
            cur = await readFile(target, 'utf8');
        }
        catch { /* 无当前文件也能回滚 */ }
        // 内容一致 → 无操作（不制造空归档）
        if (cur === archivedBody) {
            return { ok: true, message: name + ' 当前内容与 v' + String(version) + ' 完全一致，无需回滚。', path: target };
        }
        // 先归档当前版（非空才归档）
        if (cur !== '') {
            const vroot = path.join(entry.dir, 'versions');
            let maxV = 0;
            try {
                for (const e of await readdir(vroot)) {
                    const mm = /^v(\d+)$/.exec(e);
                    if (mm)
                        maxV = Math.max(maxV, parseInt(mm[1], 10));
                }
            }
            catch { /* versions 不存在 */ }
            const nv = maxV + 1;
            const ndir = path.join(vroot, 'v' + String(nv));
            await mkdir(ndir, { recursive: true });
            await writeFile(path.join(ndir, 'SKILL.md'), cur, 'utf8');
        }
        const tmp = tmpName(target);
        await writeFile(tmp, archivedBody, 'utf8');
        await renameRetry(tmp, target);
        return { ok: true, message: '已回滚 ' + name + ' 到 v' + String(version) + ' 的内容（当前版已先归档进 versions/，链不断）。约 15s 后投影同步。', path: target };
    });
}
