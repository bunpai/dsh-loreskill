/**
 * LoreSkillPage —— 全局面板页（main keyed 槽位）。
 *
 * v2.0 极简架构：加载次数/检索模式/召回转化全部退役（读侧走原生投影，
 * 统计归 dsh-context）。面板只展示写侧：仓里有什么技能、scope 分布、
 * 沉淀活动与演化时间线。
 *
 * 设计语言对齐 dsh-context（lc-* 词汇）：hero 头卡 + 渐变 accent 线 +
 * 卡片行（mono 名 + 2 行截断描述 + chip）；行级 --skc-hue：工作区技能
 * cyan、全局 violet。数据通道：host 半 /api/dsh-loreskill（?view=list|load|log）。
 */
import { useCallback, useEffect, useMemo, useState } from 'react'

interface SkillRow { name: string; description: string; resources: string[]; status?: string; hasCli: boolean; cliCmd?: string; scope?: string; workspace?: string; loadCount?: number; agentLoads?: number; userLoads?: number; lastLoadedAt?: string; versionCount?: number }
interface VersionRow { version: number; mtimeMs: number; size: number; preview: string }
interface TimelineEvent { type: string; at: number; name?: string; text: string }
interface LogPayload { sessions: number; skills: number; cliCount: number; timeline: TimelineEvent[] }
interface ProjectionConflict { skill: string; targetRoot: string; reason: string }
interface ProjectionState { projected: string[]; removed: string[]; conflicts: ProjectionConflict[]; skipped: { skill: string; reason: string }[] }
interface ListPayload { repoDir: string; skills: SkillRow[]; projectionEnabled?: boolean; projection?: ProjectionState }
interface LoadPayload { name: string; description: string; body: string; resources: string[]; hasCli?: boolean; cliCmd?: string; currentVersion?: number; versions?: VersionRow[] }

const CSS = [
'.skc-root{--skc-violet:var(--color-violet-500,var(--dsw-alias-state-business-primary,#8b5cf6));--skc-cyan:var(--color-teal-500,#0e9f8e);--skc-line:color-mix(in srgb, var(--skc-violet) 20%, var(--dsw-alias-border-l2))}',
'.skc-root{min-width:0;height:100%;overflow-y:auto;overscroll-behavior:contain;color:var(--dsw-alias-label-primary);flex-direction:column;gap:14px;display:flex;padding:2px 2px 28px;scrollbar-gutter:stable}',
'.skc-root *,.skc-root :before,.skc-root :after{box-sizing:border-box}',
'.skc-hero{border:1px solid var(--skc-line);background:radial-gradient(circle at 8% 0%, color-mix(in srgb, var(--skc-violet) 13%, transparent), transparent 44%), linear-gradient(115deg, color-mix(in srgb, var(--skc-cyan) 5%, transparent), transparent 55%), var(--dsw-alias-bg-layer-1);box-shadow:0 8px 26px color-mix(in srgb, var(--skc-violet) 7%, transparent);border-radius:16px;grid-template-columns:minmax(240px,1fr) auto;gap:12px 24px;padding:18px 20px 15px;display:grid;position:relative;overflow:hidden}',
'.skc-hero:after{content:"";background:linear-gradient(90deg, var(--skc-violet), var(--skc-cyan), transparent 88%);opacity:.7;height:2px;position:absolute;inset:auto 0 0}',
'.skc-kicker{color:var(--skc-violet);letter-spacing:.2em;font-size:9px;font-weight:750}',
'.skc-title-row{align-items:baseline;gap:10px;margin-top:4px;display:flex}',
'.skc-title-row h2{letter-spacing:-.025em;margin:0;font-size:22px;line-height:1.2}',
'.skc-sub{color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere;margin:6px 0 0;font-size:11.5px;line-height:1.5}',
'.skc-sub code{font-family:var(--ds-font-family-code,ui-monospace,SFMono-Regular,Menlo,monospace);color:var(--dsw-alias-label-primary);background:color-mix(in srgb, var(--dsw-alias-label-secondary) 12%, transparent);border-radius:5px;padding:0 5px;font-size:10.5px}',
'.skc-stats{grid-template-columns:repeat(5,minmax(84px,max-content));align-self:start;gap:7px;margin:0;display:grid;justify-content:end}',
'.skc-stat{border:1px solid color-mix(in srgb, var(--skc-violet) 13%, var(--dsw-alias-border-l2));background:color-mix(in srgb, var(--dsw-alias-bg-layer-1) 72%, transparent);border-radius:10px;min-width:0;padding:8px 10px 7px}',
'.skc-stat dt{color:var(--dsw-alias-label-secondary);white-space:nowrap;font-size:9px}',
'.skc-stat dd{font-variant-numeric:tabular-nums;margin:2px 0 0;font-size:20px;font-weight:720;line-height:1.1}',
'.skc-stat-accent dd{color:var(--skc-cyan)}',
'.skc-toolbar{flex-wrap:wrap;align-items:center;gap:8px;display:flex}',
'.skc-search{flex:1;min-width:180px;height:32px;border:var(--lc-line-strong,1px solid var(--dsw-alias-border-l2));border-radius:999px;padding:0 14px;font:inherit;font-size:12px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}',
'.skc-search:focus-visible{outline:2px solid var(--skc-cyan);outline-offset:1px;border-color:transparent}',
'.skc-refresh{height:30px;border:var(--lc-line-strong,1px solid var(--dsw-alias-border-l2));border-radius:999px;padding:0 14px;font:inherit;font-size:11.5px;color:var(--dsw-alias-label-primary);cursor:pointer;background:var(--dsw-alias-bg-layer-1)}',
'.skc-refresh:hover{background:var(--dsw-alias-interactive-bg-hover)}',
'.skc-count{color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums;margin-left:auto;font-size:11px}',
'.skc-list{flex-direction:column;gap:8px;display:flex}',
'.skc-item{--skc-hue:var(--skc-violet);border:var(--lc-line-fine,1px solid var(--dsw-alias-border-l2));border-top:2px solid color-mix(in srgb, var(--skc-hue) 55%, var(--dsw-alias-border-l2));background:linear-gradient(118deg, color-mix(in srgb, var(--skc-hue) 6%, transparent), transparent 55%), var(--dsw-alias-bg-layer-1);border-radius:12px;padding:10px 14px;transition:border-color .2s,box-shadow .2s,transform .2s;cursor:pointer}',
'.skc-item:hover{border-color:color-mix(in srgb, var(--skc-hue) 42%, var(--dsw-alias-border-l2));box-shadow:0 2px 12px color-mix(in srgb, var(--color-neutral-500,#8a919c) 16%, transparent);transform:translateY(-1px)}',
'.skc-item-on{border-color:color-mix(in srgb, var(--skc-cyan) 55%, var(--dsw-alias-border-l2))}',
'.skc-item-head{grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:10px;display:grid}',
'.skc-name{font-family:var(--ds-font-family-code,ui-monospace,SFMono-Regular,Menlo,monospace);color:var(--dsw-alias-label-primary);overflow-wrap:anywhere;font-size:13px;font-weight:650}',
'.skc-desc{color:var(--dsw-alias-label-secondary);-webkit-line-clamp:2;-webkit-box-orient:vertical;margin-top:3px;font-size:11.5px;line-height:1.5;display:-webkit-box;overflow:hidden}',
'.skc-tags{flex-wrap:wrap;gap:4px;margin-top:7px;display:flex}',
'.skc-tag{color:var(--dsw-alias-label-secondary);border:var(--lc-line-fine,1px solid var(--dsw-alias-border-l2));white-space:nowrap;border-radius:4px;padding:0 6px;font-size:10px;line-height:1.6}',
'.skc-badge-cli{color:var(--skc-cyan);border:1px solid color-mix(in srgb, var(--skc-cyan) 55%, transparent);background:color-mix(in srgb, var(--skc-cyan) 12%, transparent);white-space:nowrap;border-radius:5px;padding:0 6px;font-size:9px;font-weight:700;line-height:1.7;letter-spacing:.04em}',
'.skc-badge-ws{color:var(--skc-cyan);border:1px solid color-mix(in srgb, var(--skc-cyan) 45%, transparent);background:color-mix(in srgb, var(--skc-cyan) 10%, transparent);white-space:nowrap;border-radius:5px;padding:0 6px;font-size:9px;line-height:1.7}',
'.skc-badge-load{color:var(--skc-cyan);border:1px solid color-mix(in srgb, var(--skc-cyan) 40%, transparent);background:color-mix(in srgb, var(--skc-cyan) 8%, transparent);white-space:nowrap;border-radius:5px;padding:0 6px;font-size:9px;line-height:1.7;font-variant-numeric:tabular-nums}',
'.skc-badge-zero{color:var(--dsw-alias-label-tertiary,var(--dsw-alias-label-secondary));border-color:var(--dsw-alias-border-l2);background:transparent}',
'.skc-badge-ver{color:var(--skc-violet);border:1px solid color-mix(in srgb, var(--skc-violet) 45%, transparent);background:color-mix(in srgb, var(--skc-violet) 10%, transparent);white-space:nowrap;border-radius:5px;padding:0 6px;font-size:9px;font-weight:700;line-height:1.7;font-variant-numeric:tabular-nums}',
'.skc-vers{margin:0 0 8px;border:1px solid var(--dsw-alias-border-l2);border-radius:8px;overflow:hidden}',
'.skc-vers-head{color:var(--dsw-alias-label-secondary);background:color-mix(in srgb, var(--dsw-alias-bg-layer-1) 60%, transparent);padding:5px 10px;font-size:10px;font-weight:650}',
'.skc-vers-row{grid-template-columns:auto minmax(0,1fr) auto auto;align-items:center;gap:8px;padding:4px 10px;border-top:1px solid color-mix(in srgb, var(--dsw-alias-border-l2) 60%, transparent);display:grid;font-size:10px}',
'.skc-vers-v{font-family:var(--ds-font-family-code,ui-monospace,SFMono-Regular,Menlo,monospace);color:var(--skc-violet);font-weight:700}',
'.skc-vers-preview{color:var(--dsw-alias-label-secondary);white-space:nowrap;text-overflow:ellipsis;overflow:hidden}',
'.skc-vers-time{color:var(--dsw-alias-label-tertiary,var(--dsw-alias-label-secondary));font-variant-numeric:tabular-nums;white-space:nowrap;font-size:9.5px}',
'.skc-vers-rb{border:1px solid color-mix(in srgb, var(--skc-violet) 40%, transparent);background:transparent;color:var(--skc-violet);border-radius:5px;padding:0 8px;font:inherit;font-size:9.5px;line-height:1.7;cursor:pointer}',
'.skc-vers-rb:hover{background:color-mix(in srgb, var(--skc-violet) 12%, transparent)}',
'.skc-vers-rb:disabled{opacity:.45;cursor:default}',
'.skc-badge-status{color:var(--dsw-alias-state-warning-primary,#b56a00);border:1px solid color-mix(in srgb, var(--dsw-alias-state-warning-primary,#b56a00) 45%, transparent);background:color-mix(in srgb, var(--dsw-alias-state-warning-primary,#b56a00) 10%, transparent);white-space:nowrap;border-radius:5px;padding:0 6px;font-size:9px;line-height:1.7}',
'.skc-cmd{font-family:var(--ds-font-family-code,ui-monospace,SFMono-Regular,Menlo,monospace);color:var(--skc-cyan);background:color-mix(in srgb, var(--skc-cyan) 9%, transparent);border:1px solid color-mix(in srgb, var(--skc-cyan) 25%, transparent);border-radius:6px;margin:0 0 8px;padding:5px 9px;font-size:10.5px;overflow-wrap:anywhere;user-select:all}',
'.skc-detail{background:color-mix(in srgb, var(--dsw-alias-bg-layer-2) 75%, transparent);border-radius:9px;margin-top:9px;padding:10px 12px}',
'.skc-detail-pre{margin:0;max-height:320px;overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere;font-family:var(--ds-font-family-code,ui-monospace,SFMono-Regular,Menlo,monospace);color:var(--dsw-alias-label-primary);font-size:11px;line-height:1.6}',
'.skc-detail-loading{color:var(--dsw-alias-label-secondary);font-size:11px}',
'.skc-empty{border:1px dashed var(--dsw-alias-border-l2);color:var(--dsw-alias-label-secondary);border-radius:12px;text-align:center;padding:34px 16px;font-size:12px;line-height:1.7}',
'.skc-warn{border:1px solid color-mix(in srgb,#d29922 40%,transparent);background:color-mix(in srgb,#d29922 8%,transparent);color:var(--dsw-alias-label-primary);border-radius:10px;padding:10px 14px;font-size:12px;line-height:1.6}',
'.skc-warn-line{margin-top:4px;color:var(--dsw-alias-label-secondary)}',
'.skc-warn-line code{color:#d29922;margin-right:6px}',
'.skc-error{border:1px solid color-mix(in srgb, var(--dsw-alias-state-error-primary) 45%, transparent);background:color-mix(in srgb, var(--dsw-alias-state-error-primary) 7%, transparent);color:var(--dsw-alias-state-error-primary);border-radius:10px;padding:10px 14px;font-size:12px;overflow-wrap:anywhere}',
'.skc-beacon{align-items:center;gap:2px;height:20px;display:inline-flex}',
'.skc-beacon i{background:linear-gradient(var(--skc-cyan), var(--skc-violet));border-radius:3px;width:3px;animation:1.8s ease-in-out infinite skc-pulse;display:block}',
'.skc-beacon i:first-child{height:8px}.skc-beacon i:nth-child(2){height:17px;animation-delay:.18s}.skc-beacon i:nth-child(3){height:12px;animation-delay:.36s}',
'@keyframes skc-pulse{0%,to{opacity:.55;transform:scaleY(.65)}50%{opacity:1;transform:scaleY(1)}}',
'.skc-tabs{display:inline-flex;gap:2px;background:var(--dsw-alias-bg-layer-2);border-radius:9px;padding:2px;align-self:flex-start}',
'.skc-tab{border:0;background:0 0;color:var(--dsw-alias-label-secondary);font:inherit;font-size:11.5px;padding:4px 14px;border-radius:7px;cursor:pointer}',
'.skc-tab:hover{color:var(--dsw-alias-label-primary)}',
'.skc-tab-on{background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font-weight:600;box-shadow:0 1px 4px color-mix(in srgb, var(--color-neutral-500,#8a919c) 18%, transparent)}',
'.skc-feed{flex-direction:column;display:flex;border:var(--lc-line-fine,1px solid var(--dsw-alias-border-l2));border-radius:12px;background:var(--dsw-alias-bg-layer-1);overflow:hidden}',
'.skc-feed-row{grid-template-columns:14px minmax(0,1fr) auto;align-items:center;gap:10px;padding:8px 14px;border-bottom:var(--lc-line-fine,1px solid var(--dsw-alias-border-l2));display:grid}',
'.skc-feed-row:last-child{border-bottom:0}',
'.skc-feed-row:nth-child(2n){background:color-mix(in srgb, var(--dsw-alias-label-secondary) 4%, transparent)}',
'.skc-dot{width:8px;height:8px;border-radius:50%;flex:none}',
'.skc-dot-cli{background:var(--skc-violet);box-shadow:0 0 6px color-mix(in srgb, var(--skc-violet) 55%, transparent)}',
'.skc-dot-skill{background:var(--dsw-alias-label-tertiary,var(--dsw-alias-label-secondary))}',
'.skc-dot-distill{background:var(--skc-cyan);box-shadow:0 0 6px color-mix(in srgb, var(--skc-cyan) 55%, transparent)}',
'.skc-dot-evolve{background:var(--dsw-alias-state-warning-primary,#d98014)}',
'.skc-feed-name{font-family:var(--ds-font-family-code,ui-monospace,SFMono-Regular,Menlo,monospace);color:var(--dsw-alias-label-primary);font-size:11.5px;font-weight:600;overflow-wrap:anywhere}',
'.skc-feed-text{color:var(--dsw-alias-label-secondary);font-size:11px;margin-left:8px;overflow-wrap:anywhere}',
'.skc-feed-time{color:var(--dsw-alias-label-tertiary,var(--dsw-alias-label-secondary));font-variant-numeric:tabular-nums;white-space:nowrap;font-size:10px}',
'.skc-sect{color:var(--dsw-alias-label-secondary);letter-spacing:.14em;font-size:9px;font-weight:750;margin:4px 0 0}',
'.skc-fold{border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);font:inherit;cursor:pointer;color:var(--dsw-alias-label-secondary);letter-spacing:.1em;font-size:10px;font-weight:700;margin:6px 0 0;padding:8px 12px;align-items:center;gap:9px;display:flex;text-align:left;width:100%;border-radius:9px;transition:background-color .15s,border-color .15s,color .15s}',
'.skc-fold:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary);border-color:color-mix(in srgb, var(--skc-cyan) 40%, var(--dsw-alias-border-l2))}',
'.skc-chev{display:inline-flex;align-items:center;justify-content:center;width:14px;height:14px;transition:transform .18s ease;font-size:10px;color:var(--skc-cyan);font-weight:700}',
'.skc-chev-off{transform:rotate(-90deg)}',
'.skc-fold-n{color:var(--dsw-alias-label-tertiary,var(--dsw-alias-label-secondary));font-variant-numeric:tabular-nums;margin-left:auto;letter-spacing:.04em;font-weight:500;font-size:9.5px}',
'@media (max-width:860px){.skc-hero{grid-template-columns:minmax(0,1fr)}.skc-stats{grid-template-columns:repeat(2,minmax(0,1fr));justify-content:stretch}}',
].join('\n')

type Tab = 'repo' | 'log'

function timeAgo(at: number): string {
  const d = Date.now() - at
  if (d < 60000) return '刚刚'
  if (d < 3600000) return Math.floor(d / 60000) + ' 分钟前'
  if (d < 86400000) return Math.floor(d / 3600000) + ' 小时前'
  if (d < 30 * 86400000) return Math.floor(d / 86400000) + ' 天前'
  return new Date(at).toLocaleDateString()
}

export function LoreSkillPage() {
  const [tab, setTab] = useState<Tab>('repo')
  const [log, setLog] = useState<LogPayload>()
  const [logError, setLogError] = useState<string>()
  const [payload, setPayload] = useState<ListPayload>()
  const [error, setError] = useState<string>()
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState<string>()
  const [detail, setDetail] = useState<Record<string, LoadPayload | 'loading' | string>>({})

  const refresh = useCallback(async () => {
    try {
      const r = await fetch('/api/dsh-loreskill?view=list')
      if (!r.ok) throw new Error('HTTP ' + r.status)
      setPayload(await r.json() as ListPayload); setError(undefined)
    } catch (e) { setError(String(e)) }
  }, [])

  useEffect(() => { void refresh() }, [refresh])
  useEffect(() => {
    const onSaved = () => { void refresh(); setLog(undefined) }
    window.addEventListener('dsh-loreskill:config-saved', onSaved)
    return () => window.removeEventListener('dsh-loreskill:config-saved', onSaved)
  }, [refresh])

  const refreshLog = useCallback(async () => {
    try {
      const r = await fetch('/api/dsh-loreskill?view=log')
      if (!r.ok) throw new Error('HTTP ' + r.status)
      setLog(await r.json() as LogPayload); setLogError(undefined)
    } catch (e) { setLogError(String(e)) }
  }, [])

  useEffect(() => { if (tab === 'log' && log === undefined) void refreshLog() }, [tab, log, refreshLog])

  const toggle = useCallback(async (name: string) => {
    if (open === name) { setOpen(undefined); return }
    setOpen(name)
    if (detail[name] === undefined) {
      setDetail(d => ({ ...d, [name]: 'loading' }))
      try {
        const r = await fetch('/api/dsh-loreskill?view=load&name=' + encodeURIComponent(name))
        if (!r.ok) throw new Error('HTTP ' + r.status)
        const p = await r.json() as LoadPayload
        setDetail(d => ({ ...d, [name]: p }))
      } catch (e) { setDetail(d => ({ ...d, [name]: String(e) })) }
    }
  }, [open, detail])

  const [rbBusy, setRbBusy] = useState<string>()
  const [rbNotice, setRbNotice] = useState<Record<string, string>>({})
  const rollback = useCallback(async (name: string, version: number) => {
    if (!window.confirm('回滚 ' + name + ' 到 v' + String(version) + ' 的内容？\n（当前版会先归档进 versions/，链不断，可再回滚回来）')) return
    const key = name + '@' + String(version)
    setRbBusy(key)
    try {
      const r = await fetch('/api/dsh-loreskill', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ rollback: { name, version } }),
      })
      const j = await r.json() as { ok?: boolean; message?: string }
      setRbNotice(n => ({ ...n, [name]: (j.ok === true ? '✓ ' : '✗ ') + (j.message ?? '') }))
      if (j.ok === true) {
        // 详情缓存失效重拉 + 列表刷新（版本数变了）
        setDetail(d => { const n = { ...d }; delete n[name]; return n })
        void refresh()
        // 重新展开拉新版本信息（body 只能消费一次）
        const rr = await fetch('/api/dsh-loreskill?view=load&name=' + encodeURIComponent(name))
        if (rr.ok) {
          const p = await rr.json() as LoadPayload
          setDetail(d => ({ ...d, [name]: p }))
        }
      }
    } catch (e) {
      setRbNotice(n => ({ ...n, [name]: '✗ ' + String(e) }))
    } finally { setRbBusy(undefined) }
  }, [refresh])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return (payload?.skills ?? [])
      .filter(s => q === '' || s.name.toLowerCase().includes(q) || s.description.toLowerCase().includes(q))
      .sort((a, b) => a.name.localeCompare(b.name))
  }, [payload, query])

  const totals = useMemo(() => {
    const skills = payload?.skills ?? []
    return {
      n: skills.length,
      ws: skills.filter(x => x.scope === 'workspace').length,
      glob: skills.filter(x => x.scope !== 'workspace').length,
      cli: skills.filter(x => x.hasCli).length,
      loads: skills.reduce((acc, x) => acc + (x.loadCount ?? 0), 0),
    }
  }, [payload])

  return <div className='skc-root'><style>{CSS}</style>
    <header className='skc-hero'>
      <div>
        <div className='skc-kicker'>{'LORESKILL · 共享技能仓'}</div>
        <div className='skc-title-row'>
          <h2>{'技能全景'}</h2>
          <span className='skc-beacon' aria-hidden='true'><i /><i /><i /></span>
        </div>
        <p className='skc-sub'>
          <code>{payload?.repoDir ?? '…'}</code>
        </p>
      </div>
      <dl className='skc-stats'>
        <div className='skc-stat'><dt>{'技能数'}</dt><dd>{totals.n}</dd></div>
        <div className='skc-stat'><dt>{'全局'}</dt><dd>{totals.glob}</dd></div>
        <div className='skc-stat skc-stat-accent'><dt>{'工作区'}</dt><dd>{totals.ws}</dd></div>
        <div className='skc-stat'><dt>{'已固化 CLI'}</dt><dd>{totals.cli}</dd></div>
        <div className='skc-stat skc-stat-accent'><dt>{'累计加载'}</dt><dd>{totals.loads}</dd></div>
      </dl>
    </header>

    <div className='skc-toolbar'>
      <div className='skc-tabs'>
        <button className={'skc-tab' + (tab === 'repo' ? ' skc-tab-on' : '')} onClick={() => setTab('repo')}>{'技能仓'}</button>
        <button className={'skc-tab' + (tab === 'log' ? ' skc-tab-on' : '')} onClick={() => setTab('log')}>{'沉淀日志'}</button>
      </div>
      {tab === 'repo' && <input className='skc-search' placeholder='过滤技能名或描述…' value={query} onChange={e => setQuery(e.target.value)} />}
      <button className='skc-refresh' onClick={() => { if (tab === 'repo') void refresh(); else void refreshLog() }}>{'刷新'}</button>
      {tab === 'repo' && <span className='skc-count'>{filtered.length + ' / ' + totals.n}</span>}
    </div>

    {tab === 'repo' && error !== undefined && <div className='skc-error'>{'拉取失败：' + error}</div>}
    {tab === 'repo' && (payload?.projection?.conflicts.length ?? 0) > 0 && <div className='skc-warn'>
      {'⚠ 原生投影冲突 ' + payload!.projection!.conflicts.length + ' 项（未覆盖用户文件）：'}
      {payload!.projection!.conflicts.map((c, i) => <div key={i} className='skc-warn-line'><code>{c.skill}</code>{' — ' + c.reason}</div>)}
    </div>}
    {tab === 'log' && logError !== undefined && <div className='skc-error'>{'日志拉取失败：' + logError}</div>}

    {tab === 'repo' && <div className='skc-list'>
      {filtered.map(s => {
        const hue = s.scope === 'workspace' ? 'var(--skc-cyan)' : 'var(--skc-violet)'
        const d = detail[s.name]
        const body = typeof d === 'object' && d !== null ? d.body : undefined
        return <div key={s.name} className={'skc-item' + (open === s.name ? ' skc-item-on' : '')}
          style={{ ['--skc-hue' as string]: hue }}
          onClick={() => void toggle(s.name)} role='button' tabIndex={0}
          onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); void toggle(s.name) } }}>
          <div className='skc-item-head'>
            <span className='skc-name'>{s.name}</span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              {s.hasCli && <span className='skc-badge-cli' title={s.cliCmd ?? 'scripts/cli.py'}>{'⚡ CLI'}</span>}
              {s.scope === 'workspace' && <span className='skc-badge-ws' title={s.workspace ?? ''}>{'◈ 工作区'}</span>}
              {(s.versionCount ?? 0) > 0 && <span className='skc-badge-ver' title={'versions/ 归档 ' + s.versionCount + ' 个历史版本——展开详情可回滚'}>{'v' + String((s.versionCount ?? 0) + 1)}</span>}
              <span className={'skc-badge-load' + ((s.loadCount ?? 0) === 0 ? ' skc-badge-zero' : '')} title={'累计加载 ' + String(s.loadCount ?? 0) + ' 次（agent 调用 ' + String(s.agentLoads ?? 0) + ' + 用户直调 ' + String(s.userLoads ?? 0) + '，扫描会话日志统计）' + (s.lastLoadedAt !== undefined ? '；最近：' + s.lastLoadedAt : '')}>{'↻ ' + String(s.loadCount ?? 0)}</span>
              {s.status !== undefined && s.status !== '' && <span className='skc-badge-status'>{s.status}</span>}
            </span>
          </div>
          {s.description !== '' && <p className='skc-desc'>{s.description}</p>}
          {s.resources.length > 0 && <div className='skc-tags'>{s.resources.map(r => <span key={r} className='skc-tag'>{r}</span>)}</div>}
          {open === s.name && <div className='skc-detail' onClick={e => e.stopPropagation()}>}
            {d === 'loading' && <p className='skc-detail-loading'>{'加载正文…'}</p>}
            {typeof d === 'string' && d !== 'loading' && <p className='skc-detail-loading'>{'失败：' + d}</p>}
            {typeof d === 'object' && d !== null && d.cliCmd !== undefined && <p className='skc-cmd'>{'$ ' + d.cliCmd + ' --help'}</p>}
            {typeof d === 'object' && d !== null && (d.versions ?? []).length > 0 && <div className='skc-vers'>
              <div className='skc-vers-head'>{'版本 v' + String(d.currentVersion ?? 1) + '（当前）· ' + String((d.versions ?? []).length) + ' 个历史版本可回滚'}</div>
              {(d.versions ?? []).map(v => <div key={v.version} className='skc-vers-row'>
                <span className='skc-vers-v'>{'v' + String(v.version)}</span>
                <span className='skc-vers-preview' title={v.preview}>{v.preview || '(空)'}</span>
                <span className='skc-vers-time'>{timeAgo(v.mtimeMs)}</span>
                <button className='skc-vers-rb' disabled={rbBusy !== undefined}
                  onClick={e => { e.stopPropagation(); void rollback(s.name, v.version) }}>
                  {rbBusy === s.name + '@' + String(v.version) ? '回滚中…' : '回滚'}
                </button>
              </div>)}
            </div>}
            {rbNotice[s.name] !== undefined && <p className='skc-detail-loading'>{rbNotice[s.name]}</p>}
            {body !== undefined && <pre className='skc-detail-pre'>{body.slice(0, 4000) + (body.length > 4000 ? '\n… (截断)' : '')}</pre>}
          </div>}
        </div>
      })}
      {payload !== undefined && filtered.length === 0 && <div className='skc-empty'>
        {query !== '' ? '没有匹配的技能' : '共享仓为空 —— 检查 repoDir 指向'}
      </div>}
    </div>}

    {tab === 'log' && log !== undefined && <LogView log={log} />}
    {tab === 'log' && log === undefined && logError === undefined && <div className='skc-empty'>{'加载日志…'}</div>}
  </div>
}

const DOT: Record<string, string> = { distill: 'skc-dot-distill', cli: 'skc-dot-cli', skill: 'skc-dot-skill', evolve: 'skc-dot-evolve' }

function LogView({ log }: { log: LogPayload }) {
  const [fold, setFold] = useState<Record<string, boolean>>({})
  const toggleFold = (k: string) => setFold(f => ({ ...f, [k]: !f[k] }))
  return <>
    <dl className='skc-stats' style={{ gridTemplateColumns: 'repeat(4,minmax(0,1fr))' }}>
      <div className='skc-stat'><dt>{'会话输入'}</dt><dd>{log.sessions}</dd></div>
      <div className='skc-stat'><dt>{'技能数'}</dt><dd>{log.skills}</dd></div>
      <div className='skc-stat skc-stat-accent'><dt>{'已固化 CLI'}</dt><dd>{log.cliCount}</dd></div>
      <div className='skc-stat'><dt>{'时间线事件'}</dt><dd>{log.timeline.length}</dd></div>
    </dl>

    <button className='skc-fold' onClick={() => toggleFold('timeline')} aria-expanded={!fold.timeline}>
      <span className={'skc-chev' + (fold.timeline ? ' skc-chev-off' : '')}>{'▾'}</span>
      {'沉淀时间线 · 沉淀动作 / 入仓 / 固化 / 演化运行'}
      <span className='skc-fold-n'>{log.timeline.length + ' 条 · ' + (fold.timeline ? '点击展开' : '点击收起')}</span>
    </button>
    {!fold.timeline && <div className='skc-feed'>
      {log.timeline.length === 0 && <div className='skc-empty' style={{ border: 0 }}>{'暂无事件'}</div>}
      {log.timeline.map((t, i) => <div key={i} className='skc-feed-row'>
        <span className={'skc-dot ' + (DOT[t.type] ?? 'skc-dot-skill')} />
        <span style={{ minWidth: 0 }}>
          {t.name !== undefined && <span className='skc-feed-name'>{t.name}</span>}
          <span className='skc-feed-text'>{t.text}</span>
        </span>
        <span className='skc-feed-time'>{timeAgo(t.at)}</span>
      </div>)}
    </div>}
  </>
}
