# dsh-loreskill

DSH 插件：会话沉淀管线——agent 在会话里亲手撰写可复用经验（技能），存入 git 版本管理的共享仓，仓单向投影进 DSH 原生技能目录进 catalog，模型原生选用；加载次数由插件扫描会话日志计数（agent 工具调用与用户直调双路径全覆盖）。

## 架构（v3.0）

```
会话工作 → （体内反思提醒：完成验证够份量时提醒一次）
  → agent 亲手撰写 SKILL.md（它亲历会话，是最好的作者）
  → loreskill action=save → 共享仓 <repoDir>/<name>/SKILL.md（git 自动 commit）
  → 投影器复制进原生技能目录（~/.dsh/skills 或项目 .dsh/skills）
  → 原生 catalog 出现该技能 → 模型按 description 自行选用
  → 原生 skill 工具调用 / 用户 /name 直调 → 会话日志记录 → usage.json 计数 → 面板「加载次数」
```

v3.0 的减法（相对 v2）：
- **沉淀模型链整体删除**（distillProvider/Model、config.yaml 回退、chatViaDshLlm）——会话内 agent 亲历上下文且看得见原生 catalog 既有技能，比体外裁判写得好；也省掉一整套端点/key/模型配置。
- **自动碎片合并机械删除**（similars/merge 动作、embedding/Jaccard 相似度检测、enrichTriggers 富化、onnxruntime/transformers.js 依赖与 24MB 模型）——合并交给会话 agent 的判断力：亲手融合两版正文后 `save(overwrite 幸存者)` + `action=delete 被吸收者`。防碎片靠工具描述与反思提醒里的提示条款。
- **distill 动作删除**——save 就是全部；需要参考历史会话时 agent 自己 transcript 读完亲手写。

v2.0 已有的减法（相对 v1）：召回注入、BM25/向量检索、prompt 索引——全部由「仓投影进原生 catalog」取代，模型原生选用技能。

## 工具动作（loreskill）

| action | 用途 |
| --- | --- |
| `sessions` | 列出近期 DSH 会话（id/时间/cwd/大小），可 `k` 控制条数 |
| `transcript` | 提取会话压缩摘要（USER/ASSISTANT/CALLS/TOOL-ERR），`name` 传会话 id 前缀或 `last` |
| `save` | 沉淀技能入仓：`name` + `body`（完整 SKILL.md 含 frontmatter）。重名需 `overwrite=true`（旧版归档 versions/vN） |
| `crystallize` | 为技能生成 scripts/cli.py 脚手架（幂等）——把固定命令固化成 CLI |
| `scope` | 切换技能 global ↔ workspace 标签（workspace 需绑定工作区路径） |
| `delete` | 删除技能：移入 `<repoDir>/.trash/<name>-<时间戳>/` 可恢复。配合 save(overwrite) 完成手工碎片合并 |

## 碎片合并（人工 flow）

仓里出现两个同主题技能时（agent 在原生 catalog 与面板都能看见）：

1. 亲手融合两版正文（know-how 并集、历史教训并集），取舍后写成一版
2. `loreskill action=save name=<幸存者> overwrite=true body=<融合版>`
3. `loreskill action=delete name=<被吸收者>`（进 .trash，可恢复）

## 体内沉淀反思提醒

事件驱动：观测 tools/result 里 bash/run_code/edit/write 成功次数（验证通过的输出双倍计分），累计够 `distillReminderMinWork`（默认 3）且距上次提醒超过 `distillReminderTurns` 轮（默认 10）时，在下一条真实用户消息前注入一次提醒。agent 沉淀（save）后计数清零。`distillReminderTurns=0` 关闭。

## 加载计数（v3.1 日志扫描）

照 dsh-context 的计数方式：扫描 `$DSH_HOME/sessions` 全部会话日志（session.v*.jsonl[.zstd]，多帧 zstd 逐帧解压），三条加载路径全覆盖——`tool/call name='skill'` 计 agentLoads（agent 自主加载），`tool/ptc-dispatch name='skill'` 计 PTC 嵌套加载（run_code 里 tools.skill() 只落这种事件），`source.kind='skill-invocation'` 计 userLoads（用户 /name 直调）。结果写 `<DSH_HOME>/loreskill/usage.json` → 面板技能行显示「↻ N」徽标（常显含 0，tooltip 拆 agent/user）。`usageScanning=false` 时完全不读会话日志（隐私开关）。

增量扫描：每文件记录 {size, mtimeMs, linesProcessed} 水印——size+mtime 不变跳过，变化则只解析新行；fork 会话复制的父会话事件用 callId/message-id 全局去重（seen 集封顶 20000 FIFO）。扫描状态存 usage-scan-state.json（机器本地）。触发时机：插件启动一次 + 10 分钟间隔 + 面板读取过期重扫（60s 节流）。全量首扫后台异步（本机 800+ 会话约 10s 一次性），重扫毫秒级。一切异常静默——计数是增强，绝不炸 turn。

## 版本控制（git 集成）

仓在 git 仓库内时（向上 ≤3 层），save/crystallize/scope/delete 写盘后自动本地 commit 该技能目录；只 commit 不 push，不在仓内静默跳过。overwrite 时旧版 SKILL.md 先归档 `versions/v<N+1>/` 再覆写。面板可见：技能行 v{N} 徽标（当前版本号=归档数+1），展开详情列历史版本（preview/时间）并可一键回滚——回滚先把当前版归档（链不断、可再滚回来），版本号只涨不跌。

## 面板与设置

- 全局面板（左栏沉积岩图标）：技能全景（hero + 卡片行 + ⚡CLI/◈工作区/↻加载 徽标）、沉淀日志页签（时间线）
- 设置卡片（设置 → LoreSkill）：10 个配置键白话分组；「复制诊断信息」一键导出排障包
- 数据通道：host 半 `/api/dsh-loreskill`（?view=list|load|log|settings|diag）

## 配置键

| 键 | 默认 | 说明 |
| --- | --- | --- |
| enabled | true | 关闭后 agent 不再看到 loreskill 工具 |
| repoDir | ~/.dsh/loreskill/repo | 共享仓 skills 目录 |
| topK | 5 | sessions 默认返回条数 |
| rescanIntervalMs | 10000 | 仓目录重扫缓存间隔 |
| usageScanning | true | 扫描会话日志统计加载次数（false=完全不读会话日志） |
| distillReminderTurns | 10 | 反思提醒最小轮间隔（0=关闭） |
| distillReminderMinWork | 3 | 提醒工作量门槛（验证通过双倍计分） |
| gitCommit | true | 沉淀后自动 git commit |
| projectNative | true | 投影到原生技能目录 |
| projectWorkspace | true | workspace 技能投影到项目 .dsh/skills |

## 安装

### 从 GitHub 安装（推荐，跨机器）

```
dsh plugin --profile <profile> add github:bunpai/dsh-loreskill#v3.0.0
```

add 会自动写 dsh.profile.bundles 并装好依赖。重启后生效（新 bundle 无热路径）。

### 本地开发安装

```
dsh plugin --profile <profile> add link:/path/to/dsh-loreskill
```

link: 安装改码后 `node scripts/build.mjs` + 重启即生效。typescript 不在本包时设 `DSH_BUILD_DEP_TYPESCRIPT=<某 node_modules/typescript 路径>`。

### 从 v2.x 升级

直接 add 新版即可。用户层 settings.json 里的 v2 死键（distillProvider/embedding*/dedupeThreshold 等 9 个）会被白名单校验静默忽略——建议手动删掉保持整洁。v1 时代的 `skill_stats.json` 不再使用，计数迁到 `usage.json`（重新从零计）。

## 跨平台（Windows / Linux / macOS）

- 会话 jsonl 解压优先 node:zlib 内置 zstd（多帧流式），zstd CLI 仅兜底；windowsHide 全配
- 原子写全部 tmpName+renameRetry（Windows AV 锁重试 3×100ms）
- expandHome 支持 `~` 与 `~` 两种分隔；workspace 绑定路径比较时 win32 大小写不敏感、反斜杠归一

## 已知坑（实测踩过）

- cordis.patch.yml 的 config 是分层整体替换不是深合并——同 id 多条目后者全量覆盖
- run_code 内嵌脚本：`\n` 在模板串里变真换行、`${}` 撞插值——一律写脚本文件再执行
- lossless-JSON：工具返回值含 undefined 字段会被拒收——全部条件展开
- pnpm install 输出管道 tail 可能假挂——看实质产物（node_modules 软链）判断完成
- edit 工具返回 {path,before,after} 无 operation 字段——成败看 after 是否含新文本

## 测试

```
node tests/smoke-v3.mjs      # 动作面集成冒烟（save/crystallize/scope/delete/usage 计数）
node tests/project.mjs       # 原生投影器（23 项）
node tests/audit-imports.mjs # 模块 import 审计（transpile-only 构建的引用错误兜底）
```

教训纪律：测试必须在仓里用相对路径（../lib/xxx.js）——macOS 重启清 /tmp，历史 /tmp 回归套件曾一次全灭。

## 目录布局（数据面）

```
~/.dsh/loreskill/
  repo/          # 共享仓（git）
  usage.json     # 加载计数
  settings.json  # 用户层配置（最高优先）
  logs/          # 插件日志 loreskill.jsonl（轮转）
```

## License

MIT
