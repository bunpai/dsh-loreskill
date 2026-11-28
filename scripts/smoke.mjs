import { SkillRepo } from '../lib/repo.js'
import { search } from '../lib/search.js'
import { recordInjection } from '../lib/stats.js'
import { DEFAULT_CONFIG } from '../lib/config.js'
import { readdir } from 'node:fs/promises'

const repo = new SkillRepo(DEFAULT_CONFIG.repoDir, 0)
const entries = await repo.list(true)
console.log('LIST count =', entries.length)
const real = (await readdir(process.env.HOME + '/.skillclaw/local-share/default/skills', { withFileTypes: true })).filter(d => d.isDirectory()).length
console.log('SKILL dirs =', real, 'match:', entries.length === real)

for (const q of ['skillhub', 'westockdata', '股票', 'hermes kanban']) {
  const r = await search(entries, q, DEFAULT_CONFIG)
  console.log('SEARCH', JSON.stringify(q), '→', r.modeUsed, '|', r.results.slice(0, 3).map(s => s.name + '(' + s.score.toFixed(1) + ')').join(', '), '| total hits', r.results.length)
}

const e = entries.find(x => x.name === 'skillhub')
console.log('LOAD skillhub body head:', JSON.stringify((e?.body ?? '').slice(0, 100)))
console.log('resources:', e?.resources)
console.log('name missing check:', entries.filter(x => x.description === '').map(x => x.name))
