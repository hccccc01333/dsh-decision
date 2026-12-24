# DSH Decision 2.12.0 问题清单与处置状态

更新：2026-12-24。状态分为 fixed / mitigated / open / accepted limitation。只有代码、测试和文档均落地才标 fixed；真实模型桌面 E2E 未完成前不标 fixed。

| 优先级 | 问题 | 状态 | 处置 / 证据 |
|---|---|---|---|
| P0 | 实时确认时间过短 | fixed (unreleased) | 默认 `checkpointWaitMs` 由 1500ms 提升到 **30000ms**，允许设置范围 1000–120000ms；README、REALTIME 文档与 workflow SVG 同步。已经保存旧值的用户可在设置里调整。 |
| P0 | UI 轮询竞态 | mitigated (unreleased) | `CheckpointOverlay` 轮询由 800ms 调整为 500ms；确认默认等待提升至 30 秒，卡片显示后不会在 1.5 秒内超时。设置页仍可调低到 1000ms，低值属于用户显式选择。 |
| P0 | 桌面端 E2E 缺失 | open | 尚未完成真实模型桌面端“提出方案→修改卡片→发送→工具拦截/拒绝→重新规划→下一轮核验”的完整实机记录。现有证据仅到 Host fake 集成、单测、release smoke 与用户手动验证 send-before preflight / 卡片 UI。 |
| P1 | 决策与工具关联不够准确 | open | `findRelatedDecision` 用类别/kind/tags 与工具参数关键词打分，checkpoint 记录 `correlation:{decisionId,confidence:'inferred',reason}`；宿主没有决策↔tool call 原生关联 ID，仍可能错配/漏配。 |
| P1 | 发送前预测存在偏差 | accepted limitation | Preflight 是发送前主动点击的推断，不是事实，也不保证 Agent 最终采用；UI/README 均标注 predicted。 |
| P1 | 实时干预覆盖有限 | accepted limitation / planned | 当前只对 new_dependency、delete_existing_files、expose_credentials、architecture_change 等预定义高风险工具暂停；不覆盖全部设计决策。设计决策留给 Review/工作模式。后续可增加可配置类别，但不把普通卡片变成门控。 |
| P1 | 事后决策仍然慢一拍 | accepted limitation | 已展示的上一轮回答与已完成工具动作不能通过卡片撤销；修改经 `Agent.followup()` 只影响下一轮。需要真正事中控制时用 Realtime Checkpoint 或规则门控。 |
| P1 | 结果核验不够充分 | open | 目前 only 后续可见输出判定 fulfilled；不能证明实际文件/代码正确。后续需要接入文件状态或测试结果证据（不能仅靠模型自述）。 |
| P1 | 语义任务分类可能误判 | mitigated | 任务意图由观察器/预检模型同一次调用语义判断，极端混合请求按段拆分；启发式回退与确定性过滤只能减少误判，不能消除。`workMode` 可手动覆盖。 |
| P1 | 实际使用收益尚未验证 | open | 尚无需求发现率、返工减少率、干预成功率、额外 Token 成本的真实对照数据；本地 study harness 未招募真人。 |
| P2 | DSH 跨版本兼容性不足 | open | 宿主契约核对覆盖 `0.3.0-rc.2`–`0.3.0-rc.5`；尚无 CI 版本矩阵。`agent/pre-step` 注入消息在真实桌面 UI 的呈现仍需 E2E。 |
| P2 | 历史模块可能存在冗余 | accepted / planned removal | 记忆后端、routes、自动提升逻辑仅为兼容保留；主界面已移除，`memoryInjection` 默认 false，不再作为卖点。计划在后续大版本移除。 |
| P2 | 产品定位不统一 | fixed (unreleased) | `package.json` description 与 keywords 已改为需求发现 / 预检 / 回答后回看 / 下一轮修改；GitHub repo description 同步更新。 |
| P2 | ROADMAP 文档过时 | fixed | `docs/ROADMAP.md` 已补充 V2.5–V2.12 状态与当前限制摘要；本文件提供逐项问题台账。 |

## 修复 P0 的发布注意

- 默认值修复位于主分支；npm 上已发布的 2.12.0 仍带旧默认 1500ms，需下一次 npm 发布（计划 2.12.1）后对新安装生效。
- 已有用户 settings.json 若没有写 `checkpointWaitMs`，会使用新的 30000ms 默认；若旧版 UI 保存过 1500，会保留旧值，需在设置里改大或后续加入迁移。
