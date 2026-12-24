/** Deterministic, plugin-owned decision dependency graph. Edges are explicit or inferred, never host facts. */

function normalize(value) {
  return String(value ?? '').normalize('NFKC').trim().toLowerCase()
}

function labelsOf(decision) {
  if (Array.isArray(decision.selectedOptionIds) && decision.selectedOptionIds.length) {
    const picked = decision.selectedOptionIds
      .map(id => (decision.options || []).find(option => option.id === id)?.label)
      .filter(Boolean)
    if (picked.length) return picked
  }
  if (decision.customText) return [String(decision.customText)]
  const defaults = (decision.options || []).filter(option => option.isDefault).map(option => option.label)
  return defaults.length ? defaults : (decision.options || []).slice(0, 1).map(option => option.label)
}

/** Build a bounded graph from active decisions, verified history, policy and the user goal. */
export function buildDecisionGraph({ decisions = [], history = [], policy = null, userRequest = '', now = Date.now() } = {}) {
  const nodes = []
  const edges = []
  const conflicts = []
  const decisionIds = new Set(decisions.map(decision => decision.id))
  if (userRequest.trim()) {
    nodes.push({ id: 'goal', type: 'goal', label: userRequest.trim().slice(0, 120) })
  }
  for (const decision of decisions) {
    nodes.push({
      id: decision.id,
      type: 'decision',
      label: decision.title,
      dimension: decision.dimension,
      kind: decision.kind || '',
      status: decision.status,
      policyAction: decision.policyAction || 'allow',
      priority: decision.priority,
    })
  }
  for (const decision of decisions) {
    if (nodes.some(node => node.id === 'goal')) {
      edges.push({ from: 'goal', to: decision.id, type: 'affects', confidence: 'inferred', reason: 'goal_scope' })
    }
    const explicit = Array.isArray(decision.dependsOn) ? decision.dependsOn : []
    for (const dependency of explicit) {
      if (dependency === decision.id || !decisionIds.has(dependency)) continue
      edges.push({ from: dependency, to: decision.id, type: 'depends_on', confidence: 'explicit', reason: 'declared_dependency' })
    }
  }
  for (const dependent of decisions) {
    const text = `${labelsOf(dependent).join(' ')} ${dependent.explanation || ''} ${dependent.justification || ''}`.toLowerCase()
    for (const prerequisite of decisions) {
      if (prerequisite.id === dependent.id) continue
      if (!prerequisite.title || prerequisite.title.length < 2) continue
      if (!text.includes(prerequisite.title.toLowerCase())) continue
      if (edges.some(edge => edge.from === prerequisite.id && edge.to === dependent.id && edge.type === 'depends_on')) continue
      edges.push({ from: prerequisite.id, to: dependent.id, type: 'depends_on', confidence: 'inferred', reason: 'option_mentions_decision' })
    }
  }
  const seenPairs = new Set()
  for (let i = 0; i < decisions.length; i += 1) {
    for (let j = i + 1; j < decisions.length; j += 1) {
      const a = decisions[i]
      const b = decisions[j]
      const aKey = normalize(a.kind || a.category || '')
      const bKey = normalize(b.kind || b.category || '')
      if (!aKey || aKey !== bKey || aKey === '') continue
      const pair = [a.id, b.id].sort().join('|')
      if (seenPairs.has(pair)) continue
      const aChoice = labelsOf(a).sort().join('|')
      const bChoice = labelsOf(b).sort().join('|')
      if (aChoice === bChoice) continue
      seenPairs.add(pair)
      conflicts.push({ a: a.id, b: b.id, reason: 'same_category_different_choice', category: aKey })
      edges.push({ from: a.id, to: b.id, type: 'conflicts_with', confidence: 'inferred', reason: aKey })
    }
  }
  if (policy && typeof policy === 'object') {
    const categories = [
      ...(Array.isArray(policy.prohibited) ? policy.prohibited.map(value => ({ action: 'block', value })) : []),
      ...(Array.isArray(policy.require_approval) ? policy.require_approval.map(value => ({ action: 'require_approval', value })) : []),
    ]
    for (const item of categories) {
      const constraintId = `constraint:${item.action}:${item.value}`
      const linked = decisions.filter(decision => normalize(decision.kind || decision.category) === normalize(item.value))
      if (!linked.length) continue
      nodes.push({ id: constraintId, type: 'constraint', label: `${item.action}:${item.value}` })
      for (const decision of linked) {
        edges.push({ from: constraintId, to: decision.id, type: 'constrains', confidence: 'explicit', reason: item.action })
      }
    }
  }
  return { generatedAt: now, goal: userRequest.trim().slice(0, 120), nodes, edges, conflicts }
}

/** Transitive dependents of one or more changed nodes, using only `depends_on` edges. */
export function impactScope(graph, changedIds = []) {
  const seeds = Array.isArray(changedIds) ? changedIds : [changedIds]
  const reached = new Set()
  const queue = [...seeds]
  while (queue.length) {
    const current = queue.shift()
    for (const edge of graph?.edges || []) {
      if (edge.type !== 'depends_on' || edge.from !== current) continue
      if (reached.has(edge.to)) continue
      reached.add(edge.to)
      queue.push(edge.to)
    }
  }
  return [...reached]
}

export function graphSummary(graph) {
  const nodes = Array.isArray(graph?.nodes) ? graph.nodes : []
  const edges = Array.isArray(graph?.edges) ? graph.edges : []
  return {
    nodes: nodes.length,
    decisionNodes: nodes.filter(node => node.type === 'decision').length,
    constraintNodes: nodes.filter(node => node.type === 'constraint').length,
    edges: edges.length,
    explicitEdges: edges.filter(edge => edge.confidence === 'explicit').length,
    inferredEdges: edges.filter(edge => edge.confidence === 'inferred').length,
    conflicts: Array.isArray(graph?.conflicts) ? graph.conflicts.length : 0,
  }
}

/** Deterministic local-replan scope: list affected dependents; never runs tools or edits files. */
export function localReplan(graph, changedIds = []) {
  const seeds = Array.isArray(changedIds) ? [...new Set(changedIds)] : [changedIds]
  const labels = new Map((graph?.nodes || []).map(node => [node.id, node.label]))
  const affectedIds = impactScope(graph, seeds)
  return {
    changedIds: seeds,
    affectedIds,
    reviewNodes: affectedIds.map(id => ({ id, label: labels.get(id) || id })),
  }
}
