/**
 * tool —— loreskill 单一工具：沉淀管线与仓维护（v2.0 极简架构）。
 *
 * v2.0 架构转向：技能的「读」由原生投影接管（仓 → ~/.dsh/skills → 原生
 * catalog → 模型原生加载，统计由 dsh-context 接续），本工具只剩「写」侧：
 *   沉淀：save / distill / crystallize / scope
 *   原料：sessions / transcript
 *   维护：similars / merge
 * list/search/load 三动作随召回体系一并退役——原生 catalog 就是列表，
 * 原生检索就是搜索，原生加载就是读取。
 *
 * 纪律照 dsh-mastermind tools.ts：一切异常回信封值不炸 turn；
 * execute 外壳记运行日志（动作/耗时/成败/截断错误），绝不写 query/body 内容。
 */
import { defineTool } from '@deepseek-ai/dsh-tools';
import { expandHome } from './repo.js';
import { listSessions, resolveSession, transcript } from './session.js';
import { crystallize, distillAndSave, enrichSkillTriggers, saveSkill, scopeSkill, stripLoreskillBoilerplate } from './distill.js';
import { scanSimilars, mergeExistingSkills } from './merge.js';
import { gitAutoCommit } from './gitops.js';
import path from 'node:path';
import { stat } from 'node:fs/promises';
import { logEvent } from './log.js';
export const TOOL_NAME = 'loreskill';
function render(value) {
    if (!value.ok)
        return value.errorMessage ?? 'loreskill failed.';
    if (value.action === 'sessions') {
        const rows = (value.sessions ?? []).map((s, i) => (i + 1) + '. ' + s.id + (s.createdAt ? '  ' + s.createdAt : '') + (s.cwd ? '  cwd=' + s.cwd : '') + (s.title ? '  "' + s.title + '"' : ''));
        const head = 'DSH 会话（' + String((value.sessions ?? []).length) + ' 条，新→旧）：';
        return rows.length === 0 ? head + '\n(无)' : head + '\n' + rows.join('\n') + '\n\n用 loreskill transcript <id前缀|last> 看内容。';
    }
    if (value.action === 'transcript')
        return '# transcript\n\n' + (value.text ?? '');
    // save / distill / crystallize / scope / similars / merge 都是预格式化文本
    return value.text ?? '';
}
/** 写盘后 git 提交（config 允许时）；返回追加到工具消息里的说明串 */
async function commitAfter(repoDir, skillDir, message, config) {
    if (!config.gitCommit)
        return '';
    const note = await gitAutoCommit(skillDir, message, [skillDir], { initRoot: expandHome(config.repoDir) });
    return '\n' + note;
}
/** 原 execute 主体：按 action 分派。异常由外层 execute 兜底。 */
export async function executeAction(args, repo, getConfig, resolveChat, agent) {
    const config = getConfig();
    if (!config.enabled)
        return { ok: false, action: String(args.action ?? ''), errorMessage: 'dsh-loreskill 已被配置禁用。' };
    const action = (args.action ?? '').toLowerCase();
    const entries = await repo.list();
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
        const sel = (args.name ?? '').trim();
        if (sel === '')
            return { ok: false, action, errorMessage: 'action=transcript 需要 name（session id 前缀）或 "last"。' };
        const sess = await resolveSession(config.sessionsDir, sel);
        if (!sess)
            return { ok: false, action, errorMessage: '找不到会话 "' + sel + '"：先 action=sessions 列最近会话。' };
        const t = await transcript(sess.file, config.maxTranscriptChars);
        const meta = '(' + t.events + ' events' + (t.pluginFiltered > 0 ? '，已排除 ' + t.pluginFiltered + ' 条插件注入' : '') + (t.truncated ? '，截断至 ' + config.maxTranscriptChars + ' 字符' : '') + ')\n\n';
        return { ok: true, action, text: meta + t.text };
    }
    // 写侧动作需要仓可读（save 除外——空仓也能写第一个技能）
    if ((action === 'crystallize' || action === 'scope' || action === 'merge' || action === 'similars') && entries.length === 0) {
        let dirState = 'missing';
        try {
            const st = await stat(expandHome(config.repoDir));
            dirState = st.isDirectory() ? 'empty' : 'notdir';
        }
        catch {
            dirState = 'missing';
        }
        const msg = dirState === 'empty'
            ? 'LoreSkill 仓目录存在但还没有任何技能：' + config.repoDir + '（先用 distill/save 沉淀）。'
            : 'LoreSkill 仓路径不存在或不可读：' + config.repoDir + '（检查 repoDir 配置项）。';
        return { ok: false, action, errorMessage: msg };
    }
    if (action === 'save') {
        const name = (args.name ?? '').trim();
        let body = (args.body ?? '').trim();
        if (!name || !body)
            return { ok: false, action, errorMessage: 'action=save 需要 name（kebab-case）+ body（完整 SKILL.md，含 --- frontmatter）。' };
        // 元流程污染剥离（beta.21）：召回提示/插件指引不是技能内容
        const strip = stripLoreskillBoilerplate(body);
        body = strip.body;
        // 触发短语富化（beta.21）：生成「用户可能的说法」注入正文——原生 catalog
        // 的检索命中面扩面。失败静默跳过（增强不是必需）。
        let enrichNote = '';
        if (config.enrichTriggers) {
            const resolved = await resolveChat();
            if (resolved !== undefined) {
                const section = await enrichSkillTriggers(resolved.chat, body);
                if (section !== null) {
                    body = body.trimEnd() + section;
                    enrichNote = '\n触发富化：已生成触发短语注入正文。';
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
            return { ok: true, action, text: '未发现相似技能对（cosine/jaccard 阈值内）。仓内 ' + entries.length + ' 个技能。' };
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
    return { ok: false, action, errorMessage: '未知 action "' + (args.action ?? '') + '"：用 sessions | transcript | save | distill | crystallize | scope | similars | merge。（v2.0 起技能的查找与加载由原生 catalog 接管，不再有 list/search/load。）' };
}
export function createLoreskillTool(repo, getConfig, resolveChat) {
    return defineTool({
        name: TOOL_NAME,
        description: 'LoreSkill skill repository — write-side pipeline for distilling sessions into reusable skills. Skills are READ via the native catalog (the repo is projected into native skill directories automatically); this tool is for the WRITE side. Actions: "save" with name+body (write a skill YOURSELF — you lived this session so you are the best author; pass cli=<python script> in the same call to crystallize stable repeated commands into scripts/cli.py), "distill" with name (+session/instruction; auto-draft via the configured distill model — only for long or busy past sessions you did not live), "sessions" (recent DSH sessions), "transcript" with name (condensed session log; name = session id prefix or "last"), "crystallize" with name (scaffold scripts/cli.py for an existing skill), "scope" with name+scope (relabel a skill global↔workspace), "similars" (scan repo for duplicate/fragmented skill pairs), "merge" with name+absorb (merge fragmented skill absorb into survivor name). AUTHORING RULES for save: write the description capability-first (problem type before domain instance, e.g. "批量读取 xlsx 画分布直方图的流程，实例为字符常规检测" not "字符常规检测数据画图") because retrieval depends on it; keep exact commands/pitfalls verbatim but abstract steps to the problem-class level; record user corrections in a 历史教训 section; never copy tool-usage instructions or plugin notices into the body — the body is domain know-how only. Trivial Q&A does not need saving. Scope tagging: when saving/distilling, decide scope by the rule "would this rule hold in a different project?" — pass scope=global (default when omitted) or scope=workspace plus workspace=<abs path> (cwd doubles as workspace when workspace is omitted; pass cwd=<your cwd> so the binding is recorded). When the user corrects a practice you must UPDATE the existing skill with overwrite=true (old version archived to versions/vN) instead of duplicating.',
        parameters: {
            action: { type: 'string', description: '"save" | "distill" | "sessions" | "transcript" | "crystallize" | "scope" | "similars" | "merge"', required: true },
            name: { type: 'string', description: 'Skill name (save/distill/crystallize/scope/merge survivor) or session id prefix|"last" (transcript).' },
            body: { type: 'string', description: 'Full SKILL.md content including --- frontmatter (required for action=save).' },
            k: { type: 'number', description: 'Max results for sessions (default: config topK).' },
            session: { type: 'string', description: 'Session id prefix or "last" (action=distill; default "last").' },
            instruction: { type: 'string', description: 'Extra guidance for the distill model (action=distill, optional).' },
            scope: { type: 'string', description: '"global" | "workspace" — visibility tag for save/distill, or target scope for action=scope.' },
            workspace: { type: 'string', description: 'Absolute workspace path bound to a workspace-scoped skill (defaults to cwd when omitted).' },
            cwd: { type: 'string', description: 'Your current working directory — passed on save/distill as the default workspace/originWorkspace.' },
            absorb: { type: 'string', description: 'Skill name to be absorbed (required for action=merge; merge keeps name= survivor, absorb skill is archived).' },
            cli: { type: 'string', description: 'Python script content written to scripts/cli.py alongside the skill (action=save, optional). Use it for stable commands the session repeated: the agent then calls python3 scripts/cli.py instead of re-deriving long commands.' },
            overwrite: { type: 'boolean', description: 'save/distill: update an existing skill instead of failing; old SKILL.md is archived to versions/vN first.' },
        },
        output: {
            schema: {
                type: 'object', additionalProperties: false,
                properties: {
                    ok: { type: 'boolean' }, action: { type: 'string' },
                    warning: { type: 'string' }, errorMessage: { type: 'string' },
                    name: { type: 'string' },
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
            // 运行日志：只记元数据（动作/成败/耗时/技能名），绝不写 body/transcript 内容
            logEvent(result.ok ? 'info' : 'warn', 'tool', {
                action: result.action,
                ok: result.ok,
                ms: Date.now() - t0,
                ...(result.ok ? {} : { error: (result.errorMessage ?? '').slice(0, 200) }),
                ...(typeof args?.name === 'string' && args.name !== '' && result.action !== 'save' ? { name: args.name.slice(0, 80) } : {}),
            });
            return result;
        },
    });
}
