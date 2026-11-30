/**
 * api —— /api/dsh-loreskill：面板与设置卡片（client 半）的后端数据通道（host 半）。
 *
 *   GET  ?view=list         → { repoDir, retrieval, skills: [{name,description,resources,injectCount}] }
 *   GET  ?view=load&name=X  → { name, description, body, resources }
 *   GET  ?view=settings     → { config, user, locked, file }
 *   POST {config}           → 白名单清洗 → 写用户层 → 活应用（repo.configure）
 *
 * 照 dsh-mastermind 活例：webServer 服务可能晚于 apply()，用 ctx.inject
 * 队列挂；trustedRequest 只信本机回环 + 同源请求。
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { expandHome } from './repo.js';
import { listSessions } from './session.js';
import { sanitizeUserConfig, userConfigPath, writeUserConfigSync } from './user-config.js';
import { logEvent, readLogTail } from './log.js';
function trustedRequest(req) {
    if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress ?? ''))
        return false;
    if (req.headers['sec-fetch-site'] === 'cross-site' || !req.headers.host)
        return false;
    try {
        const target = new URL('http://' + req.headers.host);
        if (!['localhost', '127.0.0.1', '[::1]'].includes(target.hostname))
            return false;
        return !req.headers.origin || new URL(req.headers.origin).host === target.host;
    }
    catch {
        return false;
    }
}
function json(res, status, body) {
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
    res.end(JSON.stringify(body));
}
async function readJson(req) {
    const ct = req.headers['content-type']?.toLowerCase() ?? '';
    if (!ct.startsWith('application/json'))
        throw new Error('JSON content type required');
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
        size += chunk.length;
        if (size > 64 * 1024)
            throw new Error('Request body exceeds 64 KiB');
        chunks.push(chunk);
    }
    const v = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (v === null || typeof v !== 'object' || Array.isArray(v))
        throw new Error('object body required');
    return v;
}
/** 读 LoreSkill skill_stats.json 全量行（schema 与上游 record_injection 一致）。文件缺失/坏 → {} */
async function statsFull(statsFile) {
    try {
        const raw = JSON.parse(await readFile(expandHome(statsFile), 'utf8'));
        const out = {};
        for (const [k, v] of Object.entries(raw)) {
            if (typeof v?.inject_count !== 'number')
                continue;
            out[k] = {
                inject: v.inject_count,
                positive: typeof v.positive_count === 'number' ? v.positive_count : 0,
                negative: typeof v.negative_count === 'number' ? v.negative_count : 0,
                neutral: typeof v.neutral_count === 'number' ? v.neutral_count : 0,
                effectiveness: typeof v.effectiveness === 'number' ? v.effectiveness : 0.5,
                lastInjectedAt: typeof v.last_injected_at === 'string' ? v.last_injected_at : '',
            };
        }
        return out;
    }
    catch {
        return {};
    }
}
/** last_injected_at "YYYY-MM-DDTHH:mm:ss" 无时区 → 本地 epoch ms */
function parseLocal(s) { const t = new Date(s).getTime(); return Number.isFinite(t) ? t : 0; }
async function modelCatalog(ctx) {
    try {
        const sc = ctx.get('sessionController');
        return await sc?.modelCatalog?.() ?? { groups: [] };
    }
    catch {
        return { groups: [] };
    }
}
/** evolve_history.jsonl 尾部 N 行 → timeline 事件（每行是一次演化运行） */
async function evolveEvents(evolveLog) {
    if (evolveLog === '')
        return [];
    try {
        const raw = await readFile(expandHome(evolveLog), 'utf8');
        const lines = raw.trim().split('\n').filter(Boolean).slice(-12);
        const out = [];
        for (const ln of lines) {
            try {
                const e = JSON.parse(ln);
                const at = new Date(String(e.timestamp ?? '')).getTime();
                if (!Number.isFinite(at))
                    continue;
                const sess = typeof e.sessions === 'number' ? e.sessions : '?';
                const evolved = typeof e.skills_evolved === 'number' ? e.skills_evolved : (typeof e.actions === 'number' ? e.actions : '?');
                const up = typeof e.uploaded_skills === 'number' ? e.uploaded_skills : undefined;
                out.push({ type: 'evolve', at, text: '演化运行：' + sess + ' 会话 → ' + evolved + ' 技能演化' + (up !== undefined ? ' / ' + up + ' 上传' : '') });
            }
            catch { /* 坏行跳过 */ }
        }
        return out;
    }
    catch {
        return [];
    }
}
/** 挂 /api/dsh-loreskill；返回 { mounted } 供诊断 */
export function wireApi(ctx, hooks) {
    let mounted = false;
    ctx.inject(['webServer'], webCtx => webCtx.effect(() => {
        const webServer = webCtx.get?.('webServer');
        if (typeof webServer?.register !== 'function')
            return undefined;
        mounted = true;
        return webServer.register({
            kind: 'exact',
            path: '/api/dsh-loreskill',
            handler: async (req, res) => {
                if (!trustedRequest(req))
                    return json(res, 403, { error: 'forbidden' });
                try {
                    const url = new URL(req.url ?? '/', 'http://localhost');
                    const view = url.searchParams.get('view');
                    if (req.method === 'GET' && view === 'list') {
                        const config = hooks.getConfig();
                        const counts = await statsFull(config.statsFile);
                        const skills = (await hooks.repo.list()).map(s => ({
                            name: s.name, description: s.description,
                            resources: s.resources, injectCount: counts[s.name]?.inject ?? 0,
                            ...(counts[s.name] !== undefined ? { effectiveness: counts[s.name].effectiveness, positive: counts[s.name].positive, negative: counts[s.name].negative } : {}),
                            ...(s.status === undefined ? {} : { status: s.status }), hasCli: s.hasCli,
                            ...(s.scope === undefined ? {} : { scope: s.scope }),
                            ...(s.workspace === undefined ? {} : { workspace: s.workspace }),
                            ...(s.hasCli ? { cliCmd: 'python3 ' + path.join(s.dir, 'scripts', 'cli.py') } : {}),
                        }));
                        return json(res, 200, { repoDir: expandHome(config.repoDir), retrieval: config.retrieval, skills });
                    }
                    if (req.method === 'GET' && view === 'log') {
                        const config = hooks.getConfig();
                        const stats = await statsFull(config.statsFile);
                        const skills = await hooks.repo.list();
                        const timeline = [];
                        for (const s of skills) {
                            timeline.push({ type: 'skill', at: s.mtimeMs, name: s.name, text: '技能入仓/更新' });
                            if (s.hasCli && s.cliMtimeMs > 0)
                                timeline.push({ type: 'cli', at: s.cliMtimeMs, name: s.name, text: '固化为 CLI' });
                        }
                        const entries = Object.entries(stats).map(([name, r]) => ({
                            name, injectCount: r.inject, positive: r.positive, negative: r.negative, neutral: r.neutral,
                            effectiveness: r.effectiveness, lastInjectedAt: r.lastInjectedAt, at: parseLocal(r.lastInjectedAt),
                        })).sort((a, b) => b.at - a.at);
                        for (const e of entries.slice(0, 40)) {
                            if (e.at > 0)
                                timeline.push({ type: 'inject', at: e.at, name: e.name, text: '第 ' + e.injectCount + ' 次加载' });
                        }
                        timeline.push(...await evolveEvents(config.evolveLog));
                        // 自动沉淀事件（judge/save/candidate/submitted 都由这里进时间线）
                        const autoState = await hooks.auto.state();
                        for (const e of autoState.events) {
                            const at = new Date(e.at).getTime();
                            if (!Number.isFinite(at))
                                continue;
                            const text = e.verdict === 'saved' ? '自动沉淀入仓'
                                : e.verdict === 'candidate' ? '自动判定 → 候选'
                                    : e.verdict === 'submitted' ? '会话内提交入仓'
                                        : e.verdict === 'error' ? '自动沉淀错误'
                                            : '自动判定跳过' + (e.detail ? '：' + e.detail : '');
                            timeline.push({ type: 'auto', at, ...(e.name === undefined ? {} : { name: e.name }), text: text + (e.detail && e.verdict !== 'skip' ? '（' + e.detail + '）' : '') });
                        }
                        timeline.sort((a, b) => b.at - a.at);
                        let sessions = 0;
                        if (config.sessionsDir !== '') {
                            try {
                                sessions = (await listSessions(config.sessionsDir, 200)).length;
                            }
                            catch { /* 目录缺失 → 0 */ }
                        }
                        const outTimeline = timeline.slice(0, 80).map(t => ({ ...t, ...(t.name === undefined ? {} : { name: t.name }) }));
                        // 召回转化统计：聚合插件日志尾部（窗口近似——轮转外的历史不计）。
                        // injects 按注入的技能个数计（一次 inject 可含多技能），converts 按 load 命中计。
                        let recallInjects = 0, recallConverts = 0, recallSkips = 0;
                        try {
                            const logTail = await readLogTail(400);
                            for (const e of logTail.entries) {
                                // 只聚合插件实例（src=plugin@*）——裸 import 的测试进程无 DSH_HOME 时
                                // 会写进同一文件，不计入真实漏斗（beta.13 前污染事故的免疫层）。
                                if (typeof e.src !== 'string' || !e.src.startsWith('plugin'))
                                    continue;
                                if (e.event === 'recall.inject' && typeof e.skills === 'string')
                                    recallInjects += e.skills.split(',').filter(Boolean).length;
                                else if (e.event === 'recall.convert')
                                    recallConverts += 1;
                                else if (e.event === 'recall.skip')
                                    recallSkips += 1;
                            }
                        }
                        catch { /* 日志不可读 → 全 0 */ }
                        const recall = { injects: recallInjects, converts: recallConverts, skips: recallSkips, rate: recallInjects > 0 ? Math.round(recallConverts / recallInjects * 100) / 100 : 0 };
                        return json(res, 200, { recall, statsFile: expandHome(config.statsFile), sessions, skills: skills.length, cliCount: skills.filter(s => s.hasCli).length, totalInjections: entries.reduce((s, e) => s + e.injectCount, 0), entries, timeline: outTimeline, candidates: autoState.candidates, auto: { intervalMs: config.autoDistillIntervalMs, mode: config.autoDistillMode } });
                    }
                    if (req.method === 'GET' && view === 'candidates') {
                        const autoState = await hooks.auto.state();
                        const config = hooks.getConfig();
                        return json(res, 200, { candidates: autoState.candidates, auto: { intervalMs: config.autoDistillIntervalMs, mode: config.autoDistillMode } });
                    }
                    if (req.method === 'GET' && view === 'load') {
                        const want = url.searchParams.get('name') ?? '';
                        const s = (await hooks.repo.list()).find(e => e.name === want);
                        if (!s)
                            return json(res, 404, { error: 'not found: ' + want });
                        return json(res, 200, { name: s.name, description: s.description, body: s.body, resources: s.resources, hasCli: s.hasCli, ...(s.hasCli ? { cliCmd: 'python3 ' + path.join(s.dir, 'scripts', 'cli.py') } : {}) });
                    }
                    if (req.method === 'GET' && view === 'diag') {
                        // 诊断包：他机排障一键复制——版本/平台/生效配置/用户层/路径/日志尾部。不含密钥与内容。
                        const config = hooks.getConfig();
                        const log = await readLogTail(100);
                        return json(res, 200, {
                            version: hooks.version,
                            node: process.version,
                            platform: process.platform + '/' + process.arch,
                            config,
                            user: hooks.getUser(),
                            file: userConfigPath(),
                            paths: {
                                repoDir: expandHome(config.repoDir),
                                statsFile: expandHome(config.statsFile),
                                sessionsDir: expandHome(config.sessionsDir),
                                logFile: log.file,
                            },
                            logBytes: log.bytes,
                            rotatedBytes: log.rotatedBytes,
                            log: log.entries,
                        });
                    }
                    if (req.method === 'GET' && view === 'settings') {
                        return json(res, 200, {
                            config: hooks.getConfig(),
                            user: hooks.getUser(),
                            locked: [...hooks.locked],
                            file: userConfigPath(),
                            catalog: await modelCatalog(ctx),
                        });
                    }
                    if (req.method === 'POST') {
                        const body = await readJson(req);
                        // 自动沉淀操作：候选采纳/忽略、手动 tick、会话内提交
                        const auto = body.auto;
                        if (auto !== undefined && typeof auto.op === 'string') {
                            if (auto.op === 'approve' || auto.op === 'dismiss') {
                                if (typeof auto.sessionId !== 'string' || typeof auto.name !== 'string')
                                    return json(res, 400, { error: 'sessionId + name required' });
                                const r = await hooks.auto.candidateOp(auto.op, auto.sessionId, auto.name);
                                return json(res, r.ok ? 200 : 400, { ok: r.ok, message: r.message });
                            }
                            if (auto.op === 'tick') {
                                const r = await hooks.auto.tick(true);
                                return json(res, 200, { ok: true, ...r });
                            }
                            if (auto.op === 'submit') {
                                if (typeof auto.sessionId !== 'string' || auto.sessionId === '')
                                    return json(res, 400, { error: 'sessionId required' });
                                const r = await hooks.auto.submit(auto.sessionId, typeof auto.name === 'string' ? auto.name : undefined);
                                return json(res, r.ok ? 200 : 400, r);
                            }
                            return json(res, 400, { error: 'unknown auto op: ' + auto.op });
                        }
                        const raw = (body.config !== undefined ? body.config : body);
                        if (raw === null || typeof raw !== 'object' || Array.isArray(raw))
                            return json(res, 400, { error: 'config object required' });
                        const { user, ignored } = sanitizeUserConfig(raw, hooks.locked);
                        const sparse = hooks.sparseUser(user);
                        hooks.applyUser(sparse);
                        writeUserConfigSync(sparse);
                        return json(res, 200, { ok: true, config: hooks.getConfig(), ignored });
                    }
                    return json(res, 400, { error: 'bad request' });
                }
                catch (err) {
                    logEvent('error', 'api.500', { method: String(req.method ?? ''), error: String(err).slice(0, 200) });
                    return json(res, 500, { error: String(err) });
                }
            },
        });
    }));
    return { get mounted() { return mounted; } };
}
