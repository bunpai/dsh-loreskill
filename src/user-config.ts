/**
 * user-config —— 用户层配置（GUI 设置卡片的持久层）。
 *
 * 三层合成序（用户拍板版，与 dsh-mastermind 相反）：schema 默认 →
 * 插件组合层（cordis.patch.yml config:，当初始值）→ 用户层
 * （<DSH_HOME|~/.dsh>/loreskill/settings.json，GUI 写回，最高优先）。
 * 全字段可编辑；patch 只在用户层没存过该键时提供初始值。
 * 注意：保存一次会把当时卡片上的全部有效值写进用户层——之后 patch
 * 再改这些键不生效（GUI 是主），要恢复 patch 生效就删 settings.json。
 *
 * DSH_HOME 环境变量优先于 ~/.dsh——隔离测试环境写用户层不污染真机配置。
 */

import { readFileSync, writeFileSync, mkdirSync, renameSync, unlinkSync} from 'node:fs'
import { dirname, join } from 'node:path'
import { homedir } from 'node:os'
import type { Config } from './config.js'
import { DEFAULT_CONFIG } from './config.js'

export function userConfigPath(): string {
  const home = process.env.DSH_HOME ?? join(homedir(), '.dsh')
  return join(home, 'loreskill', 'settings.json')
}

/** 仅拷贝已定义键（undefined 不覆盖基线）；未知键丢弃 */
function assignDefined(target: Config, src: Partial<Config> | undefined): void {
  if (src === undefined) return
  for (const k of Object.keys(DEFAULT_CONFIG) as (keyof Config)[]) {
    const v = src[k]
    if (v !== undefined) (target as Record<string, unknown>)[k] = v
  }
}

/** 三层合成：默认 → 组合层（初始值）→ 用户层（GUI，胜出） */
export function composeConfig(user: Partial<Config>, patch: Partial<Config>): Config {
  const out = { ...DEFAULT_CONFIG }
  assignDefined(out, patch)
  assignDefined(out, user)
  return out
}

/** 同步读用户层（缺失/损坏 → {}；启动路径用） */
export function readUserConfigSync(): Partial<Config> {
  try {
    const v: unknown = JSON.parse(readFileSync(userConfigPath(), 'utf8'))
    return v !== null && typeof v === 'object' && !Array.isArray(v) ? v as Partial<Config> : {}
  } catch {
    return {}
  }
}

/** 写用户层（创建目录；写坏抛给调用方，由 api 层转成 500） */
export function writeUserConfigSync(user: Partial<Config>): void {
  const file = userConfigPath()
  mkdirSync(dirname(file), { recursive: true })
  // 原子写：直写半截崩溃会毁掉整个用户配置（全平台同理，Windows 上还容易撞文件锁）
  const tmp = file + '.tmp-' + process.pid + '-' + Math.random().toString(36).slice(2, 8)
  writeFileSync(tmp, JSON.stringify(user, null, 2) + '\n', 'utf8')
  try {
    renameSync(tmp, file)
  } catch (e) {
    try { unlinkSync(tmp) } catch { /* 清理失败忽略 */ }
    throw e
  }
}

/** 入站清洗：只收 Config 白名单键 + 类型校验；locked 键被剥到 ignored（当前无锁键） */
export function sanitizeUserConfig(raw: Record<string, unknown>, locked: ReadonlySet<string>): { user: Partial<Config>; ignored: string[] } {
  const user: Record<string, unknown> = {}
  const ignored: string[] = []
  const check: Record<keyof Config, (v: unknown) => boolean> = {
    enabled: v => typeof v === 'boolean',
    repoDir: v => typeof v === 'string',
    statsFile: v => typeof v === 'string',
    topK: v => typeof v === 'number' && Number.isFinite(v) && v >= 1,
    maxBodyChars: v => typeof v === 'number' && Number.isFinite(v) && v >= 0,
    includeBodyInSearch: v => typeof v === 'boolean',
    retrieval: v => v === 'bm25' || v === 'keyword' || v === 'embedding' || v === 'localembedding',
    embeddingBaseURL: v => typeof v === 'string',
    embeddingModel: v => typeof v === 'string',
    embeddingApiKeyEnv: v => typeof v === 'string',
    rescanIntervalMs: v => typeof v === 'number' && Number.isFinite(v) && v >= 0,
    sessionsDir: v => typeof v === 'string',
    maxTranscriptChars: v => typeof v === 'number' && Number.isFinite(v) && v >= 0,
    evolveLog: v => typeof v === 'string',
    distillProvider: v => typeof v === 'string',
    distillModel: v => typeof v === 'string',
    enrichTriggers: v => typeof v === 'boolean',
    distillReminderTurns: v => typeof v === 'number' && Number.isFinite(v) && v >= 0,
    distillReminderMinWork: v => typeof v === 'number' && Number.isFinite(v) && v >= 1,
    gitCommit: v => typeof v === 'boolean',
    promptIndexMaxSkills: v => typeof v === 'number' && Number.isFinite(v) && v >= 0,
    recallInject: v => typeof v === 'boolean',
    recallMinScore: v => typeof v === 'number' && Number.isFinite(v) && v >= 0,
    recallMaxSkills: v => typeof v === 'number' && Number.isFinite(v) && v >= 1,
    dedupeThreshold: v => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1,
    localEmbedding: v => typeof v === 'boolean',
    localEmbeddingModel: v => typeof v === 'string',
    localEmbeddingThreshold: v => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1,
    recallEmbedMargin: v => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 0.5,
    localEmbeddingMirror: v => typeof v === 'string',
    projectNative: v => typeof v === 'boolean',
    projectWorkspace: v => typeof v === 'boolean',
  }
  for (const [k, v] of Object.entries(raw)) {
    const key = k as keyof Config
    if (check[key] === undefined) { ignored.push(k); continue }
    if (locked.has(k)) { ignored.push(k); continue }
    if (!check[key](v)) { ignored.push(k); continue }
    user[k] = v
  }
  return { user: user as Partial<Config>, ignored }
}
