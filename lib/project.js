/**
 * project —— 把仓里的技能单向投影到 DSH 原生技能目录（beta.29 原生化的核心）。
 *
 * 模型：
 *   ~/.dsh/loreskill/repo（唯一事实来源+git）──单向投影──▶ 原生目录
 *   scope=global    → $DSH_HOME/skills/<name>/
 *   scope=workspace → <workspace>/.dsh/skills/<name>/（项目级 rank 更高，天然 win）
 *
 * 保护语义（顾问修正版红线）：
 *   - 每个目标根放一份 .loreskill-manifest.json 记录我们投影过的文件哈希
 *   - 目标文件与清单哈希不符 = 用户手工改过 → 冲突，不覆盖不删除
 *   - 没有清单记录的同名目录 = 用户自己的技能 → 冲突，绝不碰
 *   - 只有「全部文件都与清单一致」时才允许更新/清理——投影是可回退的
 *
 * 投影内容：技能目录整棵复制，排除 versions/、.merged-archive、.git
 * （versions 是仓内的版本历史，原生侧只需要当前版）。
 */
import { readdir, readFile, stat, mkdir, writeFile, rm, copyFile } from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { homedir } from 'node:os';
import { tmpName, renameRetry } from './repo.js';
import { logEvent } from './log.js';
const MANIFEST_NAME = '.loreskill-manifest.json';
const EXCLUDE_DIRS = new Set(['versions', '.merged-archive', '.git']);
function dshHome() {
    return process.env.DSH_HOME ?? path.join(homedir(), '.dsh');
}
function sha256(buf) {
    return createHash('sha256').update(buf).digest('hex');
}
/** 递归收集技能目录文件（相对路径 → 哈希），排除版本历史与归档 */
async function scanSkillFiles(dir) {
    const out = new Map();
    const walk = async (sub) => {
        let ents;
        try {
            ents = await readdir(path.join(dir, sub), { withFileTypes: true });
        }
        catch {
            return;
        }
        for (const ent of ents) {
            const rel = sub === '' ? ent.name : sub + '/' + ent.name;
            if (ent.isDirectory()) {
                if (sub === '' && EXCLUDE_DIRS.has(ent.name))
                    continue;
                await walk(rel);
            }
            else if (ent.isFile()) {
                try {
                    const buf = await readFile(path.join(dir, rel));
                    out.set(rel, sha256(buf));
                }
                catch { /* 读不到的文件跳过 */ }
            }
        }
    };
    await walk('');
    return out;
}
async function readManifest(targetRoot) {
    try {
        const raw = await readFile(path.join(targetRoot, MANIFEST_NAME), 'utf8');
        const j = JSON.parse(raw);
        if (typeof j === 'object' && j !== null && typeof j.skills === 'object' && j.skills !== null)
            return { version: 1, skills: j.skills };
    }
    catch { /* 没有清单=空 */ }
    return { version: 1, skills: {} };
}
async function writeManifest(targetRoot, m) {
    try {
        await mkdir(targetRoot, { recursive: true });
        const target = path.join(targetRoot, MANIFEST_NAME);
        const tmp = tmpName(target);
        await writeFile(tmp, JSON.stringify(m, null, 2) + '\n', 'utf8');
        await renameRetry(tmp, target);
    }
    catch { /* 清单写失败不致命——下次投影按无清单处理只会更保守 */ }
}
/** 校验目标目录现有文件是否与原清单一致（用户没动过）。
 *  返回 'clean' 可更新/删除；'modified' 用户动过；'foreign' 无清单记录。 */
async function checkTargetState(skillDir, entry) {
    const existing = await collectExisting(skillDir);
    if (existing.size === 0)
        return 'absent';
    if (entry === undefined)
        return 'foreign';
    // 用户新增的文件（清单里没有）= 动过
    for (const rel of existing.keys()) {
        if (!(rel in entry.files))
            return 'modified';
    }
    // 清单里的文件被改/被删 = 动过
    for (const [rel, hash] of Object.entries(entry.files)) {
        if (existing.get(rel) !== hash)
            return 'modified';
    }
    return 'clean';
}
async function collectExisting(dir) {
    const out = new Map();
    const walk = async (sub) => {
        let ents;
        try {
            ents = await readdir(path.join(dir, sub), { withFileTypes: true });
        }
        catch {
            return;
        }
        for (const ent of ents) {
            const rel = sub === '' ? ent.name : sub + '/' + ent.name;
            if (ent.isDirectory())
                await walk(rel);
            else if (ent.isFile()) {
                try {
                    out.set(rel, sha256(await readFile(path.join(dir, rel))));
                }
                catch { /* skip */ }
            }
        }
    };
    await walk('');
    return out;
}
/** 复制源文件树到目标（按哈希清单逐文件写，保留目录结构） */
async function copyTree(srcDir, dstDir, files) {
    for (const [rel] of files) {
        const src = path.join(srcDir, rel);
        const dst = path.join(dstDir, rel);
        await mkdir(path.dirname(dst), { recursive: true });
        await copyFile(src, dst);
    }
}
/** 单个技能的投影目标根；workspace 不存在返回 undefined */
export function targetRootFor(entry) {
    if (entry.scope === 'workspace') {
        const ws = entry.workspace ?? entry.originWorkspace;
        if (ws === undefined || ws === '')
            return undefined;
        return { root: path.join(ws, '.dsh', 'skills'), kind: 'workspace' };
    }
    return { root: path.join(dshHome(), 'skills'), kind: 'global' };
}
/** 全量投影+清扫。幂等；每次变更后/启动时调用。
 *  entries 为仓当前内容；config 里 projectNative/projectWorkspace 控制开关。 */
export async function projectAll(entries, opts = {}) {
    const result = { projected: [], removed: [], conflicts: [], skipped: [] };
    const wsEnabled = opts.workspaceEnabled !== false;
    // 按目标根分组：每个根做一次「投影+清扫+清单写回」
    const rootPlan = new Map();
    for (const entry of entries) {
        const t = targetRootFor(entry);
        if (t === undefined) {
            result.skipped.push({ skill: entry.name, reason: 'workspace 路径缺失（跨机器或未绑定）' });
            continue;
        }
        if (t.kind === 'workspace' && !wsEnabled) {
            result.skipped.push({ skill: entry.name, reason: 'workspace 投影已关闭' });
            continue;
        }
        if (t.kind === 'workspace') {
            // 工作区路径不存在（其他机器的目录）→ 跳过不建
            try {
                const ws = entry.workspace ?? entry.originWorkspace ?? '';
                const st = await stat(ws);
                if (!st.isDirectory()) {
                    result.skipped.push({ skill: entry.name, reason: 'workspace 路径不存在：' + ws });
                    continue;
                }
            }
            catch {
                result.skipped.push({ skill: entry.name, reason: 'workspace 路径不存在' });
                continue;
            }
        }
        const plan = rootPlan.get(t.root) ?? { entries: [] };
        plan.entries.push(entry);
        rootPlan.set(t.root, plan);
    }
    // 需要清扫的根：本次有投影目标的根 + 全局根（即使本次无 global 技能也要扫 stale）
    const roots = new Set(rootPlan.keys());
    roots.add(path.join(dshHome(), 'skills'));
    for (const root of roots) {
        const plan = rootPlan.get(root) ?? { entries: [] };
        const manifest = await readManifest(root);
        const nextSkills = {};
        // 投影/更新
        for (const entry of plan.entries) {
            const skillDir = path.join(root, entry.name);
            const srcFiles = await scanSkillFiles(entry.dir);
            if (!srcFiles.has('SKILL.md')) {
                result.skipped.push({ skill: entry.name, reason: '缺 SKILL.md' });
                continue;
            }
            const state = await checkTargetState(skillDir, manifest.skills[entry.name]);
            if (state === 'foreign') {
                result.conflicts.push({ skill: entry.name, targetRoot: root, reason: '目标已存在同名非托管技能（可能是用户手写）——不覆盖' });
                continue;
            }
            if (state === 'modified') {
                result.conflicts.push({ skill: entry.name, targetRoot: root, reason: '目标文件被手工改过——不覆盖；要强制更新请删除目标目录' });
                continue;
            }
            // clean 或 absent：对比是否需要写
            const prev = manifest.skills[entry.name];
            const same = prev !== undefined
                && Object.keys(prev.files).length === srcFiles.size
                && [...srcFiles.entries()].every(([rel, h]) => prev.files[rel] === h)
                && state === 'clean';
            if (!same) {
                try {
                    // 更新=先清后写（目录全是我们的，clean 保证无用户文件）
                    if (state === 'clean')
                        await rm(skillDir, { recursive: true, force: true });
                    await copyTree(entry.dir, skillDir, srcFiles);
                    result.projected.push(entry.name);
                }
                catch (e) {
                    result.conflicts.push({ skill: entry.name, targetRoot: root, reason: '写入失败：' + String(e).slice(0, 120) });
                    continue;
                }
            }
            const files = {};
            for (const [rel, h] of srcFiles)
                files[rel] = h;
            nextSkills[entry.name] = { files, projectedAt: new Date().toISOString() };
        }
        // 清扫 stale：清单里有、本次不该投影到这里的
        for (const name of Object.keys(manifest.skills)) {
            if (name in nextSkills)
                continue;
            const skillDir = path.join(root, name);
            const state = await checkTargetState(skillDir, manifest.skills[name]);
            if (state === 'clean') {
                try {
                    await rm(skillDir, { recursive: true, force: true });
                    result.removed.push(name);
                }
                catch { /* 删不掉就留着 */ }
            }
            else if (state === 'modified') {
                result.conflicts.push({ skill: name, targetRoot: root, reason: '技能已从仓移除但目标被手工改过——保留现场不删' });
            }
            // foreign/absent 无需动作
        }
        if (Object.keys(nextSkills).length > 0 || Object.keys(manifest.skills).length > 0) {
            await writeManifest(root, { version: 1, skills: nextSkills });
        }
    }
    // 日志（零噪音原则：有动作或有冲突才记）
    if (result.projected.length > 0 || result.removed.length > 0 || result.conflicts.length > 0) {
        logEvent('info', 'project.sync', {
            projected: result.projected.length,
            removed: result.removed.length,
            conflicts: result.conflicts.length,
            skipped: result.skipped.length,
        });
        for (const c of result.conflicts.slice(0, 5)) {
            logEvent('warn', 'project.conflict', { skill: c.skill, reason: c.reason.slice(0, 150) });
        }
    }
    return result;
}
