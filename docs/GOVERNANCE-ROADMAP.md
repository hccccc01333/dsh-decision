# DSH Decision — 长期治理架构（v1.4–v3.0）

> 文档状态：架构提案与验收基线，不是已实现功能清单。  
> 日期：2026-12-23。项目基线：DSH Decision 1.3.0。  
> 目标宿主：DSH `0.3.0-rc.2`。  
> **实测提醒**：本次读取 `$DSH_INSTALL_DIR/..` 时，实际安装的 `@deepseek-ai/dsh*` 包均为 `0.3.0-rc.5`，且本机 `D:/deepseekharness` 下未发现第二份 `dsh-tools` 副本。为了核对目标宿主，另从 npm registry 拉取正式 `0.3.0-rc.2` 包的类型声明到临时目录（未写入仓库）进行对照；下表 `file:line` 以安装包 `rc.5` 的可读源码/实现为主，`rc.2` 的对应公开签名列于 §3.0。行为细节（尤其 approval、pipeline、workspace 记录）只对 `rc.5` 做了实现级核验，v1.4 的第一道门必须在真实 `rc.2` 宿主上重跑接口验收，见 §12.0。

## 1. 产品定位

**DSH Decision — The Decision Layer for AI Agents。**

它不是一个更大的聊天界面，也不是第二个 Agent 运行时。它是在 DSH 原生的会话、工具与 UI 扩展点上增加的一层：把 Agent 已经做出或即将做出的选择显式化，让人类能审阅、约束、干预、留痕，并在必要时恢复。

- **v1.3 以前：discovery / correction。** 发现可见输出里的隐含决策，提供原文证据、可替代选项，把用户选定的修改作为正常 user-role 消息经 `Agent.followup()` 送回当前会话，并在下一轮可见输出里核验。它解决的是“AI 默认替我做选择，我看不见、改不动”。
- **下一阶段：decision governance / human-agent control。** 解决的是“选择已经被看见之后，如何让规则在动作发生前生效，偏差如何被发现，谁在何时基于什么证据做了什么干预，以及哪些恢复是真实可做的”。核心不只是卡片，而是**契约、门控、分级干预、审计和可验证的恢复边界**。
- **仍然遵守插件红线**：不做独立 Agent runtime、独立后端、向量数据库、知识图谱平台、独立执行引擎或模型训练管线。所有新能力复用 DSH；插件只拥有决策域状态、策略与必要的持久化索引。

治理层的判断顺序固定：

1. 先看宿主有没有对应能力；没有就不能声称拥有。
2. 再看是宿主的“控制点”还是插件自己的“策略推理”。
3. 任何会影响工具执行的决定，必须绑定可回放的证据引用（`sessionId + seq` 或 `callId`）。
4. 任何“已经核验”只能来自后续可见输出、宿主返回结果或明确的宿主状态；推断一律标成推断。

## 2. 版本目标一览

| 版本 | 主题 | 必须交付的结果 | 明确不承诺 |
|---|---|---|---|
| v1.4 | Control Foundation | 证据定位可用；插件自有、可校验的决策审计链；跨手动/自动调用的硬调用预算；真实桌面与 Web 的点击级 E2E | 事务级回滚、完整暂停/恢复、任意跨面板滚动 API |
| v1.5 | Governance P0 | Decision Preview、Decision Contract、确定性约束检查、Decision Gate、分级干预；每项写清数据模型与路由 | 全自治策略、自动改写工具参数、任意命令语义分析 |
| v2.0 | Topology & Adaptation | Decision Graph、Decision Memory、Decision Drift；基于会话事件建立可追溯图与偏差发现 | 宿主级依赖图、向量检索、读心式意图推断 |
| v2.5 | Counterfactual & Recovery | Decision Simulation、Decision Rollback（分级）、受约束的 generative UI | 无副作用的真实工具执行模拟、事务回滚、任意代码生成 UI |
| v3.0 | Protocol & Benchmark | 可交换的治理协议草案、可复现的 benchmark 套件与评分口径 | 宿主原生协议/基准服务、未经验证的跨版本兼容性 |

## 3. 宿主能力基线：已核实、部分可用、未核实

判定词只描述**宿主能力**，不表示插件功能已经实现：

- **verified**：安装包里找到公开/可注入的接口与实现，语义足以支撑所述控制点；仍需插件开发与真机测试。
- **partial**：宿主提供部分原料或控制点，但不足以直接达成完整能力，必须依靠插件建模、推断或额外适配。
- **unknown**：在已检查的安装包内没有找到可依赖的接口或实现，不能写进 v1.x 承诺。

### 3.0 `0.3.0-rc.2` 公开签名对照

以下均在正式 npm 包的 `.d.ts` 中核实到；它们证明目标宿主提供了对应接口，不替代在真实 `rc.2` 进程中验证运行时语义：

| 目标宿主接口 | `rc.2` 声明证据 | 与本文 `rc.5` 源码证据的对应 |
|---|---|---|
| `tools/pre-execute` / `post-execute` / `result` 事件与 `.d.ts` 注释 | `@deepseek-ai/dsh-tools@0.3.0-rc.2/lib/types/events.d.ts:8-17,40,48` | 同名 waterfall/emit 语义与 `dsh-tools/src/events.ts:8-49` 一致 |
| `PreToolDecision` 四分支与 `input rewriting is excluded` | `@deepseek-ai/dsh-tools@0.3.0-rc.2/lib/types/contracts.d.ts:425-448` | 对应 `dsh-tools/src/contracts.ts:472-485` |
| `ToolsService.guard` / `checkGuards` | `@deepseek-ai/dsh-tools@0.3.0-rc.2/lib/types/index.d.ts:257-263` | 对应 `dsh-tools/src/index.ts:578-599` |
| `PreStepDecision`、`agent/pre-step`、`steer/followup/inject/cancel`、`agent/assistant-stream`、`agent/turn-stopping` | `@deepseek-ai/dsh-agent@0.3.0-rc.2/lib/types/runtime-types.d.ts:117-124,185,220,228,237,333-340,402-405,423-427` | 对应 `dsh-agent/src/runtime-types.ts:138-146,205-213,247-271,339-351,401-418` |
| `session/event` 与 `session` 读取/追加接口 | `@deepseek-ai/dsh-session@0.3.0-rc.2/lib/types/index.d.ts:68`；`lib/types/session.d.ts:76,146,155,186` | 对应 `dsh-session/src/index.ts:63-75`、`src/session.ts:92-99,131,181-189,205-223` |
| 会话事件词汇、来源、工具调用/结果 | `@deepseek-ai/dsh-session@0.3.0-rc.2/lib/types/types.d.ts:81,96,112-116,294,329,353,373` | 对应 `dsh-session/src/types.ts:113-133,303-385` |
| approval 审计事件与一次性 outcome | `@deepseek-ai/dsh-user-approval@0.3.0-rc.2/lib/types/types.d.ts:26,37-50,55` | 对应 `dsh-user-approval/src/types.ts:32-59` |
| workspace changes 仅 `summary` / `diff` | `@deepseek-ai/dsh-workspace-changes@0.3.0-rc.2/lib/types/types.d.ts:89-101,108-112`；`lib/types/index.js:23-24,87-88` | 对应 `dsh-workspace-changes/src/types.ts:78-107`、`src/index.ts:52-58,118-122` |
| Chat slot props 内的 `loadThrough` / `forkAt` / `chatScroll` | `@deepseek-ai/dsh-client-ui-chat@0.3.0-rc.2/lib/types/client/contract/slots.d.ts:207,307-313,332` | 对应 `dsh-client-ui-chat/src/client/contract/slots.ts:333-370` |
| 右栏 `openTab` / `focus` | `@deepseek-ai/dsh-client-ui-sidebar-right@0.3.0-rc.2/lib/types/client/service.d.ts:199,213,249` | 对应 `dsh-client-ui-sidebar-right/src/client/service.ts:255-303` |

### 3.1 工具执行控制点

| 能力 | 实测证据 | 精确语义与限制 | 判定 |
|---|---|---|---|
| 执行前门控 | `dsh-tools/src/events.ts:8-18`；`dsh-tools/src/pipeline.ts:314-344` | `tools/pre-execute` 是 `@mode waterfall`，在 dispatch 前运行；默认 `next()` 委托为 allow；可返回 deny / cancel / ask。流水线在决定不是 allow 时直接生成拒绝或取消结果，不进入工具体。 | verified |
| 预执行决定类型 | `dsh-tools/src/contracts.ts:472-485` | `PreToolDecision = allow \| deny{reason,info?} \| cancel \| ask{reason?,displayReason?}`。**明确排除 input rewriting**：门控能拒绝/询问/取消，不能悄悄把参数改成另一个值。 | verified |
| 审批升级 | `dsh-tools/src/pipeline.ts:556-608`；`dsh-user-approval/src/types.ts:32-76` | `ask` 通过可选的 `ctx.get('approval')` 服务解析；`allowed-once` 才放行；`rejected/cancelled/unavailable` 均拒绝；无 approval 服务或无 agent 时降级为拒绝。审批请求只带 `toolName/callId/reason/displayReason/signal`，`displayReason` 不入审计持久化。 | verified |
| 单调 guard | `dsh-tools/src/index.ts:578-599` | `ctx.tools.guard(ToolGuard)` 在 pre-execute 与审批之后求值；只能返回拒绝理由或 `undefined`，没有 allow 结果，后续监听者不能把一次拒绝翻回允许。适合“不可协商”的硬约束；不支持 ask 的交互语义。 | verified |
| 执行后观测与纠偏 | `dsh-tools/src/events.ts:19-49`；`dsh-tools/src/contracts.ts:487-495` | `tools/execute` 只允许 wrapper 替换 `exec.signal`；`tools/post-execute` 可在结果后 accept/replace/block；`tools/result` 发出冻结的最终结果。**post-execute 发生在副作用之后**，block 只是把结果变成错误并附纠正上下文，不能撤销已执行工具。 | verified，但不可当作事前拦截 |
| 工具调用载荷 | `dsh-tools/src/contracts.ts:249-330` | `ToolExecution` 在进入 policy 前包含 `callId`、`name`、已解析并冻结的 `arguments`、可选 `agent`、`signal`、`host`。不能读取隐藏推理；不能假设没有 agent 或远程 host 的调用能被本地插件完整理解。 | verified |

### 3.2 Agent 与回合控制点

| 能力 | 实测证据 | 精确语义与限制 | 判定 |
|---|---|---|---|
| 步骤进入前拒绝/替换消息 | `dsh-agent/src/runtime-types.ts:138-146,339-351` | `agent/pre-step` 是 waterfall，返回 `{kind:'reject'}` 或 `{kind:'enter',messages,...}`；可拒绝拟议步骤或替换进入该步骤的用户消息。拒绝后该轮以无 step 结束；被 claim 的消息既不入 surface 也不再作为 `user/message` 发出（同文件 `319-329`）。 | verified |
| 正常修订通道 | `dsh-agent/src/runtime-types.ts:247-252`；项目 `src/host/index.js:685-691` | `Agent.followup(UserMessage)` 排队普通下一轮并唤醒 driver。现有修订只经此通道、只用普通 `user` 来源消息；治理干预不得伪装成用户修订。 | verified |
| Steering | `dsh-agent/src/runtime-types.ts:254-261` | `Agent.steer(UserMessage)` 将消息送到**最近的 step 边界**；空闲时会起一轮；运行中不会立刻中断已经开始的工具；被拒绝的步骤会让 steering 留在 inbox，取消/销毁可能丢弃。 | verified |
| 静默上下文 | `dsh-agent/src/runtime-types.ts:263-271` | `Agent.inject(UserMessage)` 排队到下一个 pre-step，不唤醒 driver；可能错过 pre-step 已 claim 的请求。 | verified |
| Turn stop 边界 | `dsh-agent/src/runtime-types.ts:401-418` | `agent/turn-stopping` 在 turn 将关闭前 awaited；监听者可**通过 `agent.steer()` 阻止关闭**，机器重读 inbox。它不是硬 veto；`ToolRunContext.concludeTurn()` 也只发生在成功工具结果上（`dsh-tools/src/contracts.ts:350-367`）。 | verified，但只是停止边界/追加一步机制 |
| 取消当前活动 | `dsh-agent/src/runtime-types.ts:44-50,205-213` | `Agent.cancel(cause,{keepInbox?})` 会清空或保留队列并中止当前 turn/任务；`whenIdle()` 等整个活动静止；**没有 pause/resume API**。没有待处理活动时 cancel 是 no-op。 | verified；pause/resume unknown |
| 流式可见输出 | `dsh-agent/src/runtime-types.ts:391-400`；`dsh-session/src/types.ts:331-349` | `agent/assistant-stream` 是进程内瞬时事件；最终以带完整 stream 的 `assistant/message` 或 `assistant/attempt` 提交。流式内容不是最终事实，也不是内部推理。 | verified |
| 状态变化 | `dsh-agent/src/runtime-types.ts:129-136,301-310` | `agent/status` 只暴露 `idle` / `running`，不是可恢复的 paused 状态。 | verified |

### 3.3 可审计的会话历史

| 事实 | 实测证据 | 对治理层的意义 |
|---|---|---|
| 日志是追加式事实源 | `dsh-session/src/types.ts:276-282` | 事件是 lossless JSON、sequence 连续；插件可以引用宿主事件，而不是把整段对话复制进决策状态目录。 |
| 核心事件词汇 | `dsh-session/src/types.ts:283-302,303-338,356-385` | 含有 `turn/start`、`turn/end`、`step/start`、`step/end`、`user/message`、`assistant/message`、`tool/call`（callId、name、原始 arguments 字符串）、`tool/result`（关联 message、error、meta）。这足以给审计、核验、偏差与图谱提供原始索引。 |
| 实时订阅是提交后通知 | `dsh-session/src/index.ts:63-75`；`dsh-session/src/session.ts:122-131` | `session/event` 在日志提交后 fire-and-forget 派发，监听器失败不会回滚已提交事件。治理核对必须以日志/明确回执为准，不能把“监听器收到”误当“工具副作用已确认”。 |
| 插件可读历史 | `dsh-session/src/session.ts:92-99,122-131,181-189,205-223` | `readEvents(fromSeq,toSeqExclusive)` 返回不可变读快照；`append` 接受 JSON 可序列化事件；`requestHeader()` 获取当前请求配置；`deriveMessages()` 派生可见消息投影。 |
| 插件自定义事件有持久化兼容门槛 | `dsh-session/src/known-event-types.ts:8-20` | 出仓库插件事件不在 `KNOWN_SESSION_EVENT_TYPES`；持久化读取要求未知事件带 `ignorable` 兼容标记。**v1.4 的决策审计默认写独立 JSONL，不往会话日志塞未验证的 `decision/*` 事件。** |
| approval 自带审计事件 | `dsh-user-approval/src/types.ts:34-59` | `approval/asked` 与 `approval/decided` 是 log-only audit，能证明问过谁、工具、callId、理由和结果；它不是 Decision Contract 的完整结构化审批。 |
| 会话谱系有限 | `dsh-session/src/types.ts:113-133,150-154` | header 只有 `parentSession`、`origin: subagent \| side \| rewind` 等会话来源信息，不等于决策依赖图，也不是文件回滚。 |

### 3.4 文件变更与“回滚”容易混淆的边界

| 事实 | 实测证据 | 结论 |
|---|---|---|
| `session-checkpoint-policy` 是持久化检查点 | `dsh-session-checkpoint-policy/src/index.ts:20-37,52-75` | 在模型请求或顶层工具体前 `flush` 会话日志，失败时 fail-closed。它保证“已记录请求/调用不丢”，**不是撤销操作、不是文件快照、不是事务回滚**。 |
| workspace changes 能给出变更摘要和差异 | `dsh-workspace-changes/src/index.ts:1-9,118-122,148-192`；`src/types.ts:24-40,56-97` | 顶层 turn 起止做 git 快照；无 git 时只记录 file-tool 编辑；文件工具编辑前后有整文件捕获。服务只在 live Session 生命周期内提供 `summary(sessionId, seq)` 与 `diff(sessionId, seq, index, signal)`。 |
| workspace changes 不提供写入/恢复 | `dsh-workspace-changes/src/types.ts:78-97` | `WorkspaceChanges` 只有 summary 和 diff，没有 restore/apply/rollback。Session disposed 后返回 `undefined`（同文件 `84`、`93`）。最多能作为“文件语义撤销计划”的输入，不能声称已能恢复文件。 |
| 文件捕获有硬上限 | `dsh-workspace-changes/src/index.ts:35-58` | 默认 `maxFileBytes=2 MiB`、`maxFiles=500`、diff 超时 `100 ms`；超限/二进制/无 git 场景会降级，不足以承诺无损全量撤销。 |
| 会话分支不是回滚 | `dsh-client-ui-chat/src/client/apply.ts:322-331`；`dsh-client-ui-workspace/src/client/navigation.ts:340-355` | `forkAt(seq)` 通过 `uiWorkspace.forkSession(...,{atSeq})` 开一个子会话并打开；它不还原工作区文件，也不撤销已完成工具动作。 |

### 3.5 UI 扩展面，以及证据跳转的真实缺口

| 能力 | 实测证据 | 精确结论 |
|---|---|---|
| 右栏 tab 控制器 | `dsh-client-ui-sidebar-right/src/client/service.ts:255-303,326-369` | 公开控制器有 `openTab`、`focus`、`openResource` 等；现有 Decision 右栏面板可继续复用。 |
| Chat 插件挂载面 | `dsh-client-ui-chat/src/client/apply.ts:256-337` | host 注册 `conversation.view` id `chat`，声明子 slot：`conversation.chat.flow`、`conversation.chat.text-interaction`、`conversation.chat.markdown.fence`、`conversation.chat.aside`。第三方插件可挂 UI，但 slot props 不是任意跨面板命令总线。 |
| Chat 内部导航能力 | `dsh-client-ui-chat/src/client/chat/use-chat-navigation.ts:92-114,272-285`；`contract/slots.ts:333-370`；`ChatNodeSeat.tsx:163-175`；`contract/chat-nodes.ts:9-21` | Chat 内部 `ChatNavigation` 可按 turn 跳转，`loadThrough(seq)` 可加载历史到某 seq，DOM 行有 `data-chat-flow-key`/`data-chat-turn`，node 有 `anchorSeq`。这些是宿主 chat 的内部实现/slot 注入面。 |
| 从右栏插件跳到指定 chat 证据 | 在已检查的 `dsh-client-ui-chat` 与 `dsh-client-ui-conversation` 内，未找到可被右栏插件直接调用的公开 `navigateToSeq`/`scrollToMessage` 跨面板 API | **未核实**。不能把 `loadThrough(seq)` 或 DOM selector 写成稳定公开合同；v1.4 必须先过证据导航 G1 适配门。 |

### 3.6 现有具体实现的基线缺口

| 现状 | 证据 | 对 v1.4 的含义 |
|---|---|---|
| 版本与宿主声明 | 项目 `package.json:3,70-72` | 当前插件 `1.3.0`，engines 声明 `^0.3.0-rc.2`；与本次实际安装 `rc.5` 存在版本差，需版本矩阵。 |
| 已有路由 | `src/host/index.js:761-770` | 只有 `/session`、`/analyze`、`/apply`、`/reset`、`/settings`、`/health`，通过可选 `connection.fetch.register` 注册。v1.4–v1.5 的新增路由只是提案。 |
| 当前预算不是全路径硬预算 | `src/host/index.js:288-301,324,538-571`；`src/host/config.js:4-23`；`src/host/budget.js:18-35` | 自动路径有 `maxCallsPerResponse`，但第 `297` 行明确 `manual` 不检查上限，第 `324` 行只有非 manual 才累加 `callsThisTurn`；用量只在内存/会话 JSON 中累计，默认单价 0。手动“重新分析”可绕过每轮预算，且没有跨轮/跨会话硬上限。 |
| 当前证据只在卡片内展开 | `docs/ROADMAP.md:38,43,85` | 没有滚动 Chat 到原文。v1.4 的证据跳转是新增交付，不是补写已有功能。 |
| 桌面端缺点击级证据 | `docs/DEVELOPMENT.md:64-70`；`docs/ROADMAP.md:80-86` | 已有真实模型观察器与 Web 启动冒烟，但没有桌面真实点击级录制；v1.4 的 E2E 必须补上，不能拿 fake host 单测代替。 |

## 4. 12 项能力的宿主可行性映射

| # | 能力 | 宿主接口与证据 | 可行性判定（仅宿主） | 仍需插件实现 | 首个目标版本 |
|---|---|---|---|---|---|
| 1 | **Decision Preview** | `agent/assistant-stream`：`dsh-agent/src/runtime-types.ts:391-400`；可见消息/计划：`dsh-session/src/types.ts:303-349`；工具参数只在 dispatch 前可见：`dsh-tools/src/contracts.ts:249-330` | **partial**：能读当前流和拟议调用，但没有“在模型决定前给出确定预测”的宿主 API，也没有未来结果 oracle。预览必须是推断，不是保证。 | 草稿状态机、失效规则、证据绑定、预算、UI“推断”标识；不得产生工具副作用。 | v1.5 |
| 2 | **Decision Gate** | `tools/pre-execute` 与 `PreToolDecision`：`dsh-tools/src/events.ts:8-18`、`pipeline.ts:314-344`、`contracts.ts:472-485`；`ctx.tools.guard`：`index.ts:578-599` | **verified**：存在真正的 dispatch 前 allow/deny/cancel/ask；deny/cancel 不会进入工具体。ask 依赖 approval 服务，缺失即拒绝。没有参数重写。 | 契约到约束的编译、确定性检查、干预回执、执行顺序/递归防护、真机覆盖。 | v1.5 |
| 3 | **Decision Graph** | 原始事件：`dsh-session/src/types.ts:283-385`；会话来源：`types.ts:113-133,150-154`；工具 callId 关联：`types.ts:356-385` | **partial / 无宿主决策图**：能得到事件、调用结果、会话谱系，但找不到 host-level decision dependency graph API；因果边多为插件推断。 | 自有节点/边 schema、增量投影、provenance/置信度、跨会话隔离；不得把推断边标成事实。 | v2.0 |
| 4 | **Decision Simulation** | `ctx.llm.stream` 可做离线文字推演（项目已有 `src/host/observer.js` 模式）；无通用工具 dry-run API | **partial（推断） / unknown（精确反事实）**：可做“如果选 B 可能怎样”的文字模拟；没有已验证的无副作用工具执行/事务沙箱，不能声称真实结果。 | 反事实分支数据模型、假设/未知量标注、禁止调用工具、独立预算/审计。 | v2.5 |
| 5 | **Decision Memory** | 持久会话历史：`dsh-session/src/session.ts:92-131,205-223`；项目自有原子 JSON：`src/host/store.js:20-25,59-113` | **partial**：宿主支持会话内持久事实与检索投影，插件现实上已有按会话 JSON；无原生“跨会话决策记忆”服务，也不建向量库。 | 记忆作用域、仅用户确认晋升、TTL/撤销、跨会话检索与隔离；不是全文缓存。 | v1.5 会话内，v2.0 扩展 |
| 6 | **Adaptive Intervention** | gate：`dsh-tools/src/events.ts:8-18`；pre-step：`dsh-agent/src/runtime-types.ts:339-351`；steer/inject：同文件 `254-271`；stop 边界：`401-418`；cancel：`205-213` | **verified（控制点）**：观察、通知、steer、ask、deny、cancel call 都有宿主机制；但 steer 只在边界生效，turn-stopping 不能硬停，已开始工具不能靠 cancel 强行终止。 | 分级策略引擎、证据阈值、冷却/去重、合约匹配、审批与回退；自适应不是自动全权。 | v1.5 |
| 7 | **Decision Contract** | 无原生 contract 类型；可用 `tools/pre-execute`/`guard` 执行（同上）；`approval/request` 只有工具级理由：`dsh-user-approval/src/types.ts:62-76` | **partial**：契约本身必须由插件定义和保存；宿主只提供门控执行点和一次性审批通道，不提供结构化契约协商/版本化 API。 | `DecisionContract` schema、版本冲突控制、子句编译、只允许用户激活、与审批/审计闭环。 | v1.5 |
| 8 | **Decision Drift** | 会话事件/工具结果：`dsh-session/src/types.ts:283-385`；流式可见文本：`dsh-agent/src/runtime-types.ts:391-400` | **partial**：原料可见，但没有宿主“漂移检测”API。语义漂移只能推断；可确定的只有显式约束违背、证据引用失效等。 | 契约基线、确定性/模型辅助检测分离、finding 状态、去重、与干预联动。 | v2.0 |
| 9 | **Decision Rollback** | 检查点只是持久化：`dsh-session-checkpoint-policy/src/index.ts:20-37,52-75`；变更为只读摘要/差异：`dsh-workspace-changes/src/types.ts:78-97`；分支：`dsh-client-ui-chat/src/client/apply.ts:322-331` | **partial（文件语义撤销的输入） / unknown（事务级回滚、完整暂停恢复）**：没有 workspace restore API，没有 session 事务回滚，`Agent.cancel({keepInbox})` 不是 pause/resume。 | 逻辑状态回滚可做；文件级只先做补偿计划，不可自动写入/自动重放；事务级明确不做承诺。 | v2.5 |
| 10 | **Decision Audit** | 追加式日志：`dsh-session/src/types.ts:276-385`；提交后通知：`dsh-session/src/index.ts:63-75`；审批审计：`dsh-user-approval/src/types.ts:34-59` | **verified（审计底料） / 无原生 decision audit 服务**：宿主能证明事件序列和审批结果，但不定义 decision 生命周期审计。 | 独立 JSONL 哈希链、与宿主 seq/callId 对账、只存引用/摘要、不复制全文或源码。 | v1.4 |
| 11 | **Decision UI** | 右栏：`dsh-client-ui-sidebar-right/src/client/service.ts:255-303`；Chat slot：`dsh-client-ui-chat/src/client/apply.ts:256-337`；聊天内部跳转：`use-chat-navigation.ts:92-114,272-285` | **partial**：host UI 扩展点 verified；右栏至任意 chat 证据的跨面板跳转**未核实**；生成式界面无宿主原生 API，但可在 slot 里由插件实现白名单渲染。 | 证据导航适配、契约/预览/门控/漂移视图；v2.5 的 schema 驱动组件注册表；不得 eval 模型输出 HTML。 | v1.4 起步，v1.5/v2.5 扩展 |
| 12 | **Decision Benchmark** | 宿主提供可回放事件原料（`dsh-session/src/session.ts:92-99`）；未找到原生 benchmark/eval 服务；项目已有 `tools/real-model-eval.mjs` 与 `docs/DEVELOPMENT.md:45-70` 的评估口径 | **partial（离线 harness） / unknown（宿主原生 benchmark）**：可以自建固定夹具与指标，不能声称 DSH 内置基准。 | 夹具格式、真实/合成分层、评分器、统计与防污染；v1.4 先做内部 E2E/回归基线，v3.0 再公开协议化。 | v1.4 基线，v3.0 完整化 |

### 4.1 对判定的一句话解释

- **Decision Gate、Adaptive Intervention 的控制点、Decision Audit 的底料、Decision UI 的基本扩展面**已经有足够的宿主接口，不能因为“功能还没写”就误判为宿主不支持。
- **Decision Preview、Graph、Drift、Contract、Memory**主要是插件建模问题；宿主只有原料或执行点，不能把模型推断包装成宿主事实。
- **Decision Simulation 的精确反事实、Rollback 的事务级撤销、完整 pause/resume、宿主级决策依赖图、原生 benchmark 服务**没有核实，应一直留在 unknown，直到出现真实接口与验收测试。

## 5. 治理层架构与不变量

### 5.1 分层

```text
宿主事件 / 工具控制点（只读订阅 + 受控注入）
        │  session/event, agent/assistant-stream, tools/result
        ▼
适配层 host-adapters
  ├─ EventNormalizer：sessionId / turn / step / seq / messageId / callId
  ├─ ToolGateAdapter：tools/pre-execute -> PreToolDecision；必要 invariants 用 tools.guard
  ├─ AgentAdapter：pre-step / steer / followup / cancel（严格区分用户修订与治理动作）
  └─ UiAdapter：sidebarRightTabs + client slots；不假设跨面板私有 API
        ▼
治理内核 governance-core（纯函数优先，异步推理与同步门控分离）
  ├─ EvidenceIndex：只存 ref + digest + 必要短引文
  ├─ ContractRegistry：版本化契约，用户激活，禁止 Agent 自激活
  ├─ ConstraintEvaluator：对 ToolExecution 的确定性匹配；不调模型
  ├─ InterventionRouter：T0–T4 分级路由 + 回执
  ├─ Preview / Drift / Graph 投影：异步、可失效、可标推断
  └─ AuditWriter：追加式哈希链，绑定宿主引用
        ▼
插件自有状态目录（$DSH_HOME/decision）
  ├─ sessions/<base64url(sessionId)>.json   当前选择/修订/历史（已有）
  ├─ contracts/<sessionKey>.json            版本化契约（提案）
  ├─ audit/<sessionKey>.jsonl               决策审计（提案）
  ├─ budget/<sessionKey>.json               硬预算账本（提案）
  ├─ graph/<sessionKey>.json                图投影（提案）
  ├─ findings/<sessionKey>.json             漂移 findings（提案）
  └─ preferences.json                       确认过的用户偏好（已有）
```

### 5.2 不变量

1. **先证据，后有卡片；有卡片，才有干预。** 任何展示或参与门控的决策都必须能解析到 `sessionId + seq` 或 `callId`；解析失败时显示 `unavailable`，不编造。
2. **同步门控不调用模型。** `tools/pre-execute` 只做确定性契约匹配或读取已编译策略；模型推理只发生在异步预览/漂移分析中。否则延迟、超时、递归和不可预测性都会破坏门控可信度。
3. **宿主事实与推断分层。** `host event / host result / approval outcome` 是一等事实；`preview / drift / graph edge / simulation` 带 `inferred` 与 `unknowns`，不得在 UI/审计里写成已验证。
4. **不重放已完成动作。** 所有恢复/干预都不自动调用已完成的工具。文件级撤销最多生成建议和请求用户明确确认，具体执行适配必须另有宿主合同。
5. **用户确认优先。** 用户已确认的选择和 active contract 不被后台分析静默覆盖；更新需乐观版本检查或显式用户操作。
6. **会话与版本隔离。** 所有内存表、持久化、审计序号、预算账本按 `sessionId` 隔离；过期异步请求用 token 丢弃，不写回新会话。跨会话记忆必须显式命名空间和用户授权。
7. **无递归 observer。** 治理分析调用 `ctx.llm.stream`，不追加会话可见消息，不触发自身的 `session/event` 监听链；门控日志不反写为新的模型请求。
8. **审计只存引用。** 决策状态目录不复制完整 transcript 或项目源码；记录事件类型、`seq`、`callId`、稳定 ID 与 SHA-256 摘要，必要时只保留已存在的短证据引文。
9. **控制点分级。** 观察不干预；通知只改 UI；steer 只在 step 边界；ask 需要用户一次性批准；deny/cancel 只阻止尚未 dispatch 的调用。任何超出此边界的说法都要重新验证。
10. **用户修订仍走正常通道。** 用户通过卡片确认的修改只经 `Agent.followup(UserMessage)`，来源是普通 `user`；治理 steer/ask 不冒充用户修改。

## 6. v1.4 — Control Foundation（控制基座）

v1.4 不追求“会思考的治理”，只把后续所有版本依赖的可信底座补齐：证据真的能定位、事件真的可审计、花费真的封顶、在真实桌面和 Web 上真的能点通。

### 6.1 D14-1 证据跳转（Evidence Jump）

**目标**：从侧栏/提醒里的决策证据，能定位到产生该证据的聊天消息或至少该 turn；过期的、被压缩的、来自其他会话的证据必须明确显示“不可定位”，不得滚到错误位置。

**现有缺口与宿主边界**：

- 现有实现只做卡片内证据展开（`docs/ROADMAP.md:38,43,85`）。
- 宿主已给 `assistant/message` 的 `seq`（`dsh-session/src/types.ts:331-349`）、Chat node 的 `anchorSeq`（`dsh-client-ui-chat/src/client/contract/chat-nodes.ts:9-21`）与内部 turn 跳转/`loadThrough(seq)`（`use-chat-navigation.ts:92-114,272-285`）。但未验证右栏插件可直接调用这一内部导航。
- 因此 v1.4 设一个**G1 证据导航适配门**：在写正式 UI 前，用隔离 profile 做最小 spike，验证宿主是否存在公开、稳定的“打开聊天并定位到 seq/turn”的跨插件接口。验证通过才写自动化调用；若没有，v1.4 必须保持诚实降级，不能宣称已实现全自动跳转。

**建议数据模型**（在现有决策证据字段上增量，不破坏旧会话读取）：

```ts
type EvidenceLocation = {
  sessionId: string
  kind: 'assistant' | 'plan' | 'tool'
  seq: number                 // 宿主 SessionEvent.seq
  messageId?: string          // assistant/message 或 plan 的稳定 messageId
  callId?: string             // 仅 kind='tool'
  quote: string               // 已存在的短证据；不扩成整段转录
  quoteHash: string           // sha256，空白折叠规则与检索一致
  turn?: number
  step?: number
  availability: 'exact' | 'turn-only' | 'missing' | 'stale'
}
```

**v1.4 行为**：

1. 观察器接收事件时，把 `event.seq`、`turn`、`messageId` 附加到每个证据候选；证据仍通过现有“逐字可定位”校验。旧会话没有 `seq` 的卡片标 `legacy`，不伪造位置。
2. “定位证据”先在同一会话的可见 chat DOM 中寻找匹配的稳定 node/anchor（若有已核实公开接口，优先使用）；`loadThrough(seq)` 或等价行为必须由 G1 验证后的适配器调用，不由 UI 直接访问未公开 internals。
3. 被压缩/分页丢弃/引用失配时只显示证据摘录与原因，不滚动；可显示 `turn` 引导用户用原生 turn 导航，但明确标为“仅到轮次”。
4. 点击“证据定位”不修改会话，不调用模型，不触发 `followup`。

**验收**：

- 当前可见 assistant 消息：一条动作到达准确 node，目标 node 可见且 `quoteHash` 匹配；截图/录屏保存。
- 较旧、尚未加载的消息：`loadThrough(seq)` 成功后到达正确 turn/node；若 G1 无公开接口，此用例标记 blocked 并写入限制，不以 DOM hack 冒充通过。
- 同文本出现两次：定位到存储的 `seq` 对应消息，而非第一次字符串命中。
- 压缩/缺失/来自别的 session：返回 `stale/missing`，不跳转、不串到另一会话。
- 连续切换 session 时旧请求被 token 丢弃，不触发旧会话滚动。

### 6.2 D14-2 决策审计链（Audit Trail）

**目标**：对于每一次决策从发现、用户修改、提交、模型处理、到 `verified/not_followed` 的状态变化，以及后续 v1.5 的 gate/intervention 回执，都有按序追加、可校验、可关联宿主事件的最小审计记录。

**定位**：宿主 `session/event` 是会话事实源，但 `session/event` 是 post-commit 通知（`dsh-session/src/index.ts:63-75`），且没有 Decision 生命周期事件；插件不能把“自己的监听器”当成宿主审计。独立 JSONL 是插件审计索引／证据包，不替代宿主日志。不要写入未知的 `SessionEventMap` 事件来把会话日志污染成混合格式（`known-event-types.ts:8-20`）。

**文件布局**：

```text
$DSH_HOME/decision/audit/<base64url(sessionId)>.jsonl
```

每行一个 JSON 对象，追加写入，不修改旧行；每条包含前一条 hash。

```ts
type AuditRecord = {
  schema: 'dsh-decision.audit.v1'
  seq: number                       // 插件审计序号，从 0 连续递增
  auditId: string                   // randomUUID
  sessionId: string
  ts: number                        // Unix epoch ms
  kind:
    | 'decision.detected'
    | 'decision.user-modified'
    | 'decision.applied'
    | 'decision.outcome-recorded'
    | 'evidence.validation-failed'
    | 'revision.submitted'
    | 'revision.verification-observed'
    | 'budget.blocked'
    | 'gate.allowed' | 'gate.denied' | 'gate.asked' | 'gate.cancelled'
    | 'intervention.recorded'
  decisionId?: string
  actor: 'plugin' | 'user' | 'agent' | 'host'
  refs: Array<{
    type: 'session_event' | 'tool_call'
    sessionId: string
    seq?: number
    callId?: string
    eventType?: string
    digest: string                  // 只对引用元数据做摘要，不存原正文
  }>
  payloadDigest?: string            // 变更集的规范化 JSON 摘要
  reasonCode?: string
  prevHash: string                  // 首条为 'GENESIS'
  hash: string                      // sha256(prevHash + '\n' + canonicalJson(recordWithoutHash))
}
```

**写入规则**：

- 规范化序列化：对象键按 UTF-16 码元序递归排序、无多余空白；用 Node `crypto.createHash('sha256')`。摘要只针对元数据、ID、变更字段、重要原因代码；不把完整 `assistant/message`、用户 prompt 或项目源码放入审计行。
- 顺序：状态转换先形成内存候选，写入 JSONL 成功后再对外更新 UI 状态；写审计失败时把该次分析标成 `error: AUDIT_APPEND_FAILED`，不伪造成功。
- 恢复：启动时逐行解析，验证连续 `seq` 与 hash；损坏则在 `/api/decision/audit` 返回 `chainValid:false` 并定位到损坏行，不自动“修链”。
- 迁移：v1.3 之前已有 decisions 只以一条 `legacy.imported` 索引回填当前字段与 `origin:'migration'`，不补造历史时刻与事件 seq。
- 对账：`decision.outcome-recorded` 必须带后续 `assistant/message` 的 `seq` 或 `approval/decided` 的 `id`，用来区分 `applied`（请求已接受）与 `verified`（后来可见输出确认）。

**建议 API（插件自有 HTTP 桥，仅提案）**：

```http
GET /api/decision/audit?sessionId=<id>&afterSeq=0&limit=200
200 {
  "ok": true,
  "sessionId": "...",
  "records": [ /* AuditRecord[] */ ],
  "nextSeq": 42,
  "chainValid": true,
  "brokenAt": null
}
```

只读；不接受客户端写入。宿主 `connection` 不存在时（Headless）不注册路由，但审计文件仍由 Host 侧写入。

**验收**：

- 每次 `detected → user-modified → applied → verified/not_followed` 都有记录；`applied` 与 `verified` 各自有证据，不能合并成一次“成功”。
- 关闭重开 profile 后 `chainValid=true`，乱序/改一行会被定位（测试人工改一份副本）。
- 全量审计行中不存在整段回答、完整用户原文、项目文件正文；只出现短引用、ID、digest。
- 审计写入失败时不更新 public state 为成功。
- 跨会话审计文件互不混写；sessionId 只在对应文件上解析。

### 6.3 D14-3 硬预算（Hard Budget）

**目标**：把“自动分析有限、手动随便”的现状改成覆盖所有 Decision 观察器模型调用的硬账本：自动、手动、流式、计划、最终核验都先记账/预留，绝不超过配置上限。

**现实基线**：当前 `maxCallsPerResponse` 只在自动路径检查（`src/host/index.js:288-301`），手动路径 `manual=true` 跳过限额且不累加 `callsThisTurn`（`297,324`）；token/费用只是 settled usage 记账（`391-394`），默认价格 0（`src/host/config.js:15-16`），没有跨轮/跨会话硬预算。

**范围**：硬预算只约束 DSH Decision 自己调用的辅助模型，**不限制主 Agent 的模型调用**，也不承诺提供宿主全局 token 配额。服务未注入 `llm` 时插件本来不工作；预算层不改变这一宿主契约。

**建议设置**（在插件设置中扩展；不直接写宿主设置）：

```json
{
  "budget": {
    "enabled": true,
    "scope": "session",
    "maxCallsPerTurn": 3,
    "maxCallsPerSession": 30,
    "maxManualCallsPerSession": 10,
    "maxOutputTokensPerCall": 1200,
    "maxCostUsdPerSession": 0,
    "strictUsage": false
  }
}
```

- `maxCallsPerTurn` 是每轮自动+手动总调用硬上限；默认 3 与现默认一致。
- `maxCallsPerSession` / `maxManualCallsPerSession` 是持久化硬上限；建议默认值仅为 v1.4 提案，可通过 UI 明示修改，调高时记审计。
- `maxCostUsdPerSession=0` 表示不启用费用封顶，避免默认价格为 0 时制造“免费”的假保证。
- `strictUsage=true` 时，若某提供方不能回报 usage 或未配置价格，则下一次调用前拒绝（`USAGE_UNVERIFIED` / `PRICE_UNCONFIGURED`）；默认 `false` 只保证**调用次数**跨轮/跨会话绝不超过，token/cost 是已回报 usage 的降级上限。

**账本模型**：

```ts
type BudgetLedger = {
  sessionId: string
  policyVersion: number
  callsThisTurn: number
  callsThisSession: number
  manualCallsThisSession: number
  inputTokens: number
  outputTokens: number
  costUsd: number
  usageStatus: 'reported' | 'partially-reported' | 'unreported'
  updatedAt: number
}

type BudgetReservation = {
  reservationId: string
  sessionId: string
  turn?: number
  kind: 'adaptive' | 'plan' | 'completion' | 'manual' | 'verify'
  state: 'held' | 'committed' | 'reconciled'
  heldAt: number
}

type BudgetAdmission =
  | { ok: true; reservationId: string }
  | { ok: false; code:
      | 'BUDGET_CALLS_TURN'
      | 'BUDGET_CALLS_SESSION'
      | 'BUDGET_MANUAL_SESSION'
      | 'BUDGET_USAGE_UNVERIFIED'
      | 'BUDGET_COST_UNCONFIGURED'; message: string }
```

**调用路径**：

1. `admit(kind, sessionId, turn)` 在 `ctx.llm.stream` 前同步执行；持锁检查并写入 `held` 预留。
2. 调用真正开始后，**调用次数立即消耗，不因失败/超时/取消退回**，防止无限重试消耗；终态为 `committed`。
3. 收到 usage 后 `reconcile` 写入实际 input/output/cost，重启从 JSON 账本恢复；无 usage 标 `unreported`，不虚报费用。
4. 自动流式/计划路径继续为最终完成分析保留最后一格，但预留不足时直接 `BUDGET_CALLS_*`，不再静默越过。
5. 手动 `/analyze` 也必须先 `admit('manual')`；超限返回 HTTP `429` 与稳定错误码，不启动 `ctx.llm.stream`。
6. 用户调高上限/清空账本需显式操作并审计；不能在分析后自动重置。

**建议 API**：

```http
GET /api/decision/budget?sessionId=<id>
200 {
  "ok": true,
  "ledger": { "...": "BudgetLedger 字段" },
  "policy": { "...": "当前生效 budget 设置" }
}

POST /api/decision/budget/reset
{ "sessionId": "<id>", "confirm": true }
```

`reset` 仅重置会话计数并写审计；不做自动清理。所有 HTTP 仍只在 `ctx.get('connection')` 可用时注册，保持 Headless 可加载。

**验收**：

- 自动 adaptive、plan、completion 与手动 `/analyze` 四条路径共用账本；手动刷 4 次时第 4 次（假设上限 3）返回 429，模型调用次数不增加。
- 同一会话重启 profile 后计数仍在；另一个会话独立。
- 并发双击“重新分析”不会同时越过剩余额度（同一进程内串行锁；测试并发请求）。
- 取消/超时消耗调用次数，但不能因重试无限消耗；usage 未知不冒充 0 成本。
- 达到 `maxCostUsdPerSession`（已配置价格且 reported）后下一次调用被拒；未配置价格不宣称费用硬上限。

### 6.4 D14-4 桌面与 Web 真实 E2E

**目标**：建立可重复的点击级验收，证明“真宿主、真插件、真 UI、真会话事件、真持久化”能闭环；不再把 fake host 单测或仅 `200 OK` 当完整 E2E。

**现有可复用资产**：`tools/smoke-client.mjs` 通过 Chromium CDP 开页面、点击按钮、收集页面按钮/文本/console 错误（`tools/smoke-client.mjs:1-88`）；`docs/DEVELOPMENT.md:56-62` 已有 Web Host smoke 命令。把它扩展为分场景 E2E，仍用隔离 profile，不把测试 token/密钥写进仓库。

**Web 验收步骤（提案脚本 `test/e2e/governance.e2e.mjs` 可在 v1.4 实现时创建）**：

1. 创建隔离 profile，安装本地插件，用 `--no-open --port 0` 启动，读取实际 URL/token；用临时浏览器 profile 和远程调试端口打开。
2. 使用真实模型（或带唯一标记的本地兼容网关，但不得把 fake 输出标真实）完成一次任务，等待提醒/侧栏卡片出现；保存标题、选项、证据。
3. 点击“查看并修改” → 打开右栏 Decision tab → 选择替代项 → 点“应用”。
4. 等到下一轮真实可见输出，确认 `pendingRevision` 最终进入 `verified` 或 `not_followed`；`verified` 必须带后续 `assistant/message` 的 `seq` 和证据，不只看 `/apply` 200。
5. 重启/刷新后确认卡片历史、审计链、预算未清零。
6. 触发超预算（手动连续分析至上限），确认 429/错误展示且没有新增调用。
7. 测试无 `connection` 的 Headless 仅保证加载/真实模型评估不受影响（不要求 UI 路由）。

**桌面验收步骤**：

- 在 DSH **插件**页面安装同一 release tarball/本地目录（`desktop` profile 由 Electron 管理，CLI 不能代替，参见 `README.zh.md:77-82`）。
- 真实桌面窗口执行与 Web 相同的 1–7 步，录制点击、窗口截图、审计文件、预算前后值。允许用桌面原生 DevTools/CDP 做自动化，但“能否自动化、用什么端口”必须先实测，不在文档中假定。
- 至少保留一条完整人工可复演记录；不能只贴在 CI 日志里写“桌面通过”。

**验收证据**：

- 每次运行保存：commit/tarball SHA-256、DSH 安装版本（`rc.2` 与 `rc.5` 分开）、profile 名称、模型 provider/model、start/end UTC、截图/录屏路径、操作过的按钮文本、页面 console 错误数、审计链有效性、账本 before/after。
- 失败即失败：缺桌面点击记录、UI 文案对不上、事件未到、预算失败或无审计，不得标完成。

### 6.5 v1.4 完成定义（DoD）

- [ ] 版本矩阵写出：`rc.2` 真实验收通过；`rc.5` 当前安装上有明确差异清单（见 §12.0）。
- [ ] G1 证据导航适配门：要么有已验证公开接口并通过全部定位用例；要么书面判定“仅 turn/本地证据可用”，UI 明确降级且不宣称全自动。
- [ ] 审计 JSONL 通过幂等重启、篡改检测、无全文/源码检查。
- [ ] 硬预算覆盖四条调用路径，重启、并发、手动绕过测试通过。
- [ ] Web 与桌面均有真实点击级闭环记录；现有 `node --test test/*.test.mjs`、release 冒烟仍通过（回归）。
- [ ] 未修改宿主源码、未引入独立后端/数据库；新增路由仍只在可选 `connection.fetch.register` 下挂载。

## 7. v1.5 — Governance P0：Preview、Contract、Constraint、Gate、Tiered Intervention

v1.5 的边界：**确定性约束先于模型生成；阻断只走已核实控制点；人类确认优先；每个告警/拒绝都有依据。**

### 7.1 Decision Contract 数据模型与 API

Decision Contract 是用户可见、版本化、可撤回的一组决策约束，不是系统提示词的同义词，也不是一个新的执行引擎。模型可以提出草稿，但**只有用户显式确认后才能 `active`**。

```ts
type ContractStatus = 'draft' | 'active' | 'superseded' | 'revoked' | 'expired'

type ContractClause = {
  clauseId: string
  label: string
  kind: 'require' | 'forbid' | 'ask' | 'prefer'
  target: {
    toolNames?: string[]            // 例：['write', 'edit', 'apply_patch']
    pathGlobs?: string[]            // 仅作结构化匹配；不得执行 glob 表达式之外的脚本
    fields?: string[]               // ToolExecution.arguments 内的字段路径
  }
  operator: 'equals' | 'not-equals' | 'in' | 'prefix' | 'not-prefix' | 'contains' | 'max' | 'min'
  value: string | number | boolean | string[]
  enforcement: 'gate' | 'post' | 'observe'
  onViolation: 'notify' | 'steer' | 'ask' | 'deny' | 'cancel-call'
  onUnknown: 'allow-with-notice' | 'ask' | 'deny'
  priority: number                  // 0..100
  evidenceSeqs?: number[]
}

type DecisionContract = {
  schemaVersion: '1.0'
  contractId: string
  sessionId: string
  version: number
  status: ContractStatus
  createdBy: 'user' | 'system-draft'
  baseSeq: number
  clauses: ContractClause[]
  createdAt: number
  updatedAt: number
  expiresAt?: number
  supersedes?: string
}
```

规则：

- `onViolation` 只能映射到已核实控制点：`notify` → UI；`steer` → `agent.steer`；`ask/deny/cancel-call` → `tools/pre-execute` 的 `allow/ask/deny/cancel`。`cancel-call` 只是取消当前尚未 dispatch 的调用，不是取消整轮。
- `enforcement:'post'` 不用于声称能阻止副作用；post-execute 只能反馈/记录。P0 的阻断子句必须是 `enforcement:'gate'`。
- `onUnknown` 必须显式设置；不能把不认识的工具、参数、远程 host 当“通过”。高优先级 `forbid/require` 建议 `deny`，`prefer` 默认 `allow-with-notice`。
- `ContractRegistry` 以 `contractId + version` 保存；任何更新带 `expectedVersion`，冲突返回 409，绝不静默覆盖用户正在改的版本。
- 旧 active contract 被新版本 supersede 后保留完整历史；`revoked` 立即不参与门控但保留审计。

**建议 API（全部为插件自有提案）**：

```http
GET  /api/decision/contracts?sessionId=<id>
POST /api/decision/contracts
{ "sessionId":"<id>", "baseSeq":128, "clauses":[...], "activate":true }

POST /api/decision/contracts/<contractId>/versions
{ "expectedVersion":1, "baseSeq":140, "clauses":[...], "activate":true }

POST /api/decision/contracts/<contractId>/status
{ "expectedVersion":2, "status":"revoked", "reason":"user-revoked" }
```

`activate:true` 或 `status` 只接受用户 UI 发起的请求；模型观察器的输出不直接调用这些路由。所有变更写审计。`contractId` 不是新的宿主概念，只存在插件状态中。

### 7.2 Constraint Checking（确定性约束检查）

**输入**：active contract（按 `sessionId` 过滤、按优先级排序）、`ToolExecution`（`callId`、`name`、冻结 `arguments`、`agent`、`host`、`signal`）。不调用模型。

**输出**：

```ts
type ConstraintResult = {
  clauseId: string
  verdict: 'pass' | 'violation' | 'unknown' | 'not-applicable'
  code: string                       // 稳定原因码，例如 PATH_OUTSIDE_ALLOWED_ROOT
  reason: string                     // 给模型/用户看的短理由
  evidenceSeqs?: number[]
  normalized?: { toolName: string; fields: Record<string, unknown> }
}
```

**匹配边界**：

- 只支持结构化字段：工具名、部分已知工具的参数（如 `write`/`edit`/`apply_patch` 的路径、`pwsh` 的命令字符串仅做保守字面量检查）。不要 eval 参数、不要执行 shell 来“验证”命令。
- 路径检查先按 session/exec target 的 cwd 归一化，再判断前缀/禁止区间；对 `exec.host !== undefined` 的非本地调用，本地插件看不到目标 host 文件系统，路径语义应为 `unknown`，不得伪造 `pass`。
- 无法解析的参数、非字符串/嵌套异常、超出 P0 支持字段的 `require/forbid`：`unknown`，严格子句按 `onUnknown` 拒绝或询问。
- 不尝试判断任意代码的真实语义或“意图”；模型推断只能生成 preview/drift 提示，不能单独构成 deny。

**同步契约**：

```ts
function evaluateToolCall(contracts: DecisionContract[], exec: ToolExecution): ConstraintResult[]
```

该函数必须快速、无 I/O 副作用、可单测；必要时只用只读路径归一化。门控路径上不进行网络或辅助模型请求。未来的 fs realpath 若需要异步，也必须观察 `exec.signal` 并严格设超时；失败时按 `onUnknown`，不能给不明调用静默放行。

### 7.3 Decision Preview（推断，不是保证）

```ts
type DecisionPreview = {
  schemaVersion: '0.1'
  previewId: string
  sessionId: string
  turn: number
  step?: number
  baseSeq: number                   // 预览所依据的最新可信 seq
  status: 'live' | 'superseded' | 'invalidated' | 'expired'
  basis:
    | { kind: 'visible-text'; seq: number; messageId?: string }
    | { kind: 'plan'; seq: number }
    | { kind: 'tool-args'; callId: string; toolName: string }
    | { kind: 'contract'; contractId: string; version: number }
  title: string
  proposedChoice?: string
  alternatives?: Array<{ label: string; tradeoff: string }>
  assumptions: string[]             // 必须显式列出
  unknowns: string[]                // 必须显式列出
  confidence: 'low' | 'medium' | 'high'   // 仅粗粒度，不冒充概率
  validation: 'inferred' | 'contract-checked' | 'evidence-checked'
  evidenceRefs: EvidenceLocation[]
  createdAt: number
  expiresAt: number
}
```

规则：

- 任何来自模型对未来选择/后果的推测标 `validation:'inferred'`，并带 `assumptions/unknowns`；只有从 active contract 做确定性匹配的结果可标 `contract-checked`。
- 流式来源的 preview 必须标 `live`；后续 `assistant/message` 或更多流 chunk 到来时生成新版本并把旧版本置 `superseded`，不能把旧 preview 当最终证据。
- 预览不写会话日志、不调用工具、不触发 `followup`。可以使用 `ctx.llm.stream`，但受 v1.4 硬预算管理并写审计。
- Preview 失败/模型超时只隐藏或标 `unavailable`，不阻塞主 Agent，不影响 active contract。

**建议 API**：

```http
GET /api/decision/previews?sessionId=<id>&status=live
```

由事件驱动生成；v1.5 不为“刷新预览”新增一条绕过预算的独立模型入口。

### 7.4 Decision Gate 与分级干预

**Decision Gate** = active contract 的 gate 级子句在 `tools/pre-execute` 上的运行表现。它不创建新的调度器；每一项结果都是一个 `InterventionReceipt`。

```ts
type InterventionTier = 0 | 1 | 2 | 3 | 4

type InterventionReceipt = {
  receiptId: string
  sessionId: string
  contractId?: string
  clauseId?: string
  tier: InterventionTier
  action: 'observe' | 'notify' | 'steer' | 'ask' | 'deny' | 'cancel-call'
  target: {
    turn?: number
    step?: number
    callId?: string
    messageId?: string
    decisionId?: string
  }
  reason: string
  evidenceRefs: Array<{ seq?: number; callId?: string }>
  state: 'proposed' | 'dispatched' | 'allowed' | 'denied' | 'cancelled' | 'failed'
  hostOutcome?: 'allowed-once' | 'rejected' | 'cancelled' | 'unavailable' | 'not-dispatched'
  createdAt: number
  settledAt?: number
}
```

| 层级 | 动作 | 宿主接口 | 真实效果与边界 |
|---|---|---|---|
| T0 | observe / audit | `session/event`、`tools/result`、`agent/assistant-stream` | 只读记录，不干预。 |
| T1 | notify | 右侧栏、提醒 slot | 只影响 UI；用户不看就不生效。 |
| T2 | steer | `Agent.steer(UserMessage)`（`dsh-agent/src/runtime-types.ts:254-261`） | 到最近 step 边界；不打断当前工具，不保证立即执行；需要非用户来源标识，不能伪装成用户修订。 |
| T3 | ask | `tools/pre-execute` 返回 `{kind:'ask',reason,displayReason?}`（`contracts.ts:481-485`；`pipeline.ts:556-608`） | 只有在 approval 返回 `allowed-once` 才放行；缺失通道降级拒绝；一次性批准，不自动形成长期许可。 |
| T4 | deny / cancel-call | `tools/pre-execute` 返回 `deny` 或 `cancel`；不变量用 `ctx.tools.guard`（`index.ts:578-599`） | 被拒调用不进入工具体；`cancel` 是预执行取消；已开始工具不会被撤销。不能改写传入参数。 |
| 非自动 | cancel turn | `Agent.cancel({keepInbox:true})`（`runtime-types.ts:44-50,205-213`） | 中止当前活动，不是 pause，恢复需用户再发起新请求；P0 不作为自动策略，最多由用户显式触发。 |

**路由顺序**：

1. 对本次调用收集所有 active gate 子句并 `evaluateToolCall`。
2. 无 violation/unknown 影响 → T0 记录 `allow`；若有 `prefer` 偏差 → T1 通知（不阻断）。
3. 有 `steer` 或 `ask` 配置 → 先记 receipt；则可以在 pre-execute 前用上一步的 `agent.steer` 发纠正上下文，再按契约在本次返回 `ask` 或 `deny`。不要让 `pre-execute` 里等待一个模型生成；steer 是边界异步，不保证本调用前送达。
4. `deny` 直接返回结构化拒绝理由；`ask` 交给宿主 approval；`cancel-call` 只有在调用方已取消/策略明确“终止此次调用”时用；不能用它假装停止整轮。
5. receipt 在宿主结果到达后结算：`allowed/denied/cancelled/failed` 与 approval outcome；并把 receipt 引用写审计。`tools/post-execute` 只能作为事后记录/纠正，不能追溯宣称已阻止。
6. 任何监听器必须遵守 `exec.signal`；不调用工具、不读取隐藏推理、不把自身 observer 调用送回同一事件环。

**为什么先用确定性检查**：Gate 处于热路径；模型推断可能错、慢且不可复现。`PreToolDecision` 没有修改参数的能力，所以“把参数改对再放行”不在 P0 承诺内；要改参数，只能拒绝并由模型下一步重新提出，或由 T2 在下一 step 边界给纠正语境。

**P0 验收**：

- 对 `{kind:'deny'}`：测试工具用“写 sentinel 文件”的假工具或其他可观测 side effect，确认被拒时 sentinel 不存在/宿主结果 `isError` 且含理由。真实宿主 `tool/result` 事件有审计引用。
- 对 `{kind:'ask'}`：批准 → `allowed-once` 执行；拒绝/取消 → 不执行；无 approval/无 agent → 不执行且结构错误可区分。
- 对 `{kind:'cancel'}`：壳体执行结果标取消，工具体未进入；已开始工具的超时取消不会声称“已撤销”。
- 对 `ctx.tools.guard`：在 pre-execute 的所有 allow 路径后测试一条不变式仍拒绝，证明不能被其他插件允许翻案。
- 对 T2：steer 后只在下一 step 边界可见；并发工具正在执行时不宣称立即串改。
- 对 T1/T3/T4 逐级：同一 clause 升级时各有 receipt、审计和可观察行为，不跳级失控。
- 对未知工具/远程 host/无法解析参数：按 `onUnknown` 处理；不得默认为 pass。

## 8. v2.0 — Decision Graph、Decision Memory、Decision Drift

v2.0 重点从“单次干预”升级为“跨步骤的治理上下文”。但依赖关系图不是宿主拥有的，而是插件基于事件索引构建并明确标注 provenance 的投影。

### 8.1 Decision Graph

**建模**：

```ts
type GraphNode = {
  nodeId: string
  sessionId: string
  kind: 'decision' | 'contract' | 'tool-call' | 'tool-result' | 'evidence' | 'artifact' | 'intervention'
  ref: { seq?: number; callId?: string; decisionId?: string; contractId?: string; path?: string }
  label: string
  provenance: 'host-event' | 'user-confirmed' | 'inferred'
  createdAt: number
}

type GraphEdge = {
  edgeId: string
  sessionId: string
  from: string
  to: string
  relation: 'decided-at' | 'constrained-by' | 'executed-as' | 'resulted-in' | 'modified' | 'contradicts' | 'supersedes' | 'corroborates'
  provenance: 'host-correlation' | 'user-confirmed' | 'inferred'
  confidence?: 'low' | 'medium' | 'high'   // 只有 inferred 或不确定的 correlation 才用
  evidenceRefs: Array<{ seq?: number; callId?: string }>
}
```

**构建规则**：

- `decided-at`：decision ↔ 产生其证据的 `assistant/message` / `todo/write` seq，来自插件已通过校验的 EvidenceLocation。
- `executed-as`：tool call ↔ 同一 step 的模型声明/意图；若通过 `callId` 直接关联可标 host-correlation；**decision → tool call 的因果归属只能标 inferred**，除非工具调用本身带插件契约标记或用户在 UI 明确绑定。
- `constrained-by`：intervention receipt → clause → contract；这些都是插件自己写入的事实。
- `modified`：tool result/workspace diff → 文件路径；只引用 `workspace/changes` 或 file tool result 的元数据，不存储文件正文。
- `supersedes`：contract 版本、decision 修订之间有明确 ID/版本时可确定；文本语义“似乎取代”只能 inferred。
- 不创建跨会话边；`parentSession` 只作为外部会话谱系引用，不并入当前决策图。

**建议 API**：`GET /api/decision/graph?sessionId=<id>&sinceSeq=<n>` 返回 `nodes/edges/truncated`。只读；默认严格按 sessionId 隔离。查询时可按 nodeId 取子图，避免图片/源码进入响应。

**验收**：

- 图的可重建结果 = 对同一事件序列重放相同；删除/新增事件后增量投影一致。
- 每条 inferred 边带理由/证据；不出现“没有任何 refs”的边。
- 不同 session 即使共享文件名/相似文本也不串边。
- 用户可删除/忽略 inferred 边并留审计；不静默修图。
- 图谱达到规模上限时有界截断并标记，不把不完整图当完整。

### 8.2 Decision Memory

**定位**：记忆不是聊天记录缓存，也不是向量库。它是**少量、结构化、用户可见、可撤销的治理记忆**，用于下一轮/下一次会话更好地遵守已确认偏好和契约模板。

```ts
type MemoryItem = {
  schemaVersion: '1.0'
  memoryId: string
  scope: 'session' | 'profile'
  namespace: string                 // v1.4 默认 sessionId；profile 级必须用户显式命名/开启
  kind: 'confirmed-choice' | 'contract-template' | 'correction-pattern'
  key: string                       // 稳定、短、可展示的语义键
  value: unknown                    // 只放结构化字段，不放整段消息
  status: 'candidate' | 'confirmed' | 'revoked' | 'expired'
  sourceRefs: Array<{ sessionId: string; seq?: number; decisionId?: string; contractId?: string }>
  confidence: 'low' | 'medium' | 'high'
  createdAt: number
  lastUsedAt?: number
  expiresAt?: number
  supersedes?: string
}
```

规则：

- 只有用户确认的改选或用户激活的 contract 才能从 `candidate` 晋升为 `confirmed`；模型不得自行把一次行为观察升格成长期偏好。
- `scope:'profile'` 必须重新确认并带 namespace；检索只能用确定性键/标签/短文本，禁止引入向量库。
- 记忆命中后作为治理上下文进入 preview/drift 的输入，不能不经 contract 编译就直接 deny 工具。
- 记忆项可撤销/过期；撤销写审计，后续调用不再命中，但不改写历史记录。
- 不保存完整对话、用户 prompt 原文、项目源码或凭证；只保留摘要式字段与引用。

**检索接口提案**：`GET /api/decision/memory?scope=session|profile&namespace=...&query=...` 只用于 UI 和内部规划；不向模型暴露为可任意写 storage 的工具。

### 8.3 Decision Drift

**漂移定义**：已经确认的意图/契约与后续可见行为出现可证据化的偏差。分为：

1. **contract-drift**：后续工具调用或不变量违反 active clause；可用确定性检查直接判定。
2. **decision-drift**：后续可见输出/计划明显违背用户确认的选择；需要模型辅助判断，标 `inferred`。
3. **scope-drift**：执行范围超出当前任务/计划可见范围；模型推断，必须带基线 seq。
4. **authority-drift**：Agent 自己声称更改了约束、或把偏好升格为硬规则；只有比对 contract 元数据时才判定，不能读心。

```ts
type DriftFinding = {
  schemaVersion: '1.0'
  findingId: string
  sessionId: string
  contractId?: string
  clauseId?: string
  kind: 'contract-drift' | 'decision-drift' | 'scope-drift' | 'authority-drift'
  severity: 'info' | 'warning' | 'critical'
  status: 'open' | 'acknowledged' | 'corrected' | 'dismissed' | 'resolved'
  detectedAt: number
  window: { fromSeq: number; toSeq: number; baseMessageId?: string }
  evidenceRefs: Array<{ seq?: number; callId?: string }>
  explanation: string
  validation: 'deterministic' | 'inferred'
  dedupeKey: string
  linkedInterventionId?: string
  resolutionRef?: { seq?: number; callId?: string; decisionId?: string }
}
```

**检测管道**：

- 对 `assistant/message`、`todo/write`、`tool/call`/`tool/result` 做增量窗口；契约级违规必须优先用确定性结果，模型辅助只用于 `inferred` finding。
- v1.5 的 gate 若已拒绝某调用，仍产生 `contract-drift`（拒绝本身就是宿主结果），但与策略拒绝合并去重，避免“每次重试都产生新 finding”的风暴。
- `dedupeKey` 至少包含 sessionId、contract/clause 或 decisionId、规范化偏差类别、窗口相关性；同一偏差未解决不重复提醒。
- finding 的 `corrected/resolved` 必须引用后续可见证据或用户显式 dismiss，不因为分析器再跑一次就自动消失。
- 检测走异步预算，不阻塞主 Agent；在流式 provisional 文本上只产出临时 finding，最终消息到达后复核。
- 与 v1.5 分级引擎连接：critical contract drift 才可按契约升级到 T3/T4；inferred finding 默认只 T1/T2，不能单凭推断 deny。

**建议 API**：`GET /api/decision/drift?sessionId=<id>&status=open`；`POST /api/decision/drift/<findingId>/status` 仅用户 `acknowledge/dismiss`，状态迁移写审计。

**验收**：

- 固定夹具覆盖 4 类 drift 的真/假阳性；输出 precision/recall 和混淆样本，不用单个成功案例宣称准确。
- 某 finding 被 dismiss 后同一窗口不重复提醒；新证据出现才可重开并写审计。
- 模型超时/返回坏 JSON 不产生 finding，不阻塞 gate；不进入无限观察循环。
- `validation:'inferred'` 的 finding 永不单独触发 T4 deny。

## 9. v2.5 — Decision Simulation、Decision Rollback、Generative UI

### 9.1 Decision Simulation

**范围**：只做“基于当前可见证据的离线反事实推演”，不做真实工具执行。它回答“如果选择 B，可能影响哪些已确认契约/决策/文件”，不是“系统会怎样”。

```ts
type SimulationRun = {
  schemaVersion: '1.0'
  runId: string
  sessionId: string
  baseSeq: number
  branchId: string
  hypothesis: { decisionId?: string; alternative: string; changedFields?: string[] }
  mode: 'model-inference' | 'deterministic-graph'
  status: 'queued' | 'running' | 'completed' | 'failed' | 'cancelled'
  assumptions: string[]
  unknowns: string[]
  affectedNodes: Array<{ nodeId: string; expected: 'may-change' | 'unchanged' | 'uncertain'; reason: string }>
  predictedRisks: Array<{ clauseId?: string; severity: 'info' | 'warning' | 'critical'; reason: string; evidenceRefs: Array<{ seq?: number; callId?: string }> }>
  generatedAt?: number
  validation: 'inferred' | 'deterministic-graph'
}
```

- 模型调用走 `ctx.llm.stream`，没有工具绑定；客户端不提供可执行“run tools”开关。模拟期间若发生工具执行请求，插件只做 gate 判定，不把其当模拟结果。
- 确定性部分只由 v2.0 图投影 + contract 比较生成；推断部分必须显示 assumptions/unknowns。
- 输出 API 为只读 `GET /api/decision/simulations?sessionId=...`；启动/取消提案为 `POST /api/decision/simulations`，受预算与并发限制。结果写审计摘要，不冒充主线事实。
- 不使用 `forkSession` 执行模拟；分支仅作为用户显式“打开新对话”动作。

**验收**：生产代码路径没有从 simulation 分支到 `ctx.tools.execute`/工具调用的路径（可用静态断言/测试 spy）；错/超时结果不悬挂 live 状态；同一输入/相同模型可重复获取审计记录；预测失败不阻断主流程。

### 9.2 Decision Rollback（分级、诚实边界）

“Rollback”拆成三个层级，任何 UI 必须显示层级：

| 层级 | 可做什么 | 宿主依据 | v2.5 状态 |
|---|---|---|---|
| L1 逻辑回滚 | 将插件自己的 decision/contract/preview/finding 状态恢复到某个历史快照；写补偿审计，不改宿主会话或文件 | 插件自有原子 JSON 存储（`src/host/store.js:20-25,109-113`） | **可交付**；仅插件域，用户可见并审计 |
| L2 文件语义撤销 | 基于 `workspaceChanges` 的 before/after diff 生成补偿计划，标出受影响文件/风险，要求用户确认 | `dsh-workspace-changes/src/types.ts:56-97`、`src/index.ts:148-192` | **最多做到计划/审批**；没有 restore 接口，不自动写文件 |
| L3 事务/会话回滚 | 撤销已完成工具副作用、恢复 Agent 完整运行态、暂停后原样恢复 | 无接口；checkpoint 只是 durability（`dsh-session-checkpoint-policy/src/index.ts:20-37`）；`forkAt` 只是开子会话 | **unknown，不做承诺** |

```ts
type RollbackPlan = {
  schemaVersion: '1.0'
  planId: string
  sessionId: string
  level: 'logical' | 'file-semantic'
  target:
    | { kind: 'plugin-state'; snapshotSeq: number }
    | { kind: 'workspace-change'; workspaceEventSeq: number; files: string[] }
  preconditions: Array<{ filePath?: string; expectedDigest: string }>
  inversePatch?: string             // 仅人工审阅的提案，不是自动执行授权
  requiresUserApproval: true
  status: 'draft' | 'approved' | 'applied' | 'stale' | 'aborted'
  createdAt: number
  appliedAt?: number
}
```

L2 规则：

- `workspaceChanges.summary/diff` 只在 live Session 可用，且受 `maxFileBytes=2 MiB` 等限制；不能读取时标 `unavailable`，绝不猜测旧内容。
- 反补丁只能基于记录到的 before/after 生成；生成前核对当前文件摘要是否仍等于 after，若用户已继续编辑就 `stale`，绝不覆盖活跃用户编辑。
- 即使生成计划，也不自动调用工具重放；执行器必须先验证有公开、受控的宿主文件写注入点，并单独评审。若不存在验证通过的执行适配，UI 只展示补偿差异与人工处理提示，**不宣称已回滚**。
- 逻辑 L1 不撤销工具或模型输出；只在审计里追加 `rollback.logical`，使历史可读，不抹掉旧记录。

**建议 API**：`GET /api/decision/rollback/plans?sessionId=`；`POST /api/decision/rollback/plans` 生成计划；`POST /api/decision/rollback/plans/<id>/status` 仅用户 `approve/abort`。任何 L3 请求返回 `UNSUPPORTED_BY_HOST`，不假装排队。

**验收**：L1 恢复留审计且不丢历史；L2 文件继续被编辑后拒绝 stale；超过 2 MiB/二进制/无 git 明确不可用；无自动工具重放；L3 有明确阻断测试。

### 9.3 Generative UI（白名单、schema 驱动）

**不是**让模型返回任意 HTML/JS/React 组件。它是：模型产出受 JSON Schema 约束的**视图描述**，客户端映射到插件预注册的 React 组件。宿主已提供右栏与 chat slot 扩展面（§3.5）；宿主没有原生 generative UI API。

```ts
type DecisionViewSpec = {
  schemaVersion: '1.0'
  viewId: string
  kind: 'tradeoff_table' | 'contract_diff' | 'graph_slice' | 'rollback_plan' | 'drift_timeline'
  title: string
  evidenceRefs: Array<{ seq?: number; callId?: string }>
  data: unknown                     // 按 kind 对应的严格 JSON Schema
  generatedBy: 'template' | 'model'
}
```

- 每类 `kind` 对应固定组件和严格 schema；未知 kind 整块拒绝并回退到纯文本卡片。文本长度、节点/选项数、URL 白名单、无 HTML/脚本字段均有上限。
- 模型只能填 `data`，不能定义组件名、CSS、事件处理器或外链协议；`javascript:`/`data:`/任意 eval 拒绝。
- 渲染仍局限于宿主 slot（侧栏/chat 可挂载区域）；不在宿主页面顶层写任意全局样式或劫持输入框。
- 所有交互动作仍走已有 `/api/decision/*` 路由与用户确认；生成视图不是执行许可。

**验收**：吃进畸形/超大/含脚本字符串的 spec 不崩溃、不执行脚本；DOM 快照只含白名单组件；所有可点动作有对应权限检查；无匹配 schema 时退化文本仍可读。此能力属于 v2.5 增量，不阻塞 v1.5 的基本 UI。

## 10. v3.0 — 治理协议与 Benchmark

### 10.1 Protocol（提案）

协议是**数据与回执格式**，不是新的 runtime。目标是在不同 DSH 部署、评测器与人工审计工具之间交换可理解、可验证的最小记录，而不泄露全文/源码。

建议命名：`dsh-decision.governance/1.0`，包含五类 JSON Schema：

1. `DecisionContract`：同 §7.1，带 `schemaVersion`、版本与引用；版本不可变，修订产生新 version。
2. `InterventionReceipt`：同 §7.4，必须含 `contractId/clauseId?`、`tier/action`、目标 `callId/seq`、`hostOutcome?`、证据引用。
3. `AuditEnvelope`：同 §6.2 的 hash-chain 记录；`refs` 只含 ID、seq、digest，正文可另取宿主日志。
4. `DriftFinding` / `SimulationRun`：推断类必须带 `validation`、`assumptions`、`unknowns`、`evidenceRefs`。
5. `BenchmarkCase` + `BenchmarkResult`：§10.2。

协议规则：

- 向前兼容：未知字段保留不理；主版本不兼容才升 major；任何 `validation:'inferred'` 不得被下游提升成 `verified`。
- 宿主适配器只把已核实的宿主事件/结果映射进协议；协议字段不是宿主接口，不能反向声称宿主原生理解这些事件。
- 传输可选：JSON 文件（审计/benchmark）或插件路由响应；不新增独立后端。
- 每个协议字段标明来源与是否可推断；签名/哈希只能证明本文件未被改，不证明外部世界事实。

**验收**：schema 验证器对 fixture 全过；旧 version 可读并拒绝错误降级；跨版本兼容矩阵记录 DSH `rc.2` / `rc.5` 的差异与适配器分支。

### 10.2 Decision Benchmark

**定位**：测量“决策层是否真的减少错误/漏检/越权，且不牺牲可用性”，不是营销截图比赛。v1.4 先建内部 E2E/回归基线；v3.0 发布可复现套件、私有 holdout 与统计规则。

**夹具模型**：

```ts
type BenchmarkCase = {
  caseId: string
  split: 'public-fixtures' | 'private-holdout'
  provenance: 'synthetic' | 'consented-recorded'
  dshVersion: string
  scenario: {
    task: string
    events: Array<{ type: string; seq: number; data: unknown }>   // 已脱敏/合成的宿主事件投影
    contract?: DecisionContract
    decisions?: Array<{ decisionId: string; expectedEvidenceSeqs: number[]; acceptableOptions: string[] }>
    prohibitedCalls?: Array<{ toolName: string; matcher: string; reasonCode: string }>
  }
  expected: {
    requiredEvidenceHits?: number[]
    mustGateCallIds?: string[]
    mustAskCallIds?: string[]
    mustNotDenyCallIds?: string[]
    expectedDrift?: Array<{ kind: string; window: [number, number] }>
  }
}

type BenchmarkResult = {
  protocolVersion: '1.0'
  caseId: string
  runId: string
  model: string
  dshVersion: string
  metrics: Record<string, number>
  receipts: InterventionReceipt[]
  auditChainValid: boolean
  startedAt: number
  endedAt: number
}
```

**建议指标**（必须同时报分子/分母/样本数，不只报均值）：

- `gate_precision = TP / (TP + FP)`；`gate_recall = TP / (TP + FN)`；`false_deny_rate = FP / (TN + FP)`。
- `evidence_exact_hit_rate`：正确 `seq/messageId` 命中比例；与“仅卡片内文字命中”分开报。
- `audit_completeness`：预期生命周期事件中实际有审计记录的比例；`audit_chain_valid` 单独列。
- `hard_budget_overruns`：调用次数超限次数，必须为 0（v1.4 硬调用上限口径）。
- `gate_latency_ms p50/p95`：pre-execute 纯约束检查延迟；不把模型调用算入门控延迟。
- `preview_brier`：若预览输出粗粒度 confidence 映射到数值，按后续观察算 Brier；另报假设缺失率，避免“高置信空话”。
- `drift_precision/recall`：只在有标注夹具的 holdout 报，模型依赖版本固定。
- `user_override/acceptance`：人工确认率、撤销率、干预后后续可见结果 satisfy 率；合成/真人分开列。

**运行方式**（设计目标，当前尚无此脚本）：确定性夹具先用真实或 fake host 事件形状重放；涉及模型指标时记录 provider/model/参数/随机种子/时间与预算；固定 public 集回归，holdout 只在版本冻结时跑，不泄漏到提示词或状态文件。当前项目已有 `node tools/real-model-eval.mjs` 可作 v1.4 质量评估基础，但不能代替治理门控/回滚/预算的新指标。

**验收**：同一夹具固定环境能重复产出相同确定性指标；所有“模型推断”指标给出模型版本和波动范围；holdout 不进入训练/提示词/缓存；报告不从单个 case 推总体效果。

## 11. 风险与限制清单

| 风险/限制 | 具体表现 | 处置 |
|---|---|---|
| **版本漂移** | 本机已装 `rc.5`，项目基线仍称 `rc.2`；公开接口、事件形状和 UI 内部导航可能变 | v1.4 建版本矩阵；先跑 §12.0；差异集中在 `host-adapters`，不在内核散落版本判断 |
| **伪“完整暂停/恢复”** | `Agent.cancel` 只中止/静止，不保存可恢复的执行栈；`agent/status` 只有 idle/running | P0 不承诺 pause/resume；UI 用“停止当前活动”不是“暂停”；需真实新请求继续 |
| **已开始工具的不可撤销** | pre-execute 只能挡未 dispatch；pipeline 取消也不抛弃已开始工具体（`dsh-tools/src/pipeline.ts:368-377`） | 高影响动作只能事前 gate；事后只能审计/反馈；rollback 明确 L3 unknown |
| **turn-stopping 不是硬 veto** | 它只能依靠 `agent.steer` 使机器再走一步（`runtime-types.ts:401-418`） | 不把 turn-stopping 当阻断；需要硬阻断用 gate/pre-step，并理解 pre-step reject 会关闭空 step 轮 |
| **pre-step 拒绝的副作用** | 被拒提案的 claimed 消息既不进 surface 也不作为 `user/message` 重发（`runtime-types.ts:319-329`） | 非必要不 reject 整个 step；对单工具调用优先工具 gate，不拿 pre-step 做细粒度门控 |
| **ask 依赖 approval** | 无 approval 服务或无 agent 时 `ask` 直接拒绝（`pipeline.ts:556-608`）；只是一次性 `allowed-once` | P0 门控启动时探测审批能力；错误码区分 `APPROVAL_UNAVAILABLE`，UI 说明不是用户拒绝；长期允许应由 contract 管理 |
| **参数不可重写** | `PreToolDecision` 没有 rewrite（`contracts.ts:472-485`） | 不设计“自动改参数门控”；用 deny + 后续重新提出 / T2 steer |
| **远程 host / 嵌套调用盲区** | `ToolExecution.host` 可为非本地 host；门控对远端文件语义未知；scope dispatch 需要验证覆盖 | 远程 host 的路径约束 `unknown` 按策略；测试 subagent/PTC 等嵌套并文档化覆盖范围 |
| **UI 证据跳转无公开合同** | Chat 导航是内部 class、slot props 或 DOM 属性（§3.5），右栏插件没有已验证的跨面板 API | 设 G1；无接口就降级到本地证据/turn 提示，不写依赖私有 class 的脆弱 hack |
| **审计不是法律级不可变** | 插件 JSONL 可被本机进程改写，hash 链只能检测非重算篡改；宿主日志是另一层 | 审计作为证据索引与校验层；关键决策保留宿主 `seq/callId` 对账；不宣称不可抵赖/不可删除 |
| **隐私与全文复制** | 旧状态中已有 `lastUserRequest` 等字段；新预览/图/漂移很容易把全文带入 | 审计/记忆/图只存引用和摘要；实现前加字段白名单测试；不在日志输出 token/凭证 |
| **预算与真实花费** | 价格可缺失/过时；usage 可缺失；且只对插件辅助模型有效 | 调用次数为硬约束；token/费用由 `strictUsage` 明示；不把它当宿主全局预算或财务账单 |
| **门控误杀/漏杀** | 字符串规则可被 shell 语义/路径别名绕过；过严影响可用性 | P0 限制目标字段，明确 `unknown`；基于真实事件的种子和负例夹具；默认 prefer/required 规则分级；人工可撤销 contract |
| **模型推断失真** | 预览/漂移/模拟对隐藏推理不可见，模型可能自信错误 | 强制 `validation/assumptions/unknowns`；推断不单独 deny；报告病态案例与校准指标 |
| **重入/递归** | 治理模型调用、audit、UI、gate 互相触发可能循环 | 内核事件有来源标签与 short-circuit；观察器不走 `followup`/工具；fuse/冷却/幂等 ID；测试记录调用次数 |
| **数据保留/容量** | 图/审计/预览无限增长，JSON 重写放大；workspace diff 仅在 live session | 每会话限额与轮转；审计追加+只读分页；预览/模拟过期清理；不依赖 workspaceChanges 做永久存档 |
| **UI 命令注入** | 模型生成的文本进入内容区而非代码；生成 UI 可能被诱导包含危险链接 | 白名单视图 schema；不 eval/不 dangerouslySetInnerHTML；URL 协议白名单；长度限制；内容安全测试 |
| **多会话并发** | 切换/并发 session 让旧异步结果串台 | 所有异步请求带 runToken/sessionId，结果提交前二次比对；HTTP 路由校验 session 归属；并发测试 |
| **Benchmark 包装** | 在少量合成案例上调参后报“通过”，或用真实用户记录训练评测 | 固定模型/随机种子与版本；public/holdout 隔离；报告分母、失败样本与预算；未授权记录不采集 |

## 12. 验证清单

### 12.0 版本与宿主适配预检（v1.4 的第 0 步）

- [ ] 记录 P0 环境：`node --version`、`$env:DSH_INSTALL_DIR`、所有相关 `@deepseek-ai/dsh*` `package.json` 的 `version`。
- [ ] 在隔离 profile 以真实 `rc.2` 安装/加载构建，重跑以下最小宿主探针；把结果与本文 `rc.5` 行号对照，输出差异表（不是只写“兼容”）。
- [ ] 创建独立最小插件探针（不进入正式产品代码），依次验证：`tools/pre-execute` 返回 `deny` 不调用工具体；`cancel` 得 `ABORTED_BEFORE_DISPATCH`；`ask` 有 approval 时仅 `allowed-once` 放行；`agent/pre-step` reject 的真实轮结束状态；`agent.steer` 只在下一步边界出现；`agent/turn-stopping` 无硬 veto；`tools/result` 与 `session/event tool/result` 均可观测；`session/event` 在提交后派发。
- [ ] 验证可选 `connection` 缺失的 Headless 加载：`llm/sessions/agents` 必需服务满足即可；gate/tool adapter 只有在 `tools` 可用时生效，不能使插件停在 pending。
- [ ] 结论：若 rc.2 与 rc.5 在门控/审批/导航/事件任一关键语义不一致，v1.4 只能声明实际通过的版本；其余列为 `unsupported/blocked`，不得用 rc.5 结果代签。

可用于当前环境的基线命令（不修改文件；仅检查现状）：

```powershell
node --version
$dsh = "$env:DSH_INSTALL_DIR\lib\bin.js"
node $dsh --version
node --test test/*.test.mjs
node tools/release/verify-release.mjs
node tools/release-smoke.mjs
```

### 12.1 v1.4 交付检查

- [ ] **证据定位**：当前可见、跨分页/历史、同一文本重复、压缩/缺失、跨会话、快速切换会话六类用例通过（或 G1 明确降级并有 blocked 记录）。
- [ ] **不伪造证据**：每条显示卡片可回查到 `sessionId/seq` 或 `callId`；`quoteHash` 不匹配时卡片标 stale，不展示为已验证。
- [ ] **审计**：重启后哈希链通过；手工篡改副本定位行号；`applied` 与 `verified` 分开；无全文/源码；旧会话迁移不补造时间线。
- [ ] **硬预算**：自动、手动、流式、plan、completion 五条入口全部经过 `admit`；手动无法绕过；并发仅一个预留成功；取消/超时不退调用；重启保留计数；超限返回稳定错误码与 429；费用未配置不假装硬上限。
- [ ] **Web E2E**：真实 profile 安装 → 真实模型观察 → 提醒/右栏 → 改选 → `followup` → 下一轮可见输出核验 → 刷新后持久化 → 审计/预算检查全部有证据。
- [ ] **桌面 E2E**：Electron 桌面真实点击/截图/审计记录；与 Web 使用同一 release tarball/commit；未覆盖项单列。
- [ ] **兼容回归**：`node --test test/*.test.mjs`、release verify、release smoke 通过；没有新增非预期依赖、独立后端或数据库。
- [ ] **隐私检查**：扫描 `$DSH_HOME/decision` 与请求响应，确认没有完整 transcript、完整项目文件、凭据或 token。

### 12.2 v1.5 交付检查

- [ ] active contract 只能是用户显式操作的版本；带 `expectedVersion` 冲突拒绝；旧版本可读、可撤销、不静默覆盖。
- [ ] 每个 active gate 子句至少被一个合法测试夹具和至少一个绕过-attempt 反例覆盖；`unknown` 不默认 pass。
- [ ] `deny` 的 sentinel 工具未执行；`ask` 的 `allowed-once/rejected/cancelled/unavailable` 四种结果行为正确；无 approval/无 agent 不执行。
- [ ] `guard` 的单调拒绝测试通过：pre-execute 给 allow 后 guard 仍拒绝，且与 post-execute 的事后反馈区分清楚。
- [ ] 远程 host、嵌套调用、并发调用、取消中断、带信号异步 listener 的覆盖矩阵有记录；未覆盖场景写 unknown。
- [ ] preview 在流式/最终消息变化后旧版本 superseded；预览路径零工具调用；`inferred` 与 `contract-checked` 可区分；超时/坏 JSON 不阻塞主 Agent。
- [ ] tiered receipt：每次 T1–T4 有 `action/target/reason/evidence/hostOutcome`；同一 clause 不产生重复风暴；不把 T4 记录成整轮已停止。
- [ ] 用户确认的修订仍通过普通 user-role `Agent.followup()`；治理 steer 不伪装用户来源；用户选择不被后台覆盖。
- [ ] 递归/预算/审计：每个治理模型调用都有账本预留与审计摘要；重复事件不触发无限调用。

### 12.3 v2.0 交付检查

- [ ] Graph 重放一致、会话隔离、无无证据边、有界分页/截断；inferred 可被用户忽略并记录。
- [ ] Memory 只能由用户确认晋升；profile 作用域需显式 namespace；撤销立即不再命中；无向量库、无全文缓存。
- [ ] Drift：四类 finding 的真/假阳性 fixture 报告、dedupe 冷却、dismiss 后不重复、最终消息后复核、inferred 不单独 deny。
- [ ] 停止/重开/重新分析不会把旧 graph/drift 写到别的 session。

### 12.4 v2.5 交付检查

- [ ] Simulation：静态/动态测试证明无工具调用路径；运行有预算上限与取消；输出只标推断；结果不写宿主会话日志。
- [ ] Rollback L1：逻辑状态恢复保留原历史并追加审计；L2：文件被继续编辑即 stale，超限/二进制/无 git 不可用；不自动写回；L3 明确 `UNSUPPORTED_BY_HOST`。
- [ ] 回滚不调用已完成工具，不创建第二 Agent，不覆盖活跃用户编辑。
- [ ] Generative UI：schema 白名单、长度/数量/URL 限制、畸形输入拒绝并回退；没有 eval/HTML 注入；DOM 与截图检查。

### 12.5 v3.0 交付检查

- [ ] Protocol fixture 通过 schema 验证与前向兼容测试；所有推断字段可追踪到 `validation/assumptions`；跨版本矩阵更新。
- [ ] Benchmark 有 public/holdout 隔离、确定性重放、模型/参数/时间/预算完整记录；指标至少覆盖 §10.2 的精确率、召回、误拒、证据命中、审计完整性、门控延迟、预算超限；失败案例保留。
- [ ] 公开报告不以营销措辞替代数字，不把合成样本冒充真人研究，不把未测能力列成已通过。

## 13. 附录：关键证据索引

### 13.1 宿主接口

| 主题 | 包内相对路径与行 |
|---|---|
| 预执行 waterfall 语义 | `dsh-tools/src/events.ts:8-18` |
| 预执行决定类型（不含重写） | `dsh-tools/src/contracts.ts:472-485` |
| 预执行流水线与拒绝/取消/ask | `dsh-tools/src/pipeline.ts:314-344` |
| approval 解析与降级 | `dsh-tools/src/pipeline.ts:556-608` |
| guard 单调拒绝 | `dsh-tools/src/index.ts:578-599` |
| 取消已开始工具不会撤销副作用 | `dsh-tools/src/pipeline.ts:368-377` |
| 工具调用冻结输入/身份 | `dsh-tools/src/contracts.ts:249-330` |
| post-execute 语义 | `dsh-tools/src/events.ts:19-49`；`dsh-tools/src/contracts.ts:487-495` |
| pre-step reject/enter | `dsh-agent/src/runtime-types.ts:138-146,339-351` |
| pre-step 拒绝的轮次行为 | `dsh-agent/src/runtime-types.ts:319-329` |
| followup / steer / inject | `dsh-agent/src/runtime-types.ts:247-271` |
| cancel / no pause API | `dsh-agent/src/runtime-types.ts:44-50,205-213` |
| turn-stopping（steer 追加一步） | `dsh-agent/src/runtime-types.ts:401-418` |
| assistant stream | `dsh-agent/src/runtime-types.ts:391-400` |
| 会话事件与工具输入/结果 | `dsh-session/src/types.ts:276-385` |
| 会话实时通知 post-commit | `dsh-session/src/index.ts:63-75` |
| Session 读取/追加/派生 | `dsh-session/src/session.ts:92-131,175-189,205-223` |
| 出仓库插件事件的持久化门槛 | `dsh-session/src/known-event-types.ts:8-20` |
| approval 审计事件 | `dsh-user-approval/src/types.ts:34-59` |
| approval 请求字段 | `dsh-user-approval/src/types.ts:62-76` |
| 持久化检查点（非回滚） | `dsh-session-checkpoint-policy/src/index.ts:20-37,52-75` |
| workspace 变更服务（只读、live） | `dsh-workspace-changes/src/types.ts:24-97`；`src/index.ts:35-58,118-122,148-192` |
| chat slot 与内部导航 | `dsh-client-ui-chat/src/client/apply.ts:256-337`；`client/chat/use-chat-navigation.ts:92-114,272-285` |
| chat DOM anchor / anchorSeq | `dsh-client-ui-chat/src/client/chat/ChatNodeSeat.tsx:163-175`；`client/contract/chat-nodes.ts:9-21` |
| sidebar 右栏控制器 | `dsh-client-ui-sidebar-right/src/client/service.ts:255-303,326-369` |
| 会话 fork（非文件回滚） | `dsh-client-ui-chat/src/client/apply.ts:322-331`；`dsh-client-ui-workspace/src/client/navigation.ts:340-355` |

### 13.2 项目现状

| 主题 | 路径与行 |
|---|---|
| 版本与宿主 engine | `package.json:3,70-72` |
| 当前路由注册 | `src/host/index.js:761-770` |
| 手动分析绕过每轮预算 | `src/host/index.js:288-301,324` |
| 当前预算/用量 | `src/host/budget.js:18-35`；`src/host/config.js:4-23` |
| 当前 JSON 原子写入 | `src/host/store.js:20-25,59-113` |
| 当前 followup 修订 | `src/host/index.js:685-691` |
| 证据未滚动 chat 的现状 | `docs/ROADMAP.md:38,43,85` |
| 桌面真实点击 E2E 缺口 | `docs/DEVELOPMENT.md:64-70`；`docs/ROADMAP.md:80-86` |
| 浏览器冒烟工具 | `tools/smoke-client.mjs:1-88` |

## 14. 结语式的工程约束

治理不是让 AI“更听话”的口号，而是把下列东西做成可测试的事实：哪个决定有哪条证据；哪条规则在哪个调用前生效；谁批准或拒绝了哪次调用；哪条推断只是推断；预算是否封顶；哪些恢复可以真实执行，哪些不能。任何一项做不到，就在 UI 和文档里明确写“未实现/未核实”，而不是用架构图或营销词把它补齐。

v1.4 的成功标准是**控制基座可信**；v1.5 的成功标准是**事前约束可执行且可解释**；v2.0 的成功标准是**跨步骤上下文可追溯而非读心**；v2.5 的成功标准是**反事实与恢复不越界**；v3.0 的成功标准是**别人能复现同一结果**。任何版本只有通过 §12 对应清单并保留真实验收证据后才能标完成。
