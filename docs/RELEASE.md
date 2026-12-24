# DSH Decision 2.6.0 — Release Notes

## Artifact

- Tarball: `release/dsh-decision-2.6.0.tgz`
- Manifest: `release/release-manifest.json`
- Checksum: `release/SHA256SUMS.txt`
- DSH compatibility: `^0.3.0-rc.2`

## What's new in 2.6.0

- Precision visual pass: colored importance ring + larger titles + framed quote block + option cards + button-styled actions on every decision card.
- Impact view: gradient goal card, dashed connector rail, numbered medallions, highlighted choice pills, dashed relationship boxes, conflict/replan cards.
- Rules wizard: 3 boxed step cards, larger text, boxed segmented controls, color-coded summary rows.
- Remembered choices: accent-colored cards, visual memory rules box, delete buttons; recent records: vertical rail + colored dots + timestamps on top.
- Sidebar now explains revision timing: current cards describe choices already in the answer; edits stay drafts until sent; sending applies to the next turn and cannot rewind completed actions.
- Underlying 2.0 capabilities remain: Decision Graph, Drift, Memory, Gate, Preview, Adaptive Intervention, policy contract, hard budgets and deterministic benchmark.

## Install

```powershell
$dsh = "$env:DSH_INSTALL_DIR\lib\bin.js"
node $dsh plugin --profile web add "D:\Projects\dsh-decision\release\dsh-decision-2.6.0.tgz"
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

- `node --test test/*.test.mjs`: 154 tests, 144 pass, 0 fail.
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
