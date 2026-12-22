import test from 'node:test'
import assert from 'node:assert/strict'
import { rankDecision } from '../src/host/rank.js'

test('priority formula matches the design example', () => {
  assert.deepEqual(rankDecision({ impact: 90, autonomy: 90, revisionCost: 70, uncertainty: 60 }), {
    impact: 90,
    autonomy: 90,
    revisionCost: 70,
    uncertainty: 60,
    priority: 81.5,
  })
})

test('scores are clamped to 0..100', () => {
  assert.equal(rankDecision({ impact: 999, autonomy: -4, revisionCost: 'x', uncertainty: 100 }).priority, 65)
})
