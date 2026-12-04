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
 * v2.0 极简架构：加载次数/检索模式/召回转化全部退役（读侧走原生投影，
 * 统计归 dsh-context）。面板只展示写侧：仓里有什么技能、scope 分布、
 * 沉淀活动与演化时间线。
 *
 * 设计语言对齐 dsh-context（lc-* 词汇）：hero 头卡 + 渐变 accent 线 +
 * 卡片行（mono 名 + 2 行截断描述 + chip）；行级 --skc-hue：工作区技能
 * cyan、全局 violet。数据通道：host 半 /api/dsh-loreskill（?view=list|load|log）。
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
    const [rbBusy, setRbBusy] = (0, react_1.useState)();
    const [rbNotice, setRbNotice] = (0, react_1.useState)({});
    const rollback = (0, react_1.useCallback)(async (name, version) => {
        if (!window.confirm('回滚 ' + name + ' 到 v' + String(version) + ' 的内容？\n（当前版会先归档进 versions/，链不断，可再回滚回来）'))
            return;
        const key = name + '@' + String(version);
        setRbBusy(key);
        try {
            const r = await fetch('/api/dsh-loreskill', {
                method: 'POST', headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ rollback: { name, version } }),
            });
            const j = await r.json();
            setRbNotice(n => ({ ...n, [name]: (j.ok === true ? '✓ ' : '✗ ') + (j.message ?? '') }));
            if (j.ok === true) {
                // 详情缓存失效重拉 + 列表刷新（版本数变了）
                setDetail(d => { const n = { ...d }; delete n[name]; return n; });
                void refresh();
                // 重新展开拉新版本信息（body 只能消费一次）
                const rr = await fetch('/api/dsh-loreskill?view=load&name=' + encodeURIComponent(name));
                if (rr.ok) {
                    const p = await rr.json();
                    setDetail(d => ({ ...d, [name]: p }));
                }
            }
        }
        catch (e) {
            setRbNotice(n => ({ ...n, [name]: '✗ ' + String(e) }));
        }
        finally {
            setRbBusy(undefined);
        }
    }, [refresh]);
    const filtered = (0, react_1.useMemo)(() => {
        const q = query.trim().toLowerCase();
        return (payload?.skills ?? [])
            .filter(s => q === '' || s.name.toLowerCase().includes(q) || s.description.toLowerCase().includes(q))
            .sort((a, b) => a.name.localeCompare(b.name));
    }, [payload, query]);
    const totals = (0, react_1.useMemo)(() => {
        const skills = payload?.skills ?? [];
        return {
            n: skills.length,
            ws: skills.filter(x => x.scope === 'workspace').length,
            glob: skills.filter(x => x.scope !== 'workspace').length,
            cli: skills.filter(x => x.hasCli).length,
            loads: skills.reduce((acc, x) => acc + (x.loadCount ?? 0), 0),
        };
    }, [payload]);
    return (0, jsx_runtime_1.jsxs)("div", { className: 'skc-root', children: [(0, jsx_runtime_1.jsx)("style", { children: CSS }), (0, jsx_runtime_1.jsxs)("header", { className: 'skc-hero', children: [(0, jsx_runtime_1.jsxs)("div", { children: [(0, jsx_runtime_1.jsx)("div", { className: 'skc-kicker', children: 'LORESKILL · 共享技能仓' }), (0, jsx_runtime_1.jsxs)("div", { className: 'skc-title-row', children: [(0, jsx_runtime_1.jsx)("h2", { children: '技能全景' }), (0, jsx_runtime_1.jsxs)("span", { className: 'skc-beacon', "aria-hidden": 'true', children: [(0, jsx_runtime_1.jsx)("i", {}), (0, jsx_runtime_1.jsx)("i", {}), (0, jsx_runtime_1.jsx)("i", {})] })] }), (0, jsx_runtime_1.jsx)("p", { className: 'skc-sub', children: (0, jsx_runtime_1.jsx)("code", { children: payload?.repoDir ?? '…' }) })] }), (0, jsx_runtime_1.jsxs)("dl", { className: 'skc-stats', children: [(0, jsx_runtime_1.jsxs)("div", { className: 'skc-stat', children: [(0, jsx_runtime_1.jsx)("dt", { children: '技能数' }), (0, jsx_runtime_1.jsx)("dd", { children: totals.n })] }), (0, jsx_runtime_1.jsxs)("div", { className: 'skc-stat', children: [(0, jsx_runtime_1.jsx)("dt", { children: '全局' }), (0, jsx_runtime_1.jsx)("dd", { children: totals.glob })] }), (0, jsx_runtime_1.jsxs)("div", { className: 'skc-stat skc-stat-accent', children: [(0, jsx_runtime_1.jsx)("dt", { children: '工作区' }), (0, jsx_runtime_1.jsx)("dd", { children: totals.ws })] }), (0, jsx_runtime_1.jsxs)("div", { className: 'skc-stat', children: [(0, jsx_runtime_1.jsx)("dt", { children: '已固化 CLI' }), (0, jsx_runtime_1.jsx)("dd", { children: totals.cli })] }), (0, jsx_runtime_1.jsxs)("div", { className: 'skc-stat skc-stat-accent', children: [(0, jsx_runtime_1.jsx)("dt", { children: '累计加载' }), (0, jsx_runtime_1.jsx)("dd", { children: totals.loads })] })] })] }), (0, jsx_runtime_1.jsxs)("div", { className: 'skc-toolbar', children: [(0, jsx_runtime_1.jsxs)("div", { className: 'skc-tabs', children: [(0, jsx_runtime_1.jsx)("button", { className: 'skc-tab' + (tab === 'repo' ? ' skc-tab-on' : ''), onClick: () => setTab('repo'), children: '技能仓' }), (0, jsx_runtime_1.jsx)("button", { className: 'skc-tab' + (tab === 'log' ? ' skc-tab-on' : ''), onClick: () => setTab('log'), children: '沉淀日志' })] }), tab === 'repo' && (0, jsx_runtime_1.jsx)("input", { className: 'skc-search', placeholder: '\u8FC7\u6EE4\u6280\u80FD\u540D\u6216\u63CF\u8FF0\u2026', value: query, onChange: e => setQuery(e.target.value) }), (0, jsx_runtime_1.jsx)("button", { className: 'skc-refresh', onClick: () => { if (tab === 'repo')
                            void refresh();
                        else
                            void refreshLog(); }, children: '刷新' }), tab === 'repo' && (0, jsx_runtime_1.jsx)("span", { className: 'skc-count', children: filtered.length + ' / ' + totals.n })] }), tab === 'repo' && error !== undefined && (0, jsx_runtime_1.jsx)("div", { className: 'skc-error', children: '拉取失败：' + error }), tab === 'repo' && (payload?.projection?.conflicts.length ?? 0) > 0 && (0, jsx_runtime_1.jsxs)("div", { className: 'skc-warn', children: ['⚠ 原生投影冲突 ' + payload.projection.conflicts.length + ' 项（未覆盖用户文件）：', payload.projection.conflicts.map((c, i) => (0, jsx_runtime_1.jsxs)("div", { className: 'skc-warn-line', children: [(0, jsx_runtime_1.jsx)("code", { children: c.skill }), ' — ' + c.reason] }, i))] }), tab === 'log' && logError !== undefined && (0, jsx_runtime_1.jsx)("div", { className: 'skc-error', children: '日志拉取失败：' + logError }), tab === 'repo' && (0, jsx_runtime_1.jsxs)("div", { className: 'skc-list', children: [filtered.map(s => {
                        const hue = s.scope === 'workspace' ? 'var(--skc-cyan)' : 'var(--skc-violet)';
                        const d = detail[s.name];
                        const body = typeof d === 'object' && d !== null ? d.body : undefined;
                        return (0, jsx_runtime_1.jsxs)("div", { className: 'skc-item' + (open === s.name ? ' skc-item-on' : ''), style: { ['--skc-hue']: hue }, onClick: () => void toggle(s.name), role: 'button', tabIndex: 0, onKeyDown: e => { if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                void toggle(s.name);
                            } }, children: [(0, jsx_runtime_1.jsxs)("div", { className: 'skc-item-head', children: [(0, jsx_runtime_1.jsx)("span", { className: 'skc-name', children: s.name }), (0, jsx_runtime_1.jsxs)("span", { style: { display: 'inline-flex', alignItems: 'center', gap: 6 }, children: [s.hasCli && (0, jsx_runtime_1.jsx)("span", { className: 'skc-badge-cli', title: s.cliCmd ?? 'scripts/cli.py', children: '⚡ CLI' }), s.scope === 'workspace' && (0, jsx_runtime_1.jsx)("span", { className: 'skc-badge-ws', title: s.workspace ?? '', children: '◈ 工作区' }), (s.versionCount ?? 0) > 0 && (0, jsx_runtime_1.jsx)("span", { className: 'skc-badge-ver', title: 'versions/ 归档 ' + s.versionCount + ' 个历史版本——展开详情可回滚', children: 'v' + String((s.versionCount ?? 0) + 1) }), (0, jsx_runtime_1.jsx)("span", { className: 'skc-badge-load' + ((s.loadCount ?? 0) === 0 ? ' skc-badge-zero' : ''), title: '累计加载 ' + String(s.loadCount ?? 0) + ' 次（agent 调用 ' + String(s.agentLoads ?? 0) + ' + 用户直调 ' + String(s.userLoads ?? 0) + '，扫描会话日志统计）' + (s.lastLoadedAt !== undefined ? '；最近：' + s.lastLoadedAt : ''), children: '↻ ' + String(s.loadCount ?? 0) }), s.status !== undefined && s.status !== '' && (0, jsx_runtime_1.jsx)("span", { className: 'skc-badge-status', children: s.status })] })] }), s.description !== '' && (0, jsx_runtime_1.jsx)("p", { className: 'skc-desc', children: s.description }), s.resources.length > 0 && (0, jsx_runtime_1.jsx)("div", { className: 'skc-tags', children: s.resources.map(r => (0, jsx_runtime_1.jsx)("span", { className: 'skc-tag', children: r }, r)) }), open === s.name && (0, jsx_runtime_1.jsxs)("div", { className: 'skc-detail', onClick: e => e.stopPropagation(), children: ["}", d === 'loading' && (0, jsx_runtime_1.jsx)("p", { className: 'skc-detail-loading', children: '加载正文…' }), typeof d === 'string' && d !== 'loading' && (0, jsx_runtime_1.jsx)("p", { className: 'skc-detail-loading', children: '失败：' + d }), typeof d === 'object' && d !== null && d.cliCmd !== undefined && (0, jsx_runtime_1.jsx)("p", { className: 'skc-cmd', children: '$ ' + d.cliCmd + ' --help' }), typeof d === 'object' && d !== null && (d.versions ?? []).length > 0 && (0, jsx_runtime_1.jsxs)("div", { className: 'skc-vers', children: [(0, jsx_runtime_1.jsx)("div", { className: 'skc-vers-head', children: '版本 v' + String(d.currentVersion ?? 1) + '（当前）· ' + String((d.versions ?? []).length) + ' 个历史版本可回滚' }), (d.versions ?? []).map(v => (0, jsx_runtime_1.jsxs)("div", { className: 'skc-vers-row', children: [(0, jsx_runtime_1.jsx)("span", { className: 'skc-vers-v', children: 'v' + String(v.version) }), (0, jsx_runtime_1.jsx)("span", { className: 'skc-vers-preview', title: v.preview, children: v.preview || '(空)' }), (0, jsx_runtime_1.jsx)("span", { className: 'skc-vers-time', children: timeAgo(v.mtimeMs) }), (0, jsx_runtime_1.jsx)("button", { className: 'skc-vers-rb', disabled: rbBusy !== undefined, onClick: e => { e.stopPropagation(); void rollback(s.name, v.version); }, children: rbBusy === s.name + '@' + String(v.version) ? '回滚中…' : '回滚' })] }, v.version))] }), rbNotice[s.name] !== undefined && (0, jsx_runtime_1.jsx)("p", { className: 'skc-detail-loading', children: rbNotice[s.name] }), body !== undefined && (0, jsx_runtime_1.jsx)("pre", { className: 'skc-detail-pre', children: body.slice(0, 4000) + (body.length > 4000 ? '\n… (截断)' : '') })] })] }, s.name);
                    }), payload !== undefined && filtered.length === 0 && (0, jsx_runtime_1.jsx)("div", { className: 'skc-empty', children: query !== '' ? '没有匹配的技能' : '共享仓为空 —— 检查 repoDir 指向' })] }), tab === 'log' && log !== undefined && (0, jsx_runtime_1.jsx)(LogView, { log: log }), tab === 'log' && log === undefined && logError === undefined && (0, jsx_runtime_1.jsx)("div", { className: 'skc-empty', children: '加载日志…' })] });
}
const DOT = { distill: 'skc-dot-distill', cli: 'skc-dot-cli', skill: 'skc-dot-skill', evolve: 'skc-dot-evolve' };
function LogView({ log }) {
    const [fold, setFold] = (0, react_1.useState)({});
    const toggleFold = (k) => setFold(f => ({ ...f, [k]: !f[k] }));
    return (0, jsx_runtime_1.jsxs)(jsx_runtime_1.Fragment, { children: [(0, jsx_runtime_1.jsxs)("dl", { className: 'skc-stats', style: { gridTemplateColumns: 'repeat(4,minmax(0,1fr))' }, children: [(0, jsx_runtime_1.jsxs)("div", { className: 'skc-stat', children: [(0, jsx_runtime_1.jsx)("dt", { children: '会话输入' }), (0, jsx_runtime_1.jsx)("dd", { children: log.sessions })] }), (0, jsx_runtime_1.jsxs)("div", { className: 'skc-stat', children: [(0, jsx_runtime_1.jsx)("dt", { children: '技能数' }), (0, jsx_runtime_1.jsx)("dd", { children: log.skills })] }), (0, jsx_runtime_1.jsxs)("div", { className: 'skc-stat skc-stat-accent', children: [(0, jsx_runtime_1.jsx)("dt", { children: '已固化 CLI' }), (0, jsx_runtime_1.jsx)("dd", { children: log.cliCount })] }), (0, jsx_runtime_1.jsxs)("div", { className: 'skc-stat', children: [(0, jsx_runtime_1.jsx)("dt", { children: '时间线事件' }), (0, jsx_runtime_1.jsx)("dd", { children: log.timeline.length })] })] }), (0, jsx_runtime_1.jsxs)("button", { className: 'skc-fold', onClick: () => toggleFold('timeline'), "aria-expanded": !fold.timeline, children: [(0, jsx_runtime_1.jsx)("span", { className: 'skc-chev' + (fold.timeline ? ' skc-chev-off' : ''), children: '▾' }), '沉淀时间线 · 沉淀动作 / 入仓 / 固化 / 演化运行', (0, jsx_runtime_1.jsx)("span", { className: 'skc-fold-n', children: log.timeline.length + ' 条 · ' + (fold.timeline ? '点击展开' : '点击收起') })] }), !fold.timeline && (0, jsx_runtime_1.jsxs)("div", { className: 'skc-feed', children: [log.timeline.length === 0 && (0, jsx_runtime_1.jsx)("div", { className: 'skc-empty', style: { border: 0 }, children: '暂无事件' }), log.timeline.map((t, i) => (0, jsx_runtime_1.jsxs)("div", { className: 'skc-feed-row', children: [(0, jsx_runtime_1.jsx)("span", { className: 'skc-dot ' + (DOT[t.type] ?? 'skc-dot-skill') }), (0, jsx_runtime_1.jsxs)("span", { style: { minWidth: 0 }, children: [t.name !== undefined && (0, jsx_runtime_1.jsx)("span", { className: 'skc-feed-name', children: t.name }), (0, jsx_runtime_1.jsx)("span", { className: 'skc-feed-text', children: t.text })] }), (0, jsx_runtime_1.jsx)("span", { className: 'skc-feed-time', children: timeAgo(t.at) })] }, i))] })] });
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
 * 文案原则：白话标题 + 一行效果说明 + 单位/默认值标注。
 * v3.0：沉淀模型链与 embedding/碎片合并机械整体移除——成稿由会话内 agent 亲手撰写
 * （它亲历会话、看得见原生 catalog 既有技能），合并靠 save(overwrite)+delete 两步。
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
    return (0, jsx_runtime_1.jsxs)("section", { className: 'sc-settings', children: [(0, jsx_runtime_1.jsx)("style", { children: styles }), (0, jsx_runtime_1.jsx)("h2", { children: "LoreSkill" }), (0, jsx_runtime_1.jsx)("p", { children: "LoreSkill \u662F\u4F1A\u8BDD\u6C89\u6DC0\u7BA1\u7EBF\uFF1Aagent \u5728\u4F1A\u8BDD\u91CC\u4EB2\u624B\u64B0\u5199\u53EF\u590D\u7528\u7ECF\u9A8C\u5B58\u5165\u5171\u4EAB\u4ED3\uFF08git \u7248\u672C\u7BA1\u7406\uFF09\uFF0C\u4ED3\u5355\u5411\u6295\u5F71\u5230 DSH \u539F\u751F\u6280\u80FD\u76EE\u5F55\u8FDB catalog\u2014\u2014\u6A21\u578B\u539F\u751F\u9009\u7528\uFF0C\u52A0\u8F7D\u6B21\u6570\u7531\u63D2\u4EF6\u626B\u63CF\u4F1A\u8BDD\u65E5\u5FD7\u7EDF\u8BA1\uFF08agent \u8C03\u7528\u4E0E\u7528\u6237\u76F4\u8C03\u53CC\u8DEF\u5F84\uFF09\u3002" }), (0, jsx_runtime_1.jsxs)("div", { className: 'sc-card', children: [(0, jsx_runtime_1.jsxs)("fieldset", { children: [(0, jsx_runtime_1.jsx)("legend", { children: "\u6280\u80FD\u4ED3" }), (0, jsx_runtime_1.jsx)("p", { className: 'sc-legendsub', children: "\u5171\u4EAB\u4ED3\u7684\u4F4D\u7F6E\u4E0E\u52A0\u8F7D\u53E3\u5F84\u3002\u8DEF\u5F84\u652F\u6301 ~ \u5C55\u5F00\u3002" }), (0, jsx_runtime_1.jsx)(Chk, { title: '\u542F\u7528 loreskill \u5DE5\u5177', k: 'enabled', locked: locked.has('enabled'), draft: d, set: set, hint: '\u5173\u95ED\u540E agent \u4E0D\u518D\u770B\u5230 loreskill \u5DE5\u5177\uFF08\u672C\u9762\u677F\u4E0E API \u4E0D\u53D7\u5F71\u54CD\uFF09\u3002' }), (0, jsx_runtime_1.jsx)(Txt, { title: '\u5171\u4EAB\u6280\u80FD\u4ED3\u76EE\u5F55', k: 'repoDir', locked: locked.has('repoDir'), draft: d, set: set, placeholder: '~/.dsh/loreskill/repo', hint: 'LoreSkill \u5171\u4EAB\u4ED3\u7684 skills \u76EE\u5F55\uFF0C\u6BCF\u4E2A\u5B50\u76EE\u5F55\u662F\u4E00\u4E2A\u6280\u80FD\uFF08\u542B SKILL.md\uFF09\u3002' }), (0, jsx_runtime_1.jsx)(Num, { title: '\u4F1A\u8BDD\u5217\u8868\u8FD4\u56DE\u6761\u6570', k: 'topK', unit: '\u6761', locked: locked.has('topK'), draft: d, set: set, hint: 'agent \u8C03 loreskill sessions \u4E14\u4E0D\u6307\u5B9A k \u65F6\u8FD4\u56DE\u7684\u6761\u6570\uFF08\u9ED8\u8BA4 5\uFF09\u3002' }), (0, jsx_runtime_1.jsx)(Num, { title: '\u4ED3\u76EE\u5F55\u91CD\u626B\u95F4\u9694', k: 'rescanIntervalMs', unit: '\u6BEB\u79D2', locked: locked.has('rescanIntervalMs'), draft: d, set: set, hint: '\u6280\u80FD\u6E05\u5355\u7F13\u5B58\u65F6\u95F4\uFF1B\u65B0\u589E/\u5220\u9664\u6280\u80FD\u6700\u591A\u5EF6\u8FDF\u8BE5\u65F6\u957F\u88AB\u770B\u5230\uFF08\u9ED8\u8BA4 10000\uFF09\u3002' }), (0, jsx_runtime_1.jsx)(Chk, { title: '\u6295\u5F71\u5230\u539F\u751F\u6280\u80FD\u76EE\u5F55', hint: '\u628A\u4ED3\u91CC\u7684\u6280\u80FD\u590D\u5236\u5230 DSH \u539F\u751F\u6280\u80FD\u76EE\u5F55\uFF08\u5168\u5C40\u6280\u80FD\u8FDB\u7CFB\u7EDF\u7EA7\u76EE\u5F55\uFF0C\u5DE5\u4F5C\u533A\u6280\u80FD\u8FDB\u9879\u76EE\u7EA7\u76EE\u5F55\uFF09\u2014\u2014\u539F\u751F\u76EE\u5F55\u91CC\u7684\u6280\u80FD\u65E0\u9700\u53EC\u56DE\u5373\u53EF\u88AB\u6A21\u578B\u81EA\u9009\u52A0\u8F7D\uFF1B\u6E05\u5355\u4FDD\u62A4\uFF1A\u7528\u6237\u624B\u5199/\u624B\u5DE5\u6539\u8FC7\u7684\u6587\u4EF6\u7EDD\u4E0D\u8986\u76D6', k: 'projectNative', locked: locked.has('projectNative'), draft: d, set: set }), (0, jsx_runtime_1.jsx)(Chk, { title: '\u6295\u5F71\u5DE5\u4F5C\u533A\u7EA7\u6280\u80FD', hint: 'scope=workspace \u7684\u6280\u80FD\u5199\u5165\u9879\u76EE\u76EE\u5F55 .dsh/skills\uFF08\u8FDB\u5165\u9879\u76EE\u76EE\u5F55\u624D\u53EF\u89C1\uFF09\uFF1B\u5173\u95ED\u5219\u5DE5\u4F5C\u533A\u6280\u80FD\u4E0D\u6295\u5F71', k: 'projectWorkspace', locked: locked.has('projectWorkspace'), draft: d, set: set }), (0, jsx_runtime_1.jsx)(Chk, { title: '\u6C89\u6DC0\u540E\u81EA\u52A8 git \u63D0\u4EA4', k: 'gitCommit', locked: locked.has('gitCommit'), draft: d, set: set, hint: '\u4ED3\u5728 git \u4ED3\u5E93\u5185\u65F6\uFF08\u5411\u4E0A \u22643 \u5C42\uFF09\uFF0Csave/crystallize/scope/delete \u5199\u76D8\u540E\u81EA\u52A8\u672C\u5730 commit \u8BE5\u6280\u80FD\u76EE\u5F55\uFF1B\u53EA commit \u4E0D push\uFF0C\u4E0D\u5728\u4ED3\u5185\u9759\u9ED8\u8DF3\u8FC7\u3002' }), (0, jsx_runtime_1.jsx)(Chk, { title: '\u7EDF\u8BA1\u6280\u80FD\u52A0\u8F7D\u6B21\u6570', k: 'usageScanning', locked: locked.has('usageScanning'), draft: d, set: set, hint: '\u626B\u63CF\u4F1A\u8BDD\u65E5\u5FD7\u7EDF\u8BA1\u6BCF\u4E2A\u6280\u80FD\u88AB\u52A0\u8F7D\u7684\u6B21\u6570\uFF08\u9762\u677F\u7684 \u21BB \u8BA1\u6570\u6765\u6E90\uFF09\u3002\u5173\u95ED\u5219\u63D2\u4EF6\u5B8C\u5168\u4E0D\u8BFB\u4F1A\u8BDD\u65E5\u5FD7\u2014\u2014\u9690\u79C1\u654F\u611F\u573A\u666F\u7528\uFF1B\u5DF2\u6709\u7EDF\u8BA1\u51BB\u7ED3\u4E0D\u6E05\u9664\u3002' })] }), (0, jsx_runtime_1.jsxs)("fieldset", { children: [(0, jsx_runtime_1.jsx)("legend", { children: "\u6C89\u6DC0\u884C\u4E3A" }), (0, jsx_runtime_1.jsx)("p", { className: 'sc-legendsub', children: '体内沉淀：agent 在会话里亲手撰写技能——亲历会话的它是最好的作者。合并同主题碎片也交给会话 agent 的判断力（save overwrite 幸存者 + delete 被吸收者），无自动合并机械。' }), (0, jsx_runtime_1.jsx)(Num, { title: '\u4F53\u5185\u53CD\u601D\u63D0\u9192\u8282\u6D41', k: 'distillReminderTurns', unit: '\u8F6E\uFF080=\u5173\u95ED\uFF09', locked: locked.has('distillReminderTurns'), draft: d, set: set, hint: '\u4E8B\u4EF6\u9A71\u52A8\uFF1A\u5DE5\u4F5C\u5B8C\u6210\u51FA\u73B0\u9A8C\u8BC1\u8BC1\u636E\u65F6\u63D0\u9192\u4E00\u6B21\uFF0C\u6B64\u503C\u53EA\u662F\u4E24\u6B21\u63D0\u9192\u7684\u6700\u5C0F\u95F4\u9694\u3002\u9ED8\u8BA4 10\u3002' }), (0, jsx_runtime_1.jsx)(Num, { title: '\u63D0\u9192\u5DE5\u4F5C\u91CF\u95E8\u69DB', k: 'distillReminderMinWork', unit: '\u6B21', locked: locked.has('distillReminderMinWork'), draft: d, set: set, hint: '\u7D2F\u8BA1\u591A\u5C11\u6B21\u6210\u529F\u6267\u884C\uFF08bash/\u7F16\u8F91/\u5199\u6587\u4EF6\u7B49\uFF09\u624D\u591F\u89E6\u53D1\u8D44\u683C\u2014\u2014\u9A8C\u8BC1\u901A\u8FC7\u7684\u8F93\u51FA\u53CC\u500D\u8BA1\u5206\u3002\u9ED8\u8BA4 3\u3002' })] }), (0, jsx_runtime_1.jsxs)("div", { className: 'sc-actions', children: [(0, jsx_runtime_1.jsx)("button", { onClick: () => void save(), disabled: saving, children: saving ? '保存中…' : '保存' }), (0, jsx_runtime_1.jsx)("button", { className: 'sc-ghost', onClick: () => void copyDiag(), children: '复制诊断信息' }), notice !== undefined && (0, jsx_runtime_1.jsx)("span", { className: 'sc-note', children: notice })] }), error !== undefined && (0, jsx_runtime_1.jsx)("p", { role: 'alert', children: error }), (0, jsx_runtime_1.jsx)("p", { className: 'sc-note', children: '用户层文件：' + (payload.file ?? '~/.dsh/loreskill/settings.json') + '（最高优先：GUI 保存的值盖过 cordis.patch.yml，patch 仅作初始值）。' })] })] });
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
