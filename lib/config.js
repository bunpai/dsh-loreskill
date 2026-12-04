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
import { homedir } from 'node:os';
import { join } from 'node:path';
/** DSH_HOME 感知的默认根：测试/多实例隔离时各用各的仓，生产解析为 ~/.dsh。
 *  模块加载时求值——host 进程启动时 DSH_HOME 已就位。 */
const DSH_HOME = process.env.DSH_HOME ?? join(homedir(), '.dsh');
export const DEFAULT_CONFIG = {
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
};
