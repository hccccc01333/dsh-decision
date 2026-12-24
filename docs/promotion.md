# DSH Decision 2.0 发布宣传文案

## 核心定位

**DSH Decision 不是“选择 UI 增强”，而是 AI Agent 的决策治理层。**

一句话：**执行前预判，执行中门控，执行后审计；让 AI 的默认选择可约束、可追踪、可纠正。**

面向谁：

- **主要受众：** 使用 DeepSeek Harness / Agent 在真实仓库里做自主编码、规划任务的开发者与团队；
- **次要受众：** 想看见、比较和纠正 AI 默认选择的高级用户；
- **不再主打：** 泛化的“侧栏美化 / UI 增强 / 决策卡片插件”人群。

## 链接

- 项目页：https://hccccc01333.github.io/dsh-decision/
- 仓库：https://github.com/hccccc01333/dsh-decision
- 中文 README：https://github.com/hccccc01333/dsh-decision/blob/main/README.zh.md
- Release：https://github.com/hccccc01333/dsh-decision/releases/tag/v2.10.0
- DSH 插件索引：https://raw.githubusercontent.com/hccccc01333/dsh-decision/main/market/index.json

## 中文短帖（即刻 / 朋友圈 / V2EX）

做 DeepSeek Harness 插件了，但现在它已经不只是“决策卡片 UI”。

DSH Decision 2.0 是 **AI Agent 的决策治理层**：

- **预判**：可选的执行前预判，在 Agent 回答前标出可能替你做的重要选择，明确标注为推断；
- **门控**：工作区 `.dsh-decision.policy.yml` 通过宿主 `tools/pre-execute` 在工具调用前返回 `deny` 或 `ask`，不是提示，是真正拦截；
- **自适应干预**：`U = P_m × L_m - C_i - C_d`，低效用提醒被抑制，策略强制项优先；
- **审计**：发现、门控、修订、核验、预算与漂移都有记录，`gate.blocked` / `gate.approval_requested` / `drift.detected` 可追踪；
- **漂移与图谱**：确定性检测策略违规、已确认选择被改、路径逃逸；构建显式/推断决策依赖图；
- **记忆与核验**：只有用户验证过的选择进入 workspace 作用域记忆；修改经正常 `Agent.followup()` 发送，下一轮可见输出确认后才算落实。

没有第二个 Agent，没有独立后端，没有数据库。仍是 DSH 原生插件，复用宿主会话、模型、工具门控与界面槽位。

- 测试 165/165
- GitHub Release：v2.10.0
- DSH 0.3.0-rc.2，MIT

项目页：https://hccccc01333.github.io/dsh-decision/
仓库：https://github.com/hccccc01333/dsh-decision

## 中文长帖（公众号 / 小红书 / 知乎）

标题：别让 AI Agent 悄悄替你做决定：我给 DSH 做了一个决策治理层

让 Agent 做一个记账 App 或改一个真实仓库时，它不只会“回答”问题，还会做出一连串会改变结果的决策：数据存哪、要不要加新依赖、能不能改公共 API、是否把文件写到工作区外、首版做到什么范围。

早期的 DSH Decision 把这些隐含选择提取成带原文证据的卡片，让你看得见、改得动、可核验。2.0 之后，它进一步变成了 **AI Agent 的决策治理层**：

1. **执行前 · Preview**：可选预判将要做出的待定决策；推断就是推断，不伪造证据。
2. **执行中 · Contract + Gate**：在工作区放一份决策契约，宿主 `tools/pre-execute` 会依据策略对工具调用返回 `allow / deny / ask`；禁止删除已有文件、禁止读取凭证、引入新依赖需要确认，都可以在调用前拦住。
3. **自适应干预**：用 `U = P_m × L_m - C_i - C_d` 评估提醒是否值得打断你；策略强制项优先，低效用提醒被抑制。
4. **执行后 · Audit + Drift**：记录发现、门控、修订、核验、预算和漂移；确定性检测策略违规、已确认选择变化、工具调用触碰禁止规则和工作区外路径。
5. **Graph + Memory**：把目标、决策、约束组织成依赖图，支持影响范围和局部重规划复核清单；只有已验证的用户选择进入 workspace 作用域记忆。

它不是要再做一个 Agent 运行时，也不是 Sidebar 美化插件。它是插在 DSH 原生执行与交互链路里的治理层：侧栏和提醒是表面，核心是契约、门控、审计、漂移和可核验的修改闭环。

边界同样明确：图里的推断边不会冒充宿主事实；Preview 不会冒充证据；局部重规划目前只产出复核清单，不自动执行工具；文件级/事务级回滚尚未实现。

安装：在 DSH 插件页开启「自定义插件索引」，添加下面的索引 URL，搜索 Decision 安装。

https://raw.githubusercontent.com/hccccc01333/dsh-decision/main/market/index.json

## English short post (X / LinkedIn)

I built DSH Decision — **the decision governance layer for AI agents** inside DeepSeek Harness.

It started as evidence-backed decision cards. It is now a control layer around agent execution:

- **Preview** likely decisions before execution (explicitly marked as inference, never evidence).
- **Gate** tool calls through workspace policy contracts at `tools/pre-execute` — real `deny` / `ask`, not a reminder.
- **Adaptive intervention** using `U = P_m × L_m - C_i - C_d`.
- **Audit** detection, gates, revisions, verification, budgets and drift.
- **Detect drift** against confirmed choices, policy constraints and observed tool calls.
- **Graph + memory** for dependency scope, conflict detection and verified user choices.

Native DSH plugin. No second agent, no separate backend, no database.

165/165 tests. v2.10.0 on GitHub Releases. MIT.

Landing page: https://hccccc01333.github.io/dsh-decision/
Repo: https://github.com/hccccc01333/dsh-decision

## Show HN / Reddit

**Show HN: DSH Decision – a decision governance layer for AI agents**

I built a native DeepSeek Harness plugin that goes beyond surfacing hidden defaults in AI answers.

DSH Decision extracts implicit decisions with verbatim evidence and lets you revise them through the agent's normal follow-up channel. The 2.0 release adds a governance layer around execution: an opt-in preview of likely decisions before the answer, workspace policy contracts enforced at the host `tools/pre-execute` gate (`deny` / `ask`), a persistent audit trail, adaptive interruption scoring, deterministic drift findings and a plugin-owned decision dependency graph.

It is still a plugin — no separate runtime, backend or database. Model credentials stay in the host. Graph edges are marked explicit or inferred; previews are inference, not evidence.

Code, screenshots, and install instructions: https://github.com/hccccc01333/dsh-decision

## 标签

`#DeepSeekHarness` `#DSH` `#AIAgents` `#AgentGovernance` `#DecisionGovernance` `#HumanOversight` `#PolicyAsCode` `#OpenSource`

## 发布检查

- [x] 公开仓库、MIT LICENSE、README 中英文
- [x] 定位改为决策治理层，不再以“UI 增强/决策卡片”为主标题
- [x] 主要受众改为在真实仓库运行 Agent 的开发者与团队
- [x] v2.10.0 Release 与 tarball
- [x] GitHub topics / homepage / description 更新
- [x] DSH 自定义插件索引与 GitHub Pages 项目页同步
