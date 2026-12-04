// v2.0 smoke: tool action surface runtime check
import { executeAction } from '../lib/tool.js'
import { SkillRepo } from '../lib/repo.js'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs'
import { execSync } from 'node:child_process'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

const root = mkdtempSync(join(tmpdir(), 'ls-v2smoke-'))
const repoDir = join(root, 'repo')
const sessDir = join(root, 'sessions')
mkdirSync(repoDir, { recursive: true })
mkdirSync(sessDir, { recursive: true })
execSync('git init -q && git config user.email t@t && git config user.name t', { cwd: repoDir })
const statslessConfig = {
  enabled: true, enrichTriggers: false,
  repoDir, sessionsDir: sessDir, topK: 5, maxTranscriptChars: 16000,
  gitCommit: true, dedupeThreshold: 0.8, rescanIntervalMs: 0,
  embeddingBaseURL: '', embeddingModel: '', embeddingApiKeyEnv: '',
  localEmbeddingModel: 'Xenova/bge-small-zh-v1.5', localEmbeddingMirror: '',
  projectNative: '', projectWorkspace: '',
}
const repo = new SkillRepo(repoDir, 0)
let pass = 0, fail = 0
function chk(label, cond) { if (cond) { pass++; console.log('  PASS', label) } else { fail++; console.log('  FAIL', label) } }

// 1. save action
const r1 = await executeAction({ action: 'save', name: 'smoke-skill', body: '---\nname: smoke-skill\ndescription: 冒烟测试技能\n---\n\n# 冒烟\n\n内容体。\n', cwd: root }, repo, () => statslessConfig, async () => undefined)
chk('save ok', r1.text.includes('smoke-skill') || r1.skillPath !== undefined)
chk('文件落盘', existsSync(join(repoDir, 'smoke-skill', 'SKILL.md')))
chk('git 提交', execSync('git log --oneline', { cwd: repoDir }).toString().includes('smoke'))

// 2. unknown action error lists new action set
const r2 = await executeAction({ action: 'load', name: 'smoke-skill' }, repo, () => statslessConfig, async () => undefined)
chk('退役 action 提示', JSON.stringify(r2).includes('v2.0') || JSON.stringify(r2).includes('native'))

// 3. sessions action (empty dir)
const r3 = await executeAction({ action: 'sessions' }, repo, () => statslessConfig, async () => undefined)
chk('sessions 空不炸', Array.isArray(r3.sessions) && r3.sessions.length === 0)

// 4. crystallize scaffold
const r4 = await executeAction({ action: 'crystallize', name: 'smoke-skill' }, repo, () => statslessConfig, async () => undefined)
chk('crystallize ok', r4.cliPath !== undefined && existsSync(join(repoDir, 'smoke-skill', 'scripts', 'cli.py')))

// 5. similars scan on single-skill repo
const r5 = await executeAction({ action: 'similars' }, repo, () => statslessConfig, async () => undefined)
chk('similars 不炸', r5.text !== undefined || r5.pairs !== undefined)

console.log('RESULT:', pass, 'pass,', fail, 'fail')
process.exit(fail > 0 ? 1 : 0)
