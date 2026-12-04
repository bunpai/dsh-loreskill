# dsh-loreskill

把 LoreSkill 共享技能仓接入 DSH 的插件：**索引式渐进披露**（技能名+简介注入
system prompt 索引，agent 看见了按需 load 正文；仓大时超出部分靠 search）
+ **会话沉淀**（DSH 会话 → SKILL.md → scripts/cli.py 脚手架）。

> 为什么不是纯渐进披露：beta.4 实测发现模型对看不见的东西永远不会主动
> search——沉淀再多也零调用。Lauren 播客方法论的核心就是"描述必须在
> context 里可见"。索引成本可控（15 条 ≈ 400 token），超出部分才走 search。

对齐 qwenpaw 的"skill 仓库"路线：不写 LLM 代理配置，只做技能目录 + 遥测闭环。

## v1.0 正式版变更

- **主动召回（recallInject）默认关闭**：beta.29 原生投影后技能进入 DSH 原生 catalog，模型原生加载，召回指针注入冗余。保留全部代码与配置，投影关闭（projectNative=false）的场景可手动开回。
- **system prompt 索引（promptIndexMaxSkills）默认 0**：同上，索引注入冗余。降级为单行「先 search 再答」引导。投影关闭时可手动调大恢复。
- 兼容性承诺：配置面、仓格式（SKILL.md+frontmatter+versions/）、loreskill 工具动作签名向后兼容；`retrieval=keyword` 按 bm25 处理的旧 shim 继续保留。

## 机制

- 注册一个 `loreskill` 工具，8 个 action（见下表）
- **system prompt 技能索引**：每次组装 prompt 时把仓内技能的名字+一行简介
  （workspace 技能带 ◈ 绑定路径标注）注入 `## LoreSkill shared skill repo`
  section，条数上限 `promptIndexMaxSkills`（默认 15，0=关闭）。模型靠识别
  而非探索——看见匹配的条目就会 load；超出上限的长尾靠 search 补
- **主动召回（beta.7）**：不等模型自己想起来——`agent/pre-step` 瀑布钩子里对每条
  用户消息做 BM25 检索（毫秒级、无网络），命中超阈值（`recallMinScore` 默认 4）
  就把「该 load 哪个技能」的指针作为附加 user 消息与用户任务同步注入第一个 step。
  指针而非正文：保住 inject_count 遥测，误报成本几十 token；同技能 30 分钟冷却；
  workspace 技能不跨域召回；插件来源消息跳过防自喂循环；任何异常静默直通
- 技能不进原生 catalog（catalog 无感），正文按需 load
- `load` 每次回写 `skill_stats.json`（`inject_count+1` + `last_injected_at`，
  新条目 `effectiveness=0.5` 与 LoreSkill `record_injection` 中性先验一致），
  LoreSkill 的 push 质量门 / 演化回路照常工作
- `save` / `crystallize` 把主 agent 提炼的结果落盘为技能草稿 + CLI 脚手架，
  供 loreskill push/pull 双向同步回 LoreSkill 仓

## 原生投影（beta.29 起）

仓里的技能**单向投影**到 DSH 原生技能目录——原生目录的技能进系统注入的技能目录（catalog），模型用原生 skill 工具自选加载，不再依赖插件的召回注入：

- scope=global（默认）→ `$DSH_HOME/skills/<name>/`
- scope=workspace → `<workspace>/.dsh/skills/<name>/`（项目级 rank 更高，同名天然优先）

**保护语义**（可回退的红线）：

- 每个目标根放 `.loreskill-manifest.json` 记录投影文件的 sha256
- 目标文件与清单不符 = 用户手工改过 → 冲突，**不覆盖不删除**，面板显示冲突横幅
- 无清单记录的同名目录 = 用户自己的技能 → 冲突，绝不碰
- 只有全部文件与清单一致时才更新/清理（技能删除/改名/换 scope 时自动清扫旧投影）
- 投影内容 = 技能目录整棵复制（含 scripts/），排除 versions/、.merged-archive、.git

开关：`projectNative`（默认开）/ `projectWorkspace`（默认开）。签名驱动：仓内容变化才重跑，15 秒巡检。

**与原召回体系的关系**：投影是原生化方向的第一步——沉淀管线（distill/save/crystallize/merge/反思提醒/git）全部保留不变；召回注入与 prompt.index 暂留作对照观察期，后续版本退役。想立刻减噪可手动把 promptIndexMaxSkills 设 0、recallInject 关掉。

## 工具动作

| action | 必填 | 说明 |
|---|---|---|
| `list` | — | 列出仓内全部技能（name + description + score 无） |
| `search` | `query` | 按相关性排 top-k（`k` 参数，默认 topK=5）；bm25 或向量混合检索 |
| `load` | `name` | 载入技能正文（`maxBodyChars` 截断）+ resources 清单，记一次 inject |
| `sessions` | — | 列出 sessionsDir 下的会话（id/时间/cwd/preset/大小），时间倒序 |
| `transcript` | `name` | 会话浓缩为 USER/ASSISTANT/CALLS/TOOL-ERR/TURN-END 摘要（`maxTranscriptChars` 截断）。`name` 接受：`last`、完整 id、裸 UUID、id 前缀 |
| `save` | `name` `body` | **体内沉淀主路径（beta.21 起）**——agent 亲历会话亲手撰写。原子写入 `<repoDir>/<name>/`。重名默认拒绝；`overwrite=true` 更新（旧版归档 `versions/vN`）。可选 `scope`/`workspace`/`cwd` 作用域标签；可选 `cli` 参数把稳定命令固化成 `scripts/cli.py`（随技能走，比正文描述可靠）。落盘前自动剥离元流程污染行 + 生成触发短语富化（见下） |
| `distill` | `name` | 体外成稿（降级路径）：transcript 压缩会话 → 调沉淀模型代写 SKILL.md → save。**只在自己没亲历的长会话/杂乱会话用**——亲历的会话用 save 亲手写质量更高。可选 `session`（id 前缀/last，默认 last）、`instruction` |
| `crystallize` | `name` | 幂等生成 `scripts/cli.py` argparse 脚手架 + 改写指引（技能不存在则报错提示先 save） |
| `scope` | `name` `scope` | 变更技能作用域标签：`global` ↔ `workspace` 双向切换。转 workspace 时绑定路径取 `workspace` 参数 → `cwd` → 技能已有绑定 → `originWorkspace` |

**作用域标签**：frontmatter `scope: global|workspace` + `workspace: <abs path>` + `originWorkspace`。`list`/`search` 传 `cwd` 时，绑定其他工作区的技能不可见（`load` 显式点名不受限）。沉淀时的判定规则：这条规则换个项目还成立吗——成立 → global（默认），不成立 → workspace。

- **过滤语义（fail-closed）**：list/search 不传 cwd 时**所有** workspace 技能都隐藏；传入 cwd 后仅绑定路径等于或是其祖先目录的可见（realpath 归一化，容忍尾部不存在段）。load 不受限——显式点名永远可达。

### 存量碎片合并（beta.15 起）

distill 时的碎片合并只管沉淀当下；历史存量（同一任务家族被实例化出一串变体）用两个工具动作处理：

- `similars`：扫描仓内相似技能对（embedding 模式 cosine / 其他模式 jaccard ≥ 0.5 兜底），只报告不动手
- `merge`：`name`（幸存者）+ `absorb`（被吸收者）——LLM 融合两版正文写入幸存者（versions/vN 归档），被吸收者移入 `<repoDir>/.merged-archive/` 物理可恢复

合并是不可逆操作，插件不自动执行——先 `similars` 看清单，由人或 agent 逐对决定。

## 配置

`cordis.patch.yml` 同 id 覆写（见"已知坑"）：

```yaml
- id: dsh-loreskill
  config:
    repoDir: $DSH_HOME/loreskill/repo                  # DSH 专属技能仓（与 hermes 时代共享仓物理隔离）
    statsFile: $DSH_HOME/loreskill/skill_stats.json    # 空串=不记遥测
    sessionsDir: ~/.dsh/sessions                       # DSH 会话落盘目录
    topK: 5
    maxBodyChars: 12000
    maxTranscriptChars: 16000
    includeBodyInSearch: true                          # 词法检索是否计入正文
    retrieval: localembedding                          # localembedding(默认) | embedding | bm25
    embeddingBaseURL: http://127.0.0.1:8999/v1         # 本地 omlx（OpenAI 兼容）
    embeddingModel: Qwen3-Embedding-0.6B-4bit-DWQ      # 4B 全量超 omlx 内存上限用量化版
    embeddingApiKeyEnv: OMLX_API_KEY                   # 读环境变量，不存明文（omlx key 在 ~/.omlx/settings.json）
    rescanIntervalMs: 10000
    distillProvider: ''                              # 沉淀成稿 provider（DSH 模型目录 id；空=回退 config.yaml）
    distillModel: ''                                 # 沉淀成稿模型（DSH 模型目录 id；空=回退）
    promptIndexMaxSkills: 15                         # system prompt 索引条数上限（0=关闭索引）
    enrichTriggers: true                             # 沉淀时生成「用户可能的说法」触发短语注入正文（索引富化）
    distillReminderTurns: 10                         # 每 N 个用户轮次提醒 agent 沉淀一次（0=关闭）
    recallInject: true                               # 主动召回总开关（pre-step 检索注入）
    recallMinScore: 4                                # 召回 BM25 最低分（噪声~2 信号~6+，4 是实测分界线）
    recallMaxSkills: 2                               # 单次最多召回几个技能指针
```

- **泛化命名与描述（beta.7）**：judge/起名/成稿三级 prompt 都要求用「能力/问题类型」词汇
  （好：xlsx-batch-plotting；坏：zifu-changui-plot 这类领域实例/日期/项目名），
  description 先能力后实例 ≤90 字——未来会话用不同领域词汇描述同类问题也要能命中。
  judge 还会收到已有技能名单：同主题归并到已有名（靠同名去重防碎片），真正新颖才起新名。
## 版本控制（git 集成）

`gitCommit`（默认 true）：`save`/`distill`/`crystallize`/`scope` 写盘后自动 `git commit` 该技能目录（pathspec 限定，不碰仓内其他改动）。**仓还不是 git 仓库时自动 `git init`**（beta.21 起——Windows 实机 `git.skip` 刷屏的修复）；commit 缺身份时用 `-c user.name=loreskill` 一次性身份重试，不污染用户全局 git 配置。`
设计依据（Lauren 播客方法论）：纠正在上下文里会蒸发，写进 skill 文件才算数；仓必须版本控制+远端备份，防止机器/VM 重置丢技能。

- **安全边界**：只在技能仓向上 ≤3 层内且不是 $HOME 的 git 仓中生效（防止误提交进无关父仓）；只 commit 不 push；进程内互斥锁串行化，并发 save/tick 不会撞 index.lock 或 versions/vN 竞态。
## 体内沉淀（beta.21 起，取代外部自动管道）

**设计转向**：外部 evolve 式自动扫描（post-hoc 裁判重建 transcript）已移除——证据是它在 Windows 实机上碎片化爆炸（同主题测量技能裂变 7 个变体）。改为纯体内沉淀：亲历会话的 agent 是最好的作者，它带着完整上下文判断什么值得沉淀、怎么抽象。

- **主路径**：agent 调 `save` 亲手撰写技能（工具描述与反思提醒都引导这条路）；`cli` 参数把稳定命令固化成 `scripts/cli.py`。
- **降级路径**：`distill` 只在内容又长又杂、agent 自己写不动时用（代写模型 quality 取决于所选沉淀模型）。
- **内容边界**：distill prompt 严禁把「loreskill action=load」「召回提示」等元流程文字写进正文（beta.21 前 Windows 仓实锤污染——技能正文教模型调不存在的工具=字面乱调用）；save/distill 落盘前一律自动剥离（`stripLoreskillBoilerplate`）。
- **索引富化（`enrichTriggers`，默认开）**：沉淀时用沉淀模型生成 8-12 条「用户可能的说法」（口语/症状/错误信息/任务目标版）写入正文「## 触发短语」节——BM25 检索面实质扩大，零运行时成本，无 embedding 的机器同等受益。已带的技能跳过（幂等）。
- API key 解析链：`apiKey` 直给 → 进程环境变量 → `$DSH_HOME/.credentials.yaml` 的 `refs:` 段（宿主 provider 存的 key 也能复用）。

### embedding key 解析（beta.19 修复）

embedding 端点的 key 与沉淀模型走同一条解析链：`embeddingApiKeyEnv` 命名的进程环境变量 → `$DSH_HOME/.credentials.yaml` 的 `refs:` 段。**Electron/桌面宿主进程通常没有那些环境变量——必须把 key 写进 credentials refs**（如 `OMLX_API_KEY`），否则每个 embedding 请求 401 并静默回落 bm25。回落现在会落 `search.embedding_failed` 日志（此前只在工具返回的 warning 字段里，日志完全无痕）。注意：主动召回（pre-step 注入）在远端模式下有 4s 超时保护（关键路径不能挂死）——本地引擎 ~2ms 永远碰不到上限。

### 检索配置面统一（beta.26）

`retrieval` 三选一，选定的引擎**统一喂饱三个消费者**（search 排序 / 碎片查重 / 主动召回兜底）——不再有散落的独立开关：

| 模式 | 引擎 | 适用 |
|---|---|---|
| `localembedding`（默认） | 内置打包 bge-small-zh（24MB，2ms，离线） | 所有机器的默认，Windows 无 omlx 也满配 |
| `embedding` | 自配远端 OpenAI 兼容端点（omlx/vLLM） | 想用更大向量模型的进阶用户 |
| `bm25` | 纯词汇 | 显式关闭全部语义能力 |

**迁移注意**：旧配置 `retrieval=bm25` + `localEmbedding=true`（beta.25 前的默认组合）在 beta.26 后语义能力随 `bm25` 模式全关——想要语义请切换到 `localembedding`（新装用户默认即是）。旧 `localEmbedding` 布尔键与 `keyword` 模式值保留解析但不再生效（`keyword` 按 `bm25` 处理）。`embedding` 模式用户的远端配置行为不变。

### 体内沉淀反思提醒（beta.18 起）

每 N 个用户轮次（`distillReminderTurns`，默认 10，0=关闭）向 agent 注一条几十 token 的反思提示：「这段会话至今有没有值得沉淀的——有就用 save 亲手写」。这是 hermes 式反思触发器：agent 体内亲历会话，对什么值得沉淀的判断质量天然高于任何事后重建。文案明写「没有可沉淀的就忽略，不要为凑数硬写」；只数有真实用户文本的轮次（插件消息不算）；首次观察只记基线不提醒。

**协调机制**：提醒/`distill`/`save` 都带 dedupe 防线——同主题技能靠碎片合并（embedding cosine 或 jaccard）归并进已有版本而非平行繁殖。

### 沉淀模型回退链

`action=distill` 的模型来源按序：

1. 插件配置 `distillProvider` + `distillModel`——走 **DSH 模型目录**（与主会话/顾问插件同一份目录，设置页下拉选择），调用走 `ctx.llm.stream`，provider 的 key/端点由宿主管；
2. 都空 → 读 `~/.skillclaw/config.yaml` 的 `llm` 段（`api_base`/`model_id`/`api_key`/`api_mode`）——与 SkillClaw 引擎共用同一个模型配置；裸端点 key 解析链：apiKey 直给 → 环境变量 → `.credentials.yaml` 的 `refs:` 段；
3. 还没有 → distill 报可读错误，沉淀流程退回 `transcript` + `save`（主 agent 用自己的模型写 SKILL.md，始终可用）。

注意：插件**不调用** SkillClaw 的 evolve_server 管道（session_judge/summarizer/skill_verifier 是上游服务内管道），沉淀成稿只借它的模型配置，理解/提炼发生在 distill 模型或主 agent 自身。

> **跨机器安装注意**：全新机器上若不配置，`distill` 会回退到 `~/.skillclaw/config.yaml` 的 llm 段（通常是本机 127.0.0.1 网关）——网关没跑就是 `TypeError: fetch failed`。**装好第一件事：设置 → LoreSkill → 沉淀模型，从目录里选一个可用模型**（如 cpa/deepseek-v4-1-flash），或在 patch 里钉 `distillProvider`/`distillModel`。
- **稀疏存储**：GUI 保存时只把与「默认+patch 基线」不同的键写进用户层——未来 patch 改初值不会被旧快照吞掉。

### 技能仓目录（beta.10 起）

插件使用 **DSH 专属技能仓** `$DSH_HOME/loreskill/repo`（生产即 `~/.dsh/loreskill/repo`），不再与 hermes 时代的 `~/.skillclaw/local-share` 共享仓混用。三个路径默认值都感知 `DSH_HOME` 环境变量：

| 配置 | 默认 | 说明 |
| --- | --- | --- |
| `repoDir` | `$DSH_HOME/loreskill/repo` | 技能仓（<name>/SKILL.md 一层） |
| `statsFile` | `$DSH_HOME/loreskill/skill_stats.json` | 加载遥测 |
| `sessionsDir` | `$DSH_HOME/sessions` | 会话日志根（sessions/transcript/distill 用） |

**从 beta.9 及更早升级**：若你的用户层设置（设置页保存过）里显式存了 `repoDir`，用户层优先——行为不变、不会失联；想迁到新仓：把旧仓里的技能目录拷进新仓（或直接在设置页把 repoDir 改成新路径），旧仓原样保留不影响。

## 检索精度（beta.22：覆盖压分 + 触发富化双件）

BM25 的死穴是词汇重叠——闲聊里的常见词（这个/不要/怎么/方案）在技术正文里普遍出现，固定阈值在小仓校准完到大仓就失效（Windows 实证：41 轮 7 注入 0 加载，噪音训练模型无视召回）。beta.22 实机评估台（5 真实技能+6 碎片变体+3 干扰，8 口语 TP 查询+6 闲聊 FP 查询）发现并修复：

- **触发富化**（beta.21 已落地，beta.22 验证其必要性）：沉淀时 LLM 生成「用户可能的说法」写入正文——口语词汇桥进索引，真实查询覆盖率从 0.1-0.3 抬到 0.6+。
- **覆盖压分**：查询的 content terms（bigram/英文词）命中文档的比例低于 0.35 时分数 ×0.1，0.35-0.5 时 ×0.4。实测完美分离：真实查询覆盖全 ≥0.63，闲聊全 ≤0.38。

两件是同一设计的两半，单独上任何一个都不成立：只富化则噪音也涨分，只压分则未富化技能的口语查询被误杀。终验：富化仓 TP 8/8（最低 17.7 分）FP 0/6（最高 2.4 分）。精度优先是有意的——漏召静默，误召训练模型无视注入。

## 蒸馏输入净化（beta.22）

召回注入/反思提醒是插件消息不是会话内容——它们原样进 transcript 喂给沉淀模型，是 Windows 「技能正文抄入召回指引」污染事件的根因。beta.22 起 transcript 按消息 `source.kind` 过滤（`plugin`/`plugin:*` 全部排除），stripLoreskillBoilerplate 退为兜底且不再静默——剥离行数报告进工具结果与日志（`distill.strip` 事件）。

## 事件驱动反思提醒（beta.22，取代 cadence 版）

beta.18 的「每 10 轮提醒一次」训练模型无视提醒（无活干也问）。beta.22 起事件驱动：

- **工分累积**（tools/result 观测）：成功的执行类工具（bash/run_code/edit/write 等）+1 分；输出含验证证据（pass/✓/success/通过等）再 +1——验证过的工作双倍权重。
- **任务边界触发**：真实用户消息进入时，工分 ≥ `distillReminderMinWork`（默认 3）才提醒；触发后清零——同一批工作绝不重复提醒。
- **节流不触发**：`distillReminderTurns`（默认 10）只是两次提醒的最小轮距，0=整体关闭。
- 体内沉淀（save/distill 成功）实时清零——已经沉淀过的工作不再提醒。

## 碎片合并（beta.12 起）

沉淀入库前先查重：新成稿与仓里既有技能算相似度，**同主题但不同名**的碎片不再新建，而是 LLM 合并两版正文后并入既有技能（旧版自动归档 `versions/v<N+1>`，可回滚）。

- **语义模式**（`retrieval=localembedding` 或 `embedding`）：cosine 相似度 ≥ `dedupeThreshold`（默认 **0.80**）判碎片。阈值来自双模型实测校准：

  | 文本对 | 0.6B | VL-2B |
  | --- | --- | --- |
  | 同主题换皮表述 | 0.816 | 0.855 |
  | 真实碎片对（本会话仓实证） | 0.825 | 0.797 |
  | 同领域但不同任务 | 0.718 | 0.763 |
  | 完全无关 | 0.378 | 0.427 |

  0.80 在两款模型上都收齐真碎片、且对最难负样本（同域不同任务）保留 0.04+ 余量。
- **bm25 模式**：Jaccard token 重叠（name+description，阈值 0.5）兜底——保守设计，宁可漏判不可错并，只能抓措辞高度重合的碎片，抓不到换皮表述。
- 语义引擎故障时静默回落 Jaccard（日志 `dedupe.embedding_failed`）；语义正常但无命中时**不再**回落（避免共享技术词汇误并）。
- 合并保留被并入技能的管理键（`name`/`scope`/`workspace`/`originWorkspace`/`status` 以原值为准，LLM 成稿无权改）；「历史教训」小节强制取并集。
- 精确同名不走合并——由 `overwrite=true` 或自动沉淀的 skip 逻辑处理。
- 触发路径全覆盖：`distill` 工具动作、自动沉淀 auto 模式、候选 approve、会话内 submit；合并事件记日志 `dedupe.merged`（含相似度与方法）。

## 设置卡片（settings.section）

设置弹窗左侧导航多一个 **LoreSkill** 页签，配置键分五组（技能仓/检索/沉淀模型[可选]/自动沉淀/会话沉淀）可直接编辑；沉淀模型是 `sessionController.modelCatalog()` 的下拉（optgroup=provider），与主会话/顾问插件同一份目录。每项白话标题 + key 名 + 一行效果说明；embedding 三个字段仅在 retrieval=embedding 时展开。

三层配置合成（与 dsh-mastermind 相反，用户拍板版）：

- **默认**（config.ts DEFAULT_CONFIG）→ **组合层**（cordis.patch.yml config:，仅作初始值）→ **用户层**（<DSH_HOME|~/.dsh>/loreskill/settings.json，GUI 写回，最高优先）。
- 全字段可编辑、无锁定。patch 只在用户层没存过某键时提供初始值；卡片回读的即合成后生效值。
- 注意：保存一次会把卡片上全部有效值写进用户层——之后 patch 再改这些键不生效（GUI 是主）；要恢复 patch 生效就删 settings.json。
- 保存走 POST /api/dsh-loreskill（{config}）→ sanitizeUserConfig 白名单+类型校验，未知键剥到 ignored 并在界面回显 → writeUserConfigSync 落盘 → 活应用（repo.configure 换根即失效缓存）。重启后从用户层恢复。

## 面板（client 半）

左侧栏「全局面板」里多一个 **LoreSkill** 入口 → 打开全局 main 面板页：

- 技能表格：名称 / 描述 / 资源目录 / **加载次数**（读 statsFile 的 inject_count）。
- 过滤框客户端过滤；**刷新**按钮走 host API 重新拉表（repo 有 10s 重扫缓存）。
- 点行展开 → `GET /api/dsh-loreskill?view=load&name=X` 拉 SKILL.md 正文预览（截 4000 字）。

数据通道 `src/api.ts`：`ctx.inject(['webServer'])` 挂 `/api/dsh-loreskill`
（?view=list|load），`trustedRequest` 只信回环 + 同源。client 代码在
`src/client/`，构建时转 CJS 装进 `window.__ModuleLoader__` 壳（照
dsh-mastermind）；package.json `dsh.client` 声明 + `./client` export。

## 向量召回双门（beta.28）

绝对阈值对向量召回**结构性失效**（生产实测）：向量空间里「最相近的邻居」
永远存在——无关查询的 top1 相似度（0.657）可以比真命中（0.654）还高，
压缩向量空间中技术中文 topical 相似度 dominate，任何固定阈值都分不开真假。

但 **margin（候选分超出其余候选均值的幅度）完美分离**：

| | 无关噪音 margin | 真命中 margin |
|---|---|---|
| VL-2B（远端） | ≤0.054 | ≥0.113 |
| bge-small-zh（内置） | ≤0.079 | ≥0.101 |

无关查询全体候选挤在一起（矮子拔将军），真命中时技能从分布里跳出来。
因此向量兜底注入需同时过两门：

- **绝对地板** `localEmbeddingThreshold`（0.42）——杀全体贴地的低分垃圾；
- **margin 门** `recallEmbedMargin`（0.09）——杀压缩空间的假朋友，设为 0 关闭。

夹具回归（生产实测分布重构）：`node tests/embed-margin.mjs`。

## 向量引擎子进程隔离（beta.27）

**事故背景**（Windows 实锤）：`@huggingface/transformers` 硬依赖 sharp，
在宿主进程内加载会把 sharp 0.34.x 的 `libvips-42.dll` 映射进 DSH 宿主；
应用自带 sharp 0.35.x 的 libvips 版本不同——Windows 同名 DLL 一进程只载
一份，后加载方符号对不上直接 `ERR_DLOPEN_FAILED`，应用的图像管线
（截图等）当场死亡。

**架构**：向量引擎整体搬进独立子进程 `lib/embed-worker.mjs`：

- 宿主侧 `local-embed.ts` 只做 IPC：`spawn(process.execPath, worker,
  { ELECTRON_RUN_AS_NODE: 1 })`——Electron 二进制以纯 node 模式运行
  worker（普通 node 宿主该变量无害），stdin/stdout 换行 JSON 协议；
- transformers / sharp / onnxruntime **永不进入宿主进程**——同名 DLL
  冲突在建模上不可能发生，且对应用未来任何 sharp 版本免疫；
- 红利：onnxruntime ~200MB RSS 不占宿主内存；macOS 退出时 onnxruntime
  的 mutex lock 拆卸崩溃不再沾宿主；
- 弹性：worker 崩溃 → 状态转 failed、安静降级纯 BM25，冷却后可重试；
  配置变更/插件 dispose 都会杀掉子进程，不留孤儿；
- 状态机与对外 API 不变（`idle/loading/ready/failed`），recall/search/
  dedupe 消费方零改动。

**Windows 用户注意**：beta.27 起不再需要任何 sharp 桥接/override 修复
（beta.26 及之前的临时方案），已做的桥接留着无害也可移除。

## 从 dsh-skillclaw 迁移（beta.20 起改名 loreskill）

beta.20 起插件更名 **dsh-loreskill**（工具名 `loreskill`，仓 github.com/bunpai/dsh-loreskill）。旧 URL 由 GitHub 重定向，已装实例不炸，但建议换名安装。

**升级步骤**：

1. 退出 DSH。
2. 把数据目录改名（保住 stats/auto-distill 记忆/日志连续性）：
   - macOS/Linux: `mv ~/.dsh/skillclaw ~/.dsh/loreskill`
   - Windows: 把 `%USERPROFILE%\\.dsh\\skillclaw` 重命名为 `loreskill`
3. 更新安装：`dsh plugin --profile <profile> add "github:bunpai/dsh-loreskill#v0.1.0-beta.20"`（link: 安装直接重启即可）。
4. 技能仓内容：仓内技能若引用了 `skillclaw` 工具名，批量替换为 `loreskill`（`sed -i '' 's/skillclaw/loreskill/g' */SKILL.md`）。
5. 重启后验证：设置页应显示 LoreSkill；日志在 `~/.dsh/loreskill/logs/loreskill.jsonl`。

注意：`settings.json` 里的用户层键无需改动（键名没变）；若你 pin 了 `repoDir` 到 `~/.skillclaw/...`（共享仓），该路径不受改名影响。

## 安装

### 安装时 pnpm 提示 ignored build scripts？

可安全忽略。实测验证（v1.0.0 干净环境）：`onnxruntime-node` 自带各平台预编译二进制无需 postinstall；`sharp` 仅图像任务使用而本地向量引擎是纯文本 feature-extraction，从不 import 它（且引擎整体隔离在子进程，即便加载失败也不污染宿主）。模型随包分发（models/ 目录），首次使用无需联网下载。

### 从 GitHub 安装（推荐，跨机器）

在目标机器的某个 profile 里（以 headless 为例；desktop 走 GUI 插件管理）：

```bash
dsh plugin --profile <profile> add "github:bunpai/dsh-loreskill#v0.1.0-beta.1"
```

`add` 会自动把 `dsh-loreskill` 写进 `dsh.profile.bundles` 并装好依赖（实测 dsh 0.2.0-rc.2）；
个别版本若无此行为，手动把插件名加进 bundles 数组再 `dsh plugin --profile <profile> install`。


pin 到 tag（`#v0.1.0-beta.1`）拿到的是 beta 定格；追新用 `#main`。
prebuilt `lib/` 已提交进仓，github: 安装**不需要**在目标机器上构建。

### 本地开发安装

```bash
git clone https://github.com/bunpai/dsh-loreskill.git
cd dsh-loreskill && npm install && node scripts/build.mjs   # tsc transpile → lib/
dsh plugin --profile <profile> add "link:$(pwd)"
# 手动把 "dsh-loreskill" 加进该 profile package.json 的 dsh.profile.bundles，然后：
dsh plugin --profile <profile> install
```

### 平台说明（Windows / macOS / Linux）

- **zstd 解压**：会话日志是多帧串联 zstd。Node ≥22.15 走内置 `node:zlib` 逐帧解压，**零外部依赖**；Node <22.15 回退 PATH 上的 zstd CLI（Windows：`winget install Facebook.Zstd`）。
- 解压链不可用时 `action=sessions` 会显式返回 warning（不会静默返空）。
日志与诊断

插件运行日志写在 **`<DSH_HOME|~/.dsh>/logs/loreskill/loreskill.jsonl`**（JSONL，

每条日志带 `src` 实例标记：`plugin@<version>` 为真实插件实例，`direct` 为裸 import 的测试/脚本。面板漏斗只聚合 `plugin@*`，测试进程即使误写进同一日志文件也不会污染转化率统计（beta.14 起）。
超 512 KiB 轮转成 `.1` 只留一代）。记的是元数据——插件加载横幅（版本/平台/生效
配置/关键路径）、每次工具调用的动作/成败/耗时、自动沉淀 tick 摘要、候选与提交操作、
API 500——**绝不写技能正文、会话内容、query 文本或密钥**。

排障时不用手动翻文件：设置 → LoreSkill 卡片底部 **「复制诊断信息」** 一键复制
版本、生效配置、用户层、路径和日志尾部 100 行，粘贴发给开发者即可（内容可自查，
无敏感信息）。等价 API：`GET /api/dsh-loreskill?view=diag`。


## 跨平台（Windows / Linux / macOS）

- zstd 解压链优先用 Node ≥22.15 原生 `node:zlib`（逐帧拼接多帧日志），CLI `zstd` 仅作回退——Windows 无需装 zstd
- 配置/技能文件解析全部 CRLF 容错；`~` 与 `~\` 两种写法都展开
- 文件原子写带重试（Windows AV/索引器短暂锁文件）
- git 调用 `windowsHide` + 失败静默降级（无 git 不影响核心功能）
- 技能名规则 `[a-z0-9][a-z0-9-]{0,63}` 天然规避 Windows 非法字符

## 已知坑（实测踩过）

1. **patch 分层整体替换**：包内 `cordis.patch.yml` → profile patch → home patch
   （`~/.dsh/` 或 `$DSH_HOME/`），**同 id 的 config 后者整体覆盖，不是深合并**。
   在 profile 层配了 `repoDir` 又在 home 层只写 `statsFile`，会把 repoDir 顶回默认。
2. **沙箱**：插件进程与 agent 同走 workspace-write，写工作区外路径可能被 EPERM——
   测试把 `repoDir`/`sessionsDir`/`statsFile` 指到 `/tmp` 或用独立 `DSH_HOME`；
   live 要写入共享仓需用户批准或放宽该目录。
3. **lossless-JSON**：工具返回值里任何 `undefined` 字段会被 harness 整包拒收，
   且报错不含真正错误信息——所有可选字段必须条件展开。
4. **embedding 依赖本地 omlx**：`retrieval: embedding` 且 omlx 未启动时
   每次 search 会走 HTTP 超时（30s）再回落 bm25——查询变慢但不断路。Qwen3-Embedding-4B
   全量（7.87GB）超 omlx 默认内存上限，实测用 0.6B-4bit-DWQ（dim=1024，~2s）。
   omlx API key 在 `~/.omlx/settings.json` 的 `api_key` 字段。

## 测试脚本（scripts/）

| 脚本 | 覆盖 |
|---|---|
| `smoke.mjs` | list/search/load 基础冒烟 |
| `smoke-stats.mjs` | stats 落盘 schema |
| `test-real-merge.mjs` | 与真实 ~/.hermes/skills/skill_stats.json 合并（不丢字段） |
| `test-concurrent-stats.mjs` | 20 并发 inject 的读-改-写表现（丢更新但 JSON 完整，与上游一致） |
| `test-distill.mjs` | sessions/transcript/save/crystallize 全链路单测 |
| `test-bm25.mjs` | keyword/BM25/embedding 三模式排序对比 + 宕机回退（需 OMLX_API_KEY） |
| `test-save-crys.mjs` | save→crystallize 缓存链 + 缺失名错误路径 |
| `test-edge.mjs` | repoDir 缺失等边界 |
| `e2e-*.sh` | 隔离 `DSH_HOME=/tmp/...` 的 headless 真实 agent 端到端 |

## 召回输入净化（beta.23：机器噪音 kind 过滤）

live 误诊链实证：会话消息流里 `user/message` 的 `source.kind` 有大量机器噪音——
`skill-catalog`（整本技能目录 31K 字符！）/`runtime-context`/`time-context`/`dsh-mnemon`/
`user-approval`/`model-selection`/`subagent-settled`/`tool-jobs`。beta.22 前只滤 `plugin:`
前缀，噪音全参与打分，双向危害：

1. **稀释真命中**：噪音挤占 800 字符查询预算，覆盖比例被稀释，beta.22 的覆盖压分
   反过来误杀真命中（实测正确技能 16.4 → 4.4 压线）。
2. **喂出假命中**：噪音文本里的 DSH/plugin/配置词汇让元技能（test-workflow、
   skill-distillation 这类）蹭分误注入——用户侧观感「注入的都是不相关的旧技能」。

修复：召回查询构造与反思提醒的任务边界判定改用 **allowlist**——只计 kind 缺失/为空/
`user`/`schedule`/`goal` 的消息，其余全部排除。精度优先：漏召静默无害，误召有害。
回归用例锁定「同轮混入噪音后注入结果与无噪音完全一致」。

同期修复：测试脚本 `DSH_HOME` 强制覆盖（shell 会继承 live `DSH_HOME`，`??=` 永不生效，
测试夹具写入 live 日志的污染事故根因）。

## 本地向量语义召回（beta.24）

**问题**：BM25 是词汇匹配——中文口语（「在测试环境下测试」）与英文 kebab-case
技能名（dsh-plugin-test-workflow）之间有跨语言词汇鸿沟，真命中打不出分数。
beta.22 时代这类命中靠机器噪音词汇偶然搭桥，beta.23 净化噪音后鸿沟裸露。

**方案**：插件内置 transformers.js + 量化 ONNX 小模型（默认
`Xenova/bge-small-zh-v1.5`，2400 万参数中文优化，q8 量化 24MB），完全本地、
无服务依赖、离线可用：

- **两层检索**：BM25 快速路永远先行（毫秒级）；BM25 全落空且本地向量启用时，
  按语义补召回（cosine ≥ `localEmbeddingThreshold`，默认 0.42；实测真命中
  0.49-0.54 vs 无关噪音 0.31-0.36）
- **性能**：热推理 ~2ms/条（远端 embedding 服务 ~400ms）
- **模型随包内置（beta.25 起）**：默认模型打包在插件 `models/` 目录（23MB），
  安装即得——零运行时下载、离线可用、不依赖 HuggingFace 可达性（Windows/国内
  网络的关键路径），冷启动 ~150ms。仅在自定义 `localEmbeddingModel` 为其他模型时
  才走运行时下载（缓存 `~/.dsh/loreskill/models`，镜像可配）
- **失败静默**：模型未就绪/下载失败/加载异常 → 安静回退纯 BM25，永远不会比
  没装这功能差；坏配置 10 分钟冷却后才重试
- **可观测**：`recall.inject` 日志带 `method=bm25|embed` 字段，转化率分开归因
- **跨平台统一**：Windows 机器没有 omlx 也能用语义召回（onnxruntime-node
  自带三平台 N-API 预编译二进制）

**配置键**（检索 fieldset，beta.26 起由 `retrieval=localembedding` 统一驱动）：
`localEmbeddingModel`、`localEmbeddingThreshold`（0.42）、`localEmbeddingMirror`
（国内可填 `https://hf-mirror.com/`）。旧 `localEmbedding` 布尔键废弃不再读取。

**成本**：依赖安装体积 287MB（onnxruntime-node 三平台二进制同包，一次性，
pnpm store 跨项目去重）；加载后 RSS 约 200MB。不用向量就关掉开关，只占磁盘不占内存。

**已知瑕疵**：onnxruntime-node 在 macOS 进程退出时偶发 `mutex lock failed`
原生崩溃——发生在退出拆卸阶段，运行期无影响，宿主退出时基本不可见。

## LoreSkill 侧约定（本地 0.4.0 + 用户改动版）

- 共享仓实体：`<name>/SKILL.md` + `versions/`（本插件忽略 versions/）
- 遥测消费端：`skill_manager.py` `retrieve()` 按 embedding×effectiveness 加权 /
  template 按 effectiveness 排序；`push` 质量门
  `push_min_injections=5` / `push_min_effectiveness=0.3`（`--no-filter` 可绕）
- 会话演化数据另走 `record_dir` 下 `conversations.jsonl`/`prm_scores.jsonl`
  （本插件暂未产出，如需接演化回路见会话压缩纪要）

## 召回精度（beta.13 起）

BM25 打分对 **CJK 单字 token 降权至 1/4**——单字不携带语义，是短消息假阳性的噪声主力；bigram 与英文词保持全权重。实测校准（7 技能仓）：

| 查询类型 | 降权前 | 降权后 |
|---|---|---|
| 闲聊/元讨论（假阳性） | 4.5–6.4（误破阈 4） | 1.3–3.3（正确沉默） |
| 真实任务（真命中） | 6.8–16.3 | 5.3–10.4（稳定触发） |

已知限制：单文档仓（N=1）时 idf 无区分度、绝对分数压缩，召回基本不触发——仓里至少保持 2 个以上技能才有意义。

### 召回家族折叠与重复加载警告（beta.21 起）

- **家族折叠**：召回候选按名字 token 集 Jaccard≥0.5 聚簇，簇内只留分数最高的一个代表注入——同主题技能的多个变体不再挤占 `recallMaxSkills` 名额（Windows 实机教训：测量家族 6 个变体一次注入 4 个）。
- **重复 load 警告**：同 agent 同会话第 2 次起 load 同名技能，正文前插入警告（「内容与之前完全相同——如果忘了内容，是你自己的上下文被压缩了，用 read 工具读文件更省 token」）。Windows 实机压缩后失忆重复加载（同技能 8 步内 load 两次）的缓解。
- **召回提示文案**：beta.17 起明示「即使能直接读文件也请走 load——inject_count 遥测是技能演化（排序/合并/淘汰）的唯一数据来源」。
