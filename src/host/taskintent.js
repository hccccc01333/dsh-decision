/** Semantic + heuristic task-intent gate. Pure plugin inference, not a host fact. */

export const TASK_INTENT_KINDS = Object.freeze(['artifact', 'exploration', 'execution', 'explanation', 'mixed', 'unknown'])
export const INTENT_SEGMENT_ROLES = Object.freeze(['explanation', 'artifact', 'exploration', 'execution', 'smalltalk'])

const ACTIONABLE_ROLES = new Set(['artifact', 'exploration', 'execution'])

export const TASK_INTENT_META = Object.freeze({
  artifact: { label: '产出任务', actionable: true, reason: '请求要求产出方案/文档/设计/代码等持续交付物' },
  exploration: { label: '需求探索', actionable: true, reason: '请求在讨论需求、定位或设计空间' },
  execution: { label: '执行任务', actionable: true, reason: '请求在实现、修复或优化实际产物' },
  explanation: { label: '解释/问答', actionable: false, reason: '请求是在问概念、原因、用法或元讨论，不是要形成需要确认的交付物' },
  mixed: { label: '混合任务', actionable: true, reason: '请求混合了解释/元讨论与可执行交付，只从可执行片段提取决策' },
  unknown: { label: '一般对话', actionable: true, reason: '未明确识别为纯解释，保留原有策略但由观察器严格筛选' },
})

const MIXED_IGNORE = '解释、元讨论、状态汇报、纠错语气与闲聊片段不产生决策；只从产出/探索/执行片段提取。'
const EXPLANATION_IGNORE = '全部片段均为解释、元讨论、状态或闲聊，不提取任何决策。'

const EXPLANATION_PATTERN = /(是什么|什么意思|为什么|为何|干什么|有什么用|起什么作用|怎么理解|怎么解释|讲讲|解释一下|解释|说明一下|讲清楚|讲明白|是不是|对吧|能\s*get|懂不懂|区别是什么|有哪些区别|怎么用|如何使用|如何理解|有没有用|有用吗|能不能|是否可以|你觉得|你认为|怎么看|有什么问题|哪里不对|哪里有问题|是否合理|怎么样|回答我|先回答|回答不对|答非所问|刚才.*不对|你.*错了|重新回答|说说|看看|是怎么|是怎样的|怎么分工|如何分工|各自.*(干什么|作用|职责)|吗\s*[？?]?\s*$)/i

const NEGATED_ACTION_PATTERN = /(?:不要|别|不用|无需|不需要|不必|不是让你|不是要你|没让你|不用帮我|不要帮我|别帮我)[^，,。！？!?；;\n]{0,32}/gi

const QUESTION_PATTERN = /(怎么|如何|为什么|为何|是什么|什么意思|有什么用|干什么|区别|是否|能不能|可以吗|有什么问题|哪里不对|哪里有问题|是否合理|怎么样|吗\s*[？?]?\s*$|[？?]\s*$)/i

const ARTIFACT_ACTION_PATTERN = /(设计|撰写|起草|制定|规划|编写|编码|写一篇|写一个|写个|写一份|写[/或]?改|写.{0,8}(?:方案|文档|报告|代码|PRD|README|文案|计划|剧本|清单|手册)|改好|改清楚|改成|改一下|改写|重写|修改|修订|更新|完善|补全|润色|校对|调整|整理|梳理|实现|开发|搭建|创建|生成|重构|修复|部署|优化|迁移|升级|做一个|做个|画出|输出.{0,8}(?:文档|方案|PRD|文案|代码|清单)|出.{0,6}方案|编写.{0,8}接口|新增|添加|补上|产出|落地)/i

const ARTIFACT_NOUN_CHANGE_PATTERN = /(?:PRD|需求文档|方案|文档|报告|代码|README|readme|文案|设计稿|原型|标书|路线图|手册|计划)[^。！？!?；;]{0,24}(?:写|改|做|出|整理|梳理|完善|补全|更新|修改|修订|重写|改写|润色|校对|优化|修复|实现|开发|落地)/

const CHANGE_BEFORE_NOUN_PATTERN = /(?:写|改|做|出|设计|撰写|起草|制定|规划|编写|生成|整理|梳理|完善|补全|更新|修改|修订|重写|改写|润色|校对|优化|修复|实现|开发|落地|给|来一?[个份版])[^。！？!?；;]{0,16}(?:PRD|需求文档|方案|文档|报告|代码|README|readme|文案|设计稿|原型|标书|路线图|手册|计划)/

/** A clause is robustly imperative when it clearly asks for a change/production. */
const IMPERATIVE_ARTIFACT_PATTERN = /(帮我(写|改|做|设计|实现|开发|搭|创建|生成|重构|修复|部署|优化|整理|梳理|完善|补|更新|修改|修订|重写|改写|润色|校对|规划|制定|起草|编写|画|出)|请(你)?(帮我)?(写|改|做|设计|实现|开发|创建|生成|修复|优化|整理|完善)|把[^。！？!?；;]{1,40}(改|写|做|设计|实现|整理|更新|修改|重写|优化|修复|补|新增)|改这个|改这份|改一下|改掉|改好|改清楚|改成|修改|重写|改写|优化一下|完善|补全|调整|更新|写一份|写一篇|写个|写一个|做一个|做个|设计一|设计一下|设计.{0,12}(?:文案|方案|PRD|需求|文档|产品|原型|海报|界面|UI|架构|路线图|计划|推广)|重构|修复|部署|迁移|升级|新增|添加|产出|起草|撰写|制定|编写)/i

const EXECUTION_PATTERN = /(实现|开发|重构|修复|部署|优化|迁移|升级|写代码|改代码|编码|调试|安装|编译|跑测试|refactor|implement|deploy|fix\b|debug|patch\b)/i

const EXPLORATION_PATTERN = /(讨论|探索|头脑风暴|需求分析|需求梳理|产品定位|目标用户|用户画像|价值主张|商业模式|核心功能|产品形态|功能取舍|技术选型|系统设计|方案设计|架构设计|方案对比|比较.*方案|评估.*方案|规划|路线图|PRD|需求文档|竞品分析|市场分析|用户研究|调研报告|小说|剧情|人物设定|世界观|角色设定|章节|大纲|指标口径|分析维度|统计方法|研究假设|实验设计|定位和目标用户)/i

const META_SELF_PATTERN = /(这个插件|你的插件|刚才.*(回答|界面|UI|卡片|提醒|预检)|三套\s*UI|侧栏|卡片|提醒\s*UI|预检|定位.*插件|产品主卖点|这个提醒)/i

const META_STATUS_PATTERN = /(回答不对|答非所问|刚才.*不对|你.*错了|重新回答|你刚才.*回答)/i

const SMALLTALK_PATTERN = /^(你好|您好|嗨|hi|hello|谢谢|多谢|感谢|好的|好|嗯|哦|哈哈|辛苦了|收到|明白|知道了|可以|行|ok|okay|thanks|thank you)[\s!！。.~～]*$/i

const CLAUSE_SPLIT_PATTERN = /(?:[。！？!?；;\n]+|(?:然后|接着|接下来|另外|此外|同时|顺便|之后|最后)|再(?=帮|把|给|写|改|做|设|实|回|解|看|补|来|生成|整理|检查|优|设计)|(?:then|also|next|finally|after that)\b)/i

function trimClause(value) {
  return String(value ?? '').replace(/^[\s，,、：:]+|[\s，,、：:]+$/g, '').trim()
}

function clipSummary(text) {
  return text.length > 80 ? `${text.slice(0, 80)}…` : text
}

function hasArtifactAction(text) {
  return ARTIFACT_ACTION_PATTERN.test(text) || ARTIFACT_NOUN_CHANGE_PATTERN.test(text) || CHANGE_BEFORE_NOUN_PATTERN.test(text)
}

function classifySegment(text) {
  const t = trimClause(text)
  if (!t) return null
  const summary = clipSummary(t)
  if (SMALLTALK_PATTERN.test(t)) return { role: 'smalltalk', actionable: false, summary }
  // "不要写代码 / 不是让你改 PRD" must not be treated as an artifact request.
  // Remove only the negated span (up to the next comma/punctuation) so a later
  // "改成订阅制" in the same sentence still remains actionable.
  const stripped = t.replace(NEGATED_ACTION_PATTERN, '').trim()
  if (!stripped) return { role: 'explanation', actionable: false, summary }
  const question = QUESTION_PATTERN.test(stripped)
  const imperative = IMPERATIVE_ARTIFACT_PATTERN.test(stripped)
  const action = hasArtifactAction(stripped)
  const execution = EXECUTION_PATTERN.test(stripped) && (action || /(写代码|改代码|编码|调试|跑测试|编译|安装|部署|重构|修复)/.test(stripped))
  const explainMarker = EXPLANATION_PATTERN.test(t) || META_SELF_PATTERN.test(t) || META_STATUS_PATTERN.test(t)
  if (question && !imperative) return { role: 'explanation', actionable: false, summary }
  if (explainMarker && !imperative) return { role: 'explanation', actionable: false, summary }
  if (action) return { role: execution ? 'execution' : 'artifact', actionable: true, summary }
  if (execution) return { role: 'execution', actionable: true, summary }
  if (EXPLORATION_PATTERN.test(t)) return { role: 'exploration', actionable: true, summary }
  return null
}

function heuristicIntent(kind, { segments = [], ignore = '', confidence = 0.6, reason } = {}) {
  const meta = kind === 'mixed' ? TASK_INTENT_META.mixed : TASK_INTENT_META[kind]
  return {
    kind,
    label: meta.label,
    actionable: meta.actionable,
    reason: reason ?? meta.reason,
    mixed: kind === 'mixed',
    segments,
    ignore,
    confidence,
    source: 'heuristic',
  }
}

/**
 * Heuristic fallback: split the request into clauses, classify each clause by
 * semantic role, and aggregate. Pure explanation/meta/smalltalk requests are
 * non-actionable; a request with any actionable clause stays actionable and
 * becomes `mixed` when there is more than one intent segment.
 */
export function assessTaskIntent({ userRequest = '', agentOutput = '' } = {}) {
  const request = String(userRequest || '').trim().slice(0, 4000)
  if (!request) {
    return heuristicIntent('unknown', { ignore: '', confidence: 0.3, reason: TASK_INTENT_META.unknown.reason })
  }
  const clauses = request.split(CLAUSE_SPLIT_PATTERN).map(trimClause).filter(Boolean)
  const segments = []
  let unknownCount = 0
  for (const clause of clauses) {
    const segment = classifySegment(clause)
    if (segment) segments.push(segment)
    else unknownCount += 1
  }
  const actionableSegments = segments.filter(segment => segment.actionable)
  if (actionableSegments.length > 0) {
    if (segments.length > 1 || unknownCount > 0) {
      return heuristicIntent('mixed', {
        segments,
        ignore: MIXED_IGNORE,
        confidence: 0.62,
        reason: TASK_INTENT_META.mixed.reason,
      })
    }
    return heuristicIntent(actionableSegments[0].role, { segments, ignore: '', confidence: 0.62 })
  }
  if (unknownCount > 0 || segments.length === 0) {
    return heuristicIntent('unknown', { segments, ignore: '', confidence: 0.35 })
  }
  return heuristicIntent('explanation', {
    segments,
    ignore: EXPLANATION_IGNORE,
    confidence: 0.68,
  })
}

function clampConfidence(value, fallback = 0.6) {
  const number = Number(value)
  if (!Number.isFinite(number)) return fallback
  return Math.min(1, Math.max(0, number))
}

function normalizeIntentSegments(rawSegments) {
  if (!Array.isArray(rawSegments)) return []
  const result = []
  for (const item of rawSegments) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue
    const role = typeof item.role === 'string' ? item.role.trim().toLowerCase() : ''
    if (!INTENT_SEGMENT_ROLES.includes(role)) continue
    result.push({
      role,
      // Role semantics win over the model's redundant actionable flag.
      actionable: ACTIONABLE_ROLES.has(role),
      summary: typeof item.summary === 'string' ? item.summary.trim().slice(0, 160) : '',
    })
    if (result.length >= 16) break
  }
  return result
}

/**
 * Normalize the semantic `taskIntent` emitted by the observer/preview model.
 * Absent, invalid or `unknown` model intents fall back to the improved heuristic.
 * Returns `{kind,label,actionable,reason,mixed,segments,ignore,confidence,source}`.
 */
export function normalizeModelTaskIntent(raw, { userRequest = '', agentOutput = '' } = {}) {
  const fallback = () => assessTaskIntent({ userRequest, agentOutput })
  let candidate = raw
  if (
    candidate && typeof candidate === 'object' && !Array.isArray(candidate)
    && !Object.hasOwn(candidate, 'kind') && candidate.taskIntent && typeof candidate.taskIntent === 'object'
  ) {
    candidate = candidate.taskIntent
  }
  if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) return fallback()
  const rawKind = typeof candidate.kind === 'string' ? candidate.kind.trim().toLowerCase() : ''
  if (!TASK_INTENT_KINDS.includes(rawKind) || rawKind === 'unknown') return fallback()

  const segments = normalizeIntentSegments(candidate.segments)
  const flaggedMixed = candidate.mixed === true
  let kind = rawKind
  if (rawKind !== 'explanation' && (rawKind === 'mixed' || flaggedMixed)) kind = 'mixed'

  let actionable
  if (kind === 'explanation') {
    actionable = false
  } else if (kind === 'mixed') {
    if (segments.length > 0) actionable = segments.some(segment => segment.actionable)
    else if (typeof candidate.actionable === 'boolean') actionable = candidate.actionable
    else actionable = fallback().actionable
  } else {
    // artifact / exploration / execution are actionable by definition.
    actionable = true
  }

  const meta = TASK_INTENT_META[kind]
  const ignore = typeof candidate.ignore === 'string' && candidate.ignore.trim()
    ? candidate.ignore.trim().slice(0, 400)
    : (kind === 'explanation' ? EXPLANATION_IGNORE : kind === 'mixed' ? MIXED_IGNORE : '')
  const reason = typeof candidate.reason === 'string' && candidate.reason.trim()
    ? candidate.reason.trim().slice(0, 240)
    : meta.reason
  return {
    kind,
    label: kind === 'mixed' && !actionable ? '解释/问答' : meta.label,
    actionable,
    reason,
    mixed: kind === 'mixed',
    segments,
    ignore,
    confidence: clampConfidence(candidate.confidence, 0.6),
    source: 'model',
  }
}

/** Stable public summary for state/API/audit consumers. */
export function publicTaskIntent(intent) {
  if (!intent || typeof intent !== 'object') return null
  const segments = Array.isArray(intent.segments) ? intent.segments : []
  const confidence = Number(intent.confidence)
  return {
    kind: intent.kind || 'unknown',
    label: intent.label || TASK_INTENT_META.unknown.label,
    actionable: intent.actionable !== false,
    reason: intent.reason || '',
    mixed: intent.mixed === true,
    source: intent.source === 'model' ? 'model' : 'heuristic',
    confidence: Number.isFinite(confidence) ? confidence : null,
    segmentCount: segments.length,
    ignore: intent.ignore || '',
  }
}

const NON_ARTIFACT_DECISION_PATTERN = /(回答方式|回答框架|回答结构|回答顺序|回答策略|回答口吻|回答重点|回答风格|解释方式|解释框架|解释顺序|解释重点|解释口吻|论述|论述角度|论述框架|措辞|措辞定位|语气|表达方式|文案语气|对话风格|答案结构|如何组织回答|怎么组织回答|侧栏卡片|提醒方式|产品主卖点|主卖定位|主文案定位|叙事口吻|说明方式|说明顺序|解说方式|论证方式)/i

/**
 * Deterministic worthiness filter applied to parsed observer/preview decisions.
 * - non-actionable tasks (including model-judged explanation/meta) => zero cards
 * - rejects options that are not a real fork, and discourse-only "choices"
 */
export function filterWorthyDecisions(decisions = [], { taskIntent, userRequest = '' } = {}) {
  const intent = taskIntent || assessTaskIntent({ userRequest })
  if (!intent.actionable) return []
  const seen = new Set()
  return (Array.isArray(decisions) ? decisions : []).filter(decision => {
    if (!decision || typeof decision.title !== 'string' || !decision.title.trim()) return false
    if (NON_ARTIFACT_DECISION_PATTERN.test(decision.title) || NON_ARTIFACT_DECISION_PATTERN.test(String(decision.explanation || ''))) return false
    const labels = (decision.options || []).map(option => String(option?.label || '').trim()).filter(Boolean)
    if (new Set(labels).size < 2) return false
    const key = decision.title.replace(/\s+/g, '').toLowerCase()
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}
