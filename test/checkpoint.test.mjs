import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildCheckpointChoices,
  buildCheckpointPrompt,
  checkpointCategory,
  checkpointChoiceToDecision,
  findRelatedDecision,
} from '../src/host/checkpoint.js'

test('checkpoint classifies high-risk tools and builds plain choices', () => {
  assert.equal(checkpointCategory({ name: 'bash', arguments: { command: 'pnpm add redis' } }), 'new_dependency')
  assert.equal(checkpointCategory({ name: 'bash', arguments: { command: 'rm -rf build' } }), 'delete_existing_files')
  assert.equal(checkpointCategory({ name: 'read', arguments: { path: 'src/index.js' } }), null)
  const choices = buildCheckpointChoices({ name: 'bash' }, 'new_dependency', {
    options: [
      { id: 'o1', label: '引入 Redis', isDefault: true },
      { id: 'o2', label: '使用进程内缓存', isDefault: false },
    ],
  })
  assert.ok(choices.some(choice => choice.id === 'allow'))
  assert.ok(choices.some(choice => choice.id === 'alternative:o2' && choice.label === '使用进程内缓存'))
  assert.ok(choices.some(choice => choice.id === 'reject'))
  const prompt = buildCheckpointPrompt({ name: 'bash' }, 'new_dependency')
  assert.match(prompt.title, /实时确认/)
  assert.match(prompt.message, /部署复杂度/)
})

test('checkpoint choices map to allow/deny/cancel without rewriting arguments', () => {
  assert.deepEqual(checkpointChoiceToDecision('allow', '确认并继续', { name: 'bash' }), { kind: 'allow' })
  assert.deepEqual(checkpointChoiceToDecision('cancel', '取消', { name: 'bash' }), { kind: 'cancel' })
  const denied = checkpointChoiceToDecision('alternative:o2', '使用进程内缓存', { name: 'bash' })
  assert.equal(denied.kind, 'deny')
  assert.match(denied.reason, /进程内缓存/)
  assert.match(denied.reason, /重新规划/)
})

test('related decision correlation is explicitly inferred', () => {
  const exec = { name: 'bash', arguments: { command: 'pnpm add redis' } }
  const match = findRelatedDecision(exec, [
    { id: 'd1', title: '缓存方案', explanation: '考虑引入 Redis 还是进程内缓存', options: [{ label: '引入 Redis' }] },
    { id: 'd2', title: '数据存储', explanation: 'SQLite 或云端', options: [{ label: 'SQLite' }] },
  ], 'new_dependency')
  assert.equal(match.decision.id, 'd1')
  assert.equal(match.confidence, 'inferred')
  assert.match(match.reason, /redis/)
  assert.equal(match.confidence, 'inferred')
  assert.ok(['medium', 'high'].includes(match.strength))
  // Category alone must not attach an unrelated card.
  assert.equal(findRelatedDecision({ name: 'bash', arguments: { command: 'pnpm add axios' } }, [
    { id: 'd1', title: '缓存方案', explanation: '考虑引入 Redis', kind: 'new_dependency' },
  ], 'new_dependency'), null)
})

test('checkpoint categories are configurable and default stays high-risk only', () => {
  const writeTool = { name: 'write_file', arguments: { path: 'src/app.js', content: 'console.log(1)' } }
  assert.equal(checkpointCategory(writeTool), null)
  assert.equal(checkpointCategory(writeTool, ['write_files']), 'write_files')
})

test('read-only tools are not treated as architecture changes; secret reads stay gated', () => {
  assert.equal(checkpointCategory({ name: 'read', arguments: { path: 'package.json' } }), null)
  assert.equal(checkpointCategory({ name: 'read', arguments: { path: '.env' } }), 'expose_credentials')
  assert.equal(checkpointCategory({ name: 'bash', arguments: { command: 'cat package.json' } }), null)
  assert.equal(checkpointCategory({ name: 'bash', arguments: { command: 'grep name package.json' } }), null)
  assert.equal(checkpointCategory({ name: 'write', arguments: { path: 'package.json', content: '{}' } }), 'architecture_change')
  assert.equal(checkpointCategory({ name: 'bash', arguments: { command: 'pnpm add left-pad' } }), 'new_dependency')
})


test('document writes mentioning config names are not gated unless the target path is a config file', () => {
  const docWrite = { name: 'write', arguments: { path: 'docs/notes.md', content: 'Example: change package.json name or add a dockerfile entry.' } }
  assert.equal(checkpointCategory(docWrite), null)
  const configWrite = { name: 'write', arguments: { path: 'config/package.json', content: '{}' } }
  assert.equal(checkpointCategory(configWrite), 'architecture_change')
  const patchDoc = { name: 'apply_patch', arguments: { patch: '*** Update File: docs/notes.md\n+ mention package.json' } }
  assert.equal(checkpointCategory(patchDoc), null)
})
