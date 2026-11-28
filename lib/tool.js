/**
 * tool —— skillclaw 单一工具：search / list / load 等八个动作。
 *
 * 纪律照 dsh-mastermind tools.ts：一切异常回信封值不炸 turn；
 * render 只出文本；load 成功时遥测 inject_count+1。
 * execute 外壳记运行日志（动作/耗时/成败/截断错误），绝不写 query/body 内容。
 */
import { defineTool } from '@deepseek-ai/dsh-tools';
import { search } from './search.js';
import { recordInjection } from './stats.js';
import { listSessions, resolveSession, transcript } from './session.js';
import { callDistillModel, crystallize, saveSkill } from './distill.js';
import { logEvent } from './log.js';
export const TOOL_NAME = 'skillclaw';
function render(value) {
    if (!value.ok)
        return value.errorMessage ?? 'skillclaw failed.';
    if (value.action === 'list' || value.action === 'search') {
        const rows = (value.results ?? []).map((r, i) => {
            const score = r.score !== undefined
                ? '  (score ' + (r.score < 1 ? r.score.toFixed(4) : r.score.toFixed(2)) + ')'
                : '';
            return (i + 1) + '. ' + r.name + ' — ' + r.description + score;
        });
        const head = value.action === 'list'
            ? 'SkillClaw 共享仓共 ' + String(value.totalSkills ?? 0) + ' 个技能：'
            : 'SkillClaw search (' + (value.modeUsed ?? '') + ')，命中 ' + (value.results ?? []).length + ' 条：';
        const warn = value.warning ? '\n\n⚠️ ' + value.warning : '';
        return rows.length === 0 ? head + '\n(无)' + warn : head + '\n' + rows.join('\n') + warn + '\n\n用 skillclaw load <name> 加载正文。';
    }
    if (value.action === 'sessions') {
        const rows = (value.sessions ?? []).map((s, i) => (i + 1) + '. ' + s.id + (s.createdAt ? '  ' + s.createdAt : '') + (s.cwd ? '  cwd=' + s.cwd : '') + (s.title ? '  "' + s.title + '"' : ''));
        const head = 'DSH 会话（' + String((value.sessions ?? []).length) + ' 条，新→旧）：';
        return rows.length === 0 ? head + '\n(无)' : head + '\n' + rows.join('\n') + '\n\n用 skillclaw transcript <id前缀|last> 看内容。';
    }
    if (value.action === 'transcript')
        return '# transcript\n\n' + (value.text ?? '');
    if (value.action === 'save' || value.action === 'crystallize' || value.action === 'distill')
        return value.text ?? '';
    // load
    const res = (value.resources ?? []).length > 0 ? '\n\n---\nresources: ' + (value.resources ?? []).join(', ') : '';
    const trunc = value.truncated ? '\n\n(正文已截断至配置上限)' : '';
    return '# ' + (value.name ?? '') + '\n\n' + (value.body ?? '') + res + trunc;
}
/** 原 execute 主体：按 action 分派。异常由外层 execute 兜底。 */
async function executeAction(args, repo, getConfig, resolveChat) {
    const config = getConfig();
    if (!config.enabled)
        return { ok: false, action: String(args.action ?? ''), errorMessage: 'dsh-skillclaw 已被配置禁用。' };
    const action = (args.action ?? '').toLowerCase();
    const entries = await repo.list();
    const repoNeeded = action === 'list' || action === 'search' || action === 'load' || action === 'save' || action === 'crystallize';
    if (repoNeeded && entries.length === 0 && action !== 'save') {
        return { ok: false, action, errorMessage: 'SkillClaw 共享仓为空或路径不可读：' + config.repoDir + '（检查 repoDir 配置 / 是否已 skills pull）。' };
    }
    if (action === 'list') {
        return {
            ok: true, action, totalSkills: entries.length,
            results: entries.map(e => ({ name: e.name, description: e.description })),
        };
    }
    if (action === 'search') {
        const query = (args.query ?? '').trim();
        if (query === '')
            return { ok: false, action, errorMessage: 'action=search 需要 query 参数。' };
        const k = Math.max(1, Math.floor(args.k ?? config.topK));
        const ranked = await search(entries, query, config);
        return {
            ok: true, action, modeUsed: ranked.modeUsed,
            ...(ranked.warning === undefined ? {} : { warning: ranked.warning }),
            results: ranked.results.slice(0, k),
            totalSkills: entries.length,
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
        const meta = '(' + t.events + ' events' + (t.truncated ? '，截断至 ' + config.maxTranscriptChars + ' 字符' : '') + ')\n\n';
        return { ok: true, action, text: meta + t.text };
    }
    if (action === 'save') {
        const name = (args.name ?? '').trim();
        const body = (args.body ?? '').trim();
        if (!name || !body)
            return { ok: false, action, errorMessage: 'action=save 需要 name（kebab-case）+ body（完整 SKILL.md，含 --- frontmatter）。' };
        const r = await saveSkill(repo, config.repoDir, name, body);
        if (r.ok)
            repo.invalidate();
        return { ok: r.ok, action, text: r.message, ...(r.path ? { skillPath: r.path } : {}), ...(r.ok ? {} : { errorMessage: r.message }) };
    }
    if (action === 'distill') {
        const name = (args.name ?? '').trim();
        if (!name)
            return { ok: false, action, errorMessage: 'action=distill 需要 name（kebab-case 新技能名）。' };
        if (!config.sessionsDir)
            return { ok: false, action, errorMessage: 'sessionsDir 为空：会话功能已禁用。' };
        const resolved = await resolveChat();
        if (resolved === undefined) {
            return { ok: false, action, errorMessage: '沉淀模型未配置（设置 → SkillClaw 里选沉淀模型，或配 ~/.skillclaw/config.yaml 的 llm 段）；也可改用 transcript + save 由我手写 SKILL.md。' };
        }
        const source = resolved.source;
        const sel = (args.session ?? 'last').trim() || 'last';
        const sess = await resolveSession(config.sessionsDir, sel);
        if (!sess)
            return { ok: false, action, errorMessage: '找不到会话 "' + sel + '"：先 action=sessions 列最近会话。' };
        try {
            const t = await transcript(sess.file, config.maxTranscriptChars);
            const drafted = await callDistillModel(resolved.chat, t.text, name, args.instruction);
            const r = await saveSkill(repo, config.repoDir, name, drafted);
            if (r.ok)
                repo.invalidate();
            const text = r.ok
                ? r.message + '（端点：' + source + '）\n\n模型成稿预览（前 1200 字符）：\n' + drafted.slice(0, 1200)
                : r.message + '\n\n（模型已返回草稿，可改用手动 save；草稿前 800 字符：\n' + drafted.slice(0, 800) + '）';
            return { ok: r.ok, action, text, ...(r.path ? { skillPath: r.path } : {}), ...(r.ok ? {} : { errorMessage: r.message }) };
        }
        catch (e) {
            return { ok: false, action, errorMessage: 'distill 失败：' + String(e) };
        }
    }
    if (action === 'crystallize') {
        const name = (args.name ?? '').trim();
        if (!name)
            return { ok: false, action, errorMessage: 'action=crystallize 需要 name（已存在的技能名）。' };
        const r = await crystallize(repo, name);
        if (r.ok)
            repo.invalidate();
        return { ok: r.ok, action, text: r.message, ...(r.cliPath ? { cliPath: r.cliPath } : {}), ...(r.ok ? {} : { errorMessage: r.message }) };
    }
    return { ok: false, action, errorMessage: '未知 action "' + (args.action ?? '') + '"：用 list | search | load | sessions | transcript | save | distill | crystallize。' };
}
export function createSkillclawTool(repo, getConfig, resolveChat) {
    return defineTool({
        name: TOOL_NAME,
        description: 'SkillClaw shared skill repo — progressive disclosure without catalog pollution. Actions: "list" (all skills, name+description), "search" with query (relevance-ranked matches), "load" with name (full SKILL.md body + resources), "sessions" (recent DSH sessions), "transcript" with name (condensed session log; name = session id prefix or "last"), "save" with name+body (distill a conversation into a new draft skill), "distill" with name (+session/instruction; auto-draft SKILL.md via the configured distill model), "crystallize" with name (scaffold scripts/cli.py to solidify stable commands). Use before assuming a capability is missing; load only what the current task needs. When a conversation produced a non-trivial, reusable workflow, offer to distill it into a skill via action=distill (or save if no distill model is configured); trivial Q&A does not need distilling.',
        parameters: {
            action: { type: 'string', description: '"list" | "search" | "load" | "sessions" | "transcript" | "save" | "distill" | "crystallize"', required: true },
            query: { type: 'string', description: 'Search query text (required for action=search).' },
            name: { type: 'string', description: 'Skill name (load/save/crystallize) or session id prefix|"last" (transcript).' },
            body: { type: 'string', description: 'Full SKILL.md content including --- frontmatter (required for action=save).' },
            k: { type: 'number', description: 'Max results for search/sessions (default: config topK).' },
            session: { type: 'string', description: 'Session id prefix or "last" (action=distill; default "last").' },
            instruction: { type: 'string', description: 'Extra guidance for the distill model (action=distill, optional).' },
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
                            },
                        },
                    },
                },
            },
            render: (_args, value) => [{ type: 'text', text: render(value) }],
        },
        presentCall: (args) => ({ card: 'generic', title: '📚 SkillClaw ' + String(args.action ?? '') }),
        presentResult: (_args, result) => ({
            card: 'generic',
            title: result.isError ? '📚 SkillClaw 失败' : '📚 SkillClaw',
            content: result.content,
        }),
        async execute(args) {
            const t0 = Date.now();
            let result;
            try {
                result = await executeAction(args, repo, getConfig, resolveChat);
            }
            catch (e) {
                result = { ok: false, action: String(args?.action ?? ''), errorMessage: 'skillclaw 内部异常：' + String(e) };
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
