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
 * v3.1 又删：sessionsDir / maxTranscriptChars / evolveLog——会话功能改用
 *   defaultSessionsDir()（$DSH_HOME/sessions 硬默认），演化日志是上游
 *   SkillClaw 时代的死集成（用户 m09056 拍板）。剩 10 个键。
 * 全部围绕写侧管线与同步——读侧零配置（原生 catalog 接管）。
 */

import { homedir } from 'node:os'
import { join } from 'node:path'

/** DSH_HOME 感知的默认根：测试/多实例隔离时各用各的仓，生产解析为 ~/.dsh。
 *  模块加载时求值——host 进程启动时 DSH_HOME 已就位。 */
const DSH_HOME = process.env.DSH_HOME ?? join(homedir(), '.dsh')

export interface Config {
  enabled: boolean
  /** DSH 专属技能仓（<name>/SKILL.md 一层布局；默认 $DSH_HOME/loreskill/repo） */
  repoDir: string
  /** sessions 动作的默认返回条数 */
  topK: number
  /** 仓重扫缓存毫秒数 */
  rescanIntervalMs: number
  /** 会话日志扫描计数（usage 统计的唯一来源；关掉则面板无加载次数，
   *  插件完全不读会话日志文件——隐私敏感场景的采集开关） */
  usageScanning: boolean
  /** 体内沉淀反思提醒：每 N 个用户轮次提醒一次（0=关闭）。 */
  distillReminderTurns: number
  /** 事件驱动触发的工作量门槛：成功执行类工具结果数（验证证据双倍权重），低于此数不提醒 */
  distillReminderMinWork: number
  /** 沉淀/更新/scope/delete 后自动本地 git commit（向上 ≤3 层内有仓才生效；只 commit 不 push） */
  gitCommit: boolean
  /** 原生投影总开关：把仓里技能单向同步到 DSH 原生技能目录进 catalog——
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
  rescanIntervalMs: 10000,
  usageScanning: true,
  distillReminderTurns: 10,
  distillReminderMinWork: 3,
  gitCommit: true,
  projectNative: true,
  projectWorkspace: true,
}

/** 会话日志根（v3.1 起硬默认，不再可配）：$DSH_HOME/sessions。
 *  sessions/transcript 动作与 usage 扫描共用。 */
export function defaultSessionsDir(): string {
  return join(DSH_HOME, 'sessions')
}
