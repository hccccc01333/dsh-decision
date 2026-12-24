import { parseModelJson } from './validate.js'
import { rankDecision } from './rank.js'

export const PREVIEW_SYSTEM = `你是一个执行前的 AI 决策预判器。你只输出 JSON，不执行用户任务，不调用工具。

你的任务：在 Agent 开始执行任务之前，根据用户请求、相关历史和已经确认的要求，预测可能影响结果的待定关键决策。预判只是推断，不是已经发生的事实。

规则：
0. 先判断请求类型：如果用户只是在问概念、原因、区别、用法、评价，或在讨论插件/UI/文案本身（例如“三套 UI 分别干什么”“这个提醒有什么用”“讲清楚定位”），而不是要产出方案、设计、文档、代码或执行任务，必须返回 {"decisions":[]}。不要预测“回答怎么组织结构”“产品定位用哪句文案”这类论述层面的选择。
1. 只预测用户没有明确指定、且不同选择会实质改变结果的决策。
2. 每个决策给出 2 至 4 个选项；把最可能的默认方案标为 isDefault=true，至少再给一个真正不同的替代方案。
3. 选项标签之间必须有可辨识差异，不要用近义词凑数。
4. 给出简短 explanation、第一人称 justification（“我倾向 X，因为 Y。如果更看重 Z，W 更合适。”），以及 scores（impact/autonomy/revisionCost/uncertainty，0-100 整数）和 confidence（0-1）。
5. 不要输出 evidenceQuote；执行前没有原文证据，不要伪造。
6. 最多 6 个决策；信息不足、纯解释问答或没有持续交付物时直接返回空数组。宁缺毋滥，空数组是正常答案。

只返回一个严格 JSON 对象：
{
  "decisions": [
    {
      "title": "数据存储",
      "dimension": "practical",
      "kind": "data_storage",
      "mode": "single",
      "explanation": "决定离线能力与是否需要后端。",
      "justification": "我倾向 SQLite，因为你要离线使用。如果需要多端同步，云端账号更合适。",
      "options": [
        { "label": "SQLite 本地存储", "description": "离线可用", "isDefault": true },
        { "label": "云端账号同步", "description": "多端同步，需要后端", "isDefault": false }
      ],
      "scores": { "impact": 80, "autonomy": 85, "revisionCost": 70, "uncertainty": 60 },
      "confidence": 0.7
    }
  ]
}`

function clip(value, max) {
  const source = String(value ?? '')
  return source.length > max ? `${source.slice(0, max)}\n[内容已截断]` : source
}

export function buildPreviewUser({ userRequest, history = [], confirmed = [], existing = [], stage = null }) {
  const historyText = history.length
    ? history.map((item, index) => `[${index + 1}] ${item.role}: ${clip(item.text, 500)}`).join('\n')
    : '（无）'
  const confirmedLines = confirmed.length
    ? confirmed.map(item => `- ${item.title}：${item.values.join('、')}`).join('\n')
    : '（无）'
  const existingLines = existing.length
    ? existing.map(item => `- ${item.title}`).join('\n')
    : '（无）'
  return `用户请求：
${clip(userRequest, 3000)}

当前对话阶段与预判重点：
${stage?.prompt || '当前对话阶段未知；预测最影响结果的待定决策。'}

相关历史：
${historyText}

用户已经明确指定的要求（不要重复预测为待定决策）：
${confirmedLines}

已存在的决策卡片（避免重复）：
${existingLines}

请只输出 JSON 预判。`
}

function normalizePreviewOption(raw, index) {
  const label = typeof raw?.label === 'string' ? raw.label.trim() : ''
  if (!label) return null
  return {
    id: `o${index + 1}`,
    label,
    description: typeof raw?.description === 'string' ? raw.description.trim() : '',
    isDefault: raw?.isDefault === true,
  }
}

/** Normalize one predicted decision (no evidence, because it has not happened yet). */
export function normalizePreviewDecision(raw, index = 0, now = Date.now()) {
  if (!raw || typeof raw !== 'object') return null
  const title = typeof raw.title === 'string' ? raw.title.trim() : ''
  if (!title) return null
  let options = (Array.isArray(raw.options) ? raw.options : [])
    .map(normalizePreviewOption)
    .filter(Boolean)
  if (options.length > 8) options = options.slice(0, 8)
  if (options.length < 2) return null
  const mode = raw.mode === 'multiple' ? 'multiple' : 'single'
  const defaults = options.filter(option => option.isDefault)
  if ((mode === 'single' && defaults.length !== 1) || (mode === 'multiple' && defaults.length === 0)) {
    options = options.map((option, optionIndex) => ({ ...option, isDefault: optionIndex === 0 }))
  }
  if (options.every(option => option.isDefault)) {
    options = options.map((option, optionIndex) => ({ ...option, isDefault: optionIndex === 0 }))
  }
  const scores = rankDecision(raw.scores ?? {})
  const confidenceNumber = Number(raw.confidence)
  const confidence = Number.isFinite(confidenceNumber) ? Math.min(1, Math.max(0, confidenceNumber)) : 0.6
  return {
    id: `pv_${now.toString(36)}_${index + 1}`,
    origin: 'predicted',
    title,
    dimension: ['value', 'preference', 'epistemic', 'practical'].includes(raw.dimension) ? raw.dimension : 'practical',
    kind: typeof raw.kind === 'string' ? raw.kind.trim() : '',
    mode,
    explanation: typeof raw.explanation === 'string' ? raw.explanation.trim() : '',
    justification: typeof raw.justification === 'string' ? raw.justification.trim().slice(0, 120) : '',
    options,
    scores: {
      impact: scores.impact,
      autonomy: scores.autonomy,
      revisionCost: scores.revisionCost,
      uncertainty: scores.uncertainty,
    },
    priority: scores.priority,
    confidence,
  }
}

export function parsePreviewResponse(raw, { now = Date.now(), limit = 6 } = {}) {
  let parsed
  try {
    parsed = parseModelJson(raw)
  } catch {
    return []
  }
  const list = Array.isArray(parsed?.decisions) ? parsed.decisions : []
  return list
    .map((item, index) => normalizePreviewDecision(item, index, now))
    .filter(Boolean)
    .slice(0, limit)
}
