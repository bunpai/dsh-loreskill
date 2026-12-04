/**
 * config —— dsh-loreskill 配置面与默认值（v3.0 极简版）。
 *
 * v3.0 删除的键（随沉淀模型/embedding/合并机械退役，旧 settings.json 里的
 * 同名键会被稀疏化白名单自动剥离——升级无手工迁移）：
 *   distillProvider / distillModel / enrichTriggers /
 *   embeddingBaseURL / embeddingModel / embeddingApiKeyEnv /
 *   localEmbeddingModel / localEmbeddingMirror / dedupeThreshold
 * v2.0 已删：statsFile / maxBodyChars / includeBodyInSearch / retrieval /
 *   promptIndexMaxSkills / recallInject / recallMinScore / recallMaxSkills /
 *   recallEmbedMargin / localEmbeddingThreshold / localEmbedding
 *
 * 12 个键，全部围绕写侧管线与同步——读侧零配置（原生 catalog 接管）。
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
    rescanIntervalMs: 10000,
    sessionsDir: join(DSH_HOME, 'sessions'),
    maxTranscriptChars: 16000,
    evolveLog: '',
    distillReminderTurns: 10,
    distillReminderMinWork: 3,
    gitCommit: true,
    projectNative: true,
    projectWorkspace: true,
};
