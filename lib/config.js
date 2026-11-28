/**
 * config —— dsh-skillclaw 配置面与默认值。
 *
 * repoDir     SkillClaw 共享仓的 skills 目录（<name>/SKILL.md 一层布局）
 * statsFile   SkillClaw skills_dir 下的 skill_stats.json——load 一次 inject_count+1，
 *             使 push 质量门（push_min_injections/effectiveness）照常工作；空串=不记
 * retrieval   'bm25' 标准 BM25Okapi（默认；name×4 / desc×2 / body×1 tf 放大，
 *             CJK 单字+bigram 分词）
 *             'embedding' BM25 召回 + OpenAI 兼容向量 cosine 的 RRF(k=60)
 *             融合（失败回落 bm25）；'keyword' 旧手搓打分（兼容保留）
 * embedding*  baseURL（可含 /v1 或不带，自动补 /embeddings）、model、apiKeyEnv
 *             （读进程环境变量的名字，不直接存密钥）
 * distill*    action=distill 用的成稿模型：任意 OpenAI 兼容 /chat/completions
 *             端点（DeepSeek、omlx、vLLM、OpenAI…）。留空=停用自动沉淀，
 *             save 仍可由主 agent 手写 body。
 */
export const DEFAULT_CONFIG = {
    enabled: true,
    repoDir: '~/.skillclaw/local-share/default/skills',
    statsFile: '~/.hermes/skills/skill_stats.json',
    topK: 5,
    maxBodyChars: 12000,
    includeBodyInSearch: true,
    retrieval: 'bm25',
    embeddingBaseURL: 'http://127.0.0.1:8999/v1',
    embeddingModel: 'Qwen3-Embedding-0.6B-4bit-DWQ',
    embeddingApiKeyEnv: 'OMLX_API_KEY',
    rescanIntervalMs: 10000,
    sessionsDir: '~/.dsh/sessions',
    maxTranscriptChars: 16000,
    evolveLog: '',
    distillProvider: '',
    distillModel: '',
    autoDistillIntervalMs: 0,
    autoDistillMode: 'candidate',
    autoDistillMaxSessions: 5,
    gitCommit: true,
    promptIndexMaxSkills: 15,
    recallInject: true,
    recallMinScore: 4,
    recallMaxSkills: 2,
};
