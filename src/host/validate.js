import { rankDecision } from './rank.js'

let counter = 0

export const JUSTIFICATION_MIN_CHARS = 4
export const JUSTIFICATION_MAX_CHARS = 120

export function nextDecisionId() {
  counter += 1
  return `d_${Date.now().toString(36)}_${counter.toString(36)}`
}

function text(value) {
  return typeof value === 'string' ? value.trim() : ''
}

/** Trim and cap the model's card rationale; too-short text is dropped, not the card. */
export function normalizeJustification(value) {
  const normalized = text(value).replace(/\s+/g, ' ')
  if (normalized.length < JUSTIFICATION_MIN_CHARS) return ''
  if (normalized.length > JUSTIFICATION_MAX_CHARS) {
    return normalized.slice(0, JUSTIFICATION_MAX_CHARS).trimEnd()
  }
  return normalized
}

export function optionLabelKey(value) {
  return text(value)
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s\p{P}\p{S}]/gu, '')
}

function editDistance(left, right) {
  if (left === right) return 0
  if (!left.length) return right.length
  if (!right.length) return left.length
  let previous = Array.from({ length: right.length + 1 }, (_, index) => index)
  for (let i = 1; i <= left.length; i += 1) {
    const current = [i]
    for (let j = 1; j <= right.length; j += 1) {
      const cost = left[i - 1] === right[j - 1] ? 0 : 1
      current[j] = Math.min(
        previous[j] + 1,
        current[j - 1] + 1,
        previous[j - 1] + cost,
      )
    }
    previous = current
  }
  return previous[right.length]
}

/** True when two labels collapse to the same key, contain one another, or are >= 0.8 similar. */
export function isNearDuplicateLabel(left, right) {
  const a = optionLabelKey(left)
  const b = optionLabelKey(right)
  if (!a || !b) return false
  if (a === b) return true
  const [short, long] = a.length <= b.length ? [a, b] : [b, a]
  if (short.length >= 2 && long.includes(short) && short.length / long.length >= 0.6) return true
  const longest = Math.max(a.length, b.length)
  return longest >= 4 && 1 - editDistance(a, b) / longest >= 0.8
}

function clampConfidence(value) {
  const number = Number(value)
  if (!Number.isFinite(number)) return 0.7
  return Math.min(1, Math.max(0, number))
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** Locate a model-quoted excerpt even when the model collapsed whitespace. */
export function locateQuote(output, quote) {
  const needle = text(quote)
  if (!needle) return null
  const direct = output.indexOf(needle)
  if (direct !== -1) return { index: direct, quote: needle }
  const words = needle.split(/\s+/).filter(Boolean)
  if (words.length < 2) return null
  const pattern = new RegExp(words.map(escapeRegExp).join('\\s+'), 'u')
  const match = pattern.exec(output)
  if (!match || typeof match.index !== 'number') return null
  return { index: match.index, quote: match[0] }
}

export function normalizeOption(raw, index) {
  const label = text(raw?.label)
  if (!label) return null
  return {
    id: `o${index + 1}`,
    label,
    description: text(raw?.description),
    tradeoff: text(raw?.tradeoff),
    isDefault: raw?.isDefault === true,
    isCustom: false,
  }
}

export function sanitizeDecision(raw, context) {
  const rawOptions = Array.isArray(raw?.options) ? raw.options : []
  let options = rawOptions.map(normalizeOption).filter(Boolean)
  if (options.length > 8) options = options.slice(0, 8)
  const mode = raw?.mode === 'multiple' ? 'multiple' : 'single'
  if (options.length > 0) {
    const defaults = options.filter(option => option.isDefault)
    if (mode === 'single' && defaults.length !== 1) {
      options = options.map((option, index) => ({ ...option, isDefault: index === 0 }))
    } else if (mode === 'multiple' && defaults.length === 0) {
      options = options.map((option, index) => ({ ...option, isDefault: index === 0 }))
    }
  }
  const evidenceText = text(raw?.evidenceQuote ?? raw?.evidence?.quote)
  const located = locateQuote(context.agentOutput, evidenceText)
  const quote = located?.quote ?? evidenceText
  const defaultOptionIds = options.filter(option => option.isDefault).map(option => option.id)
  const scores = rankDecision(raw?.scores ?? raw)
  const now = context.now ?? Date.now()
  return {
    id: context.id ?? nextDecisionId(),
    sessionId: context.sessionId,
    messageId: context.messageId,
    generationId: context.generationId,
    dimension: ['value', 'preference', 'epistemic', 'practical'].includes(raw?.dimension)
      ? raw.dimension
      : 'practical',
    kind: text(raw?.kind),
    category: text(raw?.category),
    categories: Array.isArray(raw?.categories)
      ? raw.categories.filter(item => typeof item === 'string' && item.trim()).map(item => item.trim())
      : [],
    tags: Array.isArray(raw?.tags)
      ? raw.tags.filter(item => typeof item === 'string' && item.trim()).map(item => item.trim())
      : [],
    mode,
    title: text(raw?.title),
    explanation: text(raw?.explanation),
    justification: normalizeJustification(raw?.justification),
    options,
    defaultOptionIds,
    selectedOptionIds: [...defaultOptionIds],
    evidence: {
      messageId: context.messageId,
      generationId: context.generationId,
      quote,
      start: located?.index,
      end: located ? located.index + located.quote.length : undefined,
    },
    confidence: clampConfidence(raw?.confidence),
    priority: scores.priority,
    scores: {
      impact: scores.impact,
      autonomy: scores.autonomy,
      revisionCost: scores.revisionCost,
      uncertainty: scores.uncertainty,
    },
    explorationQuestion: text(raw?.explorationQuestion),
    status: 'detected',
    userModified: false,
    createdAt: now,
    updatedAt: now,
  }
}

export function validateDecision(decision, output) {
  const errors = []
  if (!decision || !text(decision.title)) errors.push('EMPTY_TITLE')
  if (!text(decision.evidence?.quote)) {
    errors.push('EMPTY_EVIDENCE')
  } else if (text(decision.evidence.quote).length < 4) {
    errors.push('EVIDENCE_TOO_SHORT')
  } else if (!locateQuote(output, decision.evidence.quote)) {
    errors.push('EVIDENCE_NOT_FOUND')
  }
  if (!Array.isArray(decision.options) || decision.options.length < 2) {
    errors.push('INSUFFICIENT_OPTIONS')
  }
  if (Array.isArray(decision.options)) {
    const labels = []
    for (const option of decision.options) {
      if (!text(option?.label)) errors.push('EMPTY_OPTION_LABEL')
      const key = optionLabelKey(option?.label)
      if (labels.includes(key)) {
        errors.push('DUPLICATE_OPTION_LABEL')
      } else if (key && labels.some(previous => isNearDuplicateLabel(previous, key))) {
        errors.push('NEAR_DUPLICATE_OPTION_LABEL')
      }
      labels.push(key)
    }
  }
  const defaults = (decision.options || []).filter(option => option.isDefault)
  if (decision.mode === 'single' && defaults.length !== 1) errors.push('INVALID_DEFAULT')
  if (decision.mode === 'multiple' && defaults.length === 0) errors.push('INVALID_DEFAULT')
  if (Array.isArray(decision.options) && decision.options.length >= 2 && defaults.length === decision.options.length) {
    errors.push('NO_ALTERNATIVE')
  }
  return { valid: errors.length === 0, errors }
}

export function parseModelJson(raw) {
  const source = String(raw ?? '').trim()
  const fenced = /```(?:json)?\s*([\s\S]*?)```/iu.exec(source)?.[1]
  const body = fenced?.trim() || source
  const start = body.indexOf('{')
  const end = body.lastIndexOf('}')
  const candidates = [body]
  if (start !== -1 && end > start) candidates.push(body.slice(start, end + 1))
  let lastError
  for (const candidate of candidates) {
    for (const text of [candidate, repairJsonText(candidate)]) {
      try {
        return JSON.parse(text)
      } catch (error) {
        lastError = error
      }
    }
  }
  if (start === -1 || end <= start) throw new Error('Observer returned no JSON object')
  throw lastError
}

/**
 * Repair the two JSON mistakes models make most often: a comma missing
 * between adjacent values, and a trailing comma before a closing bracket.
 * Only called after strict JSON.parse has already failed.
 */
export function repairJsonText(input) {
  const normalized = String(input ?? '')
    .replace(/^\uFEFF/, '')
    .replace(/\/\*[\s\S]*?\*\//gu, '')
    .replace(/^\s*\/\/.*$/gmu, '')
    .replace(/([}\]])\s*(?=["{[\-0-9tfn])/gu, '$1,')
    .replace(/,\s*([}\]])/gu, '$1')
  return balanceJsonText(normalized)
}

/**
 * Drop an unmatched closing token (the common "}}]" typo) and append missing
 * closers when a response stopped just before its final brackets.
 */
export function balanceJsonText(input) {
  const text = String(input ?? '')
  let out = ''
  const stack = []
  let inString = false
  let escaped = false
  for (const char of text) {
    if (inString) {
      out += char
      if (escaped) escaped = false
      else if (char === '\\') escaped = true
      else if (char === '"') inString = false
      continue
    }
    if (char === '"') {
      inString = true
      out += char
      continue
    }
    if (char === '{' || char === '[') {
      stack.push(char)
      out += char
      continue
    }
    if (char === '}' || char === ']') {
      const expected = char === '}' ? '{' : '['
      if (stack.at(-1) === expected) {
        stack.pop()
        out += char
        continue
      }
      if (char === ']' && stack.at(-1) === '{') {
        stack.pop()
        out += '}'
        if (stack.at(-1) === '[') {
          stack.pop()
          out += ']'
        }
        continue
      }
      // Extra closing token with no matching opener: drop it.
      continue
    }
    out += char
  }
  while (stack.length > 0) out += stack.pop() === '{' ? '}' : ']'
  return out
}
