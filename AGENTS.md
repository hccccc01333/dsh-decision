# DSH Decision Development Rules

## Project Scope

This project is a native DSH plugin.

Do not build:
- A standalone agent runtime.
- A separate backend server.
- A vector database.
- A knowledge graph platform.
- An independent execution engine.
- A model training pipeline.

## Implementation

1. Reuse existing DSH capabilities whenever possible.
2. Verify host APIs before implementing adapters.
3. Never invent unsupported host interfaces.
4. Keep decision analysis asynchronous.
5. Allow zero valid decisions.
6. Every displayed decision requires evidence.
7. Preserve user-confirmed selections.
8. Never overwrite active user edits.
9. Prevent recursive observer calls.
10. Isolate sessions and generation versions.
11. Never report mock behavior as real integration.
12. Never replay completed tool actions automatically.
13. The only user message submitted by revision MUST be a normal user-role message delivered through `Agent.followup()`, never a new Agent.
14. Do not store full transcripts or project source in the Decision state directory.
15. A pending revision is not "verified" until a later visible output confirms it.

## Development Workflow

Implement tasks in roadmap order.

Each task must include:
- Actual implementation.
- Relevant tests.
- Verification results.
- Known limitations.

Do not mark a version complete until its acceptance criteria have been satisfied.

## Host Facts (DSH 0.3.0-rc.2)

- Host plugin: ESM module exporting `name`, `inject`, `apply(ctx, config)`.
- Required injection: `llm`, `sessions`, `agents`. `connection` is optional and read with `ctx.get('connection')`, because Headless profile has no `connection` service.
- Session feed: `ctx.on('session/event', (session, event) => ...)`.
- Live stream: `ctx.on('agent/assistant-stream', ({ agent, frame }) => ...)`.
- Visible plan: session event `todo/write`, whole-list `{ todos: [{ content, status }] }`.
- Auxiliary model: `ctx.llm.stream(...)`.
- Revision delivery: `ctx.agents.get(sessionId).followup(UserMessage)`.
- Browser route: `connection.fetch.register(...)`.
- Right sidebar type: `ctx.sidebarRightTabs.register(...)`.
- Right sidebar body: slot `sidebar.right.pane.tab`, key equals the registered `id`.
- Client module format: `window.__ModuleLoader__.load({ id, factory(require) {...} })`, returning `{ inject, apply }`.
