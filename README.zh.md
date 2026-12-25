<p align="center">
  <img src="showcase/banner.svg" alt="DSH Decision — 把 AI 悄悄替你做掉的决策变成看得见、能提前选、下一轮能改的选择" width="100%">
</p>

<h1 align="center">DSH Decision</h1>

<p align="center">
  <strong>把 AI 悄悄替你做掉的决策，变成看得见、能提前选、下一轮能改的选择。</strong>
</p>

<p align="center">
  DeepSeek Harness 原生插件：面向需求发现、方案探索与多轮纠偏。<br>
  为产品经理、设计师、研究者、写作者、架构师与规划阶段的 Coding Agent 用户而做。<br>
  <sub>纯问答保持安静。不把措辞、回答框架或元讨论伪装成“决策”。</sub>
</p>

<p align="center">
  <a href="https://github.com/hccccc01333/dsh-decision/releases/tag/v2.12.3"><img alt="GitHub Release" src="https://img.shields.io/github/v/release/hccccc01333/dsh-decision?style=flat-square&amp;logo=github&amp;logoColor=white&amp;color=2f6fed"></a>
  <a href="https://www.npmjs.com/package/@rainfun/dsh-decision"><img alt="npm" src="https://img.shields.io/npm/v/@rainfun/dsh-decision?style=flat-square&amp;logo=npm&amp;logoColor=white&amp;color=cb3837"></a>
  <img alt="Tests" src="https://img.shields.io/badge/tests-192%20passed-2eaa72?style=flat-square&amp;logo=githubactions&amp;logoColor=white">
  <img alt="DSH" src="https://img.shields.io/badge/DSH-0.3.0--rc.2%2B-2f6fed?style=flat-square">
  <a href="LICENSE"><img alt="MIT License" src="https://img.shields.io/github/license/hccccc01333/dsh-decision?style=flat-square&amp;logo=opensourceinitiative&amp;logoColor=white&amp;color=2eaa72"></a>
</p>

<p align="center">
  <a href="https://github.com/hccccc01333/dsh-decision/stargazers"><img alt="GitHub stars" src="https://img.shields.io/github/stars/hccccc01333/dsh-decision?style=social"></a>
  <a href="https://github.com/hccccc01333/dsh-decision/network/members"><img alt="GitHub forks" src="https://img.shields.io/github/forks/hccccc01333/dsh-decision?style=social"></a>
  <a href="https://github.com/hccccc01333/dsh-decision/issues"><img alt="Issues welcome" src="https://img.shields.io/badge/issues-welcome-ff69b4?style=flat-square&amp;logo=github&amp;logoColor=white"></a>
  <a href="https://github.com/hccccc01333/dsh-decision/graphs/contributors"><img alt="Contributors" src="https://img.shields.io/github/contributors/hccccc01333/dsh-decision?style=flat-square&amp;logo=github&amp;logoColor=white"></a>
</p>

<p align="center">
  English · 简体中文 · <a href="https://hccccc01333.github.io/dsh-decision/">项目主页</a> · <a href="https://www.npmjs.com/package/@rainfun/dsh-decision">npm</a> · <a href="https://github.com/hccccc01333/dsh-decision/releases/tag/v2.12.3">v2.12.3 Release</a>
</p>

<p align="center">
  <img src="showcase/workflow.svg" alt="DSH Decision 工作流程：发送前预检 → 回答后回看 → 执行前实时确认" width="100%">
</p>

<p align="center">
  <a href="#解决什么痛点">为什么</a> · <a href="#三分钟理解工作方式">怎么用</a> · <a href="#快速开始">安装</a> · <a href="#主要能力">功能</a> · <a href="#面向谁">面向谁</a> · <a href="#文档">文档</a>
</p>

> **一句话** —— AI 很擅长替你补全需求，但它不会先问你。DSH Decision 把那些选择摆到面前：发送前预检、回答后带原文依据的回看、下一轮修改，以及高风险工具执行前的实时确认。纯问答、解释与元讨论保持安静。

---

## 解决什么痛点

你让 AI 设计一个在线教育产品，它很快就补全了一整套方案：默认目标用户是学生、商业模式是订阅制、产品形态是 Web 应用、核心功能是 AI 答疑。

但你真正想要的可能是：家长、一次性买断、手机 App、个性化教学、闯关式学习、小学全科辅导。

问题不在于 AI 做了这些选择，而在于它**没有把选择摆在你面前**。你甚至可能一开始都没意识到自己需要考虑目标用户和商业模式。等方案写到几十页、设计稿画完、代码写了几千行，再改就贵了。

**DSH Decision 把 AI 悄悄替你做的选择，变成你能看见、能提前选、下一轮能改的选择题。**

它不是又一个“聊天记录侧栏”，也不是替 Agent 自主执行的控制器。它专注解决需求形成和方案讨论中的三个问题：

- **需求发现（Requirements Discovery）**：发现你原本没想到、但会改变方向的问题；
- **偏好形成（Preference Formation）**：看到不同方案和代价之后，你才知道自己真正想要什么；
- **设计空间探索（Design Space Exploration）**：理解同一目标可以有哪些真正不同的做法。

## 什么时候会有卡片，什么时候保持安静

| 场景 | 插件行为 |
|---|---|
| 需求讨论、产品设计、方案规划、研究设计、小说设定、架构选型 | **积极发现隐性选择**，提供替代方案、代价和探索问题 |
| 纯问答 / 概念解释 / “这个插件是什么、为什么、有什么用” / 元讨论 / 状态汇报 / 闲聊 | **不出卡片、不弹提醒、不做预检**，观察器直接返回空数组 |
| 任务进入代码执行 | 普通卡片减少，只保留会阻塞、不可逆或明显改变交付结果的高影响选择 |
| 高风险工具即将执行（装新依赖、删文件、读凭证、改项目结构） | 弹出「实时确认」卡，确认后才继续；拒绝则把用户选择交回 AI 重新规划 |

原则很简单：**方案阶段多帮你发现，执行阶段少打扰你，纯解释不制造决策幻觉。**

## 面向谁

| 用户群体 | 适用程度 | 核心价值 |
|---|---|---|
| 产品经理 | 很高 | 需求探索、目标用户、产品定位、功能取舍 |
| 产品设计师 | 很高 | 设计方向、交互方案、视觉偏好 |
| 战略咨询 | 很高 | 分析框架、假设、战略选择 |
| 数据分析师 | 高 | 指标口径、统计方法、分析维度 |
| 小说 / 内容创作者 | 高 | 人物动机、剧情走向、世界观、章节取舍 |
| 学术研究人员 | 高 | 研究假设、实验设计、方法选择 |
| 软件架构师 | 高 | 技术选型、架构设计、依赖与数据方案 |
| Coding Agent 用户 | 有条件适用 | 规划阶段价值高；执行阶段靠规则门控和实时确认 |
| 全自动 Agent 无人值守场景 | 较低 | 更适合确定性门控，不适合依赖人确认的交互 |

职业适用程度是基于工作流程的分析，不是论文验证过的实验结果，也不是 A/B 测试数据。

## 三分钟理解工作方式

```text
① 发送前（预检）
   你在输入框写下请求但还没发送
   → 点输入框底部「✦ 预检」
   → AI 可能怎么补全你的需求？先看图选择
   → 选好的要求以可见文字写回输入框
   → 你自己按发送

② 回答后（检查）
   AI 回答完之后，插件抽取它实际做出的重要选择
   → 右下角提醒（可关闭）或侧栏「这次的选择」
   → 每条选择都有原文依据和替代方案
   → 你改选项 → 点「发送修改给 AI」→ 下一条用户消息进入下一轮
   → 下一轮输出出来后核验是否落实

③ 执行前（安全网）
   AI 要装依赖 / 删文件 / 读凭证 / 改架构时
   → 工具还没执行 → 「实时确认」卡
   → 确认并继续 / 换备选方案 / 拒绝并重新规划 / 取消
```

**关于“上一轮 / 下一轮”的准确说法：**

- 预检：针对你**即将发送的下一轮**，是推测，不是事实；
- 回答后的卡片：来自**刚结束的这一轮回答**，不会改写上一轮；你点发送修改后影响的是**下一轮**；
- 实时确认：针对**当前回合即将执行的工具调用**，当场生效；

## 快速开始

### 1. 从 DSH 插件市场安装（推荐）

打开 DSH 的 **插件** 页面，在“实验性插件”下开启 **自定义插件索引**，进入 **发现**，添加下面的索引 URL：

```text
https://raw.githubusercontent.com/hccccc01333/dsh-decision/main/market/index.json
```

搜索 `Decision`，确认来源是 `hccccc01333/dsh-decision` 后安装。索引为格式 1，并把当前版本固定到对应的 Git 提交。

### 2. 安装 release tarball

下载 [`dsh-decision-2.12.3.tgz`](https://github.com/hccccc01333/dsh-decision/releases/download/v2.12.3/dsh-decision-2.12.3.tgz)，然后安装到 profile：

```powershell
$dsh = "$env:DSH_INSTALL_DIR\lib\bin.js"
node $dsh plugin --profile web add "D:\path\to\dsh-decision-2.12.3.tgz"
node $dsh --profile web --no-open
```

### 3. 从源码目录安装

```powershell
$dsh = "$env:DSH_INSTALL_DIR\lib\bin.js"
node $dsh plugin --profile web add "D:\Projects\dsh-decision"
```

桌面端 `desktop` profile 由 Electron 独占管理，CLI 不能直接写入；请在 DSH **插件** 页面安装 release tarball 或本地目录。

安装后打开任意会话，右侧栏会出现 **Decision**。首次使用会询问提醒方式：**仅侧栏**、**提醒卡片** 或 **两者都开启**。默认不会自动展开侧栏；高优先级决策出现时先显示提醒。

## 三分钟理解工作方式

```text
① 发送前（预检）
   你在输入框写下请求但还没发送
   → 点输入框底部「✦ 预检」
   → AI 可能怎么补全你的需求？先看图选择
   → 选好的要求以可见文字写回输入框
   → 你自己按发送

② 回答后（检查）
   AI 回答完之后，插件抽取它实际做出的重要选择
   → 右下角提醒（可关闭）或侧栏「这次的选择」
   → 每条选择都有原文依据和替代方案
   → 你改选项 → 点「发送修改给 AI」→ 下一条用户消息进入下一轮
   → 下一轮输出出来后核验是否落实

③ 执行前（安全网）
   AI 要装依赖 / 删文件 / 读凭证 / 改架构时
   → 工具还没执行 → 「实时确认」卡
   → 确认并继续 / 换备选方案 / 拒绝并重新规划 / 取消
```

**关于“上一轮 / 下一轮”的准确说法：**

- 预检：针对你**即将发送的下一轮**，是推测，不是事实；
- 回答后的卡片：来自**刚结束的这一轮回答**，不会改写上一轮；你点发送修改后影响的是**下一轮**；
- 实时确认：针对**当前回合即将执行的工具调用**，当场生效；

## 主要能力

| 能力 | 说明 |
|---|---|
| 🔍 决策发现与证据 | 从可见输出提取真正影响交付物的隐性选择；每条必须能在输出中逐字找到原文证据，没有证据或只有措辞差异的候选会被拒绝。 |
| 🧭 语义任务意图门禁 | 观察器/预检模型在同一次调用里判断 `artifact / exploration / execution / explanation / mixed` 并拆分极端混合请求：纯问答返回空决策，混合请求只从方案/设计/代码部分提取。模型未给出意图时回退到启发式。 |
| 🧹 本轮新鲜度 | 新一轮一开始立即隐藏上一轮卡片、提醒和影响图；只有当前回答分析完成后才展示。短回复、纯工具轮次会清掉旧卡，不再显示好多轮之前的选择。 |
| ✦ 发送前预检 | 输入框底部「✦ 预检」读取未发送草稿，展示 AI 可能替你做哪些选择；你选好后把可见要求写回输入框，再由你发送。 |
| 🃏 侧栏决策卡 | 标题、重要程度圆环、关注点、AI 理由、原文引用、选项卡片、替代方案和探索问题；可改可自己填写。 |
| 🔁 修改闭环 | 通过 `Agent.followup()` 发送一条普通 user 消息；不重放已完成工具，不覆盖未涉及工作；只有下一轮可见输出确认后才标记已落实。 |
| 🌱 需求探索模式 | `workMode=explore`：展示更多选择（默认最多 8），引导目标用户、商业模式、核心价值、产品形态、范围、定位与差异化。 |
| 🛡️ 执行优先模式 | `workMode=execute`：普通卡片压缩到 1 个，只保留高影响/阻塞/不可逆选择。 |
| 📜 做事规则 | 工作区 `.dsh-decision.policy.yml` 控制写文件、装依赖、删除文件、读凭证、改项目结构等动作：直接做 / 先问 / 禁止。 |
| ⚡ 实时确认 | 高风险工具调用执行前暂停等待确认（默认 30000ms / 30 秒；超时默认拒绝）。**当 DSH 会话权限预设是「完全权限」（`danger-full-access`）时，插件自动跳过实时确认**，不覆盖宿主完全权限；如需强制检查可设 `respectFullAccess=false`。工作区规则策略仍然生效。拒绝时把用户选择作为 `deny.reason` 交回模型重新规划，不改写工具参数。 |
| 🧩 生成前上下文注入 | 每轮第一步把当前工作区规则整理成简短约束注入上下文；可关闭。 |
| 🧾 操作记录 | 侧栏时间线记录检查、规则门控、实时确认、修改、核验、偏离与预算；支持导出 JSON / Markdown。 |
| 🔒 隐私 | 只保存决策状态、用户选择、修订历史与 Token 用量；不复制完整聊天记录或项目源码；模型凭证留在 DSH 宿主。 |

## 不同时间点的 UI 分别是什么

| UI | 出现时机 | 展示什么 | 你的操作影响哪一轮 |
|---|---|---|---|
| 输入框底部 `✦ 预检` → 居中预检面板 | 发送之前 | 对你即将发送请求的**预测**：AI 可能替你做哪些选择、选项与理由 | 写回输入框，随你即将发送的消息进入这一轮 |
| 右下角提醒卡 | AI 回答完成并分析后 | 刚收到的回答里有值得确认的选择；显示 AI 默认项与理由 | 点击进入侧栏；本身不修改任何东西 |
| 侧栏「这次的选择」 | 回答后，或手动打开 | 从刚结束回答提取的**已发生选择**、原文依据、替代方案 | 改完并点发送才影响下一轮 |
| 右下角「实时确认」 | 工具即将执行前 | 当前即将执行的高风险动作 | 当场决定是否放行，或让 AI 在本回合重新规划 |
| 侧栏「以后怎么做」 | 随时 | 做事规则 / 最近记录 | 规则硬门控；记录是审计历史 |

### 提醒模式

提醒卡只在“回答后确实分析出值得确认的选择”时出现；纯问答不会触发。

| 值 | 行为 |
|---|---|
| `ask` | 默认。首次显示选择卡，选择后保存模式。 |
| `sidebar` | 仅侧栏，不显示回答后提醒卡；最安静。 |
| `toast` | 仅回答后提醒卡；侧栏仍可手动打开。 |
| `both` | 回答后提醒卡与侧栏都可用。 |

如果不想每轮看到提醒，把提醒方式设为 **仅侧栏**，或提高“提醒最低重要程度”，或使用执行优先工作模式。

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
- 为保持主流程简单，已从主界面移除“记住这个选择”按钮和“记住的选择”页：核心闭环只有 **回看本轮选择 → 选替代方案 → 重新发送给 AI → 下一轮核验**。Host 记忆后端已退役：`/memory` 路由、自动提升和生成前记忆注入均已移除；旧 `memory.json` 文件保留但不再读取或写入。可选的执行前预判（`previewEnabled`）仍是推断，不是已发生事实；点预判选项只会写入补充要求，仍需自己发送。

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

当前 npm 包 `@rainfun/dsh-decision` 已发布 **`2.12.3`**，市场索引使用 npm 来源并固定到 `2.12.3`。发布新版本时：升级 `package.json`、重建 release、带 2FA 发布到 npm、更新 `market/index.json` 中的版本和发布时间、推送仓库并更新 GitHub Release 资产。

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

- **192/192 测试通过**：单元、Host fake 集成、60 个固定回归场景、研究分析管线、卡片质量报告、提醒设置、治理策略、审计、硬性预算、基准与证据导航。
- **真实模型基线**：opendesign-go 的 `deepseek-v4-flash` 提取 5 个候选，4 个通过证据校验、1 个因证据不匹配被拒绝；第二轮修改核验返回 `fulfilled: true`。
- **发布冒烟**：在全新 web profile 安装 tarball、启动 Web、检查 token 登录、页面 boot payload、client bundle、`/api/decision/health` 200、移除插件并清理 profile。
- **市场安装**：npm 包 `@rainfun/dsh-decision 2.12.3` 已发布到 npmjs，DSH 市场索引使用 npm 来源。

真实模型评估脚本见 [`tools/real-model-eval.mjs`](tools/real-model-eval.mjs)，密钥只从 `OPENDESIGN_GO_API_KEY` 环境变量读取，不落盘。

## 兼容性与已知限制

- 面向 DSH `0.3.0-rc.2+`；宿主契约已在安装的 `0.3.0-rc.5` 上核对；更高版本需重新验证。
- 任务意图主要由语义判断（观察器/预检模型同一次调用输出）；仅当模型未给出 `taskIntent` 时才回退到启发式，可能误判。`workMode` 可手动覆盖探索/执行模式。混合请求的分段归属主要靠提示词约束，确定性过滤无法总是判断某张被污染的卡来自哪一段。
- 发送前预检是显式点击流程，不是对每次发送的自动拦截。
- 实时确认与拒绝后重规划有 Host 集成测试；真实模型桌面端完整 E2E 与生成前注入的真实界面呈现仍待录制。Observer↔工具关联仍是推断，不是宿主原生 ID。
- 只有配置了每百万 Token 单价时费用才是估算；默认单价为 0。
- `maxCallsPerResponse` 限制自动观察；手动“重新分析”不占该上限。
- 发送前预检已在 DSH Desktop 手动测试；Host 集成测试覆盖修改回写与实时确认链路。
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
- [问题清单与处置状态](docs/KNOWN-ISSUES.md)
- [DSH 宿主兼容矩阵](docs/HOST-COMPATIBILITY.md)
- [本地产品指标](docs/METRICS.md)
- [DSH Desktop 真实 E2E 检查清单](docs/E2E-CHECKLIST.md)
- [真实模型 E2E 结果](docs/E2E-RESULT-2.12.3.md)
- [决策契约](docs/DECISION-POLICY.md)
- [决策基准](docs/BENCHMARK.md)
- [用户研究](docs/USER-STUDY.md)
- [更新日志](CHANGELOG.md)


## Star History

<p align="center">
  <a href="https://star-history.com/#hccccc01333/dsh-decision&Date">
    <img src="https://api.star-history.com/svg?repos=hccccc01333/dsh-decision&type=Date" alt="DSH Decision Star History" width="88%">
  </a>
</p>

## 参与和反馈

- 遇到 bug、安装问题或误判案例：欢迎提 [Issue](https://github.com/hccccc01333/dsh-decision/issues)，最好附上你的请求类型、是否纯问答、以及期望行为。
- 想改 README / 文档 / 代码：欢迎直接开 PR；开发与测试命令见 [开发](#开发) 和 [验证结果](#验证结果)。
- 如果它帮你发现了原本没想到的需求：点一个 **Star**，让更多做产品和设计的人看到它。

## 许可证

[MIT](LICENSE) © 2026 DSH Decision contributors
