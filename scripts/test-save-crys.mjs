import { SkillRepo } from '../lib/repo.js'
import { saveSkill, crystallize } from '../lib/distill.js'
const RD = '/tmp/dsh-e2e-skills2'
import { mkdir, rm } from 'node:fs/promises'
await rm(RD, { recursive: true, force: true }); await mkdir(RD, { recursive: true })
const repo = new SkillRepo(RD, 10000) // 10s cache, worst case
const body = '---\nname: chain-skill\ndescription: test\nstatus: draft\n---\n\n# x\n'
const s = await saveSkill(repo, RD, 'chain-skill', body)
if (s.ok) repo.invalidate()           // tool.ts 里的同款调用
const c = await crystallize(repo, 'chain-skill')  // save 后立即 crystallize
console.log('save:', s.ok, '| crystallize:', c.ok, c.cliPath ?? c.message.slice(0,60))
// 校验不存在技能的 cliPath 不带 undefined
const bad = await crystallize(repo, 'nope')
console.log('missing →', JSON.stringify(bad).includes('cliPath') ? 'has cliPath(bad)' : 'no cliPath(good)', '|', bad.message.slice(0,50))
