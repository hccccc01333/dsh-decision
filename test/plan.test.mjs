import test from 'node:test'
import assert from 'node:assert/strict'
import {
  PLAN_MAX_CHARS,
  PLAN_MAX_ITEMS,
  buildPlanExtractionPrompt,
  createPlanSegment,
  extractTodos,
  isTodoWriteEvent,
  mergeObserverSegments,
  renderTodoPlan,
  sanitizeTodoList,
} from '../src/host/plan.js'

const TODOS = [
  { content: '澄清记账范围与数据模型', status: 'completed' },
  { content: '搭建项目骨架与本地存储', status: 'in_progress' },
  { content: '实现记账与分类功能', status: 'pending' },
  { content: '第二阶段：CSV 导入', status: 'pending' },
]

test('isTodoWriteEvent accepts only well-formed todo/write events', () => {
  assert.equal(isTodoWriteEvent({ seq: 3, type: 'todo/write', data: { todos: TODOS } }), true)
  assert.equal(isTodoWriteEvent({ type: 'todo/write', data: { todos: [] } }), true)

  assert.equal(isTodoWriteEvent(null), false)
  assert.equal(isTodoWriteEvent(undefined), false)
  assert.equal(isTodoWriteEvent('todo/write'), false)
  assert.equal(isTodoWriteEvent({ type: 'assistant/message', data: { todos: TODOS } }), false)
  assert.equal(isTodoWriteEvent({ type: 'todo/write' }), false)
  assert.equal(isTodoWriteEvent({ type: 'todo/write', data: {} }), false)
  assert.equal(isTodoWriteEvent({ type: 'todo/write', data: { todos: 'nope' } }), false)
  assert.equal(isTodoWriteEvent({ type: 'todo/write', data: { todos: null } }), false)
})

test('extractTodos returns normalized todos and [] for invalid events', () => {
  const valid = extractTodos({
    seq: 8,
    type: 'todo/write',
    data: {
      todos: [
        { content: '  搭建项目骨架\n与本地存储  ', status: 'in_progress' },
        { content: '实现记账与分类功能', status: 'pending' },
        { content: '第二阶段：CSV 导入', status: 'completed' },
      ],
    },
  })
  assert.deepEqual(valid, [
    { content: '搭建项目骨架 与本地存储', status: 'in_progress' },
    { content: '实现记账与分类功能', status: 'pending' },
    { content: '第二阶段：CSV 导入', status: 'completed' },
  ])

  assert.deepEqual(extractTodos({ type: 'todo/write', data: { todos: [] } }), [])
  assert.deepEqual(extractTodos({ type: 'assistant/message', data: { todos: TODOS } }), [])
  assert.deepEqual(extractTodos(null), [])
  assert.deepEqual(extractTodos({ type: 'todo/write', data: { todos: [{ content: '', status: 'pending' }] } }), [])
})

test('sanitizeTodoList converts malformed persistence into a safe list', () => {
  assert.deepEqual(sanitizeTodoList(null), [])
  assert.deepEqual(sanitizeTodoList(undefined), [])
  assert.deepEqual(sanitizeTodoList('bad'), [])
  assert.deepEqual(sanitizeTodoList({ nope: true }), [])
  assert.deepEqual(sanitizeTodoList([1, 'x', null, {}, { content: '缺状态' }]), [])
  assert.deepEqual(sanitizeTodoList([
    { content: '有效待办', status: 'pending' },
    { content: 123, status: 'pending' },
    { content: '状态非法', status: 'blocked' },
    { content: '有效待办', status: 'completed' },
  ]), [
    { content: '有效待办', status: 'pending' },
    { content: '有效待办', status: 'completed' },
  ])
  // 持久化对象形态同样可被清洗
  assert.deepEqual(sanitizeTodoList({ todos: TODOS }).length, TODOS.length)
})

test('renderTodoPlan labels statuses in list order and keeps one line per item', () => {
  const text = renderTodoPlan(TODOS)
  assert.equal(text, [
    '当前可见计划：',
    '- [完成] 澄清记账范围与数据模型',
    '- [进行中] 搭建项目骨架与本地存储',
    '- [待办] 实现记账与分类功能',
    '- [待办] 第二阶段：CSV 导入',
  ].join('\n'))
  assert.equal(renderTodoPlan(TODOS), text, 'deterministic')
  assert.equal(text.split('\n').length, TODOS.length + 1)

  const inline = renderTodoPlan([{ content: 'a\nb\tc  d', status: 'pending' }])
  assert.equal(inline, '当前可见计划：\n- [待办] a b c d')
  assert.equal(renderTodoPlan([]), '')
  assert.equal(renderTodoPlan([{ content: '  ', status: 'pending' }]), '')
})

test('renderTodoPlan caps item count and total characters', () => {
  const many = Array.from({ length: 50 }, (_, index) => ({
    content: `步骤 ${index + 1}`,
    status: index % 2 === 0 ? 'pending' : 'in_progress',
  }))
  const capped = renderTodoPlan(many)
  assert.equal(capped.split('\n').length, PLAN_MAX_ITEMS + 1)
  assert.match(capped, /步骤 30/)
  assert.doesNotMatch(capped, /步骤 31/)

  const long = Array.from({ length: 30 }, (_, index) => ({
    content: `${index}-${'长'.repeat(600)}`,
    status: 'pending',
  }))
  const clipped = renderTodoPlan(long)
  assert.ok(clipped.length <= PLAN_MAX_CHARS)
  assert.ok(clipped.endsWith('…'))
  assert.ok(clipped.startsWith('当前可见计划：\n'))
  assert.equal(clipped, renderTodoPlan(long), 'clipping is deterministic')
})

test('createPlanSegment exposes stable plan identity and drops empty plans', () => {
  const segment = createPlanSegment({ seq: 12, todos: TODOS })
  assert.equal(segment.messageId, 'plan:12')
  assert.equal(segment.source, 'plan')
  assert.equal(segment.text, renderTodoPlan(TODOS))

  assert.equal(createPlanSegment({ seq: 12, todos: [] }), null)
  assert.equal(createPlanSegment({ seq: 12, todos: [{ content: '', status: 'pending' }] }), null)
  assert.equal(createPlanSegment({ seq: 12 }), null)
  assert.equal(createPlanSegment(), null)
  assert.equal(createPlanSegment({ seq: 12, todos: null }), null)
})

test('mergeObserverSegments puts the plan first, dedupes by messageId, and joins text', () => {
  const plan = createPlanSegment({ seq: 12, todos: TODOS })
  const segments = [
    { messageId: 'a1', text: '我会先搭骨架。' },
    { messageId: 'a2', text: '骨架完成，开始实现记账。' },
  ]
  const merged = mergeObserverSegments(segments, plan)
  assert.deepEqual(merged.segments.map(item => item.messageId), ['plan:12', 'a1', 'a2'])
  assert.equal(merged.segments[0], plan)
  assert.equal(merged.agentOutput, `${plan.text}\n\n我会先搭骨架。\n\n骨架完成，开始实现记账。`)
  assert.equal(segments.length, 2, 'input segments are not mutated')

  const withStalePlan = [
    { messageId: 'a1', text: '正文一' },
    { messageId: 'plan:12', text: '当前可见计划：\n- [待办] 旧计划' },
    { messageId: 'a2', text: '正文二' },
  ]
  const deduped = mergeObserverSegments(withStalePlan, plan)
  assert.deepEqual(deduped.segments.map(item => item.messageId), ['plan:12', 'a1', 'a2'])
  assert.equal(deduped.segments[0].text, plan.text)
  assert.equal(deduped.segments.filter(item => item.messageId === 'plan:12').length, 1)
  assert.equal(
    deduped.agentOutput,
    [plan.text, '正文一', '正文二'].join('\n\n'),
  )

  const noPlan = mergeObserverSegments(segments, null)
  assert.deepEqual(noPlan.segments, segments)
  assert.equal(noPlan.agentOutput, '我会先搭骨架。\n\n骨架完成，开始实现记账。')

  assert.deepEqual(mergeObserverSegments([], null), { segments: [], agentOutput: '' })
  assert.deepEqual(mergeObserverSegments(null, plan).segments, [plan])
})

test('buildPlanExtractionPrompt carries the plan, schema, exclusion rules, and verbatim evidence rule', () => {
  const planText = renderTodoPlan(TODOS)
  const prompt = buildPlanExtractionPrompt({
    userRequest: '帮我做一个个人记账 APP。',
    history: [
      { role: 'user', text: '前端想用 React。' },
      { role: 'assistant', text: '收到，我会先搭骨架。' },
    ],
    confirmed: [{ title: '技术栈', values: ['React Web'] }],
    existing: [{
      id: 'd_abc',
      title: '数据存储',
      options: [{ id: 'o1', label: '云端数据库' }, { id: 'o2', label: 'SQLite 本地存储' }],
      defaultOptionIds: ['o1'],
    }],
    planText,
  })

  assert.equal(prompt.system, buildPlanExtractionPrompt().system, 'system prompt is constant')
  assert.match(prompt.system, /你是一个独立的 AI 计划观察器/)
  assert.match(prompt.system, /只输出 JSON/)
  assert.match(prompt.system, /范围裁剪/)
  assert.match(prompt.system, /实现层面的琐碎细节/)
  assert.match(prompt.system, /逐字复制的原文片段/)
  assert.match(prompt.system, /不得摘自对话历史/)
  assert.match(prompt.system, /能在输入中按原文找到/)
  assert.match(prompt.system, /"decisions"/)
  assert.match(prompt.system, /"verifications"/)
  assert.match(prompt.system, /"evidenceQuote"/)
  assert.match(prompt.system, /"isDefault"/)
  assert.match(prompt.system, /impact/)
  assert.match(prompt.system, /scope|范围裁剪/)

  assert.match(prompt.user, /用户原始请求：\n帮我做一个个人记账 APP。/)
  assert.match(prompt.user, /前端想用 React。/)
  assert.match(prompt.user, /技术栈：React Web/)
  assert.match(prompt.user, /\[d_abc\] 数据存储（AI 默认：云端数据库）/)
  assert.match(prompt.user, /当前 Agent 的可见计划（证据必须逐字取自下面这段文本）：/)
  assert.ok(prompt.user.includes(planText))
  assert.ok(prompt.user.indexOf(planText) > prompt.user.indexOf('当前 Agent 的可见计划'))

  const noPlan = buildPlanExtractionPrompt({ userRequest: '做点东西', planText: '' })
  assert.match(noPlan.user, /当前 Agent 的可见计划（证据必须逐字取自下面这段文本）：\n（无）/)
})
