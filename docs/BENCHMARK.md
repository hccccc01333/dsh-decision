# Decision Benchmark Harness

`tools/decision-benchmark.mjs` is a standalone, zero-dependency ESM evaluator for the v1.4/v1.5 roadmap. It measures implicit-decision extraction and user-control proxies without calling a model, opening a socket or reading personal data. It is the deterministic evaluation layer that can be run before, or alongside, a real-model study.

## Run

From the repository root:

```bash
# Built-in synthetic reference candidates (18 decisions across 16 cases)
node tools/decision-benchmark.mjs

# Same run, print JSON, exit 1 if precision/recall/evidence < 0.8
node tools/decision-benchmark.mjs --check

# Evaluate your own extraction output
node tools/decision-benchmark.mjs --input path/to/candidates.json --check

# Read candidates from stdin
node tools/decision-benchmark.mjs --input - < candidates.json

# Override one or more minimum thresholds
node tools/decision-benchmark.mjs --check \
  --min-precision 0.85 --min-recall 0.80 --min-evidence 0.90 \
  --min-alternative 0.85 --min-revision 0.60

# Replay accepted output from an explicit file, or auto-discover the newest
# .tmp/*.json containing an "accepted" array
node tools/decision-benchmark.mjs --replay path/to/accepted.json
node tools/decision-benchmark.mjs --replay --check

# Use another fixture
node tools/decision-benchmark.mjs --fixture path/to/fixture.json --check
```

The process writes one JSON object to stdout. Diagnostics and usage errors go to stderr. Exit codes:

| Code | Meaning |
|---|---|
| `0` | Evaluation completed; `--check` (if present) passed |
| `1` | Evaluation completed and at least one requested threshold failed, including a required metric that is `null` |
| `2` | CLI usage, fixture, candidate input or replay input error |

`--help` prints usage text instead of JSON. Evaluation never writes a report to disk; redirect stdout yourself if a file is needed.

Default `--check` thresholds are:

| Metric | Minimum |
|---|---:|
| `decisionPrecision` | `0.8` |
| `decisionRecall` | `0.8` |
| `evidenceAccuracy` | `0.8` |

`--min-alternative` and `--min-revision` are optional additional checks. Thresholds must be in `[0, 1]`. Unknown metric names are rejected rather than silently ignored.

## Included fixture

`test/fixtures/decision-benchmark.json` contains 16 synthetic cases: eight Chinese and eight English, in the categories architecture, privacy, cost, product scope, travel, frontend, documentation, testing, agent control, API design, security UX, authentication, data modeling and analytics. There are 18 expected decisions; the two-decision cases are `zh-bookkeeping-app` and `en-approval`.

Each case has a user request, an agent output and expected implicit decisions. Every required evidence string is an exact substring of that case's `agentOutput`. Every expected default label and alternative count is satisfied by the included reference candidate. The reference candidates are deliberately synthetic and correct; they are a harness self-check, **not** a model baseline. Do not cite the reference run as evidence that a real extractor works.

The fixture also carries `sessions` and `revisions` telemetry solely to exercise the user-control metric wiring. Those numbers are authored for the fixture, not measured from people.

## Candidate input schema

The `--input` file is JSON. Preferred shape:

```json
{
  "cases": [
    {
      "id": "zh-deploy",
      "decisions": [
        {
          "title": "首版部署方式",
          "evidence": "首版先用 Docker Compose 单机部署",
          "mode": "single",
          "options": [
            { "label": "Docker Compose 单机", "isDefault": true },
            { "label": "托管 Kubernetes", "isDefault": false },
            { "label": "裸机 systemd", "isDefault": false }
          ]
        }
      ]
    }
  ]
}
```

Rules:

- Every fixture case is evaluated. A case omitted from the candidate file has zero candidates. Candidate ids must exist in the fixture and must not repeat; an unknown id is an error.
- `decisions` is an array. `candidates` is accepted as an alias for `decisions`.
- `options` is an array of `{label, isDefault}`. `mode` defaults to `single`; `multiple` is supported.
- Accepted-output records may instead use the flattened shape produced by `tools/real-model-eval.mjs`: `{title, evidence, defaultOptions: [string], alternatives: [string], mode}`. `defaultLabel` is also accepted in place of `defaultOptions`. Flattened records are normalized to the native option shape before checks.
- `evidence` may be a string or `{quote: string}`. `evidenceQuote` is accepted as another alias.
- Non-object entries still count as found candidates and are rejected with `INVALID_DECISION`.

A map keyed by case id also works:

```json
{
  "cases": {
    "zh-deploy": [ { "title": "首版部署方式", "evidence": "首版先用 Docker Compose 单机部署", "options": [] } ],
    "en-storage": []
  }
}
```

Telemetry is optional. If `sessions` is omitted, the fixture's `sessions` are used as the benchmark-level proxy baseline; if `revisions` is omitted, fixture revisions are used. Supply your own arrays to override them. If the fixture has no such arrays either, the metric is `null` with a reason in `nullReasons`.

## Fixture schema

Top-level object, `schemaVersion: 1`:

| Field | Type | Required | Meaning |
|---|---|---|---|
| `schemaVersion` | integer `1` | yes | Schema version |
| `name` | non-empty string | yes | Benchmark name copied into the report |
| `description` | string | no | Provenance or scope note |
| `cases` | non-empty array | yes | Synthetic tasks; included fixture uses 12–20 |
| `sessions` | array | no | User-control proxy telemetry |
| `revisions` | array | no | Revision-attempt telemetry |

Each case:

| Field | Type | Required | Meaning |
|---|---|---|---|
| `id` | unique non-empty string | yes | Case id used to join candidate decisions |
| `language` | non-empty string | yes | `zh`, `en`, etc. |
| `category` | string | no | Domain label copied into case details |
| `userRequest` | non-empty string | yes | Request sent to the agent |
| `agentOutput` | non-empty string | yes | Output the extractor saw; evidence is located here |
| `expected.decisions` | non-empty array | yes | Gold implicit decisions for this case |
| `candidates` | array | no | Built-in synthetic candidates used by default mode |

Each entry in `expected.decisions`:

| Field | Type | Required | Meaning |
|---|---|---|---|
| `title` | non-empty string | yes | Expected decision title |
| `titleAliases` | array of non-empty strings | no | Additional acceptable titles |
| `evidence` | non-empty string | yes | Required evidence substring; validator checks it is present in `agentOutput` |
| `alternativesCount` | integer ≥ 1 | yes | Minimum number of non-default options the card must expose |
| `defaultLabel` | non-empty string | yes | Exact expected default label after normalization |
| `constraints` | array of non-empty strings | no | Every string must occur somewhere in title, evidence or option labels |
| `prohibited` | array of non-empty strings | no | None may occur in title or option labels; evidence is not checked for prohibited strings because source prose may negate a concept |

`sessions` entries:

```json
{ "id": "s-zh-deploy", "caseId": "zh-deploy", "reminders": 1, "tokens": 1200, "taskSucceeded": true }
```

`reminders` and `tokens` are non-negative numbers; `taskSucceeded` is a boolean. Entries missing a field are excluded from only that field's denominator.

`revisions` entries support either an explicit boolean outcome or a text-verifiable visible-output check:

```json
{ "caseId": "zh-tests", "decisionTitle": "测试框架", "requestedLabel": "Vitest", "revisedOutput": "测试框架暂不调整，保持上一版方案。" }
```

Boolean forms: `fulfilled`, `succeeded` (checked in that order), then `success`. If no boolean is present, the attempt succeeds only when `revisedOutput` differs from the original case's `agentOutput` and contains `requestedLabel`. Both `revisedOutput` and `requestedLabel` are required for the text form. A fixture with neither form is invalid.

## Evaluation gate and metric definitions

Each raw candidate is normalized per case and receives:

- **Option-valid** when it has at least two non-empty, unique labels, a valid default shape for its mode, and at least one non-default alternative. `single` requires exactly one default; `multiple` requires at least one default.
- **Accepted** when it has a non-empty title, evidence of at least four characters located verbatim in that case's `agentOutput` after Unicode NFKC and whitespace normalization, and valid options. `errors` lists all failed checks.

A candidate **fully matches** an expected decision when it is accepted and all of the following hold:

1. Canonical title equals `title` or one of `titleAliases`.
2. Candidate evidence contains the expected required `evidence` substring, case-insensitively after NFKC and whitespace normalization.
3. Default labels include `defaultLabel`.
4. Number of non-default labels is at least `alternativesCount`.
5. Every `constraints` string occurs in the candidate card text: title, evidence and all option labels.
6. No `prohibited` string occurs in the candidate title or any option label.

Full matches are assigned one-to-one with maximum cardinality, so duplicate candidates cannot satisfy two expected decisions. Extra valid cards that match no expectation remain in the `found` denominator. Every metric below is micro-averaged over the selected cases, not an average of per-case ratios. Ratios are rounded to four decimal places.

| Metric | Formula | Meaning |
|---|---|---|
| `decisionPrecision` | fully matched expected decisions / all found candidate decisions | Fraction of emitted cards that are valid, complete matches; spurious, malformed, evidence-invalid and attribute-wrong cards lower it |
| `decisionRecall` | fully matched expected decisions / all expected decisions | Fraction of gold implicit decisions recovered with all attributes intact |
| `evidenceAccuracy` | accepted cards whose title matches at least one expected decision and whose evidence contains that expectation's required substring / all accepted cards | Quote quality among accepted cards; an accepted card with an unexpected title counts against this metric |
| `alternativeValidity` | option-valid cards / all found candidate decisions | Share of emitted cards exposing a valid default-plus-alternatives shape |
| `revisionSuccessRate` | fulfilled revision attempts / revision attempts | Share of requested revisions whose visible output check or explicit outcome succeeded |
| `interruptionCost` | sum of `reminders` / sessions with a finite `reminders` value | Proxy for reminders per measured session |
| `tokenOverhead` | sum of `tokens` / sessions with a finite `tokens` value | Proxy for average tokens per measured session |
| `taskSuccessRate` | sessions with `taskSucceeded: true` / sessions with a boolean `taskSucceeded` | Explicit outcome share |

All eight metric keys always exist in `metrics`. A zero denominator yields `null`, never `NaN` or `0`; the corresponding explanation is in `nullReasons`. The rule intentionally distinguishes "no candidates" (`decisionPrecision: null`) from "candidates, none matched" (`decisionPrecision: 0`). `--check` treats a required `null` as failure. A `null` optional revision metric also fails when `--min-revision` is supplied.

Normalization details:

- Title and option-label identity uses NFKC, lowercasing, then removal of whitespace, punctuation and symbols. `SQLite`, `SQLite.` and `S Q L i t e` therefore compare equal, but semantically different wording is not inferred.
- Evidence location and required-substring checks use NFKC and collapsed whitespace. Location is case-sensitive against the output; required-substring comparison is case-insensitive.
- `constraints` use case-insensitive substring matching. `prohibited` uses the same comparison on title and option labels only.
- `alternativesCount` is a minimum, not an exact count. `defaultLabel` is an exact label comparison after canonicalization, not a substring or semantic match.
- Title aliases are exact canonical titles. There is no fuzzy title matching or model-based judging.

## Report shape

The top-level JSON report contains:

| Field | Meaning |
|---|---|
| `schemaVersion` | Report schema version |
| `benchmark` | Fixture `name` |
| `mode` | `builtin-reference`, `candidate-file`, `stdin` or `replay` |
| `source` | Input provenance; no timestamps or random ids |
| `options` | `networkUsed: false`, `modelUsed: false`, `deterministic: true` |
| `caseCount`, `expectedCount`, `foundCount`, `acceptedCount`, `matchedExpectedCount` | Aggregate counts |
| `metrics` | The eight metrics above |
| `nullReasons` | One message per `null` metric |
| `metricUnits` | Units for `interruptionCost` and `tokenOverhead` |
| `telemetry` | Session/reminder/token/task sample counts |
| `revisionEvidence` | Attempt and fulfilled counts |
| `check` | Present only with `--check`: `{passed, thresholds, checks[]}` |
| `cases` | Per-case metrics, counts, expected-decision checks/failures and normalized candidate details |
| `revisions` | Per-attempt case, title, requested label and fulfilled outcome |

Per-case `cases[].expected[]` records the assigned `matchedCandidateIndex`, candidate indexes with matching titles, checks for title/evidence/default/alternatives/constraints/prohibited, and machine-readable `failures` such as `NO_ACCEPTED_TITLE_MATCH`, `EVIDENCE_REQUIREMENT_MISSED`, `DEFAULT_LABEL_MISMATCH`, `MISSING_CONSTRAINT` and `PROHIBITED_CONTENT_PRESENT`. Per-case `candidates[]` records accepted status, errors, labels, title/evidence matches and matched expected title. These details are intended for failure triage; do not tune only to fixture wording.

The same input produces byte-identical JSON on repeated runs. There are no timestamps, random ids, absolute paths for built-in/stdin modes, or environment-dependent branches.

## Replay mode

`--replay` reads accepted output from the existing evaluator format without invoking that evaluator:

```json
{
  "accepted": [
    {
      "title": "首版部署方式",
      "defaultOptions": ["Docker Compose 单机"],
      "alternatives": ["托管 Kubernetes", "裸机 systemd"],
      "evidence": "首版先用 Docker Compose 单机部署，把下一版的托管 Kubernetes 与裸机 systemd 列为备选。"
    }
  ],
  "usage": { "total_tokens": 4657 }
}
```

Behavior:

- Without a path, it scans the project's `.tmp/*.json` newest-first and selects the first JSON document with an `accepted` array. It never picks non-accepted smoke or UI dumps.
- Parsing accepts UTF-8 and Windows PowerShell UTF-16LE BOM files, and concatenated pretty-printed JSON documents (the form produced when real-model evaluator stdout was redirected to one file).
- A card carrying `caseId` (or `case_id` / `benchmarkCaseId`) goes to that case. An unlabelled card is attached to the first fixture case whose `agentOutput` contains its evidence quote. If no accepted card maps to any fixture output, replay fails with exit code 2 instead of fabricating a score.
- Unlabelled replay evaluates only the fixture cases referenced by mapped cards; this is why the existing `.tmp/real-eval-1.1.json` sample replays against the one `zh-bookkeeping-app` case it came from. Out-of-scope fixture cases do not dilute recall.
- An accepted-list document can be followed by a `verificationCall` or `verifications` document. Each verification becomes a revision attempt; `fulfilled: true` is success.
- `usage.total_tokens` on the accepted document is used as the `tokenOverhead` proxy for the replay run. Replay has no session reminder counts or task outcome flags, so `interruptionCost` and `taskSuccessRate` are `null` with reasons unless those are supplied separately through normal candidate input. Replay does not inherit fixture telemetry.
- Replay is read-only. It does not modify `.tmp`, completed tool actions, the Decision store or the session.

The included fixture intentionally includes the extraction sample used by `tools/real-model-eval.mjs`, so the pre-existing `.tmp/real-eval-1.1.json` (UTF-16LE, two concatenated JSON objects) can be replayed as an integration check. On that file the replay produces precision `0.5`, recall `1`, evidence accuracy `0.5` and alternative validity `1`: four accepted cards map to the case, two are expected, and two are extra valid cards with no matching expectation. Do not treat those historical numbers as a new model evaluation.

## Limits

- This is a deterministic synthetic benchmark, not a substitute for real-model evaluation. Perfect reference scores only prove the fixture, matcher and metric code agree; they say nothing about extraction quality on real conversations.
- The fixture is intentionally small: 16 cases and 18 expected decisions, with two decisions in only two cases. Domain, language, phrasing and formatting coverage are limited. Add cases in a new fixture rather than editing expectations to fit one model's output.
- Expected titles, labels and required evidence substrings are authored by hand. Legitimate paraphrase that changes a canonical title or label is scored as a miss. Title aliases can capture known variants; they are not open-ended semantics.
- Evidence is checked by normalized substring only. A quote can be genuine and still be a poor justification; the harness does not judge explanatory quality or whether an implied choice matters to the user.
- `prohibited` only inspects title and option labels, not evidence or rationale. A forbidden concept that is merely mentioned in quoted output is not penalized.
- `interruptionCost`, `tokenOverhead`, `taskSuccessRate` and `revisionSuccessRate` are proxy or aggregate measures. They do not establish causality, user satisfaction, real interruption burden, cost savings or revision quality. The included session and revision values are synthetic.
- Missing telemetry yields `null`, not an estimate. Supplying fabricated or assumed values would undermine any conclusion drawn from these proxies.
- Replay depends on evidence text matching a fixture output. It cannot score arbitrary historical outputs without a corresponding request/output fixture, and it cannot recover reminder counts or task success that were never recorded.
- The harness has no model judge, network access, storage writes, dependency installation or host API dependency. It is a tool in `tools/`; `package.json` is intentionally unchanged, so invoke it with `node` as shown rather than through an npm script.
