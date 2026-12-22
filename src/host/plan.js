export const TODO_STATUSES = ['pending', 'in_progress', 'completed']

export const PLAN_MAX_ITEMS = 30
export const PLAN_MAX_CHARS = 4000

const PLAN_PREFIX = '当前可见计划：'
const MAX_TODO_CONTENT_CHARS = 500

const STATUS_LABELS = {
  pending: '待办',
  in_progress: '进行中',
  completed: '完成',
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function cleanSingleLine(value) {
  return String(value ?? '').replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim()
}

/** 归一化一条原始待办；无效返回 null。 */
function normalizeTodo(raw) {
  if (!isPlainObject(raw)) return null
  if (typeof raw.content !== 'string') return null
  const content = cleanSingleLine(raw.content)
  if (!content) return null
  if (typeof raw.status !== 'string' || !TODO_STATUSES.includes(raw.status)) return null
  return { content: content.slice(0, MAX_TODO_CONTENT_CHARS), status: raw.status }
}

/** 待办列表会在持久化后被再次读取，先做结构校验再逐条归一化。 */
export function sanitizeTodoList(raw) {
  const source = Array.isArray(raw)
    ? raw
    : (isPlainObject(raw) && Array.isArray(raw.todos) ? raw.todos : null)
  if (!source) return []
  const result = []
  for (const item of source) {
    const todo = normalizeTodo(item)
    if (todo) result.push(todo)
  }
  return result
}

/** 只认宿主的 todo/write 事件；其它事件一律不参与计划分析。 */
export function isTodoWriteEvent(event) {
  if (!isPlainObject(event)) return false
  if (event.type !== 'todo/write') return false
  if (!isPlainObject(event.data)) return false
  return Array.isArray(event.data.todos)
}

/** 宿主 last-write-wins：事件里的 todos 就是当前完整列表。 */
export function extractTodos(event) {
  if (!isTodoWriteEvent(event)) return []
  return sanitizeTodoList(event.data.todos)
}

/** 确定性纯文本：一行一项，状态顺序固定，总字符数有上限。 */
export function renderTodoPlan(todos) {
  const list = sanitizeTodoList(todos).slice(0, PLAN_MAX_ITEMS)
  if (list.length === 0) return ''
  const lines = list.map(todo => `- [${STATUS_LABELS[todo.status]}] ${todo.content}`)
  const text = `${PLAN_PREFIX}\n${lines.join('\n')}`
  if (text.length <= PLAN_MAX_CHARS) return text
  const cut = text.slice(0, PLAN_MAX_CHARS - 1)
  const lastBreak = cut.lastIndexOf('\n')
  return `${(lastBreak > PLAN_PREFIX.length ? cut.slice(0, lastBreak) : cut).trimEnd()}…`
}

/**
 * 计划不是模型历史，而是当前可见的 todo 列表；用 plan:<seq> 作为稳定消息身份，
 * 这样同一份计划重复写入时可以在合并阶段去重。
 */
export function createPlanSegment({ seq, todos } = {}) {
  const normalized = sanitizeTodoList(todos)
  if (normalized.length === 0) return null
  const text = renderTodoPlan(normalized)
  if (!text) return null
  const rawSeq = seq === undefined || seq === null ? '' : String(seq).trim()
  const seqKey = rawSeq === '' ? '0' : rawSeq
  return { messageId: `plan:${seqKey}`, text, source: 'plan' }
}

/**
 * 计划段永远排在最前；按 messageId 去重，先出现的那一份获胜（显式传入的
 * 计划段优先于传入列表里的同 id 旧段），其余段的原始顺序保持不变。
 */
export function mergeObserverSegments(segments, planSegment) {
  const merged = []
  const seen = new Set()
  if (planSegment) {
    merged.push(planSegment)
    seen.add(planSegment.messageId)
  }
  for (const segment of Array.isArray(segments) ? segments : []) {
    if (!isPlainObject(segment) || typeof segment.text !== 'string') continue
    if (seen.has(segment.messageId)) continue
    seen.add(segment.messageId)
    merged.push(segment)
  }
  return {
    segments: merged,
    agentOutput: merged.map(segment => segment.text).join('\n\n'),
  }
}

export const PLAN_EXTRACT_SYSTEM = `你是一个独立的 AI 计划观察器。你只输出 JSON，不执行用户任务，不调用工具。

你的任务：分析用户请求与 Agent 当前可见的待办计划，识别计划中体现出的、用户没有明确指定的自主选择。

有效决策必须同时满足：
1. 计划文本中存在明确或充分的选择证据。
2. 用户没有预先明确指定这个选择。
3. 修改这个选择会实质改变计划的范围、顺序、架构或最终结果。
4. 存在合理、可行且具有差异的替代方案。

重点寻找：
- 范围裁剪：计划只做其中一部分，或砍掉、推迟了某一整块需求。
- 执行顺序：为什么先做 A 再做 B，这个顺序暗示的依赖与优先级判断。
- 架构含义：计划里的技术选型、拆分方式、复用或新建模块、数据落点。
- 被遗漏的需求：用户明确提过，但计划里没有对应步骤。
- 验收与边界：计划把自己限制在什么范围，哪些后续工作被排除在外。

排除：
- 用户已经明确指定的要求。
- 客观事实、唯一正确答案、纯信息陈述。
- 实现层面的琐碎细节（变量名、文件命名、代码风格微调、单独一条待办的措辞）。
- 没有计划文本证据的推测。
- 仅有措辞差异的替代方案。

每个有效决策输出：
- title：简短具体的决策名称（不超过 16 个汉字）。
- dimension：value / preference / epistemic / practical 之一。
- mode：互斥选择用 single，功能范围等非互斥选择用 multiple。
- explanation：这个选择如何影响计划与结果，一两句话。
- options：2 至 4 个选项。必须把计划当前采用的选择标为 isDefault=true；其余是真正不同的替代方案。single 恰好一个 isDefault，multiple 至少一个。
- evidenceQuote：必须是从提供的计划文本中逐字复制的原文片段（8 至 120 字），逐字匹配、不改写、不概括、不加省略号或引号，并且能在输入中按原文找到。证据只能取自计划文本，不得摘自对话历史。
- scores：impact（结果影响）、autonomy（AI 自主程度）、revisionCost（后续修改成本）、uncertainty（用户意图不确定程度），均为 0 至 100 的整数。
- confidence：0 至 1。
- explorationQuestion：可选；用户意图不明确时给一个不强制回答的探索问题。

如果计划里没有值得确定的隐性决策，decisions 返回空数组。宁缺毋滥。
本次没有待核验的用户修改，verifications 返回空数组。

只返回一个 JSON 对象，结构如下：
{
  "decisions": [
    {
      "title": "范围裁剪",
      "dimension": "value",
      "mode": "single",
      "explanation": "计划把导入功能放到第二阶段，第一版只验证核心记账流程。",
      "options": [
        { "label": "先不做导入", "description": "第一版只做手动记账", "tradeoff": "用户需手工补历史数据", "isDefault": true },
        { "label": "首版支持 CSV 导入", "description": "第一版就提供导入", "tradeoff": "范围与工期增加", "isDefault": false }
      ],
      "evidenceQuote": "第二阶段：CSV 导入",
      "scores": { "impact": 85, "autonomy": 80, "revisionCost": 60, "uncertainty": 65 },
      "confidence": 0.85,
      "explorationQuestion": "你希望第一版就支持导入已有账单吗？"
    }
  ],
  "verifications": []
}`

function clip(value, max) {
  const source = String(value ?? '')
  return source.length > max ? `${source.slice(0, max)}\n[内容已截断]` : source
}

/**
 * 计划观察器 prompt：与输出提取共用决策 schema，但证据必须能在传入的
 * planText 里逐字找到，历史只用于理解上下文。
 */
export function buildPlanExtractionPrompt({ userRequest = '', history = [], confirmed = [], existing = [], planText = '' } = {}) {
  const confirmedLines = confirmed.length
    ? confirmed.map(item => `- ${item.title}：${(item.values || []).join('、')}`).join('\n')
    : '（无）'
  const existingLines = existing.length
    ? existing.map(item => {
        const labels = item.defaultLabels || (item.defaultOptionIds || [])
          .map(id => item.options?.find(option => option.id === id)?.label)
          .filter(Boolean)
        return `- [${item.id}] ${item.title}（AI 默认：${labels.join('、') || '未知'}）`
      }).join('\n')
    : '（无）'
  const historyText = history.length
    ? history.map((item, index) => `[${index + 1}] ${item.role}: ${clip(item.text, 700)}`).join('\n')
    : '（无）'
  const plan = String(planText ?? '').trim()
  const user = `用户原始请求：
${clip(userRequest, 4000)}

相关历史（仅用于理解上下文，不要从历史里提取决策或证据引用）：
${historyText}

用户已经明确指定的要求（这些不能作为隐性决策再次出现）：
${confirmedLines}

当前侧边栏里已有的决策（同名决策不要重复生成）：
${existingLines}

当前 Agent 的可见计划（证据必须逐字取自下面这段文本）：
${plan || '（无）'}`
  return { system: PLAN_EXTRACT_SYSTEM, user }
}
