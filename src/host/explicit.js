const NEGATIONS = [
  '不要', '不用', '别用', '无需', '不需要', '不采用', '不考虑', '不能', '禁止',
  'not', 'never', 'without', 'avoid', 'no',
]

function normalize(value) {
  return String(value ?? '').toLowerCase().replace(/\s+/g, '')
}

function isNegated(window) {
  return NEGATIONS.some(word => window.includes(word))
}

/**
 * Conservative explicit-choice guard. The observer prompt already excludes
 * user-specified requirements, but real models occasionally leak them back as
 * cards. Only single-choice decisions with a distinctive option label (>= 3
 * normalized chars) are checked; a positive mention in the user request drops
 * the card, while a nearby negation ("不要 React") keeps it.
 */
export function isExplicitlyChosen(decision, userRequest) {
  if (!decision || decision.mode !== 'single') return false
  const request = normalize(userRequest)
  if (!request) return false
  for (const option of decision.options || []) {
    const label = normalize(option?.label)
    if (label.length < 3) continue
    let from = 0
    while (from <= request.length) {
      const index = request.indexOf(label, from)
      if (index === -1) break
      const window = request.slice(Math.max(0, index - 10), index + label.length + 10)
      if (!isNegated(window)) return true
      from = index + label.length
    }
  }
  return false
}

export function filterExplicitChoices(decisions, userRequest) {
  const kept = []
  let dropped = 0
  for (const decision of decisions || []) {
    if (isExplicitlyChosen(decision, userRequest)) dropped += 1
    else kept.push(decision)
  }
  return { decisions: kept, dropped }
}
