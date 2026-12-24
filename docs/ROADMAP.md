# Roadmap Status — 1.1.0

## V1.4 — 决策治理基础

- [x] 证据导航：助手消息锚点与卡片“定位原文”
- [x] 持久化审计记录（200 条上限）与 `auditSummary`
- [x] 硬性费用 / Token 预算（`budgetUsd` / `budgetTokens`）
- [x] 决策契约 `.dsh-decision.policy.yml` 解析与建议性评估
- [x] 中英文决策基准与阈值检查
- [x] 治理路线与宿主能力核对（`docs/GOVERNANCE-ROADMAP.md`）
- [x] v1.5 起步：`tools/pre-execute` Decision Gate（deny / ask / allow）与策略规则映射
- [x] v1.5 Decision Preview：`previewEnabled`、预判解析、侧栏推断区与 `preview.created` 审计
- [x] v1.5 Adaptive Intervention：`U = P_m × L_m - C_i - C_d` 与提醒候选筛选
- [x] v2.0 Decision Graph：节点/边、冲突检测、`impactScope()`、`localReplan()` 复核清单
- [x] v2.0 Decision Drift：策略/约束/已确认选择/工具调用/路径逃逸确定性检查与审计
- [x] v2.0 Decision Memory：已验证用户选择的结构化 workspace 作用域记忆
- [x] v2.1 治理 GUI：侧栏标签页（决策/图谱/审计/策略/记忆）、SVG 图谱、策略编辑器、审计与记忆视图、预判写入补充要求
- [x] v2.2 聊天内联治理状态条与输入框治理条（`conversation.input.overlay`），跨区域标签跳转
- [x] v2.3 交互式图谱高亮、审计筛选与 JSON/Markdown 导出、策略模板与决策卡片跳转
- [x] v2.4 UI 实机缺陷修复：治理条/底栏遮挡、图谱可读性、策略与记忆 404、规则门控映射、术语通俗化、WAI-ARIA tabs
- [x] v2.5 UX 重做：三主页面信息架构、影响卡替代节点图、三步规则向导、显式记忆保存/删除、generation 级提醒抑制
- [x] v2.6 精致化 UI：重要程度圆环、卡片/按钮组件、影响时间轴卡片、规则分组卡、记忆色条卡、记录时间线、修改生命周期说明
- [ ] 桌面端真实点击级 E2E（当前为 Web/CDP 冒烟与 Host 集成）

## V1.3 — 提醒式交互与用户自选

- [x] `shell.overlay` 提醒入口与首次询问获准
- [x] `reminderMode / reminderMinPriority / autoOpenSidebar` 持久化设置
- [x] 提醒去重、待核验提醒、点击后定位侧栏卡片
- [ ] 真人使用数据（仍需外部被试）

## V1.1 — Priori 对齐增强

- [x] 多阶段对话适配：探索 / 细化 / 稳定三阶段、阶段 Prompt、可见数上限、自动展开阈值
- [x] 过去用户行为个性化：维度编辑统计持久化、排序加权、侧栏偏好摘要
- [x] 局部修订协议：只改受影响维度，不整段重写
- [x] 防止侧栏注意力窄化：覆盖提示 + 未列出要求的自由补充提交
- [x] 对照实验工具：三角色被试内 study harness、配对统计、合成管线验证
- [ ] 真人被试招募与正式研究结果（仍需外部参与者；当前只有工具和合成 dry-run）

## V0.1 — 插件接入与决策发现

- [x] DEC-101 调查 DSH 插件规范
- [x] DEC-102 初始化插件工程
- [x] DEC-103 接入会话与消息（`session/event`）
- [x] DEC-104 接入辅助模型调用（`ctx.llm.stream`）
- [x] DEC-105 定义决策数据协议
- [x] DEC-106 实现决策提取
- [x] DEC-107 实现验证、去重与排序
- [x] DEC-108 实现基础决策列表

验收：8/8。隔离 profile 可加载；真实模型观察器评估通过。

## V0.2 — 完整交互界面

- [x] DEC-201 侧边栏布局
- [x] DEC-202 动态决策卡片
- [x] DEC-203 单选与多选控件
- [x] DEC-204 自定义选项
- [x] DEC-205 原文证据定位（卡片内展开原文与来源消息；未做会话滚动定位）
- [x] DEC-206 引导式探索
- [x] DEC-207 决策修改与重置
- [x] DEC-208 决策变更预览

验收：8/8，DEC-205 为卡片内证据展开的降级实现，已记录为已知限制。

## V0.3 — 完整功能闭环

- [x] DEC-301 生成决策变更集
- [x] DEC-302 构建修改上下文
- [x] DEC-303 接入重新生成（通过 live Agent 的 `followup`）
- [x] DEC-304 接入继续执行（Agent 自行决定继续修改或更新计划）
- [x] DEC-305 修改后的重新分析
- [x] DEC-306 已确认决策继承
- [x] DEC-307 修改结果检查（真实模型核验返回 `fulfilled: true`）
- [x] DEC-308 完整交互测试（fake host 集成 + 真实 Web/Host 启动冒烟）

验收：8/8。

## V0.4 — DSH 原生适配与优化

- [x] DEC-401 流式分析与防抖（`agent/assistant-stream` + `AdaptiveStreamTracker`）
- [x] DEC-402 模型调用预算（每回答调用上限、最终调用预留、Token/费用统计）
- [x] DEC-403 Agent 计划分析（`todo/write` 可见计划段 + 独立计划 Prompt）
- [x] DEC-404 会话切换与并发保护
- [x] DEC-405 异常、取消、超时处理
- [x] DEC-406 插件设置与启停
- [x] DEC-407 原生 UI 风格适配（`--dsw-alias-*` 变量、原生字体/圆角、右侧栏结构）
- [x] DEC-408 决策提取质量优化（Prompt 反向检验、JSON 修复、显式指定过滤、60 场景、真实模型评估）

验收：8/8。

## V1.0 — 正式发布

- [x] DEC-501 完整回归与兼容性测试（57 tests / 60 fixed scenarios / real-model eval）
- [x] DEC-502 插件安装与卸载测试（独立 profile 安装、启动、health、移除、清理）
- [x] DEC-503 README、使用说明、调查与发布文档
- [x] DEC-504 正式构建与发布（`release/dsh-decision-1.0.0.tgz` + SHA256SUMS + manifest）

验收：4/4。

## V2.5 — 信息架构与界面重做

- [x] 三个主页面：这次的选择 / 改动影响 / 以后怎么做（内含做事规则、最近记录；2.12 起移除记忆页）
- [x] 影响卡片替代节点/球形图
- [x] 三步规则向导，仅保留真正生效的 5 类工具门控
- [x] 提醒生命周期修复：同一轮只提醒一次、侧栏打开即抑制、待确认修改优先
- [x] 157 tests；2.6 精致化视觉（重要程度圆环、引用卡、按钮化操作、时间线）

## V2.7 — 宿主核验与生成前上下文

- [x] 核验 `agent/pre-step`、`agent.inject/steer/followup`、`tools/pre-execute` 与 `UserMessage` source
- [x] `agent/pre-step` 在每轮第一步注入工作区规则简报（`contextInjection`，2026-12-24 起默认开启）
- [x] 预判决策带 `origin:'predicted'`，与实际观察决策分离
- [x] 记录未实现项：发送前草稿 API 当时尚未核验；后于 2.10 完成

## V2.8 — 实时确认初版

- [x] 高风险工具调用（新依赖/删文件/读凭证/改项目结构）在执行前打开 `state.checkpoint`
- [x] `CheckpointOverlay` + `POST /api/decision/checkpoint`：确认 / 备选 / 拒绝重规划 / 取消
- [x] 有限等待 + 超时转宿主审批；2.12.1 起默认等待 30 秒，客户端 500ms 轮询
- [x] `deny.reason` 把用户选择交回模型，不改写工具参数
- [ ] 与 Observer 决策的原生关联（宿主无关联 ID，仍为 inferred）
- [ ] 真实模型桌面完整 E2E

## V2.9–2.10 — 需求发现优先、预检与推广

- [x] 工作阶段 `explore / execute / neutral` 与 `workMode` 设置
- [x] 发送前预检：通过公开 DSH conversation input API 读取未发送草稿，预测选择并写回可见要求，由用户发送
- [x] 关联增强：类别 + 工具参数关键词打分，明确标注 inferred
- [x] README / 项目主页 / 推广文案重写；2.10.2 文案澄清提醒与记忆边界

## V2.11 — 语义任务意图与混合请求

- [x] 观察器/预检同一次调用输出 `taskIntent`，语义判断 artifact / exploration / execution / explanation / mixed
- [x] 极端混合请求按段拆分，只从产出方案/设计/代码的段落提取决策
- [x] 侧栏本轮新鲜度：新轮开始隐藏旧卡/提醒/影响图；短回复与纯工具轮清理旧决策
- [x] 186 tests

## V2.12 — 精简主闭环

- [x] 移除卡片上的“记住这个选择”和“记住的选择”页
- [x] 旧记忆后端仅作兼容保留，`memoryInjection` 默认 false
- [x] 核心闭环固定为：回看本轮隐性决策 → 选替代方案 → 发送修改给 AI → 下一轮核验
- [x] npm `@rainfun/dsh-decision@2.12.0` 发布；market 索引指向 2.12.0；三个社区 PR 已提交并更新（等待维护者合并）

## 当前已知限制 / 待办

详见 [KNOWN-ISSUES.md](KNOWN-ISSUES.md)。摘要：

- 真实模型桌面端完整 E2E（决策修改、工具拦截、拒绝后重规划、结果核验）尚未录制。
- 实时确认与 Observer 决策的关联没有宿主原生 ID，仍为启发式 `inferred`。
- Preflight 是主动点击触发的预测，不代表能预测 Agent 最终选择；计划与结果会有偏差。
- 实时确认只覆盖预定义高风险工具类别，不覆盖所有设计决策。
- 决策卡只能修订下一轮；不能撤销已完成工具动作或回滚工作区。
- 核验基于下一轮可见输出，不等于对文件/代码做了独立测试。
- 语义任务意图为主要判断，启发式回退可能误判；混合请求分段归属仍主要依赖提示词。
- 实际收益（需求发现率、返工减少、干预成功率、额外 Token 成本）尚无真人对照数据。
- API 存在性矩阵已覆盖 DSH `0.3.0-rc.2`–`0.3.0-rc.5`（`tools/verify-host-matrix.mjs`）；各版本真实模型运行时 E2E 仍待补。
- Host 记忆后端已退役（`/memory` 路由、自动提升、注入均已移除）；旧数据文件保留、不再读写。
