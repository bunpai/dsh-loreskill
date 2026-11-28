import { listSessions, resolveSession, transcript } from '../lib/session.js'
import { SkillRepo } from '../lib/repo.js'
import { saveSkill, crystallize } from '../lib/distill.js'

const SD = '/tmp/dsh-e2e-dsh/sessions'
const RD = '/tmp/dsh-e2e-skills'

// sessions
const list = await listSessions(SD, 5)
console.log('SESSIONS:', list.length)
for (const s of list) console.log(' ', s.id, s.createdAt, (s.cwd||'').slice(-30), s.bytes + 'B')

// transcript last
const last = await resolveSession(SD, 'last')
console.log('LAST:', last?.id)
const t = await transcript(last.file, 3000)
console.log('TRANSCRIPT (' + t.events + ' events, truncated=' + t.truncated + '):\n' + t.text.slice(0, 800))

// save
const repo = new SkillRepo(RD)
const bad = await saveSkill(repo, RD, 'Bad_Name', 'x')
console.log('SAVE bad name:', bad.message.slice(0, 60))
const body = '---\nname: distilled-demo\ndescription: distilled from a session\nstatus: draft\n---\n\n# distilled-demo\n\nhello\n'
const ok = await saveSkill(repo, RD, 'distilled-demo', body)
console.log('SAVE ok:', ok.ok, ok.path)
const dup = await saveSkill(repo, RD, 'distilled-demo', body)
console.log('SAVE dup:', dup.message.slice(0, 60))

// rescan → visible
const l2 = await repo.list()
console.log('repo now has', l2.length, 'skills:', l2.map(e=>e.name).join(','))

// crystallize
const c = await crystallize(repo, 'distilled-demo')
console.log('CRYSTALLIZE:', c.ok, c.cliPath)
const c2 = await crystallize(repo, 'distilled-demo')
console.log('CRYSTALLIZE again (idempotent):', c2.message.split('\n')[0])
const cn = await crystallize(repo, 'no-such-skill')
console.log('CRYSTALLIZE missing:', cn.message.slice(0, 50))
