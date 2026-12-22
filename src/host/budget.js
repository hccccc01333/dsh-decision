function number(value) {
  const parsed = Number(value)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0
}

export function normalizeUsage(raw) {
  const value = raw && typeof raw === 'object' ? raw : {}
  const inputTokens = Math.max(0, Math.round(number(value.inputTokens)))
  const outputTokens = Math.max(0, Math.round(number(value.outputTokens)))
  return {
    inputTokens,
    outputTokens,
    totalTokens: inputTokens + outputTokens,
    calls: Math.max(0, Math.round(number(value.calls))),
  }
}

export function addUsage(total, delta) {
  const left = normalizeUsage(total)
  const right = normalizeUsage(delta)
  return {
    inputTokens: left.inputTokens + right.inputTokens,
    outputTokens: left.outputTokens + right.outputTokens,
    totalTokens: left.totalTokens + right.totalTokens,
    calls: left.calls + right.calls,
  }
}

export function estimateCostUsd(usage, settings = {}) {
  const value = normalizeUsage(usage)
  const inputPrice = number(settings.inputPricePerMillion)
  const outputPrice = number(settings.outputPricePerMillion)
  const cost = value.inputTokens / 1_000_000 * inputPrice + value.outputTokens / 1_000_000 * outputPrice
  return Math.round(cost * 1_000_000) / 1_000_000
}

export function formatUsage(usage) {
  const value = normalizeUsage(usage)
  const compact = tokens => tokens >= 1000 ? `${(tokens / 1000).toFixed(1)}k` : String(tokens)
  return `${value.calls} 次 · ${compact(value.inputTokens)} in / ${compact(value.outputTokens)} out`
}
