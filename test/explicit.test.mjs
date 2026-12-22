import test from 'node:test'
import assert from 'node:assert/strict'
import { filterExplicitChoices, isExplicitlyChosen } from '../src/host/explicit.js'

const decision = (options, mode = 'single') => ({ mode, options })

test('positive user-specified option suppresses the card', () => {
  const card = decision([
    { label: 'React Web', isDefault: true },
    { label: 'Vue Web', isDefault: false },
  ])
  assert.equal(isExplicitlyChosen(card, '帮我做一个网站，前端必须用 Vue Web。'), true)
})

test('negated option mention does not suppress the card', () => {
  const card = decision([
    { label: 'React Web', isDefault: true },
    { label: 'Vue Web', isDefault: false },
  ])
  assert.equal(isExplicitlyChosen(card, '不要用 Vue Web，其他你来定。'), false)
})

test('short generic labels are not used for deterministic exclusion', () => {
  const card = decision([
    { label: '记账', isDefault: true },
    { label: '统计', isDefault: false },
  ])
  assert.equal(isExplicitlyChosen(card, '帮我做一个个人记账 APP。'), false)
})

test('multiple-choice scope cards are left to the model', () => {
  const card = decision([
    { label: '基础记账', isDefault: true },
    { label: '预算管理', isDefault: false },
  ], 'multiple')
  assert.equal(isExplicitlyChosen(card, '首版必须包含基础记账。'), false)
})

test('filter reports dropped count', () => {
  const explicit = decision([{ label: 'React Web', isDefault: true }, { label: 'Vue', isDefault: false }])
  const implicit = decision([{ label: '云端数据库', isDefault: true }, { label: 'SQLite 本地存储', isDefault: false }])
  const result = filterExplicitChoices([explicit, implicit], '前端用 React Web。')
  assert.equal(result.dropped, 1)
  assert.equal(result.decisions.length, 1)
  assert.equal(result.decisions[0].options[0].label, '云端数据库')
})
