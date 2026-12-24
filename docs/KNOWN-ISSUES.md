# DSH Decision 2.12.0 问题清单与处置状态

更新：2026-12-24。状态分为 fixed / mitigated / open / accepted limitation。只有代码、测试和文档均落地才标 fixed；真实模型桌面 E2E 未完成前不标 fixed。

| 优先级 | 问题 | 状态 | 处置 / 证据 |
|---|---|---|---|
| P0 | 实时确认时间过短 | fixed (unreleased) | 默认 `checkpointWaitMs` 由 1500ms 提升到 **30000ms**，允许设置范围 1000–120000ms；README、REALTIME 文档与 workflow SVG 同步。已经保存旧值的用户可在设置里调整。 |
| P0 | UI 轮询竞态 | mitigated (unreleased) | `CheckpointOverlay` 轮询由 800ms 调整为 500ms；确认默认等待提升至 30 秒，卡片显示后不会在 1.5 秒内超时。设置页仍可调低到 1000ms，低值属于用户显式选择。 |
| P0 | 桌面端 E2E 缺失 | open — operator-run checklist ready | 尚未完成真实模型桌面端“提出方案→修改卡片→发送→工具拦截/拒绝→重新规划→下一轮核验”的完整实机记录。现有证据仅到 Host fake 集成、单测、release smoke 与用户手动验证 send-before preflight / 卡片 UI。具体阻塞：DSH Desktop 是绑定操作者实时 profile/真实模型凭据的 Electron GUI，构建环境无隔离的真实模型会话，Node Host fake 无法点击 `CheckpointOverlay`/composer modal/approval；自动 UI 控制无法可靠驱动 Electron 审批。已提供可执行清单 `docs/E2E-CHECKLIST.md`，需操作者在一次性工作区执行并附截图/日志后才能标 fixed。 |
| P1 | 决策与工具关联不够准确 | mitigated | `findRelatedDecision` 现在要求工具参数关键词命中决策文本或选项，纯类别相同不再强行关联；记录 `correlation:{decisionId,confidence:'inferred',strength,score,reason}`。支持 scoped npm 包关键词拆分。宿主没有决策↔tool call 原生关联 ID，仍标 inferred，无法保证 100% 准确。 |
| P1 | 发送前预测存在偏差 | accepted limitation | Preflight 是发送前主动点击的推断，不是事实，也不保证 Agent 最终采用；UI/README 均标注 predicted。 |
| P1 | 实时干预覆盖有限 | mitigated | 新增 `checkpointCategories` 配置（默认仍是四类高风险工具）；可按需加入 `write_files` / `edit_files` / `modify_files`，让文件写入也在执行前确认。仍不把普通设计决策全部门控化；语义型设计选择继续由 Review/工作模式处理。 |
| P1 | 事后决策仍然慢一拍 | accepted limitation | 已展示的上一轮回答与已完成工具动作不能通过卡片撤销；修改经 `Agent.followup()` 只影响下一轮。需要真正事中控制时用 Realtime Checkpoint 或规则门控。 |
| P1 | 结果核验不够充分 | mitigated | 核验现在结合本轮工具执行证据：记录 `verificationEvidence:{basis, toolCalls, successfulTools, failedTools, changedPaths}`；若回答声称已修改但本轮只有失败的工具调用，改判 `not_followed`；成功的文件工具若带 `meta.diffs[].path`，标记 `visible_output+fs_diff` 并保留修改路径。仍不能证明文件内容语义或测试全通过（无工具的文档类任务仍只依据可见回答；未跑测试）。 |
| P1 | 语义任务分类可能误判 | mitigated | 任务意图由观察器/预检模型同一次调用语义判断，极端混合请求按段拆分；启发式回退新增否定/纠正处理（“不要写代码，只解释 API”“不是让你改 PRD…”不再误判成行动任务，但“只解释原因，不要改文件，然后帮我改 PRD”仍保留 PRD 片段）；观察器/预检 prompt 同步加入否定示例。新增边界单元测试。模型语义仍可能误判，`workMode` 可手动覆盖。 |
| P1 | 实际使用收益尚未验证 | mitigated / partial | 新增 `tools/local-metrics.mjs`（`pnpm metrics:local`）本地统计：分析回答数、检测决策数、修订提交/核验率、checkpoint 选择与超时、preflight 次数、observer tokens/估算成本。首次本地基线（22 sessions / 85 answers / 120 decisions / 112 checkpoints / 109 timeouts old default）直接验证了 1500ms 超时问题；见 `docs/METRICS.md`。仍无对照实验证明返工减少/需求发现提升，本地 study 未招募真人。 |
| P2 | DSH 跨版本兼容性不足 | mitigated | 新增 `tools/verify-host-matrix.mjs` / `pnpm check:host-matrix`：从 npm 下载并检查 `0.3.0-rc.2`–`0.3.0-rc.5` 的 agent/tools/llm/session 包，所需 API 标记全部存在，矩阵写入 `docs/HOST-COMPATIBILITY.md`。这是静态契约检查，不等于各版本真实模型桌面 E2E；运行时行为仍需后续版本矩阵测试。 |
| P2 | 历史模块可能存在冗余 | fixed | Host 端已退役记忆接线：移除 `/memory` GET/POST 路由、自动提升 verified 决策到 memory、生成前 memory 注入和 `memoryInjection` 设置；旧 `memory.json` 不删除但不再读取/写入。测试改为断言路由不存在且分析不再产生 memory 文件。`memory.js` 纯函数与旧数据文件仅作兼容保留，客户端隐藏的 memory 组件代码可在后续清理轮移除。 |
| P2 | 产品定位不统一 | fixed (unreleased) | `package.json` description 与 keywords 已改为需求发现 / 预检 / 回答后回看 / 下一轮修改；GitHub repo description 同步更新。 |
| P2 | ROADMAP 文档过时 | fixed | `docs/ROADMAP.md` 已补充 V2.5–V2.12 状态与当前限制摘要；本文件提供逐项问题台账。 |

## 修复 P0 的发布注意

- 默认值修复位于主分支；npm 上已发布的 2.12.0 仍带旧默认 1500ms，需下一次 npm 发布（计划 2.12.1）后对新安装生效。
- 已有用户 settings.json 若没有写 `checkpointWaitMs`，会使用新的 30000ms 默认；若旧版 UI 保存过 1500，会保留旧值，需在设置里改大或后续加入迁移。
