/**
 * dedupe —— 碎片检测：distill/save 入库前，判新技能是否与现有技能本质重复。
 *
 * 两条路径（用户决策：embedding 场景用向量，没选想替代方案）：
 * - retrieval='embedding' 且端点模型都配了 → cosine 相似度，阈值 dedupeThreshold（默认 0.85）。
 *   embedding 调用失败静默回落 jaccard。
 * - 否则 → Jaccard token 重叠（name+description，tokenizeBM25 同款分词），固定阈值 0.5：
 *   保守设计，宁可漏判不可错并——只能抓到措辞高度重合的碎片，抓不到换皮表述，
 *   这是已知且接受的局限（要真语义判断就配 embedding）。
 *
 * 命中后的合并动作不在本模块——调用方决定（LLM 合并正文 + overwrite）。
 */

import type { Config } from './config.js'
import type { SkillEntry } from './repo.js'
import { cosine, embedBatch, embedDocs, tokenizeBM25 } from './search.js'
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

/**
 * 找与新技能最相似的现有技能。candidateText = 名+描述（与 embedDocs 文档形状一致）。
 * excludeName：精确同名由调用方的重名逻辑处理，这里排除防双重命中。
 * 任何 embedding 故障静默回落 jaccard，绝不 throw。
 */
export async function findSimilarSkill(entries: SkillEntry[], candidateText: string, config: Config, excludeName?: string): Promise<SimilarMatch | undefined> {
  try {
    if (config.retrieval === 'embedding' && config.embeddingBaseURL !== '' && config.embeddingModel !== '') {
      try {
        const pool = entries.filter(e => excludeName === undefined || e.name !== excludeName)
        if (pool.length === 0) return undefined
        const [candVec] = await embedBatch(config, [candidateText])
        const docVecs = await embedDocs(pool, config)
        let best: SimilarMatch | undefined
        pool.forEach((e, i) => {
          if (docVecs[i].length === 0) return
          const score = cosine(candVec, docVecs[i])
          if (score >= config.dedupeThreshold && (best === undefined || score > best.score)) {
            best = { name: e.name, score, method: 'embedding' }
          }
        })
        if (best !== undefined) return best
        return undefined  // embedding 判定无果就是不果——不再回落，避免 jaccard 在 embedding 模式下误并
      } catch (err) {
        logEvent('warn', 'dedupe.embedding_failed', { error: err instanceof Error ? err.message : String(err) })
        // 端点炸了才回落 jaccard
      }
    }
    return findSimilarJaccard(entries, candidateText, excludeName)
  } catch (err) {
    logEvent('warn', 'dedupe.error', { error: err instanceof Error ? err.message : String(err) })
    return undefined
  }
}
