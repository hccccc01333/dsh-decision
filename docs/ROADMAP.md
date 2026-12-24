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

## 已知限制（发布说明）

- 真实模型 E2E 使用 opendesign-go 的 `deepseek-v4-flash` 完成观察器提取与修改核验；修改回写链路由 Host fake 集成测试覆盖，桌面端尚未做一次真实点击级录制。
- `maxCallsPerResponse` 不限制手动「重新分析」。
- 费用按用户配置单价估算，默认单价 0。
- 证据定位目前停留在卡片内，不滚动会话正文。
- 只在 DSH `0.3.0-rc.2` 上验证。
