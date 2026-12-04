/**
 * usage —— 原生技能加载计数（v3.0 新增）。
 *
 * 背景：v2.0 起技能的查找/加载走原生 catalog（仓投影进 ~/.dsh/skills），
 * 原生加载完全绕开插件——v1 时代靠 loreskill load 动作记的 inject_count
 * 失去了数据来源，面板的「加载次数」断更。但原生 skill 工具的每次调用
 * 都会走 tools/result 事件（exec.name='skill'，exec.arguments.name=<技能名>）——
 * 观测这个事件流即可无损恢复计数，零 agent 侧成本。
 *
 * 只统计仓内技能（名字匹配 repo）：面板关心的是沉淀飞轮的健康度——
 * 仓里出来的技能被用了多少次。计数写 <loreskillHome>/usage.json，
 * 进程内串行化读-改-写（与 git 操作同一把 mutex），失败静默不炸 turn。
 */
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { dshHome } from './log.js';
import { tmpName, renameRetry } from './repo.js';
import { mutex } from './gitops.js';
import { logEvent } from './log.js';
export function usageFile() {
    return path.join(dshHome(), 'loreskill', 'usage.json');
}
/** 读 usage.json；文件缺失/损坏都当空表（计数是增强不是关键路径）。 */
export async function readUsage() {
    try {
        const j = JSON.parse(await readFile(usageFile(), 'utf8'));
        if (j !== null && typeof j === 'object' && !Array.isArray(j))
            return j;
    }
    catch { /* 缺失/损坏 → 空 */ }
    return {};
}
/** wireUsageCounter —— tools/result 观测原生 skill 调用。
 *  exec.name==='skill' 且 arguments.name 命中仓内技能名时计数+1。
 *  repo.list() 有 10s 缓存，热路径成本可忽略。 */
export function wireUsageCounter(ctx, deps) {
    return ctx.on('tools/result', (exec, result) => {
        try {
            if (result?.isError === true)
                return;
            if (String(exec?.name ?? '') !== 'skill')
                return;
            const skillName = String(exec?.arguments?.name ?? '');
            if (skillName === '')
                return;
            // fire-and-forget：异步计数不阻塞观测回调
            void countLoad(deps.repo, skillName);
        }
        catch { /* 观测绝不 throw */ }
    });
}
async function countLoad(repo, skillName) {
    try {
        const entries = await repo.list();
        if (!entries.some(e => e.name === skillName))
            return; // 非仓内技能不记
        await mutex(async () => {
            const map = await readUsage();
            const row = map[skillName] ?? { count: 0 };
            row.count += 1;
            row.lastLoadedAt = new Date().toISOString();
            map[skillName] = row;
            await mkdir(path.dirname(usageFile()), { recursive: true });
            const tmp = tmpName(usageFile());
            await writeFile(tmp, JSON.stringify(map, null, 1) + '\n', 'utf8');
            await renameRetry(tmp, usageFile());
        });
        logEvent('info', 'usage.load', { skill: skillName });
    }
    catch { /* 计数失败静默——不炸 turn */ }
}
