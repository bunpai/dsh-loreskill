/**
 * api —— /api/dsh-loreskill：面板与设置卡片（client 半）的后端数据通道（host 半）。
 *
 *   GET  ?view=list         → { repoDir, skills: [{name,description,resources,scope,hasCli}] }
 *   GET  ?view=load&name=X  → { name, description, body, resources }
 *   GET  ?view=settings     → { config, user, locked, file }
 *   POST {config}           → 白名单清洗 → 写用户层 → 活应用（repo.configure）
 *
 * 照 dsh-mastermind 活例：webServer 服务可能晚于 apply()，用 ctx.inject
 * 队列挂；trustedRequest 只信本机回环 + 同源请求。
 */
import path from 'node:path';
import { defaultSessionsDir } from './config.js';
import { expandHome } from './repo.js';
import { listVersions, rollbackSkill } from './skills.js';
import { gitAutoCommit } from './gitops.js';
import { listSessions } from './session.js';
import { sanitizeUserConfig, userConfigPath, writeUserConfigSync } from './user-config.js';
import { logEvent, readLogTail } from './log.js';
import { readUsage, usageScanIfStale } from './usage.js';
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
                        // 过期则后台重扫会话日志（不阻塞本次响应——下轮刷新拿新数）。
                        // 采集开关关闭时完全不碰会话日志（usage 读旧聚合产物即可，统计冻结）
                        if (config.usageScanning)
                            usageScanIfStale(defaultSessionsDir());
                        const usage = config.usageScanning ? await readUsage() : {};
                        const skills = (await hooks.repo.list()).map(s => ({
                            name: s.name, description: s.description,
                            resources: s.resources,
                            ...(s.status === undefined ? {} : { status: s.status }), hasCli: s.hasCli,
                            ...(s.scope === undefined ? {} : { scope: s.scope }),
                            ...(s.workspace === undefined ? {} : { workspace: s.workspace }),
                            ...(s.hasCli ? { cliCmd: 'python3 ' + path.join(s.dir, 'scripts', 'cli.py') } : {}),
                            loadCount: usage[s.name]?.count ?? 0,
                            agentLoads: usage[s.name]?.agentLoads ?? 0,
                            userLoads: usage[s.name]?.userLoads ?? 0,
                            versionCount: s.versionCount,
                            ...(usage[s.name]?.lastLoadedAt === undefined ? {} : { lastLoadedAt: usage[s.name].lastLoadedAt }),
                        }));
                        const proj = hooks.getProjection?.();
                        return json(res, 200, {
                            repoDir: expandHome(config.repoDir), skills,
                            projectionEnabled: config.projectNative,
                            usageScanning: config.usageScanning,
                            ...(proj === undefined ? {} : { projection: proj }),
                        });
                    }
                    if (req.method === 'GET' && view === 'log') {
                        const config = hooks.getConfig();
                        const skills = await hooks.repo.list();
                        const timeline = [];
                        for (const s of skills) {
                            timeline.push({ type: 'skill', at: s.mtimeMs, name: s.name, text: '技能入仓/更新' });
                            if (s.hasCli && s.cliMtimeMs > 0)
                                timeline.push({ type: 'cli', at: s.cliMtimeMs, name: s.name, text: '固化为 CLI' });
                        }
                        // 沉淀活动：插件自身日志的 tool 事件（save/crystallize/scope/delete 成功
                        // 动作）——「沉淀过程」的真实记录，比 mtime 推断更准确。只计插件实例
                        // （src=plugin@*），测试进程裸 import 的噪音不进（beta.13 污染免疫层）。
                        try {
                            const logTail = await readLogTail(400);
                            for (const e of logTail.entries) {
                                if (typeof e.src !== 'string' || !e.src.startsWith('plugin'))
                                    continue;
                                if (e.event !== 'tool' || e.ok !== true)
                                    continue;
                                if (e.action === undefined || !['save', 'crystallize', 'scope', 'delete'].includes(e.action))
                                    continue;
                                const at = new Date(String(e.time ?? '')).getTime();
                                if (!Number.isFinite(at))
                                    continue;
                                timeline.push({
                                    type: 'distill', at,
                                    ...(typeof e.name === 'string' ? { name: e.name } : {}),
                                    text: '沉淀动作 ' + e.action,
                                });
                            }
                        }
                        catch { /* 日志不可读 → 跳过 */ }
                        timeline.sort((a, b) => b.at - a.at);
                        let sessions = 0;
                        try {
                            sessions = (await listSessions(defaultSessionsDir(), 200)).length;
                        }
                        catch { /* 目录缺失 → 0 */ }
                        const outTimeline = timeline.slice(0, 80).map(t => ({ ...t, ...(t.name === undefined ? {} : { name: t.name }) }));
                        return json(res, 200, { sessions, skills: skills.length, cliCount: skills.filter(s => s.hasCli).length, timeline: outTimeline });
                    }
                    if (req.method === 'GET' && view === 'load') {
                        const want = url.searchParams.get('name') ?? '';
                        const s = (await hooks.repo.list()).find(e => e.name === want);
                        if (!s)
                            return json(res, 404, { error: 'not found: ' + want });
                        const versions = await listVersions(s.dir);
                        return json(res, 200, {
                            name: s.name, description: s.description, body: s.body, resources: s.resources, hasCli: s.hasCli,
                            ...(s.hasCli ? { cliCmd: 'python3 ' + path.join(s.dir, 'scripts', 'cli.py') } : {}),
                            // 当前版本号 = 归档数+1（版本号只涨不跌：overwrite/rollback 都先归档当前版）
                            currentVersion: versions.length + 1,
                            versions: versions.map(v => ({ version: v.version, mtimeMs: v.mtimeMs, size: v.size, preview: v.preview })),
                        });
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
                                sessionsDir: defaultSessionsDir(),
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
                        });
                    }
                    if (req.method === 'POST') {
                        const body = await readJson(req);
                        // 回滚：{rollback:{name, version}}——恢复 versions/vN 内容（当前版先归档，
                        // 链不断），写盘后 git 提交 + 缓存失效，投影约 15s 自动跟上
                        const rb = body.rollback;
                        if (rb !== undefined) {
                            const rbName = typeof rb.name === 'string' ? rb.name : '';
                            const rbVersion = typeof rb.version === 'number' ? rb.version : NaN;
                            if (rbName === '' || !Number.isInteger(rbVersion))
                                return json(res, 400, { error: 'rollback 需要 name + version（正整数）' });
                            const r = await rollbackSkill(hooks.repo, rbName, rbVersion);
                            if (r.ok) {
                                hooks.repo.invalidate();
                                const cfg = hooks.getConfig();
                                if (cfg.gitCommit && r.path !== undefined) {
                                    const note = await gitAutoCommit(path.dirname(r.path), 'loreskill: rollback ' + rbName + ' → v' + String(rbVersion), [path.dirname(r.path)], { initRoot: expandHome(cfg.repoDir) });
                                    logEvent('info', 'api.rollback', { name: rbName.slice(0, 80), version: rbVersion, note: note.slice(0, 120) });
                                }
                                else {
                                    logEvent('info', 'api.rollback', { name: rbName.slice(0, 80), version: rbVersion });
                                }
                            }
                            return json(res, r.ok ? 200 : 400, { ok: r.ok, message: r.message });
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
