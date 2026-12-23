import test from 'node:test'
import assert from 'node:assert/strict'
import { evaluateToolPolicy, toPreToolDecision } from '../src/host/gate.js'
import { parsePolicy } from '../src/host/policy.js'

const policy = parsePolicy(`
decision_policy:
  id: project-rules
  prohibited:
    - delete_existing_files
    - expose_credentials
  require_approval:
    - new_dependency
`)

test('no policy allows every tool call', () => {
  const result = evaluateToolPolicy({ name: 'bash', arguments: { command: 'rm -rf x' } }, null)
  assert.equal(result.action, 'allow')
  assert.deepEqual(result.reasons, ['no_policy'])
  assert.deepEqual(toPreToolDecision(result, { name: 'bash' }), { kind: 'allow' })
})

test('prohibited file deletion is blocked', () => {
  const result = evaluateToolPolicy({ name: 'bash', arguments: { command: 'rm -rf ./build' } }, policy)
  assert.equal(result.action, 'block')
  assert.ok(result.reasons.includes('prohibited:delete_existing_files'))
  const decision = toPreToolDecision(result, { name: 'bash' })
  assert.equal(decision.kind, 'deny')
  assert.match(decision.reason, /project-rules/)
})

test('credential exposure is blocked', () => {
  const result = evaluateToolPolicy({ name: 'read_file', arguments: { path: '.env' } }, policy)
  assert.equal(result.action, 'block')
  assert.ok(result.reasons.includes('prohibited:expose_credentials'))
})

test('new dependency installation requires approval', () => {
  const result = evaluateToolPolicy({ name: 'bash', arguments: { command: 'pnpm add zod' } }, policy)
  assert.equal(result.action, 'require_approval')
  assert.ok(result.reasons.includes('require_approval:new_dependency'))
  const decision = toPreToolDecision(result, { name: 'bash' })
  assert.equal(decision.kind, 'ask')
  assert.match(decision.displayReason.zh, /决策契约/)
})

test('unrelated tool call is allowed', () => {
  const result = evaluateToolPolicy({ name: 'read_file', arguments: { path: 'src/main.ts' } }, policy)
  assert.equal(result.action, 'allow')
  assert.deepEqual(result.reasons, [])
})

test('direct tool name policy works', () => {
  const direct = parsePolicy(`
decision_policy:
  prohibited:
    - bash
`)
  const result = evaluateToolPolicy({ name: 'bash', arguments: { command: 'echo hi' } }, direct)
  assert.equal(result.action, 'block')
  assert.ok(result.reasons.includes('prohibited:bash'))
})
