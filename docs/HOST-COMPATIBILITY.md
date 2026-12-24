# DSH Host Compatibility Matrix

Last verified: 2026-12-25 (from published npm packages, not from a local source checkout).

Run:

```powershell
node tools/verify-host-matrix.mjs
# or
pnpm run check:host-matrix
```

The checker downloads `@deepseek-ai/dsh-agent`, `dsh-tools`, `dsh-llm` and
`dsh-session` tarballs from npm for each version, extracts them into a temp
directory and searches shipped type/implementation files for the API markers
DSH Decision depends on:

- `dsh-agent`: `agent/pre-step`, `inject(UserMessage)`, `steer(UserMessage)`,
  `followup(UserMessage)`, `PreStepDecision`
- `dsh-tools`: `tools/pre-execute`, `PreToolDecision`, `ask` / `deny` decisions
- `dsh-llm`: `createUserMessage`, `UserMessage`
- `dsh-session`: `user/message` event

## API presence matrix

| DSH version | agent/pre-step + inject | tools/pre-execute + ask/deny | createUserMessage + user/message | Result |
|---|---|---|---|---|
| `0.3.0-rc.2` | yes | yes | yes | **OK** |
| `0.3.0-rc.3` | yes | yes | yes | **OK** |
| `0.3.0-rc.4` | yes | yes | yes | **OK** |
| `0.3.0-rc.5` | yes | yes | yes | **OK** |

## What this does and does not prove

**Proves**: the required host interfaces/markers exist in the published
`0.3.0-rc.2`–`0.3.0-rc.5` packages, and the checker fails if a future version
drops one of them. This is a fast compatibility smoke gate for CI.

**Does not prove**: behavioral equivalence, UI rendering differences, or that
every real-model execution path works identically across versions. Runtime
behavior is covered on rc.5 by 187 unit/Host-fake tests and release smoke; a
full real-model desktop E2E across each rc version is still pending (see
`KNOWN-ISSUES.md`).
