import { recordInjection } from '../lib/stats.js'
import { writeFile, readFile, rm } from 'node:fs/promises'

const tmp = '/tmp/dsh-skillclaw-stats-test.json'
await writeFile(tmp, JSON.stringify({ "skillhub": { inject_count: 3, positive_count: 1, negative_count: 0, neutral_count: 0, last_injected_at: "2026-01-01T00:00:00", effectiveness: 1 } }))
const fake = { name: 'skillhub' }
await recordInjection(tmp, fake)
await recordInjection(tmp, { name: 'brand-new-skill' })
console.log(await readFile(tmp, 'utf8'))
await rm(tmp)
// 不存在文件 → 新建；空路径 → 静默跳过
await recordInjection('', { name: 'x' })
console.log('empty statsFile: no throw ✓')
