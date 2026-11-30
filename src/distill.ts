/**
 * distill —— 会话沉淀为 skill，稳定部分结晶为 CLI。
 *
 * saveSkill()    校验名字 → 重名告警 → 原子写 <repoDir>/<name>/SKILL.md。
 * crystallize()  已有 skill 上建 scripts/cli.py argparse 脚手架（幂等）。
 */

import { mkdir, readdir, readFile, rename, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { expandHome, parseFrontmatter, type SkillRepo, renameRetry, tmpName} from './repo.js'
import type { Config } from './config.js'
import { findSimilarSkill } from './dedupe.js'
import { mutex } from './gitops.js'

const SKILL_NAME_RE = /^[a-z0-9][a-z0-9-]{0,63}$/

export interface SaveOpts {
  /** true = 更新已有技能：旧 SKILL.md 归档 versions/v<N+1> 后覆盖写 */
  overwrite?: boolean
  /** 'global' | 'workspace'，写入 frontmatter scope */
  scope?: string
  /** scope=workspace 时绑定的工作区绝对路径 */
  workspace?: string
  /** 创建时所在工作区（记录用） */
  originWorkspace?: string
  /** 体内结晶（beta.21）：随技能一并写入 scripts/cli.py 的 Python 脚本内容。
   *  会话里反复执行的稳定命令，agent 在沉淀时直接固化——不再走事后脚手架。 */
  cli?: string
}

/**
 * setFrontmatterKeys —— 在 SKILL.md 全文的 frontmatter 里写/删简单键。
 * value=null 删键；仅适合单行值键（scope/workspace/originWorkspace/status），
 * 不处理块标量值的续行。
 */
export function setFrontmatterKeys(body: string, kv: Record<string, string | null>): string {
  const m = body.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n/)
  if (!m) return body
  const lines = m[1].split(/\r?\n/)
  for (const [key, val] of Object.entries(kv)) {
    const re = new RegExp('^' + key + '\\s*:')
    const idx = lines.findIndex(l => re.test(l))
    if (val === null) {
      if (idx >= 0) lines.splice(idx, 1)
      continue
    }
    const safe = /[:#]/.test(val) || val !== val.trim() ? JSON.stringify(val) : val
    const line = key + ': ' + safe
    if (idx >= 0) lines[idx] = line
    else lines.push(line)
  }
  while (lines.length > 0 && lines[lines.length - 1].trim() === '') lines.pop()
  return '---\n' + lines.join('\n') + '\n---\n' + body.slice(m[0].length)
}

/** saveSkill 的导出壳：与 git 操作同一把进程内互斥锁串行化——
 *  防止自动 tick 与手动 save 并发时 versions/vN 扫描竞态与 index.lock 撞车（顾问审核修正版） */
export async function saveSkill(repo: SkillRepo, repoDir: string, name: string, body: string, opts: SaveOpts = {}): Promise<{ ok: boolean; message: string; path?: string }> {
  return mutex(() => saveSkillImpl(repo, repoDir, name, body, opts))
}

async function saveSkillImpl(repo: SkillRepo, repoDir: string, name: string, body: string, opts: SaveOpts = {}): Promise<{ ok: boolean; message: string; path?: string }> {
  if (!SKILL_NAME_RE.test(name)) {
    return { ok: false, message: '技能名 ' + JSON.stringify(name) + ' 不合法：须小写字母/数字/连字符开头。' }
  }
  if (!/^---[\s\S]*name:/.test(body.trim())) {
    return { ok: false, message: 'body 须以 --- frontmatter 开头且含 name: 字段。' }
  }
  if (opts.scope !== undefined && opts.scope !== '' && opts.scope !== 'global' && opts.scope !== 'workspace') {
    return { ok: false, message: 'scope 只能是 global 或 workspace。' }
  }
  const existing = await repo.list()
  const dupe = existing.find(e => e.name === name)
  if (dupe !== undefined && opts.overwrite !== true) {
    return { ok: false, message: '技能 ' + JSON.stringify(name) + ' 已存在：' + dupe.dir + '。纠正/更新已有技能时用 overwrite=true（旧版自动归档 versions/vN）。' }
  }
  // scope 元数据合成：显式 opts 优先；overwrite 时未指定的键继承旧版
  // （overwrite 是更新正文，不该把已有标签冲掉）
  const effScope = (opts.scope ?? '') !== '' ? (opts.scope ?? '') : (dupe?.scope ?? '')
  const effWorkspace = (opts.workspace ?? '') !== '' ? (opts.workspace ?? '') : (dupe?.workspace ?? '')
  const effOrigin = (opts.originWorkspace ?? '') !== '' ? (opts.originWorkspace ?? '') : (dupe?.originWorkspace ?? '')
  if (effScope === 'workspace' && effWorkspace === '') {
    return { ok: false, message: 'scope=workspace 需要 workspace（工作区绝对路径）。' }
  }
  const root = expandHome(repoDir)
  const dir = path.join(root, name)
  if (dupe === undefined) {
    try { const st = await stat(dir); if (st.isDirectory()) return { ok: false, message: '目录已存在：' + dir } } catch { /* 可写 */ }
  }
  // scope 键写入 frontmatter（global 时清掉 workspace 键；originWorkspace 尽量留痕）
  let finalBody = body
  if (effScope !== '') {
    const kv: Record<string, string | null> = { scope: effScope }
    kv.workspace = effScope === 'workspace' ? effWorkspace : null
    if (effOrigin !== '') kv.originWorkspace = effOrigin
    finalBody = setFrontmatterKeys(finalBody, kv)
  } else if (effOrigin !== '') {
    finalBody = setFrontmatterKeys(finalBody, { originWorkspace: effOrigin })
  }
  // overwrite：先把旧 SKILL.md 归档 versions/v<N+1>/
  let archived = 0
  if (dupe !== undefined) {
    let cur = ''
    try { cur = await readFile(path.join(dir, 'SKILL.md'), 'utf8') } catch { /* 无旧文件 */ }
    if (cur !== '') {
      const vroot = path.join(dir, 'versions')
      let maxV = 0
      try {
        for (const e of await readdir(vroot)) {
          const mm = /^v(\d+)$/.exec(e)
          if (mm) maxV = Math.max(maxV, parseInt(mm[1], 10))
        }
      } catch { /* versions 不存在 → v1 */ }
      archived = maxV + 1
      const vdir = path.join(vroot, 'v' + String(archived))
      await mkdir(vdir, { recursive: true })
      await writeFile(path.join(vdir, 'SKILL.md'), cur, 'utf8')
    }
  }
  await mkdir(dir, { recursive: true })
  const target = path.join(dir, 'SKILL.md')
  const tmp = tmpName(target)
  const content = finalBody.trimEnd() + '\n'
  await writeFile(tmp, content, 'utf8')
  await renameRetry(tmp, target)
  // 体内结晶：cli 脚本随技能一并落盘（覆盖写——agent 交代的版本就是最新版）
  if (opts.cli !== undefined && opts.cli.trim() !== '') {
    const scriptsDir = path.join(dir, 'scripts')
    await mkdir(scriptsDir, { recursive: true })
    const cliTarget = path.join(scriptsDir, 'cli.py')
    const cliTmp = tmpName(cliTarget)
    await writeFile(cliTmp, opts.cli, 'utf8')
    await renameRetry(cliTmp, cliTarget)
  }
  const verb = dupe !== undefined
    ? '已更新 ' + name + (archived > 0 ? '（旧版归档 versions/v' + String(archived) + '）' : '')
    : '已沉淀 ' + name
  return { ok: true, message: verb + ' → ' + target + '（' + content.length + ' 字符）。约 10s 后 list/search 可见。', path: target }
}

/**
 * scopeSkill —— 变更已有技能的 scope 标签（通用 ↔ 工作区限定双向切换）。
 * scope=workspace 时绑定路径优先取传入 workspace，其次技能已有的 workspace/originWorkspace。
 * 转 global 时删掉 workspace 键但保留 originWorkspace 备查。
 */
export async function scopeSkill(repo: SkillRepo, name: string, scope: string, workspace?: string): Promise<{ ok: boolean; message: string; path?: string }> {
  if (scope !== 'global' && scope !== 'workspace') {
    return { ok: false, message: 'scope 只能是 global 或 workspace。' }
  }
  const entries = await repo.list()
  const entry = entries.find(e => e.name === name)
  if (!entry) return { ok: false, message: '技能 ' + JSON.stringify(name) + ' 不在仓里。' }
  const kv: Record<string, string | null> = { scope }
  if (scope === 'workspace') {
    const ws = (workspace ?? '').trim() || entry.workspace || entry.originWorkspace || ''
    if (ws === '') return { ok: false, message: 'scope=workspace 需要绑定工作区：传 workspace 参数（该技能无 originWorkspace 记录）。' }
    kv.workspace = ws
    if (!entry.originWorkspace) kv.originWorkspace = ws
  } else {
    kv.workspace = null
  }
  const target = path.join(entry.dir, 'SKILL.md')
  let cur = ''
  try { cur = await readFile(target, 'utf8') } catch { return { ok: false, message: 'SKILL.md 不可读：' + target } }
  const next = setFrontmatterKeys(cur, kv)
  const tmp = tmpName(target)
  await writeFile(tmp, next, 'utf8')
  await renameRetry(tmp, target)
  const desc = scope === 'workspace' ? 'workspace（绑定 ' + String(kv.workspace) + '）' : 'global'
  return { ok: true, message: name + ' scope → ' + desc + '。约 10s 后 list/search 可见。', path: target }
}

/**
 * callDistillModel —— 用配置的 OpenAI 兼容 chat 端点把会话摘要成稿为 SKILL.md。
 * 返回模型原文（预期以 --- frontmatter 开头）；网络/格式错误都抛异常由上层信封。
 */export interface DistillLlm {
  baseURL: string
  model: string
  apiKeyEnv?: string
  /** 直接给 key（LoreSkill config.yaml 的 api_key 就是这种） */
  apiKey?: string
  /** 'responses' 走 /responses 输入格式；其余走 /chat/completions */
  apiMode?: string
}

/**
 * readLoreskillLlmConfig —— distill 未显式配置时，回退读 LoreSkill 自己的
 * ~/.skillclaw/config.yaml 的 llm 段（api_base/model_id/api_key/api_mode），
 * 与 LoreSkill evolve 引擎共用同一个模型端点。YAML-lite 只取 llm: 块下简单键值。
 */
export async function readLoreskillLlmConfig(): Promise<DistillLlm | undefined> {
  try {
    // CRLF 归一化：Windows 上该文件可能被编辑器/git autocrlf 写成 \r\n，\n 正则全死
    const text = (await readFile(expandHome('~/.skillclaw/config.yaml'), 'utf8')).replace(/\r\n/g, '\n')
    const m = text.match(/^llm:[ \t]*\n((?:[ \t]+\S[^\n]*\n?)+)/m)
    if (!m) return undefined
    const pick = (k: string): string => {
      const v = m[1].match(new RegExp('^[ \\t]*' + k + ':[ \\t]*([^\\n]*)$', 'm'))?.[1] ?? ''
      return v.trim().replace(/^['\"](.*)['\"]$/, '$1')
    }
    const baseURL = pick('api_base')
    const model = pick('model_id') !== '' ? pick('model_id') : pick('model')
    if (baseURL === '' || model === '') return undefined
    const apiKey = pick('api_key')
    const apiMode = pick('api_mode')
    return { baseURL, model, ...(apiKey !== '' ? { apiKey } : {}), ...(apiMode !== '' ? { apiMode } : {}) }
  } catch { return undefined }
}

/**
 * callDistillModel —— 用 OpenAI 兼容端点把会话摘要成稿为 SKILL.md。
 * apiMode='responses' 时按 /responses 输入格式发（LoreSkill config 常见配置）；
 * 其余走 /chat/completions。返回模型原文（预期以 --- frontmatter 开头）。
 */
/**
 * callChat —— 公共单轮对话调用：apiMode='responses' 走 /responses 输入格式，
 * 其余走 /chat/completions。返回模型文本原文（不剥围栏）。
 */
let credRefsCache: { file: string; mtimeMs: number; refs: Record<string, string> } | undefined

/** API key 解析：apiKey 直给 → 进程环境变量 → DSH .credentials.yaml 的 refs 段。
 *  导出供 embedding 路径复用（beta.19 修复：embedding 曾只读 env，Electron 环境永远 401）。 */
export async function resolveApiKey(llm: { apiKey?: string; apiKeyEnv?: string }): Promise<string | undefined> {
  if (llm.apiKey !== undefined && llm.apiKey !== '') return llm.apiKey
  const envName = llm.apiKeyEnv ?? ''
  if (envName !== '') {
    const k = process.env[envName]
    if (k !== undefined && k !== '') return k
  }
  const home = process.env.DSH_HOME ?? expandHome('~/.dsh')
  const file = path.join(home, '.credentials.yaml')
  // 缓存按 mtime+size 失效：运行期改 key（换 provider/轮换）不用重启宿主
  let curMtime = -1
  try { curMtime = (await stat(file)).mtimeMs } catch { /* 文件缺失 */ }
  if (credRefsCache === undefined || credRefsCache.file !== file || credRefsCache.mtimeMs !== curMtime) {
    const refs: Record<string, string> = {}
    try {
      const text = (await readFile(file, 'utf8')).replace(/\r\n/g, '\n')
      const m = text.match(/^refs:[ \t]*\n((?:[ \t]+\S[^\n]*\n?)+)/m)
      if (m) {
        for (const ln of m[1].split('\n')) {
          const kv = ln.match(/^[ \t]*(\S+):[ \t]*([^\n]*)$/)
          if (kv) refs[kv[1]] = kv[2].trim().replace(/^['\"](.*)['\"]$/, '$1')
        }
      }
    } catch { /* 文件缺失 → 空表 */ }
    credRefsCache = { file, mtimeMs: curMtime, refs }
  }
  return envName !== '' ? credRefsCache.refs[envName] : undefined
}

export async function callChat(llm: DistillLlm, sys: string, user: string, temperature = 0.3): Promise<string> {
  const base = expandHome(llm.baseURL).replace(/\/+$/, '')
  const hasVer = /\/v\d+$/.test(base)
  const responses = llm.apiMode === 'responses'
  const url = hasVer ? base + (responses ? '/responses' : '/chat/completions')
    : base + '/v1' + (responses ? '/responses' : '/chat/completions')
  const headers: Record<string, string> = { 'content-type': 'application/json' }
  const key = await resolveApiKey(llm)
  if (key !== undefined && key !== '') headers['authorization'] = 'Bearer ' + key
  const body = responses
    ? { model: llm.model, input: [{ role: 'system', content: sys }, { role: 'user', content: user }], stream: false }
    : { model: llm.model, messages: [{ role: 'system', content: sys }, { role: 'user', content: user }], temperature, stream: false }
  const r = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body) })
  if (!r.ok) throw new Error('distill endpoint HTTP ' + r.status + ': ' + (await r.text()).slice(0, 200))
  const j = await r.json() as {
    choices?: { message?: { content?: string } }[]
    output_text?: string
    output?: { content?: { type?: string; text?: string }[] }[]
  }
  const text = responses
    ? (j.output_text ?? (j.output ?? []).flatMap(o => o.content ?? []).filter(c => c.type === 'output_text' && typeof c.text === 'string').map(c => c.text ?? '').join(''))
    : (j.choices?.[0]?.message?.content ?? '')
  if (text.trim() === '') throw new Error('distill endpoint 返回空内容')
  return text.trim()
}

/** 统一对话调用：DSH 目录路由或裸端点各自实现成这个形状。 */
export type ChatFn = (sys: string, user: string, temperature?: number) => Promise<string>

export async function callDistillModel(
  chat: ChatFn,
  transcriptText: string,
  skillName: string,
  instruction?: string,
): Promise<string> {
  const sys = [
    '你是技能沉淀助手。把一段 agent 会话摘要提炼成一份可复用的 SKILL.md。',
    '硬性要求：',
    '- 只输出 SKILL.md 正文本身，不要任何前后缀解释或 markdown 围栏。',
    '- 必须以 --- 开头的 YAML frontmatter 起头，含 name: ' + skillName + ' 和一行 description:（说明什么时候该用这个技能）。',
    '- frontmatter 之后是 Markdown 正文：触发场景（用问题类型描述，不只写本次实例）、操作步骤、关键命令（逐字保留，能直接复制执行）、注意事项。',
    '- description 写法（决定以后能不能被检索命中，全篇最重要的一行）：先写能力/问题类型（什么时候该用），再写领域实例；≤90 字。',
    '  好：「批量读取 xlsx 检测数据画分布直方图的流程（openpyxl 避坑、按类分组出图、目检判读），实例为字符常规检测边界宽度数据」',
    '  坏：「字符常规检测数据的分布图绘制流程」——只有领域词汇，换批数据换种说法就检索不到。',
    '- 抽象层级：沉淀「可迁移的做法」，不是「这次任务本身」。命令、参数、坑这些 know-how 必须保真（只提炼会话里真实出现过、被验证有效的做法，不虚构），但步骤描述要抽象到「同类问题」层级——未来遇到同类任务的人用的词汇可能和这次完全不同。',
    '- 若会话里出现用户对 agent 的纠正或偏好表达（「不对」「别这样」「以后都…」「我说过」），正文须含「历史教训」小节：逐条记何时被纠正、规则为什么这么定，防止以后被改回去；无纠正则省略该节。',
    '- 命令写全路径/全参数，参数化的位置用 <占位> 标出。',
    '- 内容边界（防污染，Windows 实战教训）：正文只写领域 know-how。严禁把本插件/工具本身的操作指引写进技能——例如「先调用 loreskill action=load」「若有技能召回…」「沉淀提醒」「auto-distill」这类元流程文字。技能是给未来任务用的操作手册，不是本仓库的使用说明；会话里出现的召回提示、插件通知都不是技能内容。',
  ].join('\n')
  const user = (instruction !== undefined && instruction !== '' ? '额外要求：' + instruction + '\n\n' : '') + '会话摘要：\n' + transcriptText
  const text = await chat(sys, user)
  const fence = /^```(?:markdown|md|yaml)?\s*\n?/
  const fenceEnd = /\n?```\s*$/
  return text.replace(fence, '').replace(fenceEnd, '').trim()
}

/**
 * stripLoreskillBoilerplate —— 剥离正文里的元流程污染（beta.21）。
 * Windows 实战教训：distill 把召回提示原文抄进技能正文（「若有技能召回，先
 * skillclaw action=load」），模型按指引调用不存在的工具=乱调用。
 * 返回 { body, stripped }——stripped 为剔除的行数，供工具消息报告。
 */
export function stripLoreskillBoilerplate(body: string): { body: string; stripped: number } {
  const lines = body.split('\n')
  const bad = /(?:^|\s)(?:loreskill|skillclaw)\s+action=|LoreSkill 召回|LoreSkill 沉淀提醒|若有技能召回|auto-distill|召回指针/i
  const kept: string[] = []
  let stripped = 0
  for (const ln of lines) {
    if (bad.test(ln)) { stripped++; continue }
    kept.push(ln)
  }
  // 剥离可能留下的连续空行塌缩
  const out = kept.join('\n').replace(/\n{3,}/g, '\n\n')
  return { body: out, stripped }
}

/**
 * enrichSkillTriggers —— 索引富化（beta.21 检索升级的核心）。
 * BM25 的死穴是词汇重叠：用户说「图会动」检索不到「视觉测量」。解法是索引时
 * 用 LLM 生成 8-12 条「用户可能的说法」追加进正文——用户 vocab 进了索引，
 * 换皮说法从此命中。零运行时成本（pre-step 热路径仍是纯 BM25），跨平台
 * （无 embedding 服务的 Windows 机器同等受益）。
 * 已有「触发短语」节的技能跳过；失败返回 null（富化是增强不是必需）。
 */
export async function enrichSkillTriggers(chat: ChatFn, body: string, existingQueries?: string): Promise<string | null> {
  if (/## 触发短语/.test(body)) return null
  const sys = [
    '你是检索索引工程师。给你一份技能文档，生成未来用户可能需要这个技能时会说的原话。',
    '要求：',
    '- 8-12 条，每条是一个简短的用户表述（5-25 字），用引号包裹，一行一条。',
    '- 覆盖不同抽象层级与词汇风格：领域术语版、口语版、症状描述版（「我的图一直在晃」）、错误信息版、任务目标版。',
    '- 用中文为主，关键英文术语保留。',
    '- 只输出这些行，不要标题、编号或任何解释。',
  ].join('\n')
  const user = '技能文档：\n' + body.slice(0, 4000)
  try {
    const text = await chat(sys, user, 0.7)
    const lines = text.split('\n').map(l => l.trim()).filter(l => l.length >= 4 && l.length <= 120 && !l.startsWith('#'))
    if (lines.length < 3) return null
    return '\n\n## 触发短语（用户可能的说法）\n\n' + lines.slice(0, 12).map(l => '- ' + l).join('\n') + '\n'
  } catch { return null }
}

/**
 * mergeSkillBodies —— LLM 合并同一主题技能的两版正文。
 * 现有版可能融合了多次会话积累，直接覆盖会丢——合并取并集，冲突以更新更具体的为准。
 */
export async function mergeSkillBodies(chat: ChatFn, existingBody: string, newBody: string): Promise<string> {
  const sys = [
    '你是技能合并器。输入是同一主题技能的两个版本：【现有版】可能融合了多次会话的积累，【新版】来自最新一次会话。输出合并后的完整 SKILL.md。',
    '规则：',
    '- frontmatter 的 name 必须保持现有版的；description 以现有版为基础可微调得更准确，保留其「能力/问题类型在前、领域实例在后」的结构。',
    '- 两版全部有效 know-how 取并集：步骤、命令、参数、坑——去重但不得删减任何一方独有的实操细节。',
    '- 表述冲突时以更具体、更近期的为准。',
    '- 「历史教训」小节必须取并集——每条教训都是真实纠正过的记录，一条都不能丢。',
    '- 只输出合并后的 SKILL.md 全文（以 --- frontmatter 起头），不要任何前后缀解释或 markdown 围栏。',
  ].join('\n')
  const user = '【现有版】\n' + existingBody + '\n\n【新版】\n' + newBody
  const text = await chat(sys, user)
  const fence = /^```(?:markdown|md|yaml)?\s*\n?/
  const fenceEnd = /\n?```\s*$/
  return text.replace(fence, '').replace(fenceEnd, '').trim()
}

export interface DistillOutcome {
  /** 最终落盘的技能名——merged 时=被并入的既有技能名，否则=请求的新名 */
  finalName: string
  /** 最终写入的正文（merged 时=合并版） */
  drafted: string
  merged?: { into: string; similarity: number; method: string }
  save: { ok: boolean; message: string; path?: string }
  /** 元流程污染剥离行数（beta.22：strip 不静默——报告给调用方与日志） */
  stripped?: number
}

/**
 * distillAndSave —— 成稿 → 碎片检测 → （命中：LLM 合并并 overwrite 既有技能 / 未命中：新建）。
 * 碎片合并只处理「不同名但同主题」；精确同名的处理权在调用方。
 * 合并时保留被并入技能的 scope/workspace/originWorkspace/status 键（LLM 成稿不携带这些管理键）。
 */
export async function distillAndSave(deps: {
  chat: ChatFn
  transcriptText: string
  name: string
  instruction?: string
  repo: SkillRepo
  repoDir: string
  config: Config
  saveOpts?: SaveOpts
}): Promise<DistillOutcome> {
  // 元流程污染剥离 + 索引富化（beta.21）：LLM 成稿常把召回提示抄进正文，
  // 且成稿词汇局限于会话实例——富化生成换皮说法，检索召回面实质扩大
  const stripResult = stripLoreskillBoilerplate(await callDistillModel(deps.chat, deps.transcriptText, deps.name, deps.instruction))
  let drafted = stripResult.body
  if (stripResult.stripped > 0) {
    const { logEvent } = await import('./log.js')
    logEvent('warn', 'distill.strip', { name: deps.name, lines: stripResult.stripped })
  }
  if (deps.config.enrichTriggers) {
    const section = await enrichSkillTriggers(deps.chat, drafted)
    if (section !== null) drafted = drafted.trimEnd() + section
  }
  let desc = ''
  try { desc = parseFrontmatter(drafted)?.description ?? '' } catch { desc = '' }
  const entries = await deps.repo.list()
  const similar = await findSimilarSkill(entries, deps.name + '\n' + desc, deps.config, deps.name)
  if (similar !== undefined) {
    const target = entries.find(e => e.name === similar.name)
    if (target !== undefined) {
      const existingRaw = await readFile(path.join(target.dir, 'SKILL.md'), 'utf8')
      let merged = await mergeSkillBodies(deps.chat, existingRaw, drafted)
      // 管理键以被并入技能原值为准——LLM 不知道也不该决定这些
      const fm = parseFrontmatter(existingRaw)
      const preserve: Record<string, string | null> = { name: similar.name }
      if (fm !== null) {
      if (fm.scope !== '') preserve.scope = fm.scope
      if (fm.workspace !== '') preserve.workspace = fm.workspace
      if (fm.originWorkspace !== '') preserve.originWorkspace = fm.originWorkspace
      if (fm.status !== '') preserve.status = fm.status
      }
      if (Object.keys(preserve).length > 0) merged = setFrontmatterKeys(merged, preserve)
      const r = await saveSkill(deps.repo, deps.repoDir, similar.name, merged, { overwrite: true })
      return {
        finalName: similar.name,
        drafted: merged,
        merged: { into: similar.name, similarity: similar.score, method: similar.method },
        save: r,
        stripped: stripResult.stripped,
      }
    }
  }
  const r = await saveSkill(deps.repo, deps.repoDir, deps.name, drafted, deps.saveOpts ?? {})
  return { finalName: deps.name, drafted, save: r, stripped: stripResult.stripped }
}


const CLI_SCAFFOLD = "#!/usr/bin/env python3\n\"\"\"<NAME> —— 固化 CLI。由 dsh-loreskill crystallize 生成。\n\n把 skill 里稳定、可重复的命令固化成子命令；模型只需\n  python3 scripts/cli.py <subcommand> [args]\n调用，不再复述长命令。\n\"\"\"\nimport argparse\nimport sys\n\n\ndef cmd_example(args: argparse.Namespace) -> int:\n    \"\"\"示例子命令：替换成你的固化操作。\"\"\"\n    print(\"example subcommand, arg =\", args.arg)\n    return 0\n\n\ndef main() -> int:\n    p = argparse.ArgumentParser(prog=\"<NAME>\")\n    sub = p.add_subparsers(dest=\"cmd\", required=True)\n\n    s = sub.add_parser(\"example\", help=\"示例子命令\")\n    s.add_argument(\"arg\", nargs=\"?\", default=\"\")\n    s.set_defaults(func=cmd_example)\n\n    args = p.parse_args()\n    return args.func(args)\n\n\nif __name__ == \"__main__\":\n    sys.exit(main())\n"

export async function crystallize(repo: SkillRepo, name: string): Promise<{ ok: boolean; message: string; cliPath?: string }> {
  const entries = await repo.list()
  const entry = entries.find(e => e.name === name)
  if (!entry) return { ok: false, message: '技能 ' + JSON.stringify(name) + ' 不在仓里。先 loreskill save 沉淀。' }
  const scriptsDir = path.join(entry.dir, 'scripts')
  const cliPath = path.join(scriptsDir, 'cli.py')
  let existed = false
  try { const st = await stat(cliPath); existed = st.isFile() } catch {}
  if (!existed) {
    await mkdir(scriptsDir, { recursive: true })
    const tmp = tmpName(cliPath)
    await writeFile(tmp, CLI_SCAFFOLD.replaceAll('<NAME>', name), 'utf8')
    await renameRetry(tmp, cliPath)
  }
  const skill = await readFile(path.join(entry.dir, 'SKILL.md'), 'utf8')
  const hasScriptsRef = /scripts\/cli\.py/.test(skill)
  return {
    ok: true, cliPath,
    message: (existed ? 'cli.py 已存在（未覆盖）：' : '已生成脚手架：') + cliPath + '\n\n' +
      '下一步：1) 把固定命令搬进 scripts/cli.py 子命令；2) SKILL.md 正文把那段换成一行 python3 scripts/cli.py <cmd>；3) frontmatter status 改 cli（可选）。' +
      (hasScriptsRef ? '（SKILL.md 已引用 cli.py）' : '（SKILL.md 尚未引用 cli.py）'),
  }
}