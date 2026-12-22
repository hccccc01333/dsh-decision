import test from 'node:test'
import assert from 'node:assert/strict'
import {
  JUSTIFICATION_MAX_CHARS,
  locateQuote,
  normalizeJustification,
  parseModelJson,
  sanitizeDecision,
  validateDecision,
} from '../src/host/validate.js'

const output = '第一版先做最小可用版本，用 React 和通用组件库，数据先放云端。'

test('locateQuote finds verbatim and whitespace-collapsed evidence', () => {
  assert.equal(locateQuote(output, '用 React 和通用组件库')?.index, 12)
  const multiline = 'Line one.\nLine two.'
  assert.equal(locateQuote(multiline, 'Line one. Line two.')?.quote, 'Line one.\nLine two.')
})

test('sanitizeDecision normalizes options, scores and evidence offsets', () => {
  const decision = sanitizeDecision({
    title: '技术栈',
    dimension: 'practical',
    mode: 'single',
    explanation: '决定前端实现方式。',
    options: [
      { label: 'React', isDefault: true },
      { label: 'Vue' },
    ],
    evidenceQuote: '用 React 和通用组件库',
    scores: { impact: 90, autonomy: 90, revisionCost: 70, uncertainty: 60 },
    confidence: 0.9,
  }, {
    sessionId: 's1',
    messageId: 'm1',
    generationId: 'g1',
    agentOutput: output,
    now: 1,
    id: 'd1',
  })
  assert.equal(decision.id, 'd1')
  assert.equal(decision.priority, 81.5)
  assert.equal(decision.evidence.start, 12)
  assert.deepEqual(decision.defaultOptionIds, ['o1'])
  assert.equal(validateDecision(decision, output).valid, true)
})

test('validateDecision rejects missing evidence and bad defaults', () => {
  const decision = sanitizeDecision({
    title: '技术栈',
    mode: 'single',
    options: [{ label: 'React', isDefault: false }, { label: 'Vue', isDefault: false }],
    evidenceQuote: '不存在的证据',
  }, {
    sessionId: 's1', messageId: 'm1', generationId: 'g1', agentOutput: output, id: 'd2',
  })
  const result = validateDecision(decision, output)
  assert.equal(result.valid, false)
  assert.ok(result.errors.includes('EVIDENCE_NOT_FOUND'))
})

test('parseModelJson accepts fenced JSON and extracts an object from prose', () => {
  assert.deepEqual(parseModelJson('```json\n{"decisions":[]}\n```'), { decisions: [] })
  assert.deepEqual(parseModelJson('result: {"decisions":[],"verifications":[]} done'), { decisions: [], verifications: [] })
})

test('parseModelJson repairs missing and trailing commas after strict parse fails', () => {
  const missingComma = '{"decisions":[{"title":"A","options":[{"label":"x"},{"label":"y"}]} {"title":"B","options":[{"label":"m"},{"label":"n"}]}]}'
  assert.equal(parseModelJson(missingComma).decisions.length, 2)
  assert.equal(parseModelJson('{"decisions":[],}').decisions.length, 0)
  assert.equal(parseModelJson('{"decisions":[{"title":"A","confidence":0.8}}]}').decisions.length, 1)
})

test('justification truncates at the cap and drops text shorter than 4 chars', () => {
  const base = {
    title: '技术栈',
    mode: 'single',
    options: [{ label: 'React', isDefault: true }, { label: 'Vue', isDefault: false }],
    evidenceQuote: '用 React 和通用组件库',
  }
  const context = { sessionId: 's1', messageId: 'm1', generationId: 'g1', agentOutput: output, id: 'd3' }
  const long = sanitizeDecision({ ...base, justification: '我'.repeat(200) }, context)
  assert.equal(long.justification.length, JUSTIFICATION_MAX_CHARS)
  assert.equal(long.justification, '我'.repeat(JUSTIFICATION_MAX_CHARS))
  const short = sanitizeDecision({ ...base, justification: ' 好的 ' }, context)
  assert.equal(short.justification, '')
  assert.equal(normalizeJustification('  \n '), '')
  // justification is metadata: missing/short text never changes Valid(d).
  assert.equal(validateDecision(short, output).valid, true)
})

test('near-duplicate option labels are rejected', () => {
  const decision = sanitizeDecision({
    title: '数据存储',
    mode: 'single',
    options: [
      { label: '云端同步', isDefault: true },
      { label: '云端同步方案', isDefault: false },
    ],
    evidenceQuote: '数据先放云端',
  }, {
    sessionId: 's1', messageId: 'm1', generationId: 'g1', agentOutput: output, id: 'd4',
  })
  const result = validateDecision(decision, output)
  assert.equal(result.valid, false)
  assert.ok(result.errors.includes('NEAR_DUPLICATE_OPTION_LABEL'))
})
