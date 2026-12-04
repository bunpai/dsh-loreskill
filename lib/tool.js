/**
 * tool —— loreskill 单一工具：沉淀管线与仓维护（v3.0 极简架构）。
 *
 * v3.0 转向：沉淀模型与 LLM 合并机械全部退役——会话里的 agent 自己就是
 * 最好的作者与合并者（它亲历会话、看得见原生 catalog 里的既有技能名）。
 * 插件只做纯 plumbing：安全的磁盘操作 + git 版本管理 + 投影同步。
 *
 *   原料：sessions / transcript（查阅过往会话，自己读了自己写）
 *   沉淀：save / crystallize / scope
 *   维护：delete（移入 .trash 可恢复——配合 save(overwrite) 完成合并：
 *         agent 判断两技能同主题 → 融合正文 overwrite 幸存者 → delete 被吸收者）
 *
 * 纪律照 dsh-mastermind tools.ts：一切异常回信封值不炸 turn；
 * execute 外壳记运行日志（动作/耗时/成败/截断错误），绝不写 query/body 内容。
 */
import { defineTool } from '@deepseek-ai/dsh-tools';
import { defaultSessionsDir } from './config.js';
import { expandHome } from './repo.js';
import { listSessions, resolveSession, transcript } from './session.js';
import { crystallize, deleteSkill, saveSkill, scopeSkill, stripLoreskillBoilerplate } from './skills.js';
import { gitAutoCommit } from './gitops.js';
import path from 'node:path';
import { stat } from 'node:fs/promises';
import { logEvent } from './log.js';
export const TOOL_NAME = 'loreskill';
/** transcript 摘要上限字符数（v3.1 起硬编码——原 maxTranscriptChars 配置键退役） */
const TRANSCRIPT_MAX_CHARS = 16000;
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
    return value.text ?? '';
}
/** 写盘后 git 提交（config 允许时）；返回追加到工具消息里的说明串 */
async function commitAfter(repoDir, skillDir, message, config) {
    if (!config.gitCommit)
        return '';
    const note = await gitAutoCommit(skillDir, message, [skillDir], { initRoot: expandHome(config.repoDir) });
    return '\n' + note;
}
/** 按 action 分派的主体。异常由外层 execute 兜底。 */
export async function executeAction(args, repo, getConfig, agent) {
    const config = getConfig();
    if (!config.enabled)
        return { ok: false, action: String(args.action ?? ''), errorMessage: 'dsh-loreskill 已被配置禁用。' };
    const action = (args.action ?? '').toLowerCase();
    const entries = await repo.list();
    if (action === 'sessions' || action === 'transcript') {
        if (action === 'sessions') {
            const k = Math.max(1, Math.floor(args.k ?? config.topK));
            const list = await listSessions(defaultSessionsDir(), k);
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
        const sess = await resolveSession(defaultSessionsDir(), sel);
        if (!sess)
            return { ok: false, action, errorMessage: '找不到会话 "' + sel + '"：先 action=sessions 列最近会话。' };
        const t = await transcript(sess.file, TRANSCRIPT_MAX_CHARS);
        const meta = '(' + t.events + ' events' + (t.pluginFiltered > 0 ? '，已排除 ' + t.pluginFiltered + ' 条插件注入' : '') + (t.truncated ? '，截断至 ' + TRANSCRIPT_MAX_CHARS + ' 字符' : '') + ')\n\n';
        return { ok: true, action, text: meta + t.text };
    }
    // 写侧动作需要仓可读（save 除外——空仓也能写第一个技能）
    if ((action === 'crystallize' || action === 'scope' || action === 'delete') && entries.length === 0) {
        let dirState = 'missing';
        try {
            const st = await stat(expandHome(config.repoDir));
            dirState = st.isDirectory() ? 'empty' : 'notdir';
        }
        catch {
            dirState = 'missing';
        }
        const msg = dirState === 'empty'
            ? 'LoreSkill 仓目录存在但还没有任何技能：' + config.repoDir + '（先用 save 沉淀）。'
            : 'LoreSkill 仓路径不存在或不可读：' + config.repoDir + '（检查 repoDir 配置项）。';
        return { ok: false, action, errorMessage: msg };
    }
    if (action === 'save') {
        const name = (args.name ?? '').trim();
        let body = (args.body ?? '').trim();
        if (!name || !body)
            return { ok: false, action, errorMessage: 'action=save 需要 name（kebab-case）+ body（完整 SKILL.md，含 --- frontmatter）。' };
        // 元流程污染剥离：插件指引/提醒话术不是技能内容
        const strip = stripLoreskillBoilerplate(body);
        body = strip.body;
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
        const stripNote = strip.stripped > 0 ? '\n⚠️ 已剥离 ' + strip.stripped + ' 行元流程污染（loreskill 工具指引/提醒话术不是技能内容）。' : '';
        const text = r.ok ? r.message + note + stripNote : r.message;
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
    if (action === 'delete') {
        const name = (args.name ?? '').trim();
        if (!name)
            return { ok: false, action, errorMessage: 'action=delete 需要 name（要删除的技能名——移入 .trash 可恢复）。' };
        const r = await deleteSkill(repo, config.repoDir, name);
        let note = '';
        if (r.ok) {
            repo.invalidate();
            if (r.path)
                note = await commitAfter(config.repoDir, r.path, 'loreskill: delete ' + name, config);
        }
        const text = r.ok ? r.message + note : r.message;
        return { ok: r.ok, action, text, ...(r.ok ? {} : { errorMessage: r.message }) };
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
    return { ok: false, action, errorMessage: '未知 action "' + (args.action ?? '') + '"：用 sessions | transcript | save | crystallize | scope | delete。（v3.0 起沉淀模型退役——distill/merge/similars 已删除：技能正文由你亲手撰写，合并用 save(overwrite)+delete 两步完成。）' };
}
export function createLoreskillTool(repo, getConfig) {
    return defineTool({
        name: TOOL_NAME,
        description: 'LoreSkill skill repository — write-side pipeline for distilling sessions into reusable skills. Skills are READ via the native catalog (the repo is projected into native skill directories automatically); this tool is for the WRITE side. Actions: "save" with name+body (write a skill YOURSELF — you lived this session so you are the best author; pass cli=<python script> in the same call to crystallize stable repeated commands into scripts/cli.py), "sessions" (recent DSH sessions), "transcript" with name (condensed session log as raw material for distilling a PAST session you did not live; name = session id prefix or "last"), "crystallize" with name (scaffold scripts/cli.py for an existing skill), "scope" with name+scope (relabel a skill global↔workspace), "delete" with name (move a skill to .trash — recoverable; use with save(overwrite) to complete a merge: when two skills cover the same topic, fuse their content into the survivor with overwrite=true, then delete the absorbed one). AUTHORING RULES for save: write the description capability-first (problem type before domain instance, e.g. "批量读取 xlsx 画分布直方图的流程，实例为字符常规检测" not "字符常规检测数据画图") because retrieval depends on it; keep exact commands/pitfalls verbatim but abstract steps to the problem-class level; record user corrections in a 历史教训 section; never copy tool-usage instructions or plugin notices into the body — the body is domain know-how only. Trivial Q&A does not need saving. Before saving, CHECK the native catalog for an existing same-topic skill — update it with overwrite=true instead of creating a fragmented duplicate. Scope tagging: decide by the rule "would this rule hold in a different project?" — pass scope=global (default) or scope=workspace plus workspace=<abs path> (cwd doubles as workspace when omitted; pass cwd=<your cwd>). When the user corrects a practice you must UPDATE the existing skill with overwrite=true (old version archived to versions/vN) instead of duplicating.',
        parameters: {
            action: { type: 'string', description: '"save" | "sessions" | "transcript" | "crystallize" | "scope" | "delete"', required: true },
            name: { type: 'string', description: 'Skill name (save/crystallize/scope/delete) or session id prefix|"last" (transcript).' },
            body: { type: 'string', description: 'Full SKILL.md content including --- frontmatter (required for action=save).' },
            k: { type: 'number', description: 'Max results for sessions (default: config topK).' },
            scope: { type: 'string', description: '"global" | "workspace" — visibility tag for save, or target scope for action=scope.' },
            workspace: { type: 'string', description: 'Absolute workspace path bound to a workspace-scoped skill (defaults to cwd when omitted).' },
            cwd: { type: 'string', description: 'Your current working directory — passed on save as the default workspace/originWorkspace.' },
            cli: { type: 'string', description: 'Python script content written to scripts/cli.py alongside the skill (action=save, optional). Use it for stable commands the session repeated: the agent then calls python3 scripts/cli.py instead of re-deriving long commands.' },
            overwrite: { type: 'boolean', description: 'save: update an existing skill instead of failing; old SKILL.md is archived to versions/vN first.' },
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
                result = await executeAction(args, repo, getConfig, exec?.agent);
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
