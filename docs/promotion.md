# DSH Decision 推广文案（v2.13.0）

## 核心定位

**把 AI 悄悄替你做掉的决策，变成看得见、能提前选、下一轮能改的选择。**

DSH Decision 是给 DeepSeek Harness 做的原生插件，主打 **需求发现 / 方案探索 / 多轮纠偏**。它不是又一个侧栏美化插件，也不是全自动 Agent 控制器。纯问答保持安静；只在真正产出方案、设计、文档、代码时才给选择题；高风险工具执行前有实时确认。

一句话卖点：

> **AI 很擅长替你补全需求，但它不会先问你。DSH Decision 让你在方案阶段看见并改掉那些默认选择，而不是等文档写完、代码写完才发现方向错了。**

## 最打动人的痛点

你让 AI “设计一个在线教育产品”。

它立刻给你一套完整方案：目标用户是学生、商业模式是订阅制、产品形态是 Web、核心功能是 AI 答疑。

但你真正想要的可能是：家长、一次性买断、手机 App、个性化教学、闯关式学习、小学全科辅导。

真正的问题不是 AI 替你选了，而是：

- 它没有把选择摆到你面前；
- 你甚至没意识到“目标用户、商业模式、产品形态”也是需要决定的事；
- 等你看到方案时，这些默认已经变成了整份方案的地基；
- 你只能重写一大段提示词，或者接受一个不是自己真正想要的东西。

DSH Decision 把这件事变成三个动作：

1. **发送前预检**：点输入框底部 `✦ 预检`，先看 AI 可能会怎么补全你的需求；选好你的倾向，要求会以可见文字写回输入框，再由你发送。
2. **回答后检查**：AI 回答完，侧栏“这次的选择”列出它实际做的关键选择；每条都有原文依据、备选方案和代价。改完点“发送修改给 AI”，下一轮生效。
3. **执行期安全网**：装新依赖、删文件、读凭证、改架构之前，工具还没执行就弹出实时确认；拒绝时让 AI 重新规划。

**注意边界：**纯问答、概念解释、元讨论、状态汇报不会生成卡片，也不会弹提醒。不会拿“用改文案消除误解”这种论述立场来冒充产品决策。

## 适合谁

| 用户 | 适用程度 | 典型用途 |
|---|---|---|
| 产品经理 | 很高 | 目标用户、商业模式、产品定位、功能取舍 |
| 产品设计师 | 很高 | 设计方向、交互方案、视觉与体验偏好 |
| 战略咨询 | 很高 | 分析框架、假设、战略选择 |
| 数据分析师 | 高 | 指标口径、统计方法、分析维度 |
| 小说 / 内容创作者 | 高 | 人物动机、剧情走向、世界观、章节取舍 |
| 学术研究人员 | 高 | 研究假设、实验设计、方法选择 |
| 软件架构师 | 高 | 技术选型、架构、依赖与数据方案 |
| Coding Agent 用户 | 有条件适用 | 规划阶段发现需求；执行阶段用规则门控与实时确认 |
| 全自动无人值守 Agent | 较低 | 更适合确定性门控，不适合等待人确认 |

职业适用度来自工作流程分析，不是论文实验结果，也不是 A/B 数据。

## 中文短帖（X / 即刻 / 朋友圈）

我给 DeepSeek Harness 做了个插件：**DSH Decision**。

它解决一个很具体的问题：**AI 很擅长替你补全需求，但它不会先问你。**

你让 AI 设计一个在线教育产品，它默认选了学生、订阅制、Web、AI 答疑。  
你其实想要家长、一次性买断、手机 App、个性化教学。

问题不是它选了，而是它没把选择摆到你面前。等方案写了几十页、代码写了几千行再改，就贵了。

DSH Decision 做三件事：

- **发送前预检**：输入框底部点 `✦ 预检`，先看 AI 可能怎么补全你的需求。选好目标用户、商业模式、产品形态；要求会可见地写回输入框，再由你发送。
- **回答后检查**：AI 回答完，侧栏列出它实际替你做的重要选择，每条都有原文依据和替代方案。改完点“发送修改给 AI”，下一轮生效并核验。
- **执行期安全网**：要装依赖、删文件、读凭证之前，工具还没执行就弹实时确认；拒绝时让 AI 重新规划，不改写工具参数。

纯问答、概念解释、讨论插件自己是什么——**不出卡片，不弹提醒**。不制造“决策幻觉”。

适合产品经理、设计师、研究者、写作者、架构师；Coding Agent 在规划阶段价值最大。

DSH 原生插件，无独立后端、无第二个 Agent。  
184/184 tests · Release v2.13.0 · MIT

项目页：https://hccccc01333.github.io/dsh-decision/  
仓库：https://github.com/hccccc01333/dsh-decision

## 中文长帖（知乎 / 公众号 / 小红书）

**标题：AI 替你写完了需求，但没告诉你它替你做了哪些决定**

你让 AI “设计一个在线教育产品”。几秒后它给你一套结构完整的方案：目标用户学生、订阅制、Web 应用、AI 答疑、知识点讲解、通用教育工具。

看起来不错。直到你发现——你想要的是家长、一次性买断、手机 App、个性化教学、闯关式学习、小学全科辅导。

最麻烦的地方不是改起来难，而是：**在看 AI 的方案之前，你根本没意识到这些都需要决定。** AI 替你把需求补全了，却没有先问你要不要这样补。

我把这个问题叫做“隐性决策”。它有三个特征：

1. 藏在回答正文里，不以选择的形式出现；
2. 用户没有明确指定，但会实质改变交付结果；
3. 越往后越贵：方案写完、设计画完、代码写完之后再改，就是返工。

DSH Decision 是我的解法。它是一个 DeepSeek Harness 原生插件，不是通用聊天增强，也不做第二套 Agent。

### 它实际怎么用

**① 发送前：先把你没想到的问出来**

你在输入框写“帮我设计一个在线教育产品”，先不发送，点输入框底部的 `✦ 预检`。

面板会列出 AI 这一轮可能替你做哪些选择、有哪些选项、为什么。你选好“家长 / 一次性买断 / 手机 App / 个性化教学”，点“把选择写进输入框”。输入框末尾会出现一段可见的【发送前预检选好的要求】，再由你自己点发送。

它是预测，不是事实；不自动发送；不写进已观察到的决策记录。

**② 回答后：抓出 AI 实际又自己选了什么**

AI 读完你的要求，可能在方案里又决定“只做数学”“用闯关模式”“先做小程序”。

插件从刚收到的回答里提取真正影响交付物的选择，侧栏显示：

- 关注点与重要程度；
- AI 为什么这样选；
- 逐字原文依据；
- 替代方案与代价；
- 可以改、可以自己填写。

改完点“发送修改给 AI”，插件发一条普通 user 消息进入下一轮；下一轮回答出来后核验是否落实了你的修改。

**③ 执行前：高风险动作停一下**

如果 AI 要运行 `pnpm add redis`、删文件、读 `.env`、改构建配置，工具还没执行，右下角弹出实时确认：

- 确认并继续
- 选一个关联决策里的替代方案
- 不采用这个方案，让 AI 重新规划
- 取消这次操作

它不改写工具参数。拒绝时把用户选择作为 `deny.reason` 交回模型，让它在当前回合重新规划。

### 它什么时候保持安静

这是 v2.13.0 最重要的改动。

早期版本会把回答里的任何立场都当成决策，所以哪怕你只是问“这个插件有什么用”，侧栏也会冒出“产品定位”“用改文案消除误解”之类的卡片，每轮还弹提醒。那不是价值，是噪声。

现在插件会先判断任务意图：

- 需求讨论、产品设计、方案规划、研究设计、小说设定、架构选型 → 积极发现选择；
- 纯问答、概念解释、元讨论、状态汇报、闲聊 → **直接返回空决策，不出卡片、不弹提醒、不做预检**；
- 代码执行 → 普通卡片压缩到极少，只保留高影响/不可逆/阻塞性选择；
- 高风险工具调用 → 实时确认。

一句话：**方案阶段多帮你发现，执行阶段少打扰，纯解释不制造决策幻觉。**

### 和一般“决策卡片 UI”的区别

- 不是让 AI 把回答排版成卡片；每条选择必须有逐字原文依据，证据不成立就拒绝。
- 不是把“措辞、语气、文案”当决策；只有会影响交付物的选择才保留。
- 不是自动改你的上一轮回答；点发送修改才影响下一轮，且下一轮输出要核验。
- 不是把所有工作流都塞进提醒；提问式对话保持安静，执行期靠规则门控。
- 不是黑盒：每次预检、检查、门控、修订、核验都有记录可查。

### 适合谁

产品经理、产品设计师、战略咨询、数据分析师、小说创作者、学术研究者、软件架构师，以及规划阶段的 Coding Agent 用户。全自动无人值守 Agent 更适合确定性门控，不是主要受众。

### 边界

- 职业适用度是工作流程分析，不是论文实验结果。
- 预检是显式点击流程，不是自动拦截每次发送。
- 实时确认与拒绝重规划有 Host 集成测试；完整真实模型桌面 E2E 仍待补齐。
- 它不神化 AI，也不假装替你做决定；它只是把 AI 已经替你做掉的选择摆出来，让你有机会说“不，我要的是另一个”。

安装：DSH 插件页 → 自定义插件索引 → 添加：

```text
https://raw.githubusercontent.com/hccccc01333/dsh-decision/main/market/index.json
```

搜索 `Decision`，确认来源 `hccccc01333/dsh-decision`。

仓库：https://github.com/hccccc01333/dsh-decision  
项目页：https://hccccc01333.github.io/dsh-decision/

## English short post (X / LinkedIn)

I built **DSH Decision**, a native DeepSeek Harness plugin that does one concrete job:

**AI is great at silently filling in your requirements. DSH Decision makes those choices visible before they harden into the wrong plan.**

Ask an AI to design an online education product. It picks students, subscription, web app, generic AI Q&A. You wanted parents, one-time purchase, mobile app, personalized learning. By the time the spec is written, changing the foundation is expensive.

DSH Decision:

- **Preflight before sending**: click ✦ Preflight in the composer toolbar. See the choices the AI might make, pick your preferences, and write them visibly back into your draft. You still press Send.
- **Review after the answer**: evidence-backed cards list the consequential choices the AI actually made. Edit, send one normal user revision, and the next visible answer is checked for whether it was applied.
- **Realtime checkpoint before risky tools**: new dependency, deleting files, reading credentials or changing build structure pauses execution for confirm / alternative / reject-replan / cancel.
- **Quiet on pure Q&A**: explanations, meta-discussion and status reports return zero cards and zero reminders. No manufactured “decisions” from wording or answer framing.

Built for product managers, designers, researchers, writers, architects, and Coding Agent users during planning. Native plugin: no second agent, no separate backend, no database. 184/184 tests. v2.13.0 on GitHub Releases. MIT.

Repo: https://github.com/hccccc01333/dsh-decision  
Landing: https://hccccc01333.github.io/dsh-decision/

## Show HN / Reddit

**Show HN: DSH Decision – make AI's implicit requirements choices visible before they become expensive**

I kept running into the same failure mode with coding and planning agents: the answer is well-written, but the model silently chose the target user, pricing model, product form, scope, schema or dependency. Rereading the whole answer and writing a more specific prompt is a poor interface.

DSH Decision is a DeepSeek Harness plugin with a deliberately narrow job: requirements discovery and next-turn correction during planning, plus a low-noise safety net during execution.

Three surfaces, three different moments:

1. **Preflight (before sending)** reads your unsent draft through the DSH conversation input API, predicts choices, and writes your selections visibly into the draft. No auto-send.
2. **Post-answer review** extracts only consequential choices with verbatim evidence; edits become one normal user follow-up and are verified on the next visible answer.
3. **Realtime checkpoint** pauses high-risk tool calls before dispatch; denial returns the user's choice as `deny.reason` so the agent replans without rewriting tool arguments.

The most important recent change: a task-intent gate. Pure Q&A, explanations and meta-discussion now return zero decisions and stay silent. Earlier it extracted discourse choices like “how to position this answer” as cards, which was noise. It also has exploration/execution work modes.

Heuristic boundaries are explicit: predictions are inference; Observer-to-tool correlation is inferred, not a host-native ID; a full real-model desktop E2E for checkpoints is still pending. No second agent, no separate backend.

Code: https://github.com/hccccc01333/dsh-decision
