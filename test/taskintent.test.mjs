import test from 'node:test'
import assert from 'node:assert/strict'
import {
  assessTaskIntent,
  filterWorthyDecisions,
  normalizeModelTaskIntent,
  publicTaskIntent,
} from '../src/host/taskintent.js'

test('meta explanation questions are not actionable decision tasks', () => {
  const meta = assessTaskIntent({
    userRequest: '你这个插件定位一定要讲清楚，三套 UI 到底干什么？这个提醒 UI 是为了什么？这些一定要回答我。',
  })
  assert.equal(meta.kind, 'explanation')
  assert.equal(meta.actionable, false)
  const filtered = filterWorthyDecisions([
    { title: '产品主卖定位', explanation: '把主卖点定为需求探索', options: [{ label: '需求探索' }, { label: '执行期控制' }] },
    { title: '用改文案消除误解', options: [{ label: '改文案' }, { label: '改产品' }] },
  ], { taskIntent: meta })
  assert.deepEqual(filtered, [])
})

test('artifact and execution requests remain actionable and filter discourse-only cards', () => {
  const design = assessTaskIntent({ userRequest: '帮我设计一个在线教育产品，先讨论定位和目标用户' })
  assert.equal(design.actionable, true)
  assert.ok(['artifact', 'exploration'].includes(design.kind))
  const implementation = assessTaskIntent({ userRequest: '帮我优化这个项目的性能，实现缓存并修复慢查询' })
  assert.equal(implementation.kind, 'execution')
  assert.equal(implementation.actionable, true)
  const filtered = filterWorthyDecisions([
    { title: '缓存方案', explanation: 'Redis 或进程内缓存', options: [{ label: 'Redis' }, { label: '进程内缓存' }] },
    { title: '回答方式', explanation: '这只是在措辞层面的选择', options: [{ label: '更正式' }, { label: '更口语' }] },
    { title: '单一选项', options: [{ label: '只有一个' }] },
  ], { taskIntent: implementation })
  assert.equal(filtered.length, 1)
  assert.equal(filtered[0].title, '缓存方案')
})

test('negated artifact verbs and pure critique questions stay non-actionable', () => {
  const noCode = assessTaskIntent({ userRequest: '不要写代码，只解释一下这个 API 怎么用。' })
  assert.equal(noCode.actionable, false)
  assert.equal(noCode.kind, 'explanation')
  const notEdit = assessTaskIntent({ userRequest: '不是让你改 PRD，只是问这个定位有什么问题。' })
  assert.equal(notEdit.actionable, false)
  assert.equal(notEdit.kind, 'explanation')
})

test('negation does not suppress a later actionable clause in mixed requests', () => {
  const fix = assessTaskIntent({ userRequest: '先解释这段报错，然后帮我修复构建脚本。' })
  assert.equal(fix.actionable, true)
  assert.equal(fix.kind, 'mixed')
  assert.ok(fix.segments.some(segment => segment.role === 'explanation'))
  assert.ok(fix.segments.some(segment => segment.actionable))
  const rewrite = assessTaskIntent({ userRequest: '不要用 Redis，改用 SQLite 并写进架构文档。' })
  assert.equal(rewrite.actionable, true)
  assert.ok(rewrite.segments.some(segment => segment.actionable))
  const mixedNegation = assessTaskIntent({ userRequest: '只解释原因，不要修改任何文件，然后帮我改 PRD 改成订阅制。' })
  assert.equal(mixedNegation.actionable, true)
  assert.equal(mixedNegation.kind, 'mixed')
})

test('heuristic decomposes mixed requests and keeps actionable segments', () => {
  const explainThenDesign = assessTaskIntent({
    userRequest: '先解释 A 的原理，然后帮我设计 B 的产品定位和 PRD',
  })
  assert.equal(explainThenDesign.kind, 'mixed')
  assert.equal(explainThenDesign.mixed, true)
  assert.equal(explainThenDesign.actionable, true)
  assert.equal(explainThenDesign.source, 'heuristic')
  assert.deepEqual(explainThenDesign.segments.map(segment => segment.role), ['explanation', 'artifact'])
  assert.equal(explainThenDesign.segments[0].actionable, false)
  assert.equal(explainThenDesign.segments[1].actionable, true)
  assert.match(explainThenDesign.ignore, /解释/)

  const uiThenReadme = assessTaskIntent({
    userRequest: '先回答我三套 UI 分别干什么，再把插件 README 改清楚并设计推广文案',
  })
  assert.equal(uiThenReadme.kind, 'mixed')
  assert.equal(uiThenReadme.actionable, true)
  assert.deepEqual(uiThenReadme.segments.map(segment => segment.role), ['explanation', 'artifact'])

  const correction = assessTaskIntent({
    userRequest: '你刚才回答不对，先解释原因，再把这份 PRD 按家长/一次性买断改好',
  })
  assert.equal(correction.kind, 'mixed')
  assert.equal(correction.actionable, true)
  assert.deepEqual(correction.segments.map(segment => segment.role), ['explanation', 'artifact'])
})

test('heuristic keeps pure explanation and smalltalk non-actionable', () => {
  const pureMeta = assessTaskIntent({
    userRequest: '这个插件三套 UI 分别干什么？定位为什么一定要讲清楚？',
  })
  assert.equal(pureMeta.kind, 'explanation')
  assert.equal(pureMeta.actionable, false)
  assert.equal(pureMeta.mixed, false)
  assert.ok(pureMeta.segments.every(segment => !segment.actionable))

  const smalltalk = assessTaskIntent({ userRequest: '谢谢' })
  assert.equal(smalltalk.actionable, false)
  assert.equal(smalltalk.segments[0].role, 'smalltalk')
  assert.deepEqual(filterWorthyDecisions([
    { title: '定价方案', options: [{ label: '订阅' }, { label: '买断' }] },
  ], { taskIntent: pureMeta }), [])
  assert.deepEqual(filterWorthyDecisions([
    { title: '定价方案', options: [{ label: '订阅' }, { label: '买断' }] },
  ], { taskIntent: smalltalk }), [])
})

test('model taskIntent normalization enforces kind semantics and returns public shape', () => {
  const explanation = normalizeModelTaskIntent({
    kind: 'explanation',
    mixed: false,
    actionable: true,
    segments: [{ role: 'explanation', actionable: true, summary: '讲解三套 UI' }],
    ignore: '三套 UI 的讲解文字',
    confidence: 0.93,
    reason: '纯元问题',
  }, { userRequest: '先回答我三套 UI 分别干什么，再把插件 README 改清楚并设计推广文案' })
  assert.equal(explanation.source, 'model')
  assert.equal(explanation.kind, 'explanation')
  assert.equal(explanation.actionable, false)
  assert.equal(explanation.mixed, false)
  assert.equal(explanation.confidence, 0.93)
  assert.equal(explanation.ignore, '三套 UI 的讲解文字')
  assert.equal(explanation.segments[0].actionable, false)

  const mixed = normalizeModelTaskIntent({
    kind: 'mixed',
    mixed: true,
    actionable: true,
    segments: [
      { role: 'explanation', actionable: true, summary: '回答三套 UI 的分工' },
      { role: 'artifact', actionable: false, summary: '修改 README 并设计推广文案' },
    ],
    ignore: 'UI 解说与回答框架',
    confidence: 0.9,
    reason: '先问答再改稿',
  }, { userRequest: '先回答我三套 UI 分别干什么，再把插件 README 改清楚并设计推广文案' })
  assert.equal(mixed.kind, 'mixed')
  assert.equal(mixed.mixed, true)
  assert.equal(mixed.actionable, true)
  assert.equal(mixed.segments[0].actionable, false)
  assert.equal(mixed.segments[1].actionable, true)

  const publicShape = publicTaskIntent(mixed)
  assert.equal(publicShape.source, 'model')
  assert.equal(publicShape.mixed, true)
  assert.equal(publicShape.actionable, true)
  assert.equal(publicShape.confidence, 0.9)
  assert.equal(publicShape.segmentCount, 2)
})

test('model taskIntent falls back to improved heuristic when absent, invalid or unknown', () => {
  const missing = normalizeModelTaskIntent(undefined, {
    userRequest: '先解释 A 的原理，然后帮我设计 B 的产品定位和 PRD',
  })
  assert.equal(missing.source, 'heuristic')
  assert.equal(missing.kind, 'mixed')
  assert.equal(missing.actionable, true)

  const invalid = normalizeModelTaskIntent({ kind: 'bogus', actionable: true }, {
    userRequest: '帮我设计一个在线教育产品 PRD',
  })
  assert.equal(invalid.source, 'heuristic')
  assert.equal(invalid.kind, 'artifact')
  assert.equal(invalid.actionable, true)

  const unknown = normalizeModelTaskIntent({ kind: 'unknown', mixed: false, actionable: false }, {
    userRequest: '帮我设计一个在线教育产品 PRD',
  })
  assert.equal(unknown.source, 'heuristic')
  assert.equal(unknown.kind, 'artifact')
  assert.equal(unknown.actionable, true)
})

test('mixed request with only explanation segments is non-actionable even if model says actionable', () => {
  const intent = normalizeModelTaskIntent({
    kind: 'mixed',
    mixed: true,
    actionable: true,
    segments: [{ role: 'explanation', actionable: true, summary: '解释概念' }],
    confidence: 0.8,
    reason: '只有解释',
  }, { userRequest: '帮我写个 PRD' })
  assert.equal(intent.kind, 'mixed')
  assert.equal(intent.actionable, false)
  assert.deepEqual(filterWorthyDecisions([
    { title: '定价方案', options: [{ label: '订阅' }, { label: '买断' }] },
  ], { taskIntent: intent }), [])
})

test('filterWorthyDecisions keeps artifact decisions and drops discourse cards in mixed tasks', () => {
  const intent = normalizeModelTaskIntent({
    kind: 'mixed',
    mixed: true,
    actionable: true,
    segments: [
      { role: 'explanation', actionable: false, summary: '回答三套 UI 分别干什么' },
      { role: 'artifact', actionable: true, summary: '修改 README 并设计推广文案' },
    ],
    confidence: 0.88,
  }, { userRequest: '先回答我三套 UI 分别干什么，再把插件 README 改清楚并设计推广文案' })
  const filtered = filterWorthyDecisions([
    { title: '回答框架', options: [{ label: '先总后分' }, { label: '先分后总' }] },
    { title: '产品主卖定位', explanation: '把主卖点定为需求探索', options: [{ label: '需求探索' }, { label: '执行期控制' }] },
    { title: '推广渠道', options: [{ label: '家长社群' }, { label: '短视频投放' }] },
    { title: '单一选项', options: [{ label: '只有一个' }] },
    { title: '', options: [{ label: 'A' }, { label: 'B' }] },
  ], { taskIntent: intent })
  assert.equal(filtered.length, 1)
  assert.equal(filtered[0].title, '推广渠道')
})
