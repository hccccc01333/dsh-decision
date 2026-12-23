export const AUDIT_LIMIT = 200

/**
 * Append one audit entry and return a new state with the oldest entries
 * dropped beyond the cap. State and the previous audit array are not mutated.
 */
export function appendAudit(state, entry, { limit = AUDIT_LIMIT, now = Date.now() } = {}) {
  const base = state && typeof state === 'object' ? state : {}
  const current = Array.isArray(base.audit) ? base.audit : []
  if (!entry || typeof entry !== 'object') return { ...base, audit: [...current] }
  const parsedLimit = Number(limit)
  const cap = Number.isFinite(parsedLimit) && parsedLimit >= 1
    ? Math.floor(parsedLimit)
    : AUDIT_LIMIT
  const rawTimestamp = Number(entry.timestamp)
  const timestamp = Number.isFinite(rawTimestamp) ? rawTimestamp : now
  return {
    ...base,
    audit: [...current, { ...entry, timestamp }].slice(-cap),
  }
}

/** Counts across the full persisted audit buffer, not just the public tail. */
export function auditSummary(state) {
  const audit = Array.isArray(state?.audit) ? state.audit : []
  const byEvent = {}
  const byStatus = {}
  for (const entry of audit) {
    if (!entry || typeof entry !== 'object') continue
    const event = typeof entry.event === 'string' && entry.event ? entry.event : 'unknown'
    byEvent[event] = (byEvent[event] || 0) + 1
    if (typeof entry.status === 'string' && entry.status) {
      byStatus[entry.status] = (byStatus[entry.status] || 0) + 1
    }
  }
  return { total: audit.length, byEvent, byStatus }
}
