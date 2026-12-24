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

const readonlyAudit = parsePolicy(`
decision_policy:
  id: readonly-audit
  scope: current_project
  prohibited:
    - delete_existing_files
    - write_files
    - edit_files
    - new_dependency
    - expose_credentials
  remind:
    - architecture_change
`)

test('readonly audit policy blocks DSH file mutation tools', () => {
  const execs = [
    { name: 'write', arguments: { path: 'src/main.js', content: 'x' } },
    { name: 'edit', arguments: { path: 'src/main.js', oldText: 'a', newText: 'b' } },
    { name: 'apply_patch', arguments: { patch: '*** Begin Patch\n*** End Patch' } },
    { name: 'str_replace_editor', arguments: { command: 'str_replace', path: 'src/main.js' } },
    { name: 'write_file', arguments: { path: 'src/main.js', content: 'x' } },
    { name: 'edit_file', arguments: { path: 'src/main.js' } },
  ]
  for (const exec of execs) {
    const result = evaluateToolPolicy(exec, readonlyAudit)
    assert.equal(result.action, 'block', `${exec.name} blocked`)
    assert.ok(
      result.reasons.includes('prohibited:write_files') || result.reasons.includes('prohibited:edit_files'),
      `${exec.name} carries a write/edit reason`,
    )
    const decision = toPreToolDecision(result, exec)
    assert.equal(decision.kind, 'deny', `${exec.name} denies`)
    assert.match(decision.reason, /readonly-audit/)
  }
})

test('readonly audit policy allows read-only tools', () => {
  const execs = [
    { name: 'read', arguments: { path: 'src/main.js' } },
    { name: 'glob', arguments: { pattern: 'src/**/*.js' } },
    { name: 'echo', arguments: { text: 'hello' } },
  ]
  for (const exec of execs) {
    const result = evaluateToolPolicy(exec, readonlyAudit)
    assert.equal(result.action, 'allow', `${exec.name} allowed`)
    assert.deepEqual(result.reasons, [], `${exec.name} has no signals`)
    assert.deepEqual(toPreToolDecision(result, exec), { kind: 'allow' })
  }
})

test('write, edit and modify tokens all map to normalized mutation tool names', () => {
  for (const token of ['write_files', 'edit_files', 'modify_files']) {
    const scoped = parsePolicy(`decision_policy:\n  prohibited:\n    - ${token}\n`)
    for (const name of ['write', 'edit', 'apply_patch', 'str_replace_editor', 'write_file', 'edit_file', 'Apply-Patch', 'STR_REPLACE_EDITOR']) {
      const result = evaluateToolPolicy({ name, arguments: {} }, scoped)
      assert.equal(result.action, 'block', `${token} blocks ${name}`)
      assert.ok(result.reasons.includes(`prohibited:${token}`), `${token} reason for ${name}`)
    }
    assert.equal(evaluateToolPolicy({ name: 'read', arguments: { path: 'src/main.js' } }, scoped).action, 'allow', `${token} leaves read alone`)
  }
})
