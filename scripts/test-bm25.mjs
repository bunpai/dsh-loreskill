import { SkillRepo } from '../lib/repo.js'
import { search } from '../lib/search.js'

const RD = process.env.REPO_DIR || new URL('file://' + process.env.HOME + '/.skillclaw/local-share/default/skills').pathname
const repo = new SkillRepo(RD, 0)
const entries = await repo.list(true)
console.log('skills:', entries.length)

const base = {
  repoDir: RD, topK: 6, includeBodyInSearch: true, maxBodyChars: 12000,
  embeddingBaseURL: 'http://127.0.0.1:8999/v1',
  embeddingModel: 'Qwen3-Embedding-0.6B-4bit-DWQ',
  embeddingApiKeyEnv: 'OMLX_API_KEY',
}
const queries = ['a股 行情', '股票', 'hermes kanban', 'skillhub', '小红书 爬虫', 'jupyter 笔记本']
for (const q of queries) {
  for (const mode of ['keyword', 'bm25']) {
    const r = await search(entries, q, { ...base, retrieval: mode })
    console.log(mode.padEnd(9), JSON.stringify(q), '→', r.results.slice(0, 4).map(s => s.name + '(' + s.score.toFixed(1) + ')').join(', '))
  }
  const r = await search(entries, q, { ...base, retrieval: 'embedding' })
  console.log('embedding', JSON.stringify(q), '→', r.results.slice(0, 4).map(s => s.name + '(' + s.score.toFixed(4) + ')').join(', '), r.warning ? 'WARN:' + r.warning : '')
  console.log('')
}
// 宕机回退
const dead = await search(entries, '股票', { ...base, retrieval: 'embedding', embeddingBaseURL: 'http://127.0.0.1:9/v1' })
console.log('down-fallback mode:', dead.modeUsed, '| warn:', (dead.warning || '').slice(0, 60), '| top1:', dead.results[0]?.name)
