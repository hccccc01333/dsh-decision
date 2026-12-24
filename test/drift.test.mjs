import test from 'node:test'
import assert from 'node:assert/strict'
import { findDecisionDrift, findToolDrift, mergeFindings } from '../src/host/drift.js'
import { parsePolicy } from '../src/host/policy.js'

const policy = parsePolicy(`
decision_policy:
  prohibited:
    - delete_existing_files
  constraints:
    max_extra_cost_usd: 0.5
    preserve_public_api: true
`)

test('decision drift reports policy, constraint and changed confirmed choice', () => {
  const findings = findDecisionDrift({
    decisions: [{
      id: 'd1', title: '技术架构', policyAction: 'block', policyReasons: ['prohibited:architecture_change'],
      extraCostUsd: 2, changesPublicApi: true,
      options: [{ id: 'o1', label: 'SQLite', isDefault: true }],
    }],
    history: [{
      id: 'h1', title: '技术架构', status: 'verified', selectedOptionIds: ['o1'],
      options: [{ id: 'o1', label: 'React' }],
    }],
    policy,
  }, 10)
  const kinds = findings.map(item => item.kind)
  assert.ok(kinds.includes('policy_violation'))
  assert.ok(kinds.includes('constraint_violation'))
  assert.ok(kinds.includes('confirmed_decision_changed'))
})

test('tool drift reports prohibited call and path escape', () => {
  const findings = findToolDrift(
    { name: 'bash', arguments: JSON.stringify({ command: 'rm -rf build', path: '../secret.txt' }), seq: 5 },
    policy,
    { workspaceDir: 'D:/Projects/dsh-decision', now: 20 },
  )
  const kinds = findings.map(item => item.kind)
  assert.ok(kinds.includes('prohibited_tool_call'))
  assert.ok(kinds.includes('path_outside_workspace'))
  const safe = findToolDrift({ name: 'read', arguments: { path: 'src/index.js' }, seq: 6 }, policy, { workspaceDir: 'D:/Projects/dsh-decision' })
  assert.equal(safe.length, 0)
})

test('mergeFindings dedupes by key and caps oldest entries', () => {
  const existing = Array.from({ length: 5 }, (_, i) => ({ key: `k${i}`, detectedAt: i }))
  const merged = mergeFindings(existing, [{ key: 'k2', title: 'updated', detectedAt: 10 }], 3)
  assert.equal(merged.length, 3)
  assert.ok(merged.some(item => item.title === 'updated'))
})
