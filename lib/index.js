/**
 * dsh-loreskill —— 会话沉淀管线插件（v3.0 极简架构）。
 *
 * 架构（单向流）：
 *   会话 → 会话内 agent 亲手撰写（它就是最好的作者，无需独立沉淀模型）
 *   → loreskill save → ~/.dsh/loreskill/repo/（git 真相源，versions/ 归档）
 *   → 投影同步 → 原生技能目录（~/.dsh/skills 或 <项目>/.dsh/skills）
 *   → 原生 catalog 收录 → 模型原生加载 → usage 计数（会话日志扫描，双路径）。
 *
 * v3.0 删除：沉淀模型链（distillProvider/Model、config.yaml 回退）、
 * embedding 全链（本地/远端向量、embed-worker、300MB onnxruntime 依赖）、
 * LLM 合并机械（similars/merge 动作）、distill 动作、触发富化。
 * 合并交给会话 agent 的判断力：save(overwrite)+delete 两步完成。
 *
 * 契约照 dsh-mastermind：inject 硬依赖 tools/systemPrompt；config 层
 * 默认 → cordis.patch.yml config: 覆写 → 用户层（GUI）最高优先。
 */
import { defaultSessionsDir } from './config.js';
import { SkillRepo } from './repo.js';
import { createLoreskillTool } from './tool.js';
import { ConfigSchema } from './schema.js';
import { wireApi } from './api.js';
import { composeConfig, readUserConfigSync } from './user-config.js';
import { logEvent, logFile, markPluginInstance } from './log.js';
import { wireDistillReminder } from './reminder.js';
import { scanUsage } from './usage.js';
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
export const inject = ['tools', 'systemPrompt'];
export { ConfigSchema as Config };
export function apply(ctx, patchConfig) {
    // patchConfig 已被 ConfigSchema 补齐缺省——本插件用户层（GUI）最高优先，
    // patch 只当初始值，无需区分字面键：直接全量当组合层喂合成。
    const patch = (patchConfig ?? {});
    // 三层：默认 → 组合层（初始值）→ 用户层（GUI 写回，胜出）
    const state = { user: readUserConfigSync(), config: composeConfig(readUserConfigSync(), patch) };
    const locked = new Set();
    const repo = new SkillRepo(state.config.repoDir, state.config.rescanIntervalMs);
    const api = wireApi(ctx, {
        version: pluginVersion(),
        getConfig: () => state.config,
        getUser: () => state.user,
        locked,
        repo,
        getProjection: () => lastProjection,
        /** 稀疏化：只保留与「默认+patch」基线不同的键——避免全量快照吞掉未来 patch 更新 */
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
            logEvent('info', 'config.apply', { keys: Object.keys(next).join(',') });
        },
    });
    const disposeTool = ctx.tools.register(createLoreskillTool(repo, () => state.config));
    // 子代理门控（reminder 用）：可见工具集没有 loreskill 的 agent
    // （restricted spawn/fork）不提醒——提醒了也兑现不了。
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
    // 事件驱动沉淀反思提醒：任务完成+有验证结果时问一次「要不要沉淀」——
    // 体内时机补自觉沉淀的盲区，文案明写「没有就忽略」防凑数。
    const disposeReminder = wireDistillReminder(ctx, {
        getConfig: () => state.config,
        hasTool,
    });
    // 加载计数（v3.1）：照 dsh-context 方式扫描会话日志——agent 调 skill 工具
    // 与用户直调 /name 两条路径全覆盖，不依赖任何事件钩子。启动扫一次 +
    // 10 分钟间隔 + 面板读取过期重扫（api.ts 侧触发）。增量水印，后台异步。
    const runUsageScan = () => {
        if (!state.config.usageScanning)
            return;
        void scanUsage(defaultSessionsDir());
    };
    runUsageScan();
    const usageTimer = setInterval(runUsageScan, 10 * 60 * 1000);
    // 原生投影循环：仓→native 技能目录单向同步。签名驱动——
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
    // systemPrompt section：沉淀管线的使用指引（时机与纪律）。
    // 技能本体在原生 catalog 里模型原生可见，无需任何索引注入。
    const sectionText = () => {
        return '## LoreSkill 沉淀管线\n\n' +
            '- 本会话中沉淀的技能保存在 LoreSkill 仓（' + state.config.repoDir + '），自动投影进原生技能目录进 catalog——**技能的查找与加载走原生 skill 机制，不需要任何专用工具动作**（loreskill 工具只做写侧）。\n' +
            '- 当这段会话产生了可复用的做法、排障路径、或用户纠正点时，用 loreskill 工具沉淀：action=save（name + 完整 SKILL.md body，可选 cli 参数固化 scripts/cli.py）**亲手撰写——你亲历了会话，你是最好的作者**。用 sessions / transcript 查阅过往 DSH 会话（读完后同样亲手撰写 save）。\n' +
            '- 撰写纪律：description 先能力/问题类型后领域实例；命令逐字保真；用户纠正记入「历史教训」小节；正文不写工具使用指引。scope 判定：换个项目这条规则还成立吗——成立 global（默认），不成立 scope=workspace + workspace=<abs path>，传 cwd=<你的 cwd>。\n' +
            '- **防碎片**：save 前先看原生 catalog 有没有同主题技能——有就 overwrite=true 更新它（旧版自动归档 versions/vN），不要另起新名。若仓里已有两个同主题技能需要合并：亲手融合两版正文 save(overwrite 幸存者)，再 action=delete 被吸收者（移入 .trash 可恢复）。';
    };
    const disposeSection = ctx.systemPrompt.section({
        name: 'dsh-loreskill',
        order: 560,
        text: sectionText,
    });
    // 实例标记：此后本进程日志条目带 src=plugin@<version>，
    // 与裸 import 的测试/脚本（src=direct）区分——面板聚合只认 plugin。
    markPluginInstance(pluginVersion());
    // 启动横幅：他机排障时第一眼要看的东西——版本、平台、关键路径与生效配置
    logEvent('info', 'plugin.load', {
        version: pluginVersion(),
        node: process.version,
        platform: process.platform + '/' + process.arch,
        api: api.mounted ? 'mounted' : 'pending',
        repoDir: state.config.repoDir,
        sessionsDir: defaultSessionsDir(),
        projectNative: state.config.projectNative,
        logFile: logFile(),
    });
    console.info('[dsh-loreskill] loaded（api: ' + (api.mounted ? 'mounted' : 'pending') + '）');
    return () => {
        clearInterval(indexTimer);
        clearInterval(usageTimer);
        disposeTool();
        disposeReminder();
        disposeSection();
    };
}
