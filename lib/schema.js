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
    usageScanning: Schema.boolean().default(DEFAULT_CONFIG.usageScanning).description('扫描会话日志统计技能加载次数（关闭则插件完全不读会话日志）'),
    distillReminderTurns: Schema.number().default(DEFAULT_CONFIG.distillReminderTurns).description('体内沉淀反思提醒节流轮次（事件驱动，0=关闭）'),
    distillReminderMinWork: Schema.number().default(DEFAULT_CONFIG.distillReminderMinWork).description('反思提醒触发的工作量门槛（成功执行类工具结果数）'),
    gitCommit: Schema.boolean().default(DEFAULT_CONFIG.gitCommit).description('沉淀后自动本地 git commit（只 commit 不 push）'),
    projectNative: Schema.boolean().default(DEFAULT_CONFIG.projectNative).description('原生投影总开关：仓技能单向同步进 DSH 原生 catalog'),
    projectWorkspace: Schema.boolean().default(DEFAULT_CONFIG.projectWorkspace).description('workspace 技能投影进项目 .dsh/skills'),
});
