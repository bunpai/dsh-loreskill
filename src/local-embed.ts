/**
 * local-embed —— 插件内置本地向量引擎（beta.24 引入，beta.27 子进程隔离）。
 *
 * beta.27 架构变更（Windows sharp DLL 撞车事故实锤）：向量引擎整体搬进
 * 独立子进程（embed-worker.mjs），transformers/sharp/onnxruntime 永不进入
 * 宿主进程——同名 DLL 冲突在建模上不可能发生。顺带：
 * - onnxruntime ~200MB RSS 不再占宿主内存
 * - macOS 退出时 onnxruntime 的 mutex lock 崩溃不沾宿主
 * - 未来任何原生依赖都无法污染宿主
 *
 * IPC：spawn(process.execPath, worker, {ELECTRON_RUN_AS_NODE:1})——Electron
 * 二进制以纯 node 模式运行 worker；普通 node 宿主该变量无害。
 * stdin/stdout 换行 JSON 协议（见 embed-worker.mjs 头部注释）。
 *
 * 状态机保持对外不变（idle/loading/ready/failed），消费方（recall/search/
 * dedupe/banner）零改动。失败纪律不变：任何一步失败 → failed + warn 日志 +
 * 冷却，绝不 throw。
 */

import { homedir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import type { ChildProcess } from 'node:child_process'
import { logEvent } from './log.js'
import type { Config } from './config.js'

/** 加载失败后的重试冷却（避免每个 turn 都重试下载） */
const FAIL_COOLDOWN_MS = 10 * 60 * 1000
/** load 超时——首次下载模型可能很慢 */
const LOAD_TIMEOUT_MS = 120 * 1000
/** embed 超时——正常毫秒级，超时即子进程异常 */
const EMBED_TIMEOUT_MS = 15 * 1000

type EmbedState = 'idle' | 'loading' | 'ready' | 'failed'

interface PendingReq {
  resolve: (msg: Record<string, unknown>) => void
  reject: (err: Error) => void
  timer: ReturnType<typeof setTimeout>
}

interface EmbedderState {
  state: EmbedState
  failedAt?: number
  error?: string
  loadMs?: number
}

const st: EmbedderState = { state: 'idle' }

let child: ChildProcess | null = null
let stdoutBuf = ''
let stderrTail = ''
let reqSeq = 0
const pending = new Map<number, PendingReq>()

function dshHome(): string {
  return process.env.DSH_HOME ?? join(homedir(), '.dsh')
}

/** 模型缓存目录：插件自留地内持久化（不依赖 /tmp，重装插件不丢模型）。
 *  仅下载路径用——内置模型场景不经过这里。 */
export function modelCacheDir(): string {
  return join(dshHome(), 'loreskill', 'models')
}

/** 随插件打包的模型根目录（beta.25）：<包根>/models/，git 分发内置。 */
export function bundledModelsDir(): string {
  return fileURLToPath(new URL('../models/', import.meta.url))
}

function workerPath(): string {
  return fileURLToPath(new URL('./embed-worker.mjs', import.meta.url))
}

/** 当前状态——recall 只认 'ready'；UI/诊断用来展示。 */
export function localEmbedStatus(): { state: EmbedState; error?: string; loadMs?: number; cacheDir: string } {
  return { state: st.state, error: st.error, loadMs: st.loadMs, cacheDir: modelCacheDir() }
}

function failState(error: string): void {
  st.state = 'failed'
  st.failedAt = Date.now()
  st.error = error.slice(0, 200)
}

/** 拒掉所有挂起请求并清理子进程句柄（崩溃/退出路径）。 */
function teardownChild(reason: string): void {
  const c = child
  child = null
  if (c !== null) {
    try { c.kill() } catch {}
  }
  for (const [, p] of pending) {
    clearTimeout(p.timer)
    p.reject(new Error(reason))
  }
  pending.clear()
}

function ensureChild(): ChildProcess {
  if (child !== null) return child
  const c = spawn(process.execPath, [workerPath()], {
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
    stdio: ['pipe', 'pipe', 'pipe'],
    windowsHide: true,
  })
  stdoutBuf = ''
  stderrTail = ''
  c.stdout?.setEncoding('utf8')
  c.stdout?.on('data', (chunk: string) => {
    stdoutBuf += chunk
    for (;;) {
      const nl = stdoutBuf.indexOf('\n')
      if (nl < 0) break
      const line = stdoutBuf.slice(0, nl)
      stdoutBuf = stdoutBuf.slice(nl + 1)
      if (line.trim() === '') continue
      let msg: Record<string, unknown>
      try { msg = JSON.parse(line) as Record<string, unknown> } catch { continue }
      const id = typeof msg['id'] === 'number' ? msg['id'] as number : -1
      const p = pending.get(id)
      if (p === undefined) continue
      pending.delete(id)
      clearTimeout(p.timer)
      p.resolve(msg)
    }
  })
  c.stderr?.setEncoding('utf8')
  c.stderr?.on('data', (chunk: string) => {
    stderrTail = (stderrTail + chunk).slice(-2000)
  })
  c.on('exit', (code) => {
    const detail = 'embed worker exited code=' + String(code) + (stderrTail !== '' ? ' stderr: ' + stderrTail.slice(-300) : '')
    teardownChild(detail)
    if (st.state === 'loading' || st.state === 'ready') {
      failState(detail)
      logEvent('warn', 'localembed.crashed', { error: st.error })
    }
  })
  c.on('error', (e) => {
    teardownChild('embed worker spawn error: ' + String(e))
    failState('spawn error: ' + String(e).slice(0, 150))
    logEvent('warn', 'localembed.crashed', { error: st.error })
  })
  child = c
  return c
}

function send(op: Record<string, unknown>, timeoutMs: number): Promise<Record<string, unknown>> {
  const c = ensureChild()
  const id = ++reqSeq
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(id)
      reject(new Error('embed worker timeout'))
    }, timeoutMs)
    pending.set(id, { resolve, reject, timer })
    try {
      c.stdin?.write(JSON.stringify({ ...op, id }) + '\n')
    } catch (e) {
      clearTimeout(timer)
      pending.delete(id)
      reject(e instanceof Error ? e : new Error(String(e)))
    }
  })
}

async function doLoad(config: Config): Promise<void> {
  const resp = await send({
    op: 'load',
    model: config.localEmbeddingModel,
    mirror: config.localEmbeddingMirror,
    cacheDir: modelCacheDir(),
    bundledDir: bundledModelsDir(),
  }, LOAD_TIMEOUT_MS)
  if (resp['ok'] !== true) throw new Error(String(resp['error'] ?? 'worker load failed'))
  st.state = 'ready'
  st.loadMs = typeof resp['loadMs'] === 'number' ? resp['loadMs'] as number : undefined
  st.error = undefined
  logEvent('info', 'localembed.ready', { loadMs: st.loadMs, model: config.localEmbeddingModel, source: String(resp['source'] ?? '?'), mode: 'worker' })
}

/** 懒加载确保就绪（v2.0）：碎片查重前的唯一入口——dedupe 是低频用户/管线
 *  动作，容忍首次一次性加载等待（内置模型 ~1.5s；需下载时最慢 LOAD_TIMEOUT）。
 *  ready → true；loading 中/失败冷却/加载异常 → false（调用方退远端或 Jaccard）。
 *  失败安静——状态留痕即可，绝不 throw。 */
export async function ensureLocalEmbedder(config: Config): Promise<boolean> {
  if (st.state === 'ready') return true
  if (st.state === 'loading') return false
  if (st.state === 'failed' && st.failedAt !== undefined && Date.now() - st.failedAt < FAIL_COOLDOWN_MS) return false
  st.state = 'loading'
  try {
    await doLoad(config)
    return true
  } catch (e) {
    failState(String(e))
    logEvent('warn', 'localembed.failed', { error: st.error, model: config.localEmbeddingModel })
    return false
  }
}

/** 配置变更时调用：模型/镜像换了要作废重来（杀子进程，下次惰性重建）。 */
export function resetLocalEmbedder(): void {
  teardownChild('embedder reset')
  st.state = 'idle'
  st.error = undefined
  st.failedAt = undefined
  st.loadMs = undefined
}

/** 插件 dispose 时调用：杀子进程，不留孤儿。 */
export function disposeLocalEmbedder(): void {
  teardownChild('embedder dispose')
  st.state = 'idle'
}

/** 嵌入单条文本。仅在 ready 时可用——调用方必须先查 localEmbedStatus()。 */
export async function embedLocal(text: string): Promise<number[] | undefined> {
  const r = await embedLocalBatch([text])
  return r[0]
}

/** 批量嵌入。ready 状态之外/子进程异常/单条失败 → undefined 占位（调用方静默降级）。 */
export async function embedLocalBatch(texts: string[]): Promise<(number[] | undefined)[]> {
  if (st.state !== 'ready') return texts.map(() => undefined)
  try {
    const resp = await send({ op: 'embed', texts }, EMBED_TIMEOUT_MS)
    if (resp['ok'] !== true || !Array.isArray(resp['vectors'])) {
      logEvent('warn', 'localembed.infer_error', { error: String(resp['error'] ?? 'bad response').slice(0, 150) })
      return texts.map(() => undefined)
    }
    return (resp['vectors'] as number[][]).map(v => Array.isArray(v) ? v : undefined)
  } catch (e) {
    logEvent('warn', 'localembed.infer_error', { error: String(e).slice(0, 150) })
    return texts.map(() => undefined)
  }
}
