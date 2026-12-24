import { buildExtractUser, EXTRACT_SYSTEM } from './prompts.js'
import { parseModelJson, sanitizeDecision, validateDecision } from './validate.js'
import { mergeDecisions } from './deduplicate.js'
import { filterExplicitChoices } from './explicit.js'
import { normalizeModelTaskIntent } from './taskintent.js'

function extractTextFromChunk(chunk, state) {
  if (chunk.type === 'text-delta') {
    state.sawDelta = true
    state.text += chunk.text
    return
  }
  if (!state.sawDelta && chunk.type === 'block-end' && chunk.block?.type === 'text') {
    state.text += chunk.block.text
  }
}

/** Stream one auxiliary observer call and return its complete JSON text. */
export async function callObserverModel({ llm, provider, model, system, user, signal, maxTokens = 6000 }) {
  const stream = llm.stream({
    provider,
    model,
    system,
    messages: [{ role: 'user', content: [{ type: 'text', text: user }] }],
    temperature: 0.1,
    maxTokens,
    ...(signal ? { signal } : {}),
  })
  const state = { text: '', sawDelta: false, failure: null }
  const usage = { inputTokens: 0, outputTokens: 0, calls: 1 }
  for await (const chunk of stream) {
    extractTextFromChunk(chunk, state)
    if (chunk.type === 'usage') {
      usage.inputTokens = Number(chunk.usage?.inputTokens) || 0
      usage.outputTokens = Number(chunk.usage?.outputTokens) || 0
    }
    if (chunk.type === 'finish' && chunk.reason?.kind === 'error') {
      state.failure = chunk.reason.failure || { message: 'Observer request failed', code: 'OBSERVER_FAILED' }
    }
  }
  if (state.failure) {
    const error = new Error(state.failure.message || 'Observer request failed')
    error.code = state.failure.code || 'OBSERVER_FAILED'
    throw error
  }
  return { text: state.text, usage }
}

/**
 * Pure orchestration around one model call: prompt -> parse -> deterministic
 * validation -> dedupe -> rank. The network call is injectable for tests.
 */
export async function runObserver({
  llm,
  provider,
  model,
  input,
  existing = [],
  confirmed = [],
  pending = [],
  signal,
  callModel = callObserverModel,
  prompt,
}) {
  if (!provider || !model) {
    const error = new Error('当前会话没有可用的观察器模型，请先在设置里填写 provider 和 model。')
    error.code = 'NO_MODEL'
    throw error
  }
  const resolved = prompt || {
    system: EXTRACT_SYSTEM,
    user: buildExtractUser({
      userRequest: input.userRequest,
      history: input.history,
      agentOutput: input.agentOutput,
      confirmed,
      existing,
      pending,
      stage: input.stage,
    }),
  }
  const response = await callModel({ llm, provider, model, system: resolved.system, user: resolved.user, signal })
  const raw = typeof response === 'string' ? response : response?.text
  const usage = typeof response === 'object' && response ? response.usage : undefined
  const parsed = parseModelJson(raw)
  const candidates = Array.isArray(parsed?.decisions) ? parsed.decisions : []
  const now = Date.now()
  const valid = []
  const errors = []
  for (const candidate of candidates) {
    if (!candidate || typeof candidate !== 'object') continue
    const normalized = sanitizeDecision(candidate, {
      sessionId: input.sessionId,
      messageId: input.messageId,
      generationId: input.generationId,
      agentOutput: input.agentOutput,
      now,
    })
    // Evidence can live in the second or third assistant message of a tool-using turn.
    if (!validateDecision(normalized, input.agentOutput).valid && input.segments?.length) {
      for (const segment of input.segments) {
        const located = sanitizeDecision(candidate, {
          ...input,
          messageId: segment.messageId,
          agentOutput: segment.text,
          now,
        })
        if (validateDecision(located, segment.text).valid) {
          normalized.evidence.messageId = segment.messageId
          normalized.evidence.quote = located.evidence.quote
          normalized.evidence.start = located.evidence.start
          normalized.evidence.end = located.evidence.end
          break
        }
      }
    }
    const validation = validateDecision(normalized, input.agentOutput)
    if (!validation.valid) {
      errors.push({ title: normalized.title, errors: validation.errors })
      continue
    }
    valid.push(normalized)
  }
  const explicit = filterExplicitChoices(valid, input.userRequest)
  const merged = mergeDecisions({ incoming: explicit.decisions, existing, now })
  merged.decisions.sort((a, b) => b.priority - a.priority)
  const verifications = Array.isArray(parsed?.verifications)
    ? parsed.verifications.filter(item => item && typeof item === 'object' && typeof item.decisionId === 'string')
    : []
  const taskIntent = normalizeModelTaskIntent(parsed?.taskIntent, {
    userRequest: input.userRequest,
    agentOutput: input.agentOutput,
  })
  return {
    decisions: merged.decisions,
    verifications,
    taskIntent,
    dropped: merged.dropped + errors.length + explicit.dropped,
    validationErrors: errors,
    rawText: raw,
    usage,
  }
}
