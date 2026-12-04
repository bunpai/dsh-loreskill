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

import { homedir } from 'node:os'
import { join } from 'node:path'

/** DSH_HOME 感知的默认根：测试/多实例隔离时各用各的仓，生产解析为 ~/.dsh。
 *  模块加载时求值——host 进程启动时 DSH_HOME 已就位。 */
const DSH_HOME = process.env.DSH_HOME ?? join(homedir(), '.dsh')

export interface Config {
  enabled: boolean
  repoDir: string
  statsFile: string
  topK: number
  maxBodyChars: number
  includeBodyInSearch: boolean
  /** 检索引擎三选一（beta.26 统一配置面）：选哪个引擎就统一喂饱 search 排序 /
   *  碎片查重 / 主动召回兜底三个消费者——不再有散落的独立开关。
   *  'bm25' 纯词汇零依赖；'embedding' 远端 OpenAI 兼容端点（配 embedding* 三件套）；
   *  'localembedding' 内置打包引擎（默认，零配置）。'keyword'  legacy 值按 bm25 处理。 */
  retrieval: 'bm25' | 'keyword' | 'embedding' | 'localembedding'
  embeddingBaseURL: string
  embeddingModel: string
  embeddingApiKeyEnv: string
  rescanIntervalMs: number
  /** DSH 会话日志根（sessions/transcript 动作用；空=禁用会话功能） */
  sessionsDir: string
  /** transcript 返回摘要上限字符数 */
  maxTranscriptChars: number
  /** LoreSkill evolve_history.jsonl 路径（空=不读演化日志） */
  evolveLog: string
  /** 沉淀成稿 provider（DSH 模型目录 provider id；空=回退 ~/.skillclaw/config.yaml 的 llm 段） */
  distillProvider: string
  /** 沉淀成稿模型（DSH 模型目录 model id；空=同上回退） */
  distillModel: string
  /** 体内沉淀反思提醒：每 N 个用户轮次提醒一次（0=关闭）。 */
  distillReminderTurns: number
  /** 事件驱动触发的工作量门槛：成功执行类工具结果数（验证证据双倍权重），低于此数不提醒 */
  distillReminderMinWork: number
  /** 沉淀时索引富化：save/distill 落盘前用沉淀模型生成 8-12 条「用户可能的说法」
   *  触发短语追加进正文——BM25 靠词汇重叠，换皮说法从此也能命中（beta.21）。 */
  enrichTriggers: boolean
  /** 沉淀/更新/scope 变更后自动本地 git commit（向上 ≤3 层内有仓才生效；只 commit 不 push） */
  gitCommit: boolean
  /** system prompt 索引最多列多少个技能（0=不注入索引）。
   *  v1.0 起默认 0：beta.29 原生投影后技能进原生 catalog，索引注入冗余。
   *  投影关闭的场景（projectNative=false）可手动调大恢复。 */
  promptIndexMaxSkills: number
  /** 主动召回总开关：agent/pre-step 钩子里对用户消息做 BM25 检索，命中即注入
   *  召回指针。v1.0 起默认关：原生投影后模型在 catalog 自选技能，召回注入冗余
   *  （保留代码与全部配置作回滚路径，投影关闭时建议手动开回）。 */
  recallInject: boolean
  /** 召回 BM25 最低分阈值：低于此分不注入（误报成本虽低但会稀释注意力）。默认 4 */
  recallMinScore: number
  /** 单次最多召回几个技能（指针制成本低，但也别贪多）。默认 2 */
  recallMaxSkills: number
  /** 碎片合并阈值：retrieval=embedding 时新技能与既有技能 cosine 相似度超过此值判为
   *  同主题碎片，走 LLM 合并而不是新建。默认 0.80（双模型实测校准：同主题换皮 0.80-0.86 / 同域不同任务 0.72-0.76 / 无关 <0.5） */
  dedupeThreshold: number
  /** 废弃（beta.26）：retrieval='localembedding' 即开内置引擎，retrieval='bm25' 即全关语义。
   *  键保留只为向后兼容解析旧 settings.json——逻辑不再读取。 */
  localEmbedding: boolean
  /** 本地向量模型（HuggingFace id，需 transformers.js 兼容的量化 ONNX）。默认中文优化小模型 */
  localEmbeddingModel: string
  /** 向量兜底召回的 cosine 阈值（spike 校准：真命中 0.49-0.73 / 噪音地板 0.31-0.36）。默认 0.42 */
  localEmbeddingThreshold: number
  /** 向量兜底 margin 门（beta.28）：候选分须超出其余候选均值这么多才注入。
   *  校准：噪音 margin≤0.079 / 真命中 ≥0.101（VL-2B+bge 双模型），默认 0.09。 */
  recallEmbedMargin: number
  /** 模型下载镜像（空=huggingface.co 直连；国内可配 https://hf-mirror.com/） */
  localEmbeddingMirror: string
  /** 原生投影总开关（beta.29）：把仓里技能单向同步到 DSH 原生技能目录进 catalog——
   *  scope=global→$DSH_HOME/skills，scope=workspace→<workspace>/.dsh/skills。
   *  清单+哈希保护：用户手写的/手工改过的同名技能不覆盖不删除。 */
  projectNative: boolean
  /** workspace scope 技能是否投影进项目目录（写 <workspace>/.dsh/skills） */
  projectWorkspace: boolean
}

export const DEFAULT_CONFIG: Config = {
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
  promptIndexMaxSkills: 0,
  recallInject: false,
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
}
