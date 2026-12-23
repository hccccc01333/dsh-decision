/**
 * Adaptive intervention utility:
 * U = P_m * L_m - C_i - C_d
 * P_m is misalignment probability proxy from uncertainty, L_m is impact/priority,
 * C_i is interruption cost and C_d is confirmation delay cost (0-100 scales).
 */

function clamp(value, fallback = 0) {
  const number = Number(value)
  if (!Number.isFinite(number)) return fallback
  return Math.min(100, Math.max(0, number))
}

export function evaluateIntervention(decision = {}, settings = {}) {
  const uncertainty = clamp(decision.uncertainty ?? decision.scores?.uncertainty, 50)
  const impact = clamp(decision.impact ?? decision.priority ?? decision.scores?.impact, 50)
  const interruptionCost = clamp(settings.interruptionCost, 20)
  const confirmationDelayCost = clamp(settings.confirmationDelayCost, 5)
  const threshold = Number.isFinite(Number(settings.interventionThreshold))
    ? Number(settings.interventionThreshold)
    : 0
  const utility = Math.round(((uncertainty / 100) * impact - interruptionCost - confirmationDelayCost) * 10) / 10
  const policyAction = ['block', 'require_approval', 'remind', 'allow'].includes(decision.policyAction)
    ? decision.policyAction
    : 'allow'
  let action = policyAction
  if (policyAction === 'allow' && utility >= threshold) action = 'remind'
  if (policyAction === 'block') action = 'block'
  if (policyAction === 'require_approval') action = 'require_approval'
  return {
    utility,
    action,
    threshold,
    components: {
      misalignmentProbability: uncertainty / 100,
      impact,
      interruptionCost,
      confirmationDelayCost,
    },
  }
}
