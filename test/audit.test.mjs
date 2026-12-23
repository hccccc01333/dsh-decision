import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { apply } from '../src/host/index.js'
import { AUDIT_LIMIT, appendAudit, auditSummary } from '../src/host/audit.js'
import { DecisionStore, emptySession } from '../src/host/store.js'

const wait = (ms = 90) => new Promise(resolve => setTimeout(resolve, ms))

function makeHarness(stateDir, replies, extraConfig = {}) {
  const listeners = new Map()
  const routes = new Map()
  const cleanups = []
  let replyIndex = 0

  const session = {
    id: 's1',
    requestHeader: () => ({ config: { provider: 'provider-a', model: 'model-a' } }),
    deriveMessages: () => [],
    snapshotEvents: () => [],
  }
  const agent = {
    session,
    followup() {},
  }
  const llm = {
    listProviders: () => [{ id: 'provider-a' }],
    stream() {
      const reply = replies[Math.min(replyIndex, replies.length - 1)]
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
  return { call, cleanups, emit, session }
}

const OUTPUT = '我会使用 React 框架，数据先放云端数据库，并先部署到 Vercel 平台。'
const initialReply = JSON.stringify({
  decisions: [
    {
      title: '数据存储',
      dimension: 'practical',
      mode: 'single',
      explanation: '决定数据落在本地还是云端。',
      options: [
        { label: '云端数据库', isDefault: true },
        { label: 'SQLite 本地存储', isDefault: false },
      ],
      evidenceQuote: '数据先放云端数据库',
      scores: { impact: 88, autonomy: 92, revisionCost: 76, uncertainty: 55 },
    },
    {
      title: '前端框架',
      dimension: 'practical',
      mode: 'single',
      explanation: '确定核心界面框架。',
      options: [
        { label: 'React', isDefault: true },
        { label: 'Vue', isDefault: false },
      ],
      evidenceQuote: '我会使用 React 框架',
      scores: { impact: 80, autonomy: 85, revisionCost: 70, uncertainty: 45 },
    },
    {
      title: '部署方式',
      dimension: 'practical',
      mode: 'single',
      explanation: '确定首版上线路径。',
      options: [
        { label: 'Vercel', isDefault: true },
        { label: '自建服务器', isDefault: false },
      ],
      evidenceQuote: '部署到 Vercel 平台',
      scores: { impact: 70, autonomy: 80, revisionCost: 65, uncertainty: 40 },
    },
  ],
  verifications: [],
})

const verificationReply = JSON.stringify({
  decisions: [],
  verifications: [],
})

test('appendAudit is pure, timestamps entries, and drops the oldest beyond its cap', () => {
  const original = {
    sessionId: 's1',
    audit: Array.from({ length: AUDIT_LIMIT }, (_, index) => ({
      event: 'old.event',
      status: 'old',
      index,
    })),
  }
  const snapshot = original.audit.map(entry => ({ ...entry }))
  const next = appendAudit(original, {
    event: 'decision.detected',
    status: 'detected',
    decisionId: 'd1',
  }, { now: 123456 })

  assert.notEqual(next, original)
  assert.notEqual(next.audit, original.audit)
  assert.equal(original.audit.length, AUDIT_LIMIT)
  assert.deepEqual(original.audit, snapshot)
  assert.equal(next.audit.length, AUDIT_LIMIT)
  assert.equal(next.audit[0].index, 1)
  assert.equal(next.audit.at(-1).event, 'decision.detected')
  assert.equal(next.audit.at(-1).timestamp, 123456)

  const small = appendAudit({ sessionId: 's1' }, { event: 'first', status: 'ok' }, { limit: 2, now: 1 })
  assert.deepEqual(small.audit.map(entry => entry.event), ['first'])
  const afterSecond = appendAudit(small, { event: 'second' }, { limit: 2, now: 2 })
  assert.deepEqual(afterSecond.audit.map(entry => entry.event), ['first', 'second'])
  assert.deepEqual(appendAudit(afterSecond, { event: 'third' }, { limit: 2, now: 3 }).audit.map(entry => entry.event), ['second', 'third'])
})

test('auditSummary counts events and statuses across the persisted buffer', () => {
  const state = {
    audit: [
      { event: 'decision.detected', status: 'detected' },
      { event: 'decision.detected', status: 'detected' },
      { event: 'analysis.blocked', status: 'blocked' },
      { event: 'decisions.reset', status: 'reset' },
      { status: 'reset' },
      null,
    ],
  }
  assert.deepEqual(auditSummary(state), {
    total: 6,
    byEvent: {
      'decision.detected': 2,
      'analysis.blocked': 1,
      'decisions.reset': 1,
      unknown: 1,
    },
    byStatus: { detected: 2, blocked: 1, reset: 2 },
  })
  assert.deepEqual(auditSummary({}), { total: 0, byEvent: {}, byStatus: {} })
})

test('new sessions default to an empty audit and legacy sessions load with audit []', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-decision-audit-'))
  try {
    assert.deepEqual(emptySession('s1').audit, [])
    const store = new DecisionStore({ stateDir: dir })
    const file = store.sessionFile('legacy-no-audit')
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, JSON.stringify({
      sessionId: 'legacy-no-audit',
      decisions: [],
      history: [],
    }), 'utf8')
    const loaded = store.loadSession('legacy-no-audit')
    assert.deepEqual(loaded.audit, [])
    loaded.audit = appendAudit(loaded, {
      event: 'decisions.reset',
      status: 'reset',
      decisionCount: 0,
    }, { now: 42 }).audit
    store.saveSession(loaded)
    assert.equal(new DecisionStore({ stateDir: dir }).loadSession('legacy-no-audit').audit[0].timestamp, 42)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('public state exposes only the latest 50 audit entries while summary stays full', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-decision-audit-'))
  const store = new DecisionStore({ stateDir: dir })
  const seeded = emptySession('s1')
  seeded.audit = Array.from({ length: 60 }, (_, index) => ({
    event: 'seeded.event',
    status: 'seeded',
    index,
  }))
  store.saveSession(seeded)
  const harness = makeHarness(dir, [initialReply])
  try {
    const response = await harness.call('/session', { query: { sessionId: 's1' } })
    const payload = await response.json()
    assert.equal(payload.state.audit.length, 50)
    assert.equal(payload.state.audit[0].index, 10)
    assert.equal(payload.state.audit.at(-1).index, 59)
    assert.deepEqual(payload.state.auditSummary, {
      total: 60,
      byEvent: { 'seeded.event': 60 },
      byStatus: { seeded: 60 },
    })
  } finally {
    for (const dispose of harness.cleanups) dispose()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('lifecycle audit records detected decisions, submitted revisions, and resolved verifications', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-decision-audit-'))
  const replies = [initialReply, verificationReply]
  const harness = makeHarness(dir, replies)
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
      type: 'assistant/message',
      surfaceOp: 'append',
      data: { turn: 1, step: 1, message: { id: 'a1', role: 'assistant', content: [{ type: 'text', text: OUTPUT }] } },
    })
    harness.emit({ seq: 4, type: 'turn/end', data: { turn: 1, reason: { kind: 'done' } } })
    await wait()

    let payload = await (await harness.call('/session', { query: { sessionId: 's1' } })).json()
    const decisions = payload.state.decisions
    assert.equal(decisions.length, 3)
    const detected = payload.state.audit.filter(entry => entry.event === 'decision.detected')
    assert.equal(detected.length, 3)
    assert.deepEqual(detected.map(entry => entry.decisionId), decisions.map(decision => decision.id))
    assert.equal(detected[0].title, '数据存储')
    assert.equal(detected[0].evidence.quote, '数据先放云端数据库')
    assert.equal(detected[0].evidence.messageId, 'a1')
    assert.equal(detected[0].evidence.generationId, '1:3')
    assert.equal(typeof detected[0].priority, 'number')
    assert.equal(typeof detected[0].timestamp, 'number')
    assert.deepEqual(Object.keys(detected[0].evidence).sort(), ['generationId', 'messageId', 'quote'])

    const selections = decisions.map(decision => ({
      decisionId: decision.id,
      optionIds: [decision.options[1].id],
    }))
    payload = await (await harness.call('/apply', { body: { sessionId: 's1', selections } })).json()
    assert.equal(payload.ok, true)
    const submitted = payload.state.audit.at(-1)
    assert.equal(submitted.event, 'revision.submitted')
    assert.equal(submitted.status, 'submitted')
    assert.equal(submitted.changeCount, 3)
    assert.equal(submitted.changes.length, 3)
    assert.equal(submitted.changes[0].title, '数据存储')
    assert.deepEqual(submitted.changes[0].previousValues, ['云端数据库'])
    assert.deepEqual(submitted.changes[0].nextValues, ['SQLite 本地存储'])
    assert.equal(submitted.hasExtraNote, false)
    assert.equal(typeof submitted.timestamp, 'number')

    replies[1] = JSON.stringify({
      decisions: [],
      verifications: [
        { decisionId: decisions[0].id, fulfilled: true, reason: '新输出已改用 SQLite。' },
        { decisionId: decisions[1].id, fulfilled: false, reason: '新输出仍在使用 React。' },
        { decisionId: decisions[2].id, fulfilled: null, reason: '部署结果尚未出现。' },
      ],
    })
    harness.emit({ seq: 5, type: 'turn/start', data: { turn: 2 } })
    harness.emit({
      seq: 6,
      type: 'assistant/message',
      surfaceOp: 'append',
      data: { turn: 2, step: 1, message: { id: 'a2', role: 'assistant', content: [{ type: 'text', text: '已改用 SQLite 本地存储，其余输出暂未确认。' }] } },
    })
    harness.emit({ seq: 7, type: 'turn/end', data: { turn: 2, reason: { kind: 'done' } } })
    await wait()

    payload = await (await harness.call('/session', { query: { sessionId: 's1' } })).json()
    const verified = payload.state.audit.find(entry => entry.event === 'decision.verified')
    const notFollowed = payload.state.audit.find(entry => entry.event === 'decision.not_followed')
    const applied = payload.state.audit.find(entry => entry.event === 'decision.applied')
    assert.equal(verified.decisionId, decisions[0].id)
    assert.equal(verified.title, '数据存储')
    assert.equal(verified.reason, '新输出已改用 SQLite。')
    assert.equal(notFollowed.decisionId, decisions[1].id)
    assert.equal(notFollowed.title, '前端框架')
    assert.equal(notFollowed.reason, '新输出仍在使用 React。')
    assert.equal(applied.decisionId, decisions[2].id)
    assert.equal(applied.title, '部署方式')
    assert.equal(applied.reason, '部署结果尚未出现。')
    assert.equal(applied.pending, true)
    assert.equal(payload.state.auditSummary.byEvent['decision.verified'], 1)
    assert.equal(payload.state.auditSummary.byEvent['decision.not_followed'], 1)
    assert.equal(payload.state.auditSummary.byEvent['decision.applied'], 1)

    const persisted = new DecisionStore({ stateDir: dir }).loadSession('s1').audit
    assert.equal(persisted.filter(entry => entry.event === 'decision.detected').length, 3)
    assert.equal(persisted.some(entry => entry.event === 'revision.submitted'), true)
    assert.equal(persisted.some(entry => entry.event === 'decision.verified'), true)
  } finally {
    for (const dispose of harness.cleanups) dispose()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
