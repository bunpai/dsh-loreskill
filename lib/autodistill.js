/**
 * autodistill —— evolve 式自动沉淀：定时扫 DSH 会话 → judge 要不要沉淀 →
 * 按模式入仓（auto）或进候选队列（candidate）等人工采纳。
 *
 * 状态文件 <stateFile>（默认设在用户层配置旁）：processed（已判过的会话）、
 * candidates（待人工采纳）、events（时间线事件，面板沉淀日志展示）。
 * 会话内一键提交走 submitSession()：跳过 judge 的 should 判定直接成稿。
 */
import { renameRetry, tmpName } from './repo.js';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { listSessions, resolveSession, transcript } from './session.js';
import { distillAndSave } from './distill.js';
import { gitAutoCommit } from './gitops.js';
import { logEvent } from './log.js';
const EMPTY = { processed: {}, candidates: [], events: [] };
export async function loadAutoState(file) {
    try {
        const j = JSON.parse(await readFile(file, 'utf8'));
        return {
            processed: typeof j.processed === 'object' && j.processed !== null ? j.processed : {},
            candidates: Array.isArray(j.candidates) ? j.candidates : [],
            events: Array.isArray(j.events) ? j.events : [],
        };
    }
    catch {
        return { processed: {}, candidates: [], events: [] };
    }
}
async function saveAutoState(file, state) {
    await mkdir(path.dirname(file), { recursive: true });
    const tmp = tmpName(file);
    await writeFile(tmp, JSON.stringify(state, null, 2), 'utf8');
    await renameRetry(tmp, file);
}
function pushEvent(state, ev) {
    state.events.unshift(ev);
    if (state.events.length > 80)
        state.events.length = 80;
}
/**
 * markSessionDistilled —— 体内沉淀协调（beta.18）：会话内 agent 自己用 distill/save
 * 沉淀过后，把该会话写进 processed，auto-distill 就不再重复判它。
 * verdict 用 'saved'（技能确实落仓了），detail 标注来源便于时间线区分。
 * size 尽量带当时的字节数做 re-judge 增长基线——沉淀之后继续增长的「新内容」
 * 仍可能被重判，这是刻意保留的正确行为（dedupe/exists 防重复）；size 未知传 0。
 * 绝不 throw——标记失败只是 auto-distill 多扫一遍，不值得炸工具调用。
 */
export async function markSessionDistilled(stateFile, sessionId, opts) {
    try {
        if (!sessionId)
            return;
        const state = await loadAutoState(stateFile);
        const now = new Date().toISOString().slice(0, 19).replace('T', ' ');
        const entry = {
            at: now, sessionId, ts: Date.now(), size: opts?.size ?? 0,
            verdict: 'saved', detail: '会话内沉淀（agent 主动）',
            ...(opts?.name ? { name: opts.name } : {}),
        };
        state.processed[sessionId] = entry;
        pushEvent(state, { at: now, sessionId, verdict: 'saved', ...(opts?.name ? { name: opts.name } : {}), detail: '会话内沉淀（agent 主动）' });
        await saveAutoState(stateFile, state);
        logEvent('info', 'auto.mark-distilled', { sessionId: sessionId.slice(0, 24), ...(opts?.name ? { name: opts.name } : {}) });
    }
    catch (e) {
        logEvent('warn', 'auto.mark-distilled.error', { error: String(e).slice(0, 200) });
    }
}
const NAME_SYS = [
    '给这段 agent 会话摘要起一个技能名。只输出名字本身：小写字母/数字/连字符，kebab-case，≤40 字符。',
    '用「能力/问题类型」词汇概括可复用主题——未来用户会用不同的领域词汇描述同类问题，名字必须按「哪类问题」而非「这次做了什么」起。',
    '好：git-worktree-review、api-auth-troubleshoot、xlsx-batch-plotting；坏：zifu-changui-plot、261120-fix、myproject-deploy（领域实例/日期/项目名都不行）。不要任何解释。',
].join('\n');
const JUDGE_SYS = [
    '你是会话沉淀判定器。读一段 agent 会话摘要，判断其中的做法是否值得沉淀成可复用技能（SKILL.md）。',
    '值得沉淀：非平凡的、可复用的操作流程/工具用法/排障套路（反复会出现的场景）。',
    '特别留意：用户纠正过 agent 的地方（「不对」「别这样」「以后都…」「我说过」）——被纠正过的做法最值得沉淀，防止再犯。',
    '不值得：一次性问答、闲聊、简单查询、纯阅读无操作产出、已在常识内的操作。',
    'scope 判定：这套做法换个项目还成立吗？成立→global；只对当前项目/工作区成立→workspace。',
    '命名规则（重要）：name 用「能力/问题类型」词汇，不要用具体领域实例（产品名/项目名/文件名/日期/拼音缩写）。',
    '好：xlsx-batch-plotting、api-auth-troubleshoot、zstd-log-repair；坏：zifu-changui-plot、261120-fix、myproject-deploy。',
    '只输出一行 JSON：{"should":true|false,"name":"kebab-case-建议技能名","scope":"global|workspace","reason":"一句中文理由"}',
    'name 只用小写字母数字连字符，≤40 字符；不值得时 name 给空串。',
].join('\n');
function parseJudge(text) {
    const t = text.trim().replace(/^```(?:json)?\s*\n?/, '').replace(/\n?```\s*$/, '').trim();
    const m = t.match(/\{[\s\S]*\}/);
    if (!m)
        return undefined;
    try {
        const j = JSON.parse(m[0]);
        const name = typeof j.name === 'string' ? j.name.trim() : '';
        return {
            should: j.should === true,
            name: /^[a-z0-9][a-z0-9-]{0,63}$/.test(name) ? name : '',
            reason: typeof j.reason === 'string' ? j.reason.slice(0, 200) : '',
            scope: j.scope === 'workspace' || j.scope === 'global' ? j.scope : '',
        };
    }
    catch {
        return undefined;
    }
}
let ticking = false;
/** 定时 tick：扫最近会话 → judge → auto 直接沉淀 / candidate 进队列。 */
export async function runAutoTick(deps, opts) {
    if (ticking)
        return { judged: 0, note: '上一次 tick 仍在执行' };
    ticking = true;
    try {
        const config = deps.getConfig();
        const force = opts?.force === true;
        if (!config.enabled || (!force && config.autoDistillIntervalMs <= 0) || config.sessionsDir === '')
            return { judged: 0, note: '自动沉淀未启用' };
        const resolved = await deps.resolveChat();
        if (resolved === undefined)
            return { judged: 0, note: '沉淀模型未配置' };
        const state = await loadAutoState(deps.stateFile);
        const sessions = await listSessions(config.sessionsDir, Math.max(1, config.autoDistillMaxSessions));
        // 选取逻辑（顾问审核修正版）：未判过的会话 + 长会话重判——
        // 早期判 false 后用户继续纠正的会话不应永久漏网：日志较上次判定增长 ≥4KB
        // 且距上次判定 ≥30min（冷却防高频空转）时重判。增量蒸馏天然幂等：
        // 同名技能已存在会被 exists 检查拦下。
        const REJUDGE_GROWTH = 4096, REJUDGE_COOLDOWN = 30 * 60 * 1000;
        const fresh = sessions.filter(s => {
            if (Date.now() - s.createdAt <= 2 * 60 * 1000)
                return false;
            const p = state.processed[s.id];
            if (p === undefined)
                return true;
            const last = p.ts ?? (typeof p.at === 'string' ? Date.parse(p.at.replace(' ', 'T')) : 0);
            return s.bytes - (p.size ?? 0) >= REJUDGE_GROWTH && Date.now() - last >= REJUDGE_COOLDOWN;
        });
        let judged = 0;
        for (const s of fresh) {
            judged++;
            const now = new Date().toISOString().slice(0, 19).replace('T', ' ');
            const processOnce = async () => {
                const t = await transcript(s.file, config.maxTranscriptChars);
                if (t.events < 3) {
                    state.processed[s.id] = { at: now, sessionId: s.id, size: s.bytes, ts: Date.now(), verdict: 'skip', detail: '会话太短' };
                    pushEvent(state, { at: now, sessionId: s.id, verdict: 'skip', detail: '会话太短' });
                    return;
                }
                const existingNames = (await deps.repo.list()).map(e => e.name);
                const judgeInput = (existingNames.length > 0
                    ? '已有技能：' + existingNames.join('、') + '\n（若会话做法属于某个已有技能的更新或补充，直接返回该已有技能名，不要起近似新名造成碎片；真正新颖的做法才起新名）\n\n'
                    : '') + t.text;
                const judge = parseJudge(await resolved.chat(JUDGE_SYS, judgeInput, 0.1));
                if (judge === undefined)
                    throw new Error('judge 返回无法解析');
                if (!judge.should || judge.name === '') {
                    state.processed[s.id] = { at: now, sessionId: s.id, size: s.bytes, ts: Date.now(), verdict: 'skip', detail: judge.reason };
                    pushEvent(state, { at: now, sessionId: s.id, verdict: 'skip', detail: judge.reason });
                }
                else {
                    const exists = (await deps.repo.list()).some(e => e.name === judge.name);
                    if (exists || state.candidates.some(c => c.name === judge.name)) {
                        state.processed[s.id] = { at: now, sessionId: s.id, size: s.bytes, ts: Date.now(), verdict: 'skip', name: judge.name, detail: '同名技能已存在' };
                        pushEvent(state, { at: now, sessionId: s.id, verdict: 'skip', name: judge.name, detail: '同名技能已存在' });
                    }
                    else if (config.autoDistillMode === 'auto') {
                        const outcome = await distillAndSave({
                            chat: resolved.chat, transcriptText: t.text, name: judge.name,
                            repo: deps.repo, repoDir: config.repoDir, config,
                            saveOpts: {
                                ...(judge.scope !== '' ? { scope: judge.scope } : {}),
                                ...(s.cwd !== '' ? { workspace: s.cwd, originWorkspace: s.cwd } : {}),
                            },
                        });
                        const r = outcome.save;
                        if (!r.ok)
                            throw new Error(r.message);
                        deps.repo.invalidate();
                        if (config.gitCommit && r.path) {
                            const dir = path.dirname(r.path);
                            const note = await gitAutoCommit(dir, 'skillclaw: auto-distill ' + outcome.finalName, [dir]);
                            if (!/^已提交/.test(note))
                                logEvent('debug', 'git.skip', { reason: note.slice(0, 120) });
                        }
                        const mergeDetail = outcome.merged !== undefined ? '碎片并入「' + outcome.merged.into + '」（' + outcome.merged.method + ' ' + outcome.merged.similarity.toFixed(2) + '）；' : '';
                        if (outcome.merged !== undefined)
                            logEvent('info', 'dedupe.merged', { into: outcome.merged.into, similarity: outcome.merged.similarity, method: outcome.merged.method, source: 'auto', sessionId: s.id.slice(0, 24) });
                        state.processed[s.id] = { at: now, sessionId: s.id, size: s.bytes, ts: Date.now(), verdict: 'saved', name: outcome.finalName, detail: mergeDetail + judge.reason };
                        pushEvent(state, { at: now, sessionId: s.id, verdict: 'saved', name: outcome.finalName, detail: mergeDetail + judge.reason });
                    }
                    else {
                        state.candidates.unshift({ sessionId: s.id, name: judge.name, reason: judge.reason, at: now, ...(judge.scope !== '' ? { scope: judge.scope } : {}), ...(s.cwd !== '' ? { workspace: s.cwd } : {}) });
                        if (state.candidates.length > 50)
                            state.candidates.length = 50;
                        state.processed[s.id] = { at: now, sessionId: s.id, size: s.bytes, ts: Date.now(), verdict: 'candidate', name: judge.name, detail: judge.reason };
                        pushEvent(state, { at: now, sessionId: s.id, verdict: 'candidate', name: judge.name, detail: judge.reason });
                    }
                }
            };
            // 瞬时故障重试一次（glm 系偶发流式终局 error——Windows 实战 5 个会话全丢），
            // 再败才永久标记 processed/error。间隔 3s；错误率极低，重试成本可忽略。
            let lastErr;
            let done = false;
            for (let attempt = 0; attempt < 2 && !done; attempt++) {
                if (attempt > 0)
                    await new Promise(r => setTimeout(r, 3000));
                try {
                    await processOnce();
                    done = true;
                }
                catch (e) {
                    lastErr = e;
                }
            }
            if (!done) {
                const errMsg = String(lastErr).slice(0, 200);
                state.processed[s.id] = { at: now, sessionId: s.id, size: s.bytes, ts: Date.now(), verdict: 'error', detail: errMsg };
                pushEvent(state, { at: now, sessionId: s.id, verdict: 'error', detail: errMsg });
                logEvent('warn', 'auto.error', { sessionId: s.id.slice(0, 20), error: errMsg });
            }
        }
        // processed 表防膨胀：只留最近 500 条
        const keys = Object.keys(state.processed);
        if (keys.length > 500)
            for (const k of keys.slice(0, keys.length - 500))
                delete state.processed[k];
        await saveAutoState(deps.stateFile, state);
        // tick 摘要：verdict 分布（细节在面板时间线/events，日志只记计数）
        const counts = {};
        for (const ev of Object.values(state.processed))
            counts[ev.verdict] = (counts[ev.verdict] ?? 0) + 1;
        logEvent(judged > 0 ? 'info' : 'debug', 'auto.tick', {
            judged, fresh: fresh.length, candidates: state.candidates.length,
            saved: counts.saved ?? 0, candidate: counts.candidate ?? 0, skip: counts.skip ?? 0, error: counts.error ?? 0, submitted: counts.submitted ?? 0,
        });
        return { judged };
    }
    finally {
        ticking = false;
    }
}
/** 候选操作：approve = 成稿入仓；dismiss = 移除。 */
export async function candidateOp(deps, op, sessionId, name) {
    const state = await loadAutoState(deps.stateFile);
    const idx = state.candidates.findIndex(c => c.sessionId === sessionId && c.name === name);
    if (idx < 0)
        return { ok: false, message: '候选不存在（可能已处理）' };
    const cand = state.candidates[idx];
    const now = new Date().toISOString().slice(0, 19).replace('T', ' ');
    if (op === 'dismiss') {
        state.candidates.splice(idx, 1);
        pushEvent(state, { at: now, sessionId, verdict: 'skip', name, detail: '候选被忽略' });
        await saveAutoState(deps.stateFile, state);
        logEvent('info', 'auto.candidate', { op: 'dismiss', name, sessionId: sessionId.slice(0, 24) });
        return { ok: true, message: '已忽略候选 ' + name };
    }
    const config = deps.getConfig();
    const resolved = await deps.resolveChat();
    if (resolved === undefined)
        return { ok: false, message: '沉淀模型未配置' };
    const sess = await resolveSession(config.sessionsDir, cand.sessionId);
    if (sess === undefined)
        return { ok: false, message: '会话文件找不到了：' + cand.sessionId };
    const t = await transcript(sess.file, config.maxTranscriptChars);
    const outcome = await distillAndSave({
        chat: resolved.chat, transcriptText: t.text, name: cand.name,
        repo: deps.repo, repoDir: config.repoDir, config,
        saveOpts: {
            ...(cand.scope ? { scope: cand.scope } : {}),
            ...(cand.workspace ? { workspace: cand.workspace, originWorkspace: cand.workspace } : {}),
        },
    });
    const r = outcome.save;
    if (!r.ok)
        return { ok: false, message: r.message };
    deps.repo.invalidate();
    if (outcome.merged !== undefined)
        logEvent('info', 'dedupe.merged', { into: outcome.merged.into, similarity: outcome.merged.similarity, method: outcome.merged.method, source: 'approve', sessionId: cand.sessionId.slice(0, 24) });
    if (config.gitCommit && r.path) {
        const dir = path.dirname(r.path);
        await gitAutoCommit(dir, 'skillclaw: approve ' + outcome.finalName, [dir]);
    }
    state.candidates.splice(idx, 1);
    state.processed[cand.sessionId] = { at: now, sessionId: cand.sessionId, verdict: 'saved', name: outcome.finalName, detail: outcome.merged !== undefined ? '候选采纳，碎片并入「' + outcome.merged.into + '」' : '候选采纳' };
    pushEvent(state, { at: now, sessionId: cand.sessionId, verdict: 'saved', name: outcome.finalName, detail: outcome.merged !== undefined ? '候选采纳，碎片并入「' + outcome.merged.into + '」' : '候选采纳' });
    await saveAutoState(deps.stateFile, state);
    logEvent('info', 'auto.candidate', { op: 'approve', name: cand.name, sessionId: cand.sessionId.slice(0, 24) });
    return { ok: true, message: (outcome.merged !== undefined ? '同主题碎片已合并进「' + outcome.merged.into + '」（' + outcome.merged.method + ' ' + outcome.merged.similarity.toFixed(2) + '）。' : '') + '已采纳并入仓：' + (r.path ?? outcome.finalName) };
}
/** 会话内一键提交：跳过 should 判定，judge 只用来起名（可选 name 覆盖）。 */
export async function submitSession(deps, sessionSel, nameOpt) {
    const config = deps.getConfig();
    const resolved = await deps.resolveChat();
    if (resolved === undefined)
        return { ok: false, message: '沉淀模型未配置（设置里选沉淀模型，或配 ~/.skillclaw/config.yaml 的 llm 段）' };
    const sess = await resolveSession(config.sessionsDir, sessionSel);
    if (sess === undefined)
        return { ok: false, message: '找不到会话：' + sessionSel };
    const t = await transcript(sess.file, config.maxTranscriptChars);
    if (t.events < 3)
        return { ok: false, message: '会话内容太少，没有可沉淀的操作。' };
    let name = (nameOpt ?? '').trim();
    if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(name)) {
        const suggested = (await resolved.chat(NAME_SYS, t.text, 0.1)).trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '');
        name = /^[a-z0-9][a-z0-9-]{0,63}$/.test(suggested) ? suggested : '';
    }
    if (name === '')
        return { ok: false, message: '自动起名失败，请显式给 name。' };
    const outcome = await distillAndSave({
        chat: resolved.chat, transcriptText: t.text, name,
        repo: deps.repo, repoDir: config.repoDir, config,
        saveOpts: { ...(sess.cwd !== '' ? { originWorkspace: sess.cwd } : {}) },
    });
    const r = outcome.save;
    if (!r.ok)
        return { ok: false, message: r.message };
    deps.repo.invalidate();
    if (config.gitCommit && r.path) {
        const dir = path.dirname(r.path);
        await gitAutoCommit(dir, 'skillclaw: submit ' + outcome.finalName, [dir]);
    }
    const state = await loadAutoState(deps.stateFile);
    const now = new Date().toISOString().slice(0, 19).replace('T', ' ');
    state.processed[sess.id] = { at: now, sessionId: sess.id, verdict: 'submitted', name: outcome.finalName, detail: outcome.merged !== undefined ? '会话内提交，碎片并入「' + outcome.merged.into + '」' : '会话内提交' };
    state.candidates = state.candidates.filter(c => c.sessionId !== sess.id);
    pushEvent(state, { at: now, sessionId: sess.id, verdict: 'submitted', name: outcome.finalName, detail: outcome.merged !== undefined ? '会话内提交，碎片并入「' + outcome.merged.into + '」' : '会话内提交' });
    await saveAutoState(deps.stateFile, state);
    logEvent('info', 'auto.submit', { name, sessionId: sess.id.slice(0, 24), events: t.events });
    if (outcome.merged !== undefined)
        logEvent('info', 'dedupe.merged', { into: outcome.merged.into, similarity: outcome.merged.similarity, method: outcome.merged.method, source: 'submit', sessionId: sess.id.slice(0, 24) });
    return { ok: true, message: (outcome.merged !== undefined ? '同主题碎片已合并进「' + outcome.merged.into + '」（' + outcome.merged.method + ' ' + outcome.merged.similarity.toFixed(2) + '）。' : '') + '已沉淀 ' + outcome.finalName + ' → ' + (r.path ?? ''), name: outcome.finalName, path: r.path };
}
