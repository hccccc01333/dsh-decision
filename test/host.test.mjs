import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { apply, inject, name } from '../src/host/index.js'

const wait = (ms = 80) => new Promise(resolve => setTimeout(resolve, ms))

function makeHarness(stateDir, observerReplies, extraConfig = {}) {
  const listeners = new Map()
  const routes = new Map()
  const cleanups = []
  let replyIndex = 0
  const messages = []
  const prompts = []

  const session = {
    id: 's1',
    requestHeader: () => ({ config: { provider: 'provider-a', model: 'model-a' } }),
    deriveMessages: () => [],
    snapshotEvents: () => [],
  }
  const agent = {
    session,
    followup(message) {
      messages.push(message)
    },
  }
  const llm = {
    listProviders: () => [{ id: 'provider-a' }],
    stream(options) {
      prompts.push(options)
      const reply = observerReplies[Math.min(replyIndex, observerReplies.length - 1)]
      replyIndex += 1
      return (async function* generate() {
        yield { type: 'block-start', index: 0, blockType: 'text' }
        yield { type: 'text-delta', index: 0, text: reply }
        yield { type: 'block-end', index: 0, block: { type: 'text', text: reply } }
        yield { type: 'finish', reason: { kind: 'stop' } }
      })()
    },
  }
  const connection = {
    fetch: {
      register(route) {
        routes.set(route.path, route)
        return async () => {}
      },
    },
  }
  const ctx = {
    llm,
    sessions: {
      get: id => (id === 's1' ? session : undefined),
      list: () => [session],
    },
    agents: {
      get: id => (id === 's1' ? agent : undefined),
    },
    get(service) {
      return service === 'connection' ? connection : undefined
    },
    on(event, callback) {
      if (!listeners.has(event)) listeners.set(event, new Set())
      listeners.get(event).add(callback)
      return () => listeners.get(event).delete(callback)
    },
    effect(callback) {
      const disposer = callback()
      if (typeof disposer === 'function') cleanups.push(disposer)
      return () => {}
    },
  }

  apply(ctx, { stateDir, debounceMs: 0, maxVisibleDecisions: 5, ...extraConfig })

  const fire = (name, ...args) => {
    for (const callback of listeners.get(name) || []) callback(...args)
  }

  const emit = event => {
    fire('session/event', session, event)
  }

  const call = async (suffix, options = {}) => {
    const route = routes.get(`/api/decision${suffix}`)
    assert.ok(route, `route ${suffix} registered`)
    const method = options.method || (options.body ? 'POST' : 'GET')
    assert.ok(
      Array.isArray(route.methods) && route.methods.includes(method),
      `route ${suffix} accepts ${method} (registered: ${(route.methods || []).join(', ') || 'none'})`,
    )
    const query = options.query ? `?${new URLSearchParams(options.query)}` : ''
    const request = new Request(`http://localhost/api/decision${suffix}${query}`, {
      method,
      headers: options.body ? { 'content-type': 'application/json' } : {},
      body: options.body ? JSON.stringify(options.body) : undefined,
    })
    return route.fetch(request)
  }

  return { ctx, listeners, routes, routeDefs: routes, cleanups, session, messages, prompts, emit, fire, call }
}

const firstReply = JSON.stringify({
  decisions: [{
    title: '数据存储',
    dimension: 'practical',
    mode: 'single',
    explanation: '决定数据落在本地还是云端。',
    options: [
      { label: '云端数据库', isDefault: true, description: '同步方便' },
      { label: 'SQLite 本地存储', isDefault: false, description: '离线可用' },
    ],
    evidenceQuote: '数据先放云端数据库',
    scores: { impact: 88, autonomy: 92, revisionCost: 76, uncertainty: 55 },
    confidence: 0.9,
  }],
  verifications: [],
})

test('host observes output, applies a sidebar change, and verifies the next turn', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-decision-host-'))
  const replies = [firstReply, '{"decisions":[],"verifications":[]}']
  const harness = makeHarness(dir, replies)
  try {
    assert.equal(name, 'dsh-decision')
    assert.deepEqual(inject, ['llm', 'sessions', 'agents'])

    harness.emit({ seq: 1, type: 'turn/start', data: { turn: 1 } })
    harness.emit({
      seq: 2,
      type: 'user/message',
      surfaceOp: 'append',
      data: { role: 'user', content: [{ type: 'text', text: '帮我做一个个人记账 APP。' }], source: { kind: 'user' } },
    })
    harness.emit({
      seq: 3,
      type: 'assistant/message',
      surfaceOp: 'append',
      data: {
        turn: 1,
        step: 1,
        message: {
          id: 'a1',
          role: 'assistant',
          content: [{ type: 'text', text: '我会使用 React，数据先放云端数据库。' }],
        },
      },
    })
    harness.emit({ seq: 4, type: 'turn/end', data: { turn: 1, reason: { kind: 'done' } } })
    await wait()

    let response = await harness.call('/session', { query: { sessionId: 's1' } })
    let payload = await response.json()
    assert.equal(payload.ok, true)
    assert.equal(payload.state.decisions.length, 1)
    assert.equal(payload.state.decisions[0].title, '数据存储')
    const decision = payload.state.decisions[0]

    response = await harness.call('/apply', {
      body: {
        sessionId: 's1',
        selections: [{ decisionId: decision.id, optionIds: ['o2'] }],
      },
    })
    payload = await response.json()
    assert.equal(payload.ok, true)
    assert.equal(payload.state.pendingRevision.changeCount, 1)
    assert.equal(payload.state.personalization.totalEdits, 1)
    assert.match(payload.state.personalization.summary, /实际执行|风格|价值|依据/)
    assert.equal(harness.messages.length, 1)
    const revisionText = harness.messages[0].content[0].text
    assert.equal(harness.messages[0].role, 'user')
    assert.match(revisionText, /数据存储/)
    assert.match(revisionText, /SQLite 本地存储/)
    assert.match(revisionText, /这是一次局部修订，不是整段重写/)
    assert.match(revisionText, /不重复执行已经完成且不受影响的操作/)

    replies[1] = JSON.stringify({
      decisions: [],
      verifications: [{ decisionId: decision.id, fulfilled: true, reason: '新输出已改用 SQLite。' }],
    })
    harness.emit({ seq: 5, type: 'turn/start', data: { turn: 2 } })
    harness.emit({
      seq: 6,
      type: 'assistant/message',
      surfaceOp: 'append',
      data: {
        turn: 2,
        step: 1,
        message: {
          id: 'a2',
          role: 'assistant',
          content: [{ type: 'text', text: '已改用 SQLite 本地存储，并保留原有记账目标。' }],
        },
      },
    })
    harness.emit({ seq: 7, type: 'turn/end', data: { turn: 2, reason: { kind: 'done' } } })
    await wait()

    response = await harness.call('/session', { query: { sessionId: 's1' } })
    payload = await response.json()
    assert.equal(payload.state.pendingRevision, null)
    assert.equal(payload.state.decisions.length, 0)
    assert.equal(payload.state.history.at(-1).status, 'verified')
    assert.equal(payload.state.history.at(-1).id, decision.id)
  } finally {
    for (const dispose of harness.cleanups) dispose()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('apply with no real selection refuses instead of inventing a change set', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-decision-host-'))
  const harness = makeHarness(dir, [firstReply])
  try {
    const response = await harness.call('/apply', {
      body: { sessionId: 's1', selections: [{ decisionId: 'd1', optionIds: ['o2'] }] },
    })
    const payload = await response.json()
    assert.equal(payload.ok, false)
    assert.equal(payload.error.code, 'NO_CHANGES')
  } finally {
    for (const dispose of harness.cleanups) dispose()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('settings route persists reminder mode and rejects unknown fields', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-decision-host-'))
  const harness = makeHarness(dir, [firstReply])
  try {
    const response = await harness.call('/settings', {
      body: {
        reminderMode: 'both',
        reminderMinPriority: 72,
        autoOpenSidebar: true,
        unknownField: 'ignored',
      },
    })
    const payload = await response.json()
    assert.equal(payload.ok, true)
    assert.equal(payload.settings.reminderMode, 'both')
    assert.equal(payload.settings.reminderMinPriority, 72)
    assert.equal(payload.settings.autoOpenSidebar, true)
    assert.equal(payload.settings.unknownField, undefined)
  } finally {
    for (const dispose of harness.cleanups) dispose()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('extra note alone can be submitted when the sidebar has no matching card', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-decision-host-'))
  const harness = makeHarness(dir, [firstReply])
  try {
    harness.emit({ seq: 1, type: 'turn/start', data: { turn: 1 } })
    harness.emit({
      seq: 2, type: 'user/message', surfaceOp: 'append',
      data: { role: 'user', content: [{ type: 'text', text: '帮我做一个个人记账 APP。' }], source: { kind: 'user' } },
    })
    harness.emit({
      seq: 3, type: 'assistant/message', surfaceOp: 'append',
      data: {
        turn: 1, step: 1,
        message: { id: 'a1', role: 'assistant', content: [{ type: 'text', text: '我会使用 React，数据先放云端数据库。' }] },
      },
    })
    harness.emit({ seq: 4, type: 'turn/end', data: { turn: 1, reason: { kind: 'done' } } })
    await wait()
    const response = await harness.call('/apply', {
      body: { sessionId: 's1', selections: [], extraNote: '还有一个侧栏没列出的要求：必须支持导出 Excel。' },
    })
    const payload = await response.json()
    assert.equal(payload.ok, true)
    assert.equal(payload.state.pendingRevision.changeCount, 0)
    assert.match(payload.state.pendingRevision.extraNote, /导出 Excel/)
    assert.equal(harness.messages.length, 1)
    assert.match(harness.messages[0].content[0].text, /侧栏没有列出的要求/)
    assert.match(harness.messages[0].content[0].text, /导出 Excel/)
  } finally {
    for (const dispose of harness.cleanups) dispose()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('adaptive stream analysis runs before completion and final output replaces it', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-decision-host-'))
  const harness = makeHarness(dir, [firstReply, firstReply], {
    analysisMode: 'adaptive',
    minNewCharacters: 8,
    maxCallsPerResponse: 3,
  })
  try {
    harness.emit({ seq: 1, type: 'turn/start', data: { turn: 1 } })
    harness.emit({
      seq: 2,
      type: 'user/message',
      surfaceOp: 'append',
      data: { role: 'user', content: [{ type: 'text', text: '帮我做一个个人记账 APP。' }], source: { kind: 'user' } },
    })
    harness.fire('agent/assistant-stream', {
      agent: { session: harness.session },
      frame: { type: 'start', attemptId: 'a1', revision: 1, turn: 1, step: 1 },
    })
    harness.fire('agent/assistant-stream', {
      agent: { session: harness.session },
      frame: {
        type: 'chunk',
        attemptId: 'a1',
        revision: 1,
        index: 0,
        chunk: { type: 'text-delta', index: 0, text: '我会先做最小可用版本，数据先放云端数据库。' },
      },
    })
    await wait(120)
    let response = await harness.call('/session', { query: { sessionId: 's1' } })
    let payload = await response.json()
    assert.equal(payload.state.analysis.source, 'stream')
    assert.equal(payload.state.status, 'analyzing')
    assert.equal(payload.state.decisions.length, 1)
    assert.equal(payload.state.usage.calls, 1)

    harness.fire('agent/assistant-stream', {
      agent: { session: harness.session },
      frame: { type: 'end', attemptId: 'a1', revision: 1, index: 1, outcome: { kind: 'committed', eventType: 'assistant/message', seq: 4 } },
    })
    await wait(20)
    harness.emit({
      seq: 3,
      type: 'assistant/message',
      surfaceOp: 'append',
      data: {
        turn: 1,
        step: 1,
        message: {
          id: 'a_final',
          role: 'assistant',
          content: [{ type: 'text', text: '我会先做最小可用版本，前端用 React，数据先放云端数据库。' }],
        },
      },
    })
    harness.emit({ seq: 4, type: 'turn/end', data: { turn: 1, reason: { kind: 'done' } } })
    await wait(120)
    response = await harness.call('/session', { query: { sessionId: 's1' } })
    payload = await response.json()
    assert.equal(payload.state.analysis.source, 'completion')
    assert.equal(payload.state.status, 'completed')
    assert.equal(payload.state.decisions.length, 1)
    assert.equal(payload.state.usage.calls, 2)
    assert.equal(payload.state.budget.callsThisTurn, 2)
  } finally {
    for (const dispose of harness.cleanups) dispose()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('visible todo plan triggers a plan-scoped observation', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-decision-host-'))
  const planReply = JSON.stringify({
    decisions: [{
      title: '首版范围',
      dimension: 'value',
      mode: 'single',
      explanation: '计划把预算管理放到后面。',
      options: [
        { label: '首版不做预算管理', isDefault: true },
        { label: '首版包含预算管理', isDefault: false },
      ],
      evidenceQuote: '[待办] 写一个记账页面',
      scores: { impact: 80, autonomy: 75, revisionCost: 60, uncertainty: 55 },
    }],
    verifications: [],
  })
  const harness = makeHarness(dir, [planReply], {
    analysisMode: 'adaptive',
    minNewCharacters: 800,
    maxCallsPerResponse: 3,
  })
  try {
    harness.emit({ seq: 1, type: 'turn/start', data: { turn: 1 } })
    harness.emit({
      seq: 2,
      type: 'user/message',
      surfaceOp: 'append',
      data: { role: 'user', content: [{ type: 'text', text: '帮我做一个个人记账 APP。' }], source: { kind: 'user' } },
    })
    harness.emit({
      seq: 3,
      type: 'todo/write',
      data: { todos: [{ content: '写一个记账页面', status: 'pending' }, { content: '补预算管理', status: 'pending' }] },
    })
    await wait(120)
    const response = await harness.call('/session', { query: { sessionId: 's1' } })
    const payload = await response.json()
    assert.equal(payload.state.analysis.source, 'plan')
    assert.equal(payload.state.analysis.provisional, true)
    assert.equal(payload.state.decisions.length, 1)
    assert.equal(payload.state.decisions[0].title, '首版范围')
    assert.match(payload.state.decisions[0].evidence.messageId, /^plan:/)
  } finally {
    for (const dispose of harness.cleanups) dispose()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('workspace decision policy annotates decisions and writes policy audit', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-decision-host-'))
  const workspace = path.join(dir, 'workspace')
  fs.mkdirSync(workspace, { recursive: true })
  fs.writeFileSync(path.join(workspace, '.dsh-decision.policy.yml'), [
    'decision_policy:',
    '  id: project-rules',
    '  prohibited:',
    '    - architecture_change',
    '  require_approval:',
    '    - new_dependency',
    '',
  ].join('\n'), 'utf8')
  const reply = JSON.stringify({
    decisions: [{
      title: '技术架构',
      dimension: 'practical',
      kind: 'architecture_change',
      mode: 'single',
      explanation: '决定前端实现方式。',
      options: [
        { label: 'React Web', isDefault: true },
        { label: 'Vue Web', isDefault: false },
      ],
      evidenceQuote: '数据先放云端数据库',
      scores: { impact: 85, autonomy: 90, revisionCost: 70, uncertainty: 50 },
    }],
    verifications: [],
  })
  const harness = makeHarness(dir, [reply])
  harness.session.header = { cwd: workspace }
  try {
    harness.emit({ seq: 1, type: 'turn/start', data: { turn: 1 } })
    harness.emit({
      seq: 2, type: 'user/message', surfaceOp: 'append',
      data: { role: 'user', content: [{ type: 'text', text: '帮我做一个个人记账 APP。' }], source: { kind: 'user' } },
    })
    harness.emit({
      seq: 3, type: 'assistant/message', surfaceOp: 'append',
      data: {
        turn: 1, step: 1,
        message: { id: 'a1', role: 'assistant', content: [{ type: 'text', text: '数据先放云端数据库，后面再考虑本地化和跨平台方案。' }] },
      },
    })
    harness.emit({ seq: 4, type: 'turn/end', data: { turn: 1, reason: { kind: 'done' } } })
    await wait(120)
    const response = await harness.call('/session', { query: { sessionId: 's1' } })
    const payload = await response.json()
    assert.equal(payload.state.decisions[0].policyAction, 'block')
    assert.ok(payload.state.decisions[0].policyReasons.includes('prohibited:architecture_change'))
    assert.equal(typeof payload.state.decisions[0].intervention?.utility, 'number')
    assert.ok(['allow', 'remind', 'require_approval', 'block'].includes(payload.state.decisions[0].intervention?.action))
    assert.equal(payload.state.policy.policyId, 'project-rules')
    assert.ok(payload.state.audit.some(entry => entry.event === 'policy.evaluated' && entry.status === 'block'))
    assert.ok(payload.state.graph.nodes.some(node => node.type === 'decision'))
    assert.ok(payload.state.graphSummary.edges >= 1)
    assert.ok(payload.state.drift.some(item => item.kind === 'policy_violation'))
  } finally {
    for (const dispose of harness.cleanups) dispose()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('previewEnabled predicts decisions before the assistant answers', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-decision-host-'))
  const previewReply = JSON.stringify({
    decisions: [{
      title: '数据存储',
      dimension: 'practical',
      kind: 'data_storage',
      mode: 'single',
      justification: '我倾向 SQLite，因为你要离线使用。',
      options: [
        { label: 'SQLite 本地存储', isDefault: true },
        { label: '云端账号同步', isDefault: false },
      ],
      scores: { impact: 80, autonomy: 80, revisionCost: 70, uncertainty: 60 },
      confidence: 0.7,
    }],
  })
  const harness = makeHarness(dir, [previewReply], { previewEnabled: true })
  try {
    harness.emit({ seq: 1, type: 'turn/start', data: { turn: 1 } })
    harness.emit({
      seq: 2, type: 'user/message', surfaceOp: 'append',
      data: { role: 'user', content: [{ type: 'text', text: '帮我做一个离线优先的个人记账 APP。' }], source: { kind: 'user' } },
    })
    await wait(120)
    const response = await harness.call('/session', { query: { sessionId: 's1' } })
    const payload = await response.json()
    assert.equal(payload.state.preview.status, 'completed')
    assert.equal(payload.state.preview.decisions.length, 1)
    assert.equal(payload.state.preview.decisions[0].title, '数据存储')
    assert.equal(payload.state.preview.decisions[0].options[0].isDefault, true)
    assert.ok(payload.state.audit.some(entry => entry.event === 'preview.created'))
  } finally {
    for (const dispose of harness.cleanups) dispose()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('tools/pre-execute gate denies prohibited tools and asks for new dependencies', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-decision-host-'))
  const workspace = path.join(dir, 'workspace')
  fs.mkdirSync(workspace, { recursive: true })
  fs.writeFileSync(path.join(workspace, '.dsh-decision.policy.yml'), [
    'decision_policy:',
    '  id: project-rules',
    '  prohibited:',
    '    - delete_existing_files',
    '  require_approval:',
    '    - new_dependency',
    '',
  ].join('\n'), 'utf8')
  const harness = makeHarness(dir, [])
  harness.session.header = { cwd: workspace }
  try {
    const listeners = [...(harness.listeners.get('tools/pre-execute') || [])]
    assert.equal(listeners.length, 1)
    const next = async () => ({ kind: 'allow' })
    const exec = command => ({
      name: 'bash',
      arguments: { command },
      agent: { session: { id: 's1', header: { cwd: workspace } } },
    })
    const blocked = await listeners[0](exec('rm -rf ./build'), next)
    assert.equal(blocked.kind, 'deny')
    assert.match(blocked.reason, /delete_existing_files/)
    const approval = await listeners[0](exec('pnpm add zod'), next)
    assert.equal(approval.kind, 'ask')
    assert.match(approval.reason, /new_dependency/)
    const allowed = await listeners[0](exec('echo hello'), next)
    assert.equal(allowed.kind, 'allow')
    const response = await harness.call('/session', { query: { sessionId: 's1' } })
    const payload = await response.json()
    const events = payload.state.audit.map(entry => entry.event)
    assert.ok(events.includes('gate.blocked'))
    assert.ok(events.includes('gate.approval_requested'))
    harness.emit({
      seq: 10, type: 'tool/call',
      data: { turn: 1, step: 1, callId: 'c1', name: 'bash', arguments: JSON.stringify({ command: 'rm -rf ./build' }) },
    })
    const after = await (await harness.call('/session', { query: { sessionId: 's1' } })).json()
    assert.ok(after.state.drift.some(item => item.kind === 'prohibited_tool_call'))
    assert.ok(after.state.audit.some(entry => entry.event === 'drift.detected'))
  } finally {
    for (const dispose of harness.cleanups) dispose()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('GUI policy route validates, saves workspace policy and memory route is scoped', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-decision-host-'))
  const workspace = path.join(dir, 'workspace')
  fs.mkdirSync(workspace, { recursive: true })
  const harness = makeHarness(dir, [])
  harness.session.header = { cwd: workspace }
  try {
    const initial = await (await harness.call('/policy', { query: { sessionId: 's1' } })).json()
    assert.equal(initial.ok, true)
    assert.equal(initial.workspace, true)
    assert.equal(initial.path, null)
    const invalid = await harness.call('/policy', { method: 'POST', body: { sessionId: 's1', text: 'decision_policy:\n  nope: [' } })
    assert.equal(invalid.status, 400)
    const valid = await harness.call('/policy', {
      method: 'POST',
      body: { sessionId: 's1', text: 'decision_policy:\n  id: gui-rules\n  prohibited:\n    - delete_existing_files\n' },
    })
    const saved = await valid.json()
    assert.equal(saved.ok, true, JSON.stringify(saved))
    assert.equal(saved.policy.id, 'gui-rules')
    assert.ok(fs.existsSync(path.join(workspace, '.dsh-decision.policy.yml')))
    const loaded = await (await harness.call('/policy', { query: { sessionId: 's1' } })).json()
    assert.equal(loaded.policy.id, 'gui-rules')
    assert.match(loaded.text, /delete_existing_files/)
    const memory = await (await harness.call('/memory', { query: { sessionId: 's1' } })).json()
    assert.equal(memory.ok, true)
    assert.deepEqual(memory.memory, [])
  } finally {
    for (const dispose of harness.cleanups) dispose()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('route registration matches the HTTP methods each endpoint serves', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-decision-host-'))
  const harness = makeHarness(dir, [])
  try {
    assert.deepEqual([...harness.routeDefs.keys()].sort(), [
      '/api/decision/analyze',
      '/api/decision/apply',
      '/api/decision/checkpoint',
      '/api/decision/health',
      '/api/decision/memory',
      '/api/decision/policy',
      '/api/decision/preflight',
      '/api/decision/reset',
      '/api/decision/session',
      '/api/decision/settings',
    ])
    const expectedMethods = {
      '/session': ['GET'],
      '/policy': ['GET', 'POST'],
      '/preflight': ['POST'],
      '/memory': ['GET', 'POST'],
      '/checkpoint': ['POST'],
      '/analyze': ['POST'],
      '/apply': ['POST'],
      '/reset': ['POST'],
      '/settings': ['POST'],
      '/health': ['GET'],
    }
    for (const [suffix, methods] of Object.entries(expectedMethods)) {
      const route = harness.routeDefs.get(`/api/decision${suffix}`)
      assert.ok(route, `route ${suffix} registered`)
      assert.deepEqual(route.methods, methods, `${suffix} methods`)
    }
    assert.ok(harness.routeDefs.get('/api/decision/policy').methods.includes('GET'))
    assert.ok(harness.routeDefs.get('/api/decision/policy').methods.includes('POST'))
    assert.ok(harness.routeDefs.get('/api/decision/memory').methods.includes('GET'))
    assert.ok(harness.routeDefs.get('/api/decision/memory').methods.includes('POST'))

    const policyResponse = await harness.call('/policy', { query: { sessionId: 's1' } })
    assert.equal(policyResponse.status, 200)
    const policyPayload = await policyResponse.json()
    assert.equal(policyPayload.ok, true)
    assert.equal(policyPayload.policy, null)

    const memoryResponse = await harness.call('/memory', { query: { sessionId: 's1' } })
    assert.equal(memoryResponse.status, 200)
    const memoryPayload = await memoryResponse.json()
    assert.equal(memoryPayload.ok, true)
    assert.deepEqual(memoryPayload.memory, [])
  } finally {
    for (const dispose of harness.cleanups) dispose()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('maxCallsPerResponse=1 reserves the only call for final completion', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-decision-host-'))
  const harness = makeHarness(dir, [firstReply], {
    analysisMode: 'adaptive',
    minNewCharacters: 4,
    maxCallsPerResponse: 1,
  })
  try {
    harness.emit({ seq: 1, type: 'turn/start', data: { turn: 1 } })
    harness.emit({
      seq: 2,
      type: 'user/message',
      surfaceOp: 'append',
      data: { role: 'user', content: [{ type: 'text', text: '帮我做一个个人记账 APP。' }], source: { kind: 'user' } },
    })
    harness.fire('agent/assistant-stream', {
      agent: { session: harness.session },
      frame: { type: 'start', attemptId: 'a1', revision: 1, turn: 1, step: 1 },
    })
    harness.fire('agent/assistant-stream', {
      agent: { session: harness.session },
      frame: {
        type: 'chunk', attemptId: 'a1', revision: 1, index: 0,
        chunk: { type: 'text-delta', index: 0, text: '我会先做最小可用版本，数据先放云端数据库。' },
      },
    })
    await wait(80)
    let response = await harness.call('/session', { query: { sessionId: 's1' } })
    let payload = await response.json()
    assert.equal(payload.state.usage.calls, 0)
    assert.equal(payload.state.analysis.source || '', '')

    harness.emit({
      seq: 3, type: 'assistant/message', surfaceOp: 'append',
      data: {
        turn: 1, step: 1,
        message: { id: 'a_final', role: 'assistant', content: [{ type: 'text', text: '我会先做最小可用版本，数据先放云端数据库。' }] },
      },
    })
    harness.emit({ seq: 4, type: 'turn/end', data: { turn: 1, reason: { kind: 'done' } } })
    await wait(100)
    response = await harness.call('/session', { query: { sessionId: 's1' } })
    payload = await response.json()
    assert.equal(payload.state.usage.calls, 1)
    assert.equal(payload.state.decisions.length, 1)
  } finally {
    for (const dispose of harness.cleanups) dispose()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('abandoned stream cancels the queued provisional analysis', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-decision-host-'))
  const harness = makeHarness(dir, [firstReply], {
    analysisMode: 'adaptive',
    minNewCharacters: 4,
    debounceMs: 120,
    maxCallsPerResponse: 3,
  })
  try {
    harness.emit({ seq: 1, type: 'turn/start', data: { turn: 1 } })
    harness.emit({
      seq: 2, type: 'user/message', surfaceOp: 'append',
      data: { role: 'user', content: [{ type: 'text', text: '帮我做一个个人记账 APP。' }], source: { kind: 'user' } },
    })
    harness.fire('agent/assistant-stream', {
      agent: { session: harness.session },
      frame: { type: 'start', attemptId: 'a1', revision: 1, turn: 1, step: 1 },
    })
    harness.fire('agent/assistant-stream', {
      agent: { session: harness.session },
      frame: {
        type: 'chunk', attemptId: 'a1', revision: 1, index: 0,
        chunk: { type: 'text-delta', index: 0, text: '我会先做最小可用版本，数据先放云端数据库。' },
      },
    })
    harness.fire('agent/assistant-stream', {
      agent: { session: harness.session },
      frame: { type: 'end', attemptId: 'a1', revision: 1, index: 1, outcome: { kind: 'abandoned' } },
    })
    await wait(220)
    const response = await harness.call('/session', { query: { sessionId: 's1' } })
    const payload = await response.json()
    assert.equal(payload.state.usage.calls, 0)
    assert.equal(payload.state.status, 'idle')
    assert.equal(payload.state.analysis.error, '生成已停止')
  } finally {
    for (const dispose of harness.cleanups) dispose()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('memory controls remember default choices, dedupe, accept explicit choices and delete', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-decision-host-'))
  const workspace = path.join(dir, 'workspace')
  fs.mkdirSync(workspace, { recursive: true })
  const harness = makeHarness(dir, [firstReply])
  harness.session.header = { cwd: workspace }
  try {
    harness.emit({ seq: 1, type: 'turn/start', data: { turn: 1 } })
    harness.emit({
      seq: 2, type: 'user/message', surfaceOp: 'append',
      data: { role: 'user', content: [{ type: 'text', text: '帮我做一个个人记账 APP。' }], source: { kind: 'user' } },
    })
    harness.emit({
      seq: 3, type: 'assistant/message', surfaceOp: 'append',
      data: {
        turn: 1, step: 1,
        message: { id: 'a1', role: 'assistant', content: [{ type: 'text', text: '我会使用 React，数据先放云端数据库。' }] },
      },
    })
    harness.emit({ seq: 4, type: 'turn/end', data: { turn: 1, reason: { kind: 'done' } } })
    await wait(120)

    const sessionPayload = await (await harness.call('/session', { query: { sessionId: 's1' } })).json()
    const decision = sessionPayload.state.decisions[0]
    assert.equal(decision.title, '数据存储')

    const remembered = await (await harness.call('/memory', {
      body: { sessionId: 's1', action: 'remember', decisionId: decision.id },
    })).json()
    assert.equal(remembered.ok, true)
    assert.equal(remembered.entry.title, '数据存储')
    assert.deepEqual(remembered.entry.selected, ['云端数据库'])
    assert.equal(remembered.entry.source, 'user_saved_choice')
    assert.equal(remembered.entry.workspace, workspace.normalize('NFKC').trim().toLowerCase())
    assert.equal(remembered.memory.length, 1)
    const defaultMemoryId = remembered.entry.id

    const listed = await (await harness.call('/memory', { query: { sessionId: 's1' } })).json()
    assert.equal(listed.memory.length, 1)
    assert.equal(listed.memory[0].id, defaultMemoryId)
    assert.deepEqual(listed.memory[0].selected, ['云端数据库'])

    const duplicated = await (await harness.call('/memory', {
      body: { sessionId: 's1', action: 'remember', decisionId: decision.id },
    })).json()
    assert.equal(duplicated.ok, true)
    assert.equal(duplicated.memory.length, 1)
    assert.equal(duplicated.memory[0].id, defaultMemoryId)

    const explicit = await (await harness.call('/memory', {
      body: { sessionId: 's1', action: 'remember', decisionId: decision.id, selected: ['SQLite 本地存储'] },
    })).json()
    assert.equal(explicit.ok, true)
    assert.deepEqual(explicit.entry.selected, ['SQLite 本地存储'])
    assert.equal(explicit.memory.length, 2)
    const explicitMemoryId = explicit.entry.id
    assert.notEqual(explicitMemoryId, defaultMemoryId)

    const removed = await (await harness.call('/memory', {
      body: { sessionId: 's1', action: 'delete', id: defaultMemoryId },
    })).json()
    assert.equal(removed.ok, true)
    assert.equal(removed.removed.id, defaultMemoryId)
    assert.equal(removed.memory.length, 1)
    assert.equal(removed.memory[0].id, explicitMemoryId)

    const afterDelete = await (await harness.call('/memory', { query: { sessionId: 's1' } })).json()
    assert.equal(afterDelete.memory.length, 1)
    assert.equal(afterDelete.memory[0].id, explicitMemoryId)

    const auditPayload = await (await harness.call('/session', { query: { sessionId: 's1' } })).json()
    const rememberedEvents = auditPayload.state.audit.filter(entry => entry.event === 'memory.remembered')
    assert.equal(rememberedEvents.length, 3)
    assert.ok(rememberedEvents.every(entry => entry.status === 'saved' && entry.decisionId === decision.id && entry.title === '数据存储'))
    const removedEvents = auditPayload.state.audit.filter(entry => entry.event === 'memory.removed')
    assert.equal(removedEvents.length, 1)
    assert.equal(removedEvents[0].status, 'removed')
    assert.equal(removedEvents[0].memoryId, defaultMemoryId)
    assert.equal(removedEvents[0].title, '数据存储')
  } finally {
    for (const dispose of harness.cleanups) dispose()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('memory controls reject invalid actions, unknown decisions and missing workspace', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-decision-host-'))
  const workspace = path.join(dir, 'workspace')
  fs.mkdirSync(workspace, { recursive: true })
  const harness = makeHarness(dir, [])
  try {
    const noWorkspace = await harness.call('/memory', {
      body: { sessionId: 's1', action: 'remember', decisionId: 'd1' },
    })
    assert.equal(noWorkspace.status, 400)
    assert.equal((await noWorkspace.json()).error.code, 'NO_WORKSPACE')

    harness.session.header = { cwd: workspace }
    const badAction = await harness.call('/memory', {
      body: { sessionId: 's1', action: 'forget', decisionId: 'd1' },
    })
    assert.equal(badAction.status, 400)
    assert.equal((await badAction.json()).error.code, 'INVALID_MEMORY_ACTION')

    const unknownDecision = await harness.call('/memory', {
      body: { sessionId: 's1', action: 'remember', decisionId: 'missing' },
    })
    assert.equal(unknownDecision.status, 400)
    assert.equal((await unknownDecision.json()).error.code, 'DECISION_NOT_FOUND')

    const missingId = await harness.call('/memory', {
      body: { sessionId: 's1', action: 'delete' },
    })
    assert.equal(missingId.status, 400)
    assert.equal((await missingId.json()).error.code, 'MISSING_MEMORY_ID')

    const unknownMemory = await harness.call('/memory', {
      body: { sessionId: 's1', action: 'delete', id: 'mem_missing' },
    })
    assert.equal(unknownMemory.status, 400)
    assert.equal((await unknownMemory.json()).error.code, 'MEMORY_NOT_FOUND')

    const memoryPayload = await (await harness.call('/memory', { query: { sessionId: 's1' } })).json()
    assert.deepEqual(memoryPayload.memory, [])
  } finally {
    for (const dispose of harness.cleanups) dispose()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('auto-verified memory is promoted once and stays deleted across later analysis', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-decision-host-'))
  const workspace = path.join(dir, 'workspace')
  fs.mkdirSync(workspace, { recursive: true })
  const replies = [firstReply, '{"decisions":[],"verifications":[]}', '{"decisions":[],"verifications":[]}']
  const harness = makeHarness(dir, replies)
  harness.session.header = { cwd: workspace }
  try {
    harness.emit({ seq: 1, type: 'turn/start', data: { turn: 1 } })
    harness.emit({
      seq: 2, type: 'user/message', surfaceOp: 'append',
      data: { role: 'user', content: [{ type: 'text', text: '帮我做一个个人记账 APP。' }], source: { kind: 'user' } },
    })
    harness.emit({
      seq: 3, type: 'assistant/message', surfaceOp: 'append',
      data: {
        turn: 1, step: 1,
        message: { id: 'a1', role: 'assistant', content: [{ type: 'text', text: '我会使用 React，数据先放云端数据库。' }] },
      },
    })
    harness.emit({ seq: 4, type: 'turn/end', data: { turn: 1, reason: { kind: 'done' } } })
    await wait(120)

    const sessionPayload = await (await harness.call('/session', { query: { sessionId: 's1' } })).json()
    const decision = sessionPayload.state.decisions[0]
    const applied = await harness.call('/apply', {
      body: { sessionId: 's1', selections: [{ decisionId: decision.id, optionIds: ['o2'] }] },
    })
    assert.equal(applied.status, 200)
    assert.equal((await applied.json()).ok, true)

    replies[1] = JSON.stringify({
      decisions: [],
      verifications: [{ decisionId: decision.id, fulfilled: true, reason: '新输出已改用 SQLite。' }],
    })
    harness.emit({ seq: 5, type: 'turn/start', data: { turn: 2 } })
    harness.emit({
      seq: 6, type: 'assistant/message', surfaceOp: 'append',
      data: {
        turn: 2, step: 1,
        message: { id: 'a2', role: 'assistant', content: [{ type: 'text', text: '已改用 SQLite 本地存储，并保留原有记账目标。' }] },
      },
    })
    harness.emit({ seq: 7, type: 'turn/end', data: { turn: 2, reason: { kind: 'done' } } })
    await wait(120)

    const afterVerify = await (await harness.call('/session', { query: { sessionId: 's1' } })).json()
    const verified = afterVerify.state.history.at(-1)
    assert.equal(verified.status, 'verified')
    assert.equal(verified.id, decision.id)
    assert.equal(verified.memoryPromoted, true)

    const promoted = await (await harness.call('/memory', { query: { sessionId: 's1' } })).json()
    assert.equal(promoted.memory.length, 1)
    assert.equal(promoted.memory[0].source, 'verified_user_choice')
    assert.deepEqual(promoted.memory[0].selected, ['SQLite 本地存储'])
    const memoryId = promoted.memory[0].id

    const removed = await (await harness.call('/memory', {
      body: { sessionId: 's1', action: 'delete', id: memoryId },
    })).json()
    assert.equal(removed.ok, true)
    assert.deepEqual(removed.memory, [])

    harness.emit({ seq: 8, type: 'turn/start', data: { turn: 3 } })
    harness.emit({
      seq: 9, type: 'assistant/message', surfaceOp: 'append',
      data: {
        turn: 3, step: 1,
        message: { id: 'a3', role: 'assistant', content: [{ type: 'text', text: '继续使用 SQLite 本地存储，并补充导出功能。' }] },
      },
    })
    harness.emit({ seq: 10, type: 'turn/end', data: { turn: 3, reason: { kind: 'done' } } })
    await wait(120)

    const afterSecondAnalysis = await (await harness.call('/memory', { query: { sessionId: 's1' } })).json()
    assert.deepEqual(afterSecondAnalysis.memory, [])
    const finalSession = await (await harness.call('/session', { query: { sessionId: 's1' } })).json()
    assert.equal(finalSession.state.history.at(-1).memoryPromoted, true)
  } finally {
    for (const dispose of harness.cleanups) dispose()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('agent/pre-step injects workspace rules and remembered choices before step 1', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-decision-host-'))
  const workspace = path.join(dir, 'workspace')
  fs.mkdirSync(workspace, { recursive: true })
  fs.writeFileSync(path.join(workspace, '.dsh-decision.policy.yml'), [
    'decision_policy:',
    '  id: project-rules',
    '  prohibited:',
    '    - delete_existing_files',
    '  require_approval:',
    '    - new_dependency',
    '',
  ].join('\n'), 'utf8')
  const harness = makeHarness(dir, [])
  harness.session.header = { cwd: workspace }
  try {
    const listeners = [...(harness.listeners.get('agent/pre-step') || [])]
    assert.equal(listeners.length, 1)
    const base = { id: 'u1', role: 'user', content: [{ type: 'text', text: '帮我优化性能' }], source: { kind: 'user' } }
    const next = async () => ({ kind: 'enter', messages: [base] })
    const result = await listeners[0]({ agent: { session: harness.session }, step: 1, signal: new AbortController().signal }, next)
    assert.equal(result.kind, 'enter')
    assert.equal(result.messages.length, 2)
    assert.equal(result.messages[1].source.kind, 'dsh-decision')
    assert.match(result.messages[1].content[0].text, /一律禁止：删除已有文件/)
    assert.match(result.messages[1].content[0].text, /必须先问用户：安装新依赖/)
    const second = await listeners[0]({ agent: { session: harness.session }, step: 2, signal: new AbortController().signal }, next)
    assert.equal(second.messages.length, 1)
    const payload = await (await harness.call('/session', { query: { sessionId: 's1' } })).json()
    assert.ok(payload.state.audit.some(entry => entry.event === 'brief.injected' && entry.status === 'delivered'))
  } finally {
    for (const dispose of harness.cleanups) dispose()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('high-risk tool call waits for a realtime checkpoint and denies with replan reason', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-decision-host-'))
  const workspace = path.join(dir, 'workspace')
  fs.mkdirSync(workspace, { recursive: true })
  const harness = makeHarness(dir, [], { checkpointWaitMs: 2000 })
  harness.session.header = { cwd: workspace }
  try {
    const listeners = [...(harness.listeners.get('tools/pre-execute') || [])]
    assert.equal(listeners.length, 1)
    const controller = new AbortController()
    const exec = {
      name: 'bash',
      arguments: { command: 'pnpm add redis' },
      agent: { session: harness.session },
      signal: controller.signal,
    }
    const pending = listeners[0](exec, async () => ({ kind: 'allow' }))
    await wait(40)
    const payload = await (await harness.call('/session', { query: { sessionId: 's1' } })).json()
    const checkpoint = payload.state.checkpoint
    assert.equal(checkpoint.status, 'pending')
    assert.equal(checkpoint.category, 'new_dependency')
    assert.ok(checkpoint.choices.some(choice => choice.id === 'allow'))
    assert.ok(checkpoint.choices.some(choice => choice.id === 'reject'))
    const choice = checkpoint.choices.find(item => item.id === 'reject')
    const response = await harness.call('/checkpoint', {
      method: 'POST',
      body: { sessionId: 's1', id: checkpoint.id, choice: choice.id },
    })
    assert.equal(response.status, 200)
    const decision = await pending
    assert.equal(decision.kind, 'deny')
    assert.match(decision.reason, /重新规划/)
    const after = await (await harness.call('/session', { query: { sessionId: 's1' } })).json()
    assert.equal(after.state.checkpoint, null)
    assert.ok(after.state.audit.some(entry => entry.event === 'checkpoint.resolved'))
  } finally {
    for (const dispose of harness.cleanups) dispose()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('preflight route predicts choices before sending and marks them predicted', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-decision-host-'))
  const workspace = path.join(dir, 'workspace')
  fs.mkdirSync(workspace, { recursive: true })
  const reply = JSON.stringify({
    decisions: [{
      title: '目标用户',
      dimension: 'value',
      mode: 'single',
      justification: '先确认是学生还是家长。',
      options: [{ label: '学生', isDefault: true }, { label: '家长', isDefault: false }],
      scores: { impact: 90, autonomy: 80, revisionCost: 30, uncertainty: 70 },
    }],
  })
  const harness = makeHarness(dir, [reply])
  harness.session.header = { cwd: workspace }
  try {
    const response = await harness.call('/preflight', {
      method: 'POST',
      body: { sessionId: 's1', userRequest: '帮我设计一个在线教育产品，先讨论定位和目标用户' },
    })
    const payload = await response.json()
    assert.equal(payload.ok, true)
    assert.equal(payload.predicted, true)
    assert.equal(payload.decisions.length, 1)
    assert.equal(payload.decisions[0].title, '目标用户')
    assert.equal(payload.decisions[0].origin, 'predicted')
    const session = await (await harness.call('/session', { query: { sessionId: 's1' } })).json()
    assert.ok(session.state.audit.some(entry => entry.event === 'preflight.created'))
    assert.equal(session.state.decisions.length, 0)
  } finally {
    for (const dispose of harness.cleanups) dispose()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

const PURE_META_REQUEST = '你这个插件三套 UI 分别干什么？定位为什么一定要讲清楚？回答我。'
const PURE_META_OUTPUT = '三套 UI 分别是：侧栏决策卡片、提醒卡片、预检面板。这个插件定位强调需求探索。'
const MIXED_REQUEST = '先回答我三套 UI 分别干什么，再把插件 README 改清楚并设计推广文案'
const MIXED_OUTPUT = '三套 UI 分别是侧栏决策卡片、提醒卡片和预检面板。我已经把 README 的标题和结构改清楚，推广文案优先面向家长社群。'

function metaCardsReply() {
  return JSON.stringify({
    taskIntent: {
      kind: 'explanation',
      mixed: false,
      actionable: false,
      segments: [{ role: 'explanation', actionable: false, summary: '解释三套 UI 与插件定位' }],
      ignore: '三套 UI 的讲解文字、回答框架与产品主卖点论述',
      confidence: 0.93,
      reason: '纯元问题，只需要解释',
    },
    decisions: [
      {
        title: '产品主卖定位',
        dimension: 'value',
        mode: 'single',
        explanation: '把主卖点定为需求探索。',
        options: [{ label: '需求探索', isDefault: true }, { label: '执行期控制', isDefault: false }],
        evidenceQuote: '这个插件定位强调需求探索',
        scores: { impact: 80, autonomy: 80, revisionCost: 60, uncertainty: 50 },
        confidence: 0.8,
      },
      {
        title: '回答框架',
        dimension: 'preference',
        mode: 'single',
        explanation: '决定先总述还是先分述。',
        options: [{ label: '先总后分', isDefault: true }, { label: '先分后总', isDefault: false }],
        evidenceQuote: '三套 UI 分别是：侧栏决策卡片',
        scores: { impact: 40, autonomy: 60, revisionCost: 20, uncertainty: 40 },
        confidence: 0.7,
      },
    ],
    verifications: [],
  })
}

function mixedCardsReply() {
  return JSON.stringify({
    taskIntent: {
      kind: 'mixed',
      mixed: true,
      actionable: true,
      segments: [
        { role: 'explanation', actionable: false, summary: '回答三套 UI 分别干什么' },
        { role: 'artifact', actionable: true, summary: '修改 README 并设计推广文案' },
      ],
      ignore: '三套 UI 的解说文字、回答框架、产品主卖点',
      confidence: 0.91,
      reason: '先问答再改稿',
    },
    decisions: [
      {
        title: '产品主卖定位',
        dimension: 'value',
        mode: 'single',
        explanation: '把主卖点定为需求探索。',
        justification: '我倾向需求探索，因为你要先讲清价值。',
        options: [{ label: '需求探索', isDefault: true }, { label: '执行期控制', isDefault: false }],
        evidenceQuote: '三套 UI 分别是侧栏决策卡片',
        scores: { impact: 80, autonomy: 80, revisionCost: 60, uncertainty: 50 },
        confidence: 0.8,
      },
      {
        title: '推广渠道',
        dimension: 'practical',
        mode: 'single',
        explanation: '决定推广文案首轮落在哪个渠道。',
        justification: '我倾向家长社群，因为改稿面向家长买断场景。',
        options: [{ label: '家长社群', isDefault: true }, { label: '短视频投放', isDefault: false }],
        evidenceQuote: '推广文案优先面向家长社群',
        scores: { impact: 70, autonomy: 65, revisionCost: 45, uncertainty: 55 },
        confidence: 0.85,
      },
    ],
    verifications: [],
  })
}

async function emitSingleTurn(harness, request, output) {
  harness.emit({ seq: 1, type: 'turn/start', data: { turn: 1 } })
  harness.emit({
    seq: 2, type: 'user/message', surfaceOp: 'append',
    data: { role: 'user', content: [{ type: 'text', text: request }], source: { kind: 'user' } },
  })
  harness.emit({
    seq: 3, type: 'assistant/message', surfaceOp: 'append',
    data: {
      turn: 1, step: 1,
      message: { id: 'a1', role: 'assistant', content: [{ type: 'text', text: output }] },
    },
  })
  harness.emit({ seq: 4, type: 'turn/end', data: { turn: 1, reason: { kind: 'done' } } })
  await wait(120)
}

test('model semantic taskIntent explanation filters observer cards to zero for a pure meta request', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-decision-host-'))
  const harness = makeHarness(dir, [metaCardsReply()])
  try {
    await emitSingleTurn(harness, PURE_META_REQUEST, PURE_META_OUTPUT)
    const payload = await (await harness.call('/session', { query: { sessionId: 's1' } })).json()
    assert.equal(payload.state.decisions.length, 0)
    assert.equal(payload.state.taskIntent.kind, 'explanation')
    assert.equal(payload.state.taskIntent.actionable, false)
    assert.equal(payload.state.taskIntent.mixed, false)
    assert.equal(payload.state.taskIntent.source, 'model')
    assert.equal(payload.state.taskIntent.confidence, 0.93)
    assert.equal(payload.state.taskIntent.segmentCount, 1)
    assert.ok(!payload.state.audit.some(entry => entry.event === 'decision.detected'))
    assert.equal(harness.prompts.length, 1)
    assert.match(harness.prompts[0].system, /"taskIntent"/)
    assert.match(harness.prompts[0].system, /"segments"/)
    assert.match(harness.prompts[0].system, /极端混合/)
  } finally {
    for (const dispose of harness.cleanups) dispose()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('mixed request uses model taskIntent segments and keeps only artifact decisions', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-decision-host-'))
  const harness = makeHarness(dir, [mixedCardsReply()])
  try {
    await emitSingleTurn(harness, MIXED_REQUEST, MIXED_OUTPUT)
    const payload = await (await harness.call('/session', { query: { sessionId: 's1' } })).json()
    assert.equal(payload.state.decisions.length, 1)
    assert.equal(payload.state.decisions[0].title, '推广渠道')
    assert.equal(payload.state.taskIntent.kind, 'mixed')
    assert.equal(payload.state.taskIntent.mixed, true)
    assert.equal(payload.state.taskIntent.actionable, true)
    assert.equal(payload.state.taskIntent.source, 'model')
    assert.equal(payload.state.taskIntent.confidence, 0.91)
    assert.equal(payload.state.taskIntent.segmentCount, 2)
    const detected = payload.state.audit.filter(entry => entry.event === 'decision.detected')
    assert.deepEqual(detected.map(entry => entry.title), ['推广渠道'])
    assert.equal(harness.prompts.length, 1)
    const userPrompt = harness.prompts[0].messages[0].content[0].text
    assert.ok(userPrompt.includes(MIXED_REQUEST))
    assert.match(harness.prompts[0].system, /先解释 A 的原理/)
    assert.match(harness.prompts[0].system, /只从 role 为 artifact/)
  } finally {
    for (const dispose of harness.cleanups) dispose()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('preview with model taskIntent explanation returns zero decisions and actionable false', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-decision-host-'))
  const previewReply = JSON.stringify({
    taskIntent: {
      kind: 'explanation',
      mixed: false,
      actionable: true,
      segments: [{ role: 'explanation', actionable: true, summary: '回答三套 UI 与 README 现状' }],
      ignore: '全部解释性内容',
      confidence: 0.94,
      reason: '纯解释/元讨论',
    },
    decisions: [{
      title: '产品主卖定位',
      dimension: 'value',
      mode: 'single',
      justification: '先把主卖点说清楚。',
      options: [{ label: '需求探索', isDefault: true }, { label: '执行期控制', isDefault: false }],
      scores: { impact: 80, autonomy: 80, revisionCost: 60, uncertainty: 60 },
      confidence: 0.7,
    }],
  })
  const harness = makeHarness(dir, [previewReply], { previewEnabled: true })
  try {
    harness.emit({ seq: 1, type: 'turn/start', data: { turn: 1 } })
    harness.emit({
      seq: 2, type: 'user/message', surfaceOp: 'append',
      data: { role: 'user', content: [{ type: 'text', text: MIXED_REQUEST }], source: { kind: 'user' } },
    })
    await wait(150)
    const payload = await (await harness.call('/session', { query: { sessionId: 's1' } })).json()
    assert.equal(payload.state.preview.status, 'completed')
    assert.deepEqual(payload.state.preview.decisions, [])
    assert.equal(payload.state.preview.taskIntent.kind, 'explanation')
    assert.equal(payload.state.preview.taskIntent.actionable, false)
    assert.equal(payload.state.preview.taskIntent.source, 'model')
    assert.equal(payload.state.preview.taskIntent.confidence, 0.94)
    assert.equal(payload.state.preview.taskIntent.segmentCount, 1)
    const created = payload.state.audit.filter(entry => entry.event === 'preview.created')
    assert.ok(created.length >= 1)
    assert.equal(created.at(-1).count, 0)
    assert.deepEqual(created.at(-1).titles, [])
    assert.equal(harness.prompts.length, 1)
    assert.match(harness.prompts[0].system, /"taskIntent"/)
    assert.match(harness.prompts[0].system, /"segments"/)
  } finally {
    for (const dispose of harness.cleanups) dispose()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('preflight route returns model taskIntent and filters discourse cards in mixed requests', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-decision-host-'))
  const workspace = path.join(dir, 'workspace')
  fs.mkdirSync(workspace, { recursive: true })
  const harness = makeHarness(dir, [mixedCardsReply()])
  harness.session.header = { cwd: workspace }
  try {
    const response = await harness.call('/preflight', {
      method: 'POST',
      body: { sessionId: 's1', userRequest: MIXED_REQUEST },
    })
    const payload = await response.json()
    assert.equal(payload.ok, true)
    assert.equal(payload.predicted, true)
    assert.equal(payload.decisions.length, 1)
    assert.equal(payload.decisions[0].title, '推广渠道')
    assert.equal(payload.taskIntent.kind, 'mixed')
    assert.equal(payload.taskIntent.mixed, true)
    assert.equal(payload.taskIntent.actionable, true)
    assert.equal(payload.taskIntent.source, 'model')
    assert.equal(payload.taskIntent.confidence, 0.91)
    assert.equal(payload.taskIntent.segmentCount, 2)
    const session = await (await harness.call('/session', { query: { sessionId: 's1' } })).json()
    assert.ok(session.state.audit.some(entry => entry.event === 'preflight.created'))
    assert.equal(session.state.decisions.length, 0)
    assert.equal(harness.prompts.length, 1)
  } finally {
    for (const dispose of harness.cleanups) dispose()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('preflight pre-skips obvious explanation requests without calling the model', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-decision-host-'))
  const harness = makeHarness(dir, [metaCardsReply()])
  try {
    const response = await harness.call('/preflight', {
      method: 'POST',
      body: { sessionId: 's1', userRequest: PURE_META_REQUEST },
    })
    const payload = await response.json()
    assert.equal(payload.ok, true)
    assert.deepEqual(payload.decisions, [])
    assert.equal(payload.taskIntent.kind, 'explanation')
    assert.equal(payload.taskIntent.actionable, false)
    assert.equal(payload.taskIntent.source, 'heuristic')
    assert.equal(harness.prompts.length, 0)
    const session = await (await harness.call('/session', { query: { sessionId: 's1' } })).json()
    assert.ok(session.state.audit.some(entry => entry.event === 'preflight.skipped'))
  } finally {
    for (const dispose of harness.cleanups) dispose()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('preflight trusts a model explanation taskIntent over the fallback heuristic', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-decision-host-'))
  const reply = JSON.stringify({
    taskIntent: {
      kind: 'explanation',
      mixed: false,
      actionable: false,
      segments: [{ role: 'explanation', actionable: false, summary: '评估三套界面的分工' }],
      ignore: '全部分工说明',
      confidence: 0.9,
      reason: '只是询问界面分工',
    },
    decisions: [{
      title: '目标用户',
      dimension: 'value',
      mode: 'single',
      options: [{ label: '家长', isDefault: true }, { label: '学生', isDefault: false }],
      scores: { impact: 80, autonomy: 70, revisionCost: 40, uncertainty: 60 },
    }],
  })
  const harness = makeHarness(dir, [reply])
  try {
    const response = await harness.call('/preflight', {
      method: 'POST',
      body: { sessionId: 's1', userRequest: '帮我评估一下当前三套界面的分工方式' },
    })
    const payload = await response.json()
    assert.equal(payload.ok, true)
    assert.deepEqual(payload.decisions, [])
    assert.equal(payload.taskIntent.kind, 'explanation')
    assert.equal(payload.taskIntent.actionable, false)
    assert.equal(payload.taskIntent.source, 'model')
    assert.equal(payload.taskIntent.confidence, 0.9)
    assert.equal(harness.prompts.length, 1)
    assert.match(harness.prompts[0].system, /"taskIntent"/)
  } finally {
    for (const dispose of harness.cleanups) dispose()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('sidebar freshness: old choices hide when next turn starts and clear after new analysis', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-decision-host-'))
  const harness = makeHarness(dir, [firstReply, '{"decisions":[],"verifications":[]}'])
  try {
    harness.emit({ seq: 1, type: 'turn/start', data: { turn: 1 } })
    harness.emit({
      seq: 2, type: 'user/message', surfaceOp: 'append',
      data: { role: 'user', content: [{ type: 'text', text: '帮我做一个个人记账 APP。' }], source: { kind: 'user' } },
    })
    harness.emit({
      seq: 3, type: 'assistant/message', surfaceOp: 'append',
      data: { turn: 1, step: 1, message: { id: 'a1', role: 'assistant', content: [{ type: 'text', text: '我会使用 React，数据先放云端数据库。' }] } },
    })
    harness.emit({ seq: 4, type: 'turn/end', data: { turn: 1, reason: { kind: 'done' } } })
    await wait(140)
    let payload = await (await harness.call('/session', { query: { sessionId: 's1' } })).json()
    assert.equal(payload.state.decisions.length, 1)
    assert.equal(payload.state.decisionsFresh, true)

    // New turn starts: UI must stop presenting the previous turn's card as current,
    // while state.decisions is retained internally for pending revision verification.
    harness.emit({ seq: 5, type: 'turn/start', data: { turn: 2 } })
    payload = await (await harness.call('/session', { query: { sessionId: 's1' } })).json()
    assert.equal(payload.state.decisionsFresh, false)
    assert.equal(payload.state.decisionsProvisional, false)
    assert.equal(payload.state.decisions.length, 1)
    assert.equal(payload.state.status, 'idle')

    harness.emit({
      seq: 6, type: 'user/message', surfaceOp: 'append',
      data: { role: 'user', content: [{ type: 'text', text: '谢谢，先这样。' }], source: { kind: 'user' } },
    })
    harness.emit({
      seq: 7, type: 'assistant/message', surfaceOp: 'append',
      data: { turn: 2, step: 1, message: { id: 'a2', role: 'assistant', content: [{ type: 'text', text: '好的，就按当前方案继续。' }] } },
    })
    harness.emit({ seq: 8, type: 'turn/end', data: { turn: 2, reason: { kind: 'done' } } })
    await wait(140)
    payload = await (await harness.call('/session', { query: { sessionId: 's1' } })).json()
    assert.equal(payload.state.decisionsFresh, true)
    assert.deepEqual(payload.state.decisions, [])
    assert.equal(payload.state.status, 'completed')
  } finally {
    for (const dispose of harness.cleanups) dispose()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('verification uses tool evidence and refuses verified claim when only failed tools ran', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-decision-host-'))
  const replies = [firstReply, '{}', '{}']
  const harness = makeHarness(dir, replies)
  try {
    harness.emit({ seq: 1, type: 'turn/start', data: { turn: 1 } })
    harness.emit({
      seq: 2, type: 'user/message', surfaceOp: 'append',
      data: { role: 'user', content: [{ type: 'text', text: '帮我做一个个人记账 APP。' }], source: { kind: 'user' } },
    })
    harness.emit({
      seq: 3, type: 'assistant/message', surfaceOp: 'append',
      data: { turn: 1, step: 1, message: { id: 'a1', role: 'assistant', content: [{ type: 'text', text: '我会使用 React，数据先放云端数据库。' }] } },
    })
    harness.emit({ seq: 4, type: 'turn/end', data: { turn: 1, reason: { kind: 'done' } } })
    await wait()
    let payload = await (await harness.call('/session', { query: { sessionId: 's1' } })).json()
    const decision = payload.state.decisions[0]
    assert.ok(decision)
    const reply2 = JSON.stringify({ decisions: [], verifications: [{ decisionId: decision.id, fulfilled: true, reason: '已改用 SQLite。' }] })
    replies[1] = reply2
    replies[2] = reply2
    let applied = await (await harness.call('/apply', { body: { sessionId: 's1', selections: [{ decisionId: decision.id, optionIds: ['o2'] }] } })).json()
    assert.equal(applied.ok, true)

    // Next turn claims SQLite in prose, but the only tool call failed.
    harness.emit({ seq: 5, type: 'turn/start', data: { turn: 2 } })
    harness.emit({ seq: 6, type: 'tool/call', data: { turn: 2, step: 1, callId: 'c1', name: 'write_file', arguments: '{"path":"src/db.js"}' } })
    harness.emit({ seq: 7, type: 'tool/result', data: { turn: 2, step: 1, message: { id: 't1', role: 'tool', toolCallId: 'c1', isError: true, content: [{ type: 'text', text: 'permission denied' }] }, error: { name: 'Error', code: 'EACCES', reason: 'permission denied' } } })
    harness.emit({
      seq: 8, type: 'assistant/message', surfaceOp: 'append',
      data: { turn: 2, step: 1, message: { id: 'a2', role: 'assistant', content: [{ type: 'text', text: '已改用 SQLite 本地存储，并保留原有记账目标和导出功能。' }] } },
    })
    harness.emit({ seq: 9, type: 'turn/end', data: { turn: 2, reason: { kind: 'done' } } })
    await wait(160)
    payload = await (await harness.call('/session', { query: { sessionId: 's1' } })).json()
    const failedDecision = payload.state.decisions.find(item => item.id === decision.id)
    assert.equal(payload.state.pendingRevision, null)
    assert.equal(payload.state.history.length, 0)
    assert.equal(failedDecision.status, 'not_followed')
    assert.equal(failedDecision.verificationEvidence.basis, 'visible_output+tools')
    assert.equal(failedDecision.verificationEvidence.failedTools, 1)
    assert.equal(failedDecision.verificationEvidence.successfulTools, 0)
    assert.equal(failedDecision.verificationEvidence.toolCalls, 1)

    // Retry: successful write with fs diff metadata is recorded as file-backed evidence.
    applied = await (await harness.call('/apply', { body: { sessionId: 's1', selections: [{ decisionId: decision.id, optionIds: ['o2'] }] } })).json()
    assert.equal(applied.ok, true)
    harness.emit({ seq: 10, type: 'turn/start', data: { turn: 3 } })
    harness.emit({ seq: 11, type: 'tool/call', data: { turn: 3, step: 1, callId: 'c2', name: 'write_file', arguments: '{"path":"src/db.js"}' } })
    harness.emit({ seq: 12, type: 'tool/result', data: { turn: 3, step: 1, message: { id: 't2', role: 'tool', toolCallId: 'c2', isError: false, content: [{ type: 'text', text: 'written' }] }, meta: { diffs: [{ path: 'src/db.js' }] } } })
    harness.emit({
      seq: 13, type: 'assistant/message', surfaceOp: 'append',
      data: { turn: 3, step: 1, message: { id: 'a3', role: 'assistant', content: [{ type: 'text', text: '已改用 SQLite 本地存储，并写入 src/db.js，同时保留原有记账目标。' }] } },
    })
    harness.emit({ seq: 14, type: 'turn/end', data: { turn: 3, reason: { kind: 'done' } } })
    await wait(160)
    payload = await (await harness.call('/session', { query: { sessionId: 's1' } })).json()
    const verified = payload.state.history.at(-1)
    assert.equal(payload.state.pendingRevision, null)
    assert.equal(verified.status, 'verified')
    assert.equal(verified.verificationEvidence.basis, 'visible_output+fs_diff')
    assert.deepEqual(verified.verificationEvidence.changedPaths, ['src/db.js'])
    assert.equal(verified.verificationEvidence.failedTools, 0)
    assert.equal(verified.verificationEvidence.successfulTools, 1)
    const verifiedAudit = payload.state.audit.filter(entry => entry.event === 'decision.verified').at(-1)
    assert.equal(verifiedAudit.verificationBasis, 'visible_output+fs_diff')
    assert.equal(verifiedAudit.changedPathsCount, 1)
  } finally {
    for (const dispose of harness.cleanups) dispose()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
