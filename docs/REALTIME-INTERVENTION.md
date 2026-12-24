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

### DEC-2702 / DEC-2703：发送前预检尚未实现

本机已核验的 DSH 接口中，**未找到可在用户点击发送前取得或修改 composer 草稿文本的公开插件事件/服务**。现有 `user/message`、`agent/pre-step` 都发生在用户已经发送之后；`conversation.input.overlay` 只是 UI slot，不提供草稿文本或发送前拦截 API。因此 v2.7 不声称“发送前预检”已实现；若需要真正发送前预检，需要继续核验 DSH composer/发送管线或由 UI 层提供显式“本轮预检”流程，且不能把 `agent/pre-step` 误称为发送前事件。

### DEC-2707：事后卡片生效范围说明

侧栏决策页新增生命周期提示：卡片描述刚收到回答中已存在的选择；编辑只是草稿；点击“发送修改给 AI”才通过 `Agent.followup()` 发出一条普通 user 消息，影响下一轮，不能倒回上一轮或重放已完成工具。

## 3. v2.8 实时干预：工程设计与未实现项

### 可用于实时检查点的控制面

`tools/pre-execute` 是真实 dispatch 前异步 waterfall，可以 `await` 一个有限时间的决策检查 Promise，然后返回：

- `allow`：继续原工具；
- `ask`：交给宿主 approval UI，只有 `allowed-once` 放行；
- `deny{reason}`：不执行工具，并把 reason 作为工具错误交回模型，让它下一步重新规划；
- `cancel`：按取消结果结束本次调用。

### 竞态处理原则（计划，未实现）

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

### v2.8 任务状态

| 任务 | 状态 |
|---|---|
| DEC-2801 连接 Observer 与 Decision Gate | 未实现；已核验可用控制面与事件原料 |
| DEC-2802 决策与待执行工具关联 | 未实现；需要插件推断并测试 |
| DEC-2803 实时决策检查点 UI/数据模型 | 未实现；仅在架构层定义 |
| DEC-2804 选择/确认/拒绝/继续 | 未实现；宿主 `ask` 已有确定性审批，但自定义多选可能需要宿主 approval 或额外 UI，尚未核验 |
| DEC-2805 异步分析竞态 | 未实现；设计见上 |
| DEC-2806 有限等待/超时降级 | 未实现；可在异步 pre-execute 中实现 Promise.race |
| DEC-2807 修改后局部重新规划 | 未实现；deny reason 让模型重新规划是可行路径，未 E2E |
| DEC-2808 桌面端真实 E2E | 未实现 |

## 4. 结论

- 已验证：`agent/pre-step` 注入上下文、`agent.inject/steer/followup` 队列语义、`tools/pre-execute` 异步门控及 deny/ask 语义、UserMessage 自定义 source 可行性。
- 已实现并入测试：基于 `agent/pre-step` 的规则/偏好简报注入（v2.7 部分）与预测/实际决策分离。
- 未实现、不得宣称：发送前草稿预检、Observer↔Gate 的自动实时检查点、有限等待 UI、多选式实时确认、暂停/恢复整轮、工具参数改写、事务回滚。
