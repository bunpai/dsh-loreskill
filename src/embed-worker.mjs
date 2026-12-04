// embed-worker —— loreskill 本地向量引擎的独立子进程（beta.27）。
//
// 为什么存在（Windows 实锤事故）：@huggingface/transformers 硬依赖 sharp，
// 在宿主进程内 import 会把 sharp 0.34.x 的 libvips-42.dll 映射进去；DSH 应用
// 自带 sharp 0.35.x 的 libvips 版本不同——Windows 同名 DLL 一进程只载一份，
// 后加载方符号对不上直接 ERR_DLOPEN_FAILED，应用的图像管线当场死亡。
// 子进程隔离后：sharp/onnxruntime 永不进宿主，撞车在建模上不可能；
// 顺带把 onnxruntime ~200MB RSS 与退出拆卸崩溃也移出宿主。
//
// v2.0.1 起 transformers.js 是 optional peer（dependencies 清空）——github
// 安装零构建脚本硬失败问题（pnpm v11 ERR_PNPM_IGNORED_BUILDS exit 1）根治。
// 未安装时 importTransformers 抛错 → 引擎不可用 → 查重退 Jaccard，插件其余功能不受影响。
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

/** transformers.js 解析链（v2.0.1）：bare specifier（dev/link 安装的插件自身
 * node_modules）→ 用户 opt-in 的 <DSH_HOME|~/.dsh>/loreskill/embed-deps。
 * v2.0.1 起 transformers 是 optional peer——默认安装零依赖零构建脚本；
 * 语义查重是增强，没装就退远端/Jaccard。 */
async function importTransformers() {
  try { return await import('@huggingface/transformers') } catch { /* 走回退 */ }
  const { join } = await import('node:path')
  const { homedir } = await import('node:os')
  const { pathToFileURL } = await import('node:url')
  const home = process.env.DSH_HOME ?? join(homedir(), '.dsh')
  // scoped 包布局确定性构造路径（npm 安装即此布局），不玩 require.resolve——
  // 它按 require 条件解到 CJS 构建，且 exports 地图禁止 ./package.json 子路径。
  const { readFileSync } = await import('node:fs')
  const pkgDir = join(home, 'loreskill', 'embed-deps', 'node_modules', '@huggingface', 'transformers')
  const pkg = JSON.parse(readFileSync(join(pkgDir, 'package.json'), 'utf8'))
  // 迷你条件解析（exports 糖形式：无 '.' 键时顶层即条件集）：
  // node → import → default 顺序下钻，命中 ./dist/transformers.node.mjs。
  let entry
  const exp = pkg.exports
  if (exp !== null && typeof exp === 'object') {
    let cur = exp['.'] ?? exp
    for (const cond of ['node', 'import', 'default']) {
      if (typeof cur === 'string') break
      cur = cur?.[cond]
    }
    if (typeof cur === 'string') entry = cur
  }
  if (entry === undefined) entry = typeof pkg.main === 'string' ? pkg.main : 'src/transformers.js'
  return await import(pathToFileURL(join(pkgDir, entry)).href)
}

async function doLoad(msg) {
  const t0 = Date.now()
  const mod = await importTransformers()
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
