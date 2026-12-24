<p align="center">
  <img src="icon.svg" width="72" height="72" alt="DSH Decision icon">
</p>

<h1 align="center">DSH Decision</h1>

<p align="center">
  <strong>Decision governance for AI agents — preview choices, gate risky actions, audit what changed.</strong>
</p>

<p align="center">
  A native DeepSeek Harness plugin that moves beyond decision cards: workspace policy contracts, real tool gates, audit trails, drift detection, verified revisions and structured decision memory.
</p>

<p align="center">
  English | <a href="README.zh.md">简体中文</a> | <a href="https://hccccc01333.github.io/dsh-decision/">Website</a>
</p>

<p align="center">
  <a href="https://github.com/hccccc01333/dsh-decision/releases/tag/v2.10.2"><img alt="Release" src="https://img.shields.io/github/v/release/hccccc01333/dsh-decision?style=flat-square"></a>
  <a href="https://github.com/hccccc01333/dsh-decision/stargazers"><img alt="GitHub stars" src="https://img.shields.io/github/stars/hccccc01333/dsh-decision?style=social"></a>
  <img alt="Tests" src="https://img.shields.io/badge/tests-144%20passed-2eaa72?style=flat-square">
  <img alt="DSH" src="https://img.shields.io/badge/DSH-0.3.0--rc.2-2f6fed?style=flat-square">
  <a href="LICENSE"><img alt="License" src="https://img.shields.io/github/license/hccccc01333/dsh-decision?style=flat-square"></a>
</p>

<p align="center">
  <img src="showcase/dsh-decision-sidebar.png" alt="DSH Decision sidebar preview" width="900">
</p>

<p align="center">
  <sub>Captured from DSH 0.3.0-rc.2 with an isolated demo profile; the workspace name and decision state are seed data. No personal folders, account, or session data are included.</sub>
</p>

---

## Why DSH Decision

When you ask an AI to plan an app, design a system, or write a feature, it silently makes dozens of choices for you: storage, platform, scope, architecture, defaults, and trade-offs. Those choices are embedded in the answer rather than shown as decisions, so changing one usually means rereading the whole response and writing a more specific prompt.

DSH Decision closes that gap and adds a control layer around the agent:

- **Discover** implicit decisions in the visible assistant output.
- **Inspect** the exact evidence quote behind each decision.
- **Choose** another option or write your own.
- **Revise** the live session through the agent's normal follow-up channel.
- **Verify** whether the next visible output actually applied the change.
- **Preview** likely decisions before execution and mark them explicitly as inference.
- **Gate** tool calls through workspace policy contracts at `tools/pre-execute`.
- **Audit** detections, gates, revisions, verification, budgets and drift as a structured trail.
- **Detect drift** against confirmed choices, policy constraints and observed tool calls.

No second agent. No separate backend. No database. The host half reuses DSH's `llm`, `sessions`, and `agents` services; the UI uses native DSH slots.

## Who it is for

- **Primary:** DSH / agent developers and teams running autonomous coding or planning agents on real repositories, where scope changes, dependencies and tool actions need guardrails.
- **Secondary:** power users who want to inspect and correct AI defaults instead of rereading long answers.
- **Not just a UI add-on:** reminders and the sidebar are interaction surfaces; the core is the decision contract, tool gate, audit trail, adaptive intervention and drift checks.

The interface is inspired by the *Priori* study on cognitive enablers (N=160), which found that surfacing actionable choices increased perceived control and contestability without a reported increase in mental effort. Those numbers come from the research prototype, not from an A/B study of this plugin; a local study harness is included for future evaluation.

## Quick Start

### 1. Install from the DSH plugin market (recommended)

Open **Plugins** in DSH, enable **Custom plugin index** under experimental plugins, go to **Discover**, and add this index URL:

```text
https://raw.githubusercontent.com/hccccc01333/dsh-decision/main/market/index.json
```

Search for `Decision`, confirm the source is `hccccc01333/dsh-decision`, and install. The index is format 1 and pins this release to its Git commit.

### 2. Install the release tarball

Download [`dsh-decision-2.10.2.tgz`](https://github.com/hccccc01333/dsh-decision/releases/download/v2.10.2/dsh-decision-2.10.2.tgz), then install it into a profile:

```powershell
$dsh = "$env:DSH_INSTALL_DIR\lib\bin.js"
node $dsh plugin --profile web add "D:\path\to\dsh-decision-2.10.2.tgz"
node $dsh --profile web --no-open
```

### 3. Install from source

```powershell
$dsh = "$env:DSH_INSTALL_DIR\lib\bin.js"
node $dsh plugin --profile web add "D:\Projects\dsh-decision"
```

The desktop `desktop` profile is managed by Electron and cannot be written directly from the CLI. Install the release tarball or local directory from the DSH **Plugins** page instead.

After installation, open any conversation. **Decision** appears in the right sidebar. On first use, the plugin asks whether you want **sidebar only**, **reminder cards**, or **both**. By default it does not auto-open the sidebar; it shows a reminder instead when a high-priority decision appears.

## What It Does

| Area | Capability |
|---|---|
| Decision discovery | Listens to real `session/event` and `agent/assistant-stream` events, extracts important implicit decisions from visible output, validates evidence, options, defaults, deduplicates, ranks, and persists state. |
| Evidence-backed cards | Every decision quote is located verbatim in the visible output (whitespace-collapsed matching allowed). Decisions without valid evidence are rejected. |
| Actionable alternatives | Each card carries 2–8 options, a default option, real alternatives, a trade-off, and a first-person `justification`. Near-duplicate labels are rejected. |
| Reminder-first UI | A `shell.overlay` reminder shows the top decision with its justification and AI default, plus **View & edit** and **Later** actions. Reminders are deduped per session, generation, decision, and update time. |
| Sidebar review | Full card list with evidence, custom option input, exploration question, hidden-card expansion, batch apply, reset, settings, usage, and personalization summary. |
| Revision loop | Builds a minimal change set, sends one normal user-role message through `Agent.followup()`, preserves untouched work, forbids replaying completed tool actions, and verifies the next visible output. |
| Adaptive observation | Buffers `text-delta` chunks from `agent/assistant-stream`, triggers on `minNewCharacters` plus debounce, enforces `maxCallsPerResponse`, and reserves the final call for completion analysis. |
| Plan observer | Reads whole-list `todo/write` snapshots and feeds visible plan text as evidence alongside assistant output. |
| Stage adaptation | Classifies the conversation as `exploratory`, `refining`, or `settled`, adjusts visible-card caps, prompt guidance, and auto-open policy. |
| Personalization | Records per-dimension edit counts in `preferences.json` and applies a bounded `personalizedPriority` boost without changing raw scores or evidence rules. |
| Quality evaluation | Real-model evaluation reports accepted cards, justification share, alternative-count distribution, rejection-reason groups, and guards the 5-candidate / 4-evidence baseline at 80%. |
| Evidence navigation | A message action anchors each assistant message; cards can scroll back to the original answer. |
| Audit trail | Persistent per-session audit records cover detection, analysis, policy evaluation, revision submission, verification, reset, and budget blocks. |
| Hard budget | `budgetUsd` and `budgetTokens` stop observer calls before the next model request; automatic and manual analysis both respect the cap. |
| Decision policy | Workspace `.dsh-decision.policy.yml` / `.json` contracts classify decisions and gate tool calls through `tools/pre-execute` (deny / ask). |
| Benchmark | Deterministic bilingual decision benchmark reports precision, recall, evidence accuracy, alternative validity, revision success, interruption cost, token overhead, and task success. |
| Decision Preview | Opt-in execution-time prediction (`previewEnabled`) runs before the assistant answer; inferred decisions are shown in the sidebar and marked as inference, not evidence. |
| Adaptive Intervention | `U = P_m × L_m - C_i - C_d` scores each decision; reminders prefer policy-required items and suppress low-utility interruptions. |
| Decision Graph | Builds explicit/inferred dependency edges, detects same-category conflicts, computes impact scope and a local-replan review list. |
| Decision Drift | Deterministic findings for policy/constraint violations, changed confirmed choices, prohibited tool calls and workspace path escapes. |
| Decision Memory | Verified user choices are promoted to workspace-scoped `memory.json` with dedupe and retrieval. |
| Governance surfaces | Sidebar tabs (decisions, graph, audit, policy, memory), chat-inline decision/policy/drift chips, and a composer governance bar with budget and pending-revision status. |
| Send-before preflight | Click “预检下一轮” in the composer bar: reads the unsent draft via the DSH conversation input API, predicts choices, and writes selected preferences visibly into the draft before you send. |
| Realtime checkpoint | High-risk tool calls pause before execution for an in-chat confirmation card (confirm / alternative / reject-replan / cancel) with bounded timeout and audit. |
| Privacy | Stores decision state, user selections, revision history, and token usage only. Does not copy full transcripts or project source; model credentials stay in the host. |

## UI Surfaces

DSH Decision uses three interaction layers instead of one:

<p align="center">
  <img src="showcase/dsh-decision-reminder.png" alt="DSH Decision reminder card preview" width="760">
</p>

<p align="center">
  <sub>Reminder preview: the top decision appears as a non-blocking card with its justification, AI default, and two actions.</sub>
</p>

1. **Reminder** — draws attention without stealing focus. It shows the top decision, its `justification`, the AI default, and two actions.
2. **Sidebar cards** — for comparing options, reading evidence, and applying multiple changes.
3. **First-run choice** — lets the user pick `sidebar`, `toast`, or `both` once; the choice is persisted in settings.

### Reminder modes

| Value | Behavior |
|---|---|
| `ask` | Default. Shows a one-time chooser, then saves the chosen mode. |
| `sidebar` | Sidebar only; no reminder overlay is shown. |
| `toast` | Reminder card only; the sidebar still exists for manual review. |
| `both` | Reminder card plus sidebar. |

Reminders appear when `priority >= reminderMinPriority` or when a revision is waiting for verification. Dismissed reminders are remembered per `sessionId:activeGenerationId:decisionId:updatedAt`.

## How It Works

```text
session/event (turn/start → user/message → todo/write → assistant/message → turn/end)
agent/assistant-stream (start → text-delta chunks → end)
        ↓
buffer visible output, plan text, and streaming text per session
        ↓
observer model: prompt → JSON (with repair fallback)
        ↓
validate evidence · options · defaults · near-duplicate labels
        ↓
filter user-explicit choices → deduplicate → rank → persist
        ↓
sidebar cards + reminder overlay
        ↓
user edits → change set → normal user-role follow-up
        ↓
next visible output → pending verification → verified / not_followed
```

### Decision lifecycle

```text
detected → modified → applying → applied → verified | not_followed
```

- `applied` means the follow-up was accepted, not that the model obeyed it.
- Only a later visible output with `fulfilled: true` marks a revision as `verified`.
- `not_followed` keeps the card so the user can revise again.
- User-modified choices survive re-analysis; confirmed decisions do not reappear as new implicit cards.
- **Cards describe choices already present in the answer you just received.** They do not rewrite that answer or rewind completed tool actions.
- **Editing a card only changes your draft.** Nothing is sent until you press “发送修改给 AI”.
- **A sent revision applies to the next turn**: the plugin sends one normal user-role follow-up through `Agent.followup()`; the agent decides how to adjust the next response and subsequent work. The previous turn stays as it happened.
- **“记住这个选择” is storage only** and never sends a follow-up. Optimized pre-answer prediction (`previewEnabled`) is inference, not a fact; selecting a preview option only writes text into the note and still requires sending.

## Settings

Settings are stored in `$DSH_HOME/decision/settings.json` and editable from the sidebar.

| Key | Default | Meaning |
|---|---|---|
| `enabled` | `true` | Enable automatic observation. |
| `analysisMode` | `adaptive` | `adaptive`, `completion`, or `manual`. |
| `minNewCharacters` | `800` | Minimum new visible characters before adaptive analysis. |
| `debounceMs` | `2500` | Debounce delay for adaptive analysis. |
| `maxCallsPerResponse` | `3` | Automatic observer call cap per response. |
| `maxVisibleDecisions` | `5` | Cards shown before “expand others”. |
| `reminderMode` | `ask` | `ask`, `sidebar`, `toast`, or `both`. |
| `reminderMinPriority` | `60` | Minimum priority for a reminder card. |
| `autoOpenSidebar` | `false` | Auto-open the sidebar for new decisions. |
| `provider` / `model` | empty | Optional observer model override; empty follows the session. |
| `inputPricePerMillion` / `outputPricePerMillion` | `0` | Optional cost estimates; the plugin does not invent prices. |

## Data and Privacy

- State directory: `$DSH_HOME/decision` (fallback: `%USERPROFILE%\.dsh\decision`).
- Session files: `sessions/<base64url(sessionId)>.json`.
- Settings: `settings.json`; personalization: `preferences.json`.
- No full chat transcript, no project source copy, no credential storage.
- Observer calls use the host's configured model and provider; credentials stay in DSH.

## Plugin Market

The repository ships a static DSH plugin market index at [`market/index.json`](market/index.json):

```text
https://raw.githubusercontent.com/hccccc01333/dsh-decision/main/market/index.json
```

The npm package currently lists `2.3.0`, published on npmjs; release `2.10.2` is built and awaiting npm publish. To publish a new version, bump `package.json`, rebuild the release, update the version and source in `market/index.json`, push, and update the GitHub Release asset.

## Development

```powershell
node --check client.js
node --test test/*.test.mjs
node tools/release/verify-release.mjs
node tools/release-smoke.mjs
```

Useful scripts:

```powershell
node tools/release/build-release.mjs
node tools/real-model-eval.mjs
node tools/study/make-demo.mjs
node tools/study/analyze-study.mjs
```

Project layout:

- Host entry: [`index.js`](index.js), [`src/host/index.js`](src/host/index.js)
- Observer and prompts: [`src/host/observer.js`](src/host/observer.js), [`src/host/prompts.js`](src/host/prompts.js)
- Validation and scoring: [`src/host/validate.js`](src/host/validate.js), [`src/host/rank.js`](src/host/rank.js)
- Deduplication and revision: [`src/host/deduplicate.js`](src/host/deduplicate.js), [`src/host/revision.js`](src/host/revision.js)
- Adaptive stream and plan observer: [`src/host/stream.js`](src/host/stream.js), [`src/host/plan.js`](src/host/plan.js)
- Client UI: [`client.js`](client.js)
- Release tooling: [`tools/release/`](tools/release)
- Design and host investigation: [`docs/DESIGN.md`](docs/DESIGN.md), [`docs/HOST-INVESTIGATION.md`](docs/HOST-INVESTIGATION.md)

## Verification

- **165/165 tests pass**: unit, Host fake integration, 60 fixed regression scenarios, study analysis pipeline, card-quality report, reminder settings, governance policy, audit, hard budget, benchmark, and evidence navigation.
- **Real-model baseline**: `deepseek-v4-flash` via opendesign-go extracted 5 candidates, accepted 4 with valid evidence, and rejected 1 evidence mismatch; the modification verification returned `fulfilled: true`.
- **Release smoke**: install tarball into a fresh web profile, boot Web, check token login, page boot payload, client bundle, `/api/decision/health` 200, remove plugin, and clean the profile.
- **Market install**: npm package `@rainfun/dsh-decision 2.3.0` is published on npmjs; the DSH market index lists the npm source.

The real-model evaluation is in [`tools/real-model-eval.mjs`](tools/real-model-eval.mjs). It reads `OPENDESIGN_GO_API_KEY` from the environment and never stores credentials.

## Compatibility and Known Limits

- Verified on DSH `0.3.0-rc.2`; newer DSH versions require re-checking host interfaces.
- Evidence opens inside the card; it does not jump to the transcript paragraph.
- Cost is an estimate only when per-million prices are configured.
- `maxCallsPerResponse` caps automatic observation; manual **Re-analyze** is not capped.
- Desktop click-level E2E has not been recorded; Host integration tests cover revision delivery.
- The user-study harness and synthetic analysis are ready, but no human participants have been recruited yet.
- Real-model evaluation covers extraction and verification quality; the revision delivery path is covered by Host integration tests.

## Documentation

- [Design mapping](docs/DESIGN.md)
- [Host investigation](docs/HOST-INVESTIGATION.md)
- [Release notes](docs/RELEASE.md)
- [Roadmap](docs/ROADMAP.md)
- [Governance roadmap](docs/GOVERNANCE-ROADMAP.md)
- [Realtime intervention & host verification](docs/REALTIME-INTERVENTION.md)
- [Requirements discovery positioning](docs/REQUIREMENTS-DISCOVERY.md)
- [Decision policy](docs/DECISION-POLICY.md)
- [Benchmark](docs/BENCHMARK.md)
- [User study](docs/USER-STUDY.md)
- [Changelog](CHANGELOG.md)

## License

[MIT](LICENSE) © 2026 DSH Decision contributors
