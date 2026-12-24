<p align="center">
  <img src="icon.svg" width="72" height="72" alt="DSH Decision 图标">
</p>

<h1 align="center">DSH Decision</h1>

<p align="center">
  <strong>AI Agent 的决策治理层 —— 执行前预判，执行中门控，执行后审计。</strong>
</p>

<p align="center">
  原生 DeepSeek Harness 插件：不止决策卡片，还提供工作区策略契约、真实工具门控、审计链、漂移检测、核验闭环与结构化决策记忆。
</p>

<p align="center">
  <a href="README.md">English</a> | 简体中文 | <a href="https://hccccc01333.github.io/dsh-decision/">项目主页</a>
</p>

<p align="center">
  <a href="https://github.com/hccccc01333/dsh-decision/releases/tag/v2.10.1"><img alt="Release" src="https://img.shields.io/github/v/release/hccccc01333/dsh-decision?style=flat-square"></a>
  <a href="https://github.com/hccccc01333/dsh-decision/stargazers"><img alt="GitHub stars" src="https://img.shields.io/github/stars/hccccc01333/dsh-decision?style=social"></a>
  <img alt="Tests" src="https://img.shields.io/badge/tests-144%20passed-2eaa72?style=flat-square">
  <img alt="DSH" src="https://img.shields.io/badge/DSH-0.3.0--rc.2-2f6fed?style=flat-square">
  <a href="LICENSE"><img alt="License" src="https://img.shields.io/github/license/hccccc01333/dsh-decision?style=flat-square"></a>
</p>

<p align="center">
  <img src="showcase/dsh-decision-sidebar.png" alt="DSH Decision 侧栏预览" width="900">
</p>

<p align="center">
  <sub>截图来自 DSH 0.3.0-rc.2 的隔离演示 profile；工作区名与决策状态为种子数据，不包含个人文件夹、账号或真实会话内容。</sub>
</p>

---

## 为什么需要 DSH Decision

让 AI 规划一个 App、设计一个系统或写一个功能时，它会在没有明说的情况下替你做很多选择：数据存哪、做哪一端、首版范围、技术架构、默认值、取舍方式。这些选择藏在回答正文里，而不是以“决策”的形式呈现；想改其中一项，通常得重读整段回答，再写一句更具体的提示词。

DSH Decision 补上这段闭环，并把控制层扩展到 Agent 执行过程：

- **发现**可见回答中的隐含决策；
- **核对**每条决策背后的原文证据；
- **选择**另一个方案，或写下自己的方案；
- **修订**当前会话，通过 Agent 的正常 follow-up 通道发送修改；
- **核验**下一轮可见输出是否真的落实了修改。
- **预判**执行前的待定决策，并明确标注为推断。
- **门控**通过工作区策略契约在 `tools/pre-execute` 拦截或请求确认工具调用。
- **审计**发现、门控、修订、核验、预算和漂移，形成结构化记录。
- **检测漂移**对照已确认选择、策略约束与实际工具调用。

没有第二个 Agent，没有独立后端服务，没有数据库。Host 部分复用 DSH 的 `llm`、`sessions`、`agents` 服务；界面使用 DSH 原生 slot。

## 面向谁

- **主要受众：** 使用 DSH 或 Agent 在真实仓库里做自主编码、规划任务的开发者与团队；他们需要约束范围变更、依赖引入和工具动作。
- **次要受众：** 想看见并纠正 AI 默认选择，而不是重读长篇回答的高级用户。
- **不只是 UI 增强：** 提醒和侧栏是交互表面；核心是决策契约、工具门控、审计链、自适应干预与漂移检测。

交互思路受到 *Priori* 认知助推研究（N=160）启发：把可操作的替代方案摆到用户面前，可以提高控制感与修改确定感，而没有显著增加心理努力。这些数字来自论文原型实验，不是本插件的 A/B 数据；仓库内提供了本地研究工具，便于后续做真人评估。

## 快速开始

### 1. 从 DSH 插件市场安装（推荐）

打开 DSH 的 **插件** 页面，在“实验性插件”下开启 **自定义插件索引**，进入 **发现**，添加下面的索引 URL：

```text
https://raw.githubusercontent.com/hccccc01333/dsh-decision/main/market/index.json
```

搜索 `Decision`，确认来源是 `hccccc01333/dsh-decision` 后安装。索引为格式 1，并把当前版本固定到对应的 Git 提交。

### 2. 安装 release tarball

下载 [`dsh-decision-2.10.1.tgz`](https://github.com/hccccc01333/dsh-decision/releases/download/v2.10.1/dsh-decision-2.10.1.tgz)，然后安装到 profile：

```powershell
$dsh = "$env:DSH_INSTALL_DIR\lib\bin.js"
node $dsh plugin --profile web add "D:\path\to\dsh-decision-2.10.1.tgz"
node $dsh --profile web --no-open
```

### 3. 从源码目录安装

```powershell
$dsh = "$env:DSH_INSTALL_DIR\lib\bin.js"
node $dsh plugin --profile web add "D:\Projects\dsh-decision"
```

桌面端 `desktop` profile 由 Electron 独占管理，CLI 不能直接写入；请在 DSH **插件** 页面安装 release tarball 或本地目录。

安装后打开任意会话，右侧栏会出现 **Decision**。首次使用会询问提醒方式：**仅侧栏**、**提醒卡片** 或 **两者都开启**。默认不会自动展开侧栏；高优先级决策出现时先显示提醒。

## 它能做什么

| 能力 | 说明 |
|---|---|
| 决策发现 | 监听真实 `session/event` 和 `agent/assistant-stream`，从可见输出中提取重要隐含决策，校验证据、选项、默认项，去重、排序并持久化。 |
| 原文证据 | 每条决策必须能在可见输出中逐字定位（允许空白折叠）；证据无效的候选直接拒绝。 |
| 可操作方案 | 每张卡包含 2–8 个选项、默认项、真正不同的替代方案、代价说明和第一人称 `justification`；近重复标签会被拒绝。 |
| 提醒式界面 | `shell.overlay` 提醒卡显示最高优先级决策、理由和 AI 默认项，提供“查看并修改 / 稍后”操作；按会话、generation、决策和更新时间去重。 |
| 侧栏审阅 | 完整卡片列表、原文证据、自定义输入、探索问题、隐藏项展开、批量应用、重置、设置、用量和个人偏好摘要。 |
| 修改闭环 | 生成最小变更集，通过 `Agent.followup()` 发送一条普通 user 消息，保留未涉及工作，禁止重放已完成工具动作，并在下一轮可见输出中核验。 |
| Adaptive 观察 | 缓存 `agent/assistant-stream` 的 `text-delta`，达到 `minNewCharacters` 且经过防抖后触发，遵守 `maxCallsPerResponse`，并为最终完成分析保留最后一次调用。 |
| 计划观察 | 读取整表 `todo/write` 快照，把可见计划文本作为证据段与回答输出一并送入观察器。 |
| 阶段适配 | 区分 `exploratory / refining / settled` 三阶段，调整可见卡片上限、阶段提示和自动展开策略。 |
| 行为个性化 | 在 `preferences.json` 中记录各决策维度的编辑次数，对排序施加有上限的 `personalizedPriority` 加成，不改变原始评分和证据规则。 |
| 质量评估 | 真实模型评估报告有效卡、`justification` 占比、备选数分布、拒绝原因分组，并守卫 5 候选 / 4 过证据的 80% 基线。 |
| 证据导航 | 每条助手消息带 Decision 锚点；卡片可滚动回原文所在消息。 |
| 审计记录 | 每会话持久化审计：发现、分析、策略评估、修订提交、核验、重置、预算阻断。 |
| 硬性预算 | `budgetUsd` / `budgetTokens` 在下次模型调用前阻断，自动与手动分析都遵守上限。 |
| 决策契约 | 工作区 `.dsh-decision.policy.yml` / `.json` 对决策分类，并通过 `tools/pre-execute` 对工具调用执行 deny / ask 门控。 |
| 执行前预判 | 可选的 `previewEnabled` 在回答前预测待定决策，侧栏标注为推断而非证据。 |
| 自适应干预 | `U = P_m × L_m - C_i - C_d` 为决策打分；提醒优先策略强制项并抑制低效用打断。 |
| 决策依赖图 | 构建显式/推断依赖边，检测同类冲突，计算影响范围与局部重规划复核清单。 |
| 决策漂移 | 对策略/约束违规、已确认选择变化、违规工具调用和工作区外路径做确定性检测。 |
| 决策记忆 | 只把已验证用户选择写入 workspace 作用域的 `memory.json`，带去重与检索。 |
| 治理界面 | 侧栏标签页（决策/图谱/审计/策略/记忆）、聊天内联的决策/策略/漂移芯片、输入框上方的策略/预算/待核验治理条。 |
| 发送前预检 | 输入框治理条点“预检下一轮”：通过 DSH conversation input API 读取未发送草稿，预判选择并把你选中的要求可见地写回输入框，再由你发送。 |
| 实时确认 | 高风险工具调用在执行前暂停，弹出确认卡（确认继续 / 选择关联备选 / 拒绝并重新规划 / 取消），有限等待、超时降级并写审计。 |
| 独立评测 | 中英文决策基准输出精确率、召回率、证据准确率、替代方案有效性、修订成功率、打断成本、Token 开销与任务成功率。 |
| 隐私 | 只保存决策状态、用户选择、修订历史和 Token 用量；不复制完整聊天记录或项目源码；模型凭证留在宿主。 |

## 三层交互界面

DSH Decision 不用一个面板承担所有职责：

<p align="center">
  <img src="showcase/dsh-decision-reminder.png" alt="DSH Decision 提醒卡片预览" width="760">
</p>

<p align="center">
  <sub>提醒预览：最高优先级决策以非阻塞卡片出现，展示理由、AI 默认项和两个操作。</sub>
</p>

1. **提醒** — 主动引起注意但不抢焦点，显示最高优先级决策、`justification`、AI 默认项和两个操作。
2. **侧栏卡片** — 用于比较多个方案、查看证据和批量提交修改。
3. **首次询问** — 让用户一次性选择 `sidebar`、`toast` 或 `both`，选择结果持久化到设置。

### 提醒模式

| 值 | 行为 |
|---|---|
| `ask` | 默认。首次显示选择卡，选择后保存模式。 |
| `sidebar` | 仅侧栏，不显示提醒浮层。 |
| `toast` | 仅提醒卡；侧栏仍保留，供手动审阅。 |
| `both` | 提醒卡与侧栏都开启。 |

当决策 `priority >= reminderMinPriority`，或存在等待核验的修改时触发提醒。用户点“稍后”后，同一 `sessionId:activeGenerationId:decisionId:updatedAt` 不再重复提醒。

## 工作流程

```text
session/event（turn/start → user/message → todo/write → assistant/message → turn/end）
agent/assistant-stream（start → text-delta chunks → end）
        ↓
按会话缓存可见输出、计划文本和流式文本
        ↓
观察器模型：prompt → JSON（失败时走修复回退）
        ↓
校验证据、选项、默认项、近重复标签
        ↓
过滤用户已明确指定的选择 → 去重 → 排序 → 持久化
        ↓
侧栏卡片 + 提醒浮层
        ↓
用户修改 → 变更集 → 普通 user 消息 follow-up
        ↓
下一轮可见输出 → pending 核验 → verified / not_followed
```

### 决策状态机

```text
detected → modified → applying → applied → verified | not_followed
```

- `applied` 只表示 follow-up 已被接受，不表示模型已经落实。
- 只有下一轮可见输出返回 `fulfilled: true` 才变成 `verified`。
- `not_followed` 保留卡片，用户可以再次修改并提交。
- 用户修改过的选择在重新分析后仍保留；已确认决策不会再次作为新隐含决策出现。
- **卡片描述的是你刚收到的这一轮回答里已经存在的选择。** 它不会改写这一轮回答，也不能倒回已经完成的工具动作。
- **在侧栏里改选项只是修改草稿。** 不点“发送修改给 AI”就不会发出任何内容。
- **发出后影响下一轮：** 插件通过 `Agent.followup()` 发送一条普通 user 消息；AI 在下一轮回答和后续操作里按新要求调整。上一轮保持原样。
- **“记住这个选择”只是保存偏好**，不会发出修改。可选的执行前预判（`previewEnabled`）只是推断，不是已发生事实；点预判选项只会写入补充要求，仍需自己发送。

## 设置

设置保存在 `$DSH_HOME/decision/settings.json`，可在侧栏内修改。

| 键 | 默认值 | 含义 |
|---|---|---|
| `enabled` | `true` | 是否启用自动观察。 |
| `analysisMode` | `adaptive` | `adaptive`、`completion` 或 `manual`。 |
| `minNewCharacters` | `800` | Adaptive 分析前要求的最少新增可见字符数。 |
| `debounceMs` | `2500` | Adaptive 触发防抖时间。 |
| `maxCallsPerResponse` | `3` | 每个回答的自动观察调用上限。 |
| `maxVisibleDecisions` | `5` | “展开其他项”前显示的卡片数。 |
| `reminderMode` | `ask` | `ask`、`sidebar`、`toast` 或 `both`。 |
| `reminderMinPriority` | `60` | 触发提醒卡的最低优先级。 |
| `autoOpenSidebar` | `false` | 新决策出现时是否自动展开侧栏。 |
| `provider` / `model` | 空 | 可选观察器模型覆盖；留空跟随会话。 |
| `inputPricePerMillion` / `outputPricePerMillion` | `0` | 可选费用估算单价；插件不伪造价格。 |

## 数据与隐私

- 状态目录：`$DSH_HOME/decision`（未设置时为 `%USERPROFILE%\.dsh\decision`）。
- 会话文件：`sessions/<base64url(sessionId)>.json`。
- 设置：`settings.json`；个性化：`preferences.json`。
- 不保存完整聊天记录，不复制项目源码，不落盘模型凭证。
- 观察器调用复用宿主已配置的模型与 provider，凭证仍在 DSH 中。

## 插件市场

仓库自带一个静态 DSH 插件市场索引：[`market/index.json`](market/index.json)。

```text
https://raw.githubusercontent.com/hccccc01333/dsh-decision/main/market/index.json
```

当前 npm 已发布 `2.3.0`，市场索引使用 npm 来源；`2.10.1` 已构建、等待 npm 发布。发布新版本时：升级 `package.json`、重建 release、更新 `market/index.json` 中的版本和来源、推送仓库并更新 GitHub Release 资产。

## 开发

```powershell
node --check client.js
node --test test/*.test.mjs
node tools/release/verify-release.mjs
node tools/release-smoke.mjs
```

常用脚本：

```powershell
node tools/release/build-release.mjs
node tools/real-model-eval.mjs
node tools/study/make-demo.mjs
node tools/study/analyze-study.mjs
```

代码入口：

- Host 入口：[`index.js`](index.js)、[`src/host/index.js`](src/host/index.js)
- 观察器与提示词：[`src/host/observer.js`](src/host/observer.js)、[`src/host/prompts.js`](src/host/prompts.js)
- 校验与评分：[`src/host/validate.js`](src/host/validate.js)、[`src/host/rank.js`](src/host/rank.js)
- 去重与修订：[`src/host/deduplicate.js`](src/host/deduplicate.js)、[`src/host/revision.js`](src/host/revision.js)
- Adaptive 流与计划观察：[`src/host/stream.js`](src/host/stream.js)、[`src/host/plan.js`](src/host/plan.js)
- 客户端界面：[`client.js`](client.js)
- 发布工具：[`tools/release/`](tools/release)
- 设计与宿主调查：[`docs/DESIGN.md`](docs/DESIGN.md)、[`docs/HOST-INVESTIGATION.md`](docs/HOST-INVESTIGATION.md)

## 验证结果

- **165/165 测试通过**：单元、Host fake 集成、60 个固定回归场景、研究分析管线、卡片质量报告、提醒设置、治理策略、审计、硬性预算、基准与证据导航。
- **真实模型基线**：opendesign-go 的 `deepseek-v4-flash` 提取 5 个候选，4 个通过证据校验、1 个因证据不匹配被拒绝；第二轮修改核验返回 `fulfilled: true`。
- **发布冒烟**：在全新 web profile 安装 tarball、启动 Web、检查 token 登录、页面 boot payload、client bundle、`/api/decision/health` 200、移除插件并清理 profile。
- **市场安装**：npm 包 `@rainfun/dsh-decision 2.3.0` 已发布到 npmjs，DSH 市场索引使用 npm 来源。

真实模型评估脚本见 [`tools/real-model-eval.mjs`](tools/real-model-eval.mjs)，密钥只从 `OPENDESIGN_GO_API_KEY` 环境变量读取，不落盘。

## 兼容性与已知限制

- 仅在 DSH `0.3.0-rc.2` 上验证；更高版本需重新核对宿主接口。
- 证据目前在卡片内展开，不会跳转到会话正文的具体段落。
- 只有配置了每百万 Token 单价时费用才是估算；默认单价为 0。
- `maxCallsPerResponse` 限制自动观察；手动“重新分析”不占该上限。
- 桌面端点击级 E2E 尚未录制；Host 集成测试覆盖修改回写链路。
- 用户研究工具与合成分析管线已就绪，但尚未招募真人被试。
- 真实模型评估覆盖提取与核验质量；修改回写路径由 Host 集成测试覆盖。

## 文档

- [设计映射](docs/DESIGN.md)
- [宿主调查](docs/HOST-INVESTIGATION.md)
- [发布说明](docs/RELEASE.md)
- [路线图](docs/ROADMAP.md)
- [治理路线](docs/GOVERNANCE-ROADMAP.md)
- [实时干预与宿主能力核验](docs/REALTIME-INTERVENTION.md)
- [需求发现定位与工作阶段策略](docs/REQUIREMENTS-DISCOVERY.md)
- [决策契约](docs/DECISION-POLICY.md)
- [决策基准](docs/BENCHMARK.md)
- [用户研究](docs/USER-STUDY.md)
- [更新日志](CHANGELOG.md)

## 许可证

[MIT](LICENSE) © 2026 DSH Decision contributors
