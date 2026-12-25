<p align="center">
  <img src="showcase/banner.svg" alt="DSH Decision — Make AI's implicit choices visible" width="100%">
</p>

<h1 align="center">DSH Decision</h1>

<p align="center">
  <strong>Make AI's implicit choices visible — pick before sending, revise for the next turn, confirm before risky tools.</strong>
</p>

<p align="center">
  A native DeepSeek Harness plugin for requirements discovery, solution exploration and next-turn correction.<br>
  Built for product managers, designers, researchers, writers, architects and Coding Agent users during planning.<br>
  <sub>Quiet on pure Q&amp;A. No fake “decisions” from wording or answer framing.</sub>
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
  <a href="README.zh.md">简体中文</a> · <a href="https://hccccc01333.github.io/dsh-decision/">Website</a> · <a href="https://www.npmjs.com/package/@rainfun/dsh-decision">npm</a> · <a href="https://github.com/hccccc01333/dsh-decision/releases/tag/v2.12.3">Release v2.12.3</a>
</p>

<p align="center">
  <img src="showcase/workflow-en.svg" alt="DSH Decision workflow: Preflight → Review → Realtime Checkpoint" width="100%">
</p>

<p align="center">
  <a href="#the-problem-it-solves">Why</a> · <a href="#how-it-works-in-three-minutes">How it works</a> · <a href="#quick-start">Install</a> · <a href="#main-capabilities">Features</a> · <a href="#who-it-is-for">Who it is for</a> · <a href="#documentation">Docs</a>
</p>

> **TL;DR** — AI is great at silently filling in your requirements. DSH Decision surfaces those choices: preflight before sending, evidence-backed review after the answer, one-follow-up revision for the next turn, and a realtime confirmation before risky tool calls. Pure Q&amp;A, explanations and meta-discussion stay silent.

---

## The problem it solves

You ask an AI to design an online education product. It quickly fills in a full proposal: students as the target user, subscription pricing, a web app, AI Q&A as the core feature.

What you actually wanted might be: parents, one-time purchase, a mobile app, personalized teaching, level-based learning, and elementary-school all-subject tutoring.

The problem is not that the AI made these choices. The problem is that it **never put the choices in front of you**. You may not even have realized that target users and business model were decisions you needed to make. By the time the spec is dozens of pages long, the design is finished, or thousands of lines of code are written, changing them is expensive.

**DSH Decision turns the choices AI silently makes for you into visible options you can pick before sending and revise for the next turn.**

It is not just another chat sidebar, and it is not an autonomous controller. It focuses on three things in requirements and solution discussions:

- **Requirements Discovery** — surface questions you had not thought to ask but that change the direction.
- **Preference Formation** — seeing real alternatives and trade-offs helps you discover what you actually want.
- **Design Space Exploration** — understand which genuinely different solutions can achieve the same goal.

## When it shows cards — and when it stays quiet

| Situation | Behavior |
|---|---|
| Requirements discussion, product design, solution planning, research design, fiction/worldbuilding, architecture selection | **Actively surfaces implicit choices**, alternatives, trade-offs and exploration questions |
| Pure Q&A, concept explanations, “what is this plugin / why / what is it for”, meta-discussion, status reports, small talk | **No cards, no reminders, no preflight** — the observer returns an empty array |
| Code execution | Ordinary cards are reduced; only high-impact, blocking or irreversible choices remain |
| A high-risk tool is about to run (new dependency, deleting files, reading credentials, changing build structure) | A **Realtime Checkpoint** pauses execution; confirm to continue or deny and let the AI replan |

The rule: **help you discover during solution design, stay quiet during execution, and never manufacture fake decisions from a plain explanation.**

## Who it is for

| User | Fit | Core value |
|---|---|---|
| Product managers | Very high | Requirements discovery, target users, positioning, feature trade-offs |
| Product designers | Very high | Design direction, interaction patterns, visual preferences |
| Strategy consultants | Very high | Analysis frames, hypotheses, strategic choices |
| Data analysts | High | Metric definitions, statistical methods, analysis dimensions |
| Fiction / content creators | High | Character motivation, plot direction, worldbuilding |
| Academic researchers | High | Research hypotheses, experiment design, method choices |
| Software architects | High | Technology selection, architecture, data and dependency choices |
| Coding Agent users | Conditional | High value during planning; use rules and realtime checkpoints during execution |
| Fully autonomous unattended agents | Low | Deterministic gates fit better than human confirmation loops |

The audience table is a workflow analysis, not an experimentally validated result or A/B test.

## How it works in three minutes

```text
1. Before sending (Preflight)
   You write a request in the composer but have not sent it yet
   → click ✦ Preflight in the composer toolbar
   → see the choices the AI might silently make
   → pick your preferred options; they are written visibly back into the draft
   → you press Send yourself

2. After the answer (Review)
   The plugin extracts consequential choices from what the AI actually answered
   → optional reminder toast or the sidebar “This turn's choices”
   → every card quotes the exact evidence and proposes alternatives
   → edit, then click “Send revision to AI” → a normal user message affects the next turn
   → the next visible answer is checked to see whether the revision was applied

3. Before a tool runs (Safety net)
   AI is about to install a dependency / delete files / read credentials / change architecture
   → tool has not run yet → Realtime Checkpoint card
   → confirm and continue / pick an alternative / reject and replan / cancel
```

**Exact timing:**

- Preflight predicts choices for **the turn you are about to send**. Predictions are inference, not facts.
- Post-answer cards come from **the turn that just finished**. They never rewrite the previous answer; a sent revision affects **the next turn**.
- Realtime checkpoints affect **the pending tool call in the current turn**, immediately.

## Quick Start

### 1. Install from the DSH plugin market (recommended)

Open **Plugins** in DSH, enable **Custom plugin index** under experimental plugins, go to **Discover**, and add this index URL:

```text
https://raw.githubusercontent.com/hccccc01333/dsh-decision/main/market/index.json
```

Search for `Decision`, confirm the source is `hccccc01333/dsh-decision`, and install. The index is format 1 and pins this release to its Git commit.

### 2. Install the release tarball

Download [`dsh-decision-2.12.3.tgz`](https://github.com/hccccc01333/dsh-decision/releases/download/v2.12.3/dsh-decision-2.12.3.tgz), then install it into a profile:

```powershell
$dsh = "$env:DSH_INSTALL_DIR\lib\bin.js"
node $dsh plugin --profile web add "D:\path\to\dsh-decision-2.12.3.tgz"
node $dsh --profile web --no-open
```

### 3. Install from source

```powershell
$dsh = "$env:DSH_INSTALL_DIR\lib\bin.js"
node $dsh plugin --profile web add "D:\Projects\dsh-decision"
```

The desktop `desktop` profile is managed by Electron and cannot be written directly from the CLI. Install the release tarball or local directory from the DSH **Plugins** page instead.

After installation, open any conversation. **Decision** appears in the right sidebar. On first use, the plugin asks whether you want **sidebar only**, **reminder cards**, or **both**. By default it does not auto-open the sidebar; it shows a reminder instead when a high-priority decision appears.

## Main capabilities

| Capability | What it does |
|---|---|
| 🔍 Evidence-backed discovery | Extracts decisions that materially affect a deliverable; every card must quote the visible output verbatim. Weak, evidence-free or wording-only candidates are rejected. |
| 🧭 Semantic worthiness gate | The observer/preview model classifies task intent (`artifact / exploration / execution / explanation / mixed`) and decomposes extreme mixed requests into segments. Pure Q&A returns zero decisions; mixed requests extract only from artifact/design/code portions. Heuristic fallback when model intent is absent. |
| 🧹 Fresh-turn sidebar | Starting a new turn immediately hides the previous turn's cards, reminder and impact graph; they only reappear when the current answer is analyzed. Short/tool-only turns clear stale cards instead of showing old decisions. |
| ✦ Send-before preflight | `✦ Preflight` in the composer toolbar reads the unsent draft through the DSH conversation input API, predicts choices, and writes your selected requirements visibly into the draft before you send. |
| 🃏 Decision cards | Importance ring, title, dimension, AI rationale, verbatim quote, option cards and exploration question. Edit or enter your own. |
| 🔁 Revision loop | Sends one normal user-role message through `Agent.followup()`; does not replay completed tools or overwrite untouched work; only the next visible answer marks a revision verified. |
| 🌱 Exploration mode | `workMode=explore`: surfaces up to 8 choices with guidance for target users, business model, core value, product form, scope and positioning. |
| 🛡️ Execution mode | `workMode=execute`: reduces ordinary cards to 1, keeping only high-impact, blocking or irreversible choices. |
| 📜 Workspace rules | `.dsh-decision.policy.yml` gates write/edit, new dependency, deleting files, reading credentials and architecture changes: allow / ask / forbid. |
| ⚡ Realtime checkpoint | High-risk tool calls pause before dispatch (default 30000ms / 30s; timeout denies by default). **When the DSH session permission preset is Full access (`danger-full-access`), automatic checkpoints are skipped** so the plugin does not override host full permissions; set `respectFullAccess=false` to force plugin checks anyway. Workspace policy contracts still apply. Denial passes the user's choice back as `deny.reason` for the agent to replan; tool arguments are never rewritten. |
| 🧩 Pre-generation context | Injects a compact brief built from workspace rules on step 1 of a turn; can be disabled. |
| 🧾 Audit trail | Sidebar timeline for analysis, gates, checkpoints, revisions, verification, drift and budget; export JSON or Markdown. |
| 🔒 Privacy | Stores decision state, user selections, revision history and token usage only; does not copy full transcripts or project source; model credentials stay in DSH. |

## What each UI means

| UI | When it appears | What it shows | Which turn your action affects |
|---|---|---|---|
| `✦ Preflight` in the composer → centered dialog | Before sending | A **prediction** for the request you are about to send: choices the AI might make, options and reasons | Written into the draft; enters the turn you are about to send |
| Reminder toast (bottom right) | After the AI answer has been analyzed | A prompt that the answer you just received contains choices worth reviewing | Opens the sidebar; changes nothing by itself |
| Sidebar “This turn's choices” | After the answer, or opened manually | **Observed choices** from the just-finished answer with verbatim evidence and alternatives | Editing and sending a revision affects the next turn |
| Realtime confirmation (bottom right) | Before a high-risk tool executes | The pending operation and its risk | Decides immediately whether to allow, deny-replan or cancel this tool call |
| Sidebar “What to do next time” | Anytime | Rules / recent records | Rules are hard gates; records are audit history |

### Reminder modes

Reminder toasts appear only when the post-answer analysis finds choices worth confirming. Pure Q&A stays silent.

| Value | Behavior |
|---|---|
| `ask` | Default on first run; asks once and saves your choice. |
| `sidebar` | Sidebar only, no post-answer toast — quietest option. |
| `toast` | Post-answer toast only; sidebar remains available manually. |
| `both` | Post-answer toast plus sidebar. |

To stop per-turn toasts, choose **Sidebar only**, raise the minimum reminder importance, or use Execution mode.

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
- The explicit “Remember this choice” button and memory tab were removed from the primary UI to keep the product loop simple: review this turn's choices → pick alternatives → resend to AI → verify next turn. The host memory backend has been retired: `/memory` routes, auto-promotion and pre-step memory injection were removed; an old `memory.json` is left untouched and never read or written. Optimized pre-answer prediction (`previewEnabled`) is inference, not a fact; selecting a preview option only writes text into the note and still requires sending.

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

The npm package `@rainfun/dsh-decision` is published at **`2.12.3`** on npmjs, and the market index uses the npm source pinned to `2.12.3`. To publish a new version, bump `package.json`, rebuild the release, publish to npm with 2FA, update the version and publish timestamp in `market/index.json`, push, and update the GitHub Release asset.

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

- **192/192 tests pass**: unit, Host fake integration, 60 fixed regression scenarios, study analysis pipeline, card-quality report, reminder settings, governance policy, audit, hard budget, benchmark, and evidence navigation.
- **Real-model baseline**: `deepseek-v4-flash` via opendesign-go extracted 5 candidates, accepted 4 with valid evidence, and rejected 1 evidence mismatch; the modification verification returned `fulfilled: true`.
- **Release smoke**: install tarball into a fresh web profile, boot Web, check token login, page boot payload, client bundle, `/api/decision/health` 200, remove plugin, and clean the profile.
- **Market install**: npm package `@rainfun/dsh-decision 2.12.3` is published on npmjs; the DSH market index lists the npm source.

The real-model evaluation is in [`tools/real-model-eval.mjs`](tools/real-model-eval.mjs). It reads `OPENDESIGN_GO_API_KEY` from the environment and never stores credentials.

## Compatibility and Known Limits

- Built for DSH `0.3.0-rc.2+`; host contracts were inspected on the installed `0.3.0-rc.5`; re-check on newer DSH versions.
- Task intent is primarily semantic (decided by the same observer/preview model call); heuristic fallback may over- or under-classify when the model omits `taskIntent`. `workMode` can override exploration/execution. Mixed-request segment attribution is prompt-driven; deterministic filtering cannot always tell which segment a polluted card came from.
- Preflight is an explicit-click flow, not automatic interception of every send.
- Realtime checkpoint delivery and deny-replan behavior are covered by Host integration tests; a recorded real-model desktop E2E for checkpoints and injected context is still pending. Observer↔tool correlation is inferred, not a host-native ID.
- Cost is an estimate only when per-million prices are configured.
- `maxCallsPerResponse` caps automatic observation; manual **Re-analyze** is not capped.
- The send-before preflight flow was manually tested in DSH Desktop; Host integration tests cover revision delivery and checkpoint resolution.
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
- [Known issues & status](docs/KNOWN-ISSUES.md)
- [Host compatibility matrix](docs/HOST-COMPATIBILITY.md)
- [Local product metrics](docs/METRICS.md)
- [DSH Desktop E2E checklist](docs/E2E-CHECKLIST.md)
- [Real-model E2E result](docs/E2E-RESULT-2.12.3.md)
- [Decision policy](docs/DECISION-POLICY.md)
- [Benchmark](docs/BENCHMARK.md)
- [User study](docs/USER-STUDY.md)
- [Changelog](CHANGELOG.md)


## Star History

<p align="center">
  <a href="https://star-history.com/#hccccc01333/dsh-decision&Date">
    <img src="https://api.star-history.com/svg?repos=hccccc01333/dsh-decision&type=Date" alt="DSH Decision Star History" width="88%">
  </a>
</p>

## Contributing & feedback

- Bugs, install issues or misclassified decisions: open an [Issue](https://github.com/hccccc01333/dsh-decision/issues) with the request type, whether it was pure Q&A, and the expected behavior.
- Improvements to README, docs or code: PRs are welcome. See [Development](#development) and [Verification](#verification) for the test commands.
- If it helps you discover requirements you had not thought about: leave a **Star** so more product and design people can find it.

## License

[MIT](LICENSE) © 2026 DSH Decision contributors
