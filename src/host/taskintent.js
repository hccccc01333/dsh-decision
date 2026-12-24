/** Heuristic task-intent gate. Pure plugin inference, not a host fact. */

const EXPLANATION_PATTERN = /(是什么|什么意思|为什么|为何|干什么|有什么用|起什么作用|怎么理解|怎么解释|讲讲|解释一下|说明一下|讲清楚|讲明白|是不是|对吧|能\s*get|懂不懂|区别是什么|有哪些区别|怎么用|如何使用|如何使用|如何理解|什么意思|有没有用|有用吗|能不能|是否可以|你觉得|你认为|怎么看|回答我|先回答)/i
const ARTIFACT_CREATE_PATTERN = /(设计|撰写|起草|制定|规划|编写|编码|写一篇|写一个|写个|写一份|写.*方案|写.*文档|写.*报告|写.*代码|写代码|改代码|实现|开发|搭建|创建|生成|重构|修复|部署|优化|做一个|做个|画出|整理成|输出.*文档|出.*方案|做.*方案|编写.*接口|新增.*功能|添加.*功能|迁移|升级|性能优化)/i
const EXPLORATION_PATTERN = /(讨论|探索|头脑风暴|需求分析|需求梳理|产品定位|目标用户|商业模式|核心功能|产品形态|功能取舍|技术选型|架构设计|方案对比|比较.*方案|评估.*方案|规划|路线图|PRD|需求文档|竞品分析|用户研究|调研报告|小说|剧情|人物设定|世界观|角色设定|章节|大纲|指标口径|分析维度|统计方法|研究假设|实验设计)/i
const META_SELF_PATTERN = /(这个插件|你的插件|刚才.*(回答|界面|UI|卡片|提醒|预检)|三套\s*UI|侧栏|卡片|提醒\s*UI|预检|定位.*插件|产品主卖点)/i

export const TASK_INTENT_META = Object.freeze({
  artifact: { label: '产出任务', actionable: true, reason: '请求要求产出方案/文档/设计/代码等持续交付物' },
  exploration: { label: '需求探索', actionable: true, reason: '请求在讨论需求、定位或设计空间' },
  execution: { label: '执行任务', actionable: true, reason: '请求在实现、修复或优化实际产物' },
  explanation: { label: '解释/问答', actionable: false, reason: '请求是在问概念、原因、用法或元讨论，不是要形成需要确认的交付物' },
  unknown: { label: '一般对话', actionable: true, reason: '未明确识别为纯解释，保留原有策略但由观察器严格筛选' },
})

/**
 * Determine whether a user request is producing a durable artifact (actionable
 * choices exist) or merely asking for an explanation / meta-discussion.
 */
export function assessTaskIntent({ userRequest = '', agentOutput = '' } = {}) {
  const request = String(userRequest || '').trim().slice(0, 4000)
  if (!request) return { kind: 'unknown', ...TASK_INTENT_META.unknown }
  const explanation = EXPLANATION_PATTERN.test(request)
  const create = ARTIFACT_CREATE_PATTERN.test(request)
  // "讲清楚/回答我/这个插件/三套 UI" are meta explanation even if the text
  // mentions 定位/文案/方案 as objects being explained, unless it explicitly
  // asks to create or change an artifact.
  if (explanation && !create) {
    return { kind: 'explanation', ...TASK_INTENT_META.explanation }
  }
  if (create) {
    const execution = /(实现|开发|重构|修复|部署|优化|迁移|升级|写代码|改代码|新增.*功能|添加.*功能|编码)/i.test(request)
    return { kind: execution ? 'execution' : 'artifact', ...TASK_INTENT_META[execution ? 'execution' : 'artifact'] }
  }
  if (explanation && META_SELF_PATTERN.test(request)) {
    return { kind: 'explanation', ...TASK_INTENT_META.explanation }
  }
  if (EXPLORATION_PATTERN.test(request)) {
    return { kind: 'exploration', ...TASK_INTENT_META.exploration }
  }
  if (explanation) return { kind: 'explanation', ...TASK_INTENT_META.explanation }
  return { kind: 'unknown', ...TASK_INTENT_META.unknown }
}

const NON_ARTIFACT_DECISION_PATTERN = /(回答方式|回答框架|回答结构|解释方式|解释框架|论述|措辞|语气|表达方式|文案语气|对话风格|答案结构|如何组织回答|侧栏卡片|提醒方式|产品主卖点)/i

/**
 * Deterministic worthiness filter applied to parsed observer/preview decisions.
 * - explanation/meta tasks => zero cards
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
