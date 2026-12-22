import test from 'node:test'
import assert from 'node:assert/strict'
import {
  emptyPreferences,
  personalizeDecisions,
  preferenceBoost,
  preferenceSummary,
  recordPreferenceEdits,
} from '../src/host/preferences.js'

const decision = (id, dimension, priority = 80) => ({
  id, title: `决策 ${id}`, dimension, priority,
})

test('recording edits updates dimension counts and recent titles', () => {
  const first = recordPreferenceEdits(emptyPreferences(), [
    decision('a', 'practical'),
    decision('b', 'value'),
  ], 10)
  assert.equal(first.changed, 2)
  assert.equal(first.preferences.dimensionEdits.practical, 1)
  assert.equal(first.preferences.dimensionEdits.value, 1)
  assert.equal(first.preferences.totalApplications, 1)
  assert.deepEqual(first.preferences.recentTitles, ['决策 a', '决策 b'])
})

test('edits in one dimension create a bounded personalized boost', () => {
  let prefs = emptyPreferences()
  prefs = recordPreferenceEdits(prefs, [decision('a', 'practical')]).preferences
  assert.equal(preferenceBoost(decision('x', 'practical'), prefs), 6)
  assert.equal(preferenceBoost(decision('x', 'value'), prefs), 0)
  assert.equal(preferenceSummary(prefs), '实际执行 ×1')
})

test('personalized sorting keeps base priority and breaks ties by preference', () => {
  let prefs = emptyPreferences()
  prefs = recordPreferenceEdits(prefs, [decision('a', 'practical')]).preferences
  const ranked = personalizeDecisions([
    decision('value', 'value', 90),
    decision('practical', 'practical', 86),
  ], prefs)
  assert.equal(ranked[0].id, 'practical')
  assert.equal(ranked[0].priority, 86)
  assert.equal(ranked[0].personalizedPriority, 92)
  assert.equal(ranked[1].personalizedPriority, 90)
})

test('empty history leaves ordering untouched', () => {
  assert.equal(preferenceSummary(emptyPreferences()), '暂无用户编辑历史，按通用优先级排序。')
  const ranked = personalizeDecisions([decision('a', 'value', 70), decision('b', 'practical', 80)], emptyPreferences())
  assert.equal(ranked[0].id, 'b')
  assert.equal(ranked[0].personalizedPriority, 80)
})
