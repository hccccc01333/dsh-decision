import test from 'node:test'
import assert from 'node:assert/strict'
import { CUSTOM_ID, buildChangeSet, buildRevisionText } from '../src/host/revision.js'

const state = {
  sessionId: 's1',
  activeMessageId: 'm1',
  activeGenerationId: '1:9',
  decisions: [
    {
      id: 'd1',
      title: '产品定位',
      mode: 'single',
      options: [
        { id: 'o1', label: '快速 MVP', isDefault: true },
        { id: 'o2', label: '完整商业化产品', isDefault: false },
      ],
      defaultOptionIds: ['o1'],
      selectedOptionIds: ['o1'],
    },
    {
      id: 'd2',
      title: '功能范围',
      mode: 'multiple',
      options: [
        { id: 'o1', label: '基础记账', isDefault: true },
        { id: 'o2', label: '统计报表', isDefault: true },
        { id: 'o3', label: '预算管理', isDefault: false },
      ],
      defaultOptionIds: ['o1', 'o2'],
      selectedOptionIds: ['o1', 'o2'],
    },
  ],
}

test('change set contains only cards the user actually changed', () => {
  const set = buildChangeSet({
    state,
    selections: [
      { decisionId: 'd1', optionIds: ['o2'] },
      { decisionId: 'd2', optionIds: ['o1', 'o2', 'o3'] },
    ],
    now: 10,
  })
  assert.equal(set.changes.length, 2)
  assert.deepEqual(set.changes[0].previousValues, ['快速 MVP'])
  assert.deepEqual(set.changes[0].nextValues, ['完整商业化产品'])
  assert.deepEqual(set.changes[1].nextValues, ['基础记账', '统计报表', '预算管理'])
})

test('single custom option replaces regular options', () => {
  const set = buildChangeSet({
    state,
    selections: [{ decisionId: 'd1', optionIds: [CUSTOM_ID], customValue: '先做可售卖的最小版本' }],
  })
  assert.deepEqual(set.changes[0].nextValues, ['先做可售卖的最小版本'])
  assert.equal(set.changes[0].customValue, '先做可售卖的最小版本')
})

test('multiple custom option is appended to selected capabilities', () => {
  const set = buildChangeSet({
    state,
    selections: [{ decisionId: 'd2', optionIds: ['o1', 'o3'], customValue: '账单导入' }],
  })
  assert.deepEqual(set.changes[0].nextValues, ['基础记账', '预算管理', '账单导入'])
})

test('unchanged card contributes no change', () => {
  const set = buildChangeSet({
    state,
    selections: [
      { decisionId: 'd1', optionIds: ['o1'] },
      { decisionId: 'd2', optionIds: ['o1', 'o2'] },
    ],
  })
  assert.deepEqual(set.changes, [])
})

test('revision text carries every change and the non-replay rule', () => {
  const set = buildChangeSet({
    state,
    selections: [{ decisionId: 'd1', optionIds: ['o2'] }],
  })
  const text = buildRevisionText(set)
  assert.match(text, /完整商业化产品/)
  assert.match(text, /不重复执行已经完成且不受影响的操作/)
  assert.match(text, /如果任务已经执行，基于当前状态继续修改/)
})

test('revision text is explicitly localized and can carry an extra note', () => {
  const set = buildChangeSet({
    state,
    selections: [],
    extraNote: '必须支持导出 Excel。',
  })
  assert.equal(set.changes.length, 0)
  assert.equal(set.extraNote, '必须支持导出 Excel。')
  const text = buildRevisionText(set)
  assert.match(text, /不是整段重写/)
  assert.match(text, /只修改上述决策直接影响的段落、文件或步骤/)
  assert.match(text, /侧栏没有列出的要求/)
  assert.match(text, /必须支持导出 Excel/)
})
