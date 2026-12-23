import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { apply } from '../src/host/index.js'
import { DEFAULT_SETTINGS, SETTINGS_ALLOWLIST, normalizeSettings } from '../src/host/config.js'
import { DecisionStore, emptySession } from '../src/host/store.js'

const wait = (ms = 90) => new Promise(resolve => setTimeout(resolve, ms))

const OUTPUT = '我会使用 React，数据先放云端数据库。'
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

function makeHarness(stateDir, replies, extraConfig = {}) {
  const listeners = new Map()
  const routes = new Map()
  const cleanups = []
  const stats = { streamCalls: 0 }
  let replyIndex = 0
  let snapshotEvents = []

  const session = {
    id: 's1',
    requestHeader: () => ({ config: { provider: 'provider-a', model: 'model-a' } }),
    deriveMessages: () => [],
    snapshotEvents: () => snapshotEvents,
  }
  const agent = { session, followup() {} }
  const llm = {
    listProviders: () => [{ id: 'provider-a' }],
    stream() {
      stats.streamCalls += 1
      const raw = replies[Math.min(replyIndex, replies.length - 1)]
      replyIndex += 1
      const reply = typeof raw === 'string' ? { text: raw } : raw
      return (async function* generate() {
        yield { type: 'block-start', index: 0, blockType: 'text' }
        yield { type: 'text-delta', index: 0, text: reply.text }
        yield { type: 'block-end', index: 0, block: { type: 'text', text: reply.text } }
        if (reply.usage) yield { type: 'usage', usage: reply.usage }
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
    sessions: { get: id => (id === 's1' ? session : undefined), list: () => [session] },
    agents: { get: id => (id === 's1' ? agent : undefined) },
    get: service => (service === 'connection' ? connection : undefined),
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

  const emit = event => {
    for (const callback of listeners.get('session/event') || []) callback(session, event)
  }
  const call = async (suffix, options = {}) => {
    const route = routes.get(`/api/decision${suffix}`)
    assert.ok(route, `route ${suffix} registered`)
    const query = options.query ? `?${new URLSearchParams(options.query)}` : ''
    const request = new Request(`http://localhost/api/decision${suffix}${query}`, {
      method: options.method || (options.body ? 'POST' : 'GET'),
      headers: options.body ? { 'content-type': 'application/json' } : {},
      body: options.body ? JSON.stringify(options.body) : undefined,
    })
    return route.fetch(request)
  }
  return {
    call,
    cleanups,
    emit,
    session,
    setSnapshotEvents(events) { snapshotEvents = events },
    stats,
  }
}

function manualEvents(text) {
  return [
    { seq: 1, type: 'turn/start', data: { turn: 1 } },
    {
      seq: 2,
      type: 'user/message',
      surfaceOp: 'append',
      data: { role: 'user', content: [{ type: 'text', text: '帮我做一个个人记账 APP。' }], source: { kind: 'user' } },
    },
    {
      seq: 3,
      type: 'assistant/message',
      surfaceOp: 'append',
      data: { turn: 1, step: 1, message: { id: 'a1', role: 'assistant', content: [{ type: 'text', text }] } },
    },
  ]
}

test('budget settings default to unlimited, normalize to non-negative values, and are allowlisted', () => {
  assert.equal(DEFAULT_SETTINGS.budgetUsd, 0)
  assert.equal(DEFAULT_SETTINGS.budgetTokens, 0)
  assert.equal(SETTINGS_ALLOWLIST.has('budgetUsd'), true)
  assert.equal(SETTINGS_ALLOWLIST.has('budgetTokens'), true)

  const normalized = normalizeSettings({ budgetUsd: '1.25', budgetTokens: '42.6' })
  assert.equal(normalized.budgetUsd, 1.25)
  assert.equal(normalized.budgetTokens, 43)

  const clamped = normalizeSettings({ budgetUsd: -5, budgetTokens: -10 })
  assert.equal(clamped.budgetUsd, 0)
  assert.equal(clamped.budgetTokens, 0)

  const invalid = normalizeSettings({ budgetUsd: 'not-a-number', budgetTokens: NaN }, {
    ...DEFAULT_SETTINGS,
    budgetUsd: 3,
    budgetTokens: 300,
  })
  assert.equal(invalid.budgetUsd, 3)
  assert.equal(invalid.budgetTokens, 300)

  assert.equal(normalizeSettings({ budgetUsd: Infinity }).budgetUsd, 0)
  assert.equal(normalizeSettings({ budgetTokens: 3.4 }).budgetTokens, 3)
})

test('settings route persists hard budget fields and ignores unknown fields', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-decision-hard-'))
  const harness = makeHarness(dir, [firstReply])
  try {
    const response = await harness.call('/settings', {
      body: { budgetUsd: 2.5, budgetTokens: 123456, unknownField: 'ignored' },
    })
    const payload = await response.json()
    assert.equal(payload.ok, true)
    assert.equal(payload.settings.budgetUsd, 2.5)
    assert.equal(payload.settings.budgetTokens, 123456)
    assert.equal(payload.settings.unknownField, undefined)
    const persisted = new DecisionStore({ stateDir: dir }).loadSettings()
    assert.equal(persisted.budgetUsd, 2.5)
    assert.equal(persisted.budgetTokens, 123456)
  } finally {
    for (const dispose of harness.cleanups) dispose()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('hard cost budget blocks a manual observer call at the cap and audits the block', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-decision-hard-'))
  const seeded = emptySession('s1')
  seeded.usage = { calls: 1, inputTokens: 500_000, outputTokens: 0, totalTokens: 500_000, costUsd: 0 }
  new DecisionStore({ stateDir: dir }).saveSession(seeded)
  const harness = makeHarness(dir, [{ text: firstReply, usage: { inputTokens: 100, outputTokens: 50 } }], {
    inputPricePerMillion: 1,
    outputPricePerMillion: 0,
    budgetUsd: 0.5,
    budgetTokens: 0,
  })
  try {
    const response = await harness.call('/analyze', { body: { sessionId: 's1' } })
    const payload = await response.json()
    assert.equal(payload.ok, true)
    assert.equal(harness.stats.streamCalls, 0)
    assert.equal(payload.state.status, 'budget_blocked')
    assert.equal(payload.state.analysis.code, 'BUDGET_EXCEEDED')
    assert.equal(payload.state.analysis.error, 'BUDGET_EXCEEDED')
    assert.equal(payload.state.usage.costUsd, 0.5)
    assert.equal(payload.state.usage.calls, 1)

    const blocked = payload.state.audit.find(entry => entry.event === 'analysis.blocked')
    assert.ok(blocked)
    assert.equal(blocked.reason, 'BUDGET_EXCEEDED')
    assert.equal(blocked.status, 'blocked')
    assert.equal(blocked.budgetUsd, 0.5)
    assert.equal(blocked.budgetTokens, 0)
    assert.deepEqual(blocked.usage, {
      calls: 1,
      inputTokens: 500_000,
      outputTokens: 0,
      totalTokens: 500_000,
      costUsd: 0.5,
    })
    assert.equal(typeof blocked.timestamp, 'number')
    assert.equal(payload.state.auditSummary.byEvent['analysis.blocked'], 1)
    assert.equal(payload.state.auditSummary.byStatus.blocked, 1)

    const persisted = new DecisionStore({ stateDir: dir }).loadSession('s1')
    assert.equal(persisted.status, 'budget_blocked')
    assert.equal(persisted.audit.at(-1).event, 'analysis.blocked')
    assert.equal(JSON.stringify(persisted.audit).includes(OUTPUT), false)
  } finally {
    for (const dispose of harness.cleanups) dispose()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('hard token budget blocks automatic analysis and later scheduling stays quiet', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-decision-hard-'))
  const seeded = emptySession('s1')
  seeded.usage = { calls: 1, inputTokens: 0, outputTokens: 0, totalTokens: 10, costUsd: 0 }
  new DecisionStore({ stateDir: dir }).saveSession(seeded)
  const harness = makeHarness(dir, [{ text: firstReply, usage: { inputTokens: 100, outputTokens: 50 } }], {
    analysisMode: 'adaptive',
    minNewCharacters: 4,
    budgetUsd: 0,
    budgetTokens: 10,
  })
  try {
    const emitTurn = (turn, seq, messageId) => {
      harness.emit({ seq, type: 'turn/start', data: { turn } })
      harness.emit({
        seq: seq + 1,
        type: 'user/message',
        surfaceOp: 'append',
        data: { role: 'user', content: [{ type: 'text', text: '继续做记账 APP。' }], source: { kind: 'user' } },
      })
      harness.emit({
        seq: seq + 2,
        type: 'assistant/message',
        surfaceOp: 'append',
        data: { turn, step: 1, message: { id: messageId, role: 'assistant', content: [{ type: 'text', text: OUTPUT }] } },
      })
      harness.emit({ seq: seq + 3, type: 'turn/end', data: { turn, reason: { kind: 'done' } } })
    }
    emitTurn(1, 1, 'a1')
    await wait()

    let payload = await (await harness.call('/session', { query: { sessionId: 's1' } })).json()
    assert.equal(harness.stats.streamCalls, 0)
    assert.equal(payload.state.status, 'budget_blocked')
    assert.equal(payload.state.analysis.code, 'BUDGET_EXCEEDED')
    let blocked = payload.state.audit.filter(entry => entry.event === 'analysis.blocked')
    assert.equal(blocked.length, 1)
    assert.equal(blocked[0].budgetUsd, 0)
    assert.equal(blocked[0].budgetTokens, 10)
    assert.equal(blocked[0].usage.totalTokens, 10)
    assert.equal(blocked[0].source, 'completion')

    emitTurn(2, 5, 'a2')
    await wait()
    assert.equal(harness.stats.streamCalls, 0)
    payload = await (await harness.call('/session', { query: { sessionId: 's1' } })).json()
    assert.equal(payload.state.status, 'budget_blocked')
    blocked = payload.state.audit.filter(entry => entry.event === 'analysis.blocked')
    assert.equal(blocked.length, 1)
    assert.equal(payload.state.usage.calls, 1)
  } finally {
    for (const dispose of harness.cleanups) dispose()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('zero USD and zero token budgets are unlimited and never block the observer', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-decision-hard-'))
  const reply = {
    text: firstReply,
    usage: { inputTokens: 1_000_000, outputTokens: 1_000_000 },
  }
  const harness = makeHarness(dir, [reply], {
    inputPricePerMillion: 100,
    outputPricePerMillion: 100,
    budgetUsd: 0,
    budgetTokens: 0,
  })
  harness.setSnapshotEvents(manualEvents(OUTPUT))
  try {
    const response = await harness.call('/analyze', { body: { sessionId: 's1' } })
    const payload = await response.json()
    assert.equal(payload.ok, true)
    assert.equal(harness.stats.streamCalls, 1)
    assert.equal(payload.state.status, 'completed')
    assert.equal(payload.state.decisions.length, 1)
    assert.equal(payload.state.analysis.code, undefined)
    assert.equal(payload.state.usage.costUsd, 200)
    assert.equal(payload.state.usage.totalTokens, 2_000_000)
    assert.equal(payload.state.audit.some(entry => entry.event === 'analysis.blocked'), false)
    assert.equal(payload.state.audit.some(entry => entry.event === 'decision.detected'), true)
    const completed = payload.state.audit.find(entry => entry.event === 'analysis.completed')
    assert.equal(completed.model, 'provider-a/model-a')
    assert.equal(completed.tokens, 2_000_000)
    assert.equal(completed.costUsd, 200)
    assert.equal(typeof completed.dropped, 'number')
  } finally {
    for (const dispose of harness.cleanups) dispose()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('reset restores defaults and appends decisions.reset without dropping prior audit', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-decision-hard-'))
  const seeded = emptySession('s1')
  seeded.audit = [{ event: 'decision.detected', status: 'detected', decisionId: 'dReset', title: '数据存储', timestamp: 1 }]
  seeded.decisions = [{
    id: 'dReset',
    title: '数据存储',
    options: [
      { id: 'o1', label: '云端数据库', isDefault: true },
      { id: 'o2', label: 'SQLite 本地存储', isDefault: false },
    ],
    defaultOptionIds: ['o1'],
    selectedOptionIds: ['o2'],
    customValue: '自建对象存储',
    userModified: true,
    status: 'applied',
    priority: 80,
  }]
  new DecisionStore({ stateDir: dir }).saveSession(seeded)
  const harness = makeHarness(dir, [firstReply])
  try {
    const response = await harness.call('/reset', { body: { sessionId: 's1' } })
    const payload = await response.json()
    assert.equal(payload.ok, true)
    assert.equal(payload.state.decisions[0].status, 'detected')
    assert.deepEqual(payload.state.decisions[0].selectedOptionIds, ['o1'])
    assert.equal(payload.state.decisions[0].customValue, '')
    assert.equal(payload.state.decisions[0].userModified, false)
    assert.equal(payload.state.audit.length, 2)
    assert.equal(payload.state.audit[0].event, 'decision.detected')
    const reset = payload.state.audit.at(-1)
    assert.equal(reset.event, 'decisions.reset')
    assert.equal(reset.status, 'reset')
    assert.equal(reset.decisionCount, 1)
    assert.deepEqual(reset.decisions, [{ decisionId: 'dReset', title: '数据存储' }])
    assert.equal(typeof reset.timestamp, 'number')
    assert.equal(payload.state.auditSummary.byEvent['decisions.reset'], 1)
    assert.equal(payload.state.auditSummary.byStatus.reset, 1)

    const persisted = new DecisionStore({ stateDir: dir }).loadSession('s1').audit
    assert.deepEqual(persisted.map(entry => entry.event), ['decision.detected', 'decisions.reset'])
  } finally {
    for (const dispose of harness.cleanups) dispose()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
