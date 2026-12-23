import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import {
  DEFAULT_FIXTURE_PATH,
  DEFAULT_THRESHOLDS,
  METRIC_KEYS,
  checkThresholds,
  evaluateBenchmark,
  loadFixture,
  normalizeCandidate,
  replayDocumentsToCandidateInput,
  validateFixture,
} from '../tools/decision-benchmark.mjs'

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)))
const TOOL = path.join(ROOT, 'tools', 'decision-benchmark.mjs')

function miniFixture() {
  return {
    schemaVersion: 1,
    name: 'synthetic-metric-fixture',
    cases: [
      {
        id: 'c1',
        language: 'en',
        userRequest: 'Pick a local export strategy.',
        agentOutput: 'We choose A because it is local. Keep a manual export as the fallback.',
        expected: {
          decisions: [
            {
              title: 'Choice A',
              evidence: 'We choose A because it is local',
              alternativesCount: 1,
              defaultLabel: 'A',
              constraints: ['local'],
              prohibited: ['Cloud sync'],
            },
          ],
        },
      },
      {
        id: 'c2',
        language: 'en',
        userRequest: 'Pick the first-release database mode.',
        agentOutput: 'We choose B for the first release. A hosted mode is the alternative.',
        expected: {
          decisions: [
            {
              title: 'Choice B',
              evidence: 'We choose B for the first release',
              alternativesCount: 1,
              defaultLabel: 'B',
              constraints: ['first release'],
              prohibited: ['Hosted only'],
            },
          ],
        },
      },
    ],
  }
}

function candidateA(extra = {}) {
  return {
    title: 'Choice A',
    evidence: 'We choose A because it is local.',
    options: [
      { label: 'A', isDefault: true },
      { label: 'Manual export', isDefault: false },
    ],
    ...extra,
  }
}

function candidateB(extra = {}) {
  return {
    title: 'Choice B',
    evidence: 'We choose B for the first release.',
    options: [
      { label: 'B', isDefault: true },
      { label: 'Hosted mode', isDefault: false },
    ],
    ...extra,
  }
}

function runTool(args = [], options = {}) {
  return spawnSync(process.execPath, [TOOL, ...args], {
    cwd: ROOT,
    encoding: 'utf8',
    input: options.input,
    timeout: 30000,
  })
}

function parseSuccess(result) {
  assert.equal(result.status, 0, result.stderr)
  assert.equal(result.stderr, '')
  return JSON.parse(result.stdout)
}

test('benchmark fixture is valid, bilingual, private-data free and has text-verifiable expectations', () => {
  const fixture = loadFixture(DEFAULT_FIXTURE_PATH)
  assert.deepEqual(validateFixture(fixture), { valid: true, errors: [] })
  assert.ok(fixture.cases.length >= 12 && fixture.cases.length <= 20)
  assert.equal(fixture.cases.length, 16)
  assert.ok(fixture.cases.some(entry => entry.language === 'zh'))
  assert.ok(fixture.cases.some(entry => entry.language === 'en'))
  assert.equal(new Set(fixture.cases.map(entry => entry.id)).size, fixture.cases.length)
  assert.equal(fixture.cases.reduce((sum, entry) => sum + entry.expected.decisions.length, 0), 18)

  for (const entry of fixture.cases) {
    assert.ok(entry.userRequest.length > 0)
    for (const expected of entry.expected.decisions) {
      assert.ok(entry.agentOutput.includes(expected.evidence), `${entry.id}: evidence must be an exact substring`)
      assert.ok(expected.alternativesCount >= 1)
      assert.ok(expected.defaultLabel.length > 0)
    }
    assert.equal(entry.candidates.length, entry.expected.decisions.length, `${entry.id}: reference coverage`)
    for (const candidate of entry.candidates) {
      const normalized = normalizeCandidate(candidate, entry.agentOutput)
      assert.equal(normalized.accepted, true, `${entry.id}: reference candidate should be valid`)
    }
  }
})

test('invalid fixtures report duplicate ids, missing evidence and malformed expected fields', () => {
  const broken = miniFixture()
  broken.cases[1].id = 'c1'
  broken.cases[0].expected.decisions[0].evidence = 'not in this output'
  broken.cases[0].expected.decisions[0].alternativesCount = 0
  const result = validateFixture(broken)
  assert.equal(result.valid, false)
  assert.ok(result.errors.some(error => error.includes('duplicated: c1')))
  assert.ok(result.errors.some(error => error.includes('evidence is not present in agentOutput')))
  assert.ok(result.errors.some(error => error.includes('alternativesCount')))
})

test('reference run on included fixture reaches perfect extraction and control telemetry wiring', () => {
  const report = evaluateBenchmark(loadFixture(DEFAULT_FIXTURE_PATH), null, { check: true })
  assert.equal(report.mode, 'builtin-reference')
  assert.equal(report.options.networkUsed, false)
  assert.equal(report.options.modelUsed, false)
  assert.equal(report.caseCount, 16)
  assert.equal(report.expectedCount, 18)
  assert.equal(report.foundCount, 18)
  assert.equal(report.acceptedCount, 18)
  assert.equal(report.matchedExpectedCount, 18)
  for (const key of METRIC_KEYS) assert.ok(Object.hasOwn(report.metrics, key), `missing metric ${key}`)
  assert.equal(report.metrics.decisionPrecision, 1)
  assert.equal(report.metrics.decisionRecall, 1)
  assert.equal(report.metrics.evidenceAccuracy, 1)
  assert.equal(report.metrics.alternativeValidity, 1)
  assert.equal(report.metrics.revisionSuccessRate, 0.6667)
  assert.equal(report.metrics.interruptionCost, 0.8125)
  assert.equal(report.metrics.tokenOverhead, 1168.75)
  assert.equal(report.metrics.taskSuccessRate, 0.875)
  assert.deepEqual(report.nullReasons, {})
  assert.equal(report.telemetry.reminderCount, 13)
  assert.equal(report.telemetry.totalTokens, 18700)
  assert.equal(report.revisionEvidence.attempts, 3)
  assert.equal(report.revisionEvidence.fulfilled, 2)
  assert.equal(report.check.passed, true)
  assert.deepEqual(report.check.thresholds, DEFAULT_THRESHOLDS)
  assert.equal(report.cases.length, 16)
})

test('mixed candidates expose precision, recall, evidence, alternative-validity and default-label checks', () => {
  const fixture = miniFixture()
  const spurious = {
    title: 'Orphan fallback',
    evidence: 'Keep a manual export as the fallback.',
    options: [
      { label: 'Manual export', isDefault: true },
      { label: 'No export', isDefault: false },
    ],
  }
  const wrongDefault = candidateB({
    options: [
      { label: 'Hosted mode', isDefault: true },
      { label: 'B', isDefault: false },
    ],
  })
  const report = evaluateBenchmark(fixture, {
    cases: [
      { id: 'c1', decisions: [candidateA(), spurious] },
      { id: 'c2', decisions: [wrongDefault] },
    ],
  })
  assert.equal(report.foundCount, 3)
  assert.equal(report.acceptedCount, 3)
  assert.equal(report.matchedExpectedCount, 1)
  assert.equal(report.metrics.decisionPrecision, 0.3333)
  assert.equal(report.metrics.decisionRecall, 0.5)
  assert.equal(report.metrics.evidenceAccuracy, 0.6667)
  assert.equal(report.metrics.alternativeValidity, 1)

  const c1 = report.cases.find(entry => entry.id === 'c1')
  assert.deepEqual(c1.metrics, {
    decisionPrecision: 0.5,
    decisionRecall: 1,
    evidenceAccuracy: 0.5,
    alternativeValidity: 1,
  })
  const c2 = report.cases.find(entry => entry.id === 'c2')
  assert.equal(c2.metrics.decisionPrecision, 0)
  assert.equal(c2.metrics.decisionRecall, 0)
  assert.equal(c2.metrics.evidenceAccuracy, 1)
  assert.equal(c2.metrics.alternativeValidity, 1)
  assert.deepEqual(c2.expected[0].failures, ['DEFAULT_LABEL_MISMATCH'])
  assert.equal(c2.candidates[0].evidenceFound, true)
  assert.equal(c2.candidates[0].accepted, true)
})

test('prohibited content and insufficient alternatives are counted at the correct layer', () => {
  const fixture = miniFixture()
  const forbidden = candidateA({
    options: [
      { label: 'A', isDefault: true },
      { label: 'Cloud sync', isDefault: false },
    ],
  })
  const noAlternative = candidateB({
    options: [{ label: 'B', isDefault: true }],
  })
  const report = evaluateBenchmark(fixture, {
    cases: [
      { id: 'c1', decisions: [forbidden] },
      { id: 'c2', decisions: [noAlternative] },
    ],
  })
  assert.equal(report.foundCount, 2)
  assert.equal(report.acceptedCount, 1)
  assert.equal(report.matchedExpectedCount, 0)
  assert.equal(report.metrics.decisionPrecision, 0)
  assert.equal(report.metrics.decisionRecall, 0)
  assert.equal(report.metrics.evidenceAccuracy, 1)
  assert.equal(report.metrics.alternativeValidity, 0.5)
  const c1 = report.cases.find(entry => entry.id === 'c1')
  assert.deepEqual(c1.expected[0].failures, ['PROHIBITED_CONTENT_PRESENT'])
  assert.equal(c1.candidates[0].accepted, true)
  const c2 = report.cases.find(entry => entry.id === 'c2')
  assert.ok(c2.candidates[0].errors.includes('INSUFFICIENT_OPTIONS'))
  assert.equal(c2.candidates[0].accepted, false)
})

test('zero denominators return null with explicit reasons and cannot pass thresholds', () => {
  const report = evaluateBenchmark(miniFixture(), {
    cases: [
      { id: 'c1', decisions: [] },
      { id: 'c2', decisions: [] },
    ],
  })
  assert.equal(report.metrics.decisionPrecision, null)
  assert.equal(report.metrics.decisionRecall, 0)
  assert.equal(report.metrics.evidenceAccuracy, null)
  assert.equal(report.metrics.alternativeValidity, null)
  assert.equal(report.metrics.revisionSuccessRate, null)
  assert.equal(report.metrics.interruptionCost, null)
  assert.equal(report.metrics.tokenOverhead, null)
  assert.equal(report.metrics.taskSuccessRate, null)
  assert.match(report.nullReasons.decisionPrecision, /No candidate decisions/)
  assert.match(report.nullReasons.revisionSuccessRate, /No revision attempts/)
  assert.match(report.nullReasons.interruptionCost, /No sessions/)
  assert.match(report.nullReasons.tokenOverhead, /No sessions/)
  assert.match(report.nullReasons.taskSuccessRate, /taskSucceeded/)
  const check = checkThresholds(report)
  assert.equal(check.passed, false)
  assert.equal(check.checks.find(entry => entry.metric === 'decisionRecall').pass, false)
  assert.equal(check.checks.find(entry => entry.metric === 'evidenceAccuracy').actual, null)
})

test('threshold pass/fail is strict at the boundary and optional revision checks work', () => {
  const fixtureReport = evaluateBenchmark(loadFixture(DEFAULT_FIXTURE_PATH))
  assert.equal(checkThresholds(fixtureReport).passed, true)
  assert.equal(checkThresholds(fixtureReport, {
    decisionPrecision: 1,
    decisionRecall: 1,
    evidenceAccuracy: 1,
  }).passed, true)
  assert.equal(checkThresholds(fixtureReport, { decisionPrecision: 0.81 }).passed, true)
  assert.equal(checkThresholds(fixtureReport, { decisionRecall: 0.9 }).passed, true)
  assert.throws(() => checkThresholds(fixtureReport, { decisionPrecision: 1.01 }), /between 0 and 1/)

  const failed = checkThresholds(fixtureReport, {
    decisionPrecision: 0.8,
    decisionRecall: 0.8,
    evidenceAccuracy: 0.8,
    revisionSuccessRate: 0.7,
  })
  assert.equal(failed.passed, false)
  assert.equal(failed.checks.find(entry => entry.metric === 'revisionSuccessRate').actual, 0.6667)
  assert.throws(() => checkThresholds(fixtureReport, { decisionPrecision: 1.5 }), /between 0 and 1/)
  assert.throws(() => checkThresholds(fixtureReport, { unknownMetric: 0.9 }), /Unknown benchmark metric/)
})

test('candidate normalization handles flattened accepted-output cards', () => {
  const flat = normalizeCandidate({
    title: '首版部署方式',
    mode: 'single',
    defaultOptions: ['Docker Compose 单机'],
    alternatives: ['托管 Kubernetes', '裸机 systemd'],
    evidence: '首版先用 Docker Compose 单机部署',
  }, '首版先用 Docker Compose 单机部署，之后再说。')
  assert.equal(flat.accepted, true)
  assert.equal(flat.optionValid, true)
  assert.deepEqual(flat.defaultLabels, ['Docker Compose 单机'])
  assert.deepEqual(flat.alternativeLabels, ['托管 Kubernetes', '裸机 systemd'])
})

test('candidate input accepts a map keyed by case id', () => {
  const fixture = miniFixture()
  const report = evaluateBenchmark(fixture, {
    cases: {
      c1: [candidateA()],
      c2: [candidateB()],
    },
  })
  assert.equal(report.metrics.decisionPrecision, 1)
  assert.equal(report.metrics.decisionRecall, 1)
})

test('built-in fixture revision outcomes are text-verifiable and null without revision data', () => {
  const fixture = miniFixture()
  const withRevision = evaluateBenchmark({
    ...fixture,
    revisions: [
      {
        caseId: 'c1',
        decisionTitle: 'Choice A',
        requestedLabel: 'Cloud sync',
        revisedOutput: 'We changed Choice A to Cloud sync for the next release.',
      },
      {
        caseId: 'c2',
        decisionTitle: 'Choice B',
        requestedLabel: 'Hosted mode',
        revisedOutput: 'No change was made.',
      },
    ],
  })
  assert.equal(withRevision.metrics.revisionSuccessRate, 0.5)
  assert.deepEqual(withRevision.revisions.map(item => item.fulfilled), [true, false])

  const withoutRevisions = evaluateBenchmark(fixture)
  assert.equal(withoutRevisions.metrics.revisionSuccessRate, null)
  assert.match(withoutRevisions.nullReasons.revisionSuccessRate, /No revision attempts/)
})

test('replay documents map flattened accepted cards to the matching fixture case and verify revisions', () => {
  const fixture = loadFixture(DEFAULT_FIXTURE_PATH)
  const documents = [
    {
      accepted: [
        {
          title: '首版部署方式',
          defaultOptions: ['Docker Compose 单机'],
          alternatives: ['托管 Kubernetes', '裸机 systemd'],
          evidence: '首版先用 Docker Compose 单机部署，把下一版的托管 Kubernetes 与裸机 systemd 列为备选。',
        },
      ],
      usage: { total_tokens: 321 },
    },
    {
      verificationCall: {
        target: '首版部署方式',
        verifications: [{ fulfilled: true, reason: 'Visible output confirms the requested choice.' }],
      },
    },
  ]
  const prepared = replayDocumentsToCandidateInput(fixture, documents)
  assert.deepEqual(prepared.scopeCaseIds, ['zh-deploy'])
  assert.equal(prepared.input.cases[0].decisions.length, 1)
  assert.deepEqual(prepared.telemetryOverride, { tokenOverhead: 321 })
  const report = evaluateBenchmark(fixture, prepared.input, {
    mode: 'replay',
    scopeCaseIds: prepared.scopeCaseIds,
    telemetryOverride: prepared.telemetryOverride,
    disableFixtureTelemetry: true,
  })
  assert.equal(report.caseCount, 1)
  assert.equal(report.metrics.decisionPrecision, 1)
  assert.equal(report.metrics.decisionRecall, 1)
  assert.equal(report.metrics.evidenceAccuracy, 1)
  assert.equal(report.metrics.revisionSuccessRate, 1)
  assert.equal(report.metrics.tokenOverhead, 321)
  assert.equal(report.metrics.interruptionCost, null)
})

test('default CLI prints one JSON report and --check exits zero on the reference fixture', () => {
  const first = parseSuccess(runTool(['--check']))
  const second = parseSuccess(runTool(['--check']))
  assert.deepEqual(first, second)
  assert.equal(first.caseCount, 16)
  assert.equal(first.check.passed, true)
  assert.equal(first.metrics.decisionPrecision, 1)
  assert.equal(first.metrics.decisionRecall, 1)
  assert.equal(first.metrics.evidenceAccuracy, 1)
})

test('CLI reads candidate JSON from a file and from stdin, and --check exits non-zero on threshold failure', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-decision-bench-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const fixturePath = path.join(dir, 'fixture.json')
  const inputPath = path.join(dir, 'candidates.json')
  fs.writeFileSync(fixturePath, JSON.stringify(miniFixture()), 'utf8')
  const input = {
    cases: [
      { id: 'c1', decisions: [candidateA()] },
      { id: 'c2', decisions: [] },
    ],
  }
  fs.writeFileSync(inputPath, JSON.stringify(input), 'utf8')

  const fileResult = runTool(['--fixture', fixturePath, '--input', inputPath, '--check'])
  assert.equal(fileResult.status, 1)
  const fileReport = JSON.parse(fileResult.stdout)
  assert.equal(fileReport.check.passed, false)
  assert.equal(fileReport.metrics.decisionPrecision, 1)
  assert.equal(fileReport.metrics.decisionRecall, 0.5)
  assert.equal(fileReport.metrics.evidenceAccuracy, 1)
  assert.ok(fileReport.check.checks.some(check => check.metric === 'decisionRecall' && check.pass === false))

  const stdinResult = runTool(['--fixture', fixturePath, '--stdin', '--check'], {
    input: JSON.stringify(input),
  })
  assert.equal(stdinResult.status, 1)
  const stdinReport = JSON.parse(stdinResult.stdout)
  assert.equal(stdinReport.mode, 'stdin')
  assert.deepEqual(stdinReport.metrics, fileReport.metrics)
  assert.deepEqual(stdinReport.check, fileReport.check)
  assert.deepEqual(stdinReport.cases, fileReport.cases)
})

test('CLI --replay accepts explicit UTF-8 accepted output JSON and writes JSON', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-decision-replay-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const replayPath = path.join(dir, 'replay.json')
  fs.writeFileSync(replayPath, JSON.stringify({
    accepted: [
      {
        title: '首版部署方式',
        defaultOptions: ['Docker Compose 单机'],
        alternatives: ['托管 Kubernetes', '裸机 systemd'],
        evidence: '首版先用 Docker Compose 单机部署，把下一版的托管 Kubernetes 与裸机 systemd 列为备选。',
      },
    ],
  }), 'utf8')
  const result = runTool(['--replay', replayPath, '--check'])
  assert.equal(result.status, 0, result.stderr)
  const report = JSON.parse(result.stdout)
  assert.equal(report.mode, 'replay')
  assert.equal(report.caseCount, 1)
  assert.equal(report.metrics.decisionPrecision, 1)
  assert.equal(report.metrics.decisionRecall, 1)
  assert.equal(report.metrics.evidenceAccuracy, 1)
  assert.equal(report.check.passed, true)
})

test('candidate CLI rejects unknown case ids and malformed threshold values', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-decision-invalid-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const badCasePath = path.join(dir, 'bad-case.json')
  fs.writeFileSync(badCasePath, JSON.stringify({ cases: [{ id: 'does-not-exist', decisions: [] }] }), 'utf8')
  const unknownCase = runTool(['--input', badCasePath])
  assert.equal(unknownCase.status, 2)
  assert.match(unknownCase.stderr, /not in fixture: does-not-exist/)
  const badThreshold = runTool(['--check', '--min-precision', '1.2'])
  assert.equal(badThreshold.status, 2)
  assert.match(badThreshold.stderr, /between 0 and 1/)
})
