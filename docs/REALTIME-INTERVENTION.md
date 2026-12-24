# DSH Decision 实时决策干预 — 宿主能力核验与 v2.7/v2.8 计划

基线：实际安装的 DSH 为 `0.3.0-rc.5`（`dsh-agent` / `dsh-tools` / `dsh-llm` 的 `package.json` 均为 `0.3.0-rc.5`）。下文行号来自本机安装包；任何对外兼容声明仍需在目标 DSH 版本上复测。

## 1. 已核验的宿主接口（DEC-2701）

| 能力 | 证据 | 结论 |
|---|---|---|
| `agent/pre-step` waterfall | `dsh-agent/src/runtime-types.ts:139-146,339-351`；`dsh-agent-loop/src/agent.ts:288-305` | 监听器收到 `{agent, messages, turn, step, signal, modelSelection}`，可 `await next()` 后返回 `{kind:'reject'}` 或 `{kind:'enter', messages}`。可以替换/追加进入该 step 的 UserMessage 列表，也可在模型调用前拒绝整个 step。 |
| `agent.inject(UserMessage)` | `dsh-agent/src/runtime-types.ts:263-271`；`dsh-agent-loop/src/agent.ts:177-187` | 队列目标 `next-step`，`wakeup=false`。运行中的 driver 在最近的下一个 step 边界消费；空闲时保持 pending，由下一次 followup/steer 唤醒。适合“生成前上下文注入”，但不会启动一个新回合，也不保证赶在某次已开始的 step 之前。 |
| `agent.steer(UserMessage)` | `runtime-types.ts:253-261`；`agent.ts:181-183` | 同样进入 `next-step`，但 `wakeup=true`；是在 step 边界插入 steering，不是抢占已经开始执行的工具。 |
| `agent.followup(UserMessage)` | `runtime-types.ts:241-252`；`agent.ts:177-179` | 进入 `next-turn` 并唤醒；只用于正常的用户修订消息。现有 Revision Loop 已使用。 |
| `UserMessage` 构造 | `dsh-llm/src/message.ts:187-189,271-278`；session 校验 `dsh-session/src/validation.ts:297-315` | 需要 `id`、`role:'user'`、`content` 数组、`source` 对象且 `kind` 非空字符串；插件可用自定义 source kind（类似 `dsh-schedule` 的 `createUserMessage({source:{kind:'schedule'}})`）。 |
| `tools/pre-execute` waterfall | `dsh-tools/src/events.ts:8-18`；`contracts.ts:472-485`；`pipeline.ts:556-608` | 在 dispatch 前运行；可异步等待；可返回 `allow / deny{reason,info?} / cancel / ask{reason?,displayReason?}`。`ask` 由宿主 approval 服务解析，只有 `allowed-once` 放行。**明确不支持改写工具参数**。 |
| 工具结果反馈 | `dsh-tools/src/contracts.ts:459-467,473-485` | `deny` 的 `reason` 会作为 model-facing 工具失败内容回到 Agent；可用于让 Agent 在下一步重新规划，而不是重写本次参数。 |
| `agent/turn-stopping` | `dsh-agent/src/runtime-types.ts:401-418` | 只能通过 `agent.steer(...)` 追加一步或让回合结束，不是硬 veto。 |
| Pause / resume、事务级回滚 | 本机 `dsh-agent` / `dsh-tools` / `dsh-session` 未发现公开 pause/resume 或 workspace restore API | 不宣称支持无限等待、暂停整轮或回滚已完成工具动作；`Agent.cancel` 是取消并清空活动，不是暂停。 |

## 2. v2.7 已落地部分

### DEC-2704 / DEC-2705：生成前注入规则与偏好

- 新增 `src/host/brief.js`：`buildDecisionBrief({policy, memory})` 输出最多 1800 字的纯中文约束简报：
  - 工作区规则四类：可以直接做 / 只需提醒 / 必须先问 / 一律禁止；
  - `max_extra_cost_usd`、`preserve_public_api` 约束；
  - 当前 workspace 最近 8 条用户已记住的选择；
  - 明确声明“不是新任务、目标不变、用户最新明确要求优先”。
- 新增 `contextInjection` 设置，默认 `true`，可在 `/api/decision/settings` 里关闭。
- `index.js` 注册 `agent/pre-step` 监听：先 `await next()`；仅在 `step === 1`、非 disabled、未取消、工作区存在且尚未含 source kind `dsh-decision` 的消息时，追加一条 user-role、source `{kind:'dsh-decision', form:'instructions', summary:'工作区决策约束'}` 的消息。
- 每次注入写 `brief.injected` 审计（policyId、memoryCount、timestamp）；不记录简报全文。
- **已验证范围**：Host fake 集成测试覆盖 listener 的参数、返回结构、消息 source/content 与审计；未在真实 DSH Desktop 上做一次实际模型回复验证。
- **重要限制**：这是一条 user-role 插件上下文消息，模型可能把它当作额外用户内容；DSH UI 可能显示为一条来自插件来源的 user 消息。必须做真实桌面 E2E 才能确认其对模型行为、界面呈现和成本的影响。

### DEC-2706：预测与实际决策分离

- `src/host/preview.js` 的预判决策现在带 `origin:'predicted'`；`state.preview` 与 `state.decisions` 存储在独立字段，预判永不进入 `state.decisions` 或 `history`。
- UI 的预览区继续明确标注“执行前推测 · 不是已发生的事”，实际决策卡才有原文引用与 evidence 校验。

### DEC-2702 / DEC-2703：发送前预检（v2.10 已实现）

- 核验到公开客户端 API：`dsh-client-ui-conversation/src/client/service.ts` 暴露 `ctx.conversation.input`（`SessionInputResolver`）；`dsh-experimental-client-ui-forge/src/client/review-page/review-mount.ts` 的实际用法显示：`const scope = ctx.sessions.scope(sessionId); const conversation = scope.get('conversation'); const input = conversation.input.for(scope)`。
- `SessionInput.state.getSnapshot().draft` 可读取当前未发送草稿；`setDraft(text)` 改写草稿；不会自动发送。该 API 需要客户端插件 `inject` 包含 `sessions`（已加入）。
- 实现：输入框治理条的「预检下一轮」按钮读取草稿 → `POST /api/decision/preflight`（模型预判，返回 `predicted:true` 决策）→ 面板显示推断卡片 → 用户选择 → 「把选择写进输入框」把可见的 `【发送前预检选好的要求】` 段落写回草稿，由用户自己发送。
- 预判决策带 `origin:'predicted'`，只存在 `state.preview`/响应中，不进入 `state.decisions`；不自动发送、不静默改写用户消息。
- 限制：这是显式点击触发的预检，不是对每次手动发送的自动拦截；真实 DSH Desktop 中的草稿读写 UI 还没做 E2E。

### DEC-2707：事后卡片生效范围说明

侧栏决策页新增生命周期提示：卡片描述刚收到回答中已存在的选择；编辑只是草稿；点击“发送修改给 AI”才通过 `Agent.followup()` 发出一条普通 user 消息，影响下一轮，不能倒回上一轮或重放已完成工具。

## 3. v2.8 实时干预：初版已实现与边界

### 可用于实时检查点的控制面

`tools/pre-execute` 是真实 dispatch 前异步 waterfall，可以 `await` 一个有限时间的决策检查 Promise，然后返回：

- `allow`：继续原工具；
- `ask`：交给宿主 approval UI，只有 `allowed-once` 放行；
- `deny{reason}`：不执行工具，并把 reason 作为工具错误交回模型，让它下一步重新规划；
- `cancel`：按取消结果结束本次调用。

### 竞态处理原则（v2.8.0 初版）

```text
tools/pre-execute(exec)
  ├─ 先做确定性工作区规则评估（同步）→ block/ask 可直接返回
  ├─ 对高风险工具（依赖安装、删除、写配置、凭证、写文件等）：
  │   ├─ 查当前 session 是否已有待确认/阻塞决策 → 立即 deny/ask
  │   ├─ 若当前有同一 turn 的实时 observer 正在分析，且工具受影响 →
  │   │     await Promise.race([checkpointPromise, timeout(exec.signal, waitMs)])
  │   └─ 超时/分析失败 → 按风险降级（高风险 ask，低风险 allow）
  └─ 记录 checkpoint 审计（等待毫秒、决策依据、最终动作）
```

必须遵守：

- 监听器必须观察 `exec.signal`；取消后清理等待并返回 `cancel` 或让调用自然取消，不悬挂 Promise。
- `waitMs` 上限应由设置控制（例如 800–2000 ms），辅助模型不得无限等待。
- 不需要打断所有决策；只有 `block/require_approval` 或达到干预阈值的高影响项才等待用户。
- 用户选择替代方案时不能改写原工具参数；通过 `deny.reason` 把用户选择反馈给模型，由模型在下一步重新规划；或由宿主支持的 steer 发送新要求。当前已核验的是 deny reason 回到模型；steer 的时序/竞态仍未真机验证。
- Decision Observer 的异步分析结果与工具调用要通过 `sessionId + turn + decisionId + toolName/category` 关联；目前 `tools/pre-execute` 能拿到 `exec.agent.session`、`callId`、工具名和参数，但 Observer 的决策与具体 tool call 之间没有宿主原生关联 ID，只能由插件推断并标记 `inferred`，不能冒充事实。

### v2.8.0 初版实现

- `src/host/checkpoint.js`：`checkpointCategory(exec)` 用确定性规则识别 `new_dependency` / `delete_existing_files` / `expose_credentials` / `architecture_change`；`buildCheckpointChoices` 生成“确认并继续 / 关联决策中的非默认备选 / 不采用并让 AI 重新规划 / 取消这次操作”；`buildCheckpointPrompt` 生成普通中文说明。
- `index.js` 的 `tools/pre-execute`：先执行工作区策略（block/ask 仍走宿主语义）；若策略未显式放行（或没有策略文件）且命中高风险类别，则：
  1. 若当前 runtime 有进行中的 observer `analysisPromise`，最多等待 `min(800ms, checkpointWaitMs)`；
  2. 创建 `state.checkpoint`（带 choices、createdAt、expiresAt），等待 `POST /api/decision/checkpoint` 或 `checkpointWaitMs` 超时（默认 30000ms（30 秒））；
  3. 选择 `allow` → 继续；`reject` 或某个备选 → `deny{reason}`（不改写工具参数，reason 告诉模型用户选了哪个方案并请它重新规划）；`cancel` → `cancel`；超时按 `checkpointTimeoutAction` 默认 `ask` 转交宿主审批。
- `publicState` 暴露 `checkpoint`；`POST /checkpoint` 以 `CHECKPOINT_GONE`/`INVALID_CHECKPOINT_CHOICE` 拒绝过期或无效选择；写 `checkpoint.created/resolved/timeout` 审计；session 销毁时取消 pending checkpoint。
- 客户端新增 `CheckpointOverlay`（`shell.overlay`）：轮询当前 session 的 pending checkpoint，显示标题、风险说明和按钮；点击调用 `/checkpoint`；有 pending checkpoint 时提醒 overlay 自动隐藏。
- 设置新增 `realtimeCheckpoint`（默认 true）、`checkpointWaitMs`（默认 30000）、`checkpointTimeoutAction`（默认 ask）。
- **关联增强**：`findRelatedDecision` 综合类别/kind/tags 与工具参数中的关键词（例如 `pnpm add redis` 的 `redis` 匹配决策文本/选项）打分，checkpoint 记录 `correlation:{decisionId,confidence:'inferred',reason}`。没有宿主原生 ID，仍只能标为推断。UI 里的备选只来自关联决策的 non-default options；不是任意自由输入。未做真实 DSH Desktop E2E。

### v2.8 任务状态（更新）

| 任务 | 状态 |
|---|---|
| DEC-2801 连接 Observer 与 Decision Gate | 初版：Gate 可等待进行中的 analysisPromise，但未做完整决策映射 |
| DEC-2802 决策与待执行工具关联 | 部分：按类别/参数启发式查找相关决策，无宿主原生 ID |
| DEC-2803 实时决策检查点 UI/数据模型 | 初版：state.checkpoint + CheckpointOverlay |
| DEC-2804 选择/确认/拒绝/继续 | 初版：allow/alternative/reject/cancel；无自由文本备选 |
| DEC-2805 异步分析竞态 | 部分：有限等待、超时降级、取消清理；未做完整 E2E |
| DEC-2806 有限等待/超时降级 | 已实现并有单测 |
| DEC-2807 修改后局部重新规划 | 部分：deny.reason 让模型重新规划；未 E2E |
| DEC-2808 桌面端真实 E2E | 未实现 |

## 4. 结论

- 已验证：`agent/pre-step` 注入上下文、`agent.inject/steer/followup` 队列语义、`tools/pre-execute` 异步门控及 deny/ask 语义、UserMessage 自定义 source 可行性。
- 已实现并入测试：基于 `agent/pre-step` 的规则/偏好简报注入（v2.7 部分）与预测/实际决策分离。
- 初版已实现：高风险工具调用的实时检查点、有限等待/超时降级、五选项确认 UI、deny 反馈让模型重新规划（Host 集成测试通过，未真机 E2E）。
- 未实现、不得宣称：Observer 决策与 tool call 的宿主原生关联、自由文本多选确认、暂停/恢复整轮、工具参数改写、事务回滚、真实桌面端 E2E。发送前预检已作为显式点击流程实现，但不是自动发送拦截。
