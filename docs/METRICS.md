# Local Product Metrics

DSH Decision ships a local-only metrics aggregator. It reads only
`<DSH_HOME>/decision/sessions/*.json` state files and never reads chat
transcripts or project source code.

```powershell
pnpm run metrics:local
# or JSON
node tools/local-metrics.mjs --json
# alternate state dir
node tools/local-metrics.mjs --state-dir "C:\path\to\.dsh\decision"
```

Reported metrics:

| Metric | Meaning |
|---|---|
| `sessions` / `analyzedAnswers` | analyzed decision-state sessions and completed observer analyses |
| `decisionsDetected` | unique implicit decisions detected (`decision.detected`) |
| `revisionsSubmitted` | user revision requests sent through `Agent.followup()` |
| `revisionsVerified` / `revisionsNotFollowed` | evidence-based verification outcomes |
| `verificationRate` | verified / (verified + not_followed) |
| `checkpointsCreated` / `checkpointsResolved` / `checkpointsTimedOut` | realtime checkpoint lifecycle |
| `checkpointAllow` / `checkpointAlternative` / `checkpointCancel` | user checkpoint choices |
| `preflightsCreated` / `preflightsSkipped` | explicit send-before preflight calls vs skipped explanations |
| `observerTokens` / `estimatedObserverCostUsd` | auxiliary observer/preflight token cost (configure per-million prices to estimate dollars) |

## Baseline observation from the operator's local state (2026-12-25)

Before the 30-second default fix, an initial local aggregate over existing
state files showed:

- `sessions`: 22
- `analyzedAnswers`: 85
- `decisionsDetected`: 120
- `revisionsSubmitted`: 0
- `checkpointsCreated`: 112
- `preflightsCreated`: 3
- `observerTokens`: 334,726
- `checkpointsResolved`: 0, `checkpointsTimedOut`: 109

The near-total checkpoint timeout rate is direct field evidence for the P0
"1500ms wait is too short / polling race" issue and is why the default was
raised to 30 seconds and the overlay polling interval reduced to 500ms.

This instrumentation measures usage and outcomes; it does **not** prove causal
benefit like reduced rework or better requirement discovery versus a control
group. Those require a longitudinal or participant study (see `USER-STUDY.md`).
Revision verification rate is evidence-based (visible output + tool/diff
evidence) and is not a guarantee of semantic code correctness.
