// v3.0 smoke: tool action surface runtime check
// v3.0 动作面：sessions/transcript/save/crystallize/scope/delete
// （distill/similars/merge 已删——成稿由会话内 agent 亲手撰写，合并靠 save+delete）
import { mkdtempSync, mkdirSync, existsSync, readdirSync } from 'node:fs'
import { execSync } from 'node:child_process'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

// ESM 陷阱：static import 会被提升，lib/config.js 的 DSH_HOME 在模块加载时冻结——
// 必须先设 env 再动态 import，否则测试读到的是真实 ~/.dsh
const root = mkdtempSync(join(tmpdir(), 'ls-v3smoke-'))
process.env.DSH_HOME = join(root, 'dshhome')
const { executeAction } = await import('../lib/tool.js')
const { SkillRepo } = await import('../lib/repo.js')
const { readUsage, scanUsage } = await import('../lib/usage.js')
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

// 8. usage 日志扫描计数（v3.1）：双路径 + 增量 + fork 去重 + 坏行容错
import { writeFileSync, appendFileSync } from 'node:fs'
import * as nodeZlib from 'node:zlib'
const zstdCompressSync = nodeZlib.zstdCompressSync
function mkSess(ws, sid, lines, zstd) {
  const dir = join(sessDir, ws, sid)
  mkdirSync(dir, { recursive: true })
  const body = lines.map(l => JSON.stringify(l)).join('\n') + '\n'
  if (zstd && typeof zstdCompressSync === 'function') {
    writeFileSync(join(dir, 'session.v4.jsonl.zstd'), zstdCompressSync(Buffer.from(body, 'utf8')))
  } else {
    writeFileSync(join(dir, 'session.v4.jsonl'), body)
  }
  return dir
}
const hdr = { type: 'session', version: 4, id: 's1', createdAt: 1, cwd: '/x' }
// 会话 A：agent 路径两条 + 用户路径一条 + 噪音
mkSess('ws1', 'session-aaaa', [
  hdr,
  { type: 'user/message', data: { content: [{ type: 'text', text: 'hi' }], source: { kind: 'user' } } },
  { type: 'tool/call', data: { turn: 1, step: 1, callId: 'c1', name: 'skill', arguments: '{"name":"skill-alpha"}' } },
  { type: 'tool/result', data: { message: { content: [], source: { kind: 'tool' } } } },
  { type: 'tool/call', data: { turn: 2, step: 1, callId: 'c2', name: 'skill', arguments: { name: 'skill-beta' } } },
  { type: 'user/message', data: { id: 'm1', content: [], source: { kind: 'skill-invocation', name: 'skill-alpha', form: 'instructions' } } },
  { type: 'assistant/message', data: { message: { content: [{ type: 'text', text: '这行提到 skill 但不是加载事件' }] } } },
  { type: 'tool/call', data: { turn: 3, step: 1, callId: 'c3', name: 'bash', arguments: '{"command":"ls"}' } },
], true)
// 会话 B：fork 复制了 A 的事件（相同 callId/message id）+ 自己新的一次
mkSess('ws1', 'session-bbbb', [
  hdr,
  { type: 'tool/call', data: { turn: 1, step: 1, callId: 'c1', name: 'skill', arguments: '{"name":"skill-alpha"}' } },
  { type: 'user/message', data: { id: 'm1', content: [], source: { kind: 'skill-invocation', name: 'skill-alpha', form: 'instructions' } } },
  { type: 'tool/call', data: { turn: 5, step: 1, callId: 'c9', name: 'skill', arguments: '{"name":"skill-gamma"}' } },
], false)
// 会话 C：坏行容错
const dirC = mkSess('ws2', 'session-cccc', [hdr], false)
appendFileSync(join(dirC, 'session.v4.jsonl'), 'not-json{{{\n' + JSON.stringify({ type: 'tool/call', data: { turn: 1, step: 1, callId: 'c10', name: 'skill', arguments: '{"name":"skill-delta"}' } }) + '\n')

await scanUsage(sessDir)
const u1 = await readUsage()
chk('agent 路径计数（字符串 arguments）', u1['skill-alpha']?.agentLoads === 1)
chk('agent 路径计数（对象 arguments）', u1['skill-beta']?.agentLoads === 1)
chk('用户路径计数', u1['skill-alpha']?.userLoads === 1)
chk('总计数合并', u1['skill-alpha']?.count === 2)
chk('fork 复制不双计（c1/m1 去重）', (u1['skill-alpha']?.count ?? 0) === 2)
chk('fork 新增计数', u1['skill-gamma']?.count === 1)
chk('坏行容错且后续命中', u1['skill-delta']?.count === 1)
chk('噪音行不计（bash 工具）', u1['bash'] === undefined)

// 8b. 增量扫描：追加一行后重扫只计新增
appendFileSync(join(sessDir, 'ws1', 'session-aaaa', 'session.v4.jsonl.zstd') , '')  // zstd 不可追加——改用 plain 会话验证增量
appendFileSync(join(dirC, 'session.v4.jsonl'), JSON.stringify({ type: 'tool/call', data: { turn: 2, step: 1, callId: 'c11', name: 'skill', arguments: '{"name":"skill-delta"}' } }) + '\n')
await scanUsage(sessDir)
const u2 = await readUsage()
chk('增量扫描计新增', u2['skill-delta']?.count === 2)
chk('增量不重计旧行', u2['skill-alpha']?.count === 2)

console.log('RESULT:', pass, 'pass,', fail, 'fail')
process.exit(fail > 0 ? 1 : 0)
