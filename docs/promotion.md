# DSH Decision 发布宣传文案

## 链接

- 项目页：https://hccccc01333.github.io/dsh-decision/
- 仓库：https://github.com/hccccc01333/dsh-decision
- 中文 README：https://github.com/hccccc01333/dsh-decision/blob/main/README.zh.md
- Release：https://github.com/hccccc01333/dsh-decision/releases/tag/v1.5.0
- DSH 插件索引：https://raw.githubusercontent.com/hccccc01333/dsh-decision/main/market/index.json

## 一句话

**DSH Decision 把 AI 替你做的重要选择摆到台面上：看得见、改得动、可核验。**

## 中文短帖（即刻 / 朋友圈 / V2EX）

做 DeepSeek Harness 插件了：

DSH Decision 会监听真实会话，从 AI 的可见输出里提取「它替你做的默认选择」——数据存哪、做哪一端、首版范围、技术栈——变成带原文证据的卡片。你可以直接选替代方案或写自己的方案，插件通过 `Agent.followup()` 发回当前会话，并在下一轮输出里核验是否真的落实。

没有第二个 Agent，没有独立后端，没有数据库。只保存决策状态，不复制聊天记录和项目源码。

默认不抢焦点：高优先级决策出现时先在右下角弹一张提醒卡，想比较和批量修改再打开侧栏。

- 测试 138/138
- 真实模型评估：5 候选 / 4 通过证据
- DSH 0.3.0-rc.2，MIT

项目页：https://hccccc01333.github.io/dsh-decision/
仓库：https://github.com/hccccc01333/dsh-decision

## 中文长帖（公众号 / 小红书 / 知乎）

标题：别让 AI 悄悄替你做决定：我做了个 DSH 插件

你让 AI 做一个记账 App 第一版，它默认选了云端数据库、跨平台框架、v1 不做预算。这些不是它明说的决策，而是藏在方案里的默认值。想改，只能重读一遍回答，再写一句更具体的提示词。

DSH Decision 把这段流程变成：

1. 发现：从可见回答和可见计划里提取隐含决策；
2. 核对：每条都必须带原文证据，证据不匹配直接拒绝；
3. 选择：给出真正不同的替代方案、代价和第一人称 justification；
4. 修改：只发一条普通 user 消息，不新开会话，不重放已完成工具动作；
5. 核验：下一轮输出确认 `fulfilled: true` 后才标记为「已落实」。

它还做了三层界面：提醒负责发现，侧栏负责比较和批量修改，首次询问让用户选「仅侧栏 / 提醒卡片 / 两者都开启」。

隐私上：默认状态目录 `$DSH_HOME/decision`，只存决策、选择、修订历史和 Token 用量，不保存完整聊天记录，不复制项目源码，模型凭证复用宿主。

安装：在 DSH 插件页开启「自定义插件索引」，添加下面的索引 URL，搜索 Decision 安装。

https://raw.githubusercontent.com/hccccc01333/dsh-decision/main/market/index.json

项目页：https://hccccc01333.github.io/dsh-decision/

## English short post (X / LinkedIn)

I built DSH Decision, a native DeepSeek Harness plugin that surfaces the choices an AI makes for you.

It extracts implicit decisions from visible assistant output and plans, requires verbatim evidence, gives you genuinely different alternatives, sends your revision back through the normal agent follow-up channel, and verifies it on the next turn.

- Reminder-first UI (`shell.overlay`) + sidebar for deeper edits
- First-run choice: sidebar only / reminder / both
- 138/138 tests; real-model extraction 5 candidates, 4 accepted
- No transcript copy, no project source copy, no credential storage
- MIT, DSH 0.3.0-rc.2

Landing page: https://hccccc01333.github.io/dsh-decision/
Repo: https://github.com/hccccc01333/dsh-decision

## Show HN / Reddit

**Show HN: DSH Decision – surface the hidden defaults in AI answers**

I built a plugin for DeepSeek Harness (DSH) that watches a live session, extracts implicit decisions from the visible output, and shows them as evidence-backed cards.

Each card has the AI default, real alternatives, a first-person justification, and a revision action. A revision goes out as one normal user follow-up and is marked verified only when the next visible output confirms it.

The UI is reminder-first: a non-blocking toast for high-priority decisions, with the sidebar reserved for comparison and batch edits.

It is a native DSH plugin with no separate backend or database. State stores decisions and selections only; model credentials stay in the host.

Code, screenshots, and install instructions: https://github.com/hccccc01333/dsh-decision

## 标签

`#DeepSeekHarness` `#DSH` `#AIAgents` `#HumanOversight` `#OpenSource` `#Plugin`

## 发布检查

- [x] 公开仓库、MIT LICENSE、README 中英文
- [x] 真实 DSH 截图（隔离演示环境，无个人信息）
- [x] v1.5.0 Release 与 tarball
- [x] DSH 自定义插件索引与固定 Git 提交
- [x] GitHub Pages 项目页
- [x] GitHub topics / homepage 配置
