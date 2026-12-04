/**
 * dsh-loreskill —— 会话沉淀管线插件（v2.0 极简架构）。
 *
 * 架构（单向流）：
 *   会话 → loreskill 工具（save/distill）→ ~/.dsh/loreskill/repo/（git 真相源，
 *   versions/ 归档、碎片合并）→ 投影同步 → 原生技能目录（~/.dsh/skills 或
 *   <项目>/.dsh/skills）→ 原生 catalog 收录 → 模型原生加载，dsh-context 统计。
 *
 * 插件只做「写」侧与同步：沉淀工具、投影循环、反思提醒、面板。
 * 「读」侧零代码——v1 时代的召回注入/prompt 索引/search-load 工具动作全部退役
 * （原生投影验证了它们的冗余）。
 *
 * 契约照 dsh-mastermind：inject 硬依赖 tools/systemPrompt；config 层
 * 默认 → cordis.patch.yml config: 覆写 → 用户层（GUI）最高优先。
 */
import { SkillRepo } from './repo.js';
import { createLoreskillTool } from './tool.js';
import { ConfigSchema } from './schema.js';
import { wireApi } from './api.js';
import { composeConfig, readUserConfigSync } from './user-config.js';
import { callChat, readLoreskillLlmConfig } from './distill.js';
import { logEvent, logFile, markPluginInstance } from './log.js';
import { wireDistillReminder } from './reminder.js';
import { resetLocalEmbedder, disposeLocalEmbedder } from './local-embed.js';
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
            // 向量引擎配置变更：模型/镜像变了作废重来（下次使用时按新配置懒加载）
            if ('localEmbeddingModel' in next || 'localEmbeddingMirror' in next) {
                resetLocalEmbedder();
            }
            logEvent('info', 'config.apply', { keys: Object.keys(next).join(',') });
        },
    });
    const disposeTool = ctx.tools.register(createLoreskillTool(repo, () => state.config, resolveChat));
    // 子代理门控（reminder 用）：可见工具集没有 loreskill 的 agent
    // （restricted spawn/fork）不提醒——提醒了也兑现不了。scope key 即 agent 对象本身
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
    // 事件驱动沉淀反思提醒（beta.22）：任务完成+有验证结果时问一次「要不要沉淀」——
    // 体内时机补自觉沉淀的盲区，文案明写「没有就忽略」防凑数。
    const disposeReminder = wireDistillReminder(ctx, {
        getConfig: () => state.config,
        hasTool,
    });
    // 原生投影循环（beta.29）：仓→native 技能目录单向同步。签名驱动——
    // 名字/SKILL.md mtime/scope/workspace/cliMtime 任一变化才真跑投影；
    // 覆盖全部变更源：工具动作、手动编辑、git pull（外部变更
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
    void projectSync();
    const indexTimer = setInterval(() => {
        void projectSync();
    }, 15000);
    // systemPrompt section（v2.0 简化版）：不再注入技能索引——技能在原生 catalog
    // 里模型原生可见。只留沉淀管线的使用指引（save/distill 的时机与纪律）。
    const sectionText = () => {
        return '## LoreSkill 沉淀管线\n\n' +
            '- 本会话中沉淀的技能保存在 LoreSkill 仓（' + state.config.repoDir + '），自动投影进原生技能目录进 catalog——**技能的查找与加载走原生 skill 机制，不需要任何专用工具动作**（v2.0 起 loreskill 工具只做写侧）。\n' +
            '- 当这段会话产生了可复用的做法、排障路径、或用户纠正点时，用 loreskill 工具沉淀：action=save（name + 完整 SKILL.md body，可选 cli 参数固化 scripts/cli.py）亲手撰写——你亲历了会话，你是最好的作者；内容太长太杂才用 action=distill（session 传 last）借沉淀模型成稿。用 sessions / transcript 查阅过往 DSH 会话。\n' +
            '- 撰写纪律：description 先能力/问题类型后领域实例；命令逐字保真；用户纠正记入「历史教训」小节；正文不写工具使用指引。scope 判定：换个项目这条规则还成立吗——成立 global（默认），不成立 scope=workspace + workspace=<abs path>，传 cwd=<你的 cwd>。用户纠正已有实践时必须 overwrite=true 更新同名技能（旧版自动归档 versions/vN），不要另起新名制造碎片。';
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
        sessionsDir: state.config.sessionsDir,
        distill: state.config.distillProvider !== '' ? state.config.distillProvider + '/' + state.config.distillModel : '(fallback config.yaml)',
        projectNative: state.config.projectNative,
        logFile: logFile(),
    });
    console.info('[dsh-loreskill] loaded（api: ' + (api.mounted ? 'mounted' : 'pending') + '）');
    return () => {
        clearInterval(indexTimer);
        disposeTool();
        disposeReminder();
        disposeSection();
        disposeLocalEmbedder();
    };
}
