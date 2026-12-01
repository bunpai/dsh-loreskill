/**
 * dedupe —— 碎片检测：distill/save 入库前，判新技能是否与现有技能本质重复。
 *
 * 引擎统一（beta.26）：retrieval 模式选定的语义引擎（内置 localembedding 或远端
 * embedding）做 cosine 查重，阈值 dedupeThreshold（默认 0.80）；bm25 模式走
 * Jaccard token 重叠（name+description，tokenizeBM25 同款分词），固定阈值 0.5。
 * 语义判定无果不回落 jaccard（防误并），引擎故障才回落。
 *
 * 命中后的合并动作不在本模块——调用方决定（LLM 合并正文 + overwrite）。
 */

import type { Config } from './config.js'
import type { SkillEntry } from './repo.js'
import { cosine, embedDocs, resolveEmbedder, tokenizeBM25 } from './search.js'
import { logEvent } from './log.js'

export interface SimilarMatch {
  name: string
  score: number
  method: 'embedding' | 'jaccard'
}

/** Jaccard 兜底阈值：name+desc 的 token 集合重叠一半以上才判碎片 */
export const JACCARD_DEDUPE_THRESHOLD = 0.5

function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0
  let inter = 0
  for (const t of a) if (b.has(t)) inter++
  return inter / (a.size + b.size - inter)
}

/** embedding 不可用时（或模式下）的 Jaccard 兜底检测 */
export function findSimilarJaccard(entries: SkillEntry[], candidateText: string, excludeName?: string): SimilarMatch | undefined {
  const candTokens = new Set(tokenizeBM25(candidateText))
  let best: SimilarMatch | undefined
  for (const e of entries) {
    if (excludeName !== undefined && e.name === excludeName) continue
    const score = jaccard(candTokens, new Set(tokenizeBM25(e.name + '\n' + e.description)))
    if (score >= JACCARD_DEDUPE_THRESHOLD && (best === undefined || score > best.score)) {
      best = { name: e.name, score, method: 'jaccard' }
    }
  }
  return best
}

export async function findSimilarSkill(entries: SkillEntry[], candidateText: string, config: Config, excludeName?: string): Promise<SimilarMatch | undefined> {
  try {
    // 引擎统一（beta.26）：retrieval 模式选定的引擎（内置或远端）做语义查重；
    // bm25 模式走 Jaccard。语义判定无果就是不果——不回落，避免 jaccard 误并；
    // 引擎炸了才回落。
    const emb = await resolveEmbedder(config)
    if (emb !== undefined) {
      try {
        const pool = entries.filter(e => excludeName === undefined || e.name !== excludeName)
        if (pool.length === 0) return undefined
        const [candVec] = await emb.embed([candidateText])
        const docVecs = await embedDocs(pool, config, emb.model, emb.embed)
        let best: SimilarMatch | undefined
        pool.forEach((e, i) => {
          if (docVecs[i].length === 0) return
          const score = cosine(candVec, docVecs[i])
          if (score >= config.dedupeThreshold && (best === undefined || score > best.score)) {
            best = { name: e.name, score, method: 'embedding' }
          }
        })
        if (best !== undefined) return best
        return undefined
      } catch (err) {
        logEvent('warn', 'dedupe.embedding_failed', { error: err instanceof Error ? err.message : String(err) })
      }
    }
    return findSimilarJaccard(entries, candidateText, excludeName)
  } catch (err) {
    logEvent('warn', 'dedupe.error', { error: err instanceof Error ? err.message : String(err) })
    return undefined
  }
}
