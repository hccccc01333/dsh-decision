import { parseModelJson } from './validate.js'
import { rankDecision } from './rank.js'
import { normalizeModelTaskIntent } from './taskintent.js'

export const PREVIEW_SYSTEM = `你是一个执行前的 AI 决策预判器。你只输出 JSON，不执行用户任务，不调用工具。

你的任务：在 Agent 开始执行任务之前，根据用户请求、相关历史和已经确认的要求，预测可能影响结果的待定关键决策。预判只是推断，不是已经发生的事实。

规则：
0. 先做语义任务判断（必须做，且先于预测），按用户实际意图输出 taskIntent，不要只按关键词判断：
   - 纯解释/元讨论/状态/闲聊（问概念、原因、区别、用法、评价，问插件/UI/文案/定位是什么意思、为什么这样，例如“三套 UI 分别干什么”“这个提醒有什么用”“讲清楚定位”）：kind="explanation"，actionable=false，decisions 必须返回 []。不要预测“回答怎么组织结构”“产品定位用哪句文案”这类论述层面的选择。
   - 产出/探索/执行（要写/改 PRD、方案、文档、设计、文案、代码、计划，或讨论定位/目标用户/技术选型，或实现/修复/优化真实产物）：kind 分别为 artifact / exploration / execution，actionable=true。
   - 混合（同一请求里既有解释/元讨论/纠正/闲聊，又有产出/探索/执行，或多个诉求）：kind="mixed"，mixed=true；只要存在任一 artifact/exploration/execution 片段，actionable 必须为 true。segments 按顺序列出每个片段：role（explanation|artifact|exploration|execution|smalltalk）、actionable、summary。
   - 混合/极端混合中只从 artifact/exploration/execution 且 actionable=true 的片段预测决策；解释、元讨论、纠错、回答框架、措辞立场、产品主卖点论述一律忽略；解释片段不能压掉或污染可执行片段的预判。极端混合（多个诉求、纠错、元讨论+产出+解释）要逐个识别诉求。无法判断时才用 kind="unknown"。
- 示例：“帮我设计在线教育产品 PRD” → artifact；“先解释 A 的原理，然后设计 B 的产品定位和 PRD” → mixed，只预测 B；“你刚才回答不对，先解释原因，再把这份 PRD 按家长/一次性买断改好” → mixed，只预测改稿决策；“先回答三套 UI 分别干什么，再把插件 README 改清楚并设计推广文案” → mixed，只预测 README 修改与推广文案的实质决策。
- 否定/纠正：“不要写代码，只解释这个 API”“不是让你改 PRD，只是问这个定位有什么问题”是 explanation；“只解释原因，不要改任何文件，然后帮我改 PRD 改成订阅制”是 mixed，保留最后的 PRD 片段。
1. 只预测用户没有明确指定、且不同选择会实质改变结果的决策。
2. 每个决策给出 2 至 4 个选项；把最可能的默认方案标为 isDefault=true，至少再给一个真正不同的替代方案。
3. 选项标签之间必须有可辨识差异，不要用近义词凑数。
4. 给出简短 explanation、第一人称 justification（“我倾向 X，因为 Y。如果更看重 Z，W 更合适。”），以及 scores（impact/autonomy/revisionCost/uncertainty，0-100 整数）和 confidence（0-1）。
5. 不要输出 evidenceQuote；执行前没有原文证据，不要伪造。
6. 最多 6 个决策；信息不足、纯解释问答或没有持续交付物时直接返回空数组。宁缺毋滥，空数组是正常答案。

只返回一个严格 JSON 对象：
{
  "taskIntent": {
    "kind": "mixed",
    "mixed": true,
    "actionable": true,
    "segments": [
      { "role": "explanation", "actionable": false, "summary": "解释 A 的原理" },
      { "role": "artifact", "actionable": true, "summary": "设计 B 的产品定位和 PRD" }
    ],
    "ignore": "A 的原理讲解、回答框架、措辞与元讨论立场",
    "confidence": 0.92,
    "reason": "先解释后产出 PRD，只有后一片段可执行"
  },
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

export function parsePreviewResult(raw, { now = Date.now(), limit = 6, userRequest = '', agentOutput = '' } = {}) {
  let parsed = null
  let parsedOk = false
  try {
    parsed = parseModelJson(raw)
    parsedOk = true
  } catch {
    parsed = null
  }
  const taskIntent = normalizeModelTaskIntent(parsedOk ? parsed?.taskIntent : undefined, { userRequest, agentOutput })
  const list = parsedOk && taskIntent.actionable && Array.isArray(parsed?.decisions) ? parsed.decisions : []
  const decisions = list
    .map((item, index) => normalizePreviewDecision(item, index, now))
    .filter(Boolean)
    .slice(0, limit)
  return { decisions, taskIntent }
}

/** Back-compat wrapper: existing callers/tests expect a decisions array only. */
export function parsePreviewResponse(raw, options = {}) {
  return parsePreviewResult(raw, options).decisions
}
