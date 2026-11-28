import { SkillRepo } from '../lib/repo.js'
import { search } from '../lib/search.js'
import { DEFAULT_CONFIG } from '../lib/config.js'
const repo = new SkillRepo(DEFAULT_CONFIG.repoDir)
const entries = await repo.list()
const ranked = await search(entries, 'skillhub install discover marketplace', DEFAULT_CONFIG)
const out = { ok: true, action: 'search', modeUsed: ranked.modeUsed, warning: ranked.warning, results: ranked.results.slice(0, 5), totalSkills: entries.length }
// 逐字段检查 JSON 往返
for (const [k, v] of Object.entries(out)) {
  const s = JSON.stringify(v)
  const ok = s !== undefined && JSON.stringify(JSON.parse(s)) === s
  console.log(k, '→', ok ? 'OK' : 'NOT-LOSSLESS', s === undefined ? '(undefined)' : s.slice(0, 80))
}
for (const r of out.results) {
  for (const [k, v] of Object.entries(r)) {
    const s = JSON.stringify(v)
    console.log('  result.' + k, typeof v, s === undefined ? 'UNDEFINED' : s.slice(0, 60))
  }
}
