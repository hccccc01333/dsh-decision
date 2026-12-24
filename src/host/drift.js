import { evaluateToolPolicy } from './gate.js'

function normalize(value) {
  return String(value ?? '').normalize('NFKC').trim().toLowerCase()
}

function chosenLabels(decision) {
  if (Array.isArray(decision.selectedOptionIds) && decision.selectedOptionIds.length) {
    const picked = decision.selectedOptionIds
      .map(id => (decision.options || []).find(option => option.id === id)?.label)
      .filter(Boolean)
    if (picked.length) return picked
  }
  if (decision.customText) return [String(decision.customText)]
  const defaults = (decision.options || []).filter(option => option.isDefault).map(option => option.label)
  return defaults.length ? defaults : []
}

function finding(partial, now) {
  return {
    id: partial.key || `${partial.kind}:${partial.title}`,
    key: partial.key || `${partial.kind}:${partial.title}`,
    kind: partial.kind,
    severity: partial.severity || 'medium',
    title: partial.title,
    detail: partial.detail || '',
    decisionId: partial.decisionId || null,
    toolName: partial.toolName || null,
    detectedAt: partial.detectedAt || now,
  }
}

/** Deterministic drift checks against active decisions, verified history and policy. */
export function findDecisionDrift({ decisions = [], history = [], policy = null } = {}, now = Date.now()) {
  const findings = []
  for (const decision of decisions) {
    if (decision.policyAction === 'block') {
      findings.push(finding({
        key: `decision:${decision.id}:prohibited`,
        kind: 'policy_violation',
        severity: 'high',
        title: `决策违反禁止规则：${decision.title}`,
        detail: (decision.policyReasons || []).join(', ') || 'prohibited by decision policy',
        decisionId: decision.id,
      }, now))
    } else if (decision.policyAction === 'require_approval') {
      findings.push(finding({
        key: `decision:${decision.id}:approval`,
        kind: 'approval_required',
        severity: 'medium',
        title: `决策需要确认：${decision.title}`,
        detail: (decision.policyReasons || []).join(', ') || 'approval required by decision policy',
        decisionId: decision.id,
      }, now))
    }
    if (policy?.constraints && typeof policy.constraints === 'object') {
      if (Object.prototype.hasOwnProperty.call(policy.constraints, 'max_extra_cost_usd')) {
        const max = policy.constraints.max_extra_cost_usd
        if (typeof decision.extraCostUsd === 'number' && Number.isFinite(decision.extraCostUsd) && decision.extraCostUsd > max) {
          findings.push(finding({
            key: `decision:${decision.id}:cost`,
            kind: 'constraint_violation',
            severity: 'high',
            title: `决策超出成本约束：${decision.title}`,
            detail: `extraCostUsd ${decision.extraCostUsd} > ${max}`,
            decisionId: decision.id,
          }, now))
        }
      }
      if (policy.constraints.preserve_public_api === true && decision.changesPublicApi === true) {
        findings.push(finding({
          key: `decision:${decision.id}:public_api`,
          kind: 'constraint_violation',
          severity: 'high',
          title: `决策破坏公共 API：${decision.title}`,
          detail: 'preserve_public_api=true but changesPublicApi=true',
          decisionId: decision.id,
        }, now))
      }
    }
    const prior = [...history].reverse().find(item =>
      item.status === 'verified'
      && normalize(item.title) === normalize(decision.title)
      && chosenLabels(item).length > 0)
    if (prior) {
      const before = chosenLabels(prior).map(normalize).sort().join('|')
      const after = chosenLabels(decision).map(normalize).sort().join('|')
      if (before !== after) {
        findings.push(finding({
          key: `decision:${decision.id}:confirmed:${prior.id}`,
          kind: 'confirmed_decision_changed',
          severity: 'high',
          title: `已确认选择被改变：${decision.title}`,
          detail: `之前：${chosenLabels(prior).join('、')}；现在：${chosenLabels(decision).join('、')}`,
          decisionId: decision.id,
        }, now))
      }
    }
  }
  return findings
}

function parseArguments(raw) {
  if (raw && typeof raw === 'object') return raw
  try {
    return JSON.parse(String(raw ?? '{}'))
  } catch {
    return {}
  }
}

function collectPaths(value, paths = []) {
  if (Array.isArray(value)) {
    for (const item of value) collectPaths(item, paths)
    return paths
  }
  if (!value || typeof value !== 'object') return paths
  for (const [key, item] of Object.entries(value)) {
    if (typeof item === 'string' && /^(path|file_path|filepath|target_file|destination|dest)$/i.test(key)) paths.push(item)
    else if (item && typeof item === 'object') collectPaths(item, paths)
  }
  return paths
}

function escapesWorkspace(pathValue, workspaceDir) {
  if (!workspaceDir) return false
  const text = String(pathValue)
  if (/(^|[:/\\])\.\.([/\\]|$)/.test(text)) return true
  if (/^[A-Za-z]:[\\/]/.test(text) || text.startsWith('/')) {
    const normalizePath = value => value.replace(/\\/g, '/').replace(/\/+$/g, '').toLowerCase()
    const root = normalizePath(String(workspaceDir))
    if (!normalizePath(text).startsWith(`${root}/`) && normalizePath(text) !== root) return true
  }
  return false
}

/** Deterministic checks from one observed tool call; raw arguments are not persisted. */
export function findToolDrift({ name, arguments: args, seq, turn }, policy, { workspaceDir = '', now = Date.now() } = {}) {
  const findings = []
  const evaluation = evaluateToolPolicy({ name, arguments: args }, policy)
  if (evaluation.action === 'block') {
    findings.push(finding({
      key: `tool:${seq ?? turn ?? name}:${name}:prohibited`,
      kind: 'prohibited_tool_call',
      severity: 'high',
      title: `工具调用触碰禁止规则：${name}`,
      detail: evaluation.reasons.join(', '),
      toolName: name,
    }, now))
  } else if (evaluation.action === 'require_approval') {
    findings.push(finding({
      key: `tool:${seq ?? turn ?? name}:${name}:approval`,
      kind: 'approval_required_tool_call',
      severity: 'medium',
      title: `工具调用需要确认：${name}`,
      detail: evaluation.reasons.join(', '),
      toolName: name,
    }, now))
  }
  const parsed = parseArguments(args)
  for (const candidate of collectPaths(parsed)) {
    if (!escapesWorkspace(candidate, workspaceDir)) continue
    findings.push(finding({
      key: `tool:${seq ?? turn ?? name}:${name}:path`,
      kind: 'path_outside_workspace',
      severity: 'high',
      title: `工具访问工作区外路径：${name}`,
      detail: candidate,
      toolName: name,
    }, now))
  }
  return findings
}

export function mergeFindings(existing = [], incoming = [], limit = 50) {
  const map = new Map()
  for (const item of [...existing, ...incoming]) {
    if (!item || typeof item !== 'object') continue
    const key = item.key || item.id || `${item.kind}:${item.title}`
    map.set(key, { ...item, key, id: item.id || key })
  }
  return [...map.values()].sort((left, right) => (left.detectedAt || 0) - (right.detectedAt || 0)).slice(-limit)
}
