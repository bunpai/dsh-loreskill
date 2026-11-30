/**
 * LoreSkillPage —— 全局面板页（main keyed 槽位）。
 *
 * 设计语言对齐 dsh-context（lc-* 词汇）+ LoreSkill dashboard：
 *   - hero 头卡：kicker 小帽字 + 标题 + 副信息 + 右侧 stat 网格，底部 2px
 *     渐变 accent 线（violet→cyan）
 *   - 技能条目从表格改成卡片行：mono 名 + 2 行截断描述 + 资源 chip + 右侧
 *     tabular-nums 加载数；hover 抬升 + accent 描边
 *   - 点行展开 subpanel（浅色内嵌面板）渲 SKILL.md 摘要
 *   - 全部走 --dsw-alias-* 变量，明暗主题自适应；CSS 变量命名 --skc-*
 *   数据通道：host 半 /api/dsh-loreskill（?view=list|load）。
 */
import { useCallback, useEffect, useMemo, useState } from 'react'

interface SkillRow { name: string; description: string; resources: string[]; injectCount: number; status?: string; hasCli: boolean; cliCmd?: string; effectiveness?: number; positive?: number; negative?: number; scope?: string; workspace?: string }
interface StatEntry { name: string; injectCount: number; positive: number; negative: number; neutral: number; effectiveness: number; lastInjectedAt: string }
interface TimelineEvent { type: string; at: number; name?: string; text: string }
interface AutoCandidate { sessionId: string; name: string; reason: string; at: string }
interface LogPayload { statsFile: string; sessions: number; skills: number; cliCount: number; totalInjections: number; recall?: { injects: number; converts: number; skips: number; rate: number }; entries: StatEntry[]; timeline: TimelineEvent[]; candidates?: AutoCandidate[]; auto?: { intervalMs: number; mode: string } }
interface ListPayload { repoDir: string; retrieval: string; skills: SkillRow[] }
interface LoadPayload { name: string; description: string; body: string; resources: string[]; hasCli?: boolean; cliCmd?: string }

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
'.skc-stats{grid-template-columns:repeat(4,minmax(92px,max-content));align-self:start;gap:7px;margin:0;display:grid;justify-content:end}',
'.skc-stat{border:1px solid color-mix(in srgb, var(--skc-violet) 13%, var(--dsw-alias-border-l2));background:color-mix(in srgb, var(--dsw-alias-bg-layer-1) 72%, transparent);border-radius:10px;min-width:0;padding:8px 10px 7px}',
'.skc-stat dt{color:var(--dsw-alias-label-secondary);white-space:nowrap;font-size:9px}',
'.skc-stat dd{font-variant-numeric:tabular-nums;margin:2px 0 0;font-size:20px;font-weight:720;line-height:1.1}',
'.skc-stat-accent dd{color:var(--skc-cyan)}',
'.skc-toolbar{flex-wrap:wrap;align-items:center;gap:8px;display:flex}',
'.skc-search{flex:1;min-width:180px;height:32px;border:var(--lc-line-strong,1px solid var(--dsw-alias-border-l2));border-radius:999px;padding:0 14px;font:inherit;font-size:12px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}',
'.skc-search:focus-visible{outline:2px solid var(--skc-cyan);outline-offset:1px;border-color:transparent}',
'.skc-chip{border:var(--lc-line-strong,1px solid var(--dsw-alias-border-l2));color:var(--dsw-alias-label-secondary);font:inherit;cursor:pointer;white-space:nowrap;border-radius:999px;align-items:baseline;gap:5px;padding:3px 11px;font-size:11px;display:inline-flex;background:0 0;transition:color .2s,border-color .2s,background-color .2s}',
'.skc-chip:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}',
'.skc-chip-on,.skc-chip-on:hover{background:var(--dsw-alias-button-primary-fill,var(--dsw-alias-brand-primary));color:var(--dsw-alias-label-primary-foreground,#fff);border-color:transparent}',
'.skc-chip-n{font-variant-numeric:tabular-nums;opacity:.65;font-size:10px}',
'.skc-refresh{height:30px;border:var(--lc-line-strong,1px solid var(--dsw-alias-border-l2));border-radius:999px;padding:0 14px;font:inherit;font-size:11.5px;color:var(--dsw-alias-label-primary);cursor:pointer;background:var(--dsw-alias-bg-layer-1)}',
'.skc-refresh:hover{background:var(--dsw-alias-interactive-bg-hover)}',
'.skc-count{color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums;margin-left:auto;font-size:11px}',
'.skc-list{flex-direction:column;gap:8px;display:flex}',
'.skc-item{--skc-hue:var(--skc-violet);border:var(--lc-line-fine,1px solid var(--dsw-alias-border-l2));border-top:2px solid color-mix(in srgb, var(--skc-hue) 55%, var(--dsw-alias-border-l2));background:linear-gradient(118deg, color-mix(in srgb, var(--skc-hue) 6%, transparent), transparent 55%), var(--dsw-alias-bg-layer-1);border-radius:12px;padding:10px 14px;transition:border-color .2s,box-shadow .2s,transform .2s;cursor:pointer}',
'.skc-item:hover{border-color:color-mix(in srgb, var(--skc-hue) 42%, var(--dsw-alias-border-l2));box-shadow:0 2px 12px color-mix(in srgb, var(--color-neutral-500,#8a919c) 16%, transparent);transform:translateY(-1px)}',
'.skc-item-on{border-color:color-mix(in srgb, var(--skc-cyan) 55%, var(--dsw-alias-border-l2))}',
'.skc-item-head{grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:10px;display:grid}',
'.skc-name{font-family:var(--ds-font-family-code,ui-monospace,SFMono-Regular,Menlo,monospace);color:var(--dsw-alias-label-primary);overflow-wrap:anywhere;font-size:13px;font-weight:650}',
'.skc-loads{align-items:baseline;gap:4px;display:inline-flex}',
'.skc-loads b{font-variant-numeric:tabular-nums;color:var(--skc-cyan);font-size:15px;font-weight:700}',
'.skc-loads span{color:var(--dsw-alias-label-secondary);font-size:9px}',
'.skc-desc{color:var(--dsw-alias-label-secondary);-webkit-line-clamp:2;-webkit-box-orient:vertical;margin-top:3px;font-size:11.5px;line-height:1.5;display:-webkit-box;overflow:hidden}',
'.skc-tags{flex-wrap:wrap;gap:4px;margin-top:7px;display:flex}',
'.skc-tag{color:var(--dsw-alias-label-secondary);border:var(--lc-line-fine,1px solid var(--dsw-alias-border-l2));white-space:nowrap;border-radius:4px;padding:0 6px;font-size:10px;line-height:1.6}',
'.skc-badge-cli{color:var(--skc-cyan);border:1px solid color-mix(in srgb, var(--skc-cyan) 55%, transparent);background:color-mix(in srgb, var(--skc-cyan) 12%, transparent);white-space:nowrap;border-radius:5px;padding:0 6px;font-size:9px;font-weight:700;line-height:1.7;letter-spacing:.04em}',
'.skc-badge-ws{color:var(--skc-cyan);border:1px solid color-mix(in srgb, var(--skc-cyan) 45%, transparent);background:color-mix(in srgb, var(--skc-cyan) 10%, transparent);white-space:nowrap;border-radius:5px;padding:0 6px;font-size:9px;line-height:1.7}',
'.skc-badge-status{color:var(--dsw-alias-state-warning-primary,#b56a00);border:1px solid color-mix(in srgb, var(--dsw-alias-state-warning-primary,#b56a00) 45%, transparent);background:color-mix(in srgb, var(--dsw-alias-state-warning-primary,#b56a00) 10%, transparent);white-space:nowrap;border-radius:5px;padding:0 6px;font-size:9px;line-height:1.7}',
'.skc-cmd{font-family:var(--ds-font-family-code,ui-monospace,SFMono-Regular,Menlo,monospace);color:var(--skc-cyan);background:color-mix(in srgb, var(--skc-cyan) 9%, transparent);border:1px solid color-mix(in srgb, var(--skc-cyan) 25%, transparent);border-radius:6px;margin:0 0 8px;padding:5px 9px;font-size:10.5px;overflow-wrap:anywhere;user-select:all}',
'.skc-detail{background:color-mix(in srgb, var(--dsw-alias-bg-layer-2) 75%, transparent);border-radius:9px;margin-top:9px;padding:10px 12px}',
'.skc-detail-pre{margin:0;max-height:320px;overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere;font-family:var(--ds-font-family-code,ui-monospace,SFMono-Regular,Menlo,monospace);color:var(--dsw-alias-label-primary);font-size:11px;line-height:1.6}',
'.skc-detail-loading{color:var(--dsw-alias-label-secondary);font-size:11px}',
'.skc-empty{border:1px dashed var(--dsw-alias-border-l2);color:var(--dsw-alias-label-secondary);border-radius:12px;text-align:center;padding:34px 16px;font-size:12px;line-height:1.7}',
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
'.skc-dot-inject{background:var(--skc-cyan);box-shadow:0 0 6px color-mix(in srgb, var(--skc-cyan) 55%, transparent)}',
'.skc-dot-cli{background:var(--skc-violet);box-shadow:0 0 6px color-mix(in srgb, var(--skc-violet) 55%, transparent)}',
'.skc-dot-skill{background:var(--dsw-alias-label-tertiary,var(--dsw-alias-label-secondary))}',
'.skc-dot-evolve{background:var(--dsw-alias-state-warning-primary,#d98014)}',
'.skc-dot-auto{background:linear-gradient(135deg,var(--skc-violet),var(--skc-cyan));box-shadow:0 0 6px color-mix(in srgb, var(--skc-violet) 55%, transparent)}',
'.skc-cand{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px 12px;align-items:center;padding:10px 14px;border:1px dashed color-mix(in srgb, var(--skc-violet) 45%, var(--dsw-alias-border-l2));border-radius:10px;background:color-mix(in srgb, var(--skc-violet) 5%, transparent)}',
'.skc-cand-name{font-family:var(--ds-font-family-code,ui-monospace,SFMono-Regular,Menlo,monospace);font-size:12.5px;font-weight:600;color:var(--dsw-alias-label-primary)}',
'.skc-cand-reason{font-size:11.5px;color:var(--dsw-alias-label-secondary);margin-top:2px;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}',
'.skc-cand-act{display:flex;gap:6px}',
'.skc-cand-act button{height:26px;padding:0 12px;border-radius:13px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);font:inherit;font-size:11px;cursor:pointer;transition:color .12s,border-color .12s}',
'.skc-cand-act button:hover{color:var(--dsw-alias-label-primary)}',
'.skc-cand-act .skc-ok{border-color:color-mix(in srgb, var(--skc-cyan) 55%, transparent);color:var(--skc-cyan)}',
'.skc-cand-act button:disabled{opacity:.4;cursor:default}',
'.skc-cand-busy{font-size:11px;color:var(--skc-cyan);animation:skc-pulse 1.2s ease-in-out infinite}',
'@keyframes skc-pulse{0%,100%{opacity:.45}50%{opacity:1}}',
'.skc-feed-name{font-family:var(--ds-font-family-code,ui-monospace,SFMono-Regular,Menlo,monospace);color:var(--dsw-alias-label-primary);font-size:11.5px;font-weight:600;overflow-wrap:anywhere}',
'.skc-feed-text{color:var(--dsw-alias-label-secondary);font-size:11px;margin-left:8px;overflow-wrap:anywhere}',
'.skc-feed-time{color:var(--dsw-alias-label-tertiary,var(--dsw-alias-label-secondary));font-variant-numeric:tabular-nums;white-space:nowrap;font-size:10px}',
'.skc-eff{font-variant-numeric:tabular-nums;border-radius:5px;padding:0 6px;font-size:9.5px;font-weight:650;line-height:1.7}',
'.skc-eff-hi{color:var(--dsw-alias-state-success-primary,#2ea043);background:color-mix(in srgb, var(--dsw-alias-state-success-primary,#2ea043) 14%, transparent)}',
'.skc-eff-mid{color:var(--dsw-alias-state-warning-primary,#d98014);background:color-mix(in srgb, var(--dsw-alias-state-warning-primary,#d98014) 14%, transparent)}',
'.skc-eff-lo{color:var(--dsw-alias-state-error-primary,#cf222e);background:color-mix(in srgb, var(--dsw-alias-state-error-primary,#cf222e) 12%, transparent)}',
'.skc-sect{color:var(--dsw-alias-label-secondary);letter-spacing:.14em;font-size:9px;font-weight:750;margin:4px 0 0}',
'.skc-fold{border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);font:inherit;cursor:pointer;color:var(--dsw-alias-label-secondary);letter-spacing:.1em;font-size:10px;font-weight:700;margin:6px 0 0;padding:8px 12px;align-items:center;gap:9px;display:flex;text-align:left;width:100%;border-radius:9px;transition:background-color .15s,border-color .15s,color .15s}',
'.skc-fold:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary);border-color:color-mix(in srgb, var(--skc-cyan) 40%, var(--dsw-alias-border-l2))}',
'.skc-chev{display:inline-flex;align-items:center;justify-content:center;width:14px;height:14px;transition:transform .18s ease;font-size:10px;color:var(--skc-cyan);font-weight:700}',
'.skc-chev-off{transform:rotate(-90deg)}',
'.skc-fold-n{color:var(--dsw-alias-label-tertiary,var(--dsw-alias-label-secondary));font-variant-numeric:tabular-nums;margin-left:auto;letter-spacing:.04em;font-weight:500;font-size:9.5px}',
'@media (max-width:860px){.skc-hero{grid-template-columns:minmax(0,1fr)}.skc-stats{grid-template-columns:repeat(2,minmax(0,1fr));justify-content:stretch}}',
].join('\n')

type SortMode = 'name' | 'loads'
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
  const [sort, setSort] = useState<SortMode>('name')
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

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    const rows = (payload?.skills ?? []).filter(s =>
      q === '' || s.name.toLowerCase().includes(q) || s.description.toLowerCase().includes(q))
    return [...rows].sort((a, b) =>
      sort === 'loads' ? (b.injectCount - a.injectCount) || a.name.localeCompare(b.name)
                       : a.name.localeCompare(b.name))
  }, [payload, query, sort])

  const totals = useMemo(() => {
    const skills = payload?.skills ?? []
    return {
      n: skills.length,
      loads: skills.reduce((s, x) => s + x.injectCount, 0),
      res: skills.filter(x => x.resources.length > 0).length,
      cli: skills.filter(x => x.hasCli).length,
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
          {' · 检索 ' + (payload?.retrieval ?? '…')}
        </p>
      </div>
      <dl className='skc-stats'>
        <div className='skc-stat'><dt>{'技能数'}</dt><dd>{totals.n}</dd></div>
        <div className='skc-stat skc-stat-accent'><dt>{'累计加载'}</dt><dd>{totals.loads}</dd></div>
        <div className='skc-stat'><dt>{'已固化 CLI'}</dt><dd>{totals.cli}</dd></div>
        <div className='skc-stat'><dt>{'显示中'}</dt><dd>{filtered.length}</dd></div>
      </dl>
    </header>

    <div className='skc-toolbar'>
      <div className='skc-tabs'>
        <button className={'skc-tab' + (tab === 'repo' ? ' skc-tab-on' : '')} onClick={() => setTab('repo')}>{'技能仓'}</button>
        <button className={'skc-tab' + (tab === 'log' ? ' skc-tab-on' : '')} onClick={() => setTab('log')}>{'沉淀日志'}</button>
      </div>
      {tab === 'repo' && <input className='skc-search' placeholder='过滤技能名或描述…' value={query} onChange={e => setQuery(e.target.value)} />}
      {tab === 'repo' && <button className={'skc-chip' + (sort === 'name' ? ' skc-chip-on' : '')} onClick={() => setSort('name')}>{'按名称'}</button>}
      {tab === 'repo' && <button className={'skc-chip' + (sort === 'loads' ? ' skc-chip-on' : '')} onClick={() => setSort('loads')}>{'按加载'}</button>}
      <button className='skc-refresh' onClick={() => { if (tab === 'repo') void refresh(); else void refreshLog() }}>{'刷新'}</button>
      {tab === 'repo' && <span className='skc-count'>{filtered.length + ' / ' + totals.n}</span>}
    </div>

    {tab === 'repo' && error !== undefined && <div className='skc-error'>{'拉取失败：' + error}</div>}
    {tab === 'log' && logError !== undefined && <div className='skc-error'>{'日志拉取失败：' + logError}</div>}

    {tab === 'repo' && <div className='skc-list'>
      {filtered.map(s => {
        const hue = s.injectCount > 0 ? 'var(--skc-cyan)' : 'var(--skc-violet)'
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
              {s.status !== undefined && s.status !== '' && <span className='skc-badge-status'>{s.status}</span>}
              <span className='skc-loads'><b>{s.injectCount}</b><span>{'次加载'}</span></span>
            </span>
          </div>
          {s.description !== '' && <p className='skc-desc'>{s.description}</p>}
          {s.resources.length > 0 && <div className='skc-tags'>{s.resources.map(r => <span key={r} className='skc-tag'>{r}</span>)}</div>}
          {open === s.name && <div className='skc-detail' onClick={e => e.stopPropagation()}>
            {d === 'loading' && <p className='skc-detail-loading'>{'加载正文…'}</p>}
            {typeof d === 'string' && d !== 'loading' && <p className='skc-detail-loading'>{'失败：' + d}</p>}
            {typeof d === 'object' && d !== null && d.cliCmd !== undefined && <p className='skc-cmd'>{'$ ' + d.cliCmd + ' --help'}</p>}
            {body !== undefined && <pre className='skc-detail-pre'>{body.slice(0, 4000) + (body.length > 4000 ? '\n… (截断)' : '')}</pre>}
          </div>}
        </div>
      })}
      {payload !== undefined && filtered.length === 0 && <div className='skc-empty'>
        {query !== '' ? '没有匹配的技能' : '共享仓为空 —— 检查 repoDir 指向'}
      </div>}
    </div>}

    {tab === 'log' && log !== undefined && <LogView log={log} onAct={() => void refreshLog()} />}
    {tab === 'log' && log === undefined && logError === undefined && <div className='skc-empty'>{'加载日志…'}</div>}
  </div>
}

const DOT: Record<string, string> = { inject: 'skc-dot-inject', cli: 'skc-dot-cli', skill: 'skc-dot-skill', evolve: 'skc-dot-evolve', auto: 'skc-dot-auto' }

function LogView({ log, onAct }: { log: LogPayload; onAct?: () => void }) {
  const [fold, setFold] = useState<Record<string, boolean>>({})
  const toggleFold = (k: string) => setFold(f => ({ ...f, [k]: !f[k] }))
  const [busy, setBusy] = useState<string>()
  const act = async (auto: { op: string; sessionId: string; name: string }) => {
    const key = auto.sessionId + '|' + auto.name
    if (busy !== undefined) return
    setBusy(key)
    try {
      const r = await fetch('/api/dsh-loreskill', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ auto }) })
      const b = await r.json() as { message?: string }
      if (b.message !== undefined) window.alert(b.message)
    } catch (e) { window.alert(String(e)) }
    setBusy(undefined)
    onAct?.()
  }
  const top = log.entries.slice(0, 8)
  const maxInject = Math.max(1, ...top.map(e => e.injectCount))
  return <>
    <dl className='skc-stats' style={{ gridTemplateColumns: 'repeat(5,minmax(0,1fr))' }}>
      <div className='skc-stat'><dt>{'会话输入'}</dt><dd>{log.sessions}</dd></div>
      <div className='skc-stat skc-stat-accent'><dt>{'累计加载'}</dt><dd>{log.totalInjections}</dd></div>
      <div className='skc-stat'><dt>{'有加载记录'}</dt><dd>{log.entries.length}</dd></div>
          <div className='skc-stat' title={'注入后 15 分钟内 load 视为转化；skips 为无工具子代理跳过数'}><dt>{'召回转化'}</dt><dd>{log.recall === undefined ? '—' : log.recall.converts + '/' + log.recall.injects + (log.recall.injects > 0 ? ' (' + Math.round(log.recall.rate * 100) + '%)' : '')}</dd></div>
      <div className='skc-stat'><dt>{'已固化 CLI'}</dt><dd>{log.cliCount + ' / ' + log.skills}</dd></div>
    </dl>

    {(log.candidates?.length ?? 0) > 0 && <>
      <button className='skc-fold' onClick={() => toggleFold('cand')} aria-expanded={!fold.cand}>
        <span className={'skc-chev' + (fold.cand ? ' skc-chev-off' : '')}>{'▾'}</span>
        {'候选技能 · 自动判定待采纳'}
        <span className='skc-fold-n'>{(log.candidates ?? []).length + ' 条 · ' + (fold.cand ? '点击展开' : '点击收起')}</span>
      </button>
      {!fold.cand && <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {(log.candidates ?? []).map(c => <div key={c.sessionId + c.name} className='skc-cand'>
          <div style={{ minWidth: 0 }}>
            <div className='skc-cand-name'>{c.name}</div>
            <div className='skc-cand-reason'>{c.reason + ' · ' + c.at}</div>
          </div>
          <div className='skc-cand-act'>
            {busy === c.sessionId + '|' + c.name
              ? <span className='skc-cand-busy'>{'成稿中…大会话可能要一两分钟'}</span>
              : <>
                <button className='skc-ok' disabled={busy !== undefined} onClick={() => void act({ op: 'approve', sessionId: c.sessionId, name: c.name })}>{'采纳入仓'}</button>
                <button disabled={busy !== undefined} onClick={() => void act({ op: 'dismiss', sessionId: c.sessionId, name: c.name })}>{'忽略'}</button>
              </>}
          </div>
        </div>)}
      </div>}
    </>}

    {log.auto !== undefined && log.auto.intervalMs > 0 && <div className='skc-empty' style={{ border: 0, padding: '0 2px', fontSize: 10.5 }}>
      {'自动沉淀运行中：每 ' + Math.round(log.auto.intervalMs / 60000) + ' 分钟扫描 · ' + (log.auto.mode === 'auto' ? 'judge 通过直接入仓' : 'judge 通过进候选队列')}
    </div>}

    <button className='skc-fold' onClick={() => toggleFold('loads')} aria-expanded={!fold.loads}>
      <span className={'skc-chev' + (fold.loads ? ' skc-chev-off' : '')}>{'▾'}</span>
      {'最近加载 · 按时间排序（' + log.statsFile + '）'}
      <span className='skc-fold-n'>{log.entries.length + ' 条 · ' + (fold.loads ? '点击展开' : '点击收起')}</span>
    </button>
    {!fold.loads && <div className='skc-feed'>
      {top.length === 0 && <div className='skc-empty' style={{ border: 0 }}>{'暂无加载记录'}</div>}
      {top.map(e => <div key={e.name} className='skc-feed-row' style={{ gridTemplateColumns: '14px minmax(0,1fr) auto' }}>
        <span className='skc-dot skc-dot-inject' />
        <span style={{ minWidth: 0 }}>
          <span className='skc-feed-name'>{e.name}</span>
          <span style={{ display: 'block', height: 3, borderRadius: 2, marginTop: 4, background: 'color-mix(in srgb, var(--dsw-alias-label-secondary) 15%, transparent)' }}>
            <span style={{ display: 'block', height: '100%', borderRadius: 2, width: Math.round(e.injectCount / maxInject * 100) + '%', background: 'linear-gradient(90deg,var(--skc-violet),var(--skc-cyan))' }} />
          </span>
        </span>
        <span style={{ textAlign: 'right' }}>
          <span className='skc-feed-name' style={{ fontSize: 13 }}>{e.injectCount}</span>
          <span className='skc-feed-text'>{' 次'}</span>
          <span className='skc-feed-time' style={{ display: 'block' }}>{e.lastInjectedAt !== '' ? timeAgo(new Date(e.lastInjectedAt).getTime()) : ''}</span>
        </span>
      </div>)}
    </div>}

    <button className='skc-fold' onClick={() => toggleFold('timeline')} aria-expanded={!fold.timeline}>
      <span className={'skc-chev' + (fold.timeline ? ' skc-chev-off' : '')}>{'▾'}</span>
      {'沉淀时间线 · 入仓 / 固化 / 注入 / 演化运行'}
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
