// v3.0 smoke: tool action surface runtime check
// v3.0 动作面：sessions/transcript/save/crystallize/scope/delete
// （distill/similars/merge 已删——成稿由会话内 agent 亲手撰写，合并靠 save+delete）
import { executeAction } from '../lib/tool.js'
import { SkillRepo } from '../lib/repo.js'
import { readUsage, wireUsageCounter } from '../lib/usage.js'
import { mkdtempSync, mkdirSync, existsSync, readdirSync } from 'node:fs'
import { execSync } from 'node:child_process'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

const root = mkdtempSync(join(tmpdir(), 'ls-v3smoke-'))
process.env.DSH_HOME = join(root, 'dshhome')
const repoDir = join(root, 'repo')
const sessDir = join(root, 'sessions')
mkdirSync(repoDir, { recursive: true })
mkdirSync(sessDir, { recursive: true })
execSync('git init -q && git config user.email t@t && git config user.name t', { cwd: repoDir })
const cfg = {
  enabled: true,
  repoDir, sessionsDir: sessDir, topK: 5, maxTranscriptChars: 16000,
  rescanIntervalMs: 0, evolveLog: '',
  distillReminderTurns: 10, distillReminderMinWork: 3,
  gitCommit: true, projectNative: false, projectWorkspace: true,
}
const repo = new SkillRepo(repoDir, 0)
let pass = 0, fail = 0
function chk(label, cond) { if (cond) { pass++; console.log('  PASS', label) } else { fail++; console.log('  FAIL', label) } }

// 1. save action + git commit
const r1 = await executeAction({ action: 'save', name: 'smoke-skill', body: '---\nname: smoke-skill\ndescription: 冒烟测试技能\n---\n\n# 冒烟\n\n内容体。\n', cwd: root }, repo, () => cfg)
chk('save ok', r1.text !== undefined || r1.skillPath !== undefined)
chk('文件落盘', existsSync(join(repoDir, 'smoke-skill', 'SKILL.md')))
chk('git 提交', execSync('git log --oneline', { cwd: repoDir }).toString().includes('smoke'))

// 2. 退役 action 提示列 v3 动作集
const r2 = await executeAction({ action: 'distill', name: 'smoke-skill' }, repo, () => cfg)
chk('distill 退役提示', JSON.stringify(r2).includes('v3.0') || JSON.stringify(r2).includes('delete'))
const r2b = await executeAction({ action: 'load', name: 'smoke-skill' }, repo, () => cfg)
chk('load 退役提示', JSON.stringify(r2b).includes('v3.0') || JSON.stringify(r2b).includes('save'))

// 3. sessions action (empty dir)
const r3 = await executeAction({ action: 'sessions' }, repo, () => cfg)
chk('sessions 空不炸', Array.isArray(r3.sessions) && r3.sessions.length === 0)

// 4. crystallize scaffold
const r4 = await executeAction({ action: 'crystallize', name: 'smoke-skill' }, repo, () => cfg)
chk('crystallize ok', r4.cliPath !== undefined && existsSync(join(repoDir, 'smoke-skill', 'scripts', 'cli.py')))

// 5. delete → .trash 归档
const r5 = await executeAction({ action: 'delete', name: 'smoke-skill' }, repo, () => cfg)
chk('delete ok', r5.text !== undefined)
chk('仓内消失', !existsSync(join(repoDir, 'smoke-skill')))
chk('.trash 归档可恢复', existsSync(join(repoDir, '.trash')) && readdirSync(join(repoDir, '.trash')).some(d => d.startsWith('smoke-skill-')))
const listAfter = await repo.list()
chk('list 不含已删', !listAfter.some(e => e.name === 'smoke-skill'))

// 6. delete 不存在技能 graceful
const r6 = await executeAction({ action: 'delete', name: 'never-existed' }, repo, () => cfg)
chk('delete missing graceful', (r6.text !== undefined || r6.errorMessage !== undefined) && r6.ok === false)

// 7. scope 切换链路
await executeAction({ action: 'save', name: 'scope-test', body: '---\nname: scope-test\ndescription: scope 测试\n---\n\n# t\n', cwd: root }, repo, () => cfg)
const r7 = await executeAction({ action: 'scope', name: 'scope-test', scope: 'workspace', workspace: root }, repo, () => cfg)
chk('scope→workspace ok', r7.text !== undefined)
const entries = await repo.list()
const st = entries.find(e => e.name === 'scope-test')
chk('scope 标签落盘', st?.scope === 'workspace')

// 8. usage 计数集成（wireUsageCounter mock ctx）
let handler = null
const ctx = { on: (ev, fn) => { if (ev === 'tools/result') handler = fn; return () => { handler = null } } }
wireUsageCounter(ctx, { repo })
handler({ name: 'skill', arguments: { name: 'scope-test' } }, { isError: false })
handler({ name: 'skill', arguments: { name: 'not-in-repo' } }, { isError: false })
await new Promise(res => setTimeout(res, 1200))
const u = await readUsage()
chk('usage 仓内技能计数', u['scope-test']?.count === 1)
chk('usage 非仓内技能不计', u['not-in-repo'] === undefined)

console.log('RESULT:', pass, 'pass,', fail, 'fail')
process.exit(fail > 0 ? 1 : 0)
