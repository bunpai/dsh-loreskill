/**
 * schema —— schemastery 配置面（cordis.patch.yml config: 层校验用）。
 * 默认值与 config.ts DEFAULT_CONFIG 严格同源（v3.0 极简版——退役键已删）。
 */
import Schema from '@deepseek-ai/schemastery';
import { DEFAULT_CONFIG } from './config.js';
export const ConfigSchema = Schema.object({
    enabled: Schema.boolean().default(DEFAULT_CONFIG.enabled).description('总开关'),
    repoDir: Schema.string().default(DEFAULT_CONFIG.repoDir).description('LoreSkill 技能仓目录'),
    topK: Schema.number().default(DEFAULT_CONFIG.topK).description('sessions 默认返回条数'),
    rescanIntervalMs: Schema.number().default(DEFAULT_CONFIG.rescanIntervalMs).description('技能索引重扫间隔毫秒'),
    sessionsDir: Schema.string().default(DEFAULT_CONFIG.sessionsDir).description('DSH 会话日志根目录（空=禁用 sessions/transcript）'),
    maxTranscriptChars: Schema.number().default(DEFAULT_CONFIG.maxTranscriptChars).description('transcript 摘要上限字符数'),
    evolveLog: Schema.string().default(DEFAULT_CONFIG.evolveLog).description('上游 SkillClaw evolve_history.jsonl 路径（空=面板不展示演化日志）'),
    distillReminderTurns: Schema.number().default(DEFAULT_CONFIG.distillReminderTurns).description('体内沉淀反思提醒节流轮次（事件驱动，0=关闭）'),
    distillReminderMinWork: Schema.number().default(DEFAULT_CONFIG.distillReminderMinWork).description('反思提醒触发的工作量门槛（成功执行类工具结果数）'),
    gitCommit: Schema.boolean().default(DEFAULT_CONFIG.gitCommit).description('沉淀后自动本地 git commit（只 commit 不 push）'),
    projectNative: Schema.boolean().default(DEFAULT_CONFIG.projectNative).description('原生投影总开关：仓技能单向同步进 DSH 原生 catalog'),
    projectWorkspace: Schema.boolean().default(DEFAULT_CONFIG.projectWorkspace).description('workspace 技能投影进项目 .dsh/skills'),
});
