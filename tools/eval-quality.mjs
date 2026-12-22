/**
 * Card-quality metrics for the real-model evaluation.
 * Pure functions so the report shape can be tested without a provider key.
 */

export const EVIDENCE_BASELINE = Object.freeze({
  candidates: 5,
  passed: 4,
  rate: 0.8,
})

export const EVIDENCE_ERROR_CODES = Object.freeze([
  'EMPTY_EVIDENCE',
  'EVIDENCE_TOO_SHORT',
  'EVIDENCE_NOT_FOUND',
])

function ratio(numerator, denominator) {
  if (!denominator) return 0
  return Math.round((numerator / denominator) * 1000) / 1000
}

export function summarizeCardQuality({ decisions = [], rejected = [], candidateCount } = {}) {
  const validCards = decisions.filter(decision => decision && typeof decision === 'object')
  const rejectedCards = (rejected || []).filter(Boolean)
  const totalCandidates = Number.isFinite(candidateCount)
    ? candidateCount
    : validCards.length + rejectedCards.length

  const withJustification = validCards.filter(decision =>
    typeof decision.justification === 'string' && decision.justification.trim().length >= 4)

  const alternativesDistribution = {}
  for (const decision of validCards) {
    const count = (Array.isArray(decision.options) ? decision.options : [])
      .filter(option => option && option.isDefault !== true).length
    alternativesDistribution[count] = (alternativesDistribution[count] || 0) + 1
  }

  const rejectionReasons = {}
  for (const item of rejectedCards) {
    const codes = Array.isArray(item.errors) && item.errors.length > 0 ? item.errors : ['UNKNOWN']
    for (const code of new Set(codes)) {
      if (!rejectionReasons[code]) rejectionReasons[code] = { count: 0, titles: [] }
      rejectionReasons[code].count += 1
      if (item.title) rejectionReasons[code].titles.push(item.title)
    }
  }

  const evidenceFailures = rejectedCards.filter(item =>
    (item.errors || []).some(code => EVIDENCE_ERROR_CODES.includes(code))).length
  const evidencePassed = Math.max(0, totalCandidates - evidenceFailures)
  const evidencePassRate = ratio(evidencePassed, totalCandidates)

  return {
    validCards: validCards.length,
    totalCandidates,
    justificationCards: withJustification.length,
    justificationShare: ratio(withJustification.length, validCards.length),
    alternativesDistribution,
    rejectionReasons,
    evidencePassed,
    evidencePassRate,
    evidenceBaseline: EVIDENCE_BASELINE,
    evidencePassRateNotDropped: evidencePassRate + 1e-9 >= EVIDENCE_BASELINE.rate,
  }
}
