/**
 * stats —— 遥测回写 skill_stats.json。
 *
 * 对齐 SkillClaw 代理写入的 schema：
 *   { "<skill>": { inject_count, positive_count, negative_count,
 *     neutral_count, last_injected_at, effectiveness } }
 * load 一次 inject_count+1 并刷 last_injected_at——push 质量门
 * （push_min_injections / push_min_effectiveness）照常工作。
 * 一切异常吞掉：遥测绝不能让工具失败。
 */

import { readFile, writeFile, rename } from 'node:fs/promises'
import type { SkillEntry } from './repo.js'
import { renameRetry, tmpName } from './repo.js'

interface StatEntry {
  inject_count: number
  positive_count: number
  negative_count: number
  neutral_count: number
  last_injected_at?: string
  effectiveness: number
}

function localIsoNow(): string {
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, '0')
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + 'T' + p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds())
}

// 进程内按文件串行化：并发 load 的读-改-写会互丢更新（都读 5 都写 6）。
// 跨进程丢更新与上游 SkillClaw 语义一致，可接受；进程内必须不丢。
const writeChains = new Map<string, Promise<void>>()

export async function recordInjection(statsFile: string, skill: SkillEntry): Promise<void> {
  if (statsFile.trim() === '') return
  const prev = writeChains.get(statsFile) ?? Promise.resolve()
  const next = prev.then(() => recordInjectionInner(statsFile, skill)).catch(() => undefined)
  writeChains.set(statsFile, next)
  // 链尾清理防 Map 无限增长
  void next.finally(() => { if (writeChains.get(statsFile) === next) writeChains.delete(statsFile) })
  return next
}

async function recordInjectionInner(statsFile: string, skill: SkillEntry): Promise<void> {
  try {
    let table: Record<string, StatEntry> = {}
    try {
      const raw = JSON.parse(await readFile(statsFile, 'utf8')) as Record<string, StatEntry>
      if (raw && typeof raw === 'object') table = raw
    } catch { /* 文件不存在/损坏 → 从空表开始 */ }
    const cur = table[skill.name] ?? { inject_count: 0, positive_count: 0, negative_count: 0, neutral_count: 0, effectiveness: 0.5 }
    cur.inject_count += 1
    cur.last_injected_at = localIsoNow()
    table[skill.name] = cur
    const tmp = tmpName(statsFile)
    await writeFile(tmp, JSON.stringify(table, null, 2) + '\n')
    await renameRetry(tmp, statsFile)
  } catch { /* 静默：不写不记，不炸工具 */ }
}
