# Decision Policy Contract (v1.5 governance foundation)

`src/host/policy.js` is the standalone, zero-external-dependency ESM contract for project decision policies. It has three jobs:

1. Parse a deliberately small, documented YAML subset or JSON into one normalized policy object.
2. Locate and load the first existing policy file in a workspace.
3. Evaluate a decision into an **advisory** action: `allow`, `remind`, `require_approval`, or `block`.

The module is pure apart from the read-only file access in `loadPolicy`: parsing and evaluation do not mutate their inputs, read globals, touch the filesystem, call a model, or execute code. Evaluation is synchronous and deterministic.

> **Enforcement boundary:** `evaluatePolicy()` itself is pure and advisory for decision records. Host-side enforcement is implemented in `src/host/gate.js` and `src/host/index.js`: when `gateEnabled` is true and a workspace policy exists, a `tools/pre-execute` waterfall maps tool calls to policy actions. `block` returns `deny`, `require_approval` returns `ask` (resolved by the host approval service; without one the host turns `ask` into denial), and `allow` / `remind` call `next()`. The gate cannot rewrite tool arguments.

## Exports

```js
import {
  POLICY_FILENAMES,
  PolicyParseError,
  parsePolicy,
  loadPolicy,
  evaluatePolicy,
  classifyDecision,
  checkConstraint,
} from './src/host/policy.js'
```

| Export | Result |
| --- | --- |
| `parsePolicy(text)` | Normalized policy object. Throws `PolicyParseError` or `TypeError` for bad input. Never evaluates the text. |
| `loadPolicy(workspaceDir)` | `{ policy, path, error }`. Missing files return `{ policy: null, path: null, error: null }`; they do not throw. |
| `evaluatePolicy(decision, policy)` | `{ action, reasons, policyId }`. |
| `checkConstraint(decision, policy)` | Alias of `evaluatePolicy`; returns the full evaluation object. |
| `classifyDecision(decision, policy)` | Only the action string returned by `evaluatePolicy`. |
| `POLICY_FILENAMES` | Frozen list: `.dsh-decision.policy.yml`, `.dsh-decision.policy.json`. |
| `PolicyParseError` | `Error` subclass with `name = 'PolicyParseError'` and a 1-based `line` number (or `null` for schema errors found after parsing). |

Parsing and evaluation reject non-object inputs with `TypeError`. Passing `null` or `undefined` as the policy to evaluation is valid and means "no policy".

## Policy document shape

Both YAML and JSON must use the single top-level key `decision_policy`.

```yaml
decision_policy:
  id: team-default            # optional; policy_id is an accepted alias
  scope: current_project      # optional informational scope; default current_project
  autonomous:                 # categories that may proceed without ceremony
    - variable_naming
    - code_formatting
  require_approval:           # categories that should be confirmed first
    - architecture_change
    - new_dependency
  prohibited:                 # categories that should be stopped
    - delete_existing_files
    - expose_credentials
  remind:                     # optional categories that surface a reminder
    - public_announcement
  constraints:
    max_extra_cost_usd: 0.5
    preserve_public_api: true
  kind_actions:               # optional explicit action overrides by identifier
    refactor: require_approval
    whitespace_only: allow
  dimension_actions:          # optional explicit overrides for decision.dimension
    value: remind
```

Allowed keys inside `decision_policy` are exactly:

`id`, `policy_id`, `scope`, `autonomous`, `require_approval`, `prohibited`, `remind`, `constraints`, `kind_actions`, `dimension_actions`.

Unknown keys at either level are rejected so typos do not silently weaken a policy. `id` and `policy_id` are aliases; supplying both with different strings is an error. The default `id` is `decision_policy`.

All category/identifier lists are optional and default to `[]`. They must be block lists or inline arrays of non-empty strings. Each entry is canonicalized, lowercased, and deduplicated.

`constraints` is optional and defaults to `{}`. It accepts nested maps and arrays of strings, booleans, or finite numbers, up to 32 levels of nesting. Two constraint keys currently have evaluation semantics and are validated while normalizing:

- `max_extra_cost_usd`: finite number `>= 0`.
- `preserve_public_api`: boolean.

Other constraint keys are retained in the normalized policy but are not interpreted by this version. `null` is not accepted as a constraint value. Keys named `__proto__`, `prototype`, or `constructor` are rejected at any level.

`kind_actions` and `dimension_actions` are optional maps from identifier to one of `allow`, `remind`, `require_approval`, or `block`.

### Normalized policy object

`parsePolicy` returns plain JSON-compatible data with this stable shape:

```js
{
  id: 'decision_policy',
  scope: 'current_project',
  autonomous: ['variable_naming', 'code_formatting'],
  require_approval: ['architecture_change', 'new_dependency'],
  prohibited: ['delete_existing_files', 'expose_credentials'],
  remind: [],
  constraints: { max_extra_cost_usd: 0.5, preserve_public_api: true },
  kind_actions: {},
  dimension_actions: {},
}
```

The sample above is the normalized result of the first YAML example (without `id`, `remind`, or action maps). JSON and YAML producing the same document values produce the same normalized object.

### Canonical identifiers

Category names, tags, kinds, dimensions, policy list entries, constraint keys, and action-map keys pass through the same canonicalization:

1. Unicode NFKC normalization.
2. Trim surrounding whitespace.
3. Lowercase.
4. Replace each run of whitespace or hyphens with one underscore.

For example, `Architecture-Change` becomes `architecture_change`; `New Dependency` becomes `new_dependency`. Other punctuation is kept. Action values are canonicalized the same way before validation against the four allowed actions.

## Minimal YAML subset

The built-in reader is intentionally smaller than a general YAML implementation. A safe, predictable subset is preferable to implicit typing or executable tags.

Supported:

- Mapping entries as `key: value`; keys match `[A-Za-z_][A-Za-z0-9_.-]*`.
- Nested maps via indentation with spaces.
- Block lists using `- item`, indented deeper than their parent key:

  ```yaml
  autonomous:
    - variable_naming
    - code_formatting
  ```

- Inline arrays of scalar values: `[variable_naming, "code-formatting", 1]`. Supports quoted commas, booleans, numbers, and strings. Empty `[]` is accepted.
- Booleans `true` and `false` (case-insensitive), finite decimal/scientific numbers, and strings.
- Single-quoted strings using YAML's doubled-quote escape: `'team''s plan'`.
- Double-quoted strings that are valid JSON strings: `"line\nbreak"`, `"quote: \"ok\""`.
- Comments from `#` at the start of a line or after whitespace, outside quoted strings. `a#b` inside an unquoted scalar is not a comment.
- Blank lines, CRLF input, a leading UTF-8 BOM, and top-level `---` / `...` document markers.
- Optional sections may be omitted or left empty; an empty list/map-valued key normalizes to `[]` or `{}` as appropriate. An empty `decision_policy:` itself is rejected.

Deliberately unsupported or rejected:

- Tabs used as indentation.
- Inline maps such as `{a: 1}`.
- Compact maps inside lists such as `- name: value`; use a block map instead.
- Block scalars `|` and `>`, anchors `&`, aliases `*`, tags such as `!!js/function`, directives, and `null` / `~` literals.
- Empty list items, nested inline arrays, trailing commas, a scalar plus an indented child block, unexpected indentation, duplicate mapping keys (including duplicates that appear only after canonicalization for schema maps), unclosed quotes/brackets, invalid escapes, malformed JSON, wrong value types, and unknown schema keys.

Errors identify the source line where available, for example `line 2: tabs are not allowed for indentation; use spaces`, and never include a stack trace as the API result.

Strings are data only. Nothing in either format is evaluated as JavaScript, JSON is parsed with `JSON.parse`, and YAML escapes are decoded by the small scalar reader described above. Values such as `eval(...)`, `constructor.constructor(...)`, or template syntax remain literal strings or are rejected as unsupported YAML syntax.

YAML examples require nested block content to be indented. An indentless sequence at the same column as its parent key is not supported:

```yaml
# rejected: list items must be indented below "autonomous"
decision_policy:
  autonomous:
  - variable_naming
```

## JSON form

The JSON object uses the same key names and schema under `decision_policy`:

```json
{
  "decision_policy": {
    "id": "workspace-json",
    "scope": "current_project",
    "autonomous": ["variable_naming", "code_formatting"],
    "require_approval": ["architecture_change", "new_dependency"],
    "prohibited": ["delete_existing_files", "expose_credentials"],
    "constraints": {
      "max_extra_cost_usd": 0.5,
      "preserve_public_api": true,
      "budget": { "tiers": [0.1, 0.2] }
    }
  }
}
```

JSON is expected to contain an object at the root. A top-level array, missing `decision_policy`, extra root keys, non-finite numbers, wrong value types, and non-finite numeric constraint values are rejected. Standard JSON duplicate-key semantics apply because `JSON.parse` is used.

## Loading from a workspace

```js
const result = loadPolicy(workspaceDir)
// { policy, path, error }
```

Resolution order is fixed:

1. `<resolved workspaceDir>/.dsh-decision.policy.yml`
2. `<resolved workspaceDir>/.dsh-decision.policy.json`

Only the first **existing** file is parsed. If it is malformed, `loadPolicy` returns `{ policy: null, path: <that file>, error: '<parse error message>' }` and does **not** fall through to the second file. A missing file is not an error:

```js
{ policy: null, path: null, error: null }
```

Read failures other than `ENOENT` also return a result with `policy: null`, the offending absolute `path`, and a descriptive `error`; `loadPolicy` does not throw for file-system or parse failures. It throws `TypeError` only for a missing, empty, or non-string workspace directory argument. `path` in every non-null case is absolute. The loader only reads files; it never writes, creates directories, or watches for changes.

## Decision input and matching

`decision` is any plain object using this subset:

| Field | Type | Use |
| --- | --- | --- |
| `kind` | string (or array of strings) | Compared with policy lists and `kind_actions`. |
| `category`, `categories`, `tag`, `tags` | string or array of strings | Compared with policy lists and `kind_actions`. |
| `dimension` | string | Mapped through `dimension_actions` or built-in dimension defaults. Existing DSH decision dimensions are `value`, `preference`, `epistemic`, `practical`. |
| `extraCostUsd` | finite number | Checked against `constraints.max_extra_cost_usd` when supplied. |
| `changesPublicApi` | boolean | Checked against `constraints.preserve_public_api: true` when supplied. |

Non-string entries in identifier arrays are ignored. Unrelated fields such as `title`, `explanation`, `options`, and `evidence` do not affect evaluation. The evaluator never mutates the decision or policy.

### Signals collected

The canonical set of decision identifiers is the union of `kind`, `category`, `categories`, `tag`, and `tags`. Every identifier is compared with all four policy lists:

| Match | Signal action | Reason string |
| --- | --- | --- |
| entry in `prohibited` | `block` | `prohibited:<identifier>` |
| entry in `require_approval` | `require_approval` | `require_approval:<identifier>` |
| entry in `remind` | `remind` | `remind:<identifier>` |
| entry in `autonomous` | `allow` | `autonomous:<identifier>` |
| identifier key in `kind_actions` | mapped action | `kind_action:<identifier>` |

`kind_actions` therefore applies to kinds and to category/tag identifiers alike. A direct list signal is never removed by an override; every signal contributes, and the most restrictive action wins.

`dimension` is separate from the list identifiers. Resolution order is:

1. If `dimension_actions` contains the canonical dimension, use that action and reason `dimension:<dimension>`.
2. Otherwise use the built-in default:

   | Dimension | Action | Rationale |
   | --- | --- | --- |
   | `practical` | `allow` | Routine implementation choices default to normal flow. |
   | `preference` | `allow` | Low-impact style/preference choices default to normal flow. |
   | `value` | `remind` | Value tradeoffs benefit from a visible reminder. |
   | `epistemic` | `remind` | Uncertainty/evidence tradeoffs benefit from a visible reminder. |

   The reason is `dimension:<dimension>`.
3. Any other non-empty dimension produces `remind` with reason `dimension_unmapped:<dimension>`.

A `dimension_actions` entry replaces the built-in default for that dimension; it does not stack with it. A missing or empty dimension produces no dimension signal.

### Constraint hints

Constraints are evaluated only from explicit decision fields. Missing information never authorizes an inference about cost or API impact.

- `constraints.max_extra_cost_usd`: if `decision.extraCostUsd !== undefined`, emit `require_approval` with reason `constraint:max_extra_cost_usd` when the value is not a finite number, or when it is strictly greater than the configured maximum. A value equal to the maximum passes. If `extraCostUsd` is absent, this constraint emits no signal.
- `constraints.preserve_public_api`: only acts when configured as `true`. If `decision.changesPublicApi !== undefined` and its value is anything other than boolean `false` (including `true` or a malformed non-boolean), emit `require_approval` with reason `constraint:preserve_public_api`. Explicit `false` passes; an absent field emits no signal. `preserve_public_api: false` disables this check.

Constraint signals can escalate an otherwise autonomous decision. They never downgrade a stronger signal, so a prohibited match remains `block`.

### Precedence, fallback, and reasons

Action precedence is strict:

```text
block  >  require_approval  >  remind  >  allow
```

This conservative precedence resolves all overlaps: a category present in both `autonomous` and `require_approval` is `require_approval`; a prohibited category stays `block` even if it is also listed as autonomous or a cost/API constraint passes. Action-map signals participate in the same precedence rather than overriding it.

If at least one signal exists, the highest-precedence action is returned. If no signal exists, the fallback is `remind` with reason `default:unresolved`. An empty policy is therefore conservative rather than silently granting autonomy.

With no policy (`null` or `undefined`), evaluation returns:

```js
{ action: 'allow', reasons: ['no_policy'], policyId: null }
```

Returned `reasons` are deduplicated, ordered by descending action severity, and then lexicographically by reason string. All matching signals are kept even when a stronger one wins, so callers can explain the result. `policyId` is the normalized policy `id` (or `decision_policy` if a hand-built policy omits it).

Example:

```js
const policy = parsePolicy(`
decision_policy:
  autonomous: [code_formatting]
  require_approval: [architecture_change]
  prohibited: [delete_existing_files]
  constraints:
    max_extra_cost_usd: 0.5
    preserve_public_api: true
`)

classifyDecision({ kind: 'code_formatting', dimension: 'practical' }, policy) // 'allow'
classifyDecision({ dimension: 'value' }, policy)                            // 'remind'
classifyDecision({ kind: 'architecture_change' }, policy)                    // 'require_approval'
classifyDecision({ kind: 'delete_existing_files' }, policy)                  // 'block'

evaluatePolicy(
  { kind: 'code_formatting', extraCostUsd: 0.51, changesPublicApi: true },
  policy,
)
// {
//   action: 'require_approval',
//   reasons: [
//     'constraint:max_extra_cost_usd',
//     'constraint:preserve_public_api',
//     'autonomous:code_formatting',
//   ],
//   policyId: 'decision_policy',
// }
```

When both constraints emit `require_approval`, reasons of equal severity sort lexicographically: `constraint:max_extra_cost_usd` comes before `constraint:preserve_public_api`.

## What is and is not enforced

The following table is the contract boundary for v1.5. None of these are host-enforced by adding this module.

| Part | Status in this module | Host status |
| --- | --- | --- |
| YAML/JSON syntax validation, schema checks, canonicalization | Implemented, tested, side-effect free | Runs only when a caller invokes `parsePolicy` or `loadPolicy`. |
| Locating `.dsh-decision.policy.yml` / `.json` | Implemented, read-only | Loaded per-analysis and per-tool-gate when workspace `header.cwd` is known; no session-start watcher. |
| Matching categories/tags/kinds/dimensions and constraints | Implemented as deterministic evaluation | Observer annotates decisions; `src/host/gate.js` evaluates tool calls on `tools/pre-execute`. |
| `allow` | Evaluation recommendation | Does not itself allow or execute a host action. |
| `remind` | Evaluation recommendation | Does not itself render UI, inject a prompt, or pause a turn. |
| `require_approval` | Evaluation recommendation | Does not itself open an approval dialog, block a tool, or bind user consent. |
| `block` | Evaluation recommendation | Does **not** itself prevent a tool call, cancel a turn, revert an edit, or secure a secret. |
| `scope`, `id` | Informational policy metadata | Not an authorization scope or identity check. |
| `tools/pre-execute` binding | Implemented in `src/host/gate.js` + `src/host/index.js` | Waterfall returns `deny` for prohibited tool calls and `ask` for require_approval; `ask` requires the host approval service and otherwise degrades to denial. |

### Gate rule mapping (1.4.1)

- Direct policy tokens match the normalized tool name (for example `prohibited: [bash]` blocks every `bash` call).
- Built-in heuristics map policy categories to tool/argument patterns:
  - `delete_existing_files`: recursive/plain `rm`, `Remove-Item`, `del`, `rmdir`, `shutil.rmtree`, `os.remove`, `fs.unlink`.
  - `expose_credentials`: `.env`, `.npmrc`, `.ssh`, `id_rsa`, credential files, API key/token/password references.
  - `new_dependency`: package install/add commands (`npm/pnpm/yarn/bun install|add`, `pip install`, `cargo add`, `go get`, `composer require`).
  - `architecture_change`: `package.json`, `tsconfig*.json`, Dockerfiles, compose files, bundler configs, `.github/workflows`.
- `gateEnabled` defaults to `true`; with no policy file the listener is a pass-through and does not alter tool behavior.
- Gate decisions are audited as `gate.blocked` / `gate.approval_requested` without storing tool arguments.

The contractual guarantee is bounded: given the same normalized policy and decision values, the evaluator returns the same `{ action, reasons, policyId }` every time without side effects. Actual enforcement, user-interface behavior, approval state, logging, and policy hot-reload require a separate host integration and tests against the real host API. No host API is invented or assumed by this module.

## Tests

`test/policy.test.mjs` covers:

- The documented YAML shape, comments, inline arrays, quotes, booleans, numbers, nested constraints, document markers, BOM/CRLF-compatible input, and JSON equivalence.
- Malformed YAML, malformed JSON, type errors, unknown keys, duplicate keys, forbidden prototype keys, unsupported syntax, and line-numbered errors.
- No code execution: code-like strings in YAML and JSON remain data, and executable YAML tags are rejected without evaluation.
- `loadPolicy`: missing files, YAML-first precedence, JSON fallback, malformed first-existing file without fallthrough, absolute paths, and argument validation.
- Classification for `allow`, `remind`, `require_approval`, and `block`, direct category/tag/kind matching, dimension defaults and overrides, `kind_actions`, precedence, conservative fallback, constraint hints, no-policy evaluation, determinism, and input validation.

Synthetic tests establish module behavior; `test/gate.test.mjs` and the host integration test cover the gate mapping and `tools/pre-execute` listener path. Real-host behavior still depends on the host approval service being composed.
