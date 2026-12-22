import test from 'node:test'
import assert from 'node:assert/strict'
import { resolveConversationStage, stagePolicy } from '../src/host/stage.js'

test('conversation stage advances with turns and prior decisions', () => {
  assert.equal(resolveConversationStage({ turnCount: 1 }), 'exploratory')
  assert.equal(resolveConversationStage({ turnCount: 3 }), 'refining')
  assert.equal(resolveConversationStage({ turnCount: 7 }), 'settled')
  assert.equal(resolveConversationStage({ turnCount: 2, historyCount: 4 }), 'refining')
  assert.equal(resolveConversationStage({ turnCount: 2, historyCount: 4, revisionCount: 4 }), 'settled')
})

test('early stage auto-opens and shows the full configured set', () => {
  const policy = stagePolicy('exploratory', { maxVisibleDecisions: 5 }, { decisions: [{ priority: 40 }] })
  assert.equal(policy.autoOpen, true)
  assert.equal(policy.maxVisible, 5)
  assert.match(policy.prompt, /探索阶段/)
})

test('mid and late stages cap visible cards and only auto-open on high impact or pending', () => {
  const mid = stagePolicy('refining', { maxVisibleDecisions: 5 }, { decisions: [{ priority: 70 }] })
  assert.equal(mid.maxVisible, 3)
  assert.equal(mid.autoOpen, false)
  assert.equal(stagePolicy('refining', { maxVisibleDecisions: 5 }, { decisions: [{ priority: 90 }] }).autoOpen, true)
  assert.equal(stagePolicy('refining', { maxVisibleDecisions: 5 }, { pendingRevision: { changes: [1] } }).autoOpen, true)
  const late = stagePolicy('settled', { maxVisibleDecisions: 5 }, { decisions: [{ priority: 80 }] })
  assert.equal(late.maxVisible, 2)
  assert.equal(late.autoOpen, false)
  assert.equal(stagePolicy('settled', { maxVisibleDecisions: 5 }, { decisions: [{ priority: 95 }] }).autoOpen, true)
})

test('personalized priority influences late-stage auto-open threshold', () => {
  const policy = stagePolicy('settled', { maxVisibleDecisions: 5 }, {
    decisions: [{ priority: 88, personalizedPriority: 93 }],
  })
  assert.equal(policy.autoOpen, true)
  assert.equal(policy.highestPriority, 93)
})
