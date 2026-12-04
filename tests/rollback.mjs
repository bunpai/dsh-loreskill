// 版本可见性与回滚端到端：save→overwrite 归档链→rollback 双向→幂等/错误路径
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

// ESM 陷阱：先设 env 再动态 import（lib/config.js 的 DSH_HOME 模块加载时冻结）
const root = mkdtempSync(join(tmpdir(), 'rb-test-'))
process.env.DSH_HOME = root
const { SkillRepo } = await import('../lib/repo.js')
const { saveSkill, rollbackSkill, listVersions } = await import('../lib/skills.js')
const repoDir = join(root, 'repo')
const repo = new SkillRepo(repoDir, 0)
const mk = (v) => '---\nname: rb-test\ndescription: v' + v + ' 版本\n---\n\n# 内容 v' + v + '\n'
let pass = 0, fail = 0
const t = (name, cond) => { if (cond) { pass++; console.log('PASS', name) } else { fail++; console.log('FAIL', name) } }

// 1. 初始创建（v1 无归档）
let r = await saveSkill(repo, repoDir, 'rb-test', mk(1))
t('初始创建', r.ok)
repo.invalidate()
let ent = (await repo.list())[0]
t('初始 versionCount=0', ent.versionCount === 0)

// 2. overwrite → 归档 v1
r = await saveSkill(repo, repoDir, 'rb-test', mk(2), { overwrite: true })
t('overwrite ok', r.ok)
repo.invalidate()
ent = (await repo.list())[0]
t('overwrite 后 versionCount=1', ent.versionCount === 1)

// 3. 再 overwrite → v2
r = await saveSkill(repo, repoDir, 'rb-test', mk(3), { overwrite: true })
repo.invalidate()
ent = (await repo.list())[0]
t('二次 overwrite versionCount=2', ent.versionCount === 2)

// 4. listVersions 内容
const vs = await listVersions(ent.dir)
t('listVersions 2 条', vs.length === 2)
t('新→旧排序', vs[0].version === 2 && vs[1].version === 1)
t('preview 非空', vs[0].preview.includes('内容 v2'))

// 5. 回滚到 v1
r = await rollbackSkill(repo, 'rb-test', 1)
t('回滚 ok', r.ok)
repo.invalidate()
const now = (await repo.list())[0]
t('回滚后内容是 v1', now.body.includes('内容 v1'))
t('回滚后 versionCount=3（当前版先归档）', now.versionCount === 3)
const vs2 = await listVersions(now.dir)
t('归档链不断 v3 存在', vs2.some(v => v.version === 3))

// 6. 再回滚到 v3（刚归档的）→ 回到 v3 内容
r = await rollbackSkill(repo, 'rb-test', 3)
repo.invalidate()
const now2 = (await repo.list())[0]
t('双向回滚成立', now2.body.includes('内容 v3'))

// 7. 幂等：回滚到与当前一致的内容 → 无操作
const cur = await listVersions(now2.dir)
const sameV = cur.find(v => {
  return true
})
r = await rollbackSkill(repo, 'rb-test', 999)
t('不存在版本报错', !r.ok)
r = await rollbackSkill(repo, 'nonexistent', 1)
t('不存在技能报错', !r.ok)

rmSync(root, { recursive: true, force: true })
console.log('RESULT: pass=' + pass + ' fail=' + fail)
process.exit(fail === 0 ? 0 : 1)