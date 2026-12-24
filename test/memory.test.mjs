import test from 'node:test'
import assert from 'node:assert/strict'
import { memoryEntryFromDecision, mergeMemory, memoryForWorkspace } from '../src/host/memory.js'

test('only verified user choices enter memory and merge dedupes', () => {
  const decision = {
    id: 'd1', title: '数据存储', status: 'verified', dimension: 'practical',
    options: [{ id: 'o1', label: 'SQLite' }, { id: 'o2', label: '云端' }],
    selectedOptionIds: ['o1'],
  }
  assert.equal(memoryEntryFromDecision({ ...decision, status: 'applied' }), null)
  const entry = memoryEntryFromDecision(decision, { workspace: 'D:/Projects/app', now: 100 })
  const second = memoryEntryFromDecision({ ...decision, selectedOptionIds: ['o2'] }, { workspace: 'D:/Projects/app', now: 200 })
  const merged = mergeMemory([entry], [second, entry], { limit: 10 })
  assert.equal(merged.length, 2)
  assert.deepEqual(memoryForWorkspace(merged, 'D:/Projects/app').map(item => item.selected[0]).sort(), ['SQLite', '云端'])
  assert.equal(memoryForWorkspace(merged, 'D:/Projects/other').length, 0)
})
