const DEFAULT_MIN_NEW_CHARACTERS = 800
const DEFAULT_MAX_CALLS_PER_RESPONSE = 1

const ABANDONED_OUTCOME_WORDS = new Set([
  'abort', 'aborted', 'abandon', 'abandoned', 'cancel', 'cancelled', 'canceled',
  'error', 'errored', 'fail', 'failed', 'failure', 'interrupt', 'interrupted',
  'timeout', 'timedout', 'disconnect', 'disconnected', 'killed', 'terminated', 'reset',
])

const ABANDONED_OUTCOME_PATTERN = /abort|abandon|cancel|fail|error|interrupt|timeout|disconnect|killed|terminated/

function clampInt(value, fallback, min, max) {
  const number = Number(value)
  if (!Number.isFinite(number)) return fallback
  return Math.min(max, Math.max(min, Math.round(number)))
}

function asFrame(value) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : null
}

function validAttemptId(value) {
  if (typeof value === 'string') {
    const trimmed = value.trim()
    return trimmed ? trimmed : null
  }
  if (typeof value === 'number' && Number.isFinite(value)) return value
  return null
}

function sameAttempt(a, b) {
  return a !== null && a !== undefined && b !== null && b !== undefined && String(a) === String(b)
}

function revisionsMatch(current, incoming) {
  if (current === null || current === undefined) return true
  if (incoming === null || incoming === undefined) return true
  return String(current) === String(incoming)
}

function outcomeNames(value, depth = 0) {
  if (depth > 4) return []
  if (typeof value === 'string') return [value.toLowerCase()]
  if (Array.isArray(value)) return value.flatMap(item => outcomeNames(item, depth + 1))
  if (!value || typeof value !== 'object') return []
  const names = []
  for (const key of ['outcome', 'kind', 'type', 'status', 'reason', 'state', 'name', 'code']) {
    if (key in value) names.push(...outcomeNames(value[key], depth + 1))
  }
  return names
}

/** Map a frame outcome onto "the assistant never reached a normal completion". */
export function isAbandonedOutcome(outcome) {
  return outcomeNames(outcome).some(name =>
    ABANDONED_OUTCOME_WORDS.has(name) || ABANDONED_OUTCOME_PATTERN.test(name))
}

/**
 * Pure tracker for live assistant streams (DEC-401). It accumulates text from
 * `agent/assistant-stream` chunk frames, deduplicates by frame index, and tells
 * the host when a provisional analysis is worth a model call. It never performs
 * I/O and never owns the final persisted assistant message.
 */
export class AdaptiveStreamTracker {
  constructor({ minNewCharacters, maxCallsPerResponse } = {}) {
    this.minNewCharacters = clampInt(minNewCharacters, DEFAULT_MIN_NEW_CHARACTERS, 1, 100000)
    this.maxCallsPerResponse = clampInt(maxCallsPerResponse, DEFAULT_MAX_CALLS_PER_RESPONSE, 1, 10)
    this._active = false
    this.attemptId = null
    this.revision = null
    this.turn = null
    this.step = null
    this._text = ''
    this._seenIndexes = new Set()
    this._analyzedLength = 0
    this._callsThisTurn = 0
  }

  /** @returns {boolean} true when this start frame became the live attempt. */
  start(frame) {
    const value = asFrame(frame)
    if (!value || value.type !== 'start') return false
    const attemptId = validAttemptId(value.attemptId)
    if (attemptId === null) return false
    this._active = true
    this.attemptId = attemptId
    this.revision = value.revision ?? null
    this.turn = value.turn ?? null
    this.step = value.step ?? null
    this._text = ''
    this._seenIndexes = new Set()
    this._analyzedLength = 0
    return true
  }

  /** @returns {object|null} a provisional snapshot, or null when the frame is ignored. */
  push(frame) {
    const value = asFrame(frame)
    if (!value || !this._active || value.type !== 'chunk') return null
    if (!sameAttempt(value.attemptId, this.attemptId)) return null
    if (!revisionsMatch(this.revision, value.revision)) return null
    const chunk = asFrame(value.chunk)
    if (!chunk || chunk.type !== 'text-delta' || typeof chunk.text !== 'string') return null
    if (chunk.text.length === 0) return null
    const index = value.index
    const hasIndex = (typeof index === 'number' && Number.isFinite(index)) ||
      (typeof index === 'string' && index.length > 0)
    if (hasIndex) {
      if (this._seenIndexes.has(index)) return null
      this._seenIndexes.add(index)
    }
    this._text += chunk.text
    return this._snapshot()
  }

  /** True when enough new characters arrived and one call stays reserved for completion. */
  shouldAnalyze(snapshot) {
    const value = asFrame(snapshot)
    if (!value || typeof value.text !== 'string') return false
    if (!this._active || !sameAttempt(value.attemptId, this.attemptId)) return false
    const growth = value.text.length - this._analyzedLength
    return growth >= this.minNewCharacters && this._callsThisTurn < this.maxCallsPerResponse - 1
  }

  /** Record the analyzed text length and consume one call from this turn's budget. */
  markAnalyzed(snapshot) {
    const value = asFrame(snapshot)
    if (!value || typeof value.text !== 'string') return false
    if (!this._active || !sameAttempt(value.attemptId, this.attemptId)) return false
    this._analyzedLength = Math.max(this._analyzedLength, value.text.length)
    this._callsThisTurn = Math.min(this.maxCallsPerResponse, this._callsThisTurn + 1)
    return true
  }

  /** Called on turn/start so each turn gets its own call budget. */
  resetCallsForTurn() {
    this._callsThisTurn = 0
  }

  /** @returns {boolean} true when the ended attempt did not complete normally. */
  end(frame) {
    const value = asFrame(frame)
    if (!value || !this._active || value.type !== 'end') return false
    if (!sameAttempt(value.attemptId, this.attemptId)) return false
    if (!revisionsMatch(this.revision, value.revision)) return false
    const abandoned = isAbandonedOutcome(value.outcome)
    this._active = false
    this.attemptId = null
    this.revision = null
    this.turn = null
    this.step = null
    this._text = ''
    this._seenIndexes = new Set()
    this._analyzedLength = 0
    return abandoned
  }

  /** The host owns the final `assistant/message`; there is no live replacement. */
  finalSnapshot() {
    return null
  }

  get callsThisTurn() {
    return this._callsThisTurn
  }

  get text() {
    return this._text
  }

  get active() {
    return this._active
  }

  get analyzedLength() {
    return this._analyzedLength
  }

  _snapshot() {
    return {
      text: this._text,
      messageId: `live:${this.attemptId}`,
      generationId: `adaptive:${this.turn}:${this.step}:${this.attemptId}`,
      turn: this.turn,
      step: this.step,
      attemptId: this.attemptId,
      provisional: true,
    }
  }
}

export function createAdaptiveStreamTracker(options) {
  return new AdaptiveStreamTracker(options)
}
