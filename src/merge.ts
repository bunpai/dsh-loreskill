/**
 * merge —— 存量碎片合并：扫描仓内相似技能对 + 手动执行合并。
 *
 * 与 distill 时的碎片合并（dedupe.ts，只管沉淀当下）互补：本模块处理
 * 历史存量——同一任务家族被多次实例化沉淀出一串变体（实测：measurement
 * 家族 7 个、dist-plot 家族 3 个）。
 *
 * 扫描（scanSimilars）：resolveEmbedder 引擎可用时全量向量两两 cosine；
 * 不可用 Jaccard 兜底。只报告，不自动动手——合并是不可逆操作，由人/agent 判断。
 *
 * 执行（mergeExistingSkills）：LLM 合并正文（复用 mergeSkillBodies）→
 * overwrite 幸存者（versions/vN 自动归档）→ 被吸收者移入
 * <repoDir>/.merged-archive/<ts>-<name>/（物理可恢复，不被技能扫描发现）。
 */

import { mkdir, readFile, rename } from 'node:fs/promises'
import path from 'node:path'
import type { Config } from './config.js'
import type { SkillRepo, SkillEntry } from './repo.js'
import { cosine, embedDocs, resolveEmbedder, tokenizeBM25 } from './search.js'
import { mergeSkillBodies, saveSkill, setFrontmatterKeys } from './distill.js'
import type { ChatFn } from './distill.js'
import { logEvent } from './log.js'
import { gitAutoCommit } from './gitops.js'
import { renameRetry, parseFrontmatter } from './repo.js'

export interface SimilarPair {
  a: string
  b: string
  score: number
  method: 'embedding' | 'jaccard'
}

function jaccard(ta: Set<string>, tb: Set<string>): number {
  if (ta.size === 0 || tb.size === 0) return 0
  let inter = 0
  for (const t of ta) if (tb.has(t)) inter += 1
  return inter / (ta.size + tb.size - inter)
}

/** 两两相似度扫描。minScore 默认用 config.dedupeThreshold（jaccard 用 0.5 常量口径）。
 *  引擎统一走 resolveEmbedder（内置懒加载优先，远端兜底）；引擎不可用走 Jaccard。 */
export async function scanSimilars(entries: SkillEntry[], config: Config, maxPairs = 20): Promise<SimilarPair[]> {
  const out: SimilarPair[] = []
  if (entries.length < 2) return out
  const emb = await resolveEmbedder(config)
  if (emb !== undefined) {
    try {
      const vecs = await embedDocs(entries, config, emb.model, emb.embed)
      for (let i = 0; i < entries.length; i++) {
        for (let j = i + 1; j < entries.length; j++) {
          if (vecs[i].length === 0 || vecs[j].length === 0) continue
          const score = cosine(vecs[i], vecs[j])
          if (score >= config.dedupeThreshold) out.push({ a: entries[i].name, b: entries[j].name, score, method: 'embedding' })
        }
      }
    } catch (err) {
      logEvent('warn', 'merge.scan_embedding_failed', { error: err instanceof Error ? err.message : String(err) })
      return []
    }
  } else {
    const tokenSets = entries.map(e => new Set(tokenizeBM25(e.name + ' ' + e.description)))
    for (let i = 0; i < entries.length; i++) {
      for (let j = i + 1; j < entries.length; j++) {
        const score = jaccard(tokenSets[i], tokenSets[j])
        if (score >= 0.5) out.push({ a: entries[i].name, b: entries[j].name, score, method: 'jaccard' })
      }
    }
  }
  out.sort((x, y) => y.score - x.score)
  return out.slice(0, maxPairs)
}

export interface MergeOutcome {
  ok: boolean
  message: string
  survivor?: string
  absorbed?: string
  archiveDir?: string
  similarityNote?: string
}

/** 执行合并：survivor 吸收 absorbed。
 *  注意：不能在外层包 mutex——saveSkill 内部已用同一把非可重入锁串行化
 *  versions/write/git 临界区，外层再包会死锁（beta.15 测试抓到的真 bug）。
 *  archive rename 同卷原子；末尾补提交失败是软失败。 */
export async function mergeExistingSkills(deps: {
  chat: ChatFn
  repo: SkillRepo
  repoDir: string
  config: Config
  survivor: string
  absorbed: string
}): Promise<MergeOutcome> {
  {
    const entries = await deps.repo.list()
    const surv = entries.find(e => e.name === deps.survivor)
    const abs = entries.find(e => e.name === deps.absorbed)
    if (surv === undefined) return { ok: false, message: '幸存者技能 ' + JSON.stringify(deps.survivor) + ' 不在仓里。' }
    if (abs === undefined) return { ok: false, message: '被吸收技能 ' + JSON.stringify(deps.absorbed) + ' 不在仓里。' }
    if (surv.name === abs.name) return { ok: false, message: '幸存与被吸收不能同名。' }

    const survRaw = await readFile(path.join(surv.dir, 'SKILL.md'), 'utf8')
    const absRaw = await readFile(path.join(abs.dir, 'SKILL.md'), 'utf8')

    // LLM 合并：幸存者为【现有版】（frontmatter 管理键保持它的），被吸收者为【新版】
    let merged = await mergeSkillBodies(deps.chat, survRaw, absRaw)
    const fm = parseFrontmatter(survRaw)
    const preserve: Record<string, string | null> = { name: surv.name }
    if (fm !== null) {
      if (fm.scope !== '') preserve.scope = fm.scope
      if (fm.workspace !== '') preserve.workspace = fm.workspace
      if (fm.originWorkspace !== '') preserve.originWorkspace = fm.originWorkspace
      if (fm.status !== '') preserve.status = fm.status
    }
    merged = setFrontmatterKeys(merged, preserve)

    const r = await saveSkill(deps.repo, deps.repoDir, surv.name, merged, { overwrite: true })
    if (!r.ok) return { ok: false, message: '合并写入失败：' + r.message }

    // 被吸收者物理归档：.merged-archive/<ts>-<name>/——可恢复，且不会技能扫描发现
    // （顶层目录 .merged-archive 自身没有 SKILL.md，discoverRoot 只扫一层）。
    const ts = new Date().toISOString().replace(/[:.]/g, '').replace('T', '-').slice(0, 15)
    const archiveRoot = path.join(deps.repoDir, '.merged-archive')
    const archiveDir = path.join(archiveRoot, ts + '-' + abs.name)
    try {
      await mkdir(archiveRoot, { recursive: true })
      await renameRetry(abs.dir, archiveDir)
    } catch (err) {
      // 合并稿已落盘但归档失败——被吸收者还在仓里，报告实情让人手工处理
      const msg = err instanceof Error ? err.message : String(err)
      logEvent('warn', 'merge.archive_failed', { absorbed: abs.name, error: msg })
      return { ok: false, message: '合并稿已写入 ' + surv.name + '，但被吸收者归档失败（' + msg + '）——请手动移走 ' + abs.dir, survivor: surv.name, absorbed: abs.name }
    }

    // git：幸存者与归档一起进一次提交（saveSkill 内部已提交过一次幸存者，
    // 这里再补归档移动；非 git 仓 gitAutoCommit 静默返回说明串）
    let gitNote = ''
    if (deps.config.gitCommit) {
      gitNote = await gitAutoCommit(deps.repoDir, 'merge ' + abs.name + ' into ' + surv.name, [surv.dir, archiveDir])
    }
    deps.repo.invalidate()
    logEvent('info', 'merge.done', { survivor: surv.name, absorbed: abs.name })
    return {
      ok: true,
      message: '已合并：' + abs.name + ' → ' + surv.name + '（原版本在 versions/ 与 .merged-archive/ 双保险）' + (gitNote !== '' ? '\n' + gitNote : ''),
      survivor: surv.name,
      absorbed: abs.name,
      archiveDir,
    }
  }
}
