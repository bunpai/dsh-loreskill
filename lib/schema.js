/**
 * schema —— schemastery 配置面（cordis.patch.yml config: 层校验用）。
 * 默认值与 config.ts DEFAULT_CONFIG 严格同源（v2.0 极简版——退役键已删）。
 */
import Schema from '@deepseek-ai/schemastery';
import { DEFAULT_CONFIG } from './config.js';
export const ConfigSchema = Schema.object({
    enabled: Schema.boolean().default(DEFAULT_CONFIG.enabled).description('总开关'),
    repoDir: Schema.string().default(DEFAULT_CONFIG.repoDir).description('LoreSkill 技能仓目录'),
    topK: Schema.number().default(DEFAULT_CONFIG.topK).description('sessions 默认返回条数'),
    embeddingBaseURL: Schema.string().default(DEFAULT_CONFIG.embeddingBaseURL).description('远端 embedding endpoint（碎片查重后备）'),
    embeddingModel: Schema.string().default(DEFAULT_CONFIG.embeddingModel).description('远端 embedding 模型名'),
    embeddingApiKeyEnv: Schema.string().default(DEFAULT_CONFIG.embeddingApiKeyEnv).description('读哪个环境变量作 API key（不存明文）'),
    rescanIntervalMs: Schema.number().default(DEFAULT_CONFIG.rescanIntervalMs).description('技能索引重扫间隔毫秒'),
    sessionsDir: Schema.string().default(DEFAULT_CONFIG.sessionsDir).description('DSH 会话日志根目录（空=禁用 sessions/transcript）'),
    maxTranscriptChars: Schema.number().default(DEFAULT_CONFIG.maxTranscriptChars).description('transcript 摘要上限字符数'),
    evolveLog: Schema.string().default(DEFAULT_CONFIG.evolveLog).description('上游 SkillClaw evolve_history.jsonl 路径（空=面板不展示演化日志）'),
    distillProvider: Schema.string().default(DEFAULT_CONFIG.distillProvider).description('沉淀成稿 provider（DSH 模型目录 id；空=回退 ~/.skillclaw/config.yaml llm 段）'),
    distillModel: Schema.string().default(DEFAULT_CONFIG.distillModel).description('沉淀成稿模型（DSH 模型目录 id；空=同上回退）'),
    enrichTriggers: Schema.boolean().default(DEFAULT_CONFIG.enrichTriggers).description('沉淀时用沉淀模型生成触发短语富化检索索引'),
    distillReminderTurns: Schema.number().default(DEFAULT_CONFIG.distillReminderTurns).description('体内沉淀反思提醒节流轮次（事件驱动，0=关闭）'),
    distillReminderMinWork: Schema.number().default(DEFAULT_CONFIG.distillReminderMinWork).description('反思提醒触发的工作量门槛（成功执行类工具结果数）'),
    gitCommit: Schema.boolean().default(DEFAULT_CONFIG.gitCommit).description('沉淀后自动本地 git commit（只 commit 不 push）'),
    dedupeThreshold: Schema.number().default(DEFAULT_CONFIG.dedupeThreshold).description('碎片合并 cosine 相似度阈值'),
    localEmbeddingModel: Schema.string().default(DEFAULT_CONFIG.localEmbeddingModel).description('本地向量模型 HuggingFace id'),
    localEmbeddingMirror: Schema.string().default(DEFAULT_CONFIG.localEmbeddingMirror).description('模型下载镜像（空=HF 直连；国内可配 https://hf-mirror.com/）'),
    projectNative: Schema.boolean().default(DEFAULT_CONFIG.projectNative).description('原生投影总开关：仓技能单向同步进 DSH 原生 catalog'),
    projectWorkspace: Schema.boolean().default(DEFAULT_CONFIG.projectWorkspace).description('workspace 技能投影进项目 .dsh/skills'),
});
