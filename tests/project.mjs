#!/usr/bin/env node
/**
 * project 投影引擎测试：fixture 仓+假 DSH_HOME，全链路断言。
 * 跑法：node tests/project.mjs（需先 pnpm run build / node scripts/build.mjs）
 */
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

const tmp = mkdtempSync(path.join(tmpdir(), 'lore-project-'))
process.env.DSH_HOME = path.join(tmp, 'dshhome')
mkdirSync(process.env.DSH_HOME, { recursive: true })

const { projectAll } = await import('../lib/project.js')

let pass = 0, fail = 0
function ok(cond, label) {
  if (cond) { pass++; console.log('  PASS', label) }
  else { fail++; console.log('  FAIL', label) }
}

function makeSkill(repoDir, name, opts = {}) {
  const dir = path.join(repoDir, name)
  mkdirSync(dir, { recursive: true })
  const fm = ['---', 'name: ' + name, 'description: test skill ' + name]
  if (opts.scope) fm.push('scope: ' + opts.scope)
  if (opts.workspace) fm.push('workspace: ' + opts.workspace)
  fm.push('---', '', '# body of ' + name, opts.extraBody ?? '')
  writeFileSync(path.join(dir, 'SKILL.md'), fm.join('\n'))
  if (opts.withCli) {
    mkdirSync(path.join(dir, 'scripts'), { recursive: true })
    writeFileSync(path.join(dir, 'scripts', 'cli.py'), '# cli for ' + name)
  }
  if (opts.withVersions) {
    mkdirSync(path.join(dir, 'versions', 'v1'), { recursive: true })
    writeFileSync(path.join(dir, 'versions', 'v1', 'SKILL.md'), 'old version')
  }
  return {
    name,
    description: 'test skill ' + name,
    body: '# body',
    dir,
    mtimeMs: 0,
    resources: [],
    hasCli: !!opts.withCli,
    cliMtimeMs: 0,
    scope: opts.scope,
    workspace: opts.workspace,
  }
}

const repoDir = path.join(tmp, 'repo')
mkdirSync(repoDir, { recursive: true })
const wsDir = path.join(tmp, 'my-workspace')
mkdirSync(wsDir, { recursive: true })
const globalRoot = path.join(process.env.DSH_HOME, 'skills')

console.log('== 1. global 投影到 $DSH_HOME/skills')
const g1 = makeSkill(repoDir, 'alpha-global', { withCli: true, withVersions: true })
let r = await projectAll([g1])
ok(r.projected.includes('alpha-global'), 'projected 报告')
ok(existsSync(path.join(globalRoot, 'alpha-global', 'SKILL.md')), 'SKILL.md 已投影')
ok(existsSync(path.join(globalRoot, 'alpha-global', 'scripts', 'cli.py')), 'scripts/cli.py 随目录投影')
ok(!existsSync(path.join(globalRoot, 'alpha-global', 'versions')), 'versions/ 不投影')
ok(existsSync(path.join(globalRoot, '.loreskill-manifest.json')), '清单落盘')

console.log('== 2. workspace 投影到 <ws>/.dsh/skills')
const w1 = makeSkill(repoDir, 'beta-ws', { scope: 'workspace', workspace: wsDir })
r = await projectAll([g1, w1])
ok(existsSync(path.join(wsDir, '.dsh', 'skills', 'beta-ws', 'SKILL.md')), 'workspace 技能进项目目录')

console.log('== 3. 幂等：重复投影无动作')
r = await projectAll([g1, w1])
ok(r.projected.length === 0, '重复投影 projected=0（得到 ' + r.projected.length + '）')

console.log('== 4. 外来同名技能不覆盖')
const foreign = makeSkill(repoDir, 'gamma-foreign')
mkdirSync(path.join(globalRoot, 'gamma-foreign'), { recursive: true })
writeFileSync(path.join(globalRoot, 'gamma-foreign', 'SKILL.md'), 'USER OWN SKILL - DO NOT TOUCH')
r = await projectAll([g1, w1, foreign])
ok(r.conflicts.some(c => c.skill === 'gamma-foreign'), 'foreign 冲突上报')
ok(readFileSync(path.join(globalRoot, 'gamma-foreign', 'SKILL.md'), 'utf8') === 'USER OWN SKILL - DO NOT TOUCH', '用户技能原样未动')

console.log('== 5. 用户改过的投影不覆盖')
// alpha-global 是托管的；用户手工改一下
writeFileSync(path.join(globalRoot, 'alpha-global', 'SKILL.md'), 'user edited')
r = await projectAll([g1, w1])
ok(r.conflicts.some(c => c.skill === 'alpha-global'), 'modified 冲突上报')
ok(readFileSync(path.join(globalRoot, 'alpha-global', 'SKILL.md'), 'utf8') === 'user edited', '改动未被覆盖')
// 恢复：删掉目标后重新投影
rmSync(path.join(globalRoot, 'alpha-global'), { recursive: true, force: true })
r = await projectAll([g1, w1])
ok(r.projected.includes('alpha-global'), '删除目标后重新投影成功')

console.log('== 6. 仓里删除→未改动的投影被清理')
r = await projectAll([w1])  // alpha-global 不再出现
ok(r.removed.includes('alpha-global'), 'stale 投影被移除')
ok(!existsSync(path.join(globalRoot, 'alpha-global')), '目录已删')

console.log('== 7. 仓里删除→被用户改过的投影保留现场')
const w2 = makeSkill(repoDir, 'delta-temp')
r = await projectAll([w1, w2])
writeFileSync(path.join(globalRoot, 'delta-temp', 'SKILL.md'), 'user customized')
r = await projectAll([w1])
ok(existsSync(path.join(globalRoot, 'delta-temp', 'SKILL.md')), '改过的 stale 保留')
ok(r.conflicts.some(c => c.skill === 'delta-temp' && c.reason.includes('保留现场')), '保留现场冲突上报')

console.log('== 8. scope 切换搬家')
const mv = makeSkill(repoDir, 'epsilon-move')
r = await projectAll([w1, mv])
ok(existsSync(path.join(globalRoot, 'epsilon-move')), '初始 global')
mv.scope = 'workspace'; mv.workspace = wsDir
r = await projectAll([w1, mv])
ok(!existsSync(path.join(globalRoot, 'epsilon-move')), 'global 已清理')
ok(existsSync(path.join(wsDir, '.dsh', 'skills', 'epsilon-move', 'SKILL.md')), '搬入 workspace')

console.log('== 9. workspace 路径不存在→跳过不建')
const nows = makeSkill(repoDir, 'zeta-noexist', { scope: 'workspace', workspace: path.join(tmp, 'no-such-dir') })
r = await projectAll([nows])
ok(r.skipped.some(s => s.skill === 'zeta-noexist'), '缺失 workspace 跳过')
ok(!existsSync(path.join(tmp, 'no-such-dir')), '不创建不存在的工作区')

console.log('== 10. 内容变更触发更新')
const ch = makeSkill(repoDir, 'eta-change')
r = await projectAll([ch])
writeFileSync(path.join(repoDir, 'eta-change', 'SKILL.md'), '---\nname: eta-change\ndescription: v2\n---\n\n# v2 body')
const ch2 = { ...ch }
r = await projectAll([ch2])
ok(r.projected.includes('eta-change'), '内容变更重新投影')
ok(readFileSync(path.join(globalRoot, 'eta-change', 'SKILL.md'), 'utf8').includes('v2 body'), '新内容生效')

console.log('')
console.log('RESULT: ' + pass + ' pass, ' + fail + ' fail')
process.exit(fail > 0 ? 1 : 0)
