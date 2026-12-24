# Design Mapping

## 模块映射

| 方案模块 | 当前实现 |
|---|---|
| Host Adapter | `src/host/index.js`、`src/host/config.js`、`src/host/store.js` |
| Decision Observer | `src/host/prompts.js`、`src/host/observer.js`、`src/host/validate.js`、`src/host/rank.js`、`src/host/deduplicate.js`、`src/host/explicit.js` |
| Decision Explorer | 选项/自定义/探索问题在 `client.js`；替代项由观察器 prompt 生成 |
| Revision Controller | `src/host/revision.js` + `src/host/index.js` 的 apply 路由 |
| Decision Panel | `client.js` 的 `DecisionPanel`、`DecisionCard`、`Settings` |
| Session Store | `src/host/store.js`，状态目录 JSON |
| Adaptive Scheduler | `src/host/stream.js` + `agent/assistant-stream` 监听 |
| Plan Observer | `src/host/plan.js` + `todo/write` 监听 |
| Cost Control | `src/host/budget.js` + 侧栏用量显示 |

## 数据流

```
session/event(turn/start → user/message → todo/write → assistant/message → turn/end)
agent/assistant-stream(start → text-delta chunks → end)
  → 按会话缓冲可见输出 / 待办计划 / 流式文本
  → 模型解析：provider/model 来自设置覆盖或 session.requestHeader()
  → runObserver: prompt → JSON(可修复) → 校验 → 显式指定过滤 → 去重 → 排序
  → 状态持久化 → 右侧栏轮询显示
  → 用户修改 → buildChangeSet → buildRevisionText
  → Agent.followup(user-role 消息)
  → 下一轮 assistant/message → 带 pending verification 再分析
  → fulfilled=true → status=verified → 移入 history
```

## 决策有效性

`Valid(d) = G(d) ∧ A(d) ∧ M(d) ∧ F(d)`

- **G 证据**：`evidenceQuote` 必须能从可见输出逐字定位（允许空白折叠）；不足 4 字、找不到、为空均丢弃。
- **A 自主**：prompt 排除用户已指定的要求；`explicit.js` 对单选决策中正向出现的明确选项做保守过滤（带否定词除外）。
- **M 实质影响**：prompt 的反向检验规则 + `impact` / `revisionCost` 评分。
- **F 可行替代**：2–4 个有差异选项；默认项必须存在且至少一个非默认替代。

## 卡片质量字段（1.2）

- `Decision.justification`：给用户直接读的第一人称选择说明，形状为“我选了 X，因为 Y。如果更看重 Z，W 会给出不同建议。”；Y 必须绑定本次请求。
- `normalizeJustification`：折叠空白；超过 120 字截断到 120 字；不足 4 字直接丢弃（存为空字符串），不抛错、不丢弃卡片。
- 旧会话（1.1 及以前）没有 `justification`：`store.loadSession` 补齐为 `''`，其余字段原样保留。
- 侧栏在 `explanation` 下方显示非空的 `justification`。

**有效性公式不变**：`Valid(d) = G(d) ∧ A(d) ∧ M(d) ∧ F(d)`。`justification` 不参与 G / A / M / F 任何一项；缺失、过短、截断都不改变验证结果。

`F` 中的标签检查在原有精确重复（`DUPLICATE_OPTION_LABEL`）之外，对去空白/标点/符号后相同、互相包含且短标签占比 >= 0.6、或编辑距离相似度 >= 0.8 的标签返回 `NEAR_DUPLICATE_OPTION_LABEL`。

真实模型评估新增 `cardQuality` 报告：有效卡数、justification 占比、备选数分布、拒绝原因分组（按错误码计数并列出标题），以及证据通过率与基线 `5 候选 / 4 过证据 = 0.8` 的对比；低于基线时脚本以退出码 4 结束。

## 提醒式界面与用户选择（1.3）

- 宿主 `ui-layout` 在 `root` 中声明 `shell.overlay: { kind: 'list', scope: 'root' }`，位于所有列之上且默认点击穿透；插件通过 `ctx.slots.inject('shell.overlay', () => ctx.slots.register({ name: 'shell.overlay', id: 'dsh-decision.reminder', order: 80 }, DecisionReminder))` 注册提醒入口，提醒根节点显式设置 `pointer-events: auto`。
- 提醒入口轮询现有 `/api/decision/session`，不新增 Host 路由。触发条件：
  - `reminderMode` 为 `toast` 或 `both`；
  - 最高优先级决策的 `priority >= reminderMinPriority`，或存在 `pendingRevision`；
  - 同一 `sessionId:activeGenerationId:decisionId:updatedAt` 未被“稍后”关闭；
  - 页面可见且设置 `enabled !== false`。
- 提醒卡显示标题、`justification`（缺失时退回 `explanation`）和 `AI 默认：<label>`；操作只有“查看并修改”和“稍后”。
- “查看并修改”通过 `sidebarRight.openTabIn(sessionId, 'decision-panel')` 打开侧栏，并把目标决策写入 `dsh.decision.focus`；侧栏加载后滚动到对应卡片，必要时展开被 `maxVisible` 折叠的卡片。
- `reminderMode = 'ask'` 时显示一次首次选择卡，用户选择后通过 `/api/decision/settings` 持久化；`sidebar` 模式不注册提醒展示，只保留侧栏。
- `autoOpenSidebar` 从 localStorage 迁移为持久化设置，默认关闭；只有显式开启且阶段策略允许时才自动展开侧栏。
- 提醒关闭记录保存在 `localStorage` 的 `dsh.decision.reminderDismissed`，最多保留 50 条，避免无限增长。

## 治理基础（1.4）

- **证据导航**：通过 `conversation.chat.assistant-actions` 注册每个助手消息的 `data-dsh-decision-anchor` 按钮；卡片“定位原文”滚动到锚点，消息按钮可打开侧栏。
- **审计记录**：`src/host/audit.js` 维护每会话最多 200 条审计，记录 `decision.detected`、`analysis.completed`、`analysis.blocked`、`revision.submitted`、`decision.verified`、`decision.not_followed`、`decision.applied`、`policy.evaluated`、`decisions.reset`。`publicState` 暴露最近 50 条与 `auditSummary`；不保存完整聊天记录、额外备注原文或凭证。
- **硬性预算**：设置 `budgetUsd` / `budgetTokens`（0 表示不限）。`analyzeOnce` 在模型调用前用当前累计用量检查，超限时写入 `status = budget_blocked`、`analysis.code = BUDGET_EXCEEDED` 与 `analysis.blocked` 审计，自动与手动分析均不调用模型。
- **决策契约**：`src/host/policy.js` 读取工作区 `.dsh-decision.policy.yml` 或 `.json`（最小 YAML 子集，零依赖），按 `kind/category/categories/tag/tags` 与维度评估 `allow/remind/require_approval/block`，结果写入决策的 `policyAction/policyReasons/policyId` 与审计。当前仅为建议性评估，不宣称强制拦截；真正的 `tools/pre-execute` gate 留待 v1.5 集成。
- **独立评测**：`tools/decision-benchmark.mjs` 使用 16 个中英文合成案例计算 Decision Precision / Recall、Evidence Accuracy、Alternative Validity、Revision Success Rate、Interruption Cost、Token Overhead、Task Success Rate，并支持阈值检查与回放。
- **路线与宿主核对**：长期路线、12 项能力、已验证宿主接口与未验证限制见 `docs/GOVERNANCE-ROADMAP.md`。

## 主动决策控制（1.4.1 / v1.5 起步）

- `src/host/gate.js` 把规范化策略映射为工具调用动作：直接匹配工具名，并使用 `delete_existing_files`、`expose_credentials`、`new_dependency`、`architecture_change` 的确定性参数规则。
- `index.js` 注册 `tools/pre-execute` waterfall：`block -> deny`、`require_approval -> ask`、`allow/remind -> next()`；`ask` 由宿主 approval 服务解析，缺失时宿主降级为拒绝；不修改工具参数。
- 设置 `gateEnabled` 默认开启；没有工作区策略文件时监听器完全透传。门控结果写入 `gate.blocked` / `gate.approval_requested` 审计，不记录工具参数。
- Decision Preview、自适应干预与漂移检测仍属于 v1.5/v2.0 的后续实现范围。

## Decision Preview 与 Adaptive Intervention（1.5）

- `previewEnabled` 默认关闭。开启后，用户消息事件在 Agent 回答前触发一次 `preview` 模型调用；`src/host/preview.js` 解析 2–6 个预判决策（无 `evidenceQuote`，明确标注为推断），存入 `state.preview` 并在侧栏显示。预判调用计入同一费用/Token 预算，并写 `preview.created` 审计。
- `src/host/intervention.js` 实现 `U = P_m × L_m - C_i - C_d`。每个决策附加 `intervention = { utility, action, threshold, components }`；`policyAction` 为 `block` / `require_approval` 时保留强制语义，否则按阈值决定是否 `remind`。
- 侧栏设置新增 `previewEnabled`、`interruptionCost`（默认 20）、`confirmationDelayCost`（默认 5）、`interventionThreshold`（默认 0）。提醒候选优先选择 `block` / `require_approval`，并抑制低效用提醒。
- 限制：Preview 是模型推断，不是已发生事实；它不替代证据校验。

## 决策拓扑与漂移（2.0）

- `src/host/graph.js` 构建插件自有图：`goal`、`decision`、`constraint` 节点；显式 `dependsOn` 与选项文本提及形成 `depends_on` 边，策略形成 `constrains` 边；同类不同选择的决策形成 `conflicts_with` 冲突。边带 `confidence: explicit | inferred`，不冒充宿主事实。`impactScope()` 返回传递依赖，`localReplan()` 生成受影响复核清单，不执行工具、不改文件。
- `src/host/drift.js` 做确定性漂移检查：禁止/需确认决策、成本与公共 API 约束、已确认选择变化、被禁止或需确认的工具调用、工作区外路径。工具原始参数不落盘；`state.drift` 以 `key` 去重并保留最近 50 条，产生 `drift.detected` 审计。
- `src/host/memory.js` 只把 `status=verified` 的用户选择提升为结构化记忆，按 workspace 作用域去重，保存到 `memory.json`（上限 500）；`memoryForWorkspace()` 提供检索。
- 侧栏显示漂移横幅与图摘要；`/session` 暴露 `graph / graphSummary / drift`；`/reset` 清空 graph 与 drift。语义重写、自动重规划执行、文件级回滚仍未实现。

## 治理 UI（2.1）

- 侧栏新增五个标签：**决策 / 图谱 / 审计 / 策略 / 记忆**。决策页保留卡片、预判、漂移与图摘要。
- **图谱**：用内联 SVG 绘制目标、决策、约束节点与边（实线=显式，虚线=推断），列出冲突与局部重规划复核清单。
- **审计**：显示最近审计事件的 event、状态、工具、策略、原因与时间。
- **策略**：通过 `GET/POST /api/decision/policy` 读取、校验并原子保存工作区 `.dsh-decision.policy.yml`；解析失败在编辑器内显示错误，保存成功立即影响工具门控。
- **记忆**：通过 `GET /api/decision/memory` 只列出当前工作区的已验证用户选择。
- 预判选项改为按钮，点击可写入“补充要求”；提醒卡片显示策略禁止/需确认与干预效用徽标。

## 聊天内联与输入框治理层（2.2）

- `conversation.chat.assistant-actions` 的锚点组件升级为治理状态条：显示当前消息匹配的决策数、策略约束数和关联漂移数；点击分别跳到决策页或审计页。共享 `getGovernanceSnapshot()` 2 秒缓存，避免每条消息重复拉取。
- `conversation.input.overlay` 注册 `InputGovernanceBar`：显示策略 id / 策略未配置 / 策略错误、费用或 Token 预算使用、漂移数量、待核验修改；点击跳转到对应侧栏标签。
- 侧栏监听 `dsh-decision:tab` 自定义事件；消息/输入框芯片通过 `openGovernanceTab()` 打开侧栏并定向切换标签。

## 交互式图谱、审计导出与策略模板（2.3）

- 图谱标签支持点击节点：用 `depends_on` 边 BFS 高亮下游影响节点，无关节点降低透明度；选中面板显示节点类型、策略动作、受影响节点，并可“定位决策卡片”跳回决策页。
- 审计标签增加筛选：全部 / 门控 / 漂移 / 修订 / 预算 / 策略；显示漂移发现列表；支持通过 Blob 下载当前会话审计为 JSON 或 Markdown。
- 策略编辑器提供五个模板（安全编码代理、只读审计、研究型代理、高自主低打扰、严格审批模式）；模板只填充编辑器，仍需点击“校验并保存策略”才会落盘生效。

## 2.4 UI 修复与无障碍

- `conversation.input.overlay` 治理条改为浮动在输入卡片上方（`bottom:8px; right:8px`），无策略/偏离/待核验/预算时返回 `null`，不再遮挡 placeholder。
- 侧栏底栏改为普通文档流（`position:static`），不再 sticky 覆盖卡片文字。
- 关系图改为圆角矩形节点（108×44，字号 11）、超出宽度横向滚动而不缩放、最多展示 12 个节点并提示未显示数量；节点可键盘聚焦、Enter/Space 选中。
- `/policy` 注册 `GET` + `POST`，`/memory` 注册 `GET`；策略/记忆加载状态与错误分离，旧会话异步响应丢弃；模板替换需确认、空审计禁用导出。
- `gate.js` 增加 `write_files` / `edit_files` / `modify_files` 到 `write` / `edit` / `apply_patch` / `str_replace_editor` 等工具的确定性映射，使“只读审计”模板名实相符。
- 文案分层：主标签用“决策/关系/记录/规则/记忆”，专业词作为次级标题或 tooltip；审计事件、状态与导出中文化。
- 主标签支持方向键/Home/End 切换、`aria-controls` 与 `role=tabpanel`；关键控件至少 24–28px，高优先级动态消息带 `role=alert` / `aria-live`。

## 2.5 用户体验重做

- **信息架构改为 3 个主页面**：`这次的选择`（默认）、`改动影响`、`以后怎么做`（内含 `做事规则 / 记住的选择 / 最近记录`）。事件里的内部 tab id 保持不变，消息芯片/输入框仍可跳转到对应子页。
- **改动影响改为 HTML 影响卡**：你的目标卡片、当前选择、受哪些决定影响、改了会牵连哪些后续决定、冲突提示、`系统推测，请核对` 标记和“去改这个选择”按钮。不再渲染 SVG 节点或截断标题。
- **做事规则向导**：只列 5 个门控真正支持的动作（write_files/new_dependency/architecture_change/delete_existing_files/expose_credentials）。4 个模式（谨慎改动/只看不改/平衡协作/放手执行）只填充草稿；每项用直接做/先问我/禁止三态按钮；第 3 步用纯中文汇总，保存才写盘。已有规则含 remind、constraints、未知 token 或缺少任一动作时，向导只读，提供“保存原文修改”“重新读取”和明确的“用向导重新设置（会去掉高级项）”；高级 textarea 修改后摘要标记为过期。保存/读取期间禁用向导按钮，保存响应同步 `policyText` 与动作。
- **记忆语义**：每张决策卡有“记住这个选择”，即使不改默认项也可显式记住（POST `/memory` `action=remember`，只记录不提交修改）；手工记忆与后续回答确认的修改分组展示，每条可删除（POST `/memory` `action=delete`）；host 用 `memoryPromoted` 只提升一次，删除后不会被下一次分析重新写入。记忆只是留档，不约束工具；约束工具请设置“做事规则”。
- **提醒生命周期**：以 `sessionId:turn:N` 做 generation 级确认，流式/最终分析共用一次确认；点击任何提醒按钮或打开 Decision 侧栏都会立即确认并隐藏剩余提示；其他右栏页签不误抑制提醒；有 pendingRevision 时优先显示“等后续回答确认”，不再被旧决策抢占；默认 `ask` 模式下打开侧栏会自动选择 `both` 并写入已询问标记。
- **审计补充**：`memory.remembered`、`memory.removed` 及状态 `removed` 已加入中文显示映射。

## 2.6 精致化与生命周期解释

- `ScoreRing` 组件用 44px SVG 圆环显示重要程度数值与颜色（维度对应紫/粉/橙/蓝），标题升至 15.5px；原文依据用琥珀色左边框卡片与引号标识；操作链接改为带描边的按钮与符号（❝/↗/＋/☆）。
- 决策卡外层使用轻阴影和圆角，选项卡有独立边框与选中高亮；底部操作栏与正文分离。
- 改动影响页：目标卡渐变；列表左侧使用虚线时间轴；决策卡带编号圆徽章、当前选择胶囊标签、虚线关系框、冲突/重规划彩色卡片。
- 做事规则：三个 `.ddp-rule-step` 独立卡片（边框+阴影+间距）；行内按钮盒式分段控件；第 3 步汇总使用带色标签行（可以直接做/会先问你/禁止）。
- 记住的选择：手工/自动条目标题左侧色条区分，记忆规则框视觉化；最近记录改为左侧竖线时间轴，彩色圆点 + 顶部时间 + 卡片详情。
- **修改何时生效**：侧栏顶部与 README 明确说明——卡片描述的是刚收到回答中已有的选择；编辑只是草稿；点击“发送修改给 AI”才通过 `Agent.followup()` 发出一条普通 user 消息，影响的是下一轮回答/后续工作，不能倒回上一轮已完成动作；预览选项只是写入补充要求，仍需发送；“记住这个选择”只保存偏好、不发送修改。

## 评分

`P = 0.40·I + 0.25·A + 0.20·R + 0.15·U`，各值 0–100，结果保留一位小数。默认按优先级降序展示前 `maxVisibleDecisions` 项。

## Adaptive 规则

- `assistant/assistant-stream` 的 `chunk` 帧累计 `text-delta` 文本；同 `attemptId`、同 `revision`，按 `frame.index` 去重。
- 距上次已分析文本增长 `>= minNewCharacters` 才能触发；定时器等待 `debounceMs`，流式过程中持续有新块时会重新计时。
- 每个回答上限 `maxCallsPerResponse`；自动流式/计划调用最多使用 `maxCallsPerResponse - 1`，最后一次保留给最终 `assistant/message` 完成分析。
- `turn/start` 重置预算；`end(abandoned)` 取消排队分析并清理 live 文本。
- 最终 `assistant/message` 持久化后，最终分析覆盖临时流的分析结果并执行 pending 核验。

## Plan Observer

- `todo/write` 是整表快照，`data.todos` 结构为 `{content,status}`，last-write-wins。
- 计划文本以 `plan:<seq>` 作为稳定 messageId；最终分析时计划段排在最前，与输出段按 messageId 去重后一并送入观察器。
- 计划变化在 Adaptive 模式下可单独触发一次计划观察；证据必须逐字取自计划或当前输出文本。

## 变更集

- 只提交与 AI 默认选择不同的卡片。
- 单选自定义方案替换原选择；多选自定义方案追加到已选能力。
- 提交文本保留原始任务目标、要求保留兼容项、禁止重放已完成的工具动作、冲突时说明。

## 状态机

`detected → modified → applying → applied → verified | not_followed`

- `applied` 仅表示请求已被 `followup()` 接受，不表示已落实。
- 只有下一轮可见输出核验为 `fulfilled=true` 才进入 `verified`。
- `not_followed` 保留卡片，用户可再次修改并提交。
- `verified` 移入 `history`，不再次作为隐性决策出现。

## 预算与费用

- `state.usage` 累计 calls / inputTokens / outputTokens / costUsd。
- `estimateCostUsd` 使用设置中的 `inputPricePerMillion` / `outputPricePerMillion`；默认 0，不伪造价格。
- 超时 `requestTimeoutMs` 默认 60s，超时或新轮次中止旧调用；同一会话分析互斥，后续请求合并为最新快照。

## JSON 修复

`parseModelJson` 先严格解析，再尝试：
- 去掉 Markdown 围栏、前后散文、BOM、注释；
- 为相邻缺少逗号的闭合符补逗号；
- 去掉尾逗号；
- 丢弃无处匹配的右括号（例如真实模型返回的 `}}]` 中多余一个 `}`）；
- 补全缺失的结尾括号。

## 质量与真实模型证据

- 2026-12-22 使用 opendesign-go `deepseek-v4-flash` 对「个人记账 APP 第一版方案」做真实观察器评估：1.0 为 4 个候选/3 个通过，1.1 复测为 5 个候选/4 个通过；两次均有 1 个因证据不匹配被拒绝。
- 第二轮对「数据存储与账号」的修改核验返回 `fulfilled: true`。
- 该评估脚本位于 `tools/real-model-eval.mjs`，密钥只从 `OPENDESIGN_GO_API_KEY` 环境变量读取。

## 多阶段对话适配（1.1）

- 阶段由 `turnCount`、已确认决策数、修订次数共同决定：`exploratory`（早期）/ `refining`（中期）/ `settled`（后期）。
- `stagePolicy` 产出：
  - `prompt`：随观察器输入一起发送的阶段指导；
  - `maxVisible`：早期保持配置值，中期最多 3 张，后期最多 2 张；
  - `autoOpen`：早期自动展开；中期/后期仅在存在 pending 修订或最高个性化优先级达到阈值（88/92）时自动展开。
- 规则在 `stage.js` 中保持纯函数可测；原行为由 Host 传给 Prompt，UI 由 `stagePolicy.autoOpen` 决定是否自动打开侧栏。

## 行为个性化（1.1）

- 应用实际修改时，按 `Decision.dimension` 累加编辑计数，写入 `$DSH_HOME/decision/preferences.json`。
- `personalizeDecisions` 在基础优先级上增加最多 6 分维度亲和加成（`preferenceBoost`），得到 `personalizedPriority` 并据此排序。
- 侧栏卡片显示 `优先级 X · 偏好 +Y`，页脚显示偏好摘要；偏好只影响展示顺序，不改变原始评分或证据规则。

## 局部修订协议（1.1）

修改上下文显式声明“不是整段重写”，要求：

- 只改上述决策直接影响的段落、文件或步骤；
- 未涉及段落/文件/功能/风格/已完成工作原样保留；
- 先在现有成果上定位再最小改动；
- 输出简短变更说明和实际修改点。

## 防止注意力窄化（1.1）

论文指出，只展示部分选项会把注意力从没展示的方向移开。当前侧栏增加：

- 固定提示：“侧栏只列有原文证据的决策；未列出的默认仍可能存在”；
- 自由补充输入：没有对应卡片时也可提交 `extraNote`，服务端允许仅用补充要求生成变更集并随 `followup` 送出；
- 继续保留“展开其他 N 项”“重新分析”与手动刷新入口。

## 用户研究工具（1.1）

- `tools/study/study.html` 是 `plain / review / actionable` 三种条件的被试内实验；
- 记录时间、点击、应用次数与 1–7 主观量表，导出 JSON；
- `tools/study/analyze-study.mjs` 计算条件均值、相对 plain 的配对差值、95% CI、Cohen's dz、偏好占比；
- `demo-studies.json` 是明确标注的合成数据，仅验证分析管线，不作为真人证据。
