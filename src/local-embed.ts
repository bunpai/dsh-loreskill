/**
 * local-embed —— 插件内置本地向量引擎（beta.24）：transformers.js + 量化 ONNX 小模型。
 *
 * 动机（beta.23 灵敏度诊断实锤）：BM25 只认字面重叠，用户口语化短消息
 * （「在测试环境下测试」vs 技能名 dsh-plugin-test-workflow）词汇鸿沟致命——
 * 实测该类真命中 BM25 仅 0.5-1.0 分，远低于阈值 4。向量召回语义对齐：
 * 同一批案例 cosine 0.49-0.73 全命中，噪音地板 0.31-0.36 正确低分。
 *
 * 选型（spike 实测 /tmp/sc/emb-spike）：
 * - Xenova/bge-small-zh-v1.5 q8：24M 参数中文优化，下载 24MB，
 *   热推理 ~2ms/条（omlx 网络调用 ~400ms 的 1/200），RSS ~209MB
 * - 冷启动（含首次下载）~5s——故 apply() 时后台预热，recall 只在
 *   state==='ready' 时用，未就绪静默走纯 BM25（永不比旧行为差）。
 *
 * 失败纪律：加载/下载/推理任何一步失败 → state='failed' + warn 日志 +
 * 冷却 10 分钟后才允许重试；绝不 throw（pre-step 瀑布里炸了会断 step）。
 * Electron 宿主 N-API 兼容性未验证——最坏情况就是永远 failed，行为=纯 BM25。
 *
 * 跨平台红利：Windows 机没有 omlx 一直纯 BM25，内置后全平台语义召回统一。
 */

import { homedir } from 'node:os'
import { join } from 'node:path'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { logEvent } from './log.js'
import type { Config } from './config.js'

/** 加载失败后的重试冷却（避免每个 turn 都重试下载） */
const FAIL_COOLDOWN_MS = 10 * 60 * 1000

interface ExtractorLike {
  (text: string | string[], opts: { pooling: string; normalize: boolean }): Promise<{ data: ArrayLike<number> }>
}
interface TransformersLike {
  pipeline: (task: string, model: string, opts: Record<string, unknown>) => Promise<ExtractorLike>
  env: { cacheDir: string; remoteHost: string; allowLocalModels?: boolean; allowRemoteModels?: boolean; localModelPath?: string }
}

type EmbedState = 'idle' | 'loading' | 'ready' | 'failed'

interface EmbedderState {
  state: EmbedState
  extractor?: ExtractorLike
  failedAt?: number
  error?: string
  /** 加载耗时（毫秒，含下载）——观测用 */
  loadMs?: number
}

const st: EmbedderState = { state: 'idle' }

function dshHome(): string {
  return process.env.DSH_HOME ?? join(homedir(), '.dsh')
}

/** 模型缓存目录：插件自留地内持久化（不依赖 /tmp，重装插件不丢模型）。
 *  仅下载路径用——内置模型场景不经过这里。 */
export function modelCacheDir(): string {
  return join(dshHome(), 'loreskill', 'models')
}

/** 随插件打包的模型根目录（beta.25）：<包根>/models/，git 分发内置。
 *  默认模型随包发布——安装即得，零运行时下载，跨机器不依赖 HuggingFace
 *  可达性（Windows/国内网络场景的关键路径）。lib/local-embed.js 在 lib/ 下，
 *  上一级即包根。 */
export function bundledModelsDir(): string {
  return fileURLToPath(new URL('../models/', import.meta.url))
}

/** 当前状态——recall 只认 'ready'；UI/诊断用来展示。 */
export function localEmbedStatus(): { state: EmbedState; error?: string; loadMs?: number; cacheDir: string } {
  return { state: st.state, error: st.error, loadMs: st.loadMs, cacheDir: modelCacheDir() }
}

async function doLoad(config: Config): Promise<void> {
  const t0 = Date.now()
  // 动态 import：依赖不打包进 lib，运行时从 profile node_modules 解析；
  // 未安装/加载失败都走 catch——onnxruntime-node 是 N-API 原生模块，
  // Electron 宿主兼容性未验证，最坏情况就是这里永远 catch。
  const mod = (await import('@huggingface/transformers')) as unknown as TransformersLike
  // 打包优先（beta.25）：包内 models/ 有该模型 → 纯本地加载，断网可用零下载；
  // 没有（用户自定义了别的模型）→ 走缓存目录 + 远端下载的老路径。
  const bundled = existsSync(join(bundledModelsDir(), config.localEmbeddingModel))
  // 必须在 pipeline 创建前配置全局 env（库级单例）
  mod.env.cacheDir = modelCacheDir()
  if (config.localEmbeddingMirror !== '') mod.env.remoteHost = config.localEmbeddingMirror
  if (bundled) {
    mod.env.localModelPath = bundledModelsDir()
    mod.env.allowRemoteModels = false
    mod.env.allowLocalModels = true
  } else {
    mod.env.allowRemoteModels = true
  }
  const extractor = await mod.pipeline('feature-extraction', config.localEmbeddingModel, { dtype: 'q8' })
  // 热身一次——首次推理有 JIT/内存分配开销
  await extractor('预热', { pooling: 'mean', normalize: true })
  st.extractor = extractor
  st.state = 'ready'
  st.loadMs = Date.now() - t0
  st.error = undefined
  logEvent('info', 'localembed.ready', { loadMs: st.loadMs, model: config.localEmbeddingModel, source: bundled ? 'bundled' : 'download' })
}

/** 后台预热（fire-and-forget）：apply() 时调用。失败安静——状态留痕即可。 */
export function preloadLocalEmbedder(config: Config): void {
  if (config.retrieval !== 'localembedding') return
  if (st.state === 'ready' || st.state === 'loading') return
  if (st.state === 'failed' && st.failedAt !== undefined && Date.now() - st.failedAt < FAIL_COOLDOWN_MS) return
  st.state = 'loading'
  void doLoad(config).catch(e => {
    st.state = 'failed'
    st.failedAt = Date.now()
    st.error = String(e).slice(0, 200)
    logEvent('warn', 'localembed.failed', { error: st.error, model: config.localEmbeddingModel })
  })
}

/** 配置变更时调用：模型/镜像换了要作废重来。 */
export function resetLocalEmbedder(): void {
  st.state = 'idle'
  st.extractor = undefined
  st.error = undefined
  st.failedAt = undefined
  st.loadMs = undefined
}

/** 嵌入单条文本。仅在 ready 时可用——调用方必须先查 localEmbedStatus()。
 *  返回归一化向量（extractor normalize:true），可直接点积当 cosine。 */
export async function embedLocal(text: string): Promise<number[] | undefined> {
  if (st.state !== 'ready' || st.extractor === undefined) return undefined
  try {
    const out = await st.extractor(text, { pooling: 'mean', normalize: true })
    return Array.from(out.data as ArrayLike<number>)
  } catch (e) {
    logEvent('warn', 'localembed.infer_error', { error: String(e).slice(0, 150) })
    return undefined
  }
}

/** 批量嵌入（文档向量用）。逐条跑——bge-small 单条 2ms，仓规模下批量 API 无意义。 */
export async function embedLocalBatch(texts: string[]): Promise<(number[] | undefined)[]> {
  const out: (number[] | undefined)[] = []
  for (const t of texts) out.push(await embedLocal(t))
  return out
}
