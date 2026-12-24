import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildCheckpointChoices,
  buildCheckpointPrompt,
  checkpointCategory,
  checkpointChoiceToDecision,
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
