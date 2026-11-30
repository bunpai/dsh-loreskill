/**
 * schema —— schemastery 配置面（cordis.patch.yml config: 层校验用）。
 * 默认值与 config.ts DEFAULT_CONFIG 严格同源。
 */
import Schema from '@deepseek-ai/schemastery';
import { DEFAULT_CONFIG } from './config.js';
export const ConfigSchema = Schema.object({
    enabled: Schema.boolean().default(DEFAULT_CONFIG.enabled).description('总开关'),
    repoDir: Schema.string().default(DEFAULT_CONFIG.repoDir).description('SkillClaw 共享仓 skills 目录'),
    statsFile: Schema.string().default(DEFAULT_CONFIG.statsFile).description('skill_stats.json 路径（空=不记遥测）'),
    topK: Schema.number().default(DEFAULT_CONFIG.topK).description('search 默认返回条数'),
    maxBodyChars: Schema.number().default(DEFAULT_CONFIG.maxBodyChars).description('load 返回正文截断长度'),
    includeBodyInSearch: Schema.boolean().default(DEFAULT_CONFIG.includeBodyInSearch).description('关键词排序是否计入正文命中'),
    retrieval: Schema.union(['bm25', 'keyword', 'embedding']).default(DEFAULT_CONFIG.retrieval).description('排序后端：bm25(默认)/embedding(BM25+向量RRF)/keyword(旧)'),
    embeddingBaseURL: Schema.string().default(DEFAULT_CONFIG.embeddingBaseURL).description('OpenAI 兼容 embedding endpoint（retrieval=embedding 时必填）'),
    embeddingModel: Schema.string().default(DEFAULT_CONFIG.embeddingModel).description('embedding 模型名'),
    embeddingApiKeyEnv: Schema.string().default(DEFAULT_CONFIG.embeddingApiKeyEnv).description('读哪个环境变量作 API key（不存明文）'),
    rescanIntervalMs: Schema.number().default(DEFAULT_CONFIG.rescanIntervalMs).description('技能索引重扫间隔毫秒'),
    sessionsDir: Schema.string().default(DEFAULT_CONFIG.sessionsDir).description('DSH 会话日志根目录（空=禁用 sessions/transcript）'),
    maxTranscriptChars: Schema.number().default(DEFAULT_CONFIG.maxTranscriptChars).description('transcript 摘要上限字符数'),
    evolveLog: Schema.string().default(DEFAULT_CONFIG.evolveLog).description('SkillClaw evolve_history.jsonl 路径（空=面板不展示演化日志）'),
    distillProvider: Schema.string().default(DEFAULT_CONFIG.distillProvider).description('沉淀成稿 provider（DSH 模型目录 id；空=回退 ~/.skillclaw/config.yaml llm 段）'),
    distillModel: Schema.string().default(DEFAULT_CONFIG.distillModel).description('沉淀成稿模型（DSH 模型目录 id；空=同上回退）'),
    autoDistillIntervalMs: Schema.number().default(DEFAULT_CONFIG.autoDistillIntervalMs).description('自动沉淀扫描间隔毫秒（0=关闭，最小60000）'),
    autoDistillMode: Schema.union(['candidate', 'auto']).default(DEFAULT_CONFIG.autoDistillMode).description('candidate=候选人工采纳(默认) | auto=直接入仓'),
    autoDistillMaxSessions: Schema.number().default(DEFAULT_CONFIG.autoDistillMaxSessions).description('每 tick 最多扫描最近会话数'),
    distillReminderTurns: Schema.number().default(DEFAULT_CONFIG.distillReminderTurns).description('体内沉淀反思提醒间隔轮次（0=关闭）'),
    gitCommit: Schema.boolean().default(DEFAULT_CONFIG.gitCommit).description('沉淀后自动本地 git commit（只 commit 不 push）'),
    promptIndexMaxSkills: Schema.number().default(DEFAULT_CONFIG.promptIndexMaxSkills).description('system prompt 索引最多列几个技能（0=关闭索引）'),
    recallInject: Schema.boolean().default(DEFAULT_CONFIG.recallInject).description('主动召回：用户消息进 step 前自动检索命中技能并注入指针'),
    recallMinScore: Schema.number().default(DEFAULT_CONFIG.recallMinScore).description('召回 BM25 最低分阈值'),
    recallMaxSkills: Schema.number().default(DEFAULT_CONFIG.recallMaxSkills).description('单次最多召回几个技能'),
    dedupeThreshold: Schema.number().default(DEFAULT_CONFIG.dedupeThreshold).description('碎片合并 cosine 相似度阈值（embedding 模式）'),
});
