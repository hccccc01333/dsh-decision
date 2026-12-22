function keyOf(value) {
  return String(value ?? '')
    .toLowerCase()
    .replace(/[\s\p{P}\p{S}]/gu, '')
}

export function decisionKey(decision) {
  return keyOf(decision?.title)
}

export function isUserConfirmed(decision) {
  return decision?.userModified === true || ['applied', 'verified'].includes(decision?.status)
}

export function isPermanentlyConfirmed(decision) {
  return ['verified', 'dismissed'].includes(decision?.status)
}

function mergeOptions(existing, incoming) {
  if (!Array.isArray(existing?.options) || existing.options.length === 0) return incoming.options
  const byLabel = new Map(existing.options.map(option => [keyOf(option.label), option]))
  const incomingByLabel = new Map(incoming.options.map(option => [keyOf(option.label), option]))
  for (const [label, option] of byLabel) {
    const fresh = incomingByLabel.get(label)
    if (fresh) {
      byLabel.set(label, {
        ...option,
        description: fresh.description || option.description,
        tradeoff: fresh.tradeoff || option.tradeoff,
        isDefault: fresh.isDefault,
      })
    }
  }
  for (const option of incoming.options) {
    const previous = byLabel.get(keyOf(option.label))
    if (!previous) {
      byLabel.set(keyOf(option.label), { ...option, id: `o${byLabel.size + 1}` })
    }
  }
  return [...byLabel.values()].map((option, index) => ({ ...option, id: `o${index + 1}` }))
}

/**
 * Merge incoming decisions with the cards already on screen. Existing ids and
 * user selections survive; already-confirmed choices never become implicit cards again.
 */
export function mergeDecisions({ incoming, existing, now = Date.now() }) {
  const existingByKey = new Map()
  for (const decision of existing || []) {
    if (decision?.title) existingByKey.set(decisionKey(decision), decision)
  }
  const emitted = new Set()
  const decisions = []
  let dropped = 0
  for (const candidate of incoming || []) {
    const key = decisionKey(candidate)
    if (!key || emitted.has(key)) {
      dropped += 1
      continue
    }
    const previous = existingByKey.get(key)
    if (previous && isPermanentlyConfirmed(previous)) {
      dropped += 1
      continue
    }
    emitted.add(key)
    if (!previous) {
      decisions.push(candidate)
      continue
    }
    const options = mergeOptions(previous, candidate)
    const selectedLabels = new Set((previous.selectedOptionIds || []).map(id =>
      keyOf(previous.options?.find(option => option.id === id)?.label)))
    const selectedOptionIds = options
      .filter(option => selectedLabels.has(keyOf(option.label)))
      .map(option => option.id)
    decisions.push({
      ...candidate,
      id: previous.id,
      createdAt: previous.createdAt,
      updatedAt: now,
      justification: candidate.justification || previous.justification || '',
      options,
      defaultOptionIds: options.filter(option => option.isDefault).map(option => option.id),
      selectedOptionIds: selectedOptionIds.length > 0
        ? selectedOptionIds
        : (candidate.defaultOptionIds?.length ? candidate.defaultOptionIds : previous.selectedOptionIds || []),
      status: previous.userModified ? (previous.status === 'not_followed' ? 'not_followed' : previous.status) : 'detected',
      userModified: previous.userModified === true,
    })
  }
  // A pending or failed user revision must survive even when the new output
  // produces no fresh implicit decisions: the verification step still needs it.
  for (const previous of existing || []) {
    const key = decisionKey(previous)
    if (!key || emitted.has(key)) continue
    if (['applied', 'applying', 'not_followed'].includes(previous.status) && previous.userModified) {
      decisions.push(previous)
      emitted.add(key)
    }
  }
  return { decisions, dropped }
}
