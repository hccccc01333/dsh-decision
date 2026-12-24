import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildPreviewUser,
  normalizePreviewDecision,
  parsePreviewResponse,
  parsePreviewResult,
  PREVIEW_SYSTEM,
} from '../src/host/preview.js'

test('preview prompt contains task and confirmed constraints', () => {
  const text = buildPreviewUser({
    userRequest: '帮我开发一个小说创作工具',
    history: [{ role: 'assistant', text: '之前讨论过桌面端。' }],
    confirmed: [{ title: '数据存储', values: ['SQLite'] }],
    existing: [{ title: '技术架构' }],
  })
  assert.match(text, /小说创作工具/)
  assert.match(text, /SQLite/)
  assert.match(text, /技术架构/)
  assert.match(PREVIEW_SYSTEM, /预判/)
})

test('preview response normalizes options, defaults and priority', () => {
  const previews = parsePreviewResponse(JSON.stringify({
    decisions: [{
      title: '数据存储',
      dimension: 'practical',
      kind: 'data_storage',
      mode: 'single',
      explanation: '决定离线能力。',
      justification: '我倾向 SQLite，因为要离线。',
      options: [
        { label: 'SQLite', isDefault: false },
        { label: '云端', isDefault: false },
      ],
      scores: { impact: 80, autonomy: 70, revisionCost: 60, uncertainty: 80 },
      confidence: 0.7,
    }],
  }), { now: 1 })
  assert.equal(previews.length, 1)
  assert.equal(previews[0].id, 'pv_1_1')
  assert.equal(previews[0].options[0].isDefault, true)
  assert.equal(previews[0].priority, 73.5)
})

test('invalid preview decisions are dropped and limit applies', () => {
  const previews = parsePreviewResponse(JSON.stringify({
    decisions: [
      { title: '', options: [{ label: 'A' }, { label: 'B' }] },
      { title: '只有一个选项', options: [{ label: 'A' }] },
      ...Array.from({ length: 8 }, (_, i) => ({
        title: `决策${i}`,
        options: [{ label: `A${i}`, isDefault: true }, { label: `B${i}` }],
      })),
    ],
  }))
  assert.equal(previews.length, 6)
  assert.equal(previews[0].title, '决策0')
})

test('preview prompt asks for semantic taskIntent and mixed segments', () => {
  assert.match(PREVIEW_SYSTEM, /taskIntent/)
  assert.match(PREVIEW_SYSTEM, /segments/)
  assert.match(PREVIEW_SYSTEM, /先解释 A 的原理/)
  assert.match(PREVIEW_SYSTEM, /explanation/)
  assert.match(PREVIEW_SYSTEM, /mixed/)
})

const PREVIEW_CARD = {
  title: '产品主卖定位',
  dimension: 'value',
  mode: 'single',
  justification: '先把主卖点说清楚。',
  options: [{ label: '需求探索', isDefault: true }, { label: '执行期控制', isDefault: false }],
  scores: { impact: 80, autonomy: 80, revisionCost: 60, uncertainty: 60 },
  confidence: 0.7,
}

test('parsePreviewResult returns empty decisions when the model judges the request explanatory', () => {
  const reply = JSON.stringify({
    taskIntent: {
      kind: 'explanation',
      mixed: false,
      actionable: true,
      segments: [{ role: 'explanation', actionable: true, summary: '讲解三套 UI' }],
      ignore: '三套 UI 的讲解文字',
      confidence: 0.95,
      reason: '纯元问题',
    },
    decisions: [PREVIEW_CARD, { ...PREVIEW_CARD, title: '推广渠道', options: [{ label: '家长社群' }, { label: '短视频投放' }] }],
  })
  const result = parsePreviewResult(reply, {
    userRequest: '先回答我三套 UI 分别干什么，再把插件 README 改清楚并设计推广文案',
    now: 7,
  })
  assert.deepEqual(result.decisions, [])
  assert.equal(result.taskIntent.kind, 'explanation')
  assert.equal(result.taskIntent.actionable, false)
  assert.equal(result.taskIntent.source, 'model')
  // Back-compat API must stay an array.
  assert.deepEqual(parsePreviewResponse(reply, {
    userRequest: '先回答我三套 UI 分别干什么，再把插件 README 改清楚并设计推广文案',
    now: 7,
  }), [])
})

test('parsePreviewResult uses model mixed taskIntent and keeps actionable decisions', () => {
  const reply = JSON.stringify({
    taskIntent: {
      kind: 'mixed',
      mixed: true,
      actionable: true,
      segments: [
        { role: 'explanation', actionable: false, summary: '回答三套 UI 分别干什么' },
        { role: 'artifact', actionable: true, summary: '修改 README 并设计推广文案' },
      ],
      ignore: 'UI 解说、回答框架',
      confidence: 0.91,
    },
    decisions: [{
      title: '推广渠道',
      dimension: 'practical',
      mode: 'single',
      justification: '优先家长社群。',
      options: [{ label: '家长社群', isDefault: true }, { label: '短视频投放' }],
      scores: { impact: 70, autonomy: 60, revisionCost: 40, uncertainty: 50 },
    }],
  })
  const result = parsePreviewResult(reply, {
    userRequest: '先回答我三套 UI 分别干什么，再把插件 README 改清楚并设计推广文案',
    now: 9,
  })
  assert.equal(result.taskIntent.kind, 'mixed')
  assert.equal(result.taskIntent.actionable, true)
  assert.equal(result.taskIntent.source, 'model')
  assert.equal(result.taskIntent.segments.length, 2)
  assert.equal(result.decisions.length, 1)
  assert.equal(result.decisions[0].title, '推广渠道')
})

test('parsePreviewResult falls back to heuristic intent when taskIntent is absent or invalid', () => {
  const reply = JSON.stringify({
    decisions: [{
      title: '目标用户',
      options: [{ label: '家长', isDefault: true }, { label: '学生' }],
      scores: { impact: 80, autonomy: 70, revisionCost: 50, uncertainty: 60 },
    }],
  })
  const intent = parsePreviewResult(reply, {
    userRequest: '帮我设计一个在线教育产品 PRD',
    now: 11,
  })
  assert.equal(intent.taskIntent.source, 'heuristic')
  assert.equal(intent.taskIntent.kind, 'artifact')
  assert.equal(intent.taskIntent.actionable, true)
  assert.equal(intent.decisions.length, 1)

  const invalid = parsePreviewResult(JSON.stringify({
    taskIntent: { kind: 'bogus', actionable: false },
    decisions: [{ title: '目标用户', options: [{ label: '家长' }, { label: '学生' }] }],
  }), { userRequest: '帮我设计一个在线教育产品 PRD' })
  assert.equal(invalid.taskIntent.source, 'heuristic')
  assert.equal(invalid.taskIntent.kind, 'artifact')
  assert.equal(invalid.decisions.length, 1)

  const unparseable = parsePreviewResult('not json', { userRequest: '帮我设计一个在线教育产品 PRD' })
  assert.deepEqual(unparseable.decisions, [])
  assert.equal(unparseable.taskIntent.source, 'heuristic')
  assert.equal(unparseable.taskIntent.kind, 'artifact')
})
