/**
 * search —— 语义相似度机制（v2.0 极简架构）。
 *
 * v1 时代的检索排序（BM25/RRF/search 动作）已随召回注入一起退役——技能读取
 * 走原生目录投影。本模块只剩碎片查重（dedupe）与存量合并扫描（merge）需要的
 * 零件：分词、cosine、向量批量获取（内置子进程引擎优先，远端 OpenAI 兼容
 * 端点兜底）、按模型键控的磁盘缓存。
 */

import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import type { Config } from './config.js'
import { expandHome, type SkillEntry } from './repo.js'
import { resolveApiKey } from './distill.js'
import { embedLocalBatch, ensureLocalEmbedder } from './local-embed.js'

/** BM25 用：英文/数字词 + CJK 单字 + CJK bigram，保留重复（算 tf）。
 *  Jaccard 兜底查重也用同款分词（集合化后重复无所谓）。 */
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

export function cosine(a: number[], b: number[]): number {
  let dot = 0, na = 0, nb = 0
  for (let i = 0; i < a.length; i++) { dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i] }
  return na > 0 && nb > 0 ? dot / (Math.sqrt(na) * Math.sqrt(nb)) : 0
}

interface EmbCache { model: string; items: Record<string, number[]> }

const EMB_CACHE_FILE = '.dsh-loreskill-emb.json'

/** 远端 OpenAI 兼容 /embeddings 批量调用。 */
async function embedBatchRemote(config: Config, texts: string[]): Promise<number[][]> {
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
 *  缓存按「实际使用的模型」键控：本地/远端模型向量空间不同，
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

export interface ResolvedEmbedder {
  kind: 'local' | 'remote'
  model: string
  embed: (texts: string[]) => Promise<number[][]>
}

/** 统一语义引擎解析（v2.0）：内置子进程引擎懒加载优先（ensureLocalEmbedder
 *  一次性加载，dedupe 场景容忍）；未就绪则远端 OpenAI 兼容端点兜底（需配置
 *  embeddingBaseURL+embeddingModel）；都没有 → undefined（调用方走 Jaccard）。 */
export async function resolveEmbedder(config: Config): Promise<ResolvedEmbedder | undefined> {
  if (await ensureLocalEmbedder(config)) {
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
  if (config.embeddingBaseURL !== '' && config.embeddingModel !== '') {
    return { kind: 'remote', model: config.embeddingModel, embed: (texts) => embedBatchRemote(config, texts) }
  }
  return undefined
}
