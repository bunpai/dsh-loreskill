// embed-worker —— loreskill 本地向量引擎的独立子进程（beta.27）。
//
// 为什么存在（Windows 实锤事故）：@huggingface/transformers 硬依赖 sharp，
// 在宿主进程内 import 会把 sharp 0.34.x 的 libvips-42.dll 映射进去；DSH 应用
// 自带 sharp 0.35.x 的 libvips 版本不同——Windows 同名 DLL 一进程只载一份，
// 后加载方符号对不上直接 ERR_DLOPEN_FAILED，应用的图像管线当场死亡。
// 子进程隔离后：sharp/onnxruntime 永不进宿主，撞车在建模上不可能；
// 顺带把 onnxruntime ~200MB RSS 与退出拆卸崩溃也移出宿主。
//
// 协议（stdin/stdout 换行分隔 JSON）：
//   → {id, op:'load',  model, mirror, cacheDir, bundledDir}
//   ← {id, ok:true, loadMs, source} | {id, ok:false, error}
//   → {id, op:'embed', texts:[...]}
//   ← {id, ok:true, vectors:[[...],...]} | {id, ok:false, error}
// 逐条推理（bge-small 单条 ~2ms，批量 API 无意义）；
// 向量 round6 截断——cosine 精度无感，IPC 体积减半。

'use strict'

let extractor = null
let modelName = ''

const write = (obj) => {
  try { process.stdout.write(JSON.stringify(obj) + '\n') } catch {}
}

async function doLoad(msg) {
  const t0 = Date.now()
  const mod = await import('@huggingface/transformers')
  const env = mod.env
  if (env === undefined || env === null) throw new Error('transformers env unavailable')
  env.cacheDir = msg.cacheDir
  if (typeof msg.mirror === 'string' && msg.mirror !== '') env.remoteHost = msg.mirror
  const { existsSync } = await import('node:fs')
  const { join } = await import('node:path')
  const bundled = existsSync(join(msg.bundledDir, msg.model))
  let source
  if (bundled) {
    env.localModelPath = msg.bundledDir
    env.allowRemoteModels = false
    env.allowLocalModels = true
    source = 'bundled'
  } else {
    env.allowRemoteModels = true
    source = 'download'
  }
  extractor = await mod.pipeline('feature-extraction', msg.model, { dtype: 'q8' })
  await extractor('预热', { pooling: 'mean', normalize: true })
  modelName = msg.model
  return { loadMs: Date.now() - t0, source }
}

async function doEmbed(msg) {
  if (extractor === null) throw new Error('extractor not loaded')
  const vectors = []
  for (const text of msg.texts) {
    const out = await extractor(text, { pooling: 'mean', normalize: true })
    const vec = Array.from(out.data)
    // round6：cosine 计算误差 ~1e-6 量级，无实际影响
    vectors.push(vec.map(x => Math.round(x * 1e6) / 1e6))
  }
  return { vectors }
}

let buf = ''
process.stdin.setEncoding('utf8')
process.stdin.on('data', (chunk) => {
  buf += chunk
  for (;;) {
    const nl = buf.indexOf('\n')
    if (nl < 0) break
    const line = buf.slice(0, nl)
    buf = buf.slice(nl + 1)
    if (line.trim() === '') continue
    let msg
    try { msg = JSON.parse(line) } catch { continue }
    void (async () => {
      try {
        if (msg.op === 'load') {
          const r = await doLoad(msg)
          write({ id: msg.id, ok: true, loadMs: r.loadMs, source: r.source, model: modelName })
        } else if (msg.op === 'embed') {
          const r = await doEmbed(msg)
          write({ id: msg.id, ok: true, vectors: r.vectors })
        } else {
          write({ id: msg.id, ok: false, error: 'unknown op' })
        }
      } catch (e) {
        write({ id: msg.id, ok: false, error: String(e && e.message ? e.message : e).slice(0, 300) })
      }
    })()
  }
})
process.stdin.on('end', () => { process.exit(0) })
// 防御：父进程死了 stdin 断开即退；异常不挂死——报错后活着等下一条
process.on('uncaughtException', () => {})
process.on('unhandledRejection', () => {})
