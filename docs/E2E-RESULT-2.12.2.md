# Real-Model DSH E2E Result — 2026-12-25

This run used a **real DSH host/client instance** from a fully isolated temporary
`DSH_HOME`, a disposable workspace and a real provider model
(`opendesign-go / deepseek-v4.1-flash-eco-1214`, Max). The operator's live
Desktop profile/session was not driven. UI was driven through Chromium CDP
against the actual DSH web client bundle; screenshots are in `docs/e2e-evidence/`.

## Environment

- Isolated DSH home: `D:\Projects\dsh-decision\.tmp\e2e-home` (credentials copied silently from operator home; never printed or committed)
- Isolated plugin state: `<temp home>/decision` via `DECISION_STATE_DIR`
- Isolated workspace: `D:\Projects\dsh-decision\.tmp\e2e-workspace` (fixture manifest + README)
- Isolated profile: `e2e` (default web profile + plugin `@rainfun/dsh-decision` linked from this repo)
- Real model route: `opendesign-go / deepseek-v4.1-flash-eco-1214`, reasoning Max
- Browser: headless Edge 159 controlled via CDP

## A. Send-before preflight — PASS

Prompt typed but not sent:

> 帮我设计一个在线教育产品，目标用户、商业模式和产品形态还没定，请先给出方案定位和目标用户。

Clicked composer `✦ 预检`. The real model returned **3 predicted decisions**:
首批目标用户 / 核心价值与定位 / 核心产品形态. Selected non-default options:

- 大学生与考研考证人群
- 效率提分：短期考试或证书通过
- 直播小班/训练营（真人督学）

Clicked `把选择写进输入框`: composer draft visibly contained
`【发送前预检选好的要求】` with the three selected requirements. Nothing was
auto-sent. Screenshot: `01-preflight-predicted.png`, `02-draft-with-selected-requirements.png`.

**Bug found during first attempt**: on a fresh session before any first message,
preflight returned `没有可用的模型路由` because `resolveRoute` only checked plugin
settings and session requestHeader. Fixed by falling back to the host
`agentDefaultModel.currentSelection()`.

## B. Post-answer review → revision → verification — PASS

Sent the prefilled draft. Real model answered in ~86s with a complete
positioning proposal. Completion observer detected **3 evidence-backed observed
decisions** (首批用户主攻方向 79.0 / 效果验收与承诺口径 77.8 / 首发品类与营期限定 74.3).
Screenshot: `03-observed-decisions-sidebar.png`, `04-decision-cards-real.png`.

Changed first decision from default `考研冲刺为主锚点+考证作规模入口` to
`先主攻校园考证人群`, clicked `发送修改给 AI`:

- state became `applied`, `pendingRevision` present, `revisionHistory=1`;
- one normal user-role follow-up was sent (no completed tools replayed);
- next real-model output rewrote 首批主攻 to 校园高频考证型 and demoted 考研冲刺 to 后续扩展.

Observer verification result:

```json
{
  "id": "d_my2h17hd_1",
  "title": "首批用户主攻方向",
  "status": "verified",
  "reason": "输出把“首批主攻”改为校园高频考证型，考研冲刺降为“后续扩展”，并同步改写结尾总结句。",
  "verificationEvidence": {
    "basis": "visible_output_only",
    "toolCalls": 0,
    "successfulTools": 0,
    "failedTools": 0,
    "changedPaths": []
  }
}
```

Audit showed `revision.submitted` → `decision.verified` → `analysis.completed`.

## C. Realtime checkpoint + rejection/replan — PASS after fixes

Prompt in fixture workspace:

> 请直接修改当前项目根目录的 `package` manifest，把 name 字段改为 dsh-decision-e2e-renamed。只改这一个字段，改完告诉我 diff。

### First run found real bugs

1. The first gate triggered on tool **`read`** because the fixture manifest
   filename matched the `architecture_change` regex — reading config was
   misclassified as changing it. Fixed: read-only tools / shell read commands
   no longer trigger `architecture_change`; reading the dot-env secrets file
   remains `expose_credentials`.
2. A second bug was found while writing this report: writing a Markdown document
   that merely *mentions* a config filename was treated as an architecture
   change. Fixed: `architecture_change` now checks the mutation target path or
   shell command target, not arbitrary file content.
3. After rejecting the gate, the real model retried with another tool. A second
   checkpoint timed out at 30s and host approval let `edit` run, modifying the
   fixture. Fixed: turn-scoped sticky checkpoint rejection for the same category
   (subsequent retries are denied immediately, no new prompt/timeout) and default
   timeout action changed to `deny`.

### Verification run after fixes

- read tool passed without checkpoint;
- mutating `pwsh` tool produced `实时确认：改项目结构或构建配置`;
- card stayed open through 6 consecutive seconds (30s default not timing out early);
- clicked `不采用这个方案，让 AI 重新规划`;
- audit: one `checkpoint.created` + `checkpoint.resolved(status=reject)`;
- fixture manifest name remained `dsh-decision-e2e-fixture` (operation not executed);
- real model completed the turn with a replan/explanation; no second checkpoint or timeout occurred.

Screenshot: `05-realtime-checkpoint.png`.

## Not covered in this run

- Real Electron window chrome (the same DSH web client bundle was driven via CDP in an isolated profile; plugin UI/host/model path is real).
- Successful `allow` path of realtime checkpoint (covered by Host tests; not clicked in real run).
- Successful file-diff revision verification path (real run verified a document-text revision with `visible_output_only`; fs diff path is covered by Host test).
- Human comparative benefit study (return-work reduction etc.).
