import test from 'node:test'
import assert from 'node:assert/strict'
import { buildPreviewUser, normalizePreviewDecision, parsePreviewResponse, PREVIEW_SYSTEM } from '../src/host/preview.js'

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
