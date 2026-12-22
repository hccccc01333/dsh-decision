const clamp = value => {
  const number = Number(value)
  if (!Number.isFinite(number)) return 50
  return Math.min(100, Math.max(0, number))
}

export function rankDecision(scores = {}) {
  const impact = clamp(scores.impact)
  const autonomy = clamp(scores.autonomy)
  const revisionCost = clamp(scores.revisionCost)
  const uncertainty = clamp(scores.uncertainty)
  const priority = Math.round((0.4 * impact + 0.25 * autonomy + 0.2 * revisionCost + 0.15 * uncertainty) * 10) / 10
  return { impact, autonomy, revisionCost, uncertainty, priority }
}
