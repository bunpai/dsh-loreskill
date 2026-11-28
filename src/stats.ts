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
import { renameRetry } from './repo.js'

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

export async function recordInjection(statsFile: string, skill: SkillEntry): Promise<void> {
  if (statsFile.trim() === '') return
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
    const tmp = statsFile + '.dsh-skillclaw.tmp'
    await writeFile(tmp, JSON.stringify(table, null, 2) + '\n')
    await renameRetry(tmp, statsFile)
  } catch { /* 静默：不写不记，不炸工具 */ }
}
