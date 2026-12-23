import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

export const POLICY_FILENAMES = Object.freeze([
  '.dsh-decision.policy.yml',
  '.dsh-decision.policy.json',
])

const ACTIONS = Object.freeze(['allow', 'remind', 'require_approval', 'block'])
const ACTION_RANK = Object.freeze({
  allow: 1,
  remind: 2,
  require_approval: 3,
  block: 4,
})

const POLICY_KEYS = new Set([
  'id',
  'policy_id',
  'scope',
  'autonomous',
  'require_approval',
  'prohibited',
  'remind',
  'constraints',
  'kind_actions',
  'dimension_actions',
])

const BUILTIN_DIMENSION_ACTIONS = Object.freeze({
  practical: 'allow',
  preference: 'allow',
  value: 'remind',
  epistemic: 'remind',
})

const FORBIDDEN_KEYS = new Set(['__proto__', 'prototype', 'constructor'])
const hasOwn = (object, key) => Object.prototype.hasOwnProperty.call(object, key)

/** An input problem with an optional 1-based source line. */
export class PolicyParseError extends Error {
  constructor(message, line = null) {
    super(line === null ? message : `line ${line}: ${message}`)
    this.name = 'PolicyParseError'
    this.line = line
  }
}

function fail(message, line = null) {
  throw new PolicyParseError(message, line)
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

/** Canonical form used for category, tag, kind, dimension and policy keys. */
function canonicalToken(value) {
  if (typeof value !== 'string') return ''
  return value.normalize('NFKC').trim().toLowerCase().replace(/[\s-]+/gu, '_')
}

/* -------------------------------------------------------------------------- */
/* Minimal YAML reader                                                        */
/* -------------------------------------------------------------------------- */

function stripYamlComment(line, lineNumber) {
  let single = false
  let double = false
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index]
    if (double) {
      if (char === '\\') index += 1
      else if (char === '"') double = false
      continue
    }
    if (single) {
      if (char === "'") {
        if (line[index + 1] === "'") index += 1
        else single = false
      }
      continue
    }
    if (char === '"') {
      double = true
    } else if (char === "'") {
      single = true
    } else if (char === '#' && (index === 0 || /\s/u.test(line[index - 1]))) {
      return line.slice(0, index)
    }
  }
  if (single || double) {
    fail('unterminated quoted string', lineNumber)
  }
  return line
}

function tokenizeYaml(source) {
  const tokens = []
  const lines = source.replace(/\r\n?/gu, '\n').split('\n')
  for (let index = 0; index < lines.length; index += 1) {
    const lineNumber = index + 1
    const original = lines[index]
    if (/^ *\t/u.test(original)) {
      fail('tabs are not allowed for indentation; use spaces', lineNumber)
    }
    const uncommented = stripYamlComment(original, lineNumber).trimEnd()
    if (!uncommented.trim()) continue
    const indent = /^ */u.exec(uncommented)[0].length
    const content = uncommented.slice(indent)
    if (indent === 0 && (content === '---' || content === '...')) continue
    tokens.push({ indent, content, line: lineNumber })
  }
  return tokens
}

function mappingColonIndex(text) {
  let single = false
  let double = false
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]
    if (double) {
      if (char === '\\') index += 1
      else if (char === '"') double = false
      continue
    }
    if (single) {
      if (char === "'") {
        if (text[index + 1] === "'") index += 1
        else single = false
      }
      continue
    }
    if (char === '"') {
      double = true
    } else if (char === "'") {
      single = true
    } else if (char === ':') {
      return index
    }
  }
  return -1
}

function isCompactMapping(text) {
  const index = mappingColonIndex(text)
  return index !== -1 && (index === text.length - 1 || /\s/u.test(text[index + 1]))
}

function parseSingleQuoted(text, lineNumber) {
  let output = ''
  for (let index = 1; index < text.length - 1; index += 1) {
    const char = text[index]
    if (char === "'") {
      if (text[index + 1] === "'") {
        output += "'"
        index += 1
      } else {
        fail('unescaped single quote inside a single-quoted string', lineNumber)
      }
    } else {
      output += char
    }
  }
  return output
}

function parseScalar(text, lineNumber) {
  const value = text.trim()
  if (!value) fail('expected a scalar value', lineNumber)

  if (value.startsWith("'")) {
    if (value.length < 2 || !value.endsWith("'")) {
      fail('unterminated single-quoted string', lineNumber)
    }
    return parseSingleQuoted(value, lineNumber)
  }
  if (value.startsWith('"')) {
    if (value.length < 2 || !value.endsWith('"')) {
      fail('unterminated double-quoted string', lineNumber)
    }
    try {
      const parsed = JSON.parse(value)
      if (typeof parsed !== 'string') fail('invalid double-quoted string', lineNumber)
      return parsed
    } catch (error) {
      if (error instanceof PolicyParseError) throw error
      fail(`invalid double-quoted string: ${error.message}`, lineNumber)
    }
  }
  if (/['"]/u.test(value)) {
    fail('a quoted string must wrap the whole scalar', lineNumber)
  }
  if (/^[|>]/u.test(value)) {
    fail('block scalars (| and >) are not supported', lineNumber)
  }
  if (/^[&*!%`]/u.test(value)) {
    fail('YAML anchors, aliases, tags and directives are not supported', lineNumber)
  }
  if (/^[{]/u.test(value) || /[}]$/u.test(value)) {
    fail('inline maps ({...}) are not supported', lineNumber)
  }
  if (/^(?:true|false)$/iu.test(value)) {
    return value.toLowerCase() === 'true'
  }
  if (/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/u.test(value)) {
    const number = Number(value)
    if (!Number.isFinite(number)) fail('number is not finite', lineNumber)
    return number
  }
  if (/^(?:null|~)$/iu.test(value)) {
    fail('null literals are not supported', lineNumber)
  }
  return value
}

function parseInlineArray(text, lineNumber) {
  const value = text.trim()
  if (!value.endsWith(']')) fail('inline array is missing its closing ]', lineNumber)
  const body = value.slice(1, -1)
  if (!body.trim()) return []

  const parts = []
  let current = ''
  let single = false
  let double = false
  for (let index = 0; index < body.length; index += 1) {
    const char = body[index]
    if (double) {
      current += char
      if (char === '\\') {
        index += 1
        if (index < body.length) current += body[index]
      } else if (char === '"') {
        double = false
      }
      continue
    }
    if (single) {
      current += char
      if (char === "'") {
        if (body[index + 1] === "'") {
          index += 1
          current += body[index]
        } else {
          single = false
        }
      }
      continue
    }
    if (char === '"') {
      double = true
      current += char
    } else if (char === "'") {
      single = true
      current += char
    } else if (char === '[' || char === ']' || char === '{' || char === '}') {
      fail('nested inline arrays and inline maps are not supported', lineNumber)
    } else if (char === ',') {
      parts.push(current)
      current = ''
    } else {
      current += char
    }
  }
  if (single || double) fail('unterminated quoted string inside inline array', lineNumber)
  parts.push(current)
  if (parts.some(part => !part.trim())) {
    fail('inline array contains an empty item or a trailing comma', lineNumber)
  }
  return parts.map(part => parseScalar(part, lineNumber))
}

function parseInlineValue(text, lineNumber) {
  const value = text.trim()
  if (value.startsWith('[')) return parseInlineArray(value, lineNumber)
  return parseScalar(value, lineNumber)
}

function splitKeyValue(content, lineNumber) {
  const colon = mappingColonIndex(content)
  if (colon === -1) fail('expected a "key: value" mapping entry', lineNumber)
  const key = content.slice(0, colon).trim()
  if (!/^[A-Za-z_][A-Za-z0-9_.-]*$/u.test(key)) {
    fail(`invalid mapping key "${key}"`, lineNumber)
  }
  return { key, rest: content.slice(colon + 1).trim() }
}

function parseYamlNode(tokens, cursor, indent, depth = 0) {
  if (depth > 64) fail('YAML nesting exceeds the maximum depth of 64', tokens[cursor.index]?.line ?? null)
  const line = tokens[cursor.index]
  if (!line || line.indent !== indent) {
    fail('expected a mapping or list at this indentation', line?.line ?? 1)
  }
  if (line.content === '-' || line.content.startsWith('- ')) {
    return parseYamlList(tokens, cursor, indent, depth)
  }
  return parseYamlMap(tokens, cursor, indent, depth)
}

function parseYamlMap(tokens, cursor, indent, depth) {
  const result = Object.create(null)
  const seen = new Set()
  while (cursor.index < tokens.length) {
    const line = tokens[cursor.index]
    if (line.indent < indent) break
    if (line.indent > indent) fail('unexpected indentation', line.line)
    if (line.content === '-' || line.content.startsWith('- ')) {
      fail('unexpected list item inside a mapping', line.line)
    }
    const { key, rest } = splitKeyValue(line.content, line.line)
    if (seen.has(key)) fail(`duplicate mapping key "${key}"`, line.line)
    seen.add(key)
    cursor.index += 1

    if (rest === '') {
      const next = tokens[cursor.index]
      if (next && next.indent > indent) {
        result[key] = parseYamlNode(tokens, cursor, next.indent, depth + 1)
      } else {
        result[key] = null
      }
    } else {
      const value = parseInlineValue(rest, line.line)
      const next = tokens[cursor.index]
      if (next && next.indent > indent) {
        fail('an inline value cannot also have an indented child block', next.line)
      }
      result[key] = value
    }
  }
  return result
}

function parseYamlList(tokens, cursor, indent, depth) {
  const result = []
  while (cursor.index < tokens.length) {
    const line = tokens[cursor.index]
    if (line.indent < indent) break
    if (line.indent > indent) fail('unexpected indentation inside a list', line.line)
    if (!(line.content === '-' || line.content.startsWith('- '))) {
      fail('expected a list item beginning with "-"', line.line)
    }
    const rest = line.content === '-' ? '' : line.content.slice(2).trim()
    cursor.index += 1
    if (rest === '') {
      const next = tokens[cursor.index]
      if (!next || next.indent <= indent) {
        fail('list item is missing a value', line.line)
      }
      result.push(parseYamlNode(tokens, cursor, next.indent, depth + 1))
      continue
    }
    const next = tokens[cursor.index]
    if (next && next.indent > indent) {
      fail('a scalar list item cannot have an indented child block', next.line)
    }
    if (isCompactMapping(rest)) {
      fail('inline maps inside lists are not supported; use a block mapping', line.line)
    }
    result.push(parseInlineValue(rest, line.line))
  }
  return result
}

function parseYaml(text) {
  const tokens = tokenizeYaml(text)
  if (!tokens.length) fail('policy document is empty', 1)
  if (tokens[0].indent !== 0) {
    fail('top-level mapping must start at column 0', tokens[0].line)
  }
  const cursor = { index: 0 }
  const root = parseYamlNode(tokens, cursor, 0)
  if (cursor.index !== tokens.length) {
    const extra = tokens[cursor.index]
    fail('unexpected content after the document', extra.line)
  }
  if (!isPlainObject(root)) {
    fail('top-level YAML value must be a mapping', tokens[0].line)
  }
  return root
}

/* -------------------------------------------------------------------------- */
/* Policy schema normalization                                                */
/* -------------------------------------------------------------------------- */

function normalizeScalarOrNested(value, path, depth = 0) {
  if (depth > 32) fail(`constraint "${path}" exceeds the maximum nesting depth`)
  if (typeof value === 'string' || typeof value === 'boolean') return value
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) fail(`constraint "${path}" must not contain a non-finite number`)
    return value
  }
  if (Array.isArray(value)) {
    return value.map((item, index) => {
      if (typeof item === 'string' || typeof item === 'boolean') return item
      if (typeof item === 'number' && Number.isFinite(item)) return item
      fail(`constraint "${path}[${index}]" must be a string, boolean or finite number`)
    })
  }
  if (!isPlainObject(value)) {
    fail(`constraint "${path}" must be a string, boolean, finite number, scalar array or mapping`)
  }
  return normalizeConstraintMap(value, path, depth + 1)
}

function normalizeConstraintMap(raw, path = 'constraints', depth = 0) {
  const result = {}
  const seen = new Set()
  for (const rawKey of Object.keys(raw)) {
    if (FORBIDDEN_KEYS.has(rawKey)) fail(`forbidden key "${rawKey}" in ${path}`)
    const key = canonicalToken(rawKey)
    if (!key) fail(`empty key in ${path}`)
    if (FORBIDDEN_KEYS.has(key)) fail(`forbidden key "${key}" in ${path}`)
    if (seen.has(key)) fail(`duplicate constraint key "${key}" in ${path}`)
    seen.add(key)
    result[key] = normalizeScalarOrNested(raw[rawKey], `${path}.${key}`, depth)
  }
  if (path === 'constraints') {
    if (hasOwn(result, 'max_extra_cost_usd')) {
      const maximum = result.max_extra_cost_usd
      if (typeof maximum !== 'number' || maximum < 0) {
        fail('constraints.max_extra_cost_usd must be a non-negative finite number')
      }
    }
    if (hasOwn(result, 'preserve_public_api') && typeof result.preserve_public_api !== 'boolean') {
      fail('constraints.preserve_public_api must be a boolean')
    }
  }
  return result
}

function normalizePolicyList(doc, key) {
  const raw = hasOwn(doc, key) ? doc[key] : null
  if (raw === null) return []
  if (!Array.isArray(raw)) fail(`${key} must be a list of category names`)
  const result = []
  const seen = new Set()
  for (const entry of raw) {
    if (typeof entry !== 'string') fail(`${key} entries must be strings`)
    const token = canonicalToken(entry)
    if (!token) fail(`${key} contains an empty category name`)
    if (!seen.has(token)) {
      seen.add(token)
      result.push(token)
    }
  }
  return result
}

function normalizeActionMap(doc, key) {
  if (!hasOwn(doc, key) || doc[key] === null) return {}
  const raw = doc[key]
  if (!isPlainObject(raw)) fail(`${key} must be a mapping from identifier to action`)
  const result = {}
  const seen = new Set()
  for (const rawName of Object.keys(raw)) {
    const name = canonicalToken(rawName)
    if (!name) fail(`${key} contains an empty identifier`)
    if (FORBIDDEN_KEYS.has(rawName) || FORBIDDEN_KEYS.has(name)) {
      fail(`forbidden key "${rawName}" in ${key}`)
    }
    if (seen.has(name)) fail(`duplicate identifier "${name}" in ${key}`)
    seen.add(name)
    const action = typeof raw[rawName] === 'string' ? canonicalToken(raw[rawName]) : ''
    if (!ACTIONS.includes(action)) {
      fail(`${key}.${rawName} must be one of ${ACTIONS.join(', ')}`)
    }
    result[name] = action
  }
  return result
}

function normalizePolicyDocument(raw) {
  if (!isPlainObject(raw)) fail('policy document must be a mapping or JSON object')
  for (const key of Object.keys(raw)) {
    if (key !== 'decision_policy') fail(`unknown top-level key "${key}"; expected only decision_policy`)
  }
  if (!hasOwn(raw, 'decision_policy')) fail('missing top-level "decision_policy" key')
  const doc = raw.decision_policy
  if (!isPlainObject(doc)) fail('decision_policy must be a mapping')
  for (const key of Object.keys(doc)) {
    if (!POLICY_KEYS.has(key)) fail(`unknown decision_policy key "${key}"`)
  }

  const hasId = hasOwn(doc, 'id') && doc.id !== null
  const hasPolicyId = hasOwn(doc, 'policy_id') && doc.policy_id !== null
  if (hasId && typeof doc.id !== 'string') fail('id must be a non-empty string')
  if (hasPolicyId && typeof doc.policy_id !== 'string') fail('policy_id must be a non-empty string')
  if (hasId && hasPolicyId && doc.id.trim() !== doc.policy_id.trim()) {
    fail('specify either id or policy_id, not two different values')
  }
  const suppliedId = hasId ? doc.id.trim() : (hasPolicyId ? doc.policy_id.trim() : '')
  if ((hasId || hasPolicyId) && !suppliedId) fail('id must be a non-empty string')
  const id = suppliedId || 'decision_policy'

  let scope = 'current_project'
  if (hasOwn(doc, 'scope') && doc.scope !== null) {
    if (typeof doc.scope !== 'string' || !doc.scope.trim()) {
      fail('scope must be a non-empty string')
    }
    scope = doc.scope.trim()
  }

  const constraints = hasOwn(doc, 'constraints') && doc.constraints !== null
    ? normalizeConstraintMap(doc.constraints)
    : {}

  return {
    id,
    scope,
    autonomous: normalizePolicyList(doc, 'autonomous'),
    require_approval: normalizePolicyList(doc, 'require_approval'),
    prohibited: normalizePolicyList(doc, 'prohibited'),
    remind: normalizePolicyList(doc, 'remind'),
    constraints,
    kind_actions: normalizeActionMap(doc, 'kind_actions'),
    dimension_actions: normalizeActionMap(doc, 'dimension_actions'),
  }
}

/**
 * Parse a decision_policy YAML subset or JSON document into a normalized policy.
 * No code is evaluated and no files or globals are touched.
 */
export function parsePolicy(text) {
  if (typeof text !== 'string') throw new TypeError('parsePolicy(text) requires a string')
  const source = text.replace(/^\uFEFF/u, '')
  if (!source.trim()) fail('policy document is empty', 1)
  const trimmed = source.trimStart()
  let raw
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      raw = JSON.parse(source)
    } catch (error) {
      fail(`invalid JSON policy: ${error.message}`)
    }
  } else {
    raw = parseYaml(source)
  }
  return normalizePolicyDocument(raw)
}

/**
 * Read the first existing policy file from a workspace. Missing files are not
 * errors. A malformed first-existing file is reported without falling through
 * to the other filename.
 */
export function loadPolicy(workspaceDir) {
  if (typeof workspaceDir !== 'string' || !workspaceDir.trim()) {
    throw new TypeError('loadPolicy(workspaceDir) requires a non-empty directory path')
  }
  const directory = resolve(workspaceDir)
  for (const filename of POLICY_FILENAMES) {
    const path = join(directory, filename)
    let text
    try {
      text = readFileSync(path, 'utf8')
    } catch (error) {
      if (error && error.code === 'ENOENT') continue
      return {
        policy: null,
        path,
        error: `unable to read policy file: ${error instanceof Error ? error.message : String(error)}`,
      }
    }
    try {
      return { policy: parsePolicy(text), path, error: null }
    } catch (error) {
      return {
        policy: null,
        path,
        error: error instanceof Error ? error.message : String(error),
      }
    }
  }
  return { policy: null, path: null, error: null }
}

/* -------------------------------------------------------------------------- */
/* Deterministic evaluation                                                   */
/* -------------------------------------------------------------------------- */

function readPolicyList(policy, key) {
  const raw = policy[key]
  if (raw === undefined) return []
  if (!Array.isArray(raw)) throw new TypeError(`policy.${key} must be an array`)
  return raw.map(entry => canonicalToken(entry)).filter(Boolean)
}

function readPolicyMap(policy, key) {
  const raw = policy[key]
  if (raw === undefined) return {}
  if (!isPlainObject(raw)) throw new TypeError(`policy.${key} must be an object`)
  const result = {}
  for (const rawKey of Object.keys(raw)) {
    const name = canonicalToken(rawKey)
    if (!name) continue
    const action = typeof raw[rawKey] === 'string' ? canonicalToken(raw[rawKey]) : ''
    if (!ACTIONS.includes(action)) {
      throw new TypeError(`policy.${key}.${rawKey} must be one of ${ACTIONS.join(', ')}`)
    }
    result[name] = action
  }
  return result
}

function collectDecisionTokens(decision, fields, output) {
  for (const field of fields) {
    const value = decision[field]
    if (typeof value === 'string') {
      const token = canonicalToken(value)
      if (token) output.add(token)
    } else if (Array.isArray(value)) {
      for (const entry of value) {
        if (typeof entry !== 'string') continue
        const token = canonicalToken(entry)
        if (token) output.add(token)
      }
    }
  }
}

function pushSignal(signals, action, reason) {
  signals.push({ action, reason })
}

/**
 * Evaluate a decision against a normalized policy. Pure, deterministic, and
 * advisory: this function never blocks a host tool and never executes code.
 */
export function evaluatePolicy(decision, policy) {
  if (!isPlainObject(decision)) throw new TypeError('decision must be an object')
  if (policy === null || policy === undefined) {
    return { action: 'allow', reasons: ['no_policy'], policyId: null }
  }
  if (!isPlainObject(policy)) throw new TypeError('policy must be returned by parsePolicy() or be null')

  const policyId = typeof policy.id === 'string' && policy.id.trim()
    ? policy.id.trim()
    : (typeof policy.policy_id === 'string' && policy.policy_id.trim() ? policy.policy_id.trim() : 'decision_policy')

  const autonomous = readPolicyList(policy, 'autonomous')
  const requireApproval = readPolicyList(policy, 'require_approval')
  const prohibited = readPolicyList(policy, 'prohibited')
  const remind = readPolicyList(policy, 'remind')
  const kindActions = readPolicyMap(policy, 'kind_actions')
  const dimensionActions = readPolicyMap(policy, 'dimension_actions')
  const constraints = policy.constraints === undefined ? {} : policy.constraints
  if (!isPlainObject(constraints)) throw new TypeError('policy.constraints must be an object')

  const signals = []
  const identifiers = new Set()
  collectDecisionTokens(decision, ['kind', 'category', 'categories', 'tag', 'tags'], identifiers)
  const sortedIdentifiers = [...identifiers].sort()
  const matched = (list) => {
    const set = new Set(list)
    return sortedIdentifiers.filter(token => set.has(token))
  }

  for (const token of matched(prohibited)) {
    pushSignal(signals, 'block', `prohibited:${token}`)
  }
  for (const token of matched(requireApproval)) {
    pushSignal(signals, 'require_approval', `require_approval:${token}`)
  }
  for (const token of matched(remind)) {
    pushSignal(signals, 'remind', `remind:${token}`)
  }
  for (const token of matched(autonomous)) {
    pushSignal(signals, 'allow', `autonomous:${token}`)
  }
  for (const token of sortedIdentifiers) {
    if (hasOwn(kindActions, token)) {
      pushSignal(signals, kindActions[token], `kind_action:${token}`)
    }
  }

  const dimension = canonicalToken(decision.dimension)
  if (dimension) {
    if (hasOwn(dimensionActions, dimension)) {
      pushSignal(signals, dimensionActions[dimension], `dimension:${dimension}`)
    } else if (hasOwn(BUILTIN_DIMENSION_ACTIONS, dimension)) {
      pushSignal(signals, BUILTIN_DIMENSION_ACTIONS[dimension], `dimension:${dimension}`)
    } else {
      pushSignal(signals, 'remind', `dimension_unmapped:${dimension}`)
    }
  }

  if (hasOwn(constraints, 'max_extra_cost_usd') && decision.extraCostUsd !== undefined) {
    const cost = decision.extraCostUsd
    if (typeof cost !== 'number' || !Number.isFinite(cost) || cost > constraints.max_extra_cost_usd) {
      pushSignal(signals, 'require_approval', 'constraint:max_extra_cost_usd')
    }
  }
  if (hasOwn(constraints, 'preserve_public_api') && constraints.preserve_public_api === true
    && decision.changesPublicApi !== undefined && decision.changesPublicApi !== false) {
    pushSignal(signals, 'require_approval', 'constraint:preserve_public_api')
  }

  if (!signals.length) {
    pushSignal(signals, 'remind', 'default:unresolved')
  }

  const unique = new Map()
  for (const signal of signals) {
    if (!unique.has(signal.reason)) unique.set(signal.reason, signal)
  }
  const ordered = [...unique.values()].sort((left, right) => {
    const rank = ACTION_RANK[right.action] - ACTION_RANK[left.action]
    if (rank !== 0) return rank
    if (left.reason < right.reason) return -1
    if (left.reason > right.reason) return 1
    return 0
  })
  return {
    action: ordered[0].action,
    reasons: ordered.map(signal => signal.reason),
    policyId,
  }
}

/** Return only the recommended action string: allow, remind, require_approval or block. */
export function classifyDecision(decision, policy) {
  return evaluatePolicy(decision, policy).action
}

/** Alias for callers that only need the constraint-aware evaluation object. */
export function checkConstraint(decision, policy) {
  return evaluatePolicy(decision, policy)
}
