/**
 * reminder —— 事件驱动反思触发器（beta.22 顾问修正版，v2.0 从 recall.ts 抽存）。
 *
 * 「这段会话有没有值得沉淀的」——但只在有证据表明工作完成时才问。
 * 这是沉淀管线的体内时机补充：save/distill 靠 agent 自觉，但实测（m05432）
 * 高价值可沉淀片段无人主动沉淀——hermes 每 10 轮注的就是这种反思触发器。
 *
 * 设计：任务完成+有验证结果时提醒一次；10 轮 cadence 只作节流不作触发；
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

import type { Context } from '@deepseek-ai/cordis'
import { createUserMessage } from '@deepseek-ai/dsh-llm'
import type { Config } from './config.js'
import { logEvent } from './log.js'

/** 最小结构契约——只对齐我们用到的字段，避免深依赖宿主类型版本。 */
interface ReminderUserMessage {
  content?: unknown
  source?: { kind?: string; form?: string; summary?: string }
}
interface PreStepPayload {
  agent: unknown
  messages?: ReminderUserMessage[]
  turn?: number
  step?: number
}
interface PreStepEnter { kind: 'enter'; messages: ReminderUserMessage[] }
type PreStepDecision = PreStepEnter | { kind: string }
type WaterfallNext = () => Promise<PreStepDecision>

/** 从消息 content 数组提取纯文本（type==='text' 项拼接）。 */
function extractText(message: ReminderUserMessage): string {
  if (!Array.isArray(message.content)) return ''
  let out = ''
  for (const part of message.content as { type?: string; text?: string }[]) {
    if (part !== null && typeof part === 'object' && part.type === 'text' && typeof part.text === 'string') out += part.text + ' '
  }
  return out.trim()
}

/** 是否真实任务内容——任务边界判定的 allowlist（beta.23 教训：机器噪音
 *  source.kind 大量存在于消息流，只有 user/schedule/goal 是真实任务输入；
 *  无 source 视为真实创作内容保守纳入；插件消息天然不在白名单防自喂循环）。 */
function isTaskContent(message: ReminderUserMessage): boolean {
  const kind = message.source?.kind ?? ''
  if (kind === '') return true
  return kind === 'user' || kind === 'schedule' || kind === 'goal'
}

function distillReminderNotice(): ReminderUserMessage {
  const text = '[LoreSkill 沉淀提醒] 刚完成的这段工作里如果有可复用的做法、排障路径、或用户纠正点，现在就用 loreskill action=save 亲手撰写技能——你亲历了这段会话，你是最好的作者：description 先写能力/问题类型再写领域实例，命令逐字保真，用户纠正记入「历史教训」小节；反复执行的稳定命令用 cli 参数一并固化成 scripts/cli.py。只有内容又长又杂自己写不动时，才用 action=distill（session 传 last）借沉淀模型成稿。没有可沉淀的内容就忽略本条——不要为凑数硬写。'
  return createUserMessage({
    content: [{ type: 'text', text }],
    source: { kind: 'plugin:dsh-loreskill', form: 'notice', summary: '沉淀反思提醒' },
  }) as unknown as ReminderUserMessage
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
const VERIFY_RE = /(pass|passed|✓|success|succeeded|编译成功|构建成功|测试通过|验证通过|ok)/i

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
