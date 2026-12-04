/**
 * LoreSkillSettings —— 设置卡片（settings.section）。
 *
 * 数据通道：host 半 /api/dsh-loreskill——
 *   GET  ?view=settings → { config（生效值）, user（用户层）, locked（组合层锁）, file }
 *   POST {config}       → 白名单校验 → 写用户层 → 活应用（repo.configure 换根）
 * 文案原则：白话标题 + 一行效果说明 + 单位/默认值标注。
 * v2.0 极简架构：召回/检索体系退役——技能读取走原生投影（dsh-context 统计），
 * embedding 只服务碎片查重（dedupe/merge）。
 */
import { useEffect, useState } from 'react'

interface SettingsPayload {
  config: Record<string, unknown>
  user: Record<string, unknown>
  locked: string[]
  file?: string
  catalog?: { groups: { id: string; name: string; models: { id: string; name: string }[] }[] }
}

const styles = [
'.sc-settings{max-width:620px;display:flex;flex-direction:column;gap:16px;color:var(--dsw-alias-label-primary)}',
'.sc-settings h2{margin:0;font-size:20px;line-height:28px;font-weight:600}',
'.sc-settings>p{margin:0;font-size:13px;line-height:20px;color:var(--dsw-alias-label-secondary)}',
'.sc-settings .sc-card{padding:18px 20px;border:1px solid var(--dsw-alias-border-l2);border-radius:12px;display:flex;flex-direction:column;gap:18px;background:var(--dsw-alias-bg-module-platform)}',
'.sc-settings fieldset{padding:0;margin:0;border:0;min-inline-size:0;display:flex;flex-direction:column;gap:4px}',
'.sc-settings legend{font-size:14px;font-weight:600;padding:0}',
'.sc-settings .sc-legendsub{margin:-2px 0 8px;font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary,var(--dsw-alias-label-secondary))}',
'.sc-settings .sc-row{display:grid;grid-template-columns:190px minmax(0,1fr);align-items:start;gap:12px;padding:7px 0;border-bottom:1px dashed color-mix(in srgb, var(--dsw-alias-border-l2) 55%, transparent)}',
'.sc-settings .sc-row:last-child{border-bottom:0}',
'.sc-settings .sc-name{font-size:13px;color:var(--dsw-alias-label-primary);padding-top:7px;line-height:18px}',
'.sc-settings .sc-name code{display:block;font-family:var(--ds-font-family-code,ui-monospace,SFMono-Regular,Menlo,monospace);color:var(--dsw-alias-label-tertiary,var(--dsw-alias-label-secondary));font-size:10.5px;font-weight:400}',
'.sc-settings .sc-field{display:flex;flex-direction:column;gap:4px;min-width:0}',
'.sc-settings .sc-hint{font-size:11.5px;line-height:16px;color:var(--dsw-alias-label-tertiary,var(--dsw-alias-label-secondary))}',
'.sc-settings select,.sc-settings input[type=text]{box-sizing:border-box;width:100%;height:34px;border:1px solid var(--dsw-alias-border-l2);border-radius:7px;padding:0 9px;font:inherit;background-color:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary)}',
'.sc-settings input[type=number]{box-sizing:border-box;width:110px;height:30px;border:1px solid var(--dsw-alias-border-l2);border-radius:7px;padding:0 8px;font:inherit;background-color:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary)}',
'.sc-settings .sc-unit{font-size:11px;color:var(--dsw-alias-label-tertiary,var(--dsw-alias-label-secondary));margin-left:6px}',
'.sc-settings .sc-actions{display:flex;align-items:center;gap:12px}',
'.sc-settings button{height:34px;border:1px solid transparent;border-radius:17px;background:var(--dsw-alias-button-primary-fill,var(--dsw-alias-brand-primary));color:var(--dsw-alias-label-primary-foreground,#fff);padding:0 18px;font:inherit;font-size:13px;cursor:pointer}',
'.sc-settings button:disabled{opacity:.5;cursor:default}',
'.sc-settings :disabled{opacity:.55;cursor:not-allowed}',
'.sc-settings [role=alert]{color:var(--dsw-alias-state-error-primary);overflow-wrap:anywhere;font-size:13px}',
'.sc-settings .sc-note{font-size:12px;color:var(--dsw-alias-label-secondary)}',
'.sc-settings button.sc-ghost{background:transparent;color:var(--dsw-alias-label-primary);border:1px solid var(--dsw-alias-border-l2)}',
].join('\n')

interface FieldProps { k: string; locked: boolean; draft: Record<string, unknown>; set(k: string, v: unknown): void }

function Name({ title, k }: { title: string; k: string }) {
  return <div className='sc-name'>{title}<code>{k}</code></div>
}
function Hint({ children }: { children?: React.ReactNode }) {
  if (children === undefined) return null
  return <div className='sc-hint'>{children}</div>
}
function Txt({ title, k, hint, placeholder, locked, draft, set }: FieldProps & { title: string; hint?: string; placeholder?: string }) {
  return <div className='sc-row'><Name title={title} k={k} /><div className='sc-field'>
    <input type='text' value={String(draft[k] ?? '')} placeholder={placeholder} disabled={locked} onChange={e => set(k, e.target.value)} />
    <Hint>{hint}</Hint>
  </div></div>
}
function Num({ title, k, hint, unit, locked, draft, set }: FieldProps & { title: string; hint?: string; unit?: string }) {
  return <div className='sc-row'><Name title={title} k={k} /><div className='sc-field'>
    <span><input type='number' value={String(draft[k] ?? '')} disabled={locked} onChange={e => set(k, Number(e.target.value))} />{unit !== undefined && <span className='sc-unit'>{unit}</span>}</span>
    <Hint>{hint}</Hint>
  </div></div>
}
function Chk({ title, k, hint, locked, draft, set }: FieldProps & { title: string; hint?: string }) {
  return <div className='sc-row'><Name title={title} k={k} /><div className='sc-field'>
    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 7, cursor: 'pointer', fontSize: 13, color: 'var(--dsw-alias-label-primary)' }}>
      <input type='checkbox' checked={Boolean(draft[k])} disabled={locked} onChange={e => set(k, e.target.checked)} />{Boolean(draft[k]) ? '开' : '关'}
    </label>
    <Hint>{hint}</Hint>
  </div></div>
}

export function LoreSkillSettings() {
  const [payload, setPayload] = useState<SettingsPayload>()
  const [draft, setDraft] = useState<Record<string, unknown>>()
  const [error, setError] = useState<string>()
  const [notice, setNotice] = useState<string>()
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    void (async () => {
      try {
        const r = await fetch('/api/dsh-loreskill?view=settings')
        if (!r.ok) throw new Error('HTTP ' + r.status)
        const p = await r.json() as SettingsPayload
        setPayload(p); setDraft({ ...p.config })
      } catch (e) { setError(String(e)) }
    })()
  }, [])

  const locked = new Set(payload?.locked ?? [])
  const set = (k: string, v: unknown) => setDraft(d => ({ ...d, [k]: v }))

  const copyDiag = async () => {
    // 复制诊断包到剪贴板：他机排障时用户一键发给开发者。内容无密钥无会话内容。
    setNotice(undefined)
    try {
      const r = await fetch('/api/dsh-loreskill?view=diag')
      if (!r.ok) throw new Error('HTTP ' + r.status)
      const text = JSON.stringify(await r.json(), null, 2)
      try { await navigator.clipboard.writeText(text) } catch {
        const ta = document.createElement('textarea')
        ta.value = text
        document.body.appendChild(ta)
        ta.select()
        document.execCommand('copy')
        ta.remove()
      }
      setNotice('诊断信息已复制到剪贴板（' + text.length + ' 字符）')
    } catch (e) { setError('诊断信息获取失败：' + String(e)) }
  }

  const save = async () => {
    setSaving(true); setNotice(undefined); setError(undefined)
    try {
      const r = await fetch('/api/dsh-loreskill', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ config: draft }),
      })
      const body = await r.json() as { ok?: boolean; config?: Record<string, unknown>; ignored?: string[]; error?: string }
      if (!r.ok || body.ok !== true) throw new Error(body.error ?? 'HTTP ' + r.status)
      setDraft({ ...body.config })
      setNotice('已保存' + ((body.ignored ?? []).length > 0 ? '（忽略：' + (body.ignored ?? []).join('、') + '）' : ''))
      window.dispatchEvent(new CustomEvent('dsh-loreskill:config-saved'))
    } catch (e) { setError(String(e)) }
    setSaving(false)
  }

  if (error !== undefined && payload === undefined) return <section className='sc-settings'><style>{styles}</style><h2>LoreSkill</h2><p role='alert'>{'无法读取设置：' + error}</p></section>
  if (payload === undefined || draft === undefined) return <section className='sc-settings'><style>{styles}</style><h2>LoreSkill</h2><p>加载中…</p></section>

  const d = draft
  return <section className='sc-settings'><style>{styles}</style>
    <h2>LoreSkill</h2>
    <p>LoreSkill 是会话沉淀管线：agent 把会话里的可复用经验沉淀成技能存入共享仓（git 版本管理），仓单向投影到 DSH 原生技能目录进 catalog——模型原生选用，统计归 dsh-context。</p>
    <div className='sc-card'>
      <fieldset>
        <legend>技能仓</legend>
        <p className='sc-legendsub'>共享仓的位置与加载口径。路径支持 ~ 展开。</p>
        <Chk title='启用 loreskill 工具' k='enabled' locked={locked.has('enabled')} draft={d} set={set}
          hint='关闭后 agent 不再看到 loreskill 工具（本面板与 API 不受影响）。' />
        <Txt title='共享技能仓目录' k='repoDir' locked={locked.has('repoDir')} draft={d} set={set}
          placeholder='~/.skillclaw/local-share/default/skills'
          hint='LoreSkill 共享仓的 skills 目录，每个子目录是一个技能（含 SKILL.md）。' />
        <Num title='会话列表返回条数' k='topK' unit='条' locked={locked.has('topK')} draft={d} set={set}
          hint='agent 调 loreskill sessions 且不指定 k 时返回的条数（默认 5）。' />
        <Num title='仓目录重扫间隔' k='rescanIntervalMs' unit='毫秒' locked={locked.has('rescanIntervalMs')} draft={d} set={set}
          hint='技能清单缓存时间；新增/删除技能最多延迟该时长被看到（默认 10000）。' />
        <Chk title='投影到原生技能目录' hint='把仓里的技能复制到 DSH 原生技能目录（全局技能进系统级目录，工作区技能进项目级目录）——原生目录里的技能无需召回即可被模型自选加载；清单保护：用户手写/手工改过的文件绝不覆盖' k='projectNative' locked={locked.has('projectNative')} draft={d} set={set}
        />
        <Chk title='投影工作区级技能' hint='scope=workspace 的技能写入项目目录 .dsh/skills（进入项目目录才可见）；关闭则工作区技能不投影' k='projectWorkspace' locked={locked.has('projectWorkspace')} draft={d} set={set}
        />
        <Chk title='沉淀后自动 git 提交' k='gitCommit' locked={locked.has('gitCommit')} draft={d} set={set}
          hint='仓在 git 仓库内时（向上 ≤3 层），save/distill/crystallize/scope 写盘后自动本地 commit 该技能目录；只 commit 不 push，不在仓内静默跳过。' />
      </fieldset>
      <fieldset>
        <legend>碎片查重</legend>
        <p className='sc-legendsub'>{'沉淀入库前，与仓里既有技能算语义相似度——同主题碎片自动合并而不是越攒越多。内置向量引擎（bge-small-zh 中文优化 24MB，已随插件打包）懒加载首选；引擎不可用时可按需配远端后备；都没有退 Jaccard 词汇重叠（弱）。'}</p>
        <Num title='碎片合并阈值' k='dedupeThreshold' unit='cos' locked={locked.has('dedupeThreshold')} draft={d} set={set}
          hint='与既有技能余弦相似度超过此值判为同主题碎片走合并（默认 0.80；实测：换皮同主题 0.80-0.86，同域不同任务 0.72-0.76）。调高更保守少合并，调低更激进。' />
        <Txt title='本地向量模型' k='localEmbeddingModel' locked={locked.has('localEmbeddingModel')} draft={d} set={set}
          placeholder='Xenova/bge-small-zh-v1.5'
          hint='transformers.js 兼容的 feature-extraction 模型（HuggingFace hub id）。默认 bge-small-zh-v1.5 中文优化 2400 万参数，已随插件打包。' />
        <Txt title='模型下载镜像' k='localEmbeddingMirror' locked={locked.has('localEmbeddingMirror')} draft={d} set={set}
          placeholder='https://hf-mirror.com/'
          hint='可选——仅在自定义模型需要下载时生效（国内直连困难时填 https://hf-mirror.com/），留空用官方源。内置默认模型无需下载。' />
        <Txt title='远端向量服务（后备）' k='embeddingBaseURL' locked={locked.has('embeddingBaseURL')} draft={d} set={set}
          placeholder='留空禁用；http://127.0.0.1:8999/v1 或 https://api.xxx.com/v1'
          hint='本地引擎不可用时的后备：OpenAI 兼容 /v1 根地址，内部会请求 /embeddings。留空则不可用后退 Jaccard。' />
        <Txt title='远端向量模型' k='embeddingModel' locked={locked.has('embeddingModel')} draft={d} set={set}
          placeholder='Qwen3-Embedding-0.6B-4bit-DWQ'
          hint='服务侧注册的 embedding 模型名（仅后备服务启用时有效）。' />
        <Txt title='后备 API Key 环境变量' k='embeddingApiKeyEnv' locked={locked.has('embeddingApiKeyEnv')} draft={d} set={set}
          placeholder='OMLX_API_KEY'
          hint='读这个环境变量的值作为 Bearer key，不直接存密钥；空则回退 ~/.dsh/.credentials.yaml refs。' />
      </fieldset>
      <fieldset>
        <legend>沉淀模型（可选）</legend>
        <p className='sc-legendsub'>{'loreskill distill / 自动沉淀用的成稿模型。留空则回退读 ~/.skillclaw/config.yaml 的 llm 段；再没有则 distill 不可用（transcript + save 手动路径不受影响）。'}</p>
        <div className='sc-row'><Name title='成稿模型' k='distillProvider + distillModel' /><div className='sc-field'>
          {(payload?.catalog?.groups ?? []).length > 0
            ? <select
                value={String(d.distillProvider ?? '') === '' ? '' : JSON.stringify([d.distillProvider, d.distillModel])}
                disabled={locked.has('distillProvider') || locked.has('distillModel')}
                onChange={e => {
                  if (e.target.value === '') { set('distillProvider', ''); set('distillModel', ''); return }
                  const [p, m] = JSON.parse(e.target.value) as [string, string]
                  set('distillProvider', p); set('distillModel', m)
                }}>
                <option value=''>{'不配置（回退 ~/.skillclaw/config.yaml 的 llm 段）'}</option>
                {(payload?.catalog?.groups ?? []).map(g => <optgroup key={g.id} label={g.name}>{g.models.map(m => <option key={m.id} value={JSON.stringify([g.id, m.id])}>{m.name}</option>)}</optgroup>)}
              </select>
            : (String(d.distillProvider ?? '') !== '' || String(d.distillModel ?? '') !== ''
              ? <input type='text' disabled value={String(d.distillProvider ?? '') + '/' + String(d.distillModel ?? '')} />
              : <Hint>{'模型目录为空：请在 DSH 模型设置里先配 provider；或回退 ~/.skillclaw/config.yaml 的 llm 段。'}</Hint>)}
          {(payload?.catalog?.groups ?? []).length === 0 && (String(d.distillProvider ?? '') !== '' || String(d.distillModel ?? '') !== '') &&
            <Hint>{'目录暂不可用，当前生效值如上所示；要换模型请先配 provider，或清空用户层回退 config.yaml。'}</Hint>}
          <Hint>{'从 DSH 已配置的模型里选（与主会话、顾问插件同一份目录），不用另配端点和 key。'}</Hint>
        </div></div>
      </fieldset>
      <fieldset>
        <legend>沉淀行为</legend>
        <p className='sc-legendsub'>{'体内沉淀（beta.21 起）：agent 在会话里亲手撰写技能——亲历会话的它是最好的作者。外部自动扫描已移除。'}</p>
        <Num title='体内反思提醒节流' k='distillReminderTurns' unit='轮（0=关闭）' locked={locked.has('distillReminderTurns')} draft={d} set={set}
          hint='事件驱动（beta.22 起）：工作完成出现验证证据时提醒一次，此值只是两次提醒的最小间隔。默认 10。' />
        <Num title='提醒工作量门槛' k='distillReminderMinWork' unit='次' locked={locked.has('distillReminderMinWork')} draft={d} set={set}
          hint='累计多少次成功执行（bash/编辑/写文件等）才够触发资格——验证通过的输出双倍计分。默认 3。' />
        <div className='sc-row'><Name title='索引富化' k='enrichTriggers' /><div className='sc-field'>
          <select value={String(d.enrichTriggers ?? true)} disabled={locked.has('enrichTriggers')} onChange={e => set('enrichTriggers', e.target.value === 'true')}>
            <option value='true'>{'开启 — 沉淀时生成「用户可能的说法」注入正文（推荐）'}</option>
            <option value='false'>{'关闭 — 正文保持 agent 原文'}</option>
          </select>
          <Hint>{'BM25 靠词汇重叠：用户说「图会动」检索不到「视觉测量」。富化让沉淀模型生成 8-12 条换皮说法写进正文，检索召回面实质扩大；零运行时成本，无 embedding 服务的机器同等受益。每次沉淀多花一次模型调用。'}</Hint>
        </div></div>
      </fieldset>
      <fieldset>
        <legend>会话沉淀</legend>
        <p className='sc-legendsub'>loreskill sessions/transcript/save 动作读写的位置。</p>
        <Txt title='会话记录目录' k='sessionsDir' locked={locked.has('sessionsDir')} draft={d} set={set}
          placeholder='~/.dsh/sessions'
          hint='DSH 会话 jsonl 所在目录；transcript 从这里提取会话摘要。' />
        <Num title='会话摘要上限' k='maxTranscriptChars' unit='字符' locked={locked.has('maxTranscriptChars')} draft={d} set={set}
          hint='transcript 输出的压缩摘要长度上限（默认 16000）。' />
        <Txt title='演化运行日志' k='evolveLog' locked={locked.has('evolveLog')} draft={d} set={set}
          placeholder='~/LoreSkill/evolve_history.jsonl（可留空）'
          hint='上游 SkillClaw 演化管道的运行记录文件；配上后沉淀日志页签会显示「演化运行」事件，留空则不读。' />
      </fieldset>
      <div className='sc-actions'>
        <button onClick={() => void save()} disabled={saving}>{saving ? '保存中…' : '保存'}</button>
        <button className='sc-ghost' onClick={() => void copyDiag()}>{'复制诊断信息'}</button>
        {notice !== undefined && <span className='sc-note'>{notice}</span>}
      </div>
      {error !== undefined && <p role='alert'>{error}</p>}
      <p className='sc-note'>{'用户层文件：' + (payload.file ?? '~/.dsh/loreskill/settings.json') + '（最高优先：GUI 保存的值盖过 cordis.patch.yml，patch 仅作初始值）。'}</p>
    </div>
  </section>
}
