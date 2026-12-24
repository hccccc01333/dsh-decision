/** Structured long-term choice memory. Only verified user choices are promoted. */

function normalize(value) {
  return String(value ?? '').normalize('NFKC').trim().toLowerCase()
}

export function chosenLabels(decision) {
  if (Array.isArray(decision?.selectedOptionIds) && decision.selectedOptionIds.length) {
    const picked = decision.selectedOptionIds
      .map(id => (decision.options || []).find(option => option.id === id)?.label)
      .filter(Boolean)
    if (picked.length) return picked
  }
  if (decision?.customText) return [String(decision.customText)]
  return []
}

export function memoryEntryFromDecision(decision, { workspace = 'global', now = Date.now() } = {}) {
  if (!decision || !['verified'].includes(decision.status)) return null
  const selected = chosenLabels(decision)
  if (!selected.length) return null
  return {
    id: `mem_${normalize(workspace)}_${normalize(decision.title)}_${selected.map(normalize).join('|')}`,
    workspace: normalize(workspace) || 'global',
    title: decision.title,
    selected,
    dimension: decision.dimension || 'practical',
    kind: decision.kind || '',
    source: 'verified_user_choice',
    updatedAt: now,
  }
}

export function mergeMemory(existing = [], entries = [], { limit = 500 } = {}) {
  const map = new Map()
  for (const entry of [...existing, ...entries]) {
    if (!entry || typeof entry !== 'object') continue
    const key = `${normalize(entry.workspace)}:${normalize(entry.title)}:${(entry.selected || []).map(normalize).join('|')}`
    const previous = map.get(key)
    if (!previous || (entry.updatedAt || 0) >= (previous.updatedAt || 0)) map.set(key, { ...entry })
  }
  return [...map.values()]
    .sort((left, right) => (left.updatedAt || 0) - (right.updatedAt || 0))
    .slice(-limit)
}

export function memoryForWorkspace(memory = [], workspace = 'global', limit = 20) {
  const scope = normalize(workspace) || 'global'
  return memory
    .filter(entry => normalize(entry.workspace) === scope)
    .slice(-limit)
}
