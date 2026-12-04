/**
 * repo —— 扫描 LoreSkill 共享仓（<repoDir>/<name>/SKILL.md 一层布局）。
 *
 * frontmatter 只取 name/description 两个字段（YAML-lite：支持行内值与
 * > / | 块标量首行；name 缺失时回落目录名——LoreSkill 推送的目录名即技能名）。
 * body 保留全文（去 frontmatter），供关键词排序与 load 返回。
 * 索引有内存缓存 + rescanIntervalMs 节流全量重扫（目录平铺、文件小，重扫代价可忽略）。
 */

import { readdir, readFile, stat, rename, unlink} from 'node:fs/promises'
import { homedir } from 'node:os'
import path from 'node:path'

export interface SkillEntry {
  /** 技能名（frontmatter name 或目录名） */
  name: string
  /** frontmatter description（可能为空串） */
  description: string
  /** SKILL.md 正文（frontmatter 之后的全文） */
  body: string
  /** 技能目录绝对路径 */
  dir: string
  /** SKILL.md mtime ms（embedding 缓存失效键的一部分） */
  mtimeMs: number
  /** 目录内除 SKILL.md 外的顶层文件/子目录名（load 时列出 resources） */
  resources: string[]
  /** frontmatter status（如 draft / cli），无则 undefined */
  status?: string
  /** scripts/cli.py 存在 = 已结晶成 CLI */
  hasCli: boolean
  /** cli.py mtime ms（无 CLI 时 0） */
  cliMtimeMs: number
  /** frontmatter scope：global | workspace（无则 undefined，按 global 对待） */
  scope?: string
  /** scope=workspace 时绑定的工作区绝对路径 */
  workspace?: string
  /** 创建时所在工作区（切回 workspace scope 时的默认绑定） */
  originWorkspace?: string
  /** versions/vN 归档数量（0=从未 overwrite 过；当前版本号 = versionCount+1） */
  versionCount: number
}

export function expandHome(p: string): string {
  if (p === '~') return homedir()
  // Windows 用户常写 ~\ 风格，两种分隔符都展开
  if (p.startsWith('~/') || p.startsWith('~\\')) return path.join(homedir(), p.slice(2))
  return p
}

/** 唯一临时文件名：固定 tmp 名在并发写/多进程下互踩（A 写 B 截断 A rename 到半成品）。
 *  pid+随机串让每次写独立；同一目录保证不跨盘（Windows EXDEV）。 */
export function tmpName(target: string): string {
  return target + '.tmp-' + process.pid + '-' + Math.random().toString(36).slice(2, 10)
}

/** Windows 下 AV/索引器会短暂锁住目标文件让 rename EPERM——重试 3 次（100ms 间隔）。
 *  posix 上第一次就成功，代价为零。ENOENT（tmp 被外力清掉）重试无意义直接抛。
 *  最终失败清理 tmp 不留残尸。 */
export async function renameRetry(tmp: string, target: string): Promise<void> {
  let lastErr: unknown
  for (let attempt = 0; attempt < 3; attempt++) {
    try { await rename(tmp, target); return } catch (e) {
      lastErr = e
      if ((e as NodeJS.ErrnoException)?.code === 'ENOENT') break
    }
    await new Promise(r => setTimeout(r, 100))
  }
  try { await unlink(tmp) } catch { /* 清理失败忽略 */ }
  throw lastErr
}

/** YAML-lite frontmatter：--- 块内找 name:/description:，支持块标量首行 */
export function parseFrontmatter(raw: string): { name: string; description: string; status: string; scope: string; workspace: string; originWorkspace: string; bodyStart: number } | null {
  const m = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n/)
  if (!m) return null
  const fm = m[1]
  const pick = (key: string): string => {
    // 行内值：key: value（允许引号包裹）
    const inline = fm.match(new RegExp('^' + key + '\\s*:\\s*(.+)\\s*$', 'm'))
    if (inline) {
      let v = inline[1].trim()
      // 块标量 key: > 或 key: | —— 取下一缩进块首行
      if (v === '>' || v === '|' || v === '>-' || v === '|-' || v === '>+' || v === '|+') {
        const after = fm.slice(inline.index! + inline[0].length)
        const blockLine = after.match(/\r?\n([ \t]+\S.*)/)
        if (blockLine) return blockLine[1].trim().replace(/^['"]|['"]$/g, '')
        return ''
      }
      return v.replace(/^['"]|['"]$/g, '')
    }
    // 块标量独占行：key: 后换行进块
    const block = fm.match(new RegExp('^' + key + '\\s*:\\s*[>|][-+]?\\s*\\r?\\n([ \\t]+\\S.*)', 'm'))
    if (block) return block[1].trim().replace(/^['"]|['"]$/g, '')
    return ''
  }
  return { name: pick('name'), description: pick('description'), status: pick('status'), scope: pick('scope'), workspace: pick('workspace'), originWorkspace: pick('originWorkspace'), bodyStart: m[0].length }
}

async function readEntry(dir: string): Promise<SkillEntry | null> {
  const skillPath = path.join(dir, 'SKILL.md')
  let st
  try { st = await stat(skillPath) } catch { return null }
  if (!st.isFile()) return null
  let raw = ''
  try { raw = await readFile(skillPath, 'utf8') } catch { return null }
  const fm = parseFrontmatter(raw)
  const name = fm?.name || path.basename(dir)
  const description = fm?.description ?? ''
  const body = fm ? raw.slice(fm.bodyStart) : raw
  const resources: string[] = []
  try {
    for (const e of await readdir(dir, { withFileTypes: true })) {
      if (e.name !== 'SKILL.md' && e.name !== 'versions') resources.push(e.name + (e.isDirectory() ? '/' : ''))
    }
  } catch {}
  let hasCli = false
  let cliMtimeMs = 0
  try {
    const cst = await stat(path.join(dir, 'scripts', 'cli.py'))
    hasCli = cst.isFile(); cliMtimeMs = hasCli ? cst.mtimeMs : 0
  } catch {}
  const status = fm?.status || undefined
  const scope = fm?.scope || undefined
  const workspace = fm?.workspace || undefined
  const originWorkspace = fm?.originWorkspace || undefined
  // versions/vN 归档计数——面板版本徽标与回滚入口的数据源
  let versionCount = 0
  try {
    for (const e of await readdir(path.join(dir, 'versions'))) {
      if (/^v\d+$/.test(e)) versionCount++
    }
  } catch { /* versions 不存在 → 0 */ }
  return { name, description, body, dir, mtimeMs: st.mtimeMs, resources, status, hasCli, cliMtimeMs, scope, workspace, originWorkspace, versionCount }
}

export class SkillRepo {
  private cache: SkillEntry[] | null = null
  private lastScan = 0
  constructor(private repoDir: string, private rescanIntervalMs: number) {}

  /** 运行期改配置（设置卡片写回）：换根即失效缓存 */
  configure(repoDir: string, rescanIntervalMs: number): void {
    if (repoDir !== this.repoDir) this.cache = null
    this.repoDir = repoDir
    this.rescanIntervalMs = rescanIntervalMs
  }

  /** 返回技能列表；repoDir 不存在/不可读时回空数组（不抛） */
  async list(force = false): Promise<SkillEntry[]> {
    const now = Date.now()
    if (!force && this.cache && now - this.lastScan < this.rescanIntervalMs) return this.cache
    const root = expandHome(this.repoDir)
    const out: SkillEntry[] = []
    try {
      const dirs = await readdir(root, { withFileTypes: true })
      for (const d of dirs) {
        if (!d.isDirectory()) continue
        const entry = await readEntry(path.join(root, d.name))
        if (entry) out.push(entry)
      }
    } catch { /* root missing → empty */ }
    out.sort((a, b) => a.name.localeCompare(b.name))
    this.cache = out
    this.lastScan = now
    return out
  }

  invalidate(): void { this.cache = null }
}
