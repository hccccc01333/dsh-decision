import test from 'node:test'
import assert from 'node:assert/strict'
import { locateQuote, parseModelJson, sanitizeDecision, validateDecision } from '../src/host/validate.js'
import { mergeDecisions } from '../src/host/deduplicate.js'
import { rankDecision } from '../src/host/rank.js'
import { CUSTOM_ID, buildChangeSet, buildRevisionText } from '../src/host/revision.js'
import { EXTRACT_SYSTEM, buildExtractUser } from '../src/host/prompts.js'

const OUT = '我会先做最小可用版本，前端用 React 和通用组件库，数据先放云端数据库。'
const SCORES = { impact: 85, autonomy: 95, revisionCost: 75, uncertainty: 50 }
const scenarios = []
const add = (name, run) => scenarios.push({ name, run })

const rawDecision = (over = {}) => ({
  title: '技术架构',
  dimension: 'practical',
  mode: 'single',
  explanation: '决定前端实现方式。',
  options: [
    { label: 'React Web', description: '网页应用', isDefault: true },
    { label: 'Electron 桌面应用', description: '桌面壳', tradeoff: '体积更大', isDefault: false },
    { label: 'Tauri 桌面应用', isDefault: false },
  ],
  evidenceQuote: '前端用 React 和通用组件库',
  scores: SCORES,
  confidence: 0.9,
  ...over,
})

const normalize = (over = {}, context = {}) => sanitizeDecision(rawDecision(over), {
  sessionId: 's1',
  messageId: 'm1',
  generationId: '1:3',
  agentOutput: OUT,
  now: 1,
  id: 'd1',
  ...context,
})

const existingDecision = (over = {}) => normalize({ title: '数据存储', ...over }, { id: 'd_existing' })

// 01-06 evidence
add('evidence verbatim', () => assert.equal(validateDecision(normalize(), OUT).valid, true))
add('evidence whitespace collapse', () => {
  const text = '第一段\n第二段继续'
  assert.equal(locateQuote(text, '第一段 第二段')?.quote, '第一段\n第二段')
})
add('evidence missing rejects', () => assert.ok(validateDecision(normalize({ evidenceQuote: '不存在的话' }), OUT).errors.includes('EVIDENCE_NOT_FOUND')))
add('evidence too short rejects', () => assert.ok(validateDecision(normalize({ evidenceQuote: '用' }), OUT).errors.includes('EVIDENCE_TOO_SHORT')))
add('evidence empty rejects', () => assert.ok(validateDecision(normalize({ evidenceQuote: '' }), OUT).errors.includes('EMPTY_EVIDENCE')))
add('evidence offset points into output', () => assert.equal(OUT.slice(normalize().evidence.start, normalize().evidence.end), '前端用 React 和通用组件库'))

// 07-14 options
add('insufficient options rejects', () => assert.ok(validateDecision(normalize({ options: [{ label: 'React', isDefault: true }] }), OUT).errors.includes('INSUFFICIENT_OPTIONS')))
add('duplicate labels reject', () => assert.ok(validateDecision(normalize({ options: [{ label: 'React', isDefault: true }, { label: ' react ', isDefault: false }] }), OUT).errors.includes('DUPLICATE_OPTION_LABEL')))
add('empty option label is dropped and leaves insufficient options', () => assert.ok(validateDecision(normalize({ options: [{ label: 'React', isDefault: true }, { label: ' ', isDefault: false }] }), OUT).errors.includes('INSUFFICIENT_OPTIONS')))
add('single multiple defaults normalized', () => {
  const d = normalize({ options: [{ label: 'A', isDefault: true }, { label: 'B', isDefault: true }] })
  assert.equal(d.options.filter(o => o.isDefault).length, 1)
  assert.equal(validateDecision(d, OUT).valid, true)
})
add('single no default normalized', () => {
  const d = normalize({ options: [{ label: 'A', isDefault: false }, { label: 'B', isDefault: false }] })
  assert.equal(d.options[0].isDefault, true)
})
add('multiple no default normalized', () => {
  const d = normalize({ mode: 'multiple', options: [{ label: 'A' }, { label: 'B' }] })
  assert.equal(d.options[0].isDefault, true)
})
add('multiple all defaults rejects', () => assert.ok(validateDecision(normalize({ mode: 'multiple', options: [{ label: 'A', isDefault: true }, { label: 'B', isDefault: true }] }), OUT).errors.includes('NO_ALTERNATIVE')))
add('more than eight options truncates', () => {
  const options = Array.from({ length: 10 }, (_, i) => ({ label: `选项${i}`, isDefault: i === 0 }))
  assert.equal(normalize({ options }).options.length, 8)
})

// 15-22 dedupe / confirmation
add('same title merges and keeps id', () => {
  const prior = existingDecision({ title: '数据存储' })
  const incoming = normalize({ title: '数据 存储' }, { id: 'd_new' })
  const result = mergeDecisions({ incoming: [incoming], existing: [prior] })
  assert.equal(result.decisions[0].id, 'd_existing')
})
add('duplicate in one extraction collapses', () => {
  const result = mergeDecisions({ incoming: [normalize({}, { id: 'a' }), normalize({}, { id: 'b' })], existing: [] })
  assert.equal(result.decisions.length, 1)
})
add('verified decision does not reappear', () => {
  const prior = existingDecision({ title: '技术架构' })
  prior.status = 'verified'
  assert.equal(mergeDecisions({ incoming: [normalize()], existing: [prior] }).decisions.length, 0)
})
add('applied pending decision survives empty incoming', () => {
  const prior = existingDecision({ title: '技术架构' })
  prior.status = 'applied'
  prior.userModified = true
  assert.equal(mergeDecisions({ incoming: [], existing: [prior] }).decisions.length, 1)
})
add('not_followed decision survives', () => {
  const prior = existingDecision({ title: '技术架构' })
  prior.status = 'not_followed'
  prior.userModified = true
  assert.equal(mergeDecisions({ incoming: [], existing: [prior] }).decisions.length, 1)
})
add('user selection preserved across merge', () => {
  const prior = existingDecision({ title: '技术架构' })
  prior.userModified = true
  prior.status = 'not_followed'
  prior.selectedOptionIds = ['o2']
  const merged = mergeDecisions({ incoming: [normalize()], existing: [prior] }).decisions[0]
  assert.deepEqual(merged.selectedOptionIds, [prior.options.find(o => o.label === 'Electron 桌面应用').id])
})
add('new alternative option merges into existing', () => {
  const prior = existingDecision({ title: '技术架构' })
  const merged = mergeDecisions({ incoming: [normalize()], existing: [prior] }).decisions[0]
  assert.equal(merged.options.length, 3)
})
add('incoming default flag updates existing option', () => {
  const prior = existingDecision({ title: '技术架构' })
  const incoming = normalize({ options: [
    { label: 'React Web', isDefault: false },
    { label: 'Electron 桌面应用', isDefault: true },
  ] })
  const merged = mergeDecisions({ incoming: [incoming], existing: [prior] }).decisions[0]
  assert.equal(merged.options.find(o => o.label === 'Electron 桌面应用').isDefault, true)
})

// 23-28 rank/budget-free scoring
add('rank design example 81.5', () => assert.equal(rankDecision({ impact: 90, autonomy: 90, revisionCost: 70, uncertainty: 60 }).priority, 81.5))
add('rank clamps above 100', () => assert.equal(rankDecision({ impact: 999, autonomy: 100, revisionCost: 100, uncertainty: 100 }).priority, 100))
add('rank clamps below 0', () => assert.equal(rankDecision({ impact: -5, autonomy: 0, revisionCost: 0, uncertainty: 0 }).priority, 0))
add('rank invalid defaults to 50', () => assert.equal(rankDecision({}).priority, 50))
add('rank all 100', () => assert.equal(rankDecision({ impact: 100, autonomy: 100, revisionCost: 100, uncertainty: 100 }).priority, 100))
add('rank numeric strings', () => assert.equal(rankDecision({ impact: '80', autonomy: '80', revisionCost: '80', uncertainty: '80' }).priority, 80))

// 29-38 revision
const revisionState = {
  sessionId: 's1', activeMessageId: 'm1', activeGenerationId: '1:3',
  decisions: [{
    id: 'd1', title: '技术架构', mode: 'single',
    options: [{ id: 'o1', label: 'React Web', isDefault: true }, { id: 'o2', label: 'Electron', isDefault: false }],
    defaultOptionIds: ['o1'], selectedOptionIds: ['o1'],
  }, {
    id: 'd2', title: '功能范围', mode: 'multiple',
    options: [{ id: 'o1', label: '记账', isDefault: true }, { id: 'o2', label: '统计', isDefault: true }, { id: 'o3', label: '预算', isDefault: false }],
    defaultOptionIds: ['o1', 'o2'], selectedOptionIds: ['o1', 'o2'],
  }],
}
add('single changed yields one change', () => assert.equal(buildChangeSet({ state: revisionState, selections: [{ decisionId: 'd1', optionIds: ['o2'] }] }).changes.length, 1))
add('unchanged yields empty', () => assert.deepEqual(buildChangeSet({ state: revisionState, selections: [{ decisionId: 'd1', optionIds: ['o1'] }] }).changes, []))
add('custom single replaces', () => assert.deepEqual(buildChangeSet({ state: revisionState, selections: [{ decisionId: 'd1', optionIds: [CUSTOM_ID], customValue: '原生应用' }] }).changes[0].nextValues, ['原生应用']))
add('custom multiple appends', () => assert.deepEqual(buildChangeSet({ state: revisionState, selections: [{ decisionId: 'd2', optionIds: ['o1', 'o3'], customValue: '导入' }] }).changes[0].nextValues, ['记账', '预算', '导入']))
add('multiple selection stores all labels', () => assert.deepEqual(buildChangeSet({ state: revisionState, selections: [{ decisionId: 'd2', optionIds: ['o1', 'o2', 'o3'] }] }).changes[0].nextValues, ['记账', '统计', '预算']))
add('unknown decision ignored', () => assert.equal(buildChangeSet({ state: revisionState, selections: [{ decisionId: 'nope', optionIds: ['o2'] }] }).changes.length, 0))
add('previous values are AI defaults', () => assert.deepEqual(buildChangeSet({ state: revisionState, selections: [{ decisionId: 'd1', optionIds: ['o2'] }] }).changes[0].previousValues, ['React Web']))
const revisionSet = buildChangeSet({ state: revisionState, selections: [{ decisionId: 'd1', optionIds: ['o2'] }, { decisionId: 'd2', optionIds: ['o1', 'o2', 'o3'] }] })
add('revision text carries all changes', () => assert.match(buildRevisionText(revisionSet), /Electron/) )
add('revision text forbids replay', () => assert.match(buildRevisionText(revisionSet), /不重复执行已经完成且不受影响的操作/))
add('custom value is trimmed', () => assert.equal(buildChangeSet({ state: revisionState, selections: [{ decisionId: 'd1', optionIds: [CUSTOM_ID], customValue: '  原生应用  ' }] }).changes[0].customValue, '原生应用'))

// 39-46 prompt
const promptOptions = {
  userRequest: '帮我做一个个人记账 APP，必须用 Vue。',
  history: [{ role: 'assistant', text: '上一轮讨论了账本结构。' }],
  agentOutput: OUT,
  confirmed: [{ title: '前端框架', values: ['Vue'] }],
  existing: [{ id: 'd1', title: '数据存储', defaultLabels: ['云端数据库'], options: [] }],
  pending: [{ decisionId: 'd1', title: '数据存储', previousValues: ['云端'], nextValues: ['SQLite'] }],
}
add('prompt includes user request', () => assert.match(buildExtractUser(promptOptions), /必须用 Vue/))
add('prompt includes confirmed requirements', () => assert.match(buildExtractUser(promptOptions), /前端框架：Vue/))
add('prompt includes existing default labels', () => assert.match(buildExtractUser(promptOptions), /数据存储.*云端数据库/))
add('prompt includes pending verification', () => assert.match(buildExtractUser(promptOptions), /"nextValues":\s*\[[^\]]*SQLite/))
add('prompt includes history excerpt', () => assert.match(buildExtractUser(promptOptions), /上一轮讨论了账本结构/))
add('system prompt excludes explicit user requirements', () => assert.match(EXTRACT_SYSTEM, /用户已经明确指定/))
add('overlong output is clipped', () => {
  const text = buildExtractUser({ ...promptOptions, agentOutput: 'x'.repeat(30000) })
  assert.match(text, /内容已截断/)
  assert.ok(text.length < 30000)
})
add('empty lists render placeholders', () => {
  const text = buildExtractUser({ userRequest: 'task', agentOutput: 'x', history: [], confirmed: [], existing: [], pending: [] })
  assert.match(text, /（无）/)
})

// 47-50 JSON parsing
add('parse fenced JSON', () => assert.deepEqual(parseModelJson('```json\n{"decisions":[]}\n```'), { decisions: [] }))
add('parse prose-wrapped JSON', () => assert.deepEqual(parseModelJson('结果如下 {"decisions":[]} 完成'), { decisions: [] }))
add('parse invalid JSON throws', () => assert.throws(() => parseModelJson('not json'), /no JSON object|JSON/))
add('parse nested object', () => assert.deepEqual(parseModelJson('{"a":{"b":[1,2]},"c":true}').a.b, [1, 2]))

// 51-60 domain coverage
const domains = [
  ['产品定位', 'value', '先做最小可用版本，完整商业化产品后置。', '先做最小可用版本', ['先做最小可用版本', '完整商业化产品']],
  ['视觉设计', 'preference', '界面采用通用组件库和卡片式仪表盘。', '采用通用组件库', ['通用组件库', '定制视觉']],
  ['数据口径', 'epistemic', '留存分析使用同期群口径，不采用整体平均。', '使用同期群口径', ['同期群口径', '整体平均']],
  ['核心战斗', 'practical', '战斗采用回合制卡牌，每回合抽五张牌。', '战斗采用回合制卡牌', ['回合制卡牌', '实时战斗']],
  ['小说视角', 'preference', '开头采用第一人称、现在时。', '采用第一人称、现在时', ['第一人称', '第三人称']],
  ['API 认证', 'practical', '接口认证先采用短期 JWT，刷新令牌后置。', '先采用短期 JWT', ['短期 JWT', '会话 Cookie']],
  ['部署形态', 'practical', '部署先采用单机 Docker Compose，不上 Kubernetes。', '部署先采用单机 Docker Compose', ['单机 Docker Compose', 'Kubernetes']],
  ['招聘渠道', 'value', '首轮招聘优先使用内推，不投放公开广告。', '优先使用内推', ['优先内推', '公开广告']],
  ['测试策略', 'epistemic', '回归测试优先覆盖核心支付链路，其余后置。', '优先覆盖核心支付链路', ['核心支付链路优先', '全量均匀覆盖']],
  ['运营定价', 'value', '定价采用订阅制，首月不设永久免费档。', '采用订阅制', ['订阅制', '一次性买断']],
]
for (const [title, dimension, output, quote, labels] of domains) {
  add(`domain: ${title}`, () => {
    const decision = sanitizeDecision({
      title, dimension, mode: 'single', explanation: `${title} 会影响结果。`,
      options: [{ label: labels[0], isDefault: true }, { label: labels[1], isDefault: false }],
      evidenceQuote: quote, scores: SCORES, confidence: 0.8,
    }, { sessionId: 's', messageId: 'm', generationId: 'g', agentOutput: output, id: `d_${title}`, now: 1 })
    assert.equal(validateDecision(decision, output).valid, true)
    assert.equal(decision.dimension, dimension)
  })
}

test('60 fixed regression scenarios', () => {
  assert.equal(scenarios.length, 60)
  const failures = []
  for (const scenario of scenarios) {
    try {
      scenario.run()
    } catch (error) {
      failures.push(`${scenario.name}: ${error?.message || error}`)
    }
  }
  assert.deepEqual(failures, [])
})
