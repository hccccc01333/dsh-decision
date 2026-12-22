import test from 'node:test'
import assert from 'node:assert/strict'
import { mergeDecisions } from '../src/host/deduplicate.js'

function decision(id, title, extra = {}) {
  return {
    id,
    title,
    mode: 'single',
    options: [
      { id: 'o1', label: '云端数据库', isDefault: true },
      { id: 'o2', label: 'SQLite 本地存储', isDefault: false },
    ],
    defaultOptionIds: ['o1'],
    selectedOptionIds: ['o1'],
    status: 'detected',
    userModified: false,
    ...extra,
  }
}

test('same-title incoming decision preserves existing id and selection', () => {
  const existing = [decision('d1', '数据存储', { userModified: true, selectedOptionIds: ['o2'], status: 'not_followed' })]
  const incoming = [decision('d2', '数据 存储', { options: [
    { id: 'o1', label: '云端数据库', isDefault: true },
    { id: 'o2', label: 'SQLite 本地存储', isDefault: false },
    { id: 'o3', label: '本地与云端混合', isDefault: false },
  ] })]
  const result = mergeDecisions({ incoming, existing, now: 5 })
  assert.equal(result.decisions.length, 1)
  assert.equal(result.decisions[0].id, 'd1')
  assert.deepEqual(result.decisions[0].selectedOptionIds, ['o2'])
  assert.equal(result.decisions[0].options.length, 3)
})

test('already-confirmed decisions never become implicit cards again', () => {
  const existing = [decision('d1', '数据存储', { userModified: true, status: 'verified', selectedOptionIds: ['o2'] })]
  const result = mergeDecisions({ incoming: [decision('d2', '数据存储')], existing })
  assert.deepEqual(result.decisions, [])
  assert.equal(result.dropped, 1)
})

test('duplicate candidates inside one extraction collapse to one card', () => {
  const result = mergeDecisions({
    incoming: [decision('d1', '数据存储'), decision('d2', '数据存储')],
    existing: [],
  })
  assert.equal(result.decisions.length, 1)
})
