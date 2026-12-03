/**
 * dsh-loreskill —— LoreSkill 共享技能仓的渐进式披露插件。
 *
 * 架构：一个 loreskill 工具 + 一行 systemPrompt 提示。
 * 技能不进 catalog、不占常驻上下文；load 回写 skill_stats.json 让
 * LoreSkill 的 push 质量门与演化回路照常工作。
 * 动作：list/search/load 查仓；sessions/transcript 看 DSH 会话；
 * save 会话沉淀为 draft 技能；crystallize 把稳定部分固化成 scripts/cli.py。
 *
 * 契约照 dsh-mastermind：inject 硬依赖 tools/systemPrompt；config 层
 * 默认 → cordis.patch.yml config: 覆写。
 */
import { SkillRepo, expandHome } from './repo.js';
import { createLoreskillTool } from './tool.js';
import { ConfigSchema } from './schema.js';
import { wireApi } from './api.js';
import { composeConfig, readUserConfigSync } from './user-config.js';
import { callChat, readLoreskillLlmConfig } from './distill.js';
import { logEvent, logFile, markPluginInstance } from './log.js';
import { createRecallTracker, wireDistillReminder, wireRecall } from './recall.js';
import { preloadLocalEmbedder, resetLocalEmbedder, disposeLocalEmbedder } from './local-embed.js';
import { projectAll } from './project.js';
import { readFileSync } from 'node:fs';
/** 插件版本（读包根 package.json；失败 'unknown'）——诊断横幅与 ?view=diag 用 */
export function pluginVersion() {
    try {
        const j = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
        return typeof j.version === 'string' ? j.version : 'unknown';
    }
    catch {
        return 'unknown';
    }
}
export const name = 'dsh-loreskill';
export const inject = ['tools', 'llm', 'systemPrompt'];
/** 走 DSH 模型目录路由的单轮调用（照 dsh-mastermind ctx.llm.stream 用法）。 */
async function chatViaDshLlm(llm, provider, model, sys, user) {
    const stream = llm.stream({
        provider, model, system: sys,
        messages: [{ role: 'user', content: [{ type: 'text', text: user }] }],
    });
    let text = '';
    for await (const chunk of stream) {
        if (chunk.type === 'text-delta' && typeof chunk.text === 'string')
            text += chunk.text;
        else if (chunk.type === 'finish') {
            const kind = chunk.reason?.kind ?? 'stop';
            if (kind === 'aborted' || kind === 'error') {
                // 终局原因细化：failure 对象截断序列化——glm 系偶发流式错误排障要看细节（m05124 Windows 日志分析）
                let detail = '';
                try {
                    const f = chunk.reason?.failure;
                    if (f !== undefined)
                        detail = '：' + JSON.stringify(f).slice(0, 200);
                }
                catch { /* 序列化失败就算了 */ }
                throw new Error('沉淀模型流式异常终局（' + kind + '）' + detail);
            }
        }
    }
    if (text.trim() === '')
        throw new Error('沉淀模型返回空内容');
    return text;
}
export { ConfigSchema as Config };
export function apply(ctx, patchConfig) {
    // patchConfig 已被 ConfigSchema 补齐缺省——本插件用户层（GUI）最高优先，
    // patch 只当初始值，无需区分字面键：直接全量当组合层喂合成。
    const patch = (patchConfig ?? {});
    // 三层：默认 → 组合层（初始值）→ 用户层（GUI 写回，胜出）
    const state = { user: readUserConfigSync(), config: composeConfig(readUserConfigSync(), patch) };
    const locked = new Set();
    const repo = new SkillRepo(state.config.repoDir, state.config.rescanIntervalMs);
    // 沉淀模型解析：DSH 模型目录（distillProvider/distillModel）优先，
    // 空则回退 ~/.skillclaw/config.yaml 的 llm 段（与上游 SkillClaw 共用一个模型）。
    const resolveChat = async () => {
        const c = state.config;
        if (c.distillProvider !== '' && c.distillModel !== '') {
            const llm = ctx.llm;
            return { chat: (sys, user) => chatViaDshLlm(llm, c.distillProvider, c.distillModel, sys, user), source: 'DSH 模型 ' + c.distillProvider + '/' + c.distillModel };
        }
        const fb = await readLoreskillLlmConfig();
        if (fb !== undefined)
            return { chat: (sys, user, temperature) => callChat(fb, sys, user, temperature ?? 0.3), source: '~/.skillclaw/config.yaml 的 llm 段' };
        return undefined;
    };
    const api = wireApi(ctx, {
        version: pluginVersion(),
        getConfig: () => state.config,
        getUser: () => state.user,
        locked,
        repo,
        getProjection: () => lastProjection,
        /** 稀疏化：只保留与「默认+patch」基线不同的键——避免全量快照吞掉未来 patch 更新（顾问审核修正版） */
        sparseUser: (user) => {
            const baseline = composeConfig({}, patch);
            const out = {};
            for (const k of Object.keys(user)) {
                if (user[k] !== baseline[k])
                    out[k] = user[k];
            }
            return out;
        },
        applyUser: (next) => {
            state.user = next;
            state.config = composeConfig(next, patch);
            repo.configure(state.config.repoDir, state.config.rescanIntervalMs);
            // 向量引擎配置变更：模型/镜像/开关变了作废重来，按新配置重新预热
            if ('retrieval' in next || 'localEmbeddingModel' in next || 'localEmbeddingMirror' in next) {
                resetLocalEmbedder();
                preloadLocalEmbedder(state.config);
            }
            logEvent('info', 'config.apply', { keys: Object.keys(next).join(','), retrieval: state.config.retrieval });
        },
    });
    const recallTracker = createRecallTracker();
    const disposeTool = ctx.tools.register(createLoreskillTool(repo, () => state.config, resolveChat, recallTracker));
    // 子代理门控（recall 与 reminder 共享）：可见工具集没有 loreskill 的 agent
    // （restricted spawn/fork）不注——指针无法兑现就是垃圾。scope key 即 agent 对象本身
    // （agent-loop createScope(loopCtx, this)），tools.get 与 presentation/dispatch
    // 走同一可见性解析器，restriction 语义正确。
    const hasTool = (agent) => {
        try {
            if (agent === null || typeof agent !== 'object')
                return false;
            const t = ctx.tools;
            if (typeof t.get !== 'function')
                return true; // 老宿主无此方法 → fail-open 保旧行为
            return t.get('loreskill', agent) !== undefined;
        }
        catch {
            return true;
        }
    };
    const disposeRecall = wireRecall(ctx, {
        getConfig: () => state.config,
        repo,
        tracker: recallTracker,
        hasTool,
    });
    // 周期沉淀反思提醒（beta.18）：hermes 式每 N 轮问一次「要不要沉淀」——
    // 体内时机补外部裁判的盲区，文案明写「没有就忽略」防凑数。
    const disposeReminder = wireDistillReminder(ctx, {
        getConfig: () => state.config,
        hasTool,
    });
    // 本地向量引擎后台预热（beta.24）：冷启动含下载 ~5s，不能阻塞插件加载——
    // fire-and-forget，recall 在 ready 前静默走纯 BM25；失败安静留痕。
    preloadLocalEmbedder(state.config);
    // ---- system prompt 技能索引（召回修复的核心）----
    // 教训（Windows beta.4 实测）：纯渐进式披露 = 模型看不见仓里有什么 → 永远不主动
    // search → 沉淀了但零调用。Lauren 播客方法论：描述必须在 context 里可见，模型靠
    // 识别而非探索。systemPrompt section 的 text 支持函数形式（每次组装时求值），
    // 但要求同步——repo.list() 是异步的，故用后台定时器维护同步快照。
    let promptEntries = [];
    let promptIndexSig = '';
    const refreshPromptEntries = () => {
        void repo.list().then(entries => {
            promptEntries = entries;
            // 索引观测：内容变化时落一条 debug 日志——他机排障时确认索引确实建起来了
            const sig = entries.map(e => e.name).join(',');
            if (sig !== promptIndexSig) {
                promptIndexSig = sig;
                logEvent('debug', 'prompt.index', { count: entries.length, names: sig.slice(0, 200) });
            }
        }).catch(() => undefined);
    };
    // 原生投影循环（beta.29）：仓→native 技能目录单向同步。签名驱动——
    // 名字/SKILL.md mtime/scope/workspace/cliMtime 任一变化才真跑投影；
    // 覆盖全部变更源：工具动作、auto-distill、手动编辑、git pull（外部变更
    // 靠 15s 轮询收敛，不追即时——投影不是热路径）。
    let projectSig = '';
    let projecting = false;
    let lastProjection = undefined;
    const projectSync = async () => {
        if (!state.config.projectNative || projecting)
            return;
        projecting = true;
        try {
            const entries = await repo.list();
            const sig = entries.map(e => e.name + '@' + e.mtimeMs + ':' + (e.scope ?? '') + ':' + (e.workspace ?? '') + ':' + e.cliMtimeMs).join('|');
            if (sig === projectSig)
                return;
            projectSig = sig;
            lastProjection = await projectAll(entries, { workspaceEnabled: state.config.projectWorkspace });
        }
        catch (e) {
            logEvent('warn', 'project.error', { error: String(e).slice(0, 200) });
        }
        finally {
            projecting = false;
        }
    };
    refreshPromptEntries();
    void projectSync();
    const indexTimer = setInterval(() => {
        refreshPromptEntries();
        void projectSync();
    }, 15000);
    /** 单行截断描述（索引行用） */
    const oneLine = (s, cap) => {
        const flat = s.replace(/\s+/g, ' ').trim();
        return flat.length <= cap ? flat : flat.slice(0, cap - 1) + '…';
    };
    const sectionText = () => {
        const head = '## LoreSkill shared skill repo\n\n- Additional skills live in a LoreSkill shared repo (' + expandHome(state.config.repoDir) + ') and are NOT in the skill catalog. Call the loreskill tool: list / search / load to read skills; sessions / transcript to inspect past DSH sessions; save (name + full SKILL.md body, optional cli) to write a skill yourself — you lived the session so you are the best author; distill (name, optional session/instruction) to auto-draft via the configured distill model, only for long past sessions you did not live; crystallize (name) to scaffold scripts/cli.py for stable commands; scope (name + scope) to relabel a skill global↔workspace.\n- Scope tags: always pass cwd=<your cwd> on list/search: workspace-scoped skills only show when their bound path equals or contains your cwd, and omitting cwd hides all of them; when saving decide scope by this test: would the rule hold in a different project? If yes use global (default); if no use workspace with workspace=<abs path>. When the user corrects a practice you must UPDATE the existing skill with overwrite=true (old version archived to versions/vN) instead of duplicating.';
        const cap = state.config.promptIndexMaxSkills;
        if (cap <= 0 || promptEntries.length === 0) {
            return head + '\n- BEFORE answering how-to/experience/套路-style questions or starting non-trivial work, run loreskill action=search with the task keywords: distilled skills hold proven know-how that beats re-deriving it.';
        }
        const lines = [];
        const shown = promptEntries.slice(0, cap);
        for (const e of shown) {
            const desc = oneLine(e.description, 90);
            const wsTag = e.scope === 'workspace' && e.workspace !== undefined && e.workspace !== '' ? ' ◈ workspace: ' + e.workspace : '';
            lines.push('- **' + e.name + '**' + wsTag + ' — ' + desc);
        }
        const more = promptEntries.length - shown.length;
        if (more > 0)
            lines.push('- …以及 ' + more + ' 个更多——用 loreskill action=search 按关键词查找');
        return head + '\n\n### Repo skills (' + promptEntries.length + ')\n' + lines.join('\n') + '\n\n- When the user task matches ANY skill listed above, you MUST call loreskill action=load with its exact name BEFORE acting on the task — these skills are distilled from past sessions and hold proven know-how that beats re-deriving it. The list may be incomplete for large repos: for how-to/experience/套路-style questions also run loreskill action=search with the task keywords.';
    };
    const disposeSection = ctx.systemPrompt.section({
        name: 'dsh-loreskill',
        order: 560,
        text: sectionText,
    });
    // 实例标记：此后本进程日志条目带 src=plugin@<version>，
    // 与裸 import 的测试/脚本（src=direct）区分——面板聚合只认 plugin。
    markPluginInstance(pluginVersion());
    // 启动横幅：他机排障时第一眼要看的东西——版本、平台、关键路径与生效配置（无密钥无内容）
    logEvent('info', 'plugin.load', {
        version: pluginVersion(),
        node: process.version,
        platform: process.platform + '/' + process.arch,
        api: api.mounted ? 'mounted' : 'pending',
        repoDir: state.config.repoDir,
        statsFile: state.config.statsFile,
        sessionsDir: state.config.sessionsDir,
        retrieval: state.config.retrieval,
        topK: state.config.topK,
        distill: state.config.distillProvider !== '' ? state.config.distillProvider + '/' + state.config.distillModel : '(fallback config.yaml)',
        localEmbed: state.config.retrieval === 'localembedding' ? state.config.localEmbeddingModel : '(n/a)',
        logFile: logFile(),
    });
    console.info('[dsh-loreskill] loaded（api: ' + (api.mounted ? 'mounted' : 'pending') + '）');
    return () => {
        clearInterval(indexTimer);
        disposeTool();
        disposeRecall();
        disposeReminder();
        disposeSection();
        disposeLocalEmbedder();
    };
}
