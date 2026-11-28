import { writeFile, readFile } from 'node:fs/promises'
import { recordInjection } from '../lib/stats.js'
const TMP = '/tmp/dsh-e2e-dsh/skill_stats_concurrent.json'
await writeFile(TMP, JSON.stringify({}), 'utf8')
const N = 20
await Promise.all(Array.from({ length: N }, (_, i) =>
  recordInjection(TMP, { name: 'concurrent-skill', dir: '/tmp/z' }).then(() => new Promise(r => setTimeout(r, Math.random() * 10)))
))
const after = JSON.parse(await readFile(TMP, 'utf8'))
console.log('并发 ' + N + ' 次后 inject_count =', after['concurrent-skill'].inject_count, '(理想 ' + N + '，丢更新可接受但要 JSON 完整)')
console.log('JSON 完整:', typeof after === 'object' && after['concurrent-skill'].inject_count > 0)
