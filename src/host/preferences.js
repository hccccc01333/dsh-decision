export const DIMENSION_LABELS = {
  value: '价值与目标',
  preference: '风格与偏好',
  epistemic: '知识与分析依据',
  practical: '实际执行',
}

export const DIMENSIONS = Object.keys(DIMENSION_LABELS)

export function emptyPreferences() {
  return {
    dimensionEdits: Object.fromEntries(DIMENSIONS.map(key => [key, 0])),
    totalEdits: 0,
    totalApplications: 0,
    recentTitles: [],
    updatedAt: 0,
  }
}

export function normalizePreferences(raw) {
  const base = emptyPreferences()
  const value = raw && typeof raw === 'object' ? raw : {}
  const edits = value.dimensionEdits && typeof value.dimensionEdits === 'object' ? value.dimensionEdits : {}
  for (const dimension of DIMENSIONS) {
    base.dimensionEdits[dimension] = Math.max(0, Math.round(Number(edits[dimension]) || 0))
  }
  base.totalApplications = Math.max(0, Math.round(Number(value.totalApplications) || 0))
  base.totalEdits = Math.max(
    DIMENSIONS.reduce((sum, dimension) => sum + base.dimensionEdits[dimension], 0),
    Math.max(0, Math.round(Number(value.totalEdits) || 0)),
  )
  base.recentTitles = Array.isArray(value.recentTitles)
    ? value.recentTitles.filter(item => typeof item === 'string' && item.trim()).slice(-8)
    : []
  base.updatedAt = Number(value.updatedAt) || 0
  return base
}

export function recordPreferenceEdits(preferences, decisions = [], now = Date.now()) {
  const next = normalizePreferences(preferences)
  let changed = 0
  for (const decision of decisions) {
    if (!decision || !DIMENSIONS.includes(decision.dimension)) continue
    next.dimensionEdits[decision.dimension] += 1
    next.totalEdits += 1
    changed += 1
    if (decision.title && !next.recentTitles.includes(decision.title)) {
      next.recentTitles.push(decision.title)
    }
  }
  if (changed === 0) return { preferences: next, changed: 0 }
  next.totalApplications += 1
  next.recentTitles = next.recentTitles.slice(-8)
  next.updatedAt = now
  return { preferences: next, changed }
}

export function preferenceBoost(decision, preferences) {
  const prefs = normalizePreferences(preferences)
  if (prefs.totalEdits <= 0) return 0
  const dimension = decision?.dimension
  if (!DIMENSIONS.includes(dimension)) return 0
  const affinity = prefs.dimensionEdits[dimension] / prefs.totalEdits
  return Math.round(affinity * 6 * 10) / 10
}

export function personalizeDecisions(decisions = [], preferences) {
  const prefs = normalizePreferences(preferences)
  return (decisions || [])
    .map(decision => {
      const boost = preferenceBoost(decision, prefs)
      return {
        ...decision,
        preferenceBoost: boost,
        personalizedPriority: Math.round(Math.min(100, (Number(decision.priority) || 0) + boost) * 10) / 10,
      }
    })
    .sort((left, right) => right.personalizedPriority - left.personalizedPriority)
}

export function preferenceSummary(preferences) {
  const prefs = normalizePreferences(preferences)
  if (prefs.totalEdits <= 0) return '暂无用户编辑历史，按通用优先级排序。'
  return DIMENSIONS
    .filter(dimension => prefs.dimensionEdits[dimension] > 0)
    .sort((left, right) => prefs.dimensionEdits[right] - prefs.dimensionEdits[left])
    .map(dimension => `${DIMENSION_LABELS[dimension]} ×${prefs.dimensionEdits[dimension]}`)
    .join('、')
}
