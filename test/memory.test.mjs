import test from 'node:test'
import assert from 'node:assert/strict'
import {
  memoryEntryForChoice,
  memoryEntryFromDecision,
  mergeMemory,
  memoryForWorkspace,
} from '../src/host/memory.js'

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

test('memoryEntryForChoice validates input and normalizes identity fields', () => {
  assert.equal(memoryEntryForChoice({ title: '', selected: ['SQLite'] }), null)
  assert.equal(memoryEntryForChoice({ title: '   ', selected: ['SQLite'] }), null)
  assert.equal(memoryEntryForChoice({ title: '数据存储', selected: [] }), null)
  assert.equal(memoryEntryForChoice({ title: '数据存储', selected: [''] }), null)
  assert.equal(memoryEntryForChoice({ title: '数据存储', selected: ['SQLite', 3] }), null)
  assert.equal(memoryEntryForChoice({ title: '数据存储', selected: 'SQLite' }), null)
  assert.equal(memoryEntryForChoice(null), null)

  const entry = memoryEntryForChoice({
    title: ' 数据存储 ',
    selected: [' SQLite ', 'Local  DB'],
    kind: 'data_storage',
  }, { workspace: ' D:/Projects/App ', now: 100 })
  assert.deepEqual(entry, {
    id: 'mem_d:/projects/app_数据存储_sqlite|local  db',
    workspace: 'd:/projects/app',
    title: '数据存储',
    selected: ['SQLite', 'Local  DB'],
    dimension: 'practical',
    kind: 'data_storage',
    source: 'user_saved_choice',
    updatedAt: 100,
  })
})

test('saved choices dedupe across workspace/title/selection casing and keep latest update', () => {
  const first = memoryEntryForChoice({
    title: '数据存储',
    selected: ['SQLite'],
    dimension: 'practical',
  }, { workspace: 'D:/Projects/App', now: 100 })
  const second = memoryEntryForChoice({
    title: ' 数据存储 ',
    selected: [' sqlite '],
    dimension: 'value',
    kind: 'storage',
  }, { workspace: ' d:/projects/app ', now: 200 })
  assert.equal(first.id, second.id)
  const merged = mergeMemory([first], [second], { limit: 10 })
  assert.equal(merged.length, 1)
  assert.equal(merged[0].updatedAt, 200)
  assert.equal(merged[0].source, 'user_saved_choice')
  assert.equal(merged[0].dimension, 'value')
  assert.deepEqual(memoryForWorkspace(merged, 'D:/Projects/App').map(item => item.id), [first.id])
  assert.equal(memoryForWorkspace(merged, 'D:/Projects/Other').length, 0)

  const otherChoice = memoryEntryForChoice({
    title: '数据存储',
    selected: ['SQLite', 'Local  DB'],
  }, { workspace: 'D:/Projects/App', now: 300 })
  const both = mergeMemory(merged, [otherChoice], { limit: 10 })
  assert.equal(both.length, 2)
  assert.deepEqual(both.map(item => item.id).sort(), [first.id, otherChoice.id].sort())
  assert.deepEqual(both.map(item => item.selected).flat(), [['sqlite'], ['SQLite', 'Local  DB']].flat())
})
