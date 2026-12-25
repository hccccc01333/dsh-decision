# Changelog

## 2.13.0 — 2026-12-25

### Removed — realtime checkpoint confirmation

- Removed the automatic Realtime Checkpoint feature completely: no realtime interception in `tools/pre-execute`, no CheckpointOverlay, no `/checkpoint` route, no checkpoint settings (`realtimeCheckpoint`, `checkpointCategories`, `checkpointWaitMs`, `checkpointTimeoutAction`, `respectFullAccess`), and removed `src/host/checkpoint.js` + its tests.
- Tool calls now proceed normally according to DSH permissions; no plugin prompts or timeout errors in Full access. Explicit workspace rule policies still work through the existing policy gate.
- README / README.zh / package description updated to remove realtime checkpoint claims.
- Tests 184/184 (checkpoint-specific tests removed).

## 2.12.3 — 2026-12-25

### Fixed — respect DSH Full access mode

- Real-model E2E used a session showing 「完全权限」 (danger-full-access) yet the plugin still opened automatic realtime checkpoints; users had to approve plugin gates even though DSH already granted full permission.
- `tools/pre-execute` now resolves the host permission preset via the optional `permissionPresets` service (`current(session)`) with a fallback fold over session permission/sandbox/approval events. When the preset is `danger-full-access` and `respectFullAccess` is true (default), automatic realtime checkpointing is skipped; workspace policy contracts still apply.
- New `respectFullAccess` setting (default true) can be set false to force plugin checkpoints even in Full access.
- Test: fake host permissionPresets → danger-full-access allows a high-risk tool without creating checkpoint; tests 192/192.

## 2.12.2 — 2026-12-25

### Fixed — real DSH E2E findings

- Preflight on a fresh session falls back to host `agentDefaultModel.currentSelection()` when the session has no requestHeader yet.
- Realtime checkpoint read-only false positive fixed: read/read-only shell tools no longer trigger `architecture_change`; reading the dot-env secrets file still triggers `expose_credentials`.
- Architecture change now checks the mutation target path/command rather than arbitrary file content, so documentation mentioning config filenames is not gated.
- Turn-scoped sticky checkpoint rejection: after reject/alternative/cancel, retries of the same category in the same turn are denied immediately without another prompt or timeout.
- Default checkpoint timeout action changed from `ask` to `deny`.
- Real-model isolated DSH E2E completed: preflight → draft write-back → real answer → observed cards → revision → next-turn verification; checkpoint reject/replan verified. Evidence: `docs/E2E-RESULT-2.12.2.md`, screenshots `docs/e2e-evidence/`.
- Tests 191/191.

## 2.12.1 — 2026-12-25

### Fixed / changed

- Realtime checkpoint default wait raised from 1500ms to 30000ms (allowed 1000–120000ms); checkpoint UI poll reduced to 500ms so the card does not time out before it renders.
- Correlation now requires argument-keyword evidence (category-only matches no longer attach unrelated cards), records `strength/score`, and supports scoped package tokens.
- New `checkpointCategories` setting (default: new_dependency/delete_existing_files/expose_credentials/architecture_change) can add write_files/edit_files/modify_files checkpoints.
- Added `tools/verify-host-matrix.mjs` + `pnpm check:host-matrix`; verified required host API markers exist in npm-published DSH `0.3.0-rc.2` through `0.3.0-rc.5`; documented in `docs/HOST-COMPATIBILITY.md`.
- Verification now uses tool evidence: captures tool/call + tool/result (success/failure + fs diff paths), records `decision.verificationEvidence`, and refuses to mark `verified` when the answer claims fulfillment but only failed tools ran. Audit records verification basis/tool counts/path count.
- Added local-only metrics aggregator `tools/local-metrics.mjs` (`pnpm metrics:local`) + `docs/METRICS.md`; baseline run showed 112 checkpoints created / 109 timed out under old 1500ms default, field evidence for the timeout fix. Tests 189.
- Retired legacy host memory backend: removed `/memory` GET/POST routes, verified-decision auto-promotion, pre-step memory injection and `memoryInjection` setting; old `memory.json` is left untouched and never read/written. Host tests updated (187/187 after removal of obsolete memory-route tests and addition of retirement test).
- Semantic heuristic now strips negated artifact clauses ("不要写代码/不是让你改 PRD") while preserving later actionable clauses in mixed requests; prompts add negation examples; new edge-case tests. Documented real desktop E2E blocker and operator checklist in `docs/E2E-CHECKLIST.md`. Tests 189/189.
- `package.json` description/keywords updated to requirements-discovery positioning.
- `docs/ROADMAP.md` updated through V2.12; added `docs/KNOWN-ISSUES.md` tracking all P0/P1/P2 issues with status and limitations.
- README/REALTIME/workflow SVG timeout copy updated to 30 seconds.

### Still open

- Real-model desktop E2E, native Observer↔tool correlation, deeper semantic file verification, broader realtime coverage, and causal real-world benefit metrics remain open; see `docs/KNOWN-ISSUES.md` and `docs/E2E-CHECKLIST.md`.

## 2.12.0 — 2026-12-24

### Changed — 精简产品闭环，移除主界面的“记住这个选择”

- Removed “☆ 记住这个选择 / ✓ 已记住” button from decision cards and the “记住的选择” subtab from the primary sidebar. “以后怎么做” now contains only 做事规则 and 最近记录.
- Core product loop is now explicitly: 回答后回看本轮隐性决策 → 选替代方案/自己写 → 发送修改给 AI → 下一轮核验。Preflight remains optional before sending.
- Legacy memory backend/routes retained for backward compatibility; `memoryInjection` defaults to false so stored memory is no longer injected into the generation brief unless explicitly enabled.
- README / README.zh / landing page updated to remove memory as a promoted feature and match the simplified loop.
- Tests 186/186.

## 2.11.0 — 2026-12-24

### Added — Semantic task intent, mixed-request decomposition, fresh-turn sidebar

- AI semantic task intent: observer and preview JSON now include `taskIntent` (`artifact / exploration / execution / explanation / mixed / unknown`, actionable flag, mixed flag, per-segment roles, ignore rules, confidence, reason); the same model call classifies intent and only extracts decisions from actionable segments. No extra model call.
- Extreme mixed requests are decomposed into segments (sentence punctuation + connectors): question/explanation parts do not suppress or pollute decisions from PRD/design/code/README artifact parts. Pure meta/explanation still returns zero.
- `normalizeModelTaskIntent` validates model output; missing/invalid/unknown falls back to improved heuristic. Model semantic intent is authoritative when present.
- Preview/preflight return `taskIntent`; non-actionable preview decisions are zeroed; `/api/decision/preflight` exposes taskIntent.
- Sidebar freshness: at `turn/start`, `decisionsFresh=false`; client hides previous-turn cards/reminders/graph until current completion analysis finishes. Short outputs (<20 chars) and tool-only/empty turns now close stale cards (`decisionsFresh=true`, decisions=[] when no pending revision). Pending revisions still verify. Polling 1500ms.
- Tests 186/186.

## 2.10.4 — 2026-12-24

### Changed — 决策值得确认门槛与产品定位重写

- New `src/host/taskintent.js`: heuristic task-intent gate distinguishes artifact/exploration/execution requests from pure explanation, Q&A and meta-discussion. Pure explanations now produce zero decisions, zero reminders, zero preflight predictions.
- Observer and preview prompts now explicitly forbid extracting answer framing, product-slogan positioning in meta-discussion, wording/copy choices or other discourse-only stances as decisions; empty arrays are normal.
- Post-parse `filterWorthyDecisions` rejects non-actionable tasks, discourse-only cards, single-option cards and duplicate titles. Integrated into adaptive/final observation, automatic preview and explicit preflight; `state.taskIntent` exposed; preflight skipped audit recorded.
- Work-phase classification now uses task intent, so meta questions no longer get classified as exploration.
- README / README.zh rewritten around pain point, positioning, when it stays quiet, audience table, timing semantics and accurate capability list; landing page hero/features and `docs/promotion.md` rewritten for launch copy (Chinese/English/X/HN).
- Tests 167/167.

## 2.10.3 — 2026-12-24

### Fixed

- Sidebar header is now a full-bleed solid sticky bar (no translucent blur bleed-through), so scrolling cards no longer show text underneath or overlap the status line.
- Preflight panel changed from a cramped bottom-right popover to a centered modal dialog with backdrop, wider 560px layout, sticky header and sticky footer actions.

## 2.10.2 — 2026-12-24

### Changed

- Reminder toast now labels itself `回答后提醒 · 刚收到的回答里有需要确认的选择` so it is not mistaken for a next-turn prediction; pending-revision toast labels `修改状态 · 等待后续回答确认`.
- Memory page copy now matches actual behavior: remembered choices are injected as soft reference preferences (up to 8) before the next turn, not hard rules and not a sent revision.

## 2.10.1 — 2026-12-24

### Changed

- Moved send-before preflight out of the floating composer overlay into the native `conversation.input.left` composer toolbar slot (renders as a compact `✦ 预检` control beside attach/permission controls).
- Preflight result panel now mounts in the root `shell.overlay` (shared store) instead of inside the composer card; styling matches the native composer toolbar (`28px` height, transparent background, hover surface).
- Empty governance state no longer leaves an isolated floating white box above the composer.

## 2.10.0 — 2026-12-24

### Added — 发送前预检（DEC-2702/2703）与关联增强

- Verified public client conversation API: `ctx.sessions.scope(sessionId).get('conversation').input.for(scope)` exposes `state.getSnapshot().draft` and `setDraft(text)`.
- Composer bar now has a `预检下一轮` button: reads the current unsent draft through the public input API, calls `POST /api/decision/preflight`, and shows predicted decisions in a pre-send panel.
- User picks predicted options before sending; “把选择写进输入框” writes a visible `【发送前预检选好的要求】` block into the composer draft via `setDraft`. The user still presses send manually; no auto-send and no hidden modification.
- `POST /api/decision/preflight` runs the observer model on the draft, records usage/budget, audits `preflight.created`, returns `{predicted:true, decisions}` with `origin:'predicted'` and never inserts them into `state.decisions`.
- Improved `findRelatedDecision`: combines category/token identity and argument keywords (e.g. `redis` from `pnpm add redis`) and records checkpoint correlation as `{confidence:'inferred', reason}`; still explicitly inference, no host-native ID.
- Tests 165/165.

### Still pending

- Real DSH Desktop end-to-end run (real model call + checkpoint UI + injection visibility + deny.replan behavior) has not been completed; only host fake integration and release smoke are verified.

## 2.9.0 — 2026-12-24

### Changed — 需求发现优先的工作阶段策略

- Added `src/host/workphase.js`: heuristic `explore / execute / neutral` work-phase classification from user request + visible output (plugin inference, not host fact).
- Added `workMode` setting (`auto` default / `explore` / `execute`), `exploreMaxVisible` (8), `executeMaxVisible` (1); settings UI exposes work mode and checkpoint wait.
- `stagePolicy` now:
  - exploration: surfaces up to 8 choices with guidance for target users, business model, core value, product form, scope, positioning and differentiation;
  - execution: reduces ordinary cards to 1 and only keeps blocking/high-impact/irreversible decisions;
  - neutral: keeps previous stage behavior.
- Added `docs/REQUIREMENTS-DISCOVERY.md` with the positioning insight, audience analysis (explicitly non-empirical), and stage-based behavior table.
- Tests 163/163.

## 2.8.0 — 2026-12-24

### Added — 基础实时决策检查点（v2.8 第一版）

- `src/host/checkpoint.js`: deterministic high-risk tool classification (`new_dependency`, `delete_existing_files`, `expose_credentials`, `architecture_change`) and plain-language choice builder.
- `tools/pre-execute` now opens a bounded realtime checkpoint for high-risk tool calls when no explicit policy rule already handled them; optional wait for in-flight observer completion; default 1500ms timeout; timeout fallback `ask` (configurable `allow`/`deny`).
- `GET /session` exposes `state.checkpoint`; `POST /api/decision/checkpoint` resolves pending checkpoints with `allow` / alternatives / `reject` / `cancel`; `deny.reason` tells the Agent what the user chose without rewriting tool arguments.
- New `CheckpointOverlay` in `shell.overlay`: shows the pending tool operation, risk explanation and choices; reminder overlay hides while a checkpoint is pending.
- Audit events `checkpoint.created`, `checkpoint.resolved`, `checkpoint.timeout`; settings `realtimeCheckpoint`, `checkpointWaitMs`, `checkpointTimeoutAction`.
- Tests 160/160.

### Honest limits

- Observer↔Gate association is still limited: the gate waits briefly for an in-flight observer if present, but matched relation to a specific tool call is heuristic and not a host-native ID.
- Checkpoint choices map to host pre-execute decisions; alternatives are delivered back via `deny.reason` for the Agent to replan. No parameter rewriting, no pause/resume, no transaction rollback.
- Real DSH Desktop E2E for checkpoints and context injection is still pending.

## 2.7.0 — 2026-12-24

### Added — 生成前上下文注入（v2.7 部分交付）

- Verified DSH 0.3.0-rc.5 host contracts for `agent/pre-step`, `agent.inject/steer/followup`, `tools/pre-execute`, `UserMessage` source and `agent/turn-stopping`; documented in `docs/REALTIME-INTERVENTION.md`.
- `src/host/brief.js`: plain-language decision brief built from workspace rules and up to 8 workspace-scoped remembered choices.
- `agent/pre-step` listener injects one plugin-sourced user-role context message on step 1 of a turn (opt-out `contextInjection`), with `brief.injected` audit.
- Preview decisions now carry `origin:'predicted'`; predictions remain separate from observed decisions.
- UI/README lifecycle explanation: cards describe choices already in the current answer; edits are drafts; sending applies to the next turn; cannot rewind completed actions.
- Tests 157/157.

### Not implemented / honest limits

- Send-before preview (DEC-2702/2703) remains unimplemented: no verified public pre-send composer/draft access found in installed DSH packages.
- Real-time Observer↔Gate checkpoint (v2.8) remains design-only; `tools/pre-execute` async wait/deny/ask is verified but not wired to observer.

## 2.6.0 — 2026-12-24

### Changed — 精致化与生命周期说明

- Decision cards: colored importance ring (score + dimension tone), larger titles, eyebrow metadata, soft surface cards, framed original-quote block, option cards with selected accent, button-styled actions with glyphs.
- Impact view: goal card with gradient, dashed vertical connector rail, numbered card medallions, highlighted current-choice pill, dashed relationship panels, colored conflict/replan cards.
- Rules wizard: each step is its own bordered surface card with spacing, larger labels, boxed 3-state segmented controls, color-coded plain summary rows (可以直接做/会先问你/禁止).
- Remembered choices: grouped cards with colored left accent (blue manual / green verified), source/date metadata and delete button; memory policy box uses a visual 3-row explanation.
- Recent records: vertical timeline rail with event dots, timestamp on top, tone colors for danger/warning/good events, filter pills and card-style details.
- Added sidebar explanation of revision timing: cards describe the current already-produced answer; editing is only a draft; pressing “发送修改给 AI” sends one normal follow-up that applies to the next turn; it cannot rewind completed actions. Remember saves preference only; preview is inference and still requires sending.

## 2.5.0 — 2026-12-24

### Changed — 以使用者能看懂为中心的重做

- Information architecture simplified to 3 top-level tabs: **这次的选择 / 改动影响 / 以后怎么做**; rules, remembered choices and recent history live as sub-tabs under “以后怎么做”.
- Relationship view replaced the node/ball graph with full-width **impact cards** showing the goal, current choice, downstream/upstream decisions, conflicts, inferred links labelled “系统推测，请核对”, and a “去改这个选择” action. No SVG/circles/truncated titles.
- Rules redesigned as a guided 3-step wizard: 4 plain starting styles → per-action 直接做/先问我/禁止 (only the 5 actions actually enforced by the tool gate) → plain summary + save. Raw YAML moved under “高级”; custom policies with extra/unknown/remind/constraint settings are protected from silent overwrite and can still be edited/saved as raw text.
- Memory: every decision card has “记住这个选择” (works for untouched AI defaults and never sends a revision); manual entries and auto-verified revisions are separated; delete supported; memory tab explains why defaults are not auto-saved and that memory does not constrain tools. Host promotes verified history only once so deleted entries stay deleted.
- Reminders: one overlay view; generation-level acknowledgement (same ack across streaming and final answer); opening the Decision sidebar clears and suppresses the rest of that turn; pending revision takes priority over ordinary decisions; sidebar-open onboarding no longer re-prompts.
- Added `POST /memory` remember/delete with audit; route `/memory` supports GET+POST; 4 gate/memory tests added (154 total).

## 2.4.0 — 2026-12-24

### Fixed

- Composer governance bar no longer overlaps the input placeholder: it floats above the composer card; hidden when no policy/drift/pending/budget exists.
- Sidebar action footer is normal-flow and no longer covers decision card text.
- Decision graph rebuilt with rounded rectangles, larger text/node sizes, horizontal scroll instead of downscaling, max 12 visible nodes, keyboard focus/Enter/Space support and full-label tooltips.
- Policy editor and memory tabs: GET routes now registered correctly (`/policy` GET+POST, `/memory` GET), fixing HTTP 404. Loading/error/empty states are separated, stale-session responses are discarded, and export/template overwrite actions are guarded.
- Read-only audit policy template now actually blocks DSH write/edit tools (`write`, `edit`, `apply_patch`, `str_replace_editor`, and aliases) via the decision gate.
- Plain-language copy pass: user-facing tabs are decisions/relationships/history/rules/memory; technical terms remain as secondary headings/tooltips; audit events, statuses, export headings and controls are translated.
- Accessibility improvements: WAI-ARIA tabs with arrow/Home/End navigation, tabpanels, ≥24–28px controls, graph keyboard nodes and live alerts.
- Added 4 gate/route regression tests; full suite 149/149.

## 2.3.0 — 2026-12-24

### Added

- Interactive graph tab: click a node to highlight downstream dependency impact and dim unrelated nodes; selected-node detail panel with "focus decision card" jump.
- Audit timeline filters: 全部 / 门控 / 漂移 / 修订 / 预算 / 策略; drift findings listed alongside events; export current session audit as JSON or Markdown.
- Policy templates in strategy editor: 安全编码代理 / 只读审计 / 研究型代理 / 高自主低打扰 / 严格审批模式.

## 2.2.0 — 2026-12-24

### Added

- Chat-inline governance strip: each assistant message action now shows matched decision count, policy-restricted count and related drift count; chips open the relevant sidebar tab.
- Composer governance bar through `conversation.input.overlay`: shows active policy id / missing-policy state, budget usage, drift count and pending revision; each item opens the relevant governance tab.
- Shared 2-second session snapshot cache to avoid per-message request storms.
- Custom `dsh-decision:tab` event lets chat/composer UI jump directly to decisions, graph, audit, policy or memory tabs.

## 2.1.0 — 2026-12-24

### Added

- Sidebar governance tabs: 决策 / 图谱 / 审计 / 策略 / 记忆.
- Interactive graph view: SVG goal/decision/constraint nodes with edges, conflicts and local-replan review list.
- Audit viewer: recent audit events with status, tool, policy and timestamp.
- Policy editor: load workspace `.dsh-decision.policy.yml` through `/api/decision/policy`, validate/save atomically, immediate gate effect; validation errors surfaced in UI.
- Memory browser: workspace-scoped verified choices via `/api/decision/memory`.
- Preview option buttons write the predicted choice into the note for the next revision; reminder card shows policy/intervention badges.
- New host route tests; full suite 145/145.

## 2.0.0 — 2026-12-24

### Added

- Decision Graph: deterministic plugin-owned graph with goal, decision, constraint nodes; explicit/inferred `depends_on` edges; constraint edges; same-category conflict detection; `impactScope()` and `localReplan()`.
- Decision Drift: deterministic checks for policy-prohibited decisions, approval-required decisions, cost/public-API constraint violations, changed confirmed choices, prohibited/approval tool calls, and tool paths escaping the workspace. Findings are deduped/capped in `state.drift` and audited as `drift.detected`.
- Decision Memory: verified user choices are promoted to `memory.json` with workspace scope, dedupe, 500-entry cap, and `memoryForWorkspace()` retrieval; only verified choices enter memory.
- Host integration: `state.graph`, `state.graphSummary`, `state.drift` exposed by `/session`; sidebar shows drift banner and graph summary; `/reset` clears graph/drift.
- New tests for graph, drift, memory and host integration; full suite 144/144.

### Notes

- Graph edges are explicitly marked `explicit` or `inferred`; they are plugin-owned inference, not host facts.
- Local replanning is a deterministic affected-node review list; it never executes tools or edits files. Semantic rewriting and file-level rollback remain future work.

## 1.5.0 — 2026-12-24

### Added

- Decision Preview (execution-time prediction): opt-in `previewEnabled` triggers a preview model call on user messages before the assistant answer, predicts 2–6 likely decisions with alternatives, justification, confidence and scores, stores the result in `state.preview`, and shows an inferred-decision section in the sidebar.
- Adaptive Intervention: `evaluateIntervention` implements `U = P_m * L_m - C_i - C_d`; each decision gets `decision.intervention = { utility, action, threshold, components }`; reminder selection prefers `block` / `require_approval` and suppresses low-utility reminders.
- New settings: `previewEnabled` (default false), `interruptionCost` (20), `confirmationDelayCost` (5), `interventionThreshold` (0); all exposed in the sidebar settings panel.
- Preview audit event `preview.created` and preview usage added to the shared hard budget.
- New tests for preview parsing/normalization, intervention utility and host preview lifecycle; full suite 138/138.

### Notes

- Preview is explicitly marked as inference (`推断`), not evidence-backed fact; displayed decision cards still require verbatim evidence.
- v1.5 P0 capabilities now include Contract evaluation, deterministic constraint checks, Decision Gate, Decision Preview and Adaptive Intervention. Decision Drift remains v2.0.

## 1.4.0 — 2026-12-23

### Added

- Evidence navigation: assistant messages publish a `Decision` anchor action through `conversation.chat.assistant-actions`; cards can scroll back to the source message and message actions can open the Decision sidebar.
- Persistent session audit trail (capped at 200 entries) recording `decision.detected`, `analysis.completed`, `analysis.blocked`, `revision.submitted`, `decision.verified`, `decision.not_followed`, `decision.applied`, `policy.evaluated`, and `decisions.reset`, with a bounded `audit` tail and `auditSummary` in the session API.
- Hard cost/token budgets: `budgetUsd` and `budgetTokens` settings block observer model calls before the next request (`status: budget_blocked`, `BUDGET_EXCEEDED`), for both automatic and manual analysis.
- Decision policy contract foundation: `.dsh-decision.policy.yml` / `.json` parser, workspace loader, and deterministic `evaluatePolicy` (`allow` / `remind` / `require_approval` / `block`) with decision kind/category/tag identifiers and policy audit.
- Sidebar policy badges and budget settings; client support for `budget_blocked` status.
- Deterministic bilingual decision benchmark (`tools/decision-benchmark.mjs`, 16 cases) with precision, recall, evidence accuracy, alternative validity, revision success, interruption cost, token overhead, and task success metrics plus threshold checks.
- Governance roadmap (`docs/GOVERNANCE-ROADMAP.md`) mapping 12 proposed capabilities to verified DSH host interfaces, with rc.2/rc.5 compatibility caveats.

### Verified

- 125/125 tests pass.
- `node tools/decision-benchmark.mjs --check` passes (precision/recall/evidence = 1.0 on the included fixture).
- Governance research verified `tools/pre-execute` (allow/deny/cancel/ask), `ctx.tools.guard`, `agent/pre-step`, `agent.steer`, session log events, and absence of a public transaction-level rollback API in the installed DSH packages.

### 1.4.1 — 2026-12-23

- Added real `tools/pre-execute` Decision Gate: prohibited policy rules return `deny`; require_approval rules return `ask` through the host approval service; allow/remind pass through; gate audits `gate.blocked` / `gate.approval_requested` without arguments.
- Added `src/host/gate.js` deterministic tool-call mapping and `gateEnabled` setting.
- Added 7 gate tests; full suite now 132/132.

## 1.3.0 — 2026-12-22

### Added

- Reminder surface through the host `shell.overlay` root list slot: a non-blocking decision toast with title, `justification`/explanation, AI default label, and “查看并修改 / 稍后” actions.
- First-run reminder choice (`ask`): users choose 仅侧栏 / 提醒卡片 / 两者都开启 once, persisted via `/api/decision/settings`.
- Reminder settings: `reminderMode` (`ask / sidebar / toast / both`), `reminderMinPriority` (0–100, default 60), and persisted `autoOpenSidebar` (default false, replaces the old localStorage-only toggle).
- Reminder dedupe per `session:generation:decision:updatedAt` with a bounded dismissal store; pending revision shows a verification reminder.
- Clicking a reminder opens the sidebar tab and focuses/scrolls to the matching decision card.

### Verified

- 75/75 tests pass (73 existing + 2 for reminder settings defaults, validation, persistence and settings-route allowlist).
- Settings with invalid reminder values fall back safely and unknown fields are rejected.
- Release 1.3.0 built; verify-release and release-smoke pass.

## 1.2.0 — 2026-12-22

### Added

- Card `justification`: first-person one-sentence rationale ("I chose X because Y. If Z, W would give different guidance."), max 120 chars; longer text is truncated, shorter than 4 chars is dropped, and the field is metadata only (does not enter `Valid(d)`).
- Near-duplicate option label rejection (`NEAR_DUPLICATE_OPTION_LABEL`): normalized equality, containment, or edit-distance similarity >= 0.8.
- Legacy session compatibility: sessions persisted before 1.2 load with an empty `justification` and all other fields intact.
- Real-model eval card-quality report: justification share among valid cards, alternative-count distribution, rejection-reason groups, and an evidence pass-rate guard against the 5-candidate/4-evidence baseline (exit 4 if it drops below 0.8).
- Sidebar card renders the justification under the explanation when present.

### Verified

- 73/73 tests pass (68 existing + 5 new for justification, near-duplicate labels, legacy state, and quality reporting).
- Offline quality fixture reproduces the 5-candidate/4-evidence baseline at 80% with no evidence pass-rate drop.
- `release/dsh-decision-1.2.0.tgz` built; verify-release and release-smoke pass.

## 1.1.0 — 2026-12-22

### Added

- Conversation-stage adaptation (`exploratory / refining / settled`): stage-aware prompt guidance, visible-card caps, and stage-gated auto-open policy.
- Behavior-based personalization: per-dimension edit counts persisted in `preferences.json`, bounded priority boost (`personalizedPriority`), preference summary in panel.
- Localized revision protocol in every revision context: only affected segments/files/steps, preserve untouched work, no whole-answer/project rewrite.
- Anti-attention-narrowing UI: explicit coverage hint, free-form extra requirement that can be submitted without a matching card, and server-side extra-note revision path.
- Local comparative study harness (`tools/study/study.html`), paired analysis script, synthetic dry-run dataset, and user-study protocol.

### Verified

- 68/68 tests pass.
- Synthetic study analysis runs 24 synthetic participants and reports paired differences/CI/dz/preference shares; clearly labelled non-human data.

## 1.0.0 — 2026-12-22

### Added

- Adaptive stream analysis through `agent/assistant-stream` with chunk dedupe, character threshold, debounce, per-response call cap and final-call reserve.
- Call/token/cost accounting and sidebar usage display; configurable per-million prices.
- Plan Observer on visible `todo/write` snapshots, including plan-scoped prompt and plan segment merging.
- Explicit user-choice guard for single-choice cards; strict JSON repair fallback for missing commas, trailing commas and unmatched closing braces.
- 60 fixed regression scenarios and 57 total tests.
- Real-model extraction and verification evaluation (`tools/real-model-eval.mjs`).
- Release build/verify/smoke tooling and install/uninstall verification.
- Web UI native token adaptation, adaptive/budget settings, usage footer.
- Headless compatibility: `connection` removed from required injection.

### Verified

- 57/57 tests pass.
- Real opendesign-go `deepseek-v4-flash`: 4 candidates, 3 accepted with valid evidence, 1 rejected; modification verification returned `fulfilled: true`.
- Release smoke: install tarball into fresh web profile, boot, health 200, client bundle present, remove, clean profile.

### Known limits

- Evidence opens in the card, not as a scroll jump in the transcript.
- Manual re-analysis is not capped by `maxCallsPerResponse`.
- Cost is an estimate only when prices are configured (default 0).
- Desktop click-level E2E was not recorded; Host integration tests cover revision delivery.

## 0.1.0 — 2026-12-22

### Added

- Host adapter on DSH 0.3.0-rc.2 native events and services.
- Decision extraction prompt, JSON parsing, evidence validation, scoring, dedupe and ranking.
- Persistent per-session decision state with no transcript/source copies.
- Native right-sidebar panel with single/multiple choice, custom option, evidence, exploration question, change summary, reset and apply.
- Minimal change-set builder and revision context generator.
- Delivery through the live Agent's `followup()` and verification on the next visible output.
- Settings route and panel: enabled, analysis mode, visible count, provider/model override, auto-open.
- 20 unit and host-integration tests.
- Isolated `decision-test` profile install, health route check, Web boot and client bundle smoke test.

### Known limitations

- Completion-time analysis only; adaptive streaming is deferred.
- Evidence opens in the card, not as a scroll jump in the transcript.
- No cost/budget dashboard yet.
