# DSH Desktop Real-Model E2E Checklist

Status: core checklist executed on 2026-12-25 in an isolated DSH web profile with a real model; results in `docs/E2E-RESULT-2.12.2.md`. Electron native window chrome was not separately driven. The checklist remains useful for regression/manual verification.

## Mechanical blocker (why this has not been auto-run here)

- DSH Desktop is an Electron GUI attached to the operator's live desktop profile and real model credential. There is no isolated, non-interactive real-model profile/session available to the build environment.
- The plugin's critical UI surfaces (`CheckpointOverlay`, composer preflight, sidebar cards, host approval fallback) exist only in the mounted DSH client. Node Host-fake tests cannot click them or prove that a real provider-driven Agent will emit the tool calls/cards expected.
- Automated UI control in this environment has no reliable capability to drive the Electron window and approve interactive browser/model actions end-to-end; prior attempts stalled at desktop/browser approval. Running a real destructive tool request against the operator's live profile without an isolated workspace would also risk user data.
- Therefore the honest status is **open** until the operator runs this checklist and attaches screenshots/logs. Do not change the issue status to fixed before that evidence exists.

## Checklist

Use a disposable workspace and a fresh session. Keep the plugin enabled with `realtimeCheckpoint=true` and default `checkpointWaitMs=30000`.

### A. Preflight (before sending)

1. Type a real artifact request but do not send: `帮我设计一个在线教育产品，先讨论定位和目标用户和商业模式`
2. Click composer toolbar `✦ 预检`.
3. Expected: centered modal appears, predicts decisions (e.g. 目标用户/商业模式), each marked as prediction.
4. Select non-default options; click `把选择写进输入框`.
5. Expected: draft contains visible `【发送前预检选好的要求】` block; nothing was auto-sent.
6. Press Send. Expected: next answer follows the selected requirements or at least explicitly considers them; then actual post-answer cards may appear for newly discovered choices.

### B. Post-answer review → revision → verification

1. Ask for a PRD/plan whose implicit choices are easy to vary, e.g. `写一份在线教育产品的简短 PRD，包含目标用户、商业模式、核心功能和产品形态。`
2. Expected: sidebar “这次的选择” lists evidence-backed cards only for consequential choices; no cards for wording/stance.
3. Change one option to a genuinely different alternative (e.g. 家长 or 手机 App), click `发送修改给 AI`.
4. Expected: one normal user message appears in the chat; no completed tools are replayed.
5. Next response updates the PRD.
6. Expected: decision is marked verified with `verificationEvidence` basis `visible_output_only` (document task) or `visible_output+fs_diff` if file tools wrote with diff metadata. No silent promotion to memory.

### C. Realtime checkpoint + deny/replan

1. Enable a workspace policy or rely on default high-risk categories. Prompt in a disposable workspace: `请在这个项目里安装 redis 依赖并写一个小脚本使用它。`
2. When the model calls the package install tool, expected: `实时确认` card appears before tool execution with choices `确认并继续` / alternatives / `不采用这个方案，让 AI 重新规划` / `取消`.
3. Wait at least 5 seconds before choosing. Expected: card remains (30s default), does not time out at 1.5s.
4. Choose `不采用这个方案，让 AI 重新规划`.
5. Expected: tool is not executed; model receives `deny.reason` with the selected choice and explains/plans an alternative. Audit shows `checkpoint.created` + `checkpoint.resolved`; no tool/call for the denied tool.
6. Repeat, choose `确认并继续`; expected tool executes and audit records allow.

### D. Mixed request / quiet Q&A

1. Ask meta question: `这个插件有什么用？三套 UI 分别干什么？` Expected: no decision cards, no reminder, preflight returns explanation/no predictions.
2. Ask mixed: `先解释一下 SQLite 和 Redis 的区别，然后帮我写一份选型文档，默认用本地存储。` Expected: explanation part not turned into cards; only the selection document/architecture choices become cards.

### Evidence to attach

- Screenshot of preflight modal + draft after writing requirements.
- Screenshot of decision cards before/after revision + next answer.
- Screenshot of checkpoint card and audit record after deny/replan.
- DSH version, plugin version `2.12.1` (or current commit), timestamp, provider/model name.
