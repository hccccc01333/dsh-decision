import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import {
  POLICY_FILENAMES,
  PolicyParseError,
  checkConstraint,
  classifyDecision,
  evaluatePolicy,
  loadPolicy,
  parsePolicy,
} from '../src/host/policy.js'

const EXAMPLE_YAML = `
# Project-local decision policy.
decision_policy:
  scope: current_project
  autonomous:
    - variable_naming
    - code_formatting
  require_approval:
    - architecture_change
    - new_dependency
  prohibited:
    - delete_existing_files
    - expose_credentials
  constraints:
    max_extra_cost_usd: 0.5
    preserve_public_api: true
`

function expectParseError(text, pattern) {
  assert.throws(
    () => parsePolicy(text),
    error => {
      assert.ok(error instanceof PolicyParseError, `expected PolicyParseError, got ${error}`)
      if (pattern) assert.match(error.message, pattern)
      return true
    },
  )
}

test('parsePolicy parses the documented YAML shape and comments', () => {
  const policy = parsePolicy(EXAMPLE_YAML)
  assert.deepEqual(policy, {
    id: 'decision_policy',
    scope: 'current_project',
    autonomous: ['variable_naming', 'code_formatting'],
    require_approval: ['architecture_change', 'new_dependency'],
    prohibited: ['delete_existing_files', 'expose_credentials'],
    remind: [],
    constraints: { max_extra_cost_usd: 0.5, preserve_public_api: true },
    kind_actions: {},
    dimension_actions: {},
  })
})

test('YAML supports inline arrays, quoted comments, booleans, numbers and nested constraints', () => {
  const policy = parsePolicy(`
---
decision_policy:
  policy_id: "team-policy" # trailing comment
  scope: 'team''s "project": alpha # not a comment'
  autonomous: [variable_naming, "code-formatting", 'path\\with\\slashes']
  remind: [large_refactor]
  constraints:
    max_extra_cost_usd: 0.5
    preserve_public_api: true
    budget:
      tiers: [0.1, 0.2, 1e-1]
      note: "hash # inside quotes"
      labels:
        - cheap
        - 'not # a comment'
      flags: [true, false]
      deeply:
        nested:
          value: 3.25
          enabled: false
    allowed_hosts: [api.example.test, "localhost:8080"]
...
`)
  assert.equal(policy.id, 'team-policy')
  assert.equal(policy.scope, `team's "project": alpha # not a comment`)
  assert.deepEqual(policy.autonomous, ['variable_naming', 'code_formatting', 'path\\with\\slashes'])
  assert.deepEqual(policy.remind, ['large_refactor'])
  assert.equal(policy.constraints.max_extra_cost_usd, 0.5)
  assert.equal(policy.constraints.preserve_public_api, true)
  assert.deepEqual(policy.constraints.budget, {
    tiers: [0.1, 0.2, 0.1],
    note: 'hash # inside quotes',
    labels: ['cheap', 'not # a comment'],
    flags: [true, false],
    deeply: { nested: { value: 3.25, enabled: false } },
  })
  assert.deepEqual(policy.constraints.allowed_hosts, ['api.example.test', 'localhost:8080'])
})

test('JSON is accepted and normalized to the same policy shape', () => {
  const json = JSON.stringify({
    decision_policy: {
      policy_id: 'json-policy',
      scope: 'workspace',
      autonomous: ['Variable-Naming'],
      require_approval: ['new_dependency'],
      prohibited: ['expose_credentials'],
      remind: ['public_announcement'],
      constraints: {
        max_extra_cost_usd: 1.25,
        preserve_public_api: false,
        nested: { list: [1, 'two', true] },
      },
      kind_actions: { refactor: 'require_approval' },
      dimension_actions: { value: 'require_approval' },
    },
  })
  const policy = parsePolicy(json)
  assert.equal(policy.id, 'json-policy')
  assert.equal(policy.scope, 'workspace')
  assert.deepEqual(policy.autonomous, ['variable_naming'])
  assert.deepEqual(policy.require_approval, ['new_dependency'])
  assert.deepEqual(policy.prohibited, ['expose_credentials'])
  assert.deepEqual(policy.remind, ['public_announcement'])
  assert.deepEqual(policy.constraints, {
    max_extra_cost_usd: 1.25,
    preserve_public_api: false,
    nested: { list: [1, 'two', true] },
  })
  assert.deepEqual(policy.kind_actions, { refactor: 'require_approval' })
  assert.deepEqual(policy.dimension_actions, { value: 'require_approval' })
})

test('YAML and JSON forms of the example produce identical normalized policies', () => {
  const json = {
    decision_policy: {
      scope: 'current_project',
      autonomous: ['variable_naming', 'code_formatting'],
      require_approval: ['architecture_change', 'new_dependency'],
      prohibited: ['delete_existing_files', 'expose_credentials'],
      constraints: { max_extra_cost_usd: 0.5, preserve_public_api: true },
    },
  }
  assert.deepEqual(parsePolicy(EXAMPLE_YAML), parsePolicy(JSON.stringify(json)))
})

test('YAML accepts a UTF-8 BOM, CRLF line endings and document markers', () => {
  const crlf = [
    '\uFEFF---',
    'decision_policy:',
    '  id: crlf-policy',
    '  autonomous: [code_formatting]',
    '  constraints:',
    '    max_extra_cost_usd: 0.25',
    '...',
    '',
  ].join('\r\n')
  const policy = parsePolicy(crlf)
  assert.equal(policy.id, 'crlf-policy')
  assert.deepEqual(policy.autonomous, ['code_formatting'])
  assert.equal(policy.constraints.max_extra_cost_usd, 0.25)
})

test('malformed YAML and schema violations are rejected with clear errors', () => {
  expectParseError('', /empty/u)
  expectParseError('   \n# only a comment\n', /empty/u)
  expectParseError('decision_policy: [a]\n', /decision_policy must be a mapping/u)
  expectParseError('other: true\n', /unknown top-level key/u)
  expectParseError('decision_policy:\n  unknown_key: true\n', /unknown decision_policy key/u)
  expectParseError('decision_policy:\n  scope current_project\n', /line 2: expected a "key: value"/u)
  expectParseError('decision_policy:\n  scope: "unterminated # text\n', /line 2: unterminated/u)
  expectParseError('decision_policy:\n\tautonomous: [a]\n', /line 2: tabs are not allowed/u)
  expectParseError('decision_policy:\n  scope: a\n  scope: b\n', /line 3: duplicate mapping key/u)
  expectParseError('decision_policy:\n  autonomous: [a, b\n', /line 2: inline array is missing its closing/u)
  expectParseError('decision_policy:\n  autonomous: [a,,b]\n', /line 2: inline array contains an empty item/u)
  expectParseError('decision_policy:\n  autonomous: [a,]\n', /line 2: inline array contains an empty item/u)
  expectParseError('decision_policy:\n  constraints: {a: 1}\n', /line 2: inline maps/u)
  expectParseError('decision_policy:\n  scope: |\n    hello\n', /line 2: block scalars/u)
  expectParseError('decision_policy:\n  scope: &anchor value\n', /line 2: YAML anchors/u)
  expectParseError('decision_policy:\n  scope: !!js/function value\n', /line 2: YAML anchors/u)
  expectParseError('decision_policy:\n  scope: "bad \\q escape"\n', /line 2: invalid double-quoted string/u)
  expectParseError('decision_policy:\n  scope: bare "partial quote"\n', /line 2: a quoted string must wrap the whole scalar/u)
  expectParseError('decision_policy:\n  autonomous:\n    - a\n      - b\n', /line 4: a scalar list item cannot have an indented child block/u)
  expectParseError('decision_policy:\n  constraints:\n    nested:\n      - name: value\n', /line 4: inline maps inside lists are not supported/u)
  expectParseError('decision_policy:\n  autonomous: variable_naming\n', /autonomous must be a list/u)
  expectParseError('decision_policy:\n  autonomous: [1]\n', /autonomous entries must be strings/u)
  expectParseError('decision_policy:\n  prohibited: [""]\n', /prohibited contains an empty category/u)
  expectParseError('decision_policy:\n  scope: ""\n', /scope must be a non-empty string/u)
  expectParseError('decision_policy:\n  kind_actions:\n    refactor: maybe\n', /kind_actions\.refactor must be one of/u)
  expectParseError('decision_policy:\n  constraints:\n    max_extra_cost_usd: "0.5"\n', /max_extra_cost_usd must be a non-negative finite number/u)
  expectParseError('decision_policy:\n  constraints:\n    max_extra_cost_usd: -1\n', /max_extra_cost_usd must be a non-negative finite number/u)
  expectParseError('decision_policy:\n  constraints:\n    preserve_public_api: "yes"\n', /preserve_public_api must be a boolean/u)
  expectParseError('decision_policy:\n  constraints:\n    max-extra-cost-usd: 1\n    max_extra_cost_usd: 2\n', /duplicate constraint key/u)
  expectParseError('decision_policy:\n  constraints:\n    nested: null\n', /null literals are not supported/u)
})

test('malformed JSON and forbidden prototype keys are rejected', () => {
  expectParseError('{not json}', /invalid JSON policy/u)
  expectParseError('{"scope":"missing_wrapper"}', /unknown top-level key/u)
  expectParseError('[]', /policy document must be a mapping/u)
  expectParseError('{"decision_policy":{"autonomous":"not-an-array"}}', /autonomous must be a list/u)
  expectParseError('{"decision_policy":{"constraints":{"__proto__":{"polluted":true}}}}', /forbidden key/u)
  expectParseError('{"decision_policy":{"constraints":{"constructor":"x"}}}', /forbidden key/u)
  expectParseError('decision_policy:\n  constraints:\n    __proto__:\n      polluted: true\n', /forbidden key/u)
  assert.equal({}.polluted, undefined)
})

test('parsePolicy never evaluates code-like scalar contents', () => {
  const marker = '__DSH_DECISION_POLICY_EXECUTION_MARKER__'
  globalThis[marker] = false
  try {
    const expression = `(() => { globalThis.${marker} = true; return 'executed' })()`
    const yaml = parsePolicy([
      'decision_policy:',
      `  scope: "${expression}"`,
      `  autonomous: ["constructor.constructor('globalThis.${marker}=true')()"]`,
    ].join('\n'))
    assert.equal(yaml.scope, expression)
    assert.deepEqual(yaml.autonomous, [`constructor.constructor('globalthis.${marker.toLowerCase()}=true')()`])
    assert.equal(globalThis[marker], false)

    const json = parsePolicy(JSON.stringify({
      decision_policy: {
        scope: `require('node:fs').writeFileSync('never', '${marker}')`,
        autonomous: ['eval("1 + 1")'],
      },
    }))
    assert.equal(json.scope, `require('node:fs').writeFileSync('never', '${marker}')`)
    assert.deepEqual(json.autonomous, ['eval("1_+_1")'])
    assert.equal(globalThis[marker], false)

    expectParseError('decision_policy:\n  scope: !!js/function >\n    function () {}\n', /YAML anchors/u)
    assert.equal(globalThis[marker], false)
  } finally {
    delete globalThis[marker]
  }
})

function withTempDir(run) {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-decision-policy-'))
  try {
    return run(dir)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

test('loadPolicy returns an empty result when no policy file exists', () => {
  withTempDir(dir => {
    assert.deepEqual(loadPolicy(dir), { policy: null, path: null, error: null })
    assert.deepEqual(loadPolicy(join(dir, 'does-not-exist')), { policy: null, path: null, error: null })
  })
})

test('loadPolicy reads YAML first, then JSON, and reports absolute paths', () => {
  withTempDir(dir => {
    const ymlPath = join(dir, POLICY_FILENAMES[0])
    const jsonPath = join(dir, POLICY_FILENAMES[1])
    writeFileSync(ymlPath, EXAMPLE_YAML)
    writeFileSync(jsonPath, JSON.stringify({ decision_policy: { scope: 'from-json' } }))
    const yamlResult = loadPolicy(dir)
    assert.equal(yamlResult.path, ymlPath)
    assert.equal(yamlResult.error, null)
    assert.equal(yamlResult.policy.scope, 'current_project')
  })

  withTempDir(dir => {
    const jsonPath = join(dir, POLICY_FILENAMES[1])
    writeFileSync(jsonPath, JSON.stringify({
      decision_policy: { id: 'json-only', scope: 'from-json', autonomous: ['code_formatting'] },
    }))
    const result = loadPolicy(dir)
    assert.equal(result.path, jsonPath)
    assert.equal(result.error, null)
    assert.equal(result.policy.id, 'json-only')
    assert.equal(result.policy.scope, 'from-json')
  })
})

test('loadPolicy reports a malformed first-existing file without falling through', () => {
  withTempDir(dir => {
    const ymlPath = join(dir, POLICY_FILENAMES[0])
    const jsonPath = join(dir, POLICY_FILENAMES[1])
    writeFileSync(ymlPath, 'decision_policy:\n  autonomous: [broken\n')
    writeFileSync(jsonPath, JSON.stringify({ decision_policy: { scope: 'valid-but-ignored' } }))
    const result = loadPolicy(dir)
    assert.equal(result.policy, null)
    assert.equal(result.path, ymlPath)
    assert.match(result.error, /inline array is missing its closing/u)

    writeFileSync(ymlPath, 'decision_policy:\n  scope: valid-yaml\n')
    writeFileSync(jsonPath, '{broken json')
    const yamlWins = loadPolicy(dir)
    assert.equal(yamlWins.path, ymlPath)
    assert.equal(yamlWins.policy.scope, 'valid-yaml')
  })

  withTempDir(dir => {
    const jsonPath = join(dir, POLICY_FILENAMES[1])
    writeFileSync(jsonPath, '{broken json')
    const result = loadPolicy(dir)
    assert.equal(result.policy, null)
    assert.equal(result.path, jsonPath)
    assert.match(result.error, /invalid JSON policy/u)
  })
})

test('loadPolicy validates its workspace argument', () => {
  assert.throws(() => loadPolicy(''), TypeError)
  assert.throws(() => loadPolicy(null), TypeError)
})

const EXAMPLE_POLICY = parsePolicy(EXAMPLE_YAML)

test('classification: prohibited categories and tags block, including mixed identifiers', () => {
  assert.deepEqual(evaluatePolicy({ category: 'delete_existing_files' }, EXAMPLE_POLICY), {
    action: 'block',
    reasons: ['prohibited:delete_existing_files'],
    policyId: 'decision_policy',
  })
  assert.equal(classifyDecision({ tags: ['expose_credentials'] }, EXAMPLE_POLICY), 'block')
  assert.equal(classifyDecision({ kind: 'Delete Existing Files' }, EXAMPLE_POLICY), 'block')
  const mixed = evaluatePolicy({ categories: ['expose-credentials', 'delete_existing_files'] }, EXAMPLE_POLICY)
  assert.equal(mixed.action, 'block')
  assert.deepEqual(mixed.reasons, ['prohibited:delete_existing_files', 'prohibited:expose_credentials'])
})

test('classification: require_approval categories and tags map to require_approval', () => {
  assert.deepEqual(evaluatePolicy({ kind: 'architecture_change' }, EXAMPLE_POLICY), {
    action: 'require_approval',
    reasons: ['require_approval:architecture_change'],
    policyId: 'decision_policy',
  })
  assert.equal(classifyDecision({ tag: 'New-Dependency' }, EXAMPLE_POLICY), 'require_approval')
  assert.equal(classifyDecision({ kind: 'new_dependency' }, EXAMPLE_POLICY), 'require_approval')
})

test('classification: autonomous categories allow and dimension defaults cover allow/remind', () => {
  assert.deepEqual(evaluatePolicy({ kind: 'variable_naming' }, EXAMPLE_POLICY), {
    action: 'allow',
    reasons: ['autonomous:variable_naming'],
    policyId: 'decision_policy',
  })
  assert.deepEqual(evaluatePolicy({ category: 'code_formatting', dimension: 'practical' }, EXAMPLE_POLICY), {
    action: 'allow',
    reasons: ['autonomous:code_formatting', 'dimension:practical'],
    policyId: 'decision_policy',
  })
  assert.equal(classifyDecision({ dimension: 'preference' }, EXAMPLE_POLICY), 'allow')
  assert.deepEqual(evaluatePolicy({ dimension: 'value' }, EXAMPLE_POLICY), {
    action: 'remind',
    reasons: ['dimension:value'],
    policyId: 'decision_policy',
  })
  assert.equal(classifyDecision({ dimension: 'epistemic' }, EXAMPLE_POLICY), 'remind')
})

test('classification: unmatched and unknown-dimension decisions fall back to remind', () => {
  assert.deepEqual(evaluatePolicy({}, EXAMPLE_POLICY), {
    action: 'remind',
    reasons: ['default:unresolved'],
    policyId: 'decision_policy',
  })
  assert.deepEqual(evaluatePolicy({ dimension: 'unknown_dimension' }, EXAMPLE_POLICY), {
    action: 'remind',
    reasons: ['dimension_unmapped:unknown_dimension'],
    policyId: 'decision_policy',
  })
  assert.deepEqual(evaluatePolicy({ title: 'A title without policy identifiers' }, EXAMPLE_POLICY), {
    action: 'remind',
    reasons: ['default:unresolved'],
    policyId: 'decision_policy',
  })
})

test('classification: more restrictive matches win and reasons are severity-sorted', () => {
  const policy = parsePolicy(`
decision_policy:
  autonomous: [architecture_change, delete_existing_files]
  remind: [architecture_change]
  require_approval: [architecture_change]
  prohibited: [delete_existing_files]
`)
  const approval = evaluatePolicy({ kind: 'architecture_change', dimension: 'value' }, policy)
  assert.equal(approval.action, 'require_approval')
  assert.deepEqual(approval.reasons, [
    'require_approval:architecture_change',
    'dimension:value',
    'remind:architecture_change',
    'autonomous:architecture_change',
  ])

  const blocked = evaluatePolicy({ kind: 'delete_existing_files', dimension: 'value' }, policy)
  assert.equal(blocked.action, 'block')
  assert.deepEqual(blocked.reasons, [
    'prohibited:delete_existing_files',
    'dimension:value',
    'autonomous:delete_existing_files',
  ])
})

test('kind_actions and dimension_actions customize classification and overrides are explicit', () => {
  const policy = parsePolicy(`
decision_policy:
  id: custom-map
  kind_actions:
    refactor: require_approval
    variable_naming: allow
    risky_rewrite: block
  dimension_actions:
    value: allow
    practical: block
  prohibited: [risky_rewrite]
`)
  assert.deepEqual(evaluatePolicy({ kind: 'refactor' }, policy), {
    action: 'require_approval',
    reasons: ['kind_action:refactor'],
    policyId: 'custom-map',
  })
  assert.equal(classifyDecision({ category: 'variable_naming' }, policy), 'allow')
  assert.equal(classifyDecision({ kind: 'risky_rewrite' }, policy), 'block')
  assert.deepEqual(evaluatePolicy({ dimension: 'value' }, policy), {
    action: 'allow',
    reasons: ['dimension:value'],
    policyId: 'custom-map',
  })
  assert.equal(classifyDecision({ dimension: 'practical' }, policy), 'block')
  assert.equal(classifyDecision({ dimension: 'epistemic' }, policy), 'remind')
})

test('max_extra_cost_usd only escalates when a supplied hint exceeds the limit or is invalid', () => {
  const under = evaluatePolicy({ kind: 'variable_naming', extraCostUsd: 0.5 }, EXAMPLE_POLICY)
  assert.equal(under.action, 'allow')
  assert.deepEqual(under.reasons, ['autonomous:variable_naming'])

  const over = evaluatePolicy({ kind: 'variable_naming', extraCostUsd: 0.51 }, EXAMPLE_POLICY)
  assert.deepEqual(over, {
    action: 'require_approval',
    reasons: ['constraint:max_extra_cost_usd', 'autonomous:variable_naming'],
    policyId: 'decision_policy',
  })

  const invalid = evaluatePolicy({ kind: 'variable_naming', extraCostUsd: '0.10' }, EXAMPLE_POLICY)
  assert.equal(invalid.action, 'require_approval')
  assert.ok(invalid.reasons.includes('constraint:max_extra_cost_usd'))

  const notApplicable = evaluatePolicy({ kind: 'variable_naming' }, EXAMPLE_POLICY)
  assert.equal(notApplicable.action, 'allow')
})

test('preserve_public_api escalates API-changing decisions and passes explicit false', () => {
  const changed = evaluatePolicy({ kind: 'code_formatting', changesPublicApi: true }, EXAMPLE_POLICY)
  assert.deepEqual(changed, {
    action: 'require_approval',
    reasons: ['constraint:preserve_public_api', 'autonomous:code_formatting'],
    policyId: 'decision_policy',
  })

  const preserved = evaluatePolicy({ kind: 'code_formatting', changesPublicApi: false }, EXAMPLE_POLICY)
  assert.equal(preserved.action, 'allow')
  assert.deepEqual(preserved.reasons, ['autonomous:code_formatting'])

  const invalid = evaluatePolicy({ kind: 'code_formatting', changesPublicApi: 'no' }, EXAMPLE_POLICY)
  assert.equal(invalid.action, 'require_approval')

  const disabled = parsePolicy(`
decision_policy:
  autonomous: [code_formatting]
  constraints:
    preserve_public_api: false
`)
  assert.equal(classifyDecision({ kind: 'code_formatting', changesPublicApi: true }, disabled), 'allow')
})

test('constraints cannot override a block recommendation', () => {
  const result = evaluatePolicy({
    kind: 'delete_existing_files',
    dimension: 'practical',
    extraCostUsd: 99,
    changesPublicApi: true,
  }, EXAMPLE_POLICY)
  assert.equal(result.action, 'block')
  assert.deepEqual(result.reasons, [
    'prohibited:delete_existing_files',
    'constraint:max_extra_cost_usd',
    'constraint:preserve_public_api',
    'dimension:practical',
  ])
})

test('no policy and the checkConstraint alias are deterministic', () => {
  for (const policy of [null, undefined]) {
    assert.deepEqual(evaluatePolicy({ kind: 'delete_existing_files' }, policy), {
      action: 'allow',
      reasons: ['no_policy'],
      policyId: null,
    })
    assert.equal(classifyDecision({ kind: 'delete_existing_files' }, policy), 'allow')
  }
  const decision = { kind: 'architecture_change', dimension: 'value', extraCostUsd: 2, changesPublicApi: true }
  const beforeDecision = JSON.stringify(decision)
  const beforePolicy = JSON.stringify(EXAMPLE_POLICY)
  const first = checkConstraint(decision, EXAMPLE_POLICY)
  const second = checkConstraint(decision, EXAMPLE_POLICY)
  assert.deepEqual(first, second)
  assert.deepEqual(first, evaluatePolicy(decision, EXAMPLE_POLICY))
  assert.equal(JSON.stringify(decision), beforeDecision)
  assert.equal(JSON.stringify(EXAMPLE_POLICY), beforePolicy)
  assert.equal(classifyDecision(decision, EXAMPLE_POLICY), first.action)
})

test('evaluation validates its inputs', () => {
  assert.throws(() => evaluatePolicy(null, EXAMPLE_POLICY), TypeError)
  assert.throws(() => evaluatePolicy([], EXAMPLE_POLICY), TypeError)
  assert.throws(() => evaluatePolicy({}, 'not-a-policy'), TypeError)
  assert.throws(() => evaluatePolicy({}, { autonomous: 'not-an-array' }), TypeError)
  assert.throws(() => evaluatePolicy({}, { kind_actions: { refactor: 'maybe' } }), TypeError)
  assert.throws(() => classifyDecision('decision', EXAMPLE_POLICY), TypeError)
})
