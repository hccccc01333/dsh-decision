/** Structured long-term choice memory: verified revisions plus explicit saves. */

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
  const custom = decision?.customText || decision?.customValue
  if (custom && String(custom).trim()) return [String(custom).trim()]
  return []
}

export function memoryEntryForChoice(
  choice = {},
  { workspace = 'global', now = Date.now() } = {},
) {
  const { title, selected, dimension, kind } = choice || {}
  const cleanTitle = typeof title === 'string' ? title.trim() : ''
  if (!cleanTitle) return null
  if (!Array.isArray(selected) || selected.length === 0) return null
  if (!selected.every(item => typeof item === 'string' && item.trim().length > 0)) return null
  const cleanSelected = selected.map(item => item.trim())
  const scope = normalize(workspace) || 'global'
  return {
    id: `mem_${scope}_${normalize(cleanTitle)}_${cleanSelected.map(normalize).join('|')}`,
    workspace: scope,
    title: cleanTitle,
    selected: cleanSelected,
    dimension: dimension || 'practical',
    kind: kind || '',
    source: 'user_saved_choice',
    updatedAt: now,
  }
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
