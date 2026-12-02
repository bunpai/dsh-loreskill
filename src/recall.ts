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
 * - 检索分两层（beta.24 修订）：BM25 快速路永远先行（毫秒级、无网络）；
 *   BM25 全落空时本地 embedding 兜底——transformers.js 小模型热推理 ~2ms，
 *   无服务依赖，失败/未就绪静默回退纯 BM25。跨语言词汇鸿沟（中文口语 vs
 *   英文 kebab-case 技能名）只有语义层能跨。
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
import { rankBm25, cosine, embedDocs, resolveEmbedder } from './search.js'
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

/** 是否真实任务内容——召回查询与任务边界判定共用的 allowlist（beta.23）。
 *
 *  背景（live 实测误诊链）：会话消息流里 user/message 的 source.kind 有大量机器
 *  噪音——skill-catalog（整本技能目录 31K 字符！）/runtime-context/time-context/
 *  dsh-mnemon/user-approval/model-selection/subagent-settled/tool-jobs。它们双向
 *  危害：①噪音挤占 800 字符查询预算稀释覆盖率，真命中被压分误杀（实测正确技能
 *  16.4→4.4 压线）②噪音文本的 DSH/plugin 词汇让元技能蹭分误注入。beta.22 前只滤
 *  plugin: 前缀，噪音全参与打分。
 *
 *  精度优先原则：漏召静默无害，误召有害——宁可用 allowlist 漏掉未来某种新型
 *  真实输入渠道，也不让未知机器噪音混进来。无 source 视为真实创作内容（保守纳入）。
 *  本判定同时满足防自喂循环：插件消息（plugin:/plugin kind）天然不在白名单里。 */
function isTaskContent(message: RecallUserMessage): boolean {
  const kind = message.source?.kind ?? ''
  if (kind === '') return true
  return kind === 'user' || kind === 'schedule' || kind === 'goal'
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

/** 向量命中双门过滤（beta.28）——纯函数导出便于单测。
 *  绝对阈值对向量召回结构性失效（VL-2B/bge 双模型实测）：向量空间里「最相近的
 *  邻居」永远存在，无关查询的 top1 分（0.657）可以比真命中（0.654）还高——压缩
 *  空间中技术中文 topical 相似度 dominate，任何固定阈值都分不开。
 *  但 margin（分数超出其余候选均值）完美分离：无关查询全体挤在一起 margin≤0.079，
 *  真命中技能从分布里跳出来 margin≥0.101（两个模型同规律，7 查询样本）。
 *  双门互补：绝对地板杀低分垃圾（全体贴地时矮子拔将军的情形），
 *  margin 杀压缩空间的假朋友。边界：仅 1 个候选时 margin 无意义只走地板；
 *  margin=0 视为关闭该门（用户直觉里的「off」值），退化为纯绝对地板。 */
export function filterEmbedHits<T extends { score: number }>(
  scored: T[],
  absFloor: number,
  margin: number,
): T[] {
  const out: T[] = []
  for (const s of scored) {
    if (s.score < absFloor) continue
    if (scored.length >= 2) {
      let restSum = 0
      let restN = 0
      for (const o of scored) {
        if (o === s) continue
        restSum += o.score
        restN++
      }
      if (margin > 0 && restN > 0 && s.score - restSum / restN < margin) continue
    }
    out.push(s)
  }
  return out
}

/** embedding 兜底召回（beta.26 引擎统一）：BM25 全落空时的语义补刀。
 *  词汇鸿沟实证：「在测试环境下测试」BM25 0.5 分（阈值 4 永远够不着），
 *  cosine 0.54——用户口语化短消息与技能名/描述的字面错位是 BM25 结构性盲区。
 *  引擎由 retrieval 模式统一选定（localembedding=内置 / embedding=远端），
 *  文档向量与 search/dedupe 共享磁盘缓存（embedDocs 按模型键控）。
 *  关键路径保护：pre-step 瀑布在等，整个语义调用 4s 封顶——远端端点挂死时
 *  不能拖住用户消息进 LLM 的第一步（内置引擎 ~2ms 永远碰不到上限）。
 *  任何失败返回空（= 纯 BM25 行为，不引入新故障面）。 */
async function embeddingFallback(
  visible: SkillEntry[],
  queryText: string,
  config: Config,
): Promise<{ name: string; description: string; score: number }[]> {
  try {
    const emb = await resolveEmbedder(config)
    if (emb === undefined) return []
    type Hit = { name: string; description: string; score: number }
    const work = (async (): Promise<Hit[]> => {
      const [qv] = await emb.embed([queryText])
      if (qv === undefined || qv.length === 0) return []
      const docVecs = await embedDocs(visible, config, emb.model, emb.embed)
      const scored: Hit[] = []
      for (let i = 0; i < visible.length; i++) {
        const v = docVecs[i]
        if (v === undefined || v.length !== qv.length) continue
        scored.push({ name: visible[i].name, description: visible[i].description, score: cosine(qv, v) })
      }
      return filterEmbedHits(scored, config.localEmbeddingThreshold, config.recallEmbedMargin).sort((a, b) => b.score - a.score)
    })().catch(() => [] as Hit[])
    // 4s 封顶的竞速；输家 promise 已内挂 catch，不会 unhandled rejection
    const timeout = new Promise<Hit[]>(res => setTimeout(() => res([]), 4000))
    return await Promise.race([work, timeout])
  } catch { return [] }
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

      // 汇总本批真实任务内容的文本（机器噪音 kind 全排除——allowlist，见 isTaskContent）
      let queryText = ''
      for (const m of incoming) {
        if (!isTaskContent(m)) continue
        queryText += extractText(m) + ' '
      }
      queryText = queryText.trim().slice(0, QUERY_CAP)
      if (queryText.length < MIN_QUERY_CHARS) return decision

      // 检索：cwd 可见性过滤（workspace 技能不跨域召回）+ BM25
      const cwd = payload.agent?.session?.header?.cwd ?? ''
      const all = await deps.repo.list()
      const visible = visibleByCwd(all, cwd)
      if (visible.length === 0) return decision
      // 家族折叠（beta.21）：同主题变体簇（ic-sway-vision-measure/ic-sway-jitter-measurement
      // 这类名字 token 重叠 ≥50% 的技能）一次最多召回一个——Windows 实测 4 个槽位
      // 被同一家族占满，注意力稀释还浪费冷却。簇内保留分数最高者（输入已按分排序）。
      const collapseAndCap = (scored: { name: string; description: string; score: number }[]): { name: string; description: string; score: number }[] => {
        const familiyCollapsed: { name: string; description: string; score: number }[] = []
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
        return familiyCollapsed.slice(0, Math.max(1, config.recallMaxSkills))
      }

      // BM25 快速路：命中即走，毫秒级零成本
      const ranked = rankBm25(visible, queryText, config)
      let method = 'bm25'
      let hits = collapseAndCap(ranked.filter(s => s.score >= config.recallMinScore))
      // embedding 兜底（beta.24）：BM25 全落空时语义补刀——本地引擎热推理 ~2ms，
      // 无网络无服务依赖；未就绪/失败返回空 = 纯 BM25 行为
      if (hits.length === 0 && (config.retrieval === 'localembedding' || config.retrieval === 'embedding')) {
        const embHits = await embeddingFallback(visible, queryText, config)
        if (embHits.length > 0) {
          method = 'embed'
          hits = collapseAndCap(embHits)
        }
      }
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
        scores: freshHits.map(h => Math.round(h.score * 1000) / 1000).join(','),
        turn: payload.turn ?? -1,
        method, // bm25|embed——转化率分析要分开看两路的功劳（beta.24）
      })
      return { ...decision, messages: [...decision.messages, recallNotice(freshHits)] }
    } catch (e) {
      logEvent('warn', 'recall.error', { error: String(e).slice(0, 200) })
      return decision
    }
  })
  return dispose
}

// ---------- 事件驱动沉淀反思提醒（beta.18 引入，beta.22 改事件驱动） ----------
/**
 * wireDistillReminder —— 事件驱动反思触发器（beta.22 顾问修正②，替代 cadence 版）。
 * 「这段会话有没有值得沉淀的」——但只在有证据表明工作完成时才问。
 *
 * 设计（顾问定型）：任务完成+有验证结果时提醒一次；10 轮 cadence 只作节流不作触发；
 * 触发后清零工分——同一批工作绝不重复提醒（压缩后插件内存状态仍在，天然防重复）。
 *
 * 工分机制（tools/result 观测）：
 *   成功执行类工具（bash/run_code/edit/write/multi_edit）+1；
 *   输出含验证模式（pass/✓/success/ok/通过/成功）再 +1——验证过的工作双倍权重；
 *   loreskill save/distill 成功 → 清零（体内沉淀已完成，无需再提醒）。
 *
 * 触发条件（pre-step，全部满足）：
 *   1. 真实用户文本消息进入（任务边界——用户发新消息说明上一段工作收尾了）
 *   2. workUnits >= distillReminderMinWork（默认 3）
 *   3. turn - lastReminderTurn >= distillReminderTurns（节流，默认 10）
 *   4. 工具门控（无 loreskill 工具的 agent 提醒了也兑现不了）
 * distillReminderTurns=0 整体关闭。绝不 throw。
 */
function distillReminderNotice(): RecallUserMessage {
  const text = '[LoreSkill 沉淀提醒] 刚完成的这段工作里如果有可复用的做法、排障路径、或用户纠正点，现在就用 loreskill action=save 亲手撰写技能——你亲历了这段会话，你是最好的作者：description 先写能力/问题类型再写领域实例，命令逐字保真，用户纠正记入「历史教训」小节；反复执行的稳定命令用 cli 参数一并固化成 scripts/cli.py。只有内容又长又杂自己写不动时，才用 action=distill（session 传 last）借沉淀模型成稿。没有可沉淀的内容就忽略本条——不要为凑数硬写。'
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

interface ReminderWork {
  units: number
  lastReminderTurn: number
}

/** 验证模式：输出里出现这些信号说明工作到达了可验证的终点 */
const VERIFY_RE = /(pass|passed|✓|success|succeeded|编译成功|构建成功|测试通过|验证通过|\bok\b)/i

/** 执行类工具：产生实质工作证据的工具名前缀 */
const WORK_TOOL_RE = /^(bash|run_code|edit|write|multi_edit|python)/

/** 从工具结果防御性提取文本（形状不确定，截 2000 字符够用） */
function resultText(result: unknown): string {
  try {
    if (result === null || typeof result !== 'object') return ''
    const r = result as Record<string, unknown>
    for (const key of ['output', 'content', 'text']) {
      const v = r[key]
      if (typeof v === 'string') return v.slice(0, 2000)
      if (Array.isArray(v)) {
        return v.map(p => (p !== null && typeof p === 'object' ? String((p as Record<string, unknown>).text ?? '') : '')).join('\n').slice(0, 2000)
      }
    }
    return ''
  } catch { return '' }
}

export function wireDistillReminder(ctx: Context, deps: DistillReminderDeps): () => void {
  const work = new WeakMap<object, ReminderWork>()

  const stateFor = (agent: unknown): ReminderWork | undefined => {
    if (agent === null || typeof agent !== 'object') return undefined
    const key = agent as object
    let st = work.get(key)
    if (st === undefined) { st = { units: 0, lastReminderTurn: 0 }; work.set(key, st) }
    return st
  }

  // ── 工分观测：tools/result ──
  const disposeResults = (ctx as unknown as {
    on: (event: string, fn: (exec: Record<string, unknown>, result: Record<string, unknown>) => void) => () => void
  }).on('tools/result', (exec, result) => {
    try {
      const config = deps.getConfig()
      if (!config.distillReminderTurns || config.distillReminderTurns <= 0) return
      const agent = exec?.agent
      const st = stateFor(agent)
      if (st === undefined) return
      if (result?.isError === true) return
      const name = String(exec?.name ?? '')
      // 体内沉淀完成信号：save/distill 成功 → 清零不提醒
      if (name === 'loreskill') {
        const action = String((exec?.arguments as Record<string, unknown> | undefined)?.action ?? '')
        if (action === 'save' || action === 'distill') st.units = 0
        return
      }
      if (!WORK_TOOL_RE.test(name)) return
      st.units += 1
      // 验证证据双倍权重：测试通过/构建成功/一切 ok 的输出
      if (VERIFY_RE.test(resultText(result))) st.units += 1
    } catch { /* 观测绝不 throw */ }
  })

  // ── 触发：pre-step 任务边界 ──
  const disposePreStep = (ctx as unknown as {
    on: (event: string, fn: (payload: PreStepPayload, next: WaterfallNext) => Promise<PreStepDecision>) => () => void
  }).on('agent/pre-step', async (payload, next) => {
    const decision = await next()
    try {
      const config = deps.getConfig()
      const throttle = config.distillReminderTurns
      if (!throttle || throttle <= 0) return decision
      if (decision.kind !== 'enter' || !Array.isArray(decision.messages)) return decision
      const incoming = payload.messages ?? []
      if (incoming.length === 0) return decision
      const turn = payload.turn
      if (turn === undefined || turn < 1) return decision

      // 任务边界：真实任务内容消息进入（机器噪音/插件通知/steer 都不算——同一 allowlist）
      let hasUserText = false
      for (const m of incoming) {
        if (!isTaskContent(m)) continue
        if (extractText(m).trim().length >= 1) { hasUserText = true; break }
      }
      if (!hasUserText) return decision

      if (deps.hasTool !== undefined && !deps.hasTool(payload.agent)) return decision

      const st = stateFor(payload.agent)
      if (st === undefined) return decision
      const minWork = config.distillReminderMinWork ?? 3
      if (st.units < minWork) return decision
      if (st.lastReminderTurn > 0 && turn - st.lastReminderTurn < throttle) return decision

      // 触发：清零工分（同一批工作不重复提醒）+ 记轮次
      st.units = 0
      st.lastReminderTurn = turn
      logEvent('info', 'distill.reminder', { turn })
      return { ...decision, messages: [...decision.messages, distillReminderNotice()] }
    } catch (e) {
      logEvent('warn', 'distill.reminder.error', { error: String(e).slice(0, 200) })
      return decision
    }
  })

  return () => { disposeResults(); disposePreStep() }
}
