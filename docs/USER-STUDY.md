# Comparative User Study — Harness & Protocol

## Why

Priori reports a within-subject study (N=160) comparing plain chat with two
sidebar variants: read-only review and actionable alternatives. It found higher
perceived control/contestability without higher self-reported effort, and a
clear preference for the actionable sidebar.

DSH Decision now ships a local harness for the same comparison, adapted to a
mock coding/planning task. **No human participants have been collected yet.**
The checked-in demo dataset is synthetic and is only used to validate the
analysis pipeline.

## Hypotheses

- H1: actionable > review > plain for perceived control.
- H2: actionable > review > plain for perceived ease of contesting defaults.
- H3: actionable does not increase self-reported mental effort by more than a
  small margin vs plain.
- H4: participants prefer actionable for future use.

## Design

- Within-subject: every participant sees all three conditions.
- Order counterbalanced by participant id across six permutations.
- Mock task: "个人记账 APP 第一版方案" with three decision cards.
- Conditions:
  1. `plain`: conversation only.
  2. `review`: conversation + read-only sidebar (options visible, disabled).
  3. `actionable`: conversation + editable sidebar + apply button.
- Measures after each condition: control, contestability, effort, satisfaction
  (1–7), time-on-task, click count, applied count, optional comment.
- Final: best / worst condition preference.

Target sample: 96–160 participants if recruiting; for an internal pilot, 12–24.
Do not interpret underpowered pilots as confirmatory evidence.

## Run

Open `tools/study/study.html` directly in a browser, or serve the repo root:

```powershell
cd D:\Projects\dsh-decision
python -m http.server 8765
# then open http://127.0.0.1:8765/tools/study/study.html
```

Each participant exports `P001-study.json`. Combine exports into:

```json
{
  "schemaVersion": 1,
  "participants": [
    { "participantId": "P001", "order": ["plain", "review", "actionable"], "results": { "plain": {}, "review": {}, "actionable": {} }, "preference": {} }
  ]
}
```

Or pass a single exported participant file; the analyzer wraps it automatically.

## Analyze

```powershell
node tools/study/analyze-study.mjs path\to\combined.json
node tools/study/analyze-study.mjs        # synthetic demo
```

The analyzer prints per-condition means, paired differences vs plain, 95% CI,
Cohen's dz, and preference shares. CI uses a normal/t critical approximation.

## Synthetic dry run

```powershell
node tools/study/make-demo.mjs
node tools/study/analyze-study.mjs
```

`tools/study/demo-studies.json` is clearly labelled `synthetic: true`.
It validates the pipeline only — **not human evidence** and must not be cited
as a study result.

## Current status

| Item | Status |
|---|---|
| Study protocol | Ready |
| Local runnable harness | Ready (`tools/study/study.html`) |
| Export schema | Ready |
| Statistical analyzer | Ready |
| Synthetic pipeline test | Passing |
| Human participant recruitment | Not started |
| IRB / consent | Template only; obtain local approval before recruitment |

## Limitations

- Mock task, not a live model. The harness measures interface perception, not
  task accuracy or model quality.
- 1–7 single-item scales are lightweight; a real study should use validated
  instruments and preregister hypotheses.
- The analyzer is intentionally dependency-free and uses approximate CIs.
