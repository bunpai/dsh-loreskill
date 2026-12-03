window.__ModuleLoader__.load({
  id: "dsh-loreskill",
  factory: (hostRequire) => {
    const __modules = {
    "./LoreSkillPage.tsx": function (require, module, exports) {
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.LoreSkillPage = LoreSkillPage;
const jsx_runtime_1 = require("react/jsx-runtime");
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
const react_1 = require("react");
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
].join('\n');
function timeAgo(at) {
    const d = Date.now() - at;
    if (d < 60000)
        return '刚刚';
    if (d < 3600000)
        return Math.floor(d / 60000) + ' 分钟前';
    if (d < 86400000)
        return Math.floor(d / 3600000) + ' 小时前';
    if (d < 30 * 86400000)
        return Math.floor(d / 86400000) + ' 天前';
    return new Date(at).toLocaleDateString();
}
function LoreSkillPage() {
    const [tab, setTab] = (0, react_1.useState)('repo');
    const [log, setLog] = (0, react_1.useState)();
    const [logError, setLogError] = (0, react_1.useState)();
    const [payload, setPayload] = (0, react_1.useState)();
    const [error, setError] = (0, react_1.useState)();
    const [query, setQuery] = (0, react_1.useState)('');
    const [sort, setSort] = (0, react_1.useState)('name');
    const [open, setOpen] = (0, react_1.useState)();
    const [detail, setDetail] = (0, react_1.useState)({});
    const refresh = (0, react_1.useCallback)(async () => {
        try {
            const r = await fetch('/api/dsh-loreskill?view=list');
            if (!r.ok)
                throw new Error('HTTP ' + r.status);
            setPayload(await r.json());
            setError(undefined);
        }
        catch (e) {
            setError(String(e));
        }
    }, []);
    (0, react_1.useEffect)(() => { void refresh(); }, [refresh]);
    (0, react_1.useEffect)(() => {
        const onSaved = () => { void refresh(); setLog(undefined); };
        window.addEventListener('dsh-loreskill:config-saved', onSaved);
        return () => window.removeEventListener('dsh-loreskill:config-saved', onSaved);
    }, [refresh]);
    const refreshLog = (0, react_1.useCallback)(async () => {
        try {
            const r = await fetch('/api/dsh-loreskill?view=log');
            if (!r.ok)
                throw new Error('HTTP ' + r.status);
            setLog(await r.json());
            setLogError(undefined);
        }
        catch (e) {
            setLogError(String(e));
        }
    }, []);
    (0, react_1.useEffect)(() => { if (tab === 'log' && log === undefined)
        void refreshLog(); }, [tab, log, refreshLog]);
    const toggle = (0, react_1.useCallback)(async (name) => {
        if (open === name) {
            setOpen(undefined);
            return;
        }
        setOpen(name);
        if (detail[name] === undefined) {
            setDetail(d => ({ ...d, [name]: 'loading' }));
            try {
                const r = await fetch('/api/dsh-loreskill?view=load&name=' + encodeURIComponent(name));
                if (!r.ok)
                    throw new Error('HTTP ' + r.status);
                const p = await r.json();
                setDetail(d => ({ ...d, [name]: p }));
            }
            catch (e) {
                setDetail(d => ({ ...d, [name]: String(e) }));
            }
        }
    }, [open, detail]);
    const filtered = (0, react_1.useMemo)(() => {
        const q = query.trim().toLowerCase();
        const rows = (payload?.skills ?? []).filter(s => q === '' || s.name.toLowerCase().includes(q) || s.description.toLowerCase().includes(q));
        return [...rows].sort((a, b) => sort === 'loads' ? (b.injectCount - a.injectCount) || a.name.localeCompare(b.name)
            : a.name.localeCompare(b.name));
    }, [payload, query, sort]);
    const totals = (0, react_1.useMemo)(() => {
        const skills = payload?.skills ?? [];
        return {
            n: skills.length,
            loads: skills.reduce((s, x) => s + x.injectCount, 0),
            res: skills.filter(x => x.resources.length > 0).length,
            cli: skills.filter(x => x.hasCli).length,
        };
    }, [payload]);
    return (0, jsx_runtime_1.jsxs)("div", { className: 'skc-root', children: [(0, jsx_runtime_1.jsx)("style", { children: CSS }), (0, jsx_runtime_1.jsxs)("header", { className: 'skc-hero', children: [(0, jsx_runtime_1.jsxs)("div", { children: [(0, jsx_runtime_1.jsx)("div", { className: 'skc-kicker', children: 'LORESKILL · 共享技能仓' }), (0, jsx_runtime_1.jsxs)("div", { className: 'skc-title-row', children: [(0, jsx_runtime_1.jsx)("h2", { children: '技能全景' }), (0, jsx_runtime_1.jsxs)("span", { className: 'skc-beacon', "aria-hidden": 'true', children: [(0, jsx_runtime_1.jsx)("i", {}), (0, jsx_runtime_1.jsx)("i", {}), (0, jsx_runtime_1.jsx)("i", {})] })] }), (0, jsx_runtime_1.jsxs)("p", { className: 'skc-sub', children: [(0, jsx_runtime_1.jsx)("code", { children: payload?.repoDir ?? '…' }), ' · 检索 ' + (payload?.retrieval ?? '…')] })] }), (0, jsx_runtime_1.jsxs)("dl", { className: 'skc-stats', children: [(0, jsx_runtime_1.jsxs)("div", { className: 'skc-stat', children: [(0, jsx_runtime_1.jsx)("dt", { children: '技能数' }), (0, jsx_runtime_1.jsx)("dd", { children: totals.n })] }), (0, jsx_runtime_1.jsxs)("div", { className: 'skc-stat skc-stat-accent', children: [(0, jsx_runtime_1.jsx)("dt", { children: '累计加载' }), (0, jsx_runtime_1.jsx)("dd", { children: totals.loads })] }), (0, jsx_runtime_1.jsxs)("div", { className: 'skc-stat', children: [(0, jsx_runtime_1.jsx)("dt", { children: '已固化 CLI' }), (0, jsx_runtime_1.jsx)("dd", { children: totals.cli })] }), (0, jsx_runtime_1.jsxs)("div", { className: 'skc-stat', children: [(0, jsx_runtime_1.jsx)("dt", { children: '显示中' }), (0, jsx_runtime_1.jsx)("dd", { children: filtered.length })] })] })] }), (0, jsx_runtime_1.jsxs)("div", { className: 'skc-toolbar', children: [(0, jsx_runtime_1.jsxs)("div", { className: 'skc-tabs', children: [(0, jsx_runtime_1.jsx)("button", { className: 'skc-tab' + (tab === 'repo' ? ' skc-tab-on' : ''), onClick: () => setTab('repo'), children: '技能仓' }), (0, jsx_runtime_1.jsx)("button", { className: 'skc-tab' + (tab === 'log' ? ' skc-tab-on' : ''), onClick: () => setTab('log'), children: '沉淀日志' })] }), tab === 'repo' && (0, jsx_runtime_1.jsx)("input", { className: 'skc-search', placeholder: '\u8FC7\u6EE4\u6280\u80FD\u540D\u6216\u63CF\u8FF0\u2026', value: query, onChange: e => setQuery(e.target.value) }), tab === 'repo' && (0, jsx_runtime_1.jsx)("button", { className: 'skc-chip' + (sort === 'name' ? ' skc-chip-on' : ''), onClick: () => setSort('name'), children: '按名称' }), tab === 'repo' && (0, jsx_runtime_1.jsx)("button", { className: 'skc-chip' + (sort === 'loads' ? ' skc-chip-on' : ''), onClick: () => setSort('loads'), children: '按加载' }), (0, jsx_runtime_1.jsx)("button", { className: 'skc-refresh', onClick: () => { if (tab === 'repo')
                            void refresh();
                        else
                            void refreshLog(); }, children: '刷新' }), tab === 'repo' && (0, jsx_runtime_1.jsx)("span", { className: 'skc-count', children: filtered.length + ' / ' + totals.n })] }), tab === 'repo' && error !== undefined && (0, jsx_runtime_1.jsx)("div", { className: 'skc-error', children: '拉取失败：' + error }), tab === 'repo' && (payload?.projection?.conflicts.length ?? 0) > 0 && (0, jsx_runtime_1.jsxs)("div", { className: 'skc-warn', children: ['⚠ 原生投影冲突 ' + payload.projection.conflicts.length + ' 项（未覆盖用户文件）：', payload.projection.conflicts.map((c, i) => (0, jsx_runtime_1.jsxs)("div", { className: 'skc-warn-line', children: [(0, jsx_runtime_1.jsx)("code", { children: c.skill }), ' — ' + c.reason] }, i))] }), tab === 'log' && logError !== undefined && (0, jsx_runtime_1.jsx)("div", { className: 'skc-error', children: '日志拉取失败：' + logError }), tab === 'repo' && (0, jsx_runtime_1.jsxs)("div", { className: 'skc-list', children: [filtered.map(s => {
                        const hue = s.injectCount > 0 ? 'var(--skc-cyan)' : 'var(--skc-violet)';
                        const d = detail[s.name];
                        const body = typeof d === 'object' && d !== null ? d.body : undefined;
                        return (0, jsx_runtime_1.jsxs)("div", { className: 'skc-item' + (open === s.name ? ' skc-item-on' : ''), style: { ['--skc-hue']: hue }, onClick: () => void toggle(s.name), role: 'button', tabIndex: 0, onKeyDown: e => { if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                void toggle(s.name);
                            } }, children: [(0, jsx_runtime_1.jsxs)("div", { className: 'skc-item-head', children: [(0, jsx_runtime_1.jsx)("span", { className: 'skc-name', children: s.name }), (0, jsx_runtime_1.jsxs)("span", { style: { display: 'inline-flex', alignItems: 'center', gap: 6 }, children: [s.hasCli && (0, jsx_runtime_1.jsx)("span", { className: 'skc-badge-cli', title: s.cliCmd ?? 'scripts/cli.py', children: '⚡ CLI' }), s.scope === 'workspace' && (0, jsx_runtime_1.jsx)("span", { className: 'skc-badge-ws', title: s.workspace ?? '', children: '◈ 工作区' }), s.status !== undefined && s.status !== '' && (0, jsx_runtime_1.jsx)("span", { className: 'skc-badge-status', children: s.status }), (0, jsx_runtime_1.jsxs)("span", { className: 'skc-loads', children: [(0, jsx_runtime_1.jsx)("b", { children: s.injectCount }), (0, jsx_runtime_1.jsx)("span", { children: '次加载' })] })] })] }), s.description !== '' && (0, jsx_runtime_1.jsx)("p", { className: 'skc-desc', children: s.description }), s.resources.length > 0 && (0, jsx_runtime_1.jsx)("div", { className: 'skc-tags', children: s.resources.map(r => (0, jsx_runtime_1.jsx)("span", { className: 'skc-tag', children: r }, r)) }), open === s.name && (0, jsx_runtime_1.jsxs)("div", { className: 'skc-detail', onClick: e => e.stopPropagation(), children: [d === 'loading' && (0, jsx_runtime_1.jsx)("p", { className: 'skc-detail-loading', children: '加载正文…' }), typeof d === 'string' && d !== 'loading' && (0, jsx_runtime_1.jsx)("p", { className: 'skc-detail-loading', children: '失败：' + d }), typeof d === 'object' && d !== null && d.cliCmd !== undefined && (0, jsx_runtime_1.jsx)("p", { className: 'skc-cmd', children: '$ ' + d.cliCmd + ' --help' }), body !== undefined && (0, jsx_runtime_1.jsx)("pre", { className: 'skc-detail-pre', children: body.slice(0, 4000) + (body.length > 4000 ? '\n… (截断)' : '') })] })] }, s.name);
                    }), payload !== undefined && filtered.length === 0 && (0, jsx_runtime_1.jsx)("div", { className: 'skc-empty', children: query !== '' ? '没有匹配的技能' : '共享仓为空 —— 检查 repoDir 指向' })] }), tab === 'log' && log !== undefined && (0, jsx_runtime_1.jsx)(LogView, { log: log }), tab === 'log' && log === undefined && logError === undefined && (0, jsx_runtime_1.jsx)("div", { className: 'skc-empty', children: '加载日志…' })] });
}
const DOT = { inject: 'skc-dot-inject', cli: 'skc-dot-cli', skill: 'skc-dot-skill', evolve: 'skc-dot-evolve' };
function LogView({ log }) {
    const [fold, setFold] = (0, react_1.useState)({});
    const toggleFold = (k) => setFold(f => ({ ...f, [k]: !f[k] }));
    const top = log.entries.slice(0, 8);
    const maxInject = Math.max(1, ...top.map(e => e.injectCount));
    return (0, jsx_runtime_1.jsxs)(jsx_runtime_1.Fragment, { children: [(0, jsx_runtime_1.jsxs)("dl", { className: 'skc-stats', style: { gridTemplateColumns: 'repeat(5,minmax(0,1fr))' }, children: [(0, jsx_runtime_1.jsxs)("div", { className: 'skc-stat', children: [(0, jsx_runtime_1.jsx)("dt", { children: '会话输入' }), (0, jsx_runtime_1.jsx)("dd", { children: log.sessions })] }), (0, jsx_runtime_1.jsxs)("div", { className: 'skc-stat skc-stat-accent', children: [(0, jsx_runtime_1.jsx)("dt", { children: '累计加载' }), (0, jsx_runtime_1.jsx)("dd", { children: log.totalInjections })] }), (0, jsx_runtime_1.jsxs)("div", { className: 'skc-stat', children: [(0, jsx_runtime_1.jsx)("dt", { children: '有加载记录' }), (0, jsx_runtime_1.jsx)("dd", { children: log.entries.length })] }), (0, jsx_runtime_1.jsxs)("div", { className: 'skc-stat', title: '注入后 15 分钟内 load 视为转化；skips 为无工具子代理跳过数', children: [(0, jsx_runtime_1.jsx)("dt", { children: '召回转化' }), (0, jsx_runtime_1.jsx)("dd", { children: log.recall === undefined ? '—' : log.recall.converts + '/' + log.recall.injects + (log.recall.injects > 0 ? ' (' + Math.round(log.recall.rate * 100) + '%)' : '') })] }), (0, jsx_runtime_1.jsxs)("div", { className: 'skc-stat', children: [(0, jsx_runtime_1.jsx)("dt", { children: '已固化 CLI' }), (0, jsx_runtime_1.jsx)("dd", { children: log.cliCount + ' / ' + log.skills })] })] }), (0, jsx_runtime_1.jsxs)("button", { className: 'skc-fold', onClick: () => toggleFold('loads'), "aria-expanded": !fold.loads, children: [(0, jsx_runtime_1.jsx)("span", { className: 'skc-chev' + (fold.loads ? ' skc-chev-off' : ''), children: '▾' }), '最近加载 · 按时间排序（' + log.statsFile + '）', (0, jsx_runtime_1.jsx)("span", { className: 'skc-fold-n', children: log.entries.length + ' 条 · ' + (fold.loads ? '点击展开' : '点击收起') })] }), !fold.loads && (0, jsx_runtime_1.jsxs)("div", { className: 'skc-feed', children: [top.length === 0 && (0, jsx_runtime_1.jsx)("div", { className: 'skc-empty', style: { border: 0 }, children: '暂无加载记录' }), top.map(e => (0, jsx_runtime_1.jsxs)("div", { className: 'skc-feed-row', style: { gridTemplateColumns: '14px minmax(0,1fr) auto' }, children: [(0, jsx_runtime_1.jsx)("span", { className: 'skc-dot skc-dot-inject' }), (0, jsx_runtime_1.jsxs)("span", { style: { minWidth: 0 }, children: [(0, jsx_runtime_1.jsx)("span", { className: 'skc-feed-name', children: e.name }), (0, jsx_runtime_1.jsx)("span", { style: { display: 'block', height: 3, borderRadius: 2, marginTop: 4, background: 'color-mix(in srgb, var(--dsw-alias-label-secondary) 15%, transparent)' }, children: (0, jsx_runtime_1.jsx)("span", { style: { display: 'block', height: '100%', borderRadius: 2, width: Math.round(e.injectCount / maxInject * 100) + '%', background: 'linear-gradient(90deg,var(--skc-violet),var(--skc-cyan))' } }) })] }), (0, jsx_runtime_1.jsxs)("span", { style: { textAlign: 'right' }, children: [(0, jsx_runtime_1.jsx)("span", { className: 'skc-feed-name', style: { fontSize: 13 }, children: e.injectCount }), (0, jsx_runtime_1.jsx)("span", { className: 'skc-feed-text', children: ' 次' }), (0, jsx_runtime_1.jsx)("span", { className: 'skc-feed-time', style: { display: 'block' }, children: e.lastInjectedAt !== '' ? timeAgo(new Date(e.lastInjectedAt).getTime()) : '' })] })] }, e.name))] }), (0, jsx_runtime_1.jsxs)("button", { className: 'skc-fold', onClick: () => toggleFold('timeline'), "aria-expanded": !fold.timeline, children: [(0, jsx_runtime_1.jsx)("span", { className: 'skc-chev' + (fold.timeline ? ' skc-chev-off' : ''), children: '▾' }), '沉淀时间线 · 入仓 / 固化 / 注入 / 演化运行', (0, jsx_runtime_1.jsx)("span", { className: 'skc-fold-n', children: log.timeline.length + ' 条 · ' + (fold.timeline ? '点击展开' : '点击收起') })] }), !fold.timeline && (0, jsx_runtime_1.jsxs)("div", { className: 'skc-feed', children: [log.timeline.length === 0 && (0, jsx_runtime_1.jsx)("div", { className: 'skc-empty', style: { border: 0 }, children: '暂无事件' }), log.timeline.map((t, i) => (0, jsx_runtime_1.jsxs)("div", { className: 'skc-feed-row', children: [(0, jsx_runtime_1.jsx)("span", { className: 'skc-dot ' + (DOT[t.type] ?? 'skc-dot-skill') }), (0, jsx_runtime_1.jsxs)("span", { style: { minWidth: 0 }, children: [t.name !== undefined && (0, jsx_runtime_1.jsx)("span", { className: 'skc-feed-name', children: t.name }), (0, jsx_runtime_1.jsx)("span", { className: 'skc-feed-text', children: t.text })] }), (0, jsx_runtime_1.jsx)("span", { className: 'skc-feed-time', children: timeAgo(t.at) })] }, i))] })] });
}

    },
    "./LoreSkillSettings.tsx": function (require, module, exports) {
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.LoreSkillSettings = LoreSkillSettings;
const jsx_runtime_1 = require("react/jsx-runtime");
/**
 * LoreSkillSettings —— 设置卡片（settings.section）。
 *
 * 数据通道：host 半 /api/dsh-loreskill——
 *   GET  ?view=settings → { config（生效值）, user（用户层）, locked（组合层锁）, file }
 *   POST {config}       → 白名单校验 → 写用户层 → 活应用（repo.configure 换根）
 * 文案原则：白话标题 + 一行效果说明 + 单位/默认值标注；embedding 字段仅在
 * retrieval 三选一（localembedding 默认/embedding 远端/bm25 纯词汇），模式字段条件展开。
 */
const react_1 = require("react");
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
].join('\n');
function Name({ title, k }) {
    return (0, jsx_runtime_1.jsxs)("div", { className: 'sc-name', children: [title, (0, jsx_runtime_1.jsx)("code", { children: k })] });
}
function Hint({ children }) {
    if (children === undefined)
        return null;
    return (0, jsx_runtime_1.jsx)("div", { className: 'sc-hint', children: children });
}
function Txt({ title, k, hint, placeholder, locked, draft, set }) {
    return (0, jsx_runtime_1.jsxs)("div", { className: 'sc-row', children: [(0, jsx_runtime_1.jsx)(Name, { title: title, k: k }), (0, jsx_runtime_1.jsxs)("div", { className: 'sc-field', children: [(0, jsx_runtime_1.jsx)("input", { type: 'text', value: String(draft[k] ?? ''), placeholder: placeholder, disabled: locked, onChange: e => set(k, e.target.value) }), (0, jsx_runtime_1.jsx)(Hint, { children: hint })] })] });
}
function Num({ title, k, hint, unit, locked, draft, set }) {
    return (0, jsx_runtime_1.jsxs)("div", { className: 'sc-row', children: [(0, jsx_runtime_1.jsx)(Name, { title: title, k: k }), (0, jsx_runtime_1.jsxs)("div", { className: 'sc-field', children: [(0, jsx_runtime_1.jsxs)("span", { children: [(0, jsx_runtime_1.jsx)("input", { type: 'number', value: String(draft[k] ?? ''), disabled: locked, onChange: e => set(k, Number(e.target.value)) }), unit !== undefined && (0, jsx_runtime_1.jsx)("span", { className: 'sc-unit', children: unit })] }), (0, jsx_runtime_1.jsx)(Hint, { children: hint })] })] });
}
function Chk({ title, k, hint, locked, draft, set }) {
    return (0, jsx_runtime_1.jsxs)("div", { className: 'sc-row', children: [(0, jsx_runtime_1.jsx)(Name, { title: title, k: k }), (0, jsx_runtime_1.jsxs)("div", { className: 'sc-field', children: [(0, jsx_runtime_1.jsxs)("label", { style: { display: 'inline-flex', alignItems: 'center', gap: 7, cursor: 'pointer', fontSize: 13, color: 'var(--dsw-alias-label-primary)' }, children: [(0, jsx_runtime_1.jsx)("input", { type: 'checkbox', checked: Boolean(draft[k]), disabled: locked, onChange: e => set(k, e.target.checked) }), Boolean(draft[k]) ? '开' : '关'] }), (0, jsx_runtime_1.jsx)(Hint, { children: hint })] })] });
}
function LoreSkillSettings() {
    const [payload, setPayload] = (0, react_1.useState)();
    const [draft, setDraft] = (0, react_1.useState)();
    const [error, setError] = (0, react_1.useState)();
    const [notice, setNotice] = (0, react_1.useState)();
    const [saving, setSaving] = (0, react_1.useState)(false);
    (0, react_1.useEffect)(() => {
        void (async () => {
            try {
                const r = await fetch('/api/dsh-loreskill?view=settings');
                if (!r.ok)
                    throw new Error('HTTP ' + r.status);
                const p = await r.json();
                setPayload(p);
                setDraft({ ...p.config });
            }
            catch (e) {
                setError(String(e));
            }
        })();
    }, []);
    const locked = new Set(payload?.locked ?? []);
    const set = (k, v) => setDraft(d => ({ ...d, [k]: v }));
    const copyDiag = async () => {
        // 复制诊断包到剪贴板：他机排障时用户一键发给开发者。内容无密钥无会话内容。
        setNotice(undefined);
        try {
            const r = await fetch('/api/dsh-loreskill?view=diag');
            if (!r.ok)
                throw new Error('HTTP ' + r.status);
            const text = JSON.stringify(await r.json(), null, 2);
            try {
                await navigator.clipboard.writeText(text);
            }
            catch {
                const ta = document.createElement('textarea');
                ta.value = text;
                document.body.appendChild(ta);
                ta.select();
                document.execCommand('copy');
                ta.remove();
            }
            setNotice('诊断信息已复制到剪贴板（' + text.length + ' 字符）');
        }
        catch (e) {
            setError('诊断信息获取失败：' + String(e));
        }
    };
    const save = async () => {
        setSaving(true);
        setNotice(undefined);
        setError(undefined);
        try {
            const r = await fetch('/api/dsh-loreskill', {
                method: 'POST', headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ config: draft }),
            });
            const body = await r.json();
            if (!r.ok || body.ok !== true)
                throw new Error(body.error ?? 'HTTP ' + r.status);
            setDraft({ ...body.config });
            setNotice('已保存' + ((body.ignored ?? []).length > 0 ? '（忽略：' + (body.ignored ?? []).join('、') + '）' : ''));
            window.dispatchEvent(new CustomEvent('dsh-loreskill:config-saved'));
        }
        catch (e) {
            setError(String(e));
        }
        setSaving(false);
    };
    if (error !== undefined && payload === undefined)
        return (0, jsx_runtime_1.jsxs)("section", { className: 'sc-settings', children: [(0, jsx_runtime_1.jsx)("style", { children: styles }), (0, jsx_runtime_1.jsx)("h2", { children: "LoreSkill" }), (0, jsx_runtime_1.jsx)("p", { role: 'alert', children: '无法读取设置：' + error })] });
    if (payload === undefined || draft === undefined)
        return (0, jsx_runtime_1.jsxs)("section", { className: 'sc-settings', children: [(0, jsx_runtime_1.jsx)("style", { children: styles }), (0, jsx_runtime_1.jsx)("h2", { children: "LoreSkill" }), (0, jsx_runtime_1.jsx)("p", { children: "\u52A0\u8F7D\u4E2D\u2026" })] });
    const d = draft;
    const retrieval = String(d.retrieval ?? 'localembedding');
    return (0, jsx_runtime_1.jsxs)("section", { className: 'sc-settings', children: [(0, jsx_runtime_1.jsx)("style", { children: styles }), (0, jsx_runtime_1.jsx)("h2", { children: "LoreSkill" }), (0, jsx_runtime_1.jsx)("p", { children: "\u628A LoreSkill \u5171\u4EAB\u6280\u80FD\u4ED3\u63A5\u8FDB DSH\uFF1A\u4E3B agent \u7528 loreskill \u5DE5\u5177\u6309\u9700\u68C0\u7D22/\u52A0\u8F7D\u6280\u80FD\uFF0C\u52A0\u8F7D\u6B21\u6570\u56DE\u5199\u9065\u6D4B\uFF0C\u4F1A\u8BDD\u53EF\u6C89\u6DC0\u4E3A\u65B0\u6280\u80FD\u5E76\u56FA\u5316\u6210 CLI\u3002" }), (0, jsx_runtime_1.jsxs)("div", { className: 'sc-card', children: [(0, jsx_runtime_1.jsxs)("fieldset", { children: [(0, jsx_runtime_1.jsx)("legend", { children: "\u6280\u80FD\u4ED3" }), (0, jsx_runtime_1.jsx)("p", { className: 'sc-legendsub', children: "\u5171\u4EAB\u4ED3\u7684\u4F4D\u7F6E\u4E0E\u52A0\u8F7D\u53E3\u5F84\u3002\u8DEF\u5F84\u652F\u6301 ~ \u5C55\u5F00\u3002" }), (0, jsx_runtime_1.jsx)(Chk, { title: '\u542F\u7528 loreskill \u5DE5\u5177', k: 'enabled', locked: locked.has('enabled'), draft: d, set: set, hint: '\u5173\u95ED\u540E agent \u4E0D\u518D\u770B\u5230 loreskill \u5DE5\u5177\uFF08\u672C\u9762\u677F\u4E0E API \u4E0D\u53D7\u5F71\u54CD\uFF09\u3002' }), (0, jsx_runtime_1.jsx)(Txt, { title: '\u5171\u4EAB\u6280\u80FD\u4ED3\u76EE\u5F55', k: 'repoDir', locked: locked.has('repoDir'), draft: d, set: set, placeholder: '~/.skillclaw/local-share/default/skills', hint: 'LoreSkill \u5171\u4EAB\u4ED3\u7684 skills \u76EE\u5F55\uFF0C\u6BCF\u4E2A\u5B50\u76EE\u5F55\u662F\u4E00\u4E2A\u6280\u80FD\uFF08\u542B SKILL.md\uFF09\u3002' }), (0, jsx_runtime_1.jsx)(Txt, { title: '\u52A0\u8F7D\u9065\u6D4B\u6587\u4EF6', k: 'statsFile', locked: locked.has('statsFile'), draft: d, set: set, placeholder: '~/.hermes/skills/skill_stats.json', hint: 'skill_stats.json \u8DEF\u5F84\uFF1Aload \u4E00\u6B21 inject_count +1\uFF0CLoreSkill skills push/pull \u5171\u7528\u6B64\u6587\u4EF6\u3002' }), (0, jsx_runtime_1.jsx)(Num, { title: '\u641C\u7D22\u9ED8\u8BA4\u8FD4\u56DE\u6761\u6570', k: 'topK', unit: '\u6761', locked: locked.has('topK'), draft: d, set: set, hint: 'agent \u8C03 loreskill search \u4E14\u4E0D\u6307\u5B9A k \u65F6\u8FD4\u56DE\u7684\u6761\u6570\uFF08\u9ED8\u8BA4 5\uFF09\u3002' }), (0, jsx_runtime_1.jsx)(Num, { title: '\u6280\u80FD\u6B63\u6587\u4E0A\u9650', k: 'maxBodyChars', unit: '\u5B57\u7B26', locked: locked.has('maxBodyChars'), draft: d, set: set, hint: 'load \u8FD4\u56DE\u7684 SKILL.md \u6B63\u6587\u622A\u65AD\u957F\u5EA6\uFF0C\u9632\u6B62\u8D85\u957F\u6B63\u6587\u7206\u4E0A\u4E0B\u6587\uFF08\u9ED8\u8BA4 12000\uFF0C0 = \u4E0D\u622A\u65AD\uFF09\u3002' }), (0, jsx_runtime_1.jsx)(Num, { title: '\u4ED3\u76EE\u5F55\u91CD\u626B\u95F4\u9694', k: 'rescanIntervalMs', unit: '\u6BEB\u79D2', locked: locked.has('rescanIntervalMs'), draft: d, set: set, hint: '\u6280\u80FD\u6E05\u5355\u7F13\u5B58\u65F6\u95F4\uFF1B\u65B0\u589E/\u5220\u9664\u6280\u80FD\u6700\u591A\u5EF6\u8FDF\u8BE5\u65F6\u957F\u88AB\u770B\u5230\uFF08\u9ED8\u8BA4 10000\uFF09\u3002' }), (0, jsx_runtime_1.jsx)(Chk, { title: '\u6295\u5F71\u5230\u539F\u751F\u6280\u80FD\u76EE\u5F55', hint: '\u628A\u4ED3\u91CC\u7684\u6280\u80FD\u590D\u5236\u5230 DSH \u539F\u751F\u6280\u80FD\u76EE\u5F55\uFF08\u5168\u5C40\u6280\u80FD\u8FDB\u7CFB\u7EDF\u7EA7\u76EE\u5F55\uFF0C\u5DE5\u4F5C\u533A\u6280\u80FD\u8FDB\u9879\u76EE\u7EA7\u76EE\u5F55\uFF09\u2014\u2014\u539F\u751F\u76EE\u5F55\u91CC\u7684\u6280\u80FD\u65E0\u9700\u53EC\u56DE\u5373\u53EF\u88AB\u6A21\u578B\u81EA\u9009\u52A0\u8F7D\uFF1B\u6E05\u5355\u4FDD\u62A4\uFF1A\u7528\u6237\u624B\u5199/\u624B\u5DE5\u6539\u8FC7\u7684\u6587\u4EF6\u7EDD\u4E0D\u8986\u76D6', k: 'projectNative', locked: locked.has('projectNative'), draft: d, set: set }), (0, jsx_runtime_1.jsx)(Chk, { title: '\u6295\u5F71\u5DE5\u4F5C\u533A\u7EA7\u6280\u80FD', hint: 'scope=workspace \u7684\u6280\u80FD\u5199\u5165\u9879\u76EE\u76EE\u5F55 .dsh/skills\uFF08\u8FDB\u5165\u9879\u76EE\u76EE\u5F55\u624D\u53EF\u89C1\uFF09\uFF1B\u5173\u95ED\u5219\u5DE5\u4F5C\u533A\u6280\u80FD\u4E0D\u6295\u5F71', k: 'projectWorkspace', locked: locked.has('projectWorkspace'), draft: d, set: set }), (0, jsx_runtime_1.jsx)(Chk, { title: '\u6C89\u6DC0\u540E\u81EA\u52A8 git \u63D0\u4EA4', k: 'gitCommit', locked: locked.has('gitCommit'), draft: d, set: set, hint: '\u4ED3\u5728 git \u4ED3\u5E93\u5185\u65F6\uFF08\u5411\u4E0A \u22643 \u5C42\uFF09\uFF0Csave/distill/crystallize/scope \u5199\u76D8\u540E\u81EA\u52A8\u672C\u5730 commit \u8BE5\u6280\u80FD\u76EE\u5F55\uFF1B\u53EA commit \u4E0D push\uFF0C\u4E0D\u5728\u4ED3\u5185\u9759\u9ED8\u8DF3\u8FC7\u3002' }), (0, jsx_runtime_1.jsx)(Num, { title: '\u63D0\u793A\u8BCD\u7D22\u5F15\u6761\u6570', k: 'promptIndexMaxSkills', unit: '\u6761', locked: locked.has('promptIndexMaxSkills'), draft: d, set: set, hint: 'system prompt \u91CC\u6700\u591A\u5217\u51FA\u591A\u5C11\u4E2A\u6280\u80FD\u7684\u540D\u5B57+\u7B80\u4ECB\uFF08\u9ED8\u8BA4 15\uFF0C0 = \u4E0D\u6CE8\u5165\uFF09\u3002\u8FD9\u662F\u6280\u80FD\u53EC\u56DE\u7684\u5173\u952E\uFF1A\u6A21\u578B\u770B\u5F97\u89C1\u624D\u4F1A\u7528\uFF1B\u4ED3\u5927\u65F6\u591A\u4F59\u6761\u76EE\u9760 search \u8865\u3002' })] }), (0, jsx_runtime_1.jsxs)("fieldset", { children: [(0, jsx_runtime_1.jsx)("legend", { children: "\u68C0\u7D22" }), (0, jsx_runtime_1.jsx)("p", { className: 'sc-legendsub', children: "\u9009\u5B9A\u4E00\u4E2A\u8BED\u4E49\u5F15\u64CE\uFF0C\u7EDF\u4E00\u5582\u9971 search \u6392\u5E8F / \u788E\u7247\u67E5\u91CD / \u4E3B\u52A8\u53EC\u56DE\u515C\u5E95\u2014\u2014\u4E0D\u7528\u5206\u522B\u914D\u7F6E\u3002" }), (0, jsx_runtime_1.jsxs)("div", { className: 'sc-row', children: [(0, jsx_runtime_1.jsx)(Name, { title: '\u68C0\u7D22\u6A21\u5F0F', k: 'retrieval' }), (0, jsx_runtime_1.jsxs)("div", { className: 'sc-field', children: [(0, jsx_runtime_1.jsxs)("select", { value: retrieval, disabled: locked.has('retrieval'), onChange: e => set('retrieval', e.target.value), children: [(0, jsx_runtime_1.jsx)("option", { value: 'localembedding', children: 'localembedding（默认）— 内置向量引擎，零配置离线可用' }), (0, jsx_runtime_1.jsx)("option", { value: 'embedding', children: 'embedding — 自配远端向量服务（omlx 等，可用更大模型）' }), (0, jsx_runtime_1.jsx)("option", { value: 'bm25', children: 'bm25 — 纯词汇匹配，关闭全部语义能力' })] }), (0, jsx_runtime_1.jsx)(Hint, { children: '内置引擎已打包进插件（bge-small-zh 中文优化 24MB，热推理约 2ms）；远端模式需要 OpenAI 兼容 /v1/embeddings 端点。引擎不可用时自动回落 bm25。' })] })] }), (0, jsx_runtime_1.jsx)(Chk, { title: '\u6B63\u6587\u53C2\u4E0E\u68C0\u7D22', k: 'includeBodyInSearch', locked: locked.has('includeBodyInSearch'), draft: d, set: set, hint: '\u641C\u7D22\u65F6 SKILL.md \u6B63\u6587\u4E5F\u8BA1\u5165\u6253\u5206\uFF1B\u5173\u6389\u53EA\u770B\u540D\u79F0+\u63CF\u8FF0\uFF0C\u66F4\u5FEB\u4F46\u53EC\u56DE\u7A84\u3002' }), retrieval === 'embedding' && (0, jsx_runtime_1.jsxs)(jsx_runtime_1.Fragment, { children: [(0, jsx_runtime_1.jsx)(Txt, { title: '\u5411\u91CF\u670D\u52A1\u5730\u5740', k: 'embeddingBaseURL', locked: locked.has('embeddingBaseURL'), draft: d, set: set, placeholder: 'http://127.0.0.1:8999/v1 \u6216 https://api.xxx.com/v1', hint: 'OpenAI \u517C\u5BB9 /v1 \u6839\u5730\u5740\uFF08\u672C\u5730\u6216\u8FDC\u7AEF\u90FD\u884C\uFF09\uFF0C\u5185\u90E8\u4F1A\u8BF7\u6C42 /embeddings\u3002' }), (0, jsx_runtime_1.jsx)(Txt, { title: '\u5411\u91CF\u6A21\u578B', k: 'embeddingModel', locked: locked.has('embeddingModel'), draft: d, set: set, placeholder: 'Qwen3-Embedding-0.6B-4bit-DWQ', hint: '\u670D\u52A1\u4FA7\u6CE8\u518C\u7684 embedding \u6A21\u578B\u540D\u3002' }), (0, jsx_runtime_1.jsx)(Txt, { title: 'API Key \u73AF\u5883\u53D8\u91CF', k: 'embeddingApiKeyEnv', locked: locked.has('embeddingApiKeyEnv'), draft: d, set: set, placeholder: 'OMLX_API_KEY', hint: '\u8BFB\u8FD9\u4E2A\u73AF\u5883\u53D8\u91CF\u7684\u503C\u4F5C\u4E3A Bearer key\uFF0C\u4E0D\u76F4\u63A5\u5B58\u5BC6\u94A5\u3002' })] }), retrieval === 'localembedding' && (0, jsx_runtime_1.jsxs)(jsx_runtime_1.Fragment, { children: [(0, jsx_runtime_1.jsx)(Txt, { title: '\u672C\u5730\u5411\u91CF\u6A21\u578B', k: 'localEmbeddingModel', locked: locked.has('localEmbeddingModel'), draft: d, set: set, placeholder: 'Xenova/bge-small-zh-v1.5', hint: 'transformers.js \u517C\u5BB9\u7684 feature-extraction \u6A21\u578B\uFF08HuggingFace hub id\uFF09\u3002\u9ED8\u8BA4 bge-small-zh-v1.5 \u4E2D\u6587\u4F18\u5316 2400 \u4E07\u53C2\u6570\uFF0C\u5DF2\u968F\u63D2\u4EF6\u6253\u5305\u3002' }), (0, jsx_runtime_1.jsx)(Txt, { title: '\u6A21\u578B\u4E0B\u8F7D\u955C\u50CF', k: 'localEmbeddingMirror', locked: locked.has('localEmbeddingMirror'), draft: d, set: set, placeholder: 'https://hf-mirror.com/', hint: '\u53EF\u9009\u2014\u2014\u4EC5\u5728\u81EA\u5B9A\u4E49\u6A21\u578B\u9700\u8981\u4E0B\u8F7D\u65F6\u751F\u6548\uFF08\u56FD\u5185\u76F4\u8FDE\u56F0\u96BE\u65F6\u586B https://hf-mirror.com/\uFF09\uFF0C\u7559\u7A7A\u7528\u5B98\u65B9\u6E90\u3002\u5185\u7F6E\u9ED8\u8BA4\u6A21\u578B\u65E0\u9700\u4E0B\u8F7D\u3002' })] }), retrieval !== 'bm25' && (0, jsx_runtime_1.jsxs)(jsx_runtime_1.Fragment, { children: [(0, jsx_runtime_1.jsx)(Num, { title: '\u5411\u91CF\u53EC\u56DE\u9608\u503C', k: 'localEmbeddingThreshold', unit: 'cos', locked: locked.has('localEmbeddingThreshold'), draft: d, set: set, hint: '\u8BED\u4E49\u53EC\u56DE\u7684\u7EDD\u5BF9\u5730\u677F\uFF08\u9ED8\u8BA4 0.42\uFF09\u2014\u2014\u53EA\u6740\u4F4E\u5206\u5783\u573E\uFF0C\u771F\u6B63\u533A\u5206\u76F8\u5173\u6027\u9760\u4E0B\u9762\u7684 margin \u95E8\u3002' }), (0, jsx_runtime_1.jsx)(Num, { title: '\u5411\u91CF\u53EC\u56DE margin \u95E8', k: 'recallEmbedMargin', unit: '\u0394cos', locked: locked.has('recallEmbedMargin'), draft: d, set: set, hint: '\u5019\u9009\u5206\u987B\u8D85\u51FA\u5176\u4F59\u5019\u9009\u5747\u503C\u8FD9\u4E48\u591A\u624D\u6CE8\u5165\uFF08\u9ED8\u8BA4 0.09\uFF1B\u53CC\u6A21\u578B\u5B9E\u6D4B\uFF1A\u65E0\u5173\u566A\u97F3 \u22640.079\uFF0C\u771F\u547D\u4E2D \u22650.101\uFF09\u3002\u5411\u91CF\u7A7A\u95F4\u91CC\u6700\u76F8\u8FD1\u7684\u90BB\u5C45\u6C38\u8FDC\u5B58\u5728\uFF0C\u56FA\u5B9A\u9608\u503C\u5206\u4E0D\u5F00\u771F\u5047\u2014\u2014margin \u5EA6\u91CF\u6280\u80FD\u662F\u5426\u4ECE\u5206\u5E03\u91CC\u8DF3\u51FA\u6765\u3002\u8C03\u9AD8\u66F4\u4FDD\u5B88\uFF0C\u8C03\u4F4E\u66F4\u7075\u654F\u3002' }), (0, jsx_runtime_1.jsx)(Num, { title: '\u788E\u7247\u5408\u5E76\u9608\u503C', k: 'dedupeThreshold', unit: 'cos', locked: locked.has('dedupeThreshold'), draft: d, set: set, hint: '\u6C89\u6DC0\u5165\u5E93\u524D\u4E0E\u65E2\u6709\u6280\u80FD\u7B97\u4F59\u5F26\u76F8\u4F3C\u5EA6\uFF0C\u8D85\u8FC7\u6B64\u503C\u5224\u4E3A\u540C\u4E3B\u9898\u788E\u7247\u5E76\u5408\u5E76\uFF08\u9ED8\u8BA4 0.80\uFF1B\u5B9E\u6D4B\uFF1A\u6362\u76AE\u540C\u4E3B\u9898 0.80-0.86\uFF0C\u540C\u57DF\u4E0D\u540C\u4EFB\u52A1 0.72-0.76\uFF09\u3002\u8C03\u9AD8\u66F4\u4FDD\u5B88\u5C11\u5408\u5E76\uFF0C\u8C03\u4F4E\u66F4\u6FC0\u8FDB\u3002bm25 \u6A21\u5F0F\u65E0\u8BED\u4E49\uFF0C\u7528 Jaccard \u515C\u5E95\uFF08\u5F31\uFF09\u3002' }), "}"] })] }), (0, jsx_runtime_1.jsxs)("fieldset", { children: [(0, jsx_runtime_1.jsx)("legend", { children: "\u4E3B\u52A8\u53EC\u56DE" }), (0, jsx_runtime_1.jsx)("p", { className: 'sc-legendsub', children: '不用等 agent 自己想起来搜——每条用户消息进上下文前，先在管线里做一次 BM25 检索，命中就把「该 load 哪个技能」的指针一并注入。毫秒级、无网络、误报成本几十 token。' }), (0, jsx_runtime_1.jsx)(Chk, { title: '\u542F\u7528\u4E3B\u52A8\u53EC\u56DE', k: 'recallInject', locked: locked.has('recallInject'), draft: d, set: set, hint: '\u5173\u95ED\u540E\u56DE\u5230\u7EAF\u7D22\u5F15\u62AB\u9732\u6A21\u5F0F\uFF08\u53EA\u9760 system prompt \u5217\u8868 + agent \u81EA\u89C9 search\uFF09\u3002' }), (0, jsx_runtime_1.jsx)(Num, { title: '\u53EC\u56DE\u6700\u4F4E\u5206', k: 'recallMinScore', unit: '\u5206', locked: locked.has('recallMinScore'), draft: d, set: set, hint: 'BM25 \u547D\u4E2D\u5206\u4F4E\u4E8E\u6B64\u503C\u4E0D\u6CE8\u5165\uFF08\u9ED8\u8BA4 4\uFF09\u3002\u8C03\u4F4E\u66F4\u654F\u611F\u66F4\u591A\u53EC\u56DE\uFF0C\u8C03\u9AD8\u66F4\u514B\u5236\u3002' }), (0, jsx_runtime_1.jsx)(Num, { title: '\u5355\u6B21\u53EC\u56DE\u4E0A\u9650', k: 'recallMaxSkills', unit: '\u4E2A', locked: locked.has('recallMaxSkills'), draft: d, set: set, hint: '\u4E00\u6761\u6D88\u606F\u6700\u591A\u6CE8\u5165\u51E0\u4E2A\u6280\u80FD\u6307\u9488\uFF08\u9ED8\u8BA4 2\uFF09\uFF1B\u540C\u4E00\u6280\u80FD 30 \u5206\u949F\u5185\u4E0D\u4F1A\u91CD\u590D\u53EC\u56DE\u3002' })] }), (0, jsx_runtime_1.jsxs)("fieldset", { children: [(0, jsx_runtime_1.jsx)("legend", { children: "\u6C89\u6DC0\u6A21\u578B\uFF08\u53EF\u9009\uFF09" }), (0, jsx_runtime_1.jsx)("p", { className: 'sc-legendsub', children: 'loreskill distill / 自动沉淀用的成稿模型。留空则回退读 ~/.skillclaw/config.yaml 的 llm 段；再没有则 distill 不可用（transcript + save 手动路径不受影响）。' }), (0, jsx_runtime_1.jsxs)("div", { className: 'sc-row', children: [(0, jsx_runtime_1.jsx)(Name, { title: '\u6210\u7A3F\u6A21\u578B', k: 'distillProvider + distillModel' }), (0, jsx_runtime_1.jsxs)("div", { className: 'sc-field', children: [(payload?.catalog?.groups ?? []).length > 0
                                                ? (0, jsx_runtime_1.jsxs)("select", { value: String(d.distillProvider ?? '') === '' ? '' : JSON.stringify([d.distillProvider, d.distillModel]), disabled: locked.has('distillProvider') || locked.has('distillModel'), onChange: e => {
                                                        if (e.target.value === '') {
                                                            set('distillProvider', '');
                                                            set('distillModel', '');
                                                            return;
                                                        }
                                                        const [p, m] = JSON.parse(e.target.value);
                                                        set('distillProvider', p);
                                                        set('distillModel', m);
                                                    }, children: [(0, jsx_runtime_1.jsx)("option", { value: '', children: '不配置（回退 ~/.skillclaw/config.yaml 的 llm 段）' }), (payload?.catalog?.groups ?? []).map(g => (0, jsx_runtime_1.jsx)("optgroup", { label: g.name, children: g.models.map(m => (0, jsx_runtime_1.jsx)("option", { value: JSON.stringify([g.id, m.id]), children: m.name }, m.id)) }, g.id))] })
                                                : (String(d.distillProvider ?? '') !== '' || String(d.distillModel ?? '') !== ''
                                                    ? (0, jsx_runtime_1.jsx)("input", { type: 'text', disabled: true, value: String(d.distillProvider ?? '') + '/' + String(d.distillModel ?? '') })
                                                    : (0, jsx_runtime_1.jsx)(Hint, { children: '模型目录为空：请在 DSH 模型设置里先配 provider；或回退 ~/.skillclaw/config.yaml 的 llm 段。' })), (payload?.catalog?.groups ?? []).length === 0 && (String(d.distillProvider ?? '') !== '' || String(d.distillModel ?? '') !== '') &&
                                                (0, jsx_runtime_1.jsx)(Hint, { children: '目录暂不可用，当前生效值如上所示；要换模型请先配 provider，或清空用户层回退 config.yaml。' }), (0, jsx_runtime_1.jsx)(Hint, { children: '从 DSH 已配置的模型里选（与主会话、顾问插件同一份目录），不用另配端点和 key。' })] })] })] }), (0, jsx_runtime_1.jsxs)("fieldset", { children: [(0, jsx_runtime_1.jsx)("legend", { children: "\u6C89\u6DC0\u884C\u4E3A" }), (0, jsx_runtime_1.jsx)("p", { className: 'sc-legendsub', children: '体内沉淀（beta.21 起）：agent 在会话里亲手撰写技能——亲历会话的它是最好的作者。外部自动扫描已移除。' }), (0, jsx_runtime_1.jsx)(Num, { title: '\u4F53\u5185\u53CD\u601D\u63D0\u9192\u8282\u6D41', k: 'distillReminderTurns', unit: '\u8F6E\uFF080=\u5173\u95ED\uFF09', locked: locked.has('distillReminderTurns'), draft: d, set: set, hint: '\u4E8B\u4EF6\u9A71\u52A8\uFF08beta.22 \u8D77\uFF09\uFF1A\u5DE5\u4F5C\u5B8C\u6210\u51FA\u73B0\u9A8C\u8BC1\u8BC1\u636E\u65F6\u63D0\u9192\u4E00\u6B21\uFF0C\u6B64\u503C\u53EA\u662F\u4E24\u6B21\u63D0\u9192\u7684\u6700\u5C0F\u95F4\u9694\u3002\u9ED8\u8BA4 10\u3002' }), (0, jsx_runtime_1.jsx)(Num, { title: '\u63D0\u9192\u5DE5\u4F5C\u91CF\u95E8\u69DB', k: 'distillReminderMinWork', unit: '\u6B21', locked: locked.has('distillReminderMinWork'), draft: d, set: set, hint: '\u7D2F\u8BA1\u591A\u5C11\u6B21\u6210\u529F\u6267\u884C\uFF08bash/\u7F16\u8F91/\u5199\u6587\u4EF6\u7B49\uFF09\u624D\u591F\u89E6\u53D1\u8D44\u683C\u2014\u2014\u9A8C\u8BC1\u901A\u8FC7\u7684\u8F93\u51FA\u53CC\u500D\u8BA1\u5206\u3002\u9ED8\u8BA4 3\u3002' }), (0, jsx_runtime_1.jsxs)("div", { className: 'sc-row', children: [(0, jsx_runtime_1.jsx)(Name, { title: '\u7D22\u5F15\u5BCC\u5316', k: 'enrichTriggers' }), (0, jsx_runtime_1.jsxs)("div", { className: 'sc-field', children: [(0, jsx_runtime_1.jsxs)("select", { value: String(d.enrichTriggers ?? true), disabled: locked.has('enrichTriggers'), onChange: e => set('enrichTriggers', e.target.value === 'true'), children: [(0, jsx_runtime_1.jsx)("option", { value: 'true', children: '开启 — 沉淀时生成「用户可能的说法」注入正文（推荐）' }), (0, jsx_runtime_1.jsx)("option", { value: 'false', children: '关闭 — 正文保持 agent 原文' })] }), (0, jsx_runtime_1.jsx)(Hint, { children: 'BM25 靠词汇重叠：用户说「图会动」检索不到「视觉测量」。富化让沉淀模型生成 8-12 条换皮说法写进正文，检索召回面实质扩大；零运行时成本，无 embedding 服务的机器同等受益。每次沉淀多花一次模型调用。' })] })] })] }), (0, jsx_runtime_1.jsxs)("fieldset", { children: [(0, jsx_runtime_1.jsx)("legend", { children: "\u4F1A\u8BDD\u6C89\u6DC0" }), (0, jsx_runtime_1.jsx)("p", { className: 'sc-legendsub', children: "loreskill sessions/transcript/save \u52A8\u4F5C\u8BFB\u5199\u7684\u4F4D\u7F6E\u3002" }), (0, jsx_runtime_1.jsx)(Txt, { title: '\u4F1A\u8BDD\u8BB0\u5F55\u76EE\u5F55', k: 'sessionsDir', locked: locked.has('sessionsDir'), draft: d, set: set, placeholder: '~/.dsh/sessions', hint: 'DSH \u4F1A\u8BDD jsonl \u6240\u5728\u76EE\u5F55\uFF1Btranscript \u4ECE\u8FD9\u91CC\u63D0\u53D6\u4F1A\u8BDD\u6458\u8981\u3002' }), (0, jsx_runtime_1.jsx)(Num, { title: '\u4F1A\u8BDD\u6458\u8981\u4E0A\u9650', k: 'maxTranscriptChars', unit: '\u5B57\u7B26', locked: locked.has('maxTranscriptChars'), draft: d, set: set, hint: 'transcript \u8F93\u51FA\u7684\u538B\u7F29\u6458\u8981\u957F\u5EA6\u4E0A\u9650\uFF08\u9ED8\u8BA4 16000\uFF09\u3002' }), (0, jsx_runtime_1.jsx)(Txt, { title: '\u6F14\u5316\u8FD0\u884C\u65E5\u5FD7', k: 'evolveLog', locked: locked.has('evolveLog'), draft: d, set: set, placeholder: '~/LoreSkill/evolve_history.jsonl\uFF08\u53EF\u7559\u7A7A\uFF09', hint: '\u4E0A\u6E38 SkillClaw \u6F14\u5316\u7BA1\u9053\u7684\u8FD0\u884C\u8BB0\u5F55\u6587\u4EF6\uFF1B\u914D\u4E0A\u540E\u6C89\u6DC0\u65E5\u5FD7\u9875\u7B7E\u4F1A\u663E\u793A\u300C\u6F14\u5316\u8FD0\u884C\u300D\u4E8B\u4EF6\uFF0C\u7559\u7A7A\u5219\u4E0D\u8BFB\u3002' })] }), (0, jsx_runtime_1.jsxs)("div", { className: 'sc-actions', children: [(0, jsx_runtime_1.jsx)("button", { onClick: () => void save(), disabled: saving, children: saving ? '保存中…' : '保存' }), (0, jsx_runtime_1.jsx)("button", { className: 'sc-ghost', onClick: () => void copyDiag(), children: '复制诊断信息' }), notice !== undefined && (0, jsx_runtime_1.jsx)("span", { className: 'sc-note', children: notice })] }), error !== undefined && (0, jsx_runtime_1.jsx)("p", { role: 'alert', children: error }), (0, jsx_runtime_1.jsx)("p", { className: 'sc-note', children: '用户层文件：' + (payload.file ?? '~/.dsh/loreskill/settings.json') + '（最高优先：GUI 保存的值盖过 cordis.patch.yml，patch 仅作初始值）。' })] })] });
}

    },
    "./SkillPanelIcon.tsx": function (require, module, exports) {
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SkillPanelIcon = SkillPanelIcon;
const jsx_runtime_1 = require("react/jsx-runtime");
/** 左侧栏 LoreSkill 入口图标；sidebar 持有按钮、标签与选中态。
 *  图标内联 SVG（沉积地层+结晶菱形——漏斗状层理是「沉淀/蒸馏」意象，
 *  顶部菱形是结晶出的技能），不引 @deepseek-ai/* 模块——hostRequire 静态表
 *  只保 react 系，外部包要走 dsh.client.external 声明，省一个失败面。
 */
function SkillPanelIcon({ size = 16 }) {
    return ((0, jsx_runtime_1.jsxs)("svg", { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', xmlns: 'http://www.w3.org/2000/svg', "aria-hidden": 'true', children: [(0, jsx_runtime_1.jsx)("path", { d: 'M8 1.4 10.3 3.7 8 6 5.7 3.7Z', fill: 'currentColor' }), (0, jsx_runtime_1.jsx)("rect", { x: '1.8', y: '7.4', width: '12.4', height: '1.7', rx: '.85', fill: 'currentColor', opacity: '.95' }), (0, jsx_runtime_1.jsx)("rect", { x: '3.2', y: '10.2', width: '9.6', height: '1.7', rx: '.85', fill: 'currentColor', opacity: '.72' }), (0, jsx_runtime_1.jsx)("rect", { x: '4.8', y: '13', width: '6.4', height: '1.7', rx: '.85', fill: 'currentColor', opacity: '.5' })] }));
}

    },
    "./index.ts": function (require, module, exports) {
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.inject = exports.name = void 0;
exports.apply = apply;
const LoreSkillPage_tsx_1 = require("./LoreSkillPage.tsx");
const SkillPanelIcon_tsx_1 = require("./SkillPanelIcon.tsx");
const LoreSkillSettings_tsx_1 = require("./LoreSkillSettings.tsx");
exports.name = 'dsh-loreskill/client';
exports.inject = ['slots'];
function apply(ctx) {
    ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: 'loreskill' }, LoreSkillPage_tsx_1.LoreSkillPage));
    ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({ name: 'sidebar.panellist', id: 'loreskill', order: 8, label: () => 'LoreSkill' }, SkillPanelIcon_tsx_1.SkillPanelIcon));
    ctx.slots.inject('settings.section', () => ctx.slots.register({ name: 'settings.section', id: 'dsh-loreskill', order: 60, label: () => 'LoreSkill' }, LoreSkillSettings_tsx_1.LoreSkillSettings));
}

    },
    };
    const __cache = {};
    const __req = (spec) => {
      let key = spec;
      if (spec.startsWith('./')) {
        if (__modules[spec] === undefined) {
          for (const ext of ['.ts', '.tsx']) if (__modules[spec + ext] !== undefined) { key = spec + ext; break }
        }
        if (__modules[key] === undefined) throw new Error('dsh-loreskill client: unknown module ' + spec);
        if (__cache[key] === undefined) {
          const m = { exports: {} };
          __modules[key](__req, m, m.exports);
          __cache[key] = m.exports;
        }
        return __cache[key];
      }
      return hostRequire(spec);
    };
    return __req('./index.ts');
  },
});
