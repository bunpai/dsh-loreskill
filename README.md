# dsh-loreskill

DSH 插件：把 agent 会话沉淀成可复用技能（SKILL.md），git 版本管理，并自动投影进 DSH 原生技能目录——技能的**查找与加载完全由原生 catalog 接管**，本插件只做写侧管线。

## 架构（v2.0 极简版）

```
~/.dsh/loreskill/repo/          ← git 真相源（沉淀管线输出、versions/vN 归档、碎片合并）
        │  projectAll() 15s 周期投影
        ▼
scope:global     → ~/.dsh/skills/<name>/SKILL.md
scope:workspace  → <绑定项目>/.dsh/skills/<name>/SKILL.md
        │  DSH 原生发现机制自动收录
        ▼
native catalog → 模型自己调 skill 工具 → dsh-context 自动统计使用
```

v1.x 时代的自建召回/索引/加载链路（BM25 主动召回注入、prompt.index 技能索引、list/search/load 动作、inject_count 遥测）已物理删除——原生投影链路验证可用后，自建链路是纯重复。历史细节见 git 历史（v1.0.0 tag）。

## 工具动作（loreskill）

| action | 说明 |
|---|---|
| `sessions` | 列最近 DSH 会话（id/时间/cwd/大小） |
| `transcript` | 浓缩会话日志（name=id 前缀或 last） |
| `save` | 手写技能入库（name+body，body 含 frontmatter）——agent 亲历的会话自己写最准 |
| `distill` | 调沉淀模型自动成稿入库（name+session+instruction）——适合没亲历的长会话 |
| `crystallize` | 为技能脚手架 scripts/cli.py（固定命令固化） |
| `scope` | 切换技能 global ↔ workspace 标签 |
| `similars` | 扫描仓内相似技能对（防碎片） |
| `merge` | LLM 合并两个碎片技能（name=幸存者 absorb=被吸收者） |

写侧约定：save/distill 时写 description 要**能力先行**（"批量读取 xlsx 画分布直方图的流程，实例为字符常规检测"而非"字符常规检测数据画图"）——原生 catalog 检索命中面取决于它。用户纠正过的实践用 `overwrite=true` 更新既有技能（旧版自动归档 versions/vN），不要另起新技能。

## 碎片合并

沉淀入库前自动与既有技能算语义相似度（cosine，阈值 dedupeThreshold 默认 0.80；实测：换皮同主题 0.80-0.86，同域不同任务 0.72-0.76）——命中则 LLM 融合两版正文并入既有技能（versions/ 归档可回滚），防止同一主题越攒越多。引擎解析顺序：内置子进程引擎（懒加载）→ 远端后备（配置 embeddingBaseURL/Model 才启用）→ Jaccard 词汇重叠兜底（弱）。存量碎片用 `similars`+`merge` 手动清理。

## 体内沉淀反思提醒

工分制事件驱动：观测到 bash/edit/write 等干活工具成功 +1 分，输出含验证通过信号再 +1；攒够 distillReminderMinWork（默认 3）且距上次提醒满 distillReminderTurns（默认 10）轮，在下一轮用户消息注入反思提醒（"刚才这段有没有值得沉淀的？"）。loreskill save/distill 成功后清零——沉淀过的会话不会重复提醒。distillReminderTurns=0 关闭。

## 沉淀模型

设置 → LoreSkill 里从 DSH 模型目录选 provider/model（推荐）；未配置时回退读 ~/.skillclaw/config.yaml 的 llm 段（api_base/model/api_key/api_mode）。API key 解析链：apiKey 直给 → 环境变量 → ~/.dsh/.credentials.yaml refs 段。

## 版本控制（git 集成）

repoDir 是 git 仓时，save/distill/merge/scope/crystallize 成功后自动提交（gitCommit 配置，默认开）。仓未 init 时静默跳过。overwrite 更新先归档旧版到 versions/v<N+1>/ 再写新版——任何时候可回滚。

## 面板与设置

左栏全局图标打开技能仓面板：技能列表（scope 徽标/资源/CLI 徽标）、沉淀日志页（时间线：沉淀动作/CLI 固化/演化事件）。设置 → LoreSkill：技能仓/碎片查重/会话沉淀/沉淀模型/反思提醒五组，全部 GUI 可改（用户层 ~/.dsh/loreskill/settings.json 最高优先，patch 仅作初始值）。

## 配置键

| 键 | 默认 | 说明 |
|---|---|---|
| enabled | true | 总开关 |
| repoDir | ~/.dsh/loreskill/repo | 技能仓路径 |
| sessionsDir | ~/.dsh/sessions | 会话日志目录 |
| topK | 5 | sessions 动作返回条数 |
| maxTranscriptChars | 16000 | transcript 浓缩字符上限 |
| rescanIntervalMs | 10000 | 仓目录重扫间隔 |
| evolveLog | 空 | 外部演化日志路径（可选，面板时间线用） |
| distillProvider/distillModel | 空 | 沉淀模型（DSH 目录路由） |
| distillReminderTurns | 10 | 反思提醒最小轮间隔（0=关） |
| distillReminderMinWork | 3 | 反思提醒触发工分 |
| enrichTriggers | true | save 时 LLM 生成触发短语注入正文（扩原生检索命中面） |
| gitCommit | true | 写操作后自动 git 提交 |
| dedupeThreshold | 0.80 | 碎片合并余弦阈值 |
| localEmbeddingModel | Xenova/bge-small-zh-v1.5 | 内置向量模型（已打包 24MB；引擎需 opt-in 装 transformers，见安装节） |
| localEmbeddingMirror | 空 | 自定义模型下载镜像（如 https://hf-mirror.com/） |
| embeddingBaseURL/embeddingModel/embeddingApiKeyEnv | 空 | 远端向量后备（opt-in） |
| projectNative/projectWorkspace | 空 | 额外投影目标目录（高级） |

## 安装

### 从 GitHub 安装（推荐，跨机器）

```bash
dsh plugin --profile <profile名> add 'github:bunpai/dsh-loreskill#v2.0.1'
```

add 会自动写 dsh.profile.bundles 并装好依赖——重启 DSH 生效。

**零运行时依赖**（v2.0.1 起）：@huggingface/transformers 移为 optional peer，安装过程无任何构建脚本（pnpm v11 的 ERR_PNPM_IGNORED_BUILDS 硬失败根治），插件本体纯 JS 即装即用。

### 启用语义碎片查重（可选增强）

不装也能用——碎片查重退 Jaccard 词汇重叠（弱但有效）。要完整语义查重（cosine 0.80 阈值合并）：

```bash
mkdir -p ~/.dsh/loreskill/embed-deps && cd ~/.dsh/loreskill/embed-deps && npm init -y && npm install @huggingface/transformers
```

worker 解析链：插件自身 node_modules（dev/link 安装）→ embed-deps 目录 → 都缺失则引擎不可用。模型文件（bge-small-zh 24MB）已随插件打包无需下载；自定义模型才需要网络（可配 localEmbeddingMirror 镜像）。实测：冷启约 150ms（bundled），热推理约 2ms。

### 本地开发安装

```bash
dsh plugin --profile <profile名> add 'link:/Users/baozipai/dsh/插件/dsh-loreskill'
```

link: 安装时改代码后 `node scripts/build.mjs` + 重启即生效。

### 从 v1.x 升级

v2.0 是 breaking change：召回/索引/加载链路已删，技能查找加载由原生 catalog 接管。升级后确认 repoDir 投影生效（~/.dsh/skills/ 下应出现仓内技能）；settings.json 里的死键（retrieval/recallInject/statsFile 等）会被自动剥离无需手动清理。

## 跨平台（Windows / Linux / macOS）

- 会话 zstd 解压优先 node:zlib 内置（无外部 zstd 依赖）
- 原子写全部 tmp+rename 带重试（Windows AV 文件锁）
- 内置向量引擎跑在独立子进程（ELECTRON_RUN_AS_NODE）——onnxruntime 原生库与宿主 Electron 隔离，宿主崩溃不相互传染
- 无 pnpm install 时 onnxruntime-node 是可选依赖：引擎不可用自动退 Jaccard，插件其余功能不受影响

## 已知坑（实测踩过）

- cordis.patch.yml 的 config 分层是**整体替换**不是深合并
- 工具返回值里任何字段 undefined 都会被宿主 lossless-JSON 校验拒收——条件展开
- run_code 环境里 \n 会被 JSON 层变成真换行截断模板字符串——写脚本文件执行
- DSH web token 每次启动随机；ego-browser 对 127.0.0.1 不通但 localhost 通
- macOS 重启清 /tmp——回归测试必须入仓 tests/ 目录，/tmp 只放一次性探针

## 测试

```bash
node tests/audit-imports.mjs   # transpile-only 构建的引用完整性审计（必跑）
node tests/project.mjs         # 投影管线 23 项
node tests/smoke-v2.mjs        # 工具动作面端到端 7 项
```

## 目录布局

~/.dsh/loreskill/{repo/, settings.json, logs/loreskill.jsonl}；日志 JSONL 含 plugin.load 横幅与工具调用记录（src 字段区分 plugin 实例与 direct 测试），轮转只留一代。

## License

MIT
