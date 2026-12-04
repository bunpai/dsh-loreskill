/**
 * config —— dsh-loreskill 配置面与默认值（v2.0 极简版）。
 *
 * v2.0 删除的键（随召回/检索体系退役，旧 settings.json 里的同名键会被
 * 稀疏化白名单自动剥离——升级无手工迁移）：
 *   statsFile / maxBodyChars / includeBodyInSearch / retrieval /
 *   promptIndexMaxSkills / recallInject / recallMinScore / recallMaxSkills /
 *   recallEmbedMargin / localEmbeddingThreshold / localEmbedding
 *
 * repoDir     DSH 专属技能仓（<name>/SKILL.md 一层布局；默认 $DSH_HOME/loreskill/repo，
 *             与 hermes 时代的 ~/.skillclaw 共享仓物理隔离）
 * embedding*  远端 OpenAI 兼容 embedding 端点三件套——碎片查重（dedupe/merge）
 *             的相似度引擎后备（本地引擎优先，远端兜底；两者都不可用退 Jaccard）
 * distill*    action=distill 用的成稿模型：DSH 模型目录 provider/model。
 *             留空=回退 ~/.skillclaw/config.yaml 的 llm 段；save 仍可由主 agent 手写 body。
 */

import { homedir } from 'node:os'
import { join } from 'node:path'

/** DSH_HOME 感知的默认根：测试/多实例隔离时各用各的仓，生产解析为 ~/.dsh。
 *  模块加载时求值——host 进程启动时 DSH_HOME 已就位。 */
const DSH_HOME = process.env.DSH_HOME ?? join(homedir(), '.dsh')

export interface Config {
  enabled: boolean
  repoDir: string
  /** sessions/transcript 动作的默认返回条数 */
  topK: number
  /** 远端 embedding 端点（碎片查重后备；可含 /v1 或不带，自动补 /embeddings） */
  embeddingBaseURL: string
  embeddingModel: string
  /** 读哪个环境变量作 API key（不存明文；空则回退 ~/.dsh/.credentials.yaml refs） */
  embeddingApiKeyEnv: string
  rescanIntervalMs: number
  /** DSH 会话日志根（sessions/transcript 动作用；空=禁用会话功能） */
  sessionsDir: string
  /** transcript 返回摘要上限字符数 */
  maxTranscriptChars: number
  /** 上游 SkillClaw evolve_history.jsonl 路径（空=面板不展示演化日志） */
  evolveLog: string
  /** 沉淀成稿 provider（DSH 模型目录 provider id；空=回退 ~/.skillclaw/config.yaml 的 llm 段） */
  distillProvider: string
  /** 沉淀成稿模型（DSH 模型目录 model id；空=同上回退） */
  distillModel: string
  /** 体内沉淀反思提醒：每 N 个用户轮次提醒一次（0=关闭）。 */
  distillReminderTurns: number
  /** 事件驱动触发的工作量门槛：成功执行类工具结果数（验证证据双倍权重），低于此数不提醒 */
  distillReminderMinWork: number
  /** 沉淀时触发短语富化：save/distill 落盘前用沉淀模型生成 8-12 条「用户可能的说法」
   *  触发短语追加进正文——原生 catalog 检索命中面扩面（beta.21）。 */
  enrichTriggers: boolean
  /** 沉淀/更新/scope 变更后自动本地 git commit（向上 ≤3 层内有仓才生效；只 commit 不 push） */
  gitCommit: boolean
  /** 碎片合并阈值：新技能与既有技能 cosine 相似度超过此值判为同主题碎片，
   *  走 LLM 合并而不是新建。默认 0.80（双模型实测校准：同主题换皮 0.80-0.86 /
   *  同域不同任务 0.72-0.76 / 无关 <0.5） */
  dedupeThreshold: number
  /** 本地向量模型（HuggingFace id，需 transformers.js 兼容的量化 ONNX）。默认中文优化小模型 */
  localEmbeddingModel: string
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
  topK: 5,
  embeddingBaseURL: '',
  embeddingModel: '',
  embeddingApiKeyEnv: '',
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
  dedupeThreshold: 0.80,
  localEmbeddingModel: 'Xenova/bge-small-zh-v1.5',
  localEmbeddingMirror: '',
  projectNative: true,
  projectWorkspace: true,
}
