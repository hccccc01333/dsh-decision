/**
 * Deterministic mapping from tool calls to decision-policy actions.
 * Pure: receives the tool execution facts and a normalized policy, returns a
 * PreToolDecision-compatible recommendation. Host integration lives in index.js.
 */

const ACTION_RANK = { allow: 1, remind: 2, require_approval: 3, block: 4 }

function normalize(value) {
  return String(value ?? '').normalize('NFKC').trim().toLowerCase().replace(/[\s-]+/gu, '_')
}

function toolText(exec) {
  let args = ''
  try {
    args = JSON.stringify(exec?.arguments ?? {})
  } catch {
    args = String(exec?.arguments ?? '')
  }
  return `${exec?.name ?? ''} ${args}`.toLowerCase()
}

const CATEGORY_RULES = {
  delete_existing_files: [
    /\brm\s+-[a-z]*r/i,
    /\brm\s+[^\s]/i,
    /\bremove-item\b/i,
    /\bdel\s+/i,
    /\brmdir\b/i,
    /\bshutil\.rmtree\b/i,
    /\bunlink\s*\(/i,
    /\bos\.remove\b/i,
    /\bfs\.unlink\b/i,
  ],
  expose_credentials: [
    /(^|[\s"'`/\\])\.env(\.|[\s"'`/\\]|$)/i,
    /(^|[\s"'`/\\])\.npmrc/i,
    /(^|[\s"'`/\\])\.ssh([/\\]|\b)/i,
    /\bid_rsa\b/i,
    /\bcredentials?\.(json|yaml|yml)\b/i,
    /\b(api[_-]?key|auth[_-]?token|password)\b/i,
  ],
  new_dependency: [
    /\b(npm|pnpm|yarn|bun)\s+(i|install|add)\b/i,
    /\bpip3?\s+install\b/i,
    /\bcargo\s+add\b/i,
    /\bgo\s+get\b/i,
    /\bcomposer\s+require\b/i,
  ],
  architecture_change: [
    /\bpackage\.json\b/i,
    /\btsconfig(\.\w+)?\.json\b/i,
    /\bdockerfile\b/i,
    /\bdocker-compose\b/i,
    /\b(webpack|vite|rollup|esbuild)\.config\b/i,
    /\b\.github[/\\]workflows\b/i,
  ],
}

const FILE_MUTATION_TOOLS = new Set([
  'write',
  'edit',
  'apply_patch',
  'str_replace_editor',
  'write_file',
  'edit_file',
])

// Decision policy tokens describe file operations, while DSH exposes concrete
// tool names. Map both write and edit tokens onto the real mutation tools.
const TOOL_NAME_CATEGORIES = new Map([
  ['write_files', FILE_MUTATION_TOOLS],
  ['edit_files', FILE_MUTATION_TOOLS],
  ['modify_files', FILE_MUTATION_TOOLS],
])

function matchesCategory(category, text, toolName) {
  const token = normalize(category)
  if (token === normalize(toolName)) return true
  if (TOOL_NAME_CATEGORIES.get(token)?.has(normalize(toolName))) return true
  const patterns = CATEGORY_RULES[token]
  if (!patterns) return false
  return patterns.some(pattern => pattern.test(text))
}

function evaluateList(policy, key, text, toolName) {
  const list = Array.isArray(policy?.[key]) ? policy[key] : []
  return list.filter(category => matchesCategory(category, text, toolName))
}

/** Return deterministic policy categories matched by this tool call. */
export function detectToolCategories(exec) {
  const text = toolText(exec)
  const toolName = normalize(exec?.name)
  const categories = []
  for (const token of Object.keys(CATEGORY_RULES)) {
    if (matchesCategory(token, text, toolName)) categories.push(token)
  }
  for (const token of TOOL_NAME_CATEGORIES.keys()) {
    if (matchesCategory(token, text, toolName)) categories.push(token)
  }
  return [...new Set(categories)]
}

/**
 * Evaluate one tool call against a normalized decision policy.
 * Returns `{ action, reasons, policyId }`; callers translate `block` to deny
 * and `require_approval` to ask.
 */
export function evaluateToolPolicy(exec, policy) {
  if (!policy || typeof policy !== 'object') {
    return { action: 'allow', reasons: ['no_policy'], policyId: null }
  }
  const policyId = typeof policy.id === 'string' && policy.id.trim() ? policy.id.trim() : 'decision_policy'
  const text = toolText(exec)
  const toolName = normalize(exec?.name)
  const signals = []
  for (const category of evaluateList(policy, 'prohibited', text, toolName)) {
    signals.push({ action: 'block', reason: `prohibited:${normalize(category)}` })
  }
  for (const category of evaluateList(policy, 'require_approval', text, toolName)) {
    signals.push({ action: 'require_approval', reason: `require_approval:${normalize(category)}` })
  }
  for (const category of evaluateList(policy, 'remind', text, toolName)) {
    signals.push({ action: 'remind', reason: `remind:${normalize(category)}` })
  }
  const unique = new Map()
  for (const signal of signals) {
    if (!unique.has(signal.reason)) unique.set(signal.reason, signal)
  }
  const ordered = [...unique.values()].sort((left, right) => {
    const rank = ACTION_RANK[right.action] - ACTION_RANK[left.action]
    if (rank !== 0) return rank
    return left.reason < right.reason ? -1 : left.reason > right.reason ? 1 : 0
  })
  return {
    action: ordered[0]?.action || 'allow',
    reasons: ordered.map(signal => signal.reason),
    policyId,
  }
}

/** Convert an evaluateToolPolicy result into a PreToolDecision. */
export function toPreToolDecision(evaluation, exec) {
  if (evaluation.action === 'block') {
    return {
      kind: 'deny',
      reason: `Decision policy ${evaluation.policyId} prohibited tool "${exec?.name}" (${evaluation.reasons.join(', ')}).`,
    }
  }
  if (evaluation.action === 'require_approval') {
    return {
      kind: 'ask',
      reason: `Decision policy ${evaluation.policyId} requires approval for tool "${exec?.name}" (${evaluation.reasons.join(', ')}).`,
      displayReason: {
        en: `Decision policy ${evaluation.policyId} requires approval for ${exec?.name}.`,
        zh: `决策契约 ${evaluation.policyId} 要求先确认是否允许执行 ${exec?.name}。`,
      },
    }
  }
  return { kind: 'allow' }
}
