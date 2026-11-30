/**
 * tool —— loreskill 单一工具：search / list / load 等九个动作。
 *
 * 纪律照 dsh-mastermind tools.ts：一切异常回信封值不炸 turn；
 * render 只出文本；load 成功时遥测 inject_count+1。
 * execute 外壳记运行日志（动作/耗时/成败/截断错误），绝不写 query/body 内容。
 */
import { defineTool } from '@deepseek-ai/dsh-tools';
import { expandHome } from './repo.js';
import { search } from './search.js';
import { recordInjection } from './stats.js';
import { listSessions, resolveSession, transcript } from './session.js';
import { crystallize, distillAndSave, enrichSkillTriggers, saveSkill, scopeSkill, stripLoreskillBoilerplate } from './distill.js';
import { scanSimilars, mergeExistingSkills } from './merge.js';
import { gitAutoCommit } from './gitops.js';
import path from 'node:path';
import { stat } from 'node:fs/promises';
import { realpathSync as realpathSyncFs } from 'node:fs';
import { logEvent } from './log.js';
export const TOOL_NAME = 'loreskill';
function render(value) {
    if (!value.ok)
        return value.errorMessage ?? 'loreskill failed.';
    if (value.action === 'list' || value.action === 'search') {
        const rows = (value.results ?? []).map((r, i) => {
            const score = r.score !== undefined
                ? '  (score ' + (r.score < 1 ? r.score.toFixed(4) : r.score.toFixed(2)) + ')'
                : '';
            return (i + 1) + '. ' + r.name + ' — ' + r.description + score;
        });
        const head = value.action === 'list'
            ? 'LoreSkill 共享仓共 ' + String(value.totalSkills ?? 0) + ' 个技能：'
            : 'LoreSkill search (' + (value.modeUsed ?? '') + ')，命中 ' + (value.results ?? []).length + ' 条：';
        const warn = value.warning ? '\n\n⚠️ ' + value.warning : '';
        return rows.length === 0 ? head + '\n(无)' + warn : head + '\n' + rows.join('\n') + warn + '\n\n用 loreskill load <name> 加载正文。';
    }
    if (value.action === 'sessions') {
        const rows = (value.sessions ?? []).map((s, i) => (i + 1) + '. ' + s.id + (s.createdAt ? '  ' + s.createdAt : '') + (s.cwd ? '  cwd=' + s.cwd : '') + (s.title ? '  "' + s.title + '"' : ''));
        const head = 'DSH 会话（' + String((value.sessions ?? []).length) + ' 条，新→旧）：';
        return rows.length === 0 ? head + '\n(无)' : head + '\n' + rows.join('\n') + '\n\n用 loreskill transcript <id前缀|last> 看内容。';
    }
    if (value.action === 'transcript')
        return '# transcript\n\n' + (value.text ?? '');
    if (value.action === 'save' || value.action === 'crystallize' || value.action === 'distill' || value.action === 'scope' || value.action === 'similars' || value.action === 'merge')
        return value.text ?? '';
    // load
    const res = (value.resources ?? []).length > 0 ? '\n\n---\nresources: ' + (value.resources ?? []).join(', ') : '';
    const trunc = value.truncated ? '\n\n(正文已截断至配置上限)' : '';
    return '# ' + (value.name ?? '') + '\n\n' + (value.body ?? '') + res + trunc;
}
/**
 * 工作区过滤（fail-closed，顾问审核修正版）：
 * - 不传 cwd → 所有 workspace 限定技能都隐藏（宁可少给也不多给）
 * - 传 cwd → 仅绑定路径与 cwd 有「相等或祖先目录」关系的可见（/tmp/ws 覆盖 /tmp/ws/sub）
 * - load 不受限——显式点名仍可达
 */
/** 容忍不存在尾段的 realpath：向上找到首个存在的祖先做 realpath，再拼回尾部——
 *  解决 binding 与 cwd 一个存在一个不存在时的不对称归一化问题。 */
function realpathSafeT(p) {
    try {
        return realpathSyncFs(p);
    }
    catch { /* fall through */ }
    const parts = [];
    let cur = p;
    for (let i = 0; i < 64; i++) {
        const parent = path.dirname(cur);
        if (parent === cur)
            break;
        parts.unshift(cur.slice(parent.length).replace(/^\/+/, ''));
        cur = parent;
        try {
            const real = realpathSyncFs(cur);
            return [real.replace(/\/+$/, ''), ...parts].join('/');
        }
        catch { /* keep walking up */ }
    }
    return p;
}
/** 跨平台路径归一（Windows 修复版）：分隔符统一为 /、win32 大小写折叠（NTFS 不敏感）、去尾斜杠 */
function normWs(p) {
    let n = realpathSafeT(p.trim()).replace(/\\/g, '/').replace(/\/+$/, '');
    if (process.platform === 'win32')
        n = n.toLowerCase();
    return n;
}
export function visibleByCwd(entries, cwd) {
    const norm = (cwd ?? '').trim() === '' ? '' : normWs(cwd ?? '');
    return entries.filter(e => {
        if (e.scope !== 'workspace')
            return true;
        const bind = (e.workspace ?? '').trim();
        if (bind === '' || norm === '')
            return false;
        const nb = normWs(bind);
        return norm === nb || norm.startsWith(nb + '/');
    });
}
/** 写盘后 git 提交（config 允许时）；返回追加到工具消息里的说明串 */
async function commitAfter(repoDir, skillDir, message, config) {
    if (!config.gitCommit)
        return '';
    const note = await gitAutoCommit(skillDir, message, [skillDir], { initRoot: expandHome(config.repoDir) });
    return '\n' + note;
}
/** 原 execute 主体：按 action 分派。异常由外层 execute 兜底。 */
async function executeAction(args, repo, getConfig, resolveChat, agent) {
    const config = getConfig();
    if (!config.enabled)
        return { ok: false, action: String(args.action ?? ''), errorMessage: 'dsh-loreskill 已被配置禁用。' };
    const action = (args.action ?? '').toLowerCase();
    const entries = await repo.list();
    const repoNeeded = action === 'list' || action === 'search' || action === 'load' || action === 'save' || action === 'crystallize';
    if (repoNeeded && entries.length === 0 && action !== 'save') {
        // 区分「目录不存在/不可读」与「仓真空着」（issue #1 附带发现：误导性提示）
        let dirState = 'missing';
        try {
            const st = await stat(expandHome(config.repoDir));
            dirState = st.isDirectory() ? 'empty' : 'notdir';
        }
        catch {
            dirState = 'missing';
        }
        const msg = dirState === 'empty'
            ? 'LoreSkill 共享仓目录存在但还没有任何技能：' + config.repoDir + '（用 distill/save 沉淀，或 skills pull 从远端同步）。'
            : 'LoreSkill 共享仓路径不存在或不可读：' + config.repoDir + '（检查 repoDir 配置项）。';
        return { ok: false, action, errorMessage: msg };
    }
    if (action === 'list') {
        const vis = visibleByCwd(entries, args.cwd);
        return {
            ok: true, action, totalSkills: vis.length,
            results: vis.map(e => ({ name: e.name, description: e.description, ...(e.scope ? { scope: e.scope } : {}), ...(e.workspace ? { workspace: e.workspace } : {}) })),
        };
    }
    if (action === 'search') {
        const query = (args.query ?? '').trim();
        if (query === '')
            return { ok: false, action, errorMessage: 'action=search 需要 query 参数。' };
        const k = Math.max(1, Math.floor(args.k ?? config.topK));
        const vis = visibleByCwd(entries, args.cwd);
        const ranked = await search(vis, query, config);
        return {
            ok: true, action, modeUsed: ranked.modeUsed,
            ...(ranked.warning === undefined ? {} : { warning: ranked.warning }),
            results: ranked.results.slice(0, k).map(r => {
                const e = vis.find(x => x.name === r.name);
                return { ...r, ...(e?.scope ? { scope: e.scope } : {}), ...(e?.workspace ? { workspace: e.workspace } : {}) };
            }),
            totalSkills: vis.length,
        };
    }
    if (action === 'load') {
        const want = (args.name ?? '').trim().toLowerCase();
        if (want === '')
            return { ok: false, action, errorMessage: 'action=load 需要 name 参数。' };
        // 精确 → 忽略大小写 → 前缀/包含兜底
        const entry = entries.find(e => e.name === args.name)
            ?? entries.find(e => e.name.toLowerCase() === want)
            ?? entries.find(e => e.name.toLowerCase().startsWith(want))
            ?? entries.find(e => e.name.toLowerCase().includes(want));
        if (!entry) {
            const names = entries.map(e => e.name).join(', ');
            return { ok: false, action, errorMessage: '未找到技能 "' + (args.name ?? '') + '"。可用：' + names };
        }
        const truncated = entry.body.length > config.maxBodyChars;
        const body = truncated ? entry.body.slice(0, config.maxBodyChars) : entry.body;
        void recordInjection(config.statsFile, entry);
        return { ok: true, action, name: entry.name, body, resources: entry.resources, truncated };
    }
    if (action === 'sessions' || action === 'transcript') {
        if (!config.sessionsDir)
            return { ok: false, action, errorMessage: 'sessionsDir 为空：会话功能已禁用。' };
        if (action === 'sessions') {
            const k = Math.max(1, Math.floor(args.k ?? config.topK));
            const list = await listSessions(config.sessionsDir, k);
            return { ok: true, action, sessions: list.map(s => ({
                    id: s.id,
                    createdAt: s.createdAt > 0 ? new Date(s.createdAt).toISOString().slice(0, 19).replace('T', ' ') : '',
                    cwd: s.cwd, preset: s.agentPreset, bytes: s.bytes,
                    ...(s.origin ? { title: s.origin } : {}),
                })) };
        }
        const sel = (args.name ?? args.query ?? '').trim();
        if (sel === '')
            return { ok: false, action, errorMessage: 'action=transcript 需要 name（session id 前缀）或 "last"。' };
        const sess = await resolveSession(config.sessionsDir, sel);
        if (!sess)
            return { ok: false, action, errorMessage: '找不到会话 "' + sel + '"：先 action=sessions 列最近会话。' };
        const t = await transcript(sess.file, config.maxTranscriptChars);
        const meta = '(' + t.events + ' events' + (t.pluginFiltered > 0 ? '，已排除 ' + t.pluginFiltered + ' 条插件注入' : '') + (t.truncated ? '，截断至 ' + config.maxTranscriptChars + ' 字符' : '') + ')\n\n';
        return { ok: true, action, text: meta + t.text };
    }
    if (action === 'save') {
        const name = (args.name ?? '').trim();
        let body = (args.body ?? '').trim();
        if (!name || !body)
            return { ok: false, action, errorMessage: 'action=save 需要 name（kebab-case）+ body（完整 SKILL.md，含 --- frontmatter）。' };
        // 元流程污染剥离（beta.21）：召回提示/插件指引不是技能内容
        const strip = stripLoreskillBoilerplate(body);
        body = strip.body;
        // 索引富化（beta.21）：生成「用户可能的说法」注入正文——BM25 词汇覆盖扩面，
        // 换皮说法从此命中。失败静默跳过（增强不是必需）。
        let enrichNote = '';
        if (config.enrichTriggers) {
            const resolved = await resolveChat();
            if (resolved !== undefined) {
                const section = await enrichSkillTriggers(resolved.chat, body);
                if (section !== null) {
                    body = body.trimEnd() + section;
                    enrichNote = '\n索引富化：已生成触发短语注入正文。';
                }
            }
        }
        const r = await saveSkill(repo, config.repoDir, name, body, {
            overwrite: args.overwrite === true,
            ...(args.scope ? { scope: args.scope } : {}),
            ...(args.workspace ?? args.cwd ? { workspace: (args.workspace ?? args.cwd) ?? '' } : {}),
            ...(args.cwd ? { originWorkspace: args.cwd } : {}),
            ...(typeof args.cli === 'string' && args.cli.trim() !== '' ? { cli: args.cli } : {}),
        });
        let note = '';
        if (r.ok) {
            repo.invalidate();
            if (r.path)
                note = await commitAfter(config.repoDir, path.dirname(r.path), 'loreskill: save ' + name, config);
        }
        const stripNote = strip.stripped > 0 ? '\n⚠️ 已剥离 ' + strip.stripped + ' 行元流程污染（loreskill 工具指引/召回提示不是技能内容）。' : '';
        const text = r.ok ? r.message + note + enrichNote + stripNote : r.message;
        return { ok: r.ok, action, text, ...(r.path ? { skillPath: r.path } : {}), ...(r.ok ? {} : { errorMessage: r.message }) };
    }
    if (action === 'scope') {
        const name = (args.name ?? '').trim();
        const scope = (args.scope ?? '').trim();
        if (!name || !scope)
            return { ok: false, action, errorMessage: 'action=scope 需要 name + scope（global|workspace；转 workspace 时可用 workspace 指定绑定路径，默认当前 cwd）。' };
        const r = await scopeSkill(repo, name, scope, args.workspace ?? args.cwd);
        let note = '';
        if (r.ok) {
            repo.invalidate();
            if (r.path)
                note = await commitAfter(config.repoDir, path.dirname(r.path), 'loreskill: scope ' + name + ' → ' + scope, config);
        }
        const text = r.ok ? r.message + note : r.message;
        return { ok: r.ok, action, text, ...(r.path ? { skillPath: r.path } : {}), ...(r.ok ? {} : { errorMessage: r.message }) };
    }
    if (action === 'distill') {
        const name = (args.name ?? '').trim();
        if (!name)
            return { ok: false, action, errorMessage: 'action=distill 需要 name（kebab-case 新技能名）。' };
        if (!config.sessionsDir)
            return { ok: false, action, errorMessage: 'sessionsDir 为空：会话功能已禁用。' };
        const resolved = await resolveChat();
        if (resolved === undefined) {
            return { ok: false, action, errorMessage: '沉淀模型未配置（设置 → LoreSkill 里选沉淀模型，或配 ~/.skillclaw/config.yaml 的 llm 段）；也可改用 transcript + save 由我手写 SKILL.md。' };
        }
        const source = resolved.source;
        const sel = (args.session ?? 'last').trim() || 'last';
        const sess = await resolveSession(config.sessionsDir, sel);
        if (!sess)
            return { ok: false, action, errorMessage: '找不到会话 "' + sel + '"：先 action=sessions 列最近会话。' };
        try {
            const t = await transcript(sess.file, config.maxTranscriptChars);
            const outcome = await distillAndSave({
                chat: resolved.chat, transcriptText: t.text, name, instruction: args.instruction,
                repo, repoDir: config.repoDir, config,
                saveOpts: {
                    overwrite: args.overwrite === true,
                    ...(args.scope ? { scope: args.scope } : {}),
                    ...(args.workspace ?? args.cwd ? { workspace: (args.workspace ?? args.cwd) ?? '' } : {}),
                    ...(args.cwd ? { originWorkspace: args.cwd } : {}),
                },
            });
            const r = outcome.save;
            const drafted = outcome.drafted;
            const mergeNote = outcome.merged !== undefined
                ? '碎片合并：与既有技能「' + outcome.merged.into + '」同主题（' + outcome.merged.method + ' 相似度 ' + outcome.merged.similarity.toFixed(2) + '），已 LLM 合并两版正文并入该技能（旧版归档 versions/）。'
                : '';
            let note = '';
            if (r.ok) {
                repo.invalidate();
                if (r.path)
                    note = await commitAfter(config.repoDir, path.dirname(r.path), 'loreskill: distill ' + outcome.finalName, config);
            }
            const stripNote = (outcome.stripped ?? 0) > 0 ? '\n污染防护：剥离了 ' + outcome.stripped + ' 行元流程指引（召回提示/插件模板不是技能内容）。' : '';
            const filterNote = t.pluginFiltered > 0 ? '\n蒸馏输入：已排除 ' + t.pluginFiltered + ' 条插件注入消息（召回/提醒不是会话内容）。' : '';
            const text = r.ok
                ? (mergeNote !== '' ? mergeNote + '\n' : '') + r.message + note + stripNote + filterNote + '（端点：' + source + '）\n\n模型成稿预览（前 1200 字符）：\n' + drafted.slice(0, 1200)
                : r.message + stripNote + '\n\n（模型已返回草稿，可改用手动 save；草稿前 800 字符：\n' + drafted.slice(0, 800) + '）';
            return { ok: r.ok, action, text, ...(r.path ? { skillPath: r.path } : {}), ...(r.ok ? {} : { errorMessage: r.message }) };
        }
        catch (e) {
            return { ok: false, action, errorMessage: 'distill 失败：' + String(e) };
        }
    }
    if (action === 'similars') {
        const pairs = await scanSimilars(entries, config);
        if (pairs.length === 0)
            return { ok: true, action, text: '未发现相似技能对（' + (config.retrieval === 'embedding' ? 'embedding cosine ≥ ' + config.dedupeThreshold : 'jaccard ≥ 0.5') + '）。仓内 ' + entries.length + ' 个技能。' };
        const lines = pairs.map(p => '- ' + p.a + ' ≈ ' + p.b + '（' + p.method + ' ' + p.score.toFixed(2) + '）');
        return { ok: true, action, text: '发现 ' + pairs.length + ' 对相似技能：\n' + lines.join('\n') + '\n\n用 action=merge name=<幸存者> absorb=<被吸收者> 执行合并。' };
    }
    if (action === 'merge') {
        const survivor = (args.name ?? '').trim();
        const absorbed = (args.absorb ?? '').trim();
        if (!survivor || !absorbed)
            return { ok: false, action, errorMessage: 'action=merge 需要 name（幸存者技能名）与 absorb（被吸收技能名）。' };
        const resolved = await resolveChat();
        if (resolved === undefined)
            return { ok: false, action, errorMessage: '沉淀模型未配置——合并需要 LLM 融合两版正文（设置 → LoreSkill 选沉淀模型）。' };
        const outcome = await mergeExistingSkills({ chat: resolved.chat, repo, repoDir: config.repoDir, config, survivor, absorbed });
        if (!outcome.ok)
            return { ok: false, action, errorMessage: outcome.message };
        return { ok: true, action, text: outcome.message, name: outcome.survivor ?? survivor };
    }
    if (action === 'crystallize') {
        const name = (args.name ?? '').trim();
        if (!name)
            return { ok: false, action, errorMessage: 'action=crystallize 需要 name（已存在的技能名）。' };
        const r = await crystallize(repo, name);
        let note = '';
        if (r.ok) {
            repo.invalidate();
            const ent = entries.find(e => e.name === name);
            if (ent)
                note = await commitAfter(config.repoDir, ent.dir, 'loreskill: crystallize ' + name, config);
        }
        return { ok: r.ok, action, text: r.message + note, ...(r.cliPath ? { cliPath: r.cliPath } : {}), ...(r.ok ? {} : { errorMessage: r.message }) };
    }
    return { ok: false, action, errorMessage: '未知 action "' + (args.action ?? '') + '"：用 list | search | load | sessions | transcript | save | distill | crystallize | scope。' };
}
export function createLoreskillTool(repo, getConfig, resolveChat, recallTracker) {
    // 每 agent 每技能 load 计数（重复加载检测用；WeakMap 随 agent 销毁回收）
    const loadCounts = new WeakMap();
    return defineTool({
        name: TOOL_NAME,
        description: 'LoreSkill shared skill repo — progressive disclosure without catalog pollution. Actions: "list" (all skills, name+description), "search" with query (relevance-ranked matches), "load" with name (full SKILL.md body + resources), "scope" with name+scope (relabel a skill global↔workspace), "sessions" (recent DSH sessions), "transcript" with name (condensed session log; name = session id prefix or "last"), "save" with name+body (write a skill YOURSELF — you lived this session so you are the best author; pass cli=<python script> in the same call to crystallize stable repeated commands into scripts/cli.py), "distill" with name (+session/instruction; auto-draft via the configured distill model — only for long or busy past sessions you did not live), "crystallize" with name (scaffold scripts/cli.py for an existing skill), "similars" (scan repo for duplicate/fragmented skill pairs), "merge" with name+absorb (merge fragmented skill absorb into survivor name). Use before assuming a capability is missing; load only what the current task needs. AUTHORING RULES for save: write the description capability-first (problem type before domain instance, e.g. "批量读取 xlsx 画分布直方图的流程，实例为字符常规检测" not "字符常规检测数据画图") because retrieval depends on it; keep exact commands/pitfalls verbatim but abstract steps to the problem-class level; record user corrections in a 历史教训 section; never copy tool-usage instructions or recall notices into the body — the body is domain know-how only. Trivial Q&A does not need saving. Scope tagging: always pass cwd=<your current working directory> on list/search: workspace-scoped skills are hidden unless their bound path equals or contains your cwd — omitting cwd hides ALL workspace-scoped skills; when saving/distilling, decide scope by the rule "would this rule hold in a different project?" — pass scope=global (default when omitted) or scope=workspace plus workspace=<abs path> (cwd doubles as workspace when workspace is omitted). When the user corrects you or refines an existing practice, UPDATE the existing skill with overwrite=true instead of creating a duplicate — the old version is archived to versions/vN automatically.',
        parameters: {
            action: { type: 'string', description: '"list" | "search" | "load" | "sessions" | "transcript" | "save" | "distill" | "crystallize" | "scope" | "similars" | "merge"', required: true },
            query: { type: 'string', description: 'Search query text (required for action=search).' },
            name: { type: 'string', description: 'Skill name (load/save/crystallize) or session id prefix|"last" (transcript).' },
            body: { type: 'string', description: 'Full SKILL.md content including --- frontmatter (required for action=save).' },
            k: { type: 'number', description: 'Max results for search/sessions (default: config topK).' },
            session: { type: 'string', description: 'Session id prefix or "last" (action=distill; default "last").' },
            instruction: { type: 'string', description: 'Extra guidance for the distill model (action=distill, optional).' },
            scope: { type: 'string', description: '"global" | "workspace" — visibility tag for save/distill, or target scope for action=scope.' },
            workspace: { type: 'string', description: 'Absolute workspace path bound to a workspace-scoped skill (defaults to cwd when omitted).' },
            cwd: { type: 'string', description: 'Your current working directory — pass it on list/search for workspace filtering and on save/distill as the default workspace/originWorkspace.' },
            absorb: { type: 'string', description: 'Skill name to be absorbed (required for action=merge; merge keeps name= survivor, absorb skill is archived).' },
            cli: { type: 'string', description: 'Python script content written to scripts/cli.py alongside the skill (action=save, optional). Use it for stable commands the session repeated: the agent then calls python3 scripts/cli.py instead of re-deriving long commands.' },
            overwrite: { type: 'boolean', description: 'save/distill: update an existing skill instead of failing; old SKILL.md is archived to versions/vN first.' },
        },
        output: {
            schema: {
                type: 'object', additionalProperties: false,
                properties: {
                    ok: { type: 'boolean' }, action: { type: 'string' }, modeUsed: { type: 'string' },
                    warning: { type: 'string' }, errorMessage: { type: 'string' },
                    totalSkills: { type: 'number' }, name: { type: 'string' }, body: { type: 'string' },
                    truncated: { type: 'boolean' },
                    text: { type: 'string' }, skillPath: { type: 'string' }, cliPath: { type: 'string' },
                    sessions: {
                        type: 'array',
                        items: {
                            type: 'object', additionalProperties: false,
                            properties: {
                                id: { type: 'string' }, createdAt: { type: 'string' }, cwd: { type: 'string' },
                                preset: { type: 'string' }, title: { type: 'string' }, bytes: { type: 'number' },
                            },
                        },
                    },
                    resources: { type: 'array', items: { type: 'string' } },
                    results: {
                        type: 'array',
                        items: {
                            type: 'object', additionalProperties: false,
                            properties: {
                                name: { type: 'string' }, description: { type: 'string' },
                                score: { type: 'number' }, path: { type: 'string' },
                                scope: { type: 'string' }, workspace: { type: 'string' },
                            },
                        },
                    },
                },
            },
            render: (_args, value) => [{ type: 'text', text: render(value) }],
        },
        presentCall: (args) => ({ card: 'generic', title: '📚 LoreSkill ' + String(args.action ?? '') }),
        presentResult: (_args, result) => ({
            card: 'generic',
            title: result.isError ? '📚 LoreSkill 失败' : '📚 LoreSkill',
            content: result.content,
        }),
        async execute(args, exec) {
            const t0 = Date.now();
            let result;
            try {
                result = await executeAction(args, repo, getConfig, resolveChat, exec?.agent);
            }
            catch (e) {
                result = { ok: false, action: String(args?.action ?? ''), errorMessage: 'loreskill 内部异常：' + String(e) };
            }
            // 重复 load 检测（压缩-失忆循环的显式化，Windows 实战教训：同一技能同会话
            // 被 load 3 次，因为压缩后模型忘了已加载）。第二次起在正文前加警示——
            // 内容相同，提醒模型继续工作而不是反复加载。
            if (result.ok && result.action === 'load' && typeof result.name === 'string' && result.body !== undefined) {
                const ag = exec?.agent;
                if (ag !== null && typeof ag === 'object') {
                    let m = loadCounts.get(ag);
                    if (m === undefined) {
                        m = new Map();
                        loadCounts.set(ag, m);
                    }
                    const c = (m.get(result.name) ?? 0) + 1;
                    m.set(result.name, c);
                    if (c >= 2) {
                        result.body = '> ⚠️ 这是本会话第 ' + c + ' 次加载「' + result.name + '」——内容与之前完全相同。若因上下文压缩丢失了它，这次读完直接用，之后不要再重复 load。\n\n' + result.body;
                    }
                }
            }
            // 召回转化：load 命中召回指针注入过的技能 → 记转化（tracker.check 内部去重，一次注入只计一次）
            if (result.ok && result.action === 'load' && typeof result.name === 'string' && recallTracker !== undefined) {
                const conv = recallTracker.check(exec?.agent, result.name);
                if (conv !== undefined)
                    logEvent('info', 'recall.convert', { skill: result.name, latencyMs: conv.latencyMs });
            }
            // 运行日志：只记元数据（动作/成败/耗时/技能名/会话选择器长度），绝不写 query/body 内容
            logEvent(result.ok ? 'info' : 'warn', 'tool', {
                action: result.action,
                ok: result.ok,
                ms: Date.now() - t0,
                ...(result.ok ? {} : { error: (result.errorMessage ?? '').slice(0, 200) }),
                ...(typeof args?.name === 'string' && args.name !== '' && result.action !== 'save' ? { name: args.name.slice(0, 80) } : {}),
                ...(result.modeUsed !== undefined ? { modeUsed: result.modeUsed } : {}),
            });
            return result;
        },
    });
}
