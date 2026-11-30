import { SkillRepo } from '../lib/repo.js'
// 1. repoDir 不存在
const bad = new SkillRepo('/tmp/nonexistent-loreskill-repo')
console.log('missing repoDir → list():', await bad.list(), '(应空数组不抛)')
// 2. 正常 repoDir 重复 list 一致性
const repo = new SkillRepo(process.env.HOME + '/.skillclaw/local-share/default/skills')
const a = await repo.list(), b = await repo.list()
console.log('两次 list 一致:', a.length === b.length, '=', a.length)
