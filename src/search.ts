/**
 * search —— 三种检索后端。
 *
 * 检索后端三模式（beta.26 统一配置面，retrieval 选定唯一引擎喂饱所有消费者）：
 * localembedding（默认）：内置打包向量引擎，零配置离线可用；
 * embedding：自配远端 OpenAI 兼容端点。两者都做 BM25 召回 + cosine 的
 *   RRF(k=60) 融合；向量按 (model + 文本sha256 + mtime) 缓存在
 *   <repoDir>/.dsh-loreskill-emb.json（按实际模型键控）；失败回落 bm25 不阻断。
 * bm25：纯词汇（k1=1.5, b=0.75，name×4/desc×2/body×1 tf 放大，CJK 单字+bigram）。
 * keyword：legacy 值，按 bm25 处理。
 */

import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import type { Config } from './config.js'
import { expandHome, type SkillEntry } from './repo.js'
import { resolveApiKey } from './distill.js'
import { logEvent } from './log.js'
import { embedLocalBatch, localEmbedStatus } from './local-embed.js'

export interface ScoredSkill {
  name: string
  description: string
  score: number
  path: string
}

const EMB_CACHE_FILE = '.dsh-loreskill-emb.json'
const BM25_K1 = 1.5
const BM25_B = 0.75
const RRF_K = 60

// ── 分词 ─────────────────────────────────────────────

/** keyword 模式用：小写词 + CJK 单字，去重 */
function tokenize(q: string): string[] {
  const terms = q.toLowerCase().match(/[a-z0-9_]+|[\u4e00-\u9fff]/g) ?? []
  return [...new Set(terms)]
}

/** BM25 用：英文/数字词 + CJK 单字 + CJK bigram，保留重复（算 tf） */
export function tokenizeBM25(text: string): string[] {
  const out: string[] = []
  const lower = text.toLowerCase()
  const re = /[a-z0-9_]+|[\u4e00-\u9fff]+/g
  let m: RegExpExecArray | null
  while ((m = re.exec(lower)) !== null) {
    const tok = m[0]
    if (/^[a-z0-9_]+$/.test(tok)) { out.push(tok); continue }
    // CJK 串：单字 + bigram
    for (const ch of tok) out.push(ch)
    for (let i = 0; i + 1 < tok.length; i++) out.push(tok.slice(i, i + 2))
  }
  return out
}

function toFreqMap(tokens: string[]): Map<string, number> {
  const m = new Map<string, number>()
  for (const t of tokens) m.set(t, (m.get(t) ?? 0) + 1)
  return m
}

/** CJK 单字是噪声主力（一个字不携带语义），bigram/英文词才有意义——单字贡献压到 1/4。
 *  校准依据：chitchat '你觉得这个怎么样' 5.0 分几乎全是单字贡献；真任务靠 bigram 命中。 */
function termWeight(t: string): number {
  if (t.length === 1 && /[\u4e00-\u9fff]/.test(t)) return 0.25
  return 1
}

// ── BM25 ─────────────────────────────────────────────

interface Bm25Doc { tf: Map<string, number>; dl: number }

/** 建语料：name×4 + desc×2 + body×1 的 tf 放大文档 */
function buildDocs(entries: SkillEntry[], includeBody: boolean): Bm25Doc[] {
  return entries.map(e => {
    const toks = [
      ...tokenizeBM25(e.name), ...tokenizeBM25(e.name), ...tokenizeBM25(e.name), ...tokenizeBM25(e.name),
      ...tokenizeBM25(e.description), ...tokenizeBM25(e.description),
      ...(includeBody ? tokenizeBM25(e.body) : []),
    ]
    return { tf: toFreqMap(toks), dl: toks.length }
  })
}

/** 覆盖比例压分（beta.22，实机评估台校准）：查询的 content terms（bigram/英文词，
 *  单 CJK 字不算）中命中文档的比例——真实任务查询覆盖大部分领域词汇（实测 ≥0.63），
 *  闲聊/噪音只零散命中常见教学词汇（实测 ≤0.38）。比例是信号，计数不是。
 *  与触发短语富化是同一设计的两半：富化把口语词汇桥进索引抬高真实查询覆盖率，
 *  压分杀掉词汇不对齐的噪音。精度优先——漏召静默，误召训练模型无视注入（Windows 实证）。 */
export function coverageFactor(query: string, docText: string): { ratio: number; factor: number } {
  const terms = [...new Set(tokenizeBM25(query).filter(t => t.length > 1))]
  if (terms.length === 0) return { ratio: 1, factor: 1 }  // 无 content terms 无法度量，不罚
  const doc = docText.toLowerCase()
  let hits = 0
  for (const t of terms) if (doc.includes(t)) hits++
  const ratio = hits / terms.length
  const factor = ratio >= 0.5 ? 1.0 : ratio >= 0.35 ? 0.4 : 0.1
  return { ratio, factor }
}

export function rankBm25(entries: SkillEntry[], query: string, config: Config): ScoredSkill[] {
  if (entries.length === 0) return []
  const docs = buildDocs(entries, config.includeBodyInSearch)
  const N = docs.length
  const avgdl = docs.reduce((s, d) => s + d.dl, 0) / N || 1
  // df：每个 term 出现在多少个文档里
  const df = new Map<string, number>()
  for (const d of docs) for (const t of d.tf.keys()) df.set(t, (df.get(t) ?? 0) + 1)

  const qTerms = [...new Set(tokenizeBM25(query))]
  if (qTerms.length === 0) return []
  const ql = query.toLowerCase().trim()

  return entries.map((e, i) => {
    const d = docs[i]
    const lenNorm = BM25_K1 * (1 - BM25_B + BM25_B * d.dl / avgdl)
    let score = 0
    for (const t of qTerms) {
      const tf = d.tf.get(t)
      if (!tf) continue
      const n = df.get(t) ?? 0
      const idf = Math.log(1 + (N - n + 0.5) / (n + 0.5))
      score += termWeight(t) * idf * (tf * (BM25_K1 + 1)) / (tf + lenNorm)
    }
    // 完整 query 命中 name 仍是强信号
    if (ql.length >= 3 && e.name.toLowerCase().includes(ql)) score += 10
    // 覆盖压分：search 里只重排（不过滤），recall 阈值路径里杀噪音——精度优先
    const cov = coverageFactor(query, e.name + ' ' + e.description + ' ' + e.body)
    score *= cov.factor
    return { name: e.name, description: e.description, score, path: e.dir + '/SKILL.md' }
  })
    .filter(s => s.score > 0)
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
}

// ── keyword（旧实现，兼容） ────────────────────────────

function countOccurrences(haystack: string, term: string): number {
  let n = 0, i = 0
  while ((i = haystack.indexOf(term, i)) !== -1) { n++; i += term.length }
  return n
}

export function scoreKeyword(entry: SkillEntry, terms: string[], queryLower: string, includeBody: boolean): number {
  if (terms.length === 0) return 0
  const name = entry.name.toLowerCase()
  const desc = entry.description.toLowerCase()
  const body = includeBody ? entry.body.toLowerCase() : ''
  let score = 0, covered = 0
  if (queryLower.length >= 3 && name.includes(queryLower)) score += 10
  for (const t of terms) {
    let hit = false
    if (name.includes(t)) { score += 4; hit = true }
    if (desc.includes(t)) { score += 2; hit = true }
    if (body !== '' && body.includes(t)) { score += Math.min(countOccurrences(body, t), 4) * 0.5; hit = true }
    if (hit) covered++
  }
  return score * (0.5 + covered / terms.length / 2)
}

function keywordRank(entries: SkillEntry[], query: string, config: Config): ScoredSkill[] {
  const terms = tokenize(query)
  const ql = query.toLowerCase().trim()
  return entries
    .map(e => ({
      name: e.name, description: e.description,
      score: scoreKeyword(e, terms, ql, config.includeBodyInSearch),
      path: e.dir + '/SKILL.md',
    }))
    .filter(s => s.score > 0)
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
}

// ── embedding ────────────────────────────────────────

export function cosine(a: number[], b: number[]): number {
  let dot = 0, na = 0, nb = 0
  for (let i = 0; i < a.length; i++) { dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i] }
  return na > 0 && nb > 0 ? dot / (Math.sqrt(na) * Math.sqrt(nb)) : 0
}

interface EmbCache { model: string; items: Record<string, number[]> }

export async function embedBatch(config: Config, texts: string[]): Promise<number[][]> {
  const base = config.embeddingBaseURL.replace(/\/+$/, '')
  const url = base.endsWith('/embeddings') ? base : base + '/embeddings'
  const headers: Record<string, string> = { 'content-type': 'application/json' }
  // key 解析链与沉淀模型统一（beta.19 修复）：env 直读 → .credentials.yaml refs——
  // Electron 宿主进程没有 OMLX_API_KEY 环境变量，只读 env 等于永远 401。
  const key = await resolveApiKey({ apiKeyEnv: config.embeddingApiKeyEnv }) ?? ''
  if (key !== '') headers.authorization = 'Bearer ' + key
  const res = await fetch(url, {
    method: 'POST', headers,
    body: JSON.stringify({ model: config.embeddingModel, input: texts }),
    signal: AbortSignal.timeout(30000),
  })
  if (!res.ok) throw new Error('embedding HTTP ' + res.status)
  const data = await res.json() as { data?: { embedding: number[] }[] }
  if (!Array.isArray(data.data) || data.data.length !== texts.length) throw new Error('embedding response malformed')
  return data.data.map(d => d.embedding)
}

/** embedding 文档向量（带磁盘缓存），返回与 entries 同序。
 *  缓存按「实际使用的模型」键控（beta.26 修复）：本地/远端模型向量空间不同，
 *  混用键会读出错误向量。modelUsed/embedFn 由 resolveEmbedder 给出。 */
export async function embedDocs(entries: SkillEntry[], config: Config, modelUsed: string, embedFn: (texts: string[]) => Promise<number[][]>): Promise<number[][]> {
  const root = expandHome(config.repoDir)
  const cachePath = path.join(root, EMB_CACHE_FILE)
  let cache: EmbCache = { model: modelUsed, items: {} }
  try {
    const raw = JSON.parse(await readFile(cachePath, 'utf8')) as EmbCache
    if (raw.model === modelUsed && raw.items && typeof raw.items === 'object') cache = raw
  } catch {}

  const embedText = (e: SkillEntry) => e.name + '\n' + e.description
  const keyOf = (e: SkillEntry) => createHash('sha256').update(embedText(e)).digest('hex').slice(0, 16) + ':' + Math.floor(e.mtimeMs)

  const vecs: (number[] | undefined)[] = entries.map(e => cache.items[keyOf(e)])
  const missing: { idx: number; text: string; key: string }[] = []
  entries.forEach((e, i) => {
    if (vecs[i] === undefined) missing.push({ idx: i, text: embedText(e), key: keyOf(e) })
  })
  if (missing.length > 0) {
    const all = await embedFn(missing.map(m => m.text))
    missing.forEach((m, i) => { vecs[m.idx] = all[i]; cache.items[m.key] = all[i] })
    try { await writeFile(cachePath, JSON.stringify(cache)) } catch {}
  }
  return vecs.map(v => v ?? [])
}

/** 统一语义引擎解析（beta.26 三模式统一配置面）：retrieval 选定唯一引擎，
 *  喂饱 search 排序 / 碎片查重 / 主动召回兜底三个消费者——不再有散落的独立开关。
 *  localembedding=内置打包引擎（零配置零网络）；embedding=自配远端 OpenAI 兼容端点；
 *  bm25/keyword=无语义（返回 undefined，调用方走纯词汇路）。 */
export interface ResolvedEmbedder {
  kind: 'local' | 'remote'
  model: string
  embed: (texts: string[]) => Promise<number[][]>
}
export async function resolveEmbedder(config: Config): Promise<ResolvedEmbedder | undefined> {
  if (config.retrieval === 'localembedding') {
    if (localEmbedStatus().state !== 'ready') return undefined
    return {
      kind: 'local',
      model: config.localEmbeddingModel,
      embed: async (texts) => {
        const out = await embedLocalBatch(texts)
        if (out.some(v => v === undefined)) throw new Error('local embedding incomplete')
        return out as number[][]
      },
    }
  }
  if (config.retrieval === 'embedding' && config.embeddingBaseURL !== '' && config.embeddingModel !== '') {
    return { kind: 'remote', model: config.embeddingModel, embed: (texts) => embedBatch(config, texts) }
  }
  return undefined
}

/** 混合检索：BM25 召回 + 语义引擎 cosine 排名，RRF(k=60) 融合 */
export async function scoreHybrid(entries: SkillEntry[], query: string, config: Config, emb: ResolvedEmbedder): Promise<ScoredSkill[]> {
  const bm25 = rankBm25(entries, query, config)
  const [qVec] = await emb.embed([query])
  const docVecs = await embedDocs(entries, config, emb.model, emb.embed)

  const embRank = new Map<string, number>()
  entries
    .map((e, i) => ({ name: e.name, sim: docVecs[i].length > 0 ? cosine(qVec, docVecs[i]) : 0 }))
    .sort((a, b) => b.sim - a.sim)
    .forEach((s, i) => embRank.set(s.name, i + 1))

  const bm25RankMap = new Map<string, number>()
  bm25.forEach((s, i) => bm25RankMap.set(s.name, i + 1))

  const byName = new Map(entries.map(e => [e.name, e]))
  return [...embRank.keys()]
    .map(name => {
      const e = byName.get(name)!
      const rB = bm25RankMap.get(name) ?? entries.length + 1
      const rE = embRank.get(name) ?? entries.length + 1
      const score = 1 / (RRF_K + rB) + 1 / (RRF_K + rE)
      return { name, description: e.description, score, path: e.dir + '/SKILL.md' }
    })
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
}

// ── 入口 ─────────────────────────────────────────────

export async function search(entries: SkillEntry[], query: string, config: Config): Promise<{ results: ScoredSkill[]; modeUsed: string; warning?: string }> {
  const emb = await resolveEmbedder(config)
  if (emb !== undefined) {
    try {
      const ranked = await scoreHybrid(entries, query, config, emb)
      return { results: ranked, modeUsed: emb.kind === 'local' ? 'localembedding' : 'embedding' }
    } catch (err) {
      const b = rankBm25(entries, query, config)
      const msg = err instanceof Error ? err.message : String(err)
      // 观测修复（beta.19）：回落必须落日志——此前只写在工具返回的 warning 字段，
      // 用户只能「感觉不生效」却在日志里看不到任何痕迹（mac 401 事件）。
      logEvent('warn', 'search.embedding_failed', { error: msg.slice(0, 200), kind: emb.kind })
      return { results: b, modeUsed: 'bm25', warning: 'embedding 调用失败已回落 bm25：' + msg }
    }
  }
  // bm25 / keyword（legacy，按 bm25 处理）/ 引擎未就绪 —— 纯词汇路
  return { results: rankBm25(entries, query, config), modeUsed: 'bm25' }
}
