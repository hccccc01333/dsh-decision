import test from 'node:test'
import assert from 'node:assert/strict'
import { runObserver } from '../src/host/observer.js'

const OUTPUT = '我会先做最小可用版本，前端用 React 和通用组件库，数据先放云端数据库。'

const MODEL_REPLY = JSON.stringify({
  decisions: [
    {
      title: '技术架构',
      dimension: 'practical',
      mode: 'single',
      explanation: '前端采用 React，影响视觉与交付方式。',
      options: [
        { label: 'React Web', isDefault: true },
        { label: 'Electron 桌面应用', isDefault: false },
        { label: 'Tauri 桌面应用', isDefault: false },
      ],
      evidenceQuote: '前端用 React 和通用组件库',
      scores: { impact: 85, autonomy: 95, revisionCost: 75, uncertainty: 50 },
      confidence: 0.92,
      explorationQuestion: '你更希望它是网页还是桌面应用？',
    },
    {
      title: '瞎编决策',
      mode: 'single',
      options: [{ label: 'A', isDefault: true }, { label: 'B' }],
      evidenceQuote: '输出里根本没有这句话',
    },
  ],
  verifications: [{ decisionId: 'd1', fulfilled: true, reason: '已改用本地存储。' }],
})

test('observer validates evidence and reports dropped candidates', async () => {
  let capturedPrompt = ''
  const result = await runObserver({
    llm: { stream() {} },
    provider: 'p',
    model: 'm',
    input: {
      sessionId: 's1',
      messageId: 'm1',
      generationId: '1:4',
      userRequest: '帮我开发一个个人记账 APP。',
      history: [],
      agentOutput: OUTPUT,
    },
    callModel: async ({ system, user }) => {
      capturedPrompt = `${system}\n${user}`
      return MODEL_REPLY
    },
  })
  assert.equal(result.decisions.length, 1)
  assert.equal(result.decisions[0].title, '技术架构')
  assert.equal(result.validationErrors.length, 1)
  assert.match(capturedPrompt, /用户原始请求/)
  assert.match(capturedPrompt, /逐字复制/)
})

test('observer merges existing decisions and preserves user choice', async () => {
  const existing = [{
    id: 'd_existing',
    title: '技术架构',
    options: [
      { id: 'o1', label: 'React Web', isDefault: true },
      { id: 'o2', label: 'Electron 桌面应用', isDefault: false },
    ],
    defaultOptionIds: ['o1'],
    selectedOptionIds: ['o2'],
    status: 'not_followed',
    userModified: true,
  }]
  const result = await runObserver({
    llm: { stream() {} },
    provider: 'p',
    model: 'm',
    input: {
      sessionId: 's1', messageId: 'm1', generationId: '1:4',
      userRequest: '记账 APP', history: [], agentOutput: OUTPUT,
    },
    existing,
    callModel: async () => MODEL_REPLY,
  })
  assert.equal(result.decisions[0].id, 'd_existing')
  assert.deepEqual(result.decisions[0].selectedOptionIds, ['o2'])
})

test('observer fails with NO_MODEL before calling the model', async () => {
  await assert.rejects(
    runObserver({ llm: {}, provider: '', model: '', input: { agentOutput: OUTPUT }, callModel: async () => '{}' }),
    error => error.code === 'NO_MODEL',
  )
})

test('observer returns normalized model taskIntent alongside decisions', async () => {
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
      confidence: 0.9,
      reason: '先问答再改稿',
    },
    decisions: [
      {
        title: '技术架构',
        dimension: 'practical',
        mode: 'single',
        explanation: '前端采用 React，影响视觉与交付方式。',
        options: [
          { label: 'React Web', isDefault: true },
          { label: 'Electron 桌面应用', isDefault: false },
        ],
        evidenceQuote: '前端用 React 和通用组件库',
        scores: { impact: 85, autonomy: 95, revisionCost: 75, uncertainty: 50 },
        confidence: 0.92,
      },
    ],
    verifications: [],
  })
  let capturedPrompt = ''
  const result = await runObserver({
    llm: { stream() {} },
    provider: 'p',
    model: 'm',
    input: {
      sessionId: 's1', messageId: 'm1', generationId: '1:5',
      userRequest: '先回答我三套 UI 分别干什么，再把插件 README 改清楚并设计推广文案',
      history: [], agentOutput: OUTPUT,
    },
    callModel: async ({ system, user }) => {
      capturedPrompt = `${system}\n${user}`
      return reply
    },
  })
  assert.equal(result.decisions.length, 1)
  assert.equal(result.taskIntent.kind, 'mixed')
  assert.equal(result.taskIntent.actionable, true)
  assert.equal(result.taskIntent.source, 'model')
  assert.equal(result.taskIntent.confidence, 0.9)
  assert.equal(result.taskIntent.segments.length, 2)
  assert.equal(result.taskIntent.segments[0].role, 'explanation')
  assert.equal(result.taskIntent.segments[1].actionable, true)
  assert.match(capturedPrompt, /"taskIntent"/)
  assert.match(capturedPrompt, /"segments"/)
})

test('observer falls back to heuristic taskIntent when the model omits it', async () => {
  const result = await runObserver({
    llm: { stream() {} },
    provider: 'p',
    model: 'm',
    input: {
      sessionId: 's1', messageId: 'm1', generationId: '1:6',
      userRequest: '帮我设计一个在线教育产品 PRD',
      history: [], agentOutput: OUTPUT,
    },
    callModel: async () => MODEL_REPLY,
  })
  assert.equal(result.taskIntent.source, 'heuristic')
  assert.equal(result.taskIntent.kind, 'artifact')
  assert.equal(result.taskIntent.actionable, true)
  assert.equal(result.decisions.length, 1)
})
