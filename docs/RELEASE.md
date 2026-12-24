# DSH Decision 2.12.1 — Release Notes

## Artifact

- Tarball: `release/dsh-decision-2.12.1.tgz`
- Manifest: `release/release-manifest.json`
- Checksum: `release/SHA256SUMS.txt`
- DSH compatibility: `^0.3.0-rc.2`

## What's new in 2.12.1

- Realtime checkpoint default wait raised from 1500ms to **30000ms** (1000–120000ms); checkpoint UI poll reduced to **500ms**, eliminating the card-vs-timeout race seen in local data (112 created / 109 timed out under old default).
- Correlation tightened: requires argument-keyword evidence in decision text/options; category-only matches no longer attach unrelated cards; scoped npm package tokens supported; records inferred `strength/score/reason`.
- Configurable `checkpointCategories`: default high-risk four, optional write_files/edit_files/modify_files for broader realtime coverage.
- Revision verification strengthened with tool evidence: captures tool/call + tool/result success/failure and fs diff paths; records `verificationEvidence`; refuses `verified` when answer claims success but only failed tools ran.
- Legacy host memory backend retired: `/memory` GET/POST, auto-promotion, pre-step injection and `memoryInjection` removed; old `memory.json` untouched and unread.
- Semantic task intent handles negated clauses ("不要写代码"/"不是让你改 PRD") while preserving later actionable clauses in mixed requests; prompts updated; edge tests added.
- Host compatibility matrix checker `pnpm check:host-matrix` verifies `0.3.0-rc.2`–`0.3.0-rc.5` required API markers (all OK).
- Local-only metrics `pnpm metrics:local` + `docs/METRICS.md`; operator real desktop E2E checklist `docs/E2E-CHECKLIST.md` and exact mechanical blocker documented.
- Tests 189/189.

## Install

```powershell
$dsh = "$env:DSH_INSTALL_DIR\lib\bin.js"
node $dsh plugin --profile web add "D:\Projects\dsh-decision\release\dsh-decision-2.12.1.tgz"
node $dsh --profile web --no-open
```

## Uninstall

```powershell
node $dsh plugin --profile web remove @rainfun/dsh-decision
```

## Verify artifact

```powershell
node tools/release/verify-release.mjs
node tools/release-smoke.mjs
```

The smoke script creates its own `decision-release-*` profile, installs the
tarball, boots Web, checks token login, boot payload, client bundle, health
endpoint, kills only the child process, removes the plugin, and deletes the
profile it created.

## Test evidence

- `node --test test/*.test.mjs`: 189 tests, 144 pass, 0 fail.
- `test/scenarios.test.mjs`: 60 fixed regression scenarios.
- Real model baseline: opendesign-go `deepseek-v4-flash` — 1.1 extraction
  5 candidates/4 accepted/1 evidence rejected; 1.2 quality report keeps the
  same 0.8 evidence pass-rate baseline guard (not re-run without a provider key).
- Isolated Web boot: page 200, `__DSH_BOOT__` present,
  `@rainfun/dsh-decision/client.js` present, `/api/decision/health` 200.

## Known limitations

- Evidence is shown inside the card, not scrolled into the transcript.
- Manual analysis bypasses the per-response automatic call cap.
- Cost display is zero until per-million prices are configured.
- Real click-level E2E in the Electron desktop profile was not recorded.
