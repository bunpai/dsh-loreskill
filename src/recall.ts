/**
 * recall —— 主动召回：把「模型看见索引后自己想起来」升级为「管线检索后直接喂给它」。
 *
 * 背景（Windows beta.4/5 实战诊断）：纯索引披露对弱指令遵循模型不够——
 * 索引在 system prompt 里但模型可能扫一眼就过；且窄技能名/描述连检索都命中不了。
 * 本模块在 agent/pre-step 瀑布钩子里对用户消息做 BM25 检索，命中超阈值时把
 * 「召回指针」作为附加 user 消息塞进同一步——与用户的任务原文并排进上下文，
 * 时机精确到第一个 step，不依赖模型自觉。
 *
 * 设计约束：
 * - 指针而非正文：只注「去 load 哪个技能」，正文仍走 loreskill load——
 *   保住 skill_stats.json inject_count 遥测回路，误报成本仅几十 token。
 * - 检索永远用 BM25（毫秒级、无网络）：pre-step 瀑布在 turn 关键路径上，
 *   embedding 的延迟与脆弱性不值得；泛化召回靠蒸馏 prompt 的能力词汇解决。
 * - 绝不 throw：瀑布里炸了会断 step——全部 try/catch 兜底返回原 decision。
 * - 防循环：跳过 source.kind 以 'plugin:' 开头的消息（含自己的召回通知）。
 * - 工具门控：agent 可见工具集里没有 loreskill 时（restricted 子代理），
 *   召回指针是无法兑现的垃圾——跳过注入并记 recall.skip（每 agent 只记一次）。
 * - 转化追踪：注入时记 (agent, skill, ts)；load 命中时记 recall.convert——
 *   转化率 = convert / inject，是调 recallMinScore 阈值的依据。
 */

import type { Context } from '@deepseek-ai/cordis'
import { createUserMessage } from '@deepseek-ai/dsh-llm'
import type { Config } from './config.js'
import type { SkillRepo, SkillEntry } from './repo.js'
import { rankBm25 } from './search.js'
import { visibleByCwd } from './tool.js'
import { logEvent } from './log.js'

/** 最小结构契约——只对齐我们用到的字段，避免深依赖宿主类型版本。 */
interface RecallUserMessage {
  content?: unknown
  source?: { kind?: string; form?: string; summary?: string }
}
interface RecallAgent {
  session?: { header?: { cwd?: string } }
}
interface PreStepPayload {
  agent: RecallAgent
  messages?: RecallUserMessage[]
  turn?: number
  step?: number
}
interface PreStepEnter { kind: 'enter'; messages: RecallUserMessage[] }
type PreStepDecision = PreStepEnter | { kind: string }
type WaterfallNext = () => Promise<PreStepDecision>

/** 每个 agent 每个技能的召回冷却（30 分钟）——同一任务连发消息不重复轰炸。 */
const COOLDOWN_MS = 30 * 60 * 1000
/** 检索输入截断：贴 long log 时只取开头已经足够表征任务。 */
const QUERY_CAP = 800
/** 短于这个长度的文本不检索（「好」「继续」之类没有召回价值）。 */
const MIN_QUERY_CHARS = 6
/** 转化归因窗口：注入后 15 分钟内的 load 才算召回转化。 */
const CONVERT_WINDOW_MS = 15 * 60 * 1000

// ---------- 召回转化追踪 ----------
export interface RecallTracker {
  /** 注入时记录（同 agent 同技能覆盖时间戳）。 */
  record(agent: object, skills: string[], turn: number): void
  /** load 时核对：命中且在窗口内 → 返回延迟并清除（去重）；否则 undefined。 */
  check(agent: unknown, skill: string): { latencyMs: number } | undefined
}

export function createRecallTracker(): RecallTracker {
  const table = new WeakMap<object, Map<string, { ts: number; turn: number }>>()
  return {
    record(agent, skills, turn) {
      let m = table.get(agent)
      if (m === undefined) { m = new Map(); table.set(agent, m) }
      const nowMs = Date.now()
      for (const s of skills) m.set(s, { ts: nowMs, turn })
    },
    check(agent, skill) {
      if (agent === null || typeof agent !== 'object') return undefined
      const m = table.get(agent as object)
      if (m === undefined) return undefined
      const rec = m.get(skill)
      if (rec === undefined) return undefined
      m.delete(skill) // 去重：一次注入只计一次转化
      const latencyMs = Date.now() - rec.ts
      if (latencyMs > CONVERT_WINDOW_MS) return undefined
      return { latencyMs }
    },
  }
}

/** 从消息 content 数组提取纯文本（type==='text' 项拼接）。 */
function extractText(message: RecallUserMessage): string {
  if (!Array.isArray(message.content)) return ''
  let out = ''
  for (const part of message.content as { type?: string; text?: string }[]) {
    if (part !== null && typeof part === 'object' && part.type === 'text' && typeof part.text === 'string') out += part.text + ' '
  }
  return out.trim()
}

/** 是否插件自己产出的消息（召回通知/顾问干预等）——跳过防自喂循环。
 *  两种惯例并存：advisor 系 'plugin:<name>' 前缀 kind；core 系 kind='plugin' + plugin 字段。 */
function isPluginSourced(message: RecallUserMessage): boolean {
  const kind = message.source?.kind ?? ''
  return kind === 'plugin' || kind.startsWith('plugin:')
}

/** 构造召回指针通知（v4 直接生产者来源，与 dsh-mastermind 同契约）。 */
function recallNotice(hits: { name: string; description: string; score: number }[]): RecallUserMessage {
  const lines = hits.map(h => '- **' + h.name + '** — ' + h.description.replace(/\s+/g, ' ').slice(0, 90))
  const names = hits.map(h => h.name).join(' ')
  const text = '[LoreSkill 召回] 检测到可能相关的沉淀技能：\n' + lines.join('\n') +
    '\n开始动手前先调用 loreskill action=load 读取完整技能（name 逐个传入：' + names + '）。即使你能直接读到仓里的 SKILL.md 文件也请走 load——load 会计入使用统计，它是技能演化（排序/合并/淘汰）的唯一数据来源，直接读文件飞轮就断了。与本任务无关则忽略本条。'
  return createUserMessage({
    content: [{ type: 'text', text }],
    source: { kind: 'plugin:dsh-loreskill', form: 'notice', summary: '召回 ' + hits.length + ' 个技能' },
  })
}

export interface RecallDeps {
  getConfig: () => Config
  repo: SkillRepo
  /** 转化追踪（可选——缺省不追踪，单测/降级场景用）。 */
  tracker?: RecallTracker
  /** agent 可见工具集里有没有 loreskill（可选——缺省不过滤，保持旧行为）。 */
  hasTool?: (agent: unknown) => boolean
}

/**
 * wireRecall —— 注册 agent/pre-step 瀑布钩子。返回 disposer。
 * 命中时把召回指针 append 进 decision.messages，与用户任务同步进入上下文。
 */
export function wireRecall(ctx: Context, deps: RecallDeps): () => void {
  // WeakMap：agent 销毁后 cooldown 表随之回收，不泄漏
  const cooldowns = new WeakMap<object, Map<string, number>>()
  // recall.skip 每个 agent 只记一次——restricted 子代理每个 step 都触发钩子，防刷屏
  const skipLogged = new WeakSet<object>()

  const dispose = (ctx as unknown as {
    on: (event: string, fn: (payload: PreStepPayload, next: WaterfallNext) => Promise<PreStepDecision>) => () => void
  }).on('agent/pre-step', async (payload, next) => {
    const decision = await next()
    try {
      const config = deps.getConfig()
      if (!config.recallInject) return decision
      if (decision.kind !== 'enter' || !Array.isArray(decision.messages)) return decision
      const incoming = payload.messages ?? []
      if (incoming.length === 0) return decision

      // 工具门控：loreskill 不在该 agent 可见工具集里时指针无法兑现
      if (deps.hasTool !== undefined && !deps.hasTool(payload.agent)) {
        const key = payload.agent as unknown as object
        if (key !== null && typeof key === 'object' && !skipLogged.has(key)) {
          skipLogged.add(key)
          logEvent('info', 'recall.skip', { reason: 'missing_load_tool', turn: payload.turn ?? -1 })
        }
        return decision
      }

      // 汇总本批非插件来源的文本
      let queryText = ''
      for (const m of incoming) {
        if (isPluginSourced(m)) continue
        queryText += extractText(m) + ' '
      }
      queryText = queryText.trim().slice(0, QUERY_CAP)
      if (queryText.length < MIN_QUERY_CHARS) return decision

      // 检索：cwd 可见性过滤（workspace 技能不跨域召回）+ BM25
      const cwd = payload.agent?.session?.header?.cwd ?? ''
      const all = await deps.repo.list()
      const visible = visibleByCwd(all, cwd)
      if (visible.length === 0) return decision
      const ranked = rankBm25(visible, queryText, config)
      const scored = ranked.filter(s => s.score >= config.recallMinScore)
      // 家族折叠（beta.21）：同主题变体簇（ic-sway-vision-measure/ic-sway-jitter-measurement
      // 这类名字 token 重叠 ≥50% 的技能）一次最多召回一个——Windows 实测 4 个槽位
      // 被同一家族占满，注意力稀释还浪费冷却。簇内保留分数最高者（rankBm25 输出已按分排序）。
      const familiyCollapsed: typeof scored = []
      for (const h of scored) {
        const ht = new Set(h.name.split('-').filter(t => t !== ''))
        const dup = familiyCollapsed.some(o => {
          const ot = new Set(o.name.split('-').filter(t => t !== ''))
          let inter = 0
          for (const t of ht) if (ot.has(t)) inter++
          const uni = ht.size + ot.size - inter
          return uni > 0 && inter / uni >= 0.5
        })
        if (!dup) familiyCollapsed.push(h)
      }
      const hits = familiyCollapsed.slice(0, Math.max(1, config.recallMaxSkills))
      if (hits.length === 0) return decision

      // 冷却：同 agent 同技能 30 分钟内只召回一次
      const agentKey = payload.agent as unknown as object
      let table = cooldowns.get(agentKey)
      if (table === undefined) { table = new Map(); cooldowns.set(agentKey, table) }
      const nowMs = Date.now()
      const freshHits = hits.filter(h => {
        const last = table!.get(h.name) ?? 0
        return nowMs - last >= COOLDOWN_MS
      })
      if (freshHits.length === 0) return decision
      for (const h of freshHits) table!.set(h.name, nowMs)

      deps.tracker?.record(agentKey, freshHits.map(h => h.name), payload.turn ?? -1)
      logEvent('info', 'recall.inject', {
        skills: freshHits.map(h => h.name).join(','),
        scores: freshHits.map(h => Math.round(h.score * 10) / 10).join(','),
        turn: payload.turn ?? -1,
      })
      return { ...decision, messages: [...decision.messages, recallNotice(freshHits)] }
    } catch (e) {
      logEvent('warn', 'recall.error', { error: String(e).slice(0, 200) })
      return decision
    }
  })
  return dispose
}

// ---------- 周期沉淀反思提醒（beta.18） ----------
/**
 * wireDistillReminder —— hermes 式反思触发器：每 N 个用户轮次提醒一次
 * 「这段会话有没有值得沉淀的」。与 auto-distill 外部裁判互补——agent 体内
 * 亲历会话，对什么值得沉淀的判断质量天然高一层；外部裁判是事后重建。
 *
 * 机制：pre-step 瀑布钩子按 payload.turn 计节奏；每 agent 首次观察只记基线
 * （首轮不提醒——会话刚开始没有内容可沉淀），turn - 基线 >= distillReminderTurns
 * 时注入一次并把基线重置为当前轮。distillReminderTurns=0 关闭。
 * 与 recall 同约束：只数有真实用户消息的轮次（插件消息不算），工具门控，绝不 throw。
 */
function distillReminderNotice(): RecallUserMessage {
  const text = '[LoreSkill 沉淀提醒] 如果这段会话至今出现了可复用的做法、排障路径、或用户纠正点，现在就用 loreskill action=save 亲手撰写技能——你亲历了这段会话，你是最好的作者：description 先写能力/问题类型再写领域实例，命令逐字保真，用户纠正记入「历史教训」小节；会话里反复执行的稳定命令用 cli 参数一并固化成 scripts/cli.py。只有内容又长又杂自己写不动时，才用 action=distill（session 传 last）借沉淀模型成稿。没有可沉淀的内容就忽略本条——不要为凑数硬写。'
  return createUserMessage({
    content: [{ type: 'text', text }],
    source: { kind: 'plugin:dsh-loreskill', form: 'notice', summary: '沉淀反思提醒' },
  })
}

export interface DistillReminderDeps {
  getConfig: () => Config
  /** agent 可见工具集里有没有 loreskill（可选——缺省不过滤）。 */
  hasTool?: (agent: unknown) => boolean
}

export function wireDistillReminder(ctx: Context, deps: DistillReminderDeps): () => void {
  // 每 agent 的基线轮次：首次观察或上次提醒时的 turn
  const baselines = new WeakMap<object, number>()

  const dispose = (ctx as unknown as {
    on: (event: string, fn: (payload: PreStepPayload, next: WaterfallNext) => Promise<PreStepDecision>) => () => void
  }).on('agent/pre-step', async (payload, next) => {
    const decision = await next()
    try {
      const config = deps.getConfig()
      const interval = config.distillReminderTurns
      if (!interval || interval <= 0) return decision
      if (decision.kind !== 'enter' || !Array.isArray(decision.messages)) return decision
      const incoming = payload.messages ?? []
      if (incoming.length === 0) return decision
      const turn = payload.turn
      if (turn === undefined || turn < 1) return decision

      // 只数有真实用户内容的轮次（插件通知/steer 不推进节奏）
      let hasUserText = false
      for (const m of incoming) {
        if (isPluginSourced(m)) continue
        if (extractText(m).trim().length >= 1) { hasUserText = true; break }
      }
      if (!hasUserText) return decision

      // 工具门控：没有 loreskill 工具的 agent 提醒了也兑现不了
      if (deps.hasTool !== undefined && !deps.hasTool(payload.agent)) return decision

      const agentKey = payload.agent as unknown as object
      if (agentKey === null || typeof agentKey !== 'object') return decision
      const baseline = baselines.get(agentKey)
      if (baseline === undefined) {
        // 首次观察：只记基线不提醒（会话刚开始/插件中途加载，没有内容可沉淀）
        baselines.set(agentKey, turn)
        return decision
      }
      if (turn - baseline < interval) return decision
      baselines.set(agentKey, turn)
      logEvent('info', 'distill.reminder', { turn })
      return { ...decision, messages: [...decision.messages, distillReminderNotice()] }
    } catch (e) {
      logEvent('warn', 'distill.reminder.error', { error: String(e).slice(0, 200) })
      return decision
    }
  })
  return dispose
}
