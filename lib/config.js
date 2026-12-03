/**
 * config —— dsh-loreskill 配置面与默认值。
 *
 * repoDir     DSH 专属技能仓（<name>/SKILL.md 一层布局；默认 $DSH_HOME/loreskill/repo，
 *             与 hermes 时代的 ~/.skillclaw 共享仓物理隔离）
 * statsFile   插件自管的 skill_stats.json（默认 $DSH_HOME/loreskill/ 下）——load 一次 inject_count+1，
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
import { homedir } from 'node:os';
import { join } from 'node:path';
/** DSH_HOME 感知的默认根：测试/多实例隔离时各用各的仓，生产解析为 ~/.dsh。
 *  模块加载时求值——host 进程启动时 DSH_HOME 已就位。 */
const DSH_HOME = process.env.DSH_HOME ?? join(homedir(), '.dsh');
export const DEFAULT_CONFIG = {
    enabled: true,
    repoDir: join(DSH_HOME, 'loreskill', 'repo'),
    statsFile: join(DSH_HOME, 'loreskill', 'skill_stats.json'),
    topK: 5,
    maxBodyChars: 12000,
    includeBodyInSearch: true,
    retrieval: 'localembedding',
    embeddingBaseURL: 'http://127.0.0.1:8999/v1',
    embeddingModel: 'Qwen3-Embedding-0.6B-4bit-DWQ',
    embeddingApiKeyEnv: 'OMLX_API_KEY',
    rescanIntervalMs: 10000,
    sessionsDir: join(DSH_HOME, 'sessions'),
    maxTranscriptChars: 16000,
    evolveLog: '',
    distillProvider: '',
    distillModel: '',
    distillReminderTurns: 10,
    distillReminderMinWork: 3,
    enrichTriggers: true,
    gitCommit: true,
    promptIndexMaxSkills: 15,
    recallInject: true,
    recallMinScore: 4,
    recallMaxSkills: 2,
    dedupeThreshold: 0.80,
    localEmbedding: true,
    localEmbeddingModel: 'Xenova/bge-small-zh-v1.5',
    localEmbeddingThreshold: 0.42,
    recallEmbedMargin: 0.09,
    localEmbeddingMirror: '',
    projectNative: true,
    projectWorkspace: true,
};
