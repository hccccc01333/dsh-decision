import { detectToolCategories } from './gate.js'

export const HIGH_RISK_CATEGORIES = Object.freeze([
  'new_dependency',
  'delete_existing_files',
  'expose_credentials',
  'architecture_change',
])

export const ALL_CHECKPOINT_CATEGORIES = Object.freeze([
  ...HIGH_RISK_CATEGORIES,
  'write_files',
  'edit_files',
  'modify_files',
])

export const CATEGORY_LABEL = Object.freeze({
  new_dependency: '新增外部依赖',
  delete_existing_files: '删除已有文件',
  expose_credentials: '读取密钥或凭证',
  architecture_change: '改项目结构或构建配置',
  write_files: '写入项目文件',
  edit_files: '修改项目文件',
  modify_files: '修改项目文件',
  write_files: '修改项目文件',
  edit_files: '修改项目文件',
  modify_files: '修改项目文件',
})

const CATEGORY_RISK_TEXT = Object.freeze({
  new_dependency: '这个选择可能影响部署复杂度、维护成本和项目架构。',
  delete_existing_files: '删除后可能无法恢复。',
  expose_credentials: '这可能泄露密钥、令牌或其他敏感信息。',
  architecture_change: '这会改变项目结构或构建方式，影响后续开发。',
  write_files: '这会写入项目文件，修改可能需要额外核对。',
  edit_files: '这会修改项目文件，修改可能需要额外核对。',
  modify_files: '这会修改项目文件，修改可能需要额外核对。',
})

const READ_ONLY_TOOL_NAMES = new Set([
  'read', 'read_file', 'view', 'view_file', 'open', 'open_file', 'cat', 'list', 'ls', 'glob', 'grep', 'search', 'find', 'stat', 'inspect', 'get', 'head', 'tail',
])
const SHELL_TOOL_NAMES = new Set(['bash', 'shell', 'powershell', 'exec', 'run_command', 'terminal', 'sh'])
const SHELL_MUTATION_PATTERN = /(?:^|[;&|]\s*)(?:rm|mv|cp|sed\s+-i|perl\s+-pi|tee|touch|mkdir|npm\s+(?:i|install|pkg\s+set)|pnpm\s+(?:add|install)|yarn\s+(?:add|install)|pip3?\s+install|cargo\s+add|go\s+get|set-content|out-file|add-content|apply_patch|write|edit)\b|(?:>|>>|\|\s*out-file)/i

function isReadOnlyExec(exec) {
  const tool = String(exec?.name || '').trim().toLowerCase()
  if (READ_ONLY_TOOL_NAMES.has(tool)) return true
  if (SHELL_TOOL_NAMES.has(tool)) {
    let args = exec?.arguments
    if (typeof args === 'string') {
      try { args = JSON.parse(args) } catch { /* keep raw string */ }
    }
    const command = typeof args === 'string' ? args : String(args?.command || args?.cmd || args?.script || '')
    return command.trim().length > 0 && !SHELL_MUTATION_PATTERN.test(command)
  }
  return false
}

const ARCH_PATH_PATTERN = new RegExp(
  '(?:^|[/\\\\])(?:' + [
    'package' + '\\.' + 'json',
    'tsconfig' + '(?:\\.\\w+)?\\.' + 'json',
    'docker' + 'file',
    'docker-' + 'compose[^/\\\\]*',
    '(?:webpack|vite|rollup|esbuild)' + '\\.config\\.[a-z]+',
    '\\.github[/\\\\]workflows[/\\\\][^/\\\\]+',
  ].join('|') + ')(?:$|[/\\\\])', 'i')

function parseToolArguments(exec) {
  let args = exec?.arguments
  if (typeof args === 'string') {
    try { args = JSON.parse(args) } catch { /* keep raw */ }
  }
  return args && typeof args === 'object' ? args : { raw: typeof args === 'string' ? args : '' }
}

function architectureTargetMatches(exec) {
  const tool = String(exec?.name || '').trim().toLowerCase()
  if (SHELL_TOOL_NAMES.has(tool) || tool === 'pwsh') {
    const args = parseToolArguments(exec)
    const command = String(args?.command || args?.cmd || args?.script || args?.raw || '')
    return ARCH_PATH_PATTERN.test(command)
  }
  const args = parseToolArguments(exec)
  const paths = []
  for (const key of ['path', 'file_path', 'filePath', 'target_file', 'file', 'filename', 'absolute_path']) {
    if (typeof args?.[key] === 'string') paths.push(args[key])
  }
  if (Array.isArray(args?.files)) {
    for (const f of args.files) if (typeof f === 'string') paths.push(f)
  }
  const patch = String(args?.patch || args?.input || args?.raw || '')
  for (const match of patch.matchAll(/^\*\*\* (?:Update|Add|Delete) File: (.+)$/gm)) paths.push(match[1].trim())
  return paths.some(item => ARCH_PATH_PATTERN.test(item))
}

/** Return the highest-priority configured category for a tool call, or null. */
export function checkpointCategory(exec, allowedCategories = HIGH_RISK_CATEGORIES) {
  const categories = detectToolCategories(exec)
  const allowed = Array.isArray(allowedCategories) && allowedCategories.length
    ? allowedCategories
    : HIGH_RISK_CATEGORIES
  const readOnly = isReadOnlyExec(exec)
  for (const category of allowed) {
    if (!categories.includes(category)) continue
    // Reading package.json/tsconfig or running `cat package.json` is not an
    // architecture change. Reading secrets remains gated.
    if (readOnly && category !== 'expose_credentials') continue
    // A doc write whose content mentions a config filename is not an architecture change; only the target path/command decides.
    if (category === 'architecture_change' && !readOnly && !architectureTargetMatches(exec)) continue
    return category
  }
  return null
}

/**
 * Build plain-language choices for the realtime checkpoint overlay. When a
 * related decision exists, its non-default alternatives become "reject and
 * replan" choices; the plugin never rewrites tool arguments.
 */
export function buildCheckpointChoices(exec, category, decision = null) {
  const choices = [{
    id: 'allow',
    kind: 'primary',
    label: '确认并继续',
    description: `允许本次 ${exec?.name || '工具'} 操作继续执行。`,
  }]
  if (decision && Array.isArray(decision.options)) {
    for (const option of decision.options) {
      if (!option || option.isDefault || typeof option.id !== 'string') continue
      choices.push({
        id: `alternative:${option.id}`,
        kind: 'alternative',
        label: option.label,
        description: option.description || '不执行刚才的工具，让 AI 改用这个方案重新规划。',
        optionId: option.id,
      })
    }
  }
  choices.push({
    id: 'reject',
    kind: 'alternative',
    label: '不采用这个方案，让 AI 重新规划',
    description: '不执行这次工具调用，把你的要求交回给 AI，让它换一种做法。',
  })
  choices.push({
    id: 'cancel',
    kind: 'ghost',
    label: '取消这次操作',
    description: '取消本次尚未执行的工具调用。',
  })
  return choices
}

export function buildCheckpointPrompt(exec, category, related = null) {
  const label = CATEGORY_LABEL[category] || category
  const title = `实时确认：${label}`
  const target = exec?.name ? `AI 准备调用工具「${exec.name}」` : 'AI 准备执行一个操作'
  const relatedText = related?.title ? `；关联选择：${related.title}` : ''
  return {
    title,
    message: `${target}，涉及「${label}」${relatedText}。${CATEGORY_RISK_TEXT[category] || ''}`,
    catalog: 'checkpoint',
    category,
  }
}

const GENERIC_COMMAND_TOKENS = new Set([
  'install', 'add', 'remove', 'delete', 'update', 'run', 'test', 'build', 'npm', 'pnpm', 'yarn', 'bun', 'pip', 'pip3', 'cargo', 'composer', 'bash', 'shell', 'command', 'write', 'edit', 'apply_patch', 'str_replace_editor', 'file', 'files', 'path', 'src', 'true', 'false',
])

function extractArgumentTokens(exec) {
  let text = ''
  try {
    text = typeof exec?.arguments === 'string' ? exec.arguments : JSON.stringify(exec?.arguments ?? {})
  } catch {
    text = String(exec?.arguments ?? '')
  }
  const lower = text.toLowerCase()
  const raw = lower.match(/[a-z0-9@][a-z0-9@._/-]{2,}/g) || []
  const tokens = new Set()
  for (const token of raw) {
    const cleaned = token.replace(/^[("-]+|[)"',:;]+$/g, '')
    if (!cleaned) continue
    const pieces = [cleaned]
    if (cleaned.includes('/')) pieces.push(...cleaned.split('/').filter(Boolean))
    if (cleaned.startsWith('@')) pieces.push(cleaned.slice(1))
    for (const piece of pieces) {
      if (piece.length < 3 || GENERIC_COMMAND_TOKENS.has(piece)) continue
      if (/^(with|from|that|this|into|the|and|for|true|false)$/.test(piece)) continue
      tokens.add(piece)
    }
  }
  return [...tokens]
}

/**
 * Best-effort correlation between a pending tool call and a live decision card.
 * Returns `{decision, confidence:'inferred', strength, score, reason}` or null. This is plugin
 * inference, not a host-native relationship.
 */
export function findRelatedDecision(exec, decisions = [], category = '') {
  const argTokens = extractArgumentTokens(exec)
  let best = null
  let bestScore = 0
  let bestReasons = []
  let bestOptionMatch = false
  for (const decision of decisions) {
    const identifiers = [decision.kind, decision.category, ...(decision.categories || []), ...(decision.tags || [])]
      .filter(Boolean)
      .map(value => String(value).toLowerCase())
    const haystack = [
      decision.title,
      decision.explanation,
      decision.justification,
      ...(decision.options || []).map(option => option.label),
      decision.evidence?.quote,
    ].filter(Boolean).join(' ').toLowerCase()
    let score = 0
    const reasons = []
    let optionMatch = false
    if (category && identifiers.some(token => token === category || token.includes(category) || category.includes(token))) {
      score += 2
      reasons.push(`同类别：${category}`)
    }
    const titleAndOptions = [decision.title, ...(decision.options || []).map(option => option.label)]
      .filter(Boolean).join(' ').toLowerCase()
    const matchedTokens = argTokens.filter(token => haystack.includes(token)).slice(0, 4)
    if (matchedTokens.length) {
      score += matchedTokens.length * 2
      if (matchedTokens.some(token => titleAndOptions.includes(token))) {
        score += 2
        optionMatch = true
      }
      reasons.push(`提到了：${matchedTokens.join('、')}`)
    }
    if (score > bestScore) {
      best = decision
      bestScore = score
      bestReasons = reasons
      bestOptionMatch = optionMatch
    }
  }
  // Require an argument-keyword hit (category alone only identifies risk type,
  // not a specific decision). This avoids attaching unrelated cards to a tool.
  if (!best || bestScore < 4 || !bestReasons.some(reason => reason.startsWith('提到了：'))) return null
  const strength = bestScore >= 8 || (bestScore >= 6 && bestOptionMatch) ? 'high'
    : bestScore >= 4 && bestOptionMatch ? 'medium' : 'low'
  return { decision: best, confidence: 'inferred', strength, score: bestScore, reason: bestReasons.join('；') }
}

export function checkpointChoiceToDecision(choiceId, choiceLabel, exec) {
  if (choiceId === 'allow') return { kind: 'allow' }
  if (choiceId === 'cancel' || choiceId === '__cancel__') return { kind: 'cancel' }
  if (choiceId === '__timeout__') return null
  const chosen = choiceLabel && choiceLabel !== choiceId ? `「${choiceLabel}」` : ''
  return {
    kind: 'deny',
    reason: `用户没有同意继续执行工具「${exec?.name || ''}」。用户选择了${chosen || '其他方案'}。请不要执行刚才的操作，按用户的选择重新规划并说明将如何调整。`,
  }
}
