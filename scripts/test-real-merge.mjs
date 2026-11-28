import { readFile, writeFile } from 'node:fs/promises'
import { recordInjection } from '../lib/stats.js'
const REAL = process.env.HOME + '/.hermes/skills/skill_stats.json'
const TMP = '/tmp/dsh-e2e-dsh/skill_stats_real.json'
await writeFile(TMP, await readFile(REAL, 'utf8'))
const before = JSON.parse(await readFile(TMP, 'utf8'))
// 对一个已有条目 + 一个新条目各注入一次
await recordInjection(TMP, { name: 'skillhub', dir: '/tmp/x' })
await recordInjection(TMP, { name: '__dsh_test_new__', dir: '/tmp/y' })
const after = JSON.parse(await readFile(TMP, 'utf8'))
console.log('entries before:', Object.keys(before).length, 'after:', Object.keys(after).length)
// 检查已有条目: inject+1, 其他字段保留
const sh = { b: before.skillhub, a: after.skillhub }
console.log('skillhub inject:', sh.b.inject_count, '->', sh.a.inject_count)
console.log('skillhub 其他字段保留:', ['positive_count','negative_count','neutral_count','effectiveness','last_injected_at'].map(k => k + '=' + (sh.a[k] !== undefined)).join(' '))
// 新条目 schema
console.log('新条目:', JSON.stringify(after.__dsh_test_new__))
// 其余条目是否零改动
let diff = 0
for (const k of Object.keys(before)) {
  if (k === 'skillhub') continue
  if (JSON.stringify(before[k]) !== JSON.stringify(after[k])) { diff++; console.log('CHANGED:', k) }
}
console.log('非目标条目变动数:', diff)
