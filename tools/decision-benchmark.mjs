#!/usr/bin/env node
/**
 * Deterministic, zero-dependency benchmark for DSH Decision extraction and
 * user-control proxies. It never calls a model or the network.
 */
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'

export const SCHEMA_VERSION = 1
export const DEFAULT_FIXTURE_PATH = fileURLToPath(
  new URL('../test/fixtures/decision-benchmark.json', import.meta.url),
)
export const PROJECT_ROOT = fileURLToPath(new URL('..', import.meta.url))
export const DEFAULT_THRESHOLDS = Object.freeze({
  decisionPrecision: 0.8,
  decisionRecall: 0.8,
  evidenceAccuracy: 0.8,
})
export const METRIC_KEYS = Object.freeze([
  'decisionPrecision',
  'decisionRecall',
  'evidenceAccuracy',
  'alternativeValidity',
  'revisionSuccessRate',
  'interruptionCost',
  'tokenOverhead',
  'taskSuccessRate',
])

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function nonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0
}

function text(value) {
  return typeof value === 'string' ? value.trim() : ''
}

function round4(value) {
  return Math.round(value * 10000) / 10000
}

function ratio(numerator, denominator) {
  if (!denominator) return null
  return round4(numerator / denominator)
}

/** Decode UTF-8 (with optional BOM) and Windows PowerShell UTF-16LE output. */
function decodeTextFile(buffer) {
  const bytes = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer)
  if (bytes.length >= 2 && bytes[0] === 0xFF && bytes[1] === 0xFE) {
    return bytes.subarray(2).toString('utf16le')
  }
  if (bytes.length >= 2 && bytes[0] === 0xFE && bytes[1] === 0xFF) {
    const swapped = Buffer.from(bytes.subarray(2))
    swapped.swap16()
    return swapped.toString('utf16le')
  }
  return bytes.toString('utf8').replace(/^\uFEFF/, '')
}

/** Normalize compatibility forms and whitespace, but keep case for quote checks. */
function normalizeWhitespace(value) {
  return String(value ?? '').normalize('NFKC').replace(/\s+/gu, ' ').trim()
}

function comparableText(value) {
  return normalizeWhitespace(value).toLowerCase()
}

/** Title/label identity: ignore case, compatibility width, whitespace and punctuation. */
function looseKey(value) {
  return normalizeWhitespace(value)
    .toLowerCase()
    .replace(/[\s\p{P}\p{S}]/gu, '')
}

function locateQuote(output, quote) {
  const needle = normalizeWhitespace(quote)
  if (!needle) return false
  return normalizeWhitespace(output).includes(needle)
}

function canonicalEvidence(evidence) {
  return comparableText(evidence)
}

function readEvidence(raw) {
  if (typeof raw?.evidence === 'string') return raw.evidence.trim()
  if (typeof raw?.evidence?.quote === 'string') return raw.evidence.quote.trim()
  if (typeof raw?.evidenceQuote === 'string') return raw.evidenceQuote.trim()
  return ''
}

function labelText(option) {
  if (typeof option === 'string') return option.trim()
  if (isRecord(option)) return text(option.label ?? option.text ?? option.value)
  return ''
}

function readExpectedKeys(expected) {
  const values = [expected.title]
  if (Array.isArray(expected.titleAliases)) values.push(...expected.titleAliases)
  return new Set(values.map(looseKey).filter(Boolean))
}

function optionList(raw) {
  if (Array.isArray(raw?.options)) {
    return raw.options.map(option => ({
      label: labelText(option),
      isDefault: isRecord(option) && (option.isDefault === true || option.default === true),
    }))
  }
  const defaults = Array.isArray(raw?.defaultOptions) ? raw.defaultOptions : []
  const alternatives = Array.isArray(raw?.alternatives) ? raw.alternatives : []
  const fallbackDefault = typeof raw?.defaultLabel === 'string' ? [raw.defaultLabel] : []
  const defaultLabels = defaults.length > 0 ? defaults : fallbackDefault
  if (defaultLabels.length === 0 && alternatives.length === 0) return []
  return [
    ...defaultLabels.map(value => ({ label: labelText(value), isDefault: true })),
    ...alternatives.map(value => ({ label: labelText(value), isDefault: false })),
  ]
}

/**
 * Candidate decisions may be native cards (`options`) or flattened evaluation
 * records (`defaultOptions`, `alternatives`). Flattened records are normalized
 * into the same option model before evaluation.
 */
export function normalizeCandidate(raw, agentOutput = '') {
  const source = isRecord(raw) ? raw : {}
  const errors = []
  const title = text(source.title)
  const evidence = readEvidence(source)
  const mode = source.mode === 'multiple' ? 'multiple' : 'single'
  const options = optionList(source).slice(0, 8).map((option, index) => ({
    id: `o${index + 1}`,
    label: option.label,
    isDefault: option.isDefault,
  }))

  if (!isRecord(raw)) errors.push('INVALID_DECISION')
  if (!title) errors.push('EMPTY_TITLE')
  if (!evidence) {
    errors.push('EMPTY_EVIDENCE')
  } else if (evidence.length < 4) {
    errors.push('EVIDENCE_TOO_SHORT')
  } else if (!agentOutput || !locateQuote(agentOutput, evidence)) {
    errors.push('EVIDENCE_NOT_FOUND')
  }

  const optionErrors = []
  if (options.length < 2) optionErrors.push('INSUFFICIENT_OPTIONS')
  const keys = []
  for (const option of options) {
    const key = looseKey(option.label)
    if (!key) optionErrors.push('EMPTY_OPTION_LABEL')
    else if (keys.includes(key)) optionErrors.push('DUPLICATE_OPTION_LABEL')
    keys.push(key)
  }
  const defaultOptions = options.filter(option => option.isDefault)
  const nonDefaultOptions = options.filter(option => !option.isDefault)
  if (mode === 'single' && defaultOptions.length !== 1) optionErrors.push('INVALID_DEFAULT')
  if (mode === 'multiple' && defaultOptions.length === 0) optionErrors.push('INVALID_DEFAULT')
  if (options.length >= 2 && nonDefaultOptions.length === 0) optionErrors.push('NO_ALTERNATIVE')

  errors.push(...optionErrors)
  return {
    title,
    titleKey: looseKey(title),
    evidence,
    evidenceCanonical: canonicalEvidence(evidence),
    evidenceFound: evidence.length >= 4 && Boolean(agentOutput) && locateQuote(agentOutput, evidence),
    mode,
    options,
    defaultLabels: defaultOptions.map(option => option.label),
    alternativeLabels: nonDefaultOptions.map(option => option.label),
    optionValid: optionErrors.length === 0,
    accepted: errors.length === 0,
    errors: [...new Set(errors)],
  }
}

function validateStringArray(value, field, errors, location) {
  if (value === undefined) return
  if (!Array.isArray(value) || value.some(item => !nonEmptyString(item))) {
    errors.push(`${location}.${field} must be an array of non-empty strings`)
  }
}

export function validateFixture(fixture) {
  const errors = []
  if (!isRecord(fixture)) return { valid: false, errors: ['Fixture must be a JSON object'] }
  if (fixture.schemaVersion !== SCHEMA_VERSION) {
    errors.push(`schemaVersion must be ${SCHEMA_VERSION}`)
  }
  if (!nonEmptyString(fixture.name)) errors.push('name must be a non-empty string')
  if (!Array.isArray(fixture.cases) || fixture.cases.length === 0) {
    errors.push('cases must be a non-empty array')
    return { valid: false, errors }
  }
  const ids = new Set()
  fixture.cases.forEach((entry, index) => {
    const at = `cases[${index}]`
    if (!isRecord(entry)) {
      errors.push(`${at} must be an object`)
      return
    }
    if (!nonEmptyString(entry.id)) errors.push(`${at}.id must be a non-empty string`)
    else if (ids.has(entry.id)) errors.push(`${at}.id is duplicated: ${entry.id}`)
    else ids.add(entry.id)
    if (!nonEmptyString(entry.language)) errors.push(`${at}.language must be a non-empty string`)
    if (typeof entry.userRequest !== 'string' || !entry.userRequest.trim()) {
      errors.push(`${at}.userRequest must be a non-empty string`)
    }
    if (typeof entry.agentOutput !== 'string' || !entry.agentOutput.trim()) {
      errors.push(`${at}.agentOutput must be a non-empty string`)
    }
    const decisions = entry.expected?.decisions
    if (!Array.isArray(decisions) || decisions.length === 0) {
      errors.push(`${at}.expected.decisions must be a non-empty array`)
    } else {
      decisions.forEach((expected, expectedIndex) => {
        const where = `${at}.expected.decisions[${expectedIndex}]`
        if (!isRecord(expected)) {
          errors.push(`${where} must be an object`)
          return
        }
        if (!nonEmptyString(expected.title)) errors.push(`${where}.title must be a non-empty string`)
        if (Array.isArray(expected.titleAliases)) {
          validateStringArray(expected.titleAliases, 'titleAliases', errors, where)
        }
        if (!nonEmptyString(expected.evidence)) {
          errors.push(`${where}.evidence must be a required substring`)
        } else if (!locateQuote(entry.agentOutput, expected.evidence)) {
          errors.push(`${where}.evidence is not present in agentOutput`)
        }
        if (!Number.isInteger(expected.alternativesCount) || expected.alternativesCount < 1) {
          errors.push(`${where}.alternativesCount must be an integer >= 1`)
        }
        if (!nonEmptyString(expected.defaultLabel)) {
          errors.push(`${where}.defaultLabel must be a non-empty string`)
        }
        validateStringArray(expected.constraints, 'constraints', errors, where)
        validateStringArray(expected.prohibited, 'prohibited', errors, where)
      })
    }
    if (entry.candidates !== undefined) {
      if (!Array.isArray(entry.candidates)) errors.push(`${at}.candidates must be an array`)
    }
  })

  if (fixture.sessions !== undefined) {
    if (!Array.isArray(fixture.sessions)) {
      errors.push('sessions must be an array')
    } else {
      fixture.sessions.forEach((session, index) => {
        const at = `sessions[${index}]`
        if (!isRecord(session)) {
          errors.push(`${at} must be an object`)
          return
        }
        if (session.reminders !== undefined && (!Number.isFinite(session.reminders) || session.reminders < 0)) {
          errors.push(`${at}.reminders must be a non-negative number`)
        }
        if (session.tokens !== undefined && (!Number.isFinite(session.tokens) || session.tokens < 0)) {
          errors.push(`${at}.tokens must be a non-negative number`)
        }
        if (session.taskSucceeded !== undefined && typeof session.taskSucceeded !== 'boolean') {
          errors.push(`${at}.taskSucceeded must be a boolean`)
        }
      })
    }
  }
  if (fixture.revisions !== undefined) {
    if (!Array.isArray(fixture.revisions)) {
      errors.push('revisions must be an array')
    } else {
      fixture.revisions.forEach((revision, index) => {
        const at = `revisions[${index}]`
        if (!isRecord(revision)) {
          errors.push(`${at} must be an object`)
        } else if (
          typeof revision.fulfilled !== 'boolean'
          && typeof revision.success !== 'boolean'
          && typeof revision.succeeded !== 'boolean'
          && !(typeof revision.revisedOutput === 'string' && nonEmptyString(revision.requestedLabel))
        ) {
          errors.push(`${at} needs a boolean outcome or revisedOutput plus requestedLabel`)
        }
      })
    }
  }
  return { valid: errors.length === 0, errors }
}

export function loadFixture(filePath = DEFAULT_FIXTURE_PATH) {
  const fixture = JSON.parse(decodeTextFile(fs.readFileSync(filePath)))
  const validation = validateFixture(fixture)
  if (!validation.valid) {
    throw new Error(`Invalid fixture: ${validation.errors.join('; ')}`)
  }
  return fixture
}

function candidateEntries(input) {
  if (Array.isArray(input)) return input
  if (!isRecord(input)) return null
  if (Array.isArray(input.cases)) return input.cases
  if (isRecord(input.cases)) {
    return Object.entries(input.cases).map(([id, decisions]) => ({ id, decisions }))
  }
  if (Array.isArray(input.predictions)) return input.predictions
  if (Array.isArray(input.results)) return input.results
  if (Array.isArray(input.decisions)) return [input]
  return null
}

/** Accept `{cases: [{id, decisions}]}`, `{cases: {id: [...]}}` or case arrays. */
export function normalizeCandidateInput(input) {
  const entries = candidateEntries(input)
  if (!entries) throw new Error('Candidate input must contain cases, predictions, results or decisions')
  const decisionsByCase = new Map()
  for (const entry of entries) {
    if (!isRecord(entry)) throw new Error('Each candidate case must be an object')
    const id = entry.id ?? entry.caseId ?? entry.case_id
    if (!nonEmptyString(id)) throw new Error('Each candidate case needs a string id')
    if (decisionsByCase.has(id)) throw new Error(`Candidate case id is duplicated: ${id}`)
    const decisions = entry.decisions ?? entry.candidates ?? entry.accepted ?? []
    if (!Array.isArray(decisions)) throw new Error(`Candidate decisions for ${id} must be an array`)
    decisionsByCase.set(id, decisions)
  }
  return { decisionsByCase, raw: isRecord(input) ? input : {} }
}

function checkConstraints(expected, candidate) {
  const cardText = comparableText([
    candidate.title,
    candidate.evidence,
    ...candidate.options.map(option => option.label),
  ].join(' '))
  const titleAndOptions = comparableText([
    candidate.title,
    ...candidate.options.map(option => option.label),
  ].join(' '))
  const constraints = Array.isArray(expected.constraints) ? expected.constraints : []
  const prohibited = Array.isArray(expected.prohibited) ? expected.prohibited : []
  const missingConstraints = constraints.filter(value =>
    !cardText.includes(comparableText(value)))
  const prohibitedHits = prohibited.filter(value =>
    titleAndOptions.includes(comparableText(value)))
  return {
    constraintsMatched: missingConstraints.length === 0,
    prohibitedPassed: prohibitedHits.length === 0,
    missingConstraints,
    prohibitedHits,
  }
}

function checkExpectedCandidate(expected, candidate, expectedKeys) {
  const evidenceMatched = candidate.accepted
    && candidate.evidenceCanonical.includes(comparableText(expected.evidence))
  const defaultLabels = candidate.options.filter(option => option.isDefault).map(option => option.label)
  const defaultMatched = defaultLabels.some(label => looseKey(label) === looseKey(expected.defaultLabel))
  const nonDefaultCount = candidate.options.filter(option => !option.isDefault).length
  const alternativesMatched = Number.isInteger(expected.alternativesCount)
    ? nonDefaultCount >= expected.alternativesCount
    : true
  const constraintResult = checkConstraints(expected, candidate)
  const titleMatched = expectedKeys.has(candidate.titleKey)
  const failures = []
  if (!titleMatched) failures.push('TITLE_MISMATCH')
  if (!candidate.accepted) failures.push('CARD_NOT_ACCEPTED')
  if (!evidenceMatched) failures.push('EVIDENCE_REQUIREMENT_MISSED')
  if (!defaultMatched) failures.push('DEFAULT_LABEL_MISMATCH')
  if (!alternativesMatched) failures.push('TOO_FEW_ALTERNATIVES')
  if (!constraintResult.constraintsMatched) failures.push('MISSING_CONSTRAINT')
  if (!constraintResult.prohibitedPassed) failures.push('PROHIBITED_CONTENT_PRESENT')
  const matched = failures.length === 0
  return {
    titleMatched,
    evidenceMatched,
    defaultMatched,
    alternativesMatched,
    constraintsMatched: constraintResult.constraintsMatched,
    prohibitedPassed: constraintResult.prohibitedPassed,
    missingConstraints: constraintResult.missingConstraints,
    prohibitedHits: constraintResult.prohibitedHits,
    matched,
    failures,
  }
}

/**
 * Maximum-cardinality one-to-one assignment of expected decisions to fully
 * matching accepted candidates. Deterministic candidate/expected ordering.
 */
function maximumFullMatch(expected, candidates) {
  const expectedKeys = expected.map(readExpectedKeys)
  const edges = expected.map((item, ei) =>
    candidates.map((candidate, ci) =>
      candidate.accepted && expectedKeys[ei].has(candidate.titleKey)
      && checkExpectedCandidate(item, candidate, expectedKeys[ei]).matched))
  const candidateToExpected = new Array(candidates.length).fill(-1)

  function augment(expectedIndex, seen) {
    for (let candidateIndex = 0; candidateIndex < candidates.length; candidateIndex += 1) {
      if (!edges[expectedIndex][candidateIndex] || seen[candidateIndex]) continue
      seen[candidateIndex] = true
      if (
        candidateToExpected[candidateIndex] === -1
        || augment(candidateToExpected[candidateIndex], seen)
      ) {
        candidateToExpected[candidateIndex] = expectedIndex
        return true
      }
    }
    return false
  }

  for (let expectedIndex = 0; expectedIndex < expected.length; expectedIndex += 1) {
    augment(expectedIndex, new Array(candidates.length).fill(false))
  }
  const expectedToCandidate = new Array(expected.length).fill(-1)
  candidateToExpected.forEach((expectedIndex, candidateIndex) => {
    if (expectedIndex !== -1) expectedToCandidate[expectedIndex] = candidateIndex
  })
  return { expectedToCandidate, candidateToExpected, edges, expectedKeys }
}

function summarizeSessions(sessions) {
  const list = Array.isArray(sessions) ? sessions.filter(isRecord) : []
  const reminderSessions = list.filter(session =>
    Number.isFinite(session.reminders) && session.reminders >= 0)
  const tokenSessions = list.filter(session =>
    Number.isFinite(session.tokens) && session.tokens >= 0)
  const outcomeSessions = list.filter(session => typeof session.taskSucceeded === 'boolean')
  const totalReminders = reminderSessions.reduce((sum, session) => sum + session.reminders, 0)
  const totalTokens = tokenSessions.reduce((sum, session) => sum + session.tokens, 0)
  const taskSuccesses = outcomeSessions.filter(session => session.taskSucceeded).length
  return {
    interruptionCost: ratio(totalReminders, reminderSessions.length),
    tokenOverhead: ratio(totalTokens, tokenSessions.length),
    taskSuccessRate: ratio(taskSuccesses, outcomeSessions.length),
    evidence: {
      sessionCount: list.length,
      reminderSessionCount: reminderSessions.length,
      reminderCount: totalReminders,
      tokenSampleCount: tokenSessions.length,
      totalTokens,
      taskOutcomeSampleCount: outcomeSessions.length,
      taskSuccessCount: taskSuccesses,
    },
  }
}

function revisionOutcome(revision, casesById) {
  if (typeof revision.fulfilled === 'boolean') return revision.fulfilled
  if (typeof revision.succeeded === 'boolean') return revision.succeeded
  if (typeof revision.success === 'boolean') return revision.success
  if (typeof revision.revisedOutput === 'string' && nonEmptyString(revision.requestedLabel)) {
    const caseId = revision.caseId ?? revision.case_id
    const original = casesById.get(caseId)?.agentOutput ?? ''
    return comparableText(revision.revisedOutput) !== comparableText(original)
      && comparableText(revision.revisedOutput).includes(comparableText(revision.requestedLabel))
  }
  return false
}

/**
 * Evaluate a fixture against candidate decisions. All metrics are
 * micro-averaged over the selected cases; zero denominators are null, never 0.
 */
export function evaluateBenchmark(fixture, candidateInput = null, options = {}) {
  const validation = validateFixture(fixture)
  if (!validation.valid) throw new Error(`Invalid fixture: ${validation.errors.join('; ')}`)

  const builtin = candidateInput === null || candidateInput === undefined
  const mode = options.mode ?? (builtin ? 'builtin-reference' : 'candidates')
  const source = options.source ?? (builtin ? 'fixture.built-in-candidates' : 'supplied-input')
  let rawInput
  if (builtin) {
    rawInput = {
      cases: fixture.cases.map(entry => ({ id: entry.id, decisions: entry.candidates ?? [] })),
      ...(fixture.sessions !== undefined ? { sessions: fixture.sessions } : {}),
      ...(fixture.revisions !== undefined ? { revisions: fixture.revisions } : {}),
    }
  } else {
    rawInput = candidateInput
  }
  const normalized = normalizeCandidateInput(rawInput)
  const rawTelemetry = normalized.raw
  const fallbackTelemetry = !builtin && !options.disableFixtureTelemetry
  const sessions = Array.isArray(rawTelemetry.sessions)
    ? rawTelemetry.sessions
    : (fallbackTelemetry && Array.isArray(fixture.sessions) ? fixture.sessions : [])
  const revisions = Array.isArray(rawTelemetry.revisions)
    ? rawTelemetry.revisions.filter(isRecord)
    : (fallbackTelemetry && Array.isArray(fixture.revisions) ? fixture.revisions : [])

  const casesById = new Map(fixture.cases.map(entry => [entry.id, entry]))
  for (const id of normalized.decisionsByCase.keys()) {
    if (!casesById.has(id)) throw new Error(`Candidate case id is not in fixture: ${id}`)
  }
  const scopeIds = Array.isArray(options.scopeCaseIds) ? new Set(options.scopeCaseIds) : null
  const selectedCases = fixture.cases.filter(entry => !scopeIds || scopeIds.has(entry.id))
  if (scopeIds) {
    for (const id of scopeIds) {
      if (!casesById.has(id)) throw new Error(`Scope case id is not in fixture: ${id}`)
    }
  }

  const totals = {
    found: 0,
    accepted: 0,
    expected: 0,
    matched: 0,
    evidenceMatched: 0,
    optionValid: 0,
  }
  const caseReports = []

  for (const entry of selectedCases) {
    const rawDecisions = normalized.decisionsByCase.get(entry.id) ?? []
    const candidates = rawDecisions.map(raw => normalizeCandidate(raw, entry.agentOutput))
    const expected = entry.expected.decisions
    const matching = maximumFullMatch(expected, candidates)

    let caseEvidenceMatched = 0
    candidates.forEach((candidate, candidateIndex) => {
      candidate.matchedExpectedIndexes = expected.reduce((hits, item, expectedIndex) => {
        if (!candidate.accepted) return hits
        const keys = matching.expectedKeys[expectedIndex]
        if (!keys.has(candidate.titleKey)) return hits
        if (candidate.evidenceCanonical.includes(comparableText(item.evidence))) hits.push(expectedIndex)
        return hits
      }, [])
      candidate.evidenceMatchedExpected = expected
        .filter((item, expectedIndex) => candidate.matchedExpectedIndexes.includes(expectedIndex))
        .map(item => item.title)
      if (candidate.evidenceMatchedExpected.length > 0) caseEvidenceMatched += 1

      const matchedIndex = matching.candidateToExpected[candidateIndex]
      candidate.matchedExpectedIndex = matchedIndex === -1 ? null : matchedIndex
      candidate.matchedExpectedTitle = matchedIndex === -1 ? null : expected[matchedIndex].title
    })

    const expectedDetails = expected.map((item, expectedIndex) => {
      const candidateIndex = matching.expectedToCandidate[expectedIndex]
      const titleCandidateIndexes = candidates
        .map((candidate, index) => ({ candidate, index }))
        .filter(({ candidate }) => candidate.accepted && matching.expectedKeys[expectedIndex].has(candidate.titleKey))
        .map(({ index }) => index)
      let checks = null
      if (candidateIndex !== -1) {
        checks = checkExpectedCandidate(item, candidates[candidateIndex], matching.expectedKeys[expectedIndex])
      } else if (titleCandidateIndexes.length > 0) {
        checks = checkExpectedCandidate(
          item,
          candidates[titleCandidateIndexes[0]],
          matching.expectedKeys[expectedIndex],
        )
      }
      return {
        title: item.title,
        requiredEvidence: item.evidence,
        expectedDefaultLabel: item.defaultLabel,
        expectedAlternativesCount: item.alternativesCount,
        matched: candidateIndex !== -1,
        matchedCandidateIndex: candidateIndex === -1 ? null : candidateIndex,
        titleCandidateIndexes,
        checks: checks ?? {
          titleMatched: false,
          evidenceMatched: false,
          defaultMatched: false,
          alternativesMatched: false,
          constraintsMatched: false,
          prohibitedPassed: true,
          missingConstraints: Array.isArray(item.constraints) ? item.constraints : [],
          prohibitedHits: [],
          matched: false,
          failures: ['NO_ACCEPTED_TITLE_MATCH'],
        },
        failures: candidateIndex !== -1
          ? []
          : (checks?.failures ?? ['NO_ACCEPTED_TITLE_MATCH']),
      }
    })

    const caseState = {
      found: candidates.length,
      accepted: candidates.filter(candidate => candidate.accepted).length,
      expected: expected.length,
      matched: matching.expectedToCandidate.filter(index => index !== -1).length,
      evidenceMatched: caseEvidenceMatched,
      optionValid: candidates.filter(candidate => candidate.optionValid).length,
    }
    totals.found += caseState.found
    totals.accepted += caseState.accepted
    totals.expected += caseState.expected
    totals.matched += caseState.matched
    totals.evidenceMatched += caseState.evidenceMatched
    totals.optionValid += caseState.optionValid

    caseReports.push({
      id: entry.id,
      language: entry.language,
      ...(entry.category ? { category: entry.category } : {}),
      metrics: {
        decisionPrecision: ratio(caseState.matched, caseState.found),
        decisionRecall: ratio(caseState.matched, caseState.expected),
        evidenceAccuracy: ratio(caseState.evidenceMatched, caseState.accepted),
        alternativeValidity: ratio(caseState.optionValid, caseState.found),
      },
      counts: caseState,
      expected: expectedDetails,
      candidates: candidates.map((candidate, index) => ({
        index,
        title: candidate.title,
        evidence: candidate.evidence,
        accepted: candidate.accepted,
        optionValid: candidate.optionValid,
        evidenceFound: candidate.evidenceFound,
        errors: candidate.errors,
        defaultLabels: candidate.defaultLabels,
        alternatives: candidate.alternativeLabels,
        titleMatchedExpected: candidate.matchedExpectedIndexes
          .map(expectedIndex => expected[expectedIndex].title),
        evidenceMatchedExpected: candidate.evidenceMatchedExpected,
        matchedExpectedTitle: candidate.matchedExpectedTitle,
      })),
    })
  }

  const sessionSummary = summarizeSessions(sessions)
  const revisionReports = revisions.map(revision => ({
    ...(revision.caseId ? { caseId: revision.caseId } : {}),
    ...(revision.decisionTitle ? { decisionTitle: revision.decisionTitle } : {}),
    ...(revision.requestedLabel ? { requestedLabel: revision.requestedLabel } : {}),
    fulfilled: revisionOutcome(revision, casesById),
  }))
  const revisionSuccessRate = ratio(
    revisionReports.filter(revision => revision.fulfilled).length,
    revisionReports.length,
  )

  const metrics = {
    decisionPrecision: ratio(totals.matched, totals.found),
    decisionRecall: ratio(totals.matched, totals.expected),
    evidenceAccuracy: ratio(totals.evidenceMatched, totals.accepted),
    alternativeValidity: ratio(totals.optionValid, totals.found),
    revisionSuccessRate,
    interruptionCost: options.telemetryOverride?.interruptionCost !== undefined
      ? options.telemetryOverride.interruptionCost
      : sessionSummary.interruptionCost,
    tokenOverhead: options.telemetryOverride?.tokenOverhead !== undefined
      ? options.telemetryOverride.tokenOverhead
      : sessionSummary.tokenOverhead,
    taskSuccessRate: options.telemetryOverride?.taskSuccessRate !== undefined
      ? options.telemetryOverride.taskSuccessRate
      : sessionSummary.taskSuccessRate,
  }
  const nullReasons = {}
  if (metrics.decisionPrecision === null) nullReasons.decisionPrecision = 'No candidate decisions were found.'
  if (metrics.decisionRecall === null) nullReasons.decisionRecall = 'No expected decisions were defined.'
  if (metrics.evidenceAccuracy === null) nullReasons.evidenceAccuracy = 'No accepted candidate decisions.'
  if (metrics.alternativeValidity === null) nullReasons.alternativeValidity = 'No candidate decisions were found.'
  if (metrics.revisionSuccessRate === null) nullReasons.revisionSuccessRate = 'No revision attempts were supplied.'
  if (metrics.interruptionCost === null) nullReasons.interruptionCost = 'No sessions with reminder counts were supplied.'
  if (metrics.tokenOverhead === null) nullReasons.tokenOverhead = 'No sessions with token counts were supplied.'
  if (metrics.taskSuccessRate === null) nullReasons.taskSuccessRate = 'No sessions with taskSucceeded values were supplied.'

  const check = options.check ? checkThresholds({ metrics }, options.thresholds ?? DEFAULT_THRESHOLDS) : undefined
  return {
    schemaVersion: SCHEMA_VERSION,
    benchmark: fixture.name,
    mode,
    source,
    options: {
      networkUsed: false,
      modelUsed: false,
      deterministic: true,
    },
    caseCount: selectedCases.length,
    expectedCount: totals.expected,
    foundCount: totals.found,
    acceptedCount: totals.accepted,
    matchedExpectedCount: totals.matched,
    metrics,
    nullReasons,
    metricUnits: {
      interruptionCost: 'reminders per measured session',
      tokenOverhead: 'tokens per measured session',
    },
    telemetry: sessionSummary.evidence,
    revisionEvidence: {
      attempts: revisionReports.length,
      fulfilled: revisionReports.filter(revision => revision.fulfilled).length,
    },
    ...(check !== undefined ? { check } : {}),
    cases: caseReports,
    revisions: revisionReports,
  }
}

export function checkThresholds(report, thresholds = DEFAULT_THRESHOLDS) {
  if (!isRecord(thresholds)) throw new Error('Thresholds must be an object mapping metric name to a minimum')
  const checks = Object.entries(thresholds).map(([metric, minimum]) => {
    if (!METRIC_KEYS.includes(metric)) throw new Error(`Unknown benchmark metric: ${metric}`)
    if (!Number.isFinite(minimum) || minimum < 0 || minimum > 1) {
      throw new Error(`Threshold for ${metric} must be a number between 0 and 1`)
    }
    const actual = report?.metrics?.[metric] ?? null
    return {
      metric,
      threshold: minimum,
      actual,
      pass: typeof actual === 'number' && Number.isFinite(actual) && actual >= minimum,
    }
  })
  return {
    passed: checks.length > 0 && checks.every(check => check.pass),
    thresholds: { ...thresholds },
    checks,
  }
}

function parseJsonDocuments(textValue) {
  const withoutBom = String(textValue).replace(/^\uFEFF/, '').trim()
  if (!withoutBom) throw new Error('Replay file is empty')
  try {
    return [JSON.parse(withoutBom)]
  } catch {
    // Concatenated pretty-printed JSON documents are emitted by the existing
    // real-model evaluator when stdout is redirected to one file.
  }
  const documents = []
  let index = 0
  while (index < withoutBom.length) {
    while (index < withoutBom.length && /\s/u.test(withoutBom[index])) index += 1
    if (index >= withoutBom.length) break
    const start = index
    const opener = withoutBom[index]
    if (opener !== '{' && opener !== '[') throw new Error('Replay file is not a JSON object stream')
    let depth = 0
    let inString = false
    let escaped = false
    for (; index < withoutBom.length; index += 1) {
      const char = withoutBom[index]
      if (inString) {
        if (escaped) escaped = false
        else if (char === '\\') escaped = true
        else if (char === '"') inString = false
        continue
      }
      if (char === '"') {
        inString = true
        continue
      }
      if (char === '{' || char === '[') depth += 1
      if (char === '}' || char === ']') {
        depth -= 1
        if (depth === 0) {
          index += 1
          break
        }
      }
    }
    if (depth !== 0) throw new Error('Unterminated JSON document in replay file')
    documents.push(JSON.parse(withoutBom.slice(start, index)))
    while (index < withoutBom.length && /\s/u.test(withoutBom[index])) index += 1
  }
  return documents
}

function findReplayFile() {
  const tmpDir = path.join(PROJECT_ROOT, '.tmp')
  if (!fs.existsSync(tmpDir)) return null
  const files = fs.readdirSync(tmpDir)
    .filter(name => name.toLowerCase().endsWith('.json'))
    .map(name => {
      const fullPath = path.join(tmpDir, name)
      return { fullPath, mtime: fs.statSync(fullPath).mtimeMs }
    })
    .sort((left, right) => right.mtime - left.mtime || left.fullPath.localeCompare(right.fullPath))
  for (const file of files) {
    try {
      const docs = parseJsonDocuments(decodeTextFile(fs.readFileSync(file.fullPath)))
      if (docs.some(doc => isRecord(doc) && Array.isArray(doc.accepted))) return file.fullPath
    } catch {
      // Ignore non-JSON or partial .tmp artifacts; an explicit --replay path
      // surfaces parse errors instead.
    }
  }
  return null
}

/**
 * Convert accepted output from the existing real-model evaluator (flattened
 * cards, optionally followed by a verification document) into the benchmark
 * candidate shape. Unlabelled cards are attached to the fixture case whose
 * agentOutput actually contains their evidence quote.
 */
export function replayDocumentsToCandidateInput(fixture, documents) {
  const docs = Array.isArray(documents) ? documents : [documents]
  const acceptedDoc = docs.find(doc => isRecord(doc) && Array.isArray(doc.accepted))
  if (!acceptedDoc) throw new Error('Replay input has no accepted decisions array')
  const scopedIds = new Set()
  const decisionsByCase = new Map()
  const unresolved = []

  for (const raw of acceptedDoc.accepted) {
    const quote = readEvidence(raw)
    const explicitId = isRecord(raw)
      ? (raw.caseId ?? raw.case_id ?? raw.benchmarkCaseId)
      : undefined
    if (explicitId !== undefined) {
      if (!fixture.cases.some(entry => entry.id === explicitId)) {
        throw new Error(`Replay card references unknown caseId: ${explicitId}`)
      }
      scopedIds.add(explicitId)
      if (!decisionsByCase.has(explicitId)) decisionsByCase.set(explicitId, [])
      decisionsByCase.get(explicitId).push(raw)
      continue
    }
    const locatedCase = quote && fixture.cases.find(entry => locateQuote(entry.agentOutput, quote))
    if (locatedCase) {
      scopedIds.add(locatedCase.id)
      if (!decisionsByCase.has(locatedCase.id)) decisionsByCase.set(locatedCase.id, [])
      decisionsByCase.get(locatedCase.id).push(raw)
    } else {
      unresolved.push(raw)
    }
  }

  if (scopedIds.size === 0) {
    throw new Error('Replay accepted decisions do not map to any fixture agentOutput')
  }
  if (unresolved.length > 0) {
    const firstId = fixture.cases.find(entry => scopedIds.has(entry.id)).id
    if (!decisionsByCase.has(firstId)) decisionsByCase.set(firstId, [])
    decisionsByCase.get(firstId).push(...unresolved)
  }

  const revisions = []
  for (const doc of docs) {
    if (!isRecord(doc)) continue
    const verifications = Array.isArray(doc.verificationCall?.verifications)
      ? doc.verificationCall.verifications
      : (Array.isArray(doc.verifications) ? doc.verifications : [])
    const target = doc.verificationCall?.target ?? doc.target ?? null
    for (const verification of verifications) {
      if (!isRecord(verification)) continue
      revisions.push({
        decisionTitle: target ?? verification.title ?? verification.decisionTitle ?? undefined,
        fulfilled: verification.fulfilled === true,
      })
    }
  }

  const usage = acceptedDoc.usage
  const totalTokens = Number.isFinite(usage?.total_tokens) ? usage.total_tokens : undefined
  return {
    input: {
      cases: [...scopedIds].map(id => ({ id, decisions: decisionsByCase.get(id) ?? [] })),
      sessions: [],
      revisions,
    },
    scopeCaseIds: [...scopedIds],
    telemetryOverride: totalTokens !== undefined ? { tokenOverhead: totalTokens } : {},
  }
}

export function replayFile(filePath, fixture) {
  const resolved = path.resolve(filePath)
  const documents = parseJsonDocuments(decodeTextFile(fs.readFileSync(resolved)))
  const prepared = replayDocumentsToCandidateInput(fixture, documents)
  const relative = path.relative(PROJECT_ROOT, resolved).split(path.sep).join('/')
  return evaluateBenchmark(fixture, prepared.input, {
    mode: 'replay',
    source: `replay:${relative}`,
    scopeCaseIds: prepared.scopeCaseIds,
    telemetryOverride: prepared.telemetryOverride,
    disableFixtureTelemetry: true,
  })
}

const HELP = `Usage: node tools/decision-benchmark.mjs [options]

Modes:
  (default)                 Evaluate the fixture's built-in synthetic candidate set.
  --input <file|->          Evaluate candidate decisions from JSON file or stdin.
  --stdin                   Shorthand for --input -.
  --builtin                 Force the built-in synthetic candidate set.
  --replay [file]           Replay accepted output from an explicit JSON file, or
                            auto-discover the newest .tmp/*.json with accepted cards.

Options:
  --fixture <file>          Fixture path (default: test/fixtures/decision-benchmark.json).
  --check                   Set exit code 1 when thresholds fail; still prints JSON.
  --min-precision <n>       Minimum decisionPrecision (default 0.8 with --check).
  --min-recall <n>          Minimum decisionRecall (default 0.8 with --check).
  --min-evidence <n>        Minimum evidenceAccuracy (default 0.8 with --check).
  --min-alternative <n>     Optional minimum alternativeValidity.
  --min-revision <n>        Optional minimum revisionSuccessRate.
  -h, --help                Show this help.
`

function parseNumberOption(value, name) {
  const number = Number(value)
  if (!Number.isFinite(number) || number < 0 || number > 1) {
    throw new Error(`${name} expects a number between 0 and 1`)
  }
  return number
}

function parseArgs(argv) {
  const options = {
    check: false,
    fixture: DEFAULT_FIXTURE_PATH,
    input: null,
    builtin: false,
    replay: false,
    replayPath: null,
    help: false,
    thresholds: { ...DEFAULT_THRESHOLDS },
  }
  const thresholdFlags = {
    '--min-precision': 'decisionPrecision',
    '--min-recall': 'decisionRecall',
    '--min-evidence': 'evidenceAccuracy',
    '--min-alternative': 'alternativeValidity',
    '--min-revision': 'revisionSuccessRate',
  }
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    const takeValue = () => {
      if (index + 1 >= argv.length) throw new Error(`${arg} requires a value`)
      index += 1
      return argv[index]
    }
    if (arg === '--help' || arg === '-h') options.help = true
    else if (arg === '--check') options.check = true
    else if (arg === '--builtin') options.builtin = true
    else if (arg === '--stdin') options.input = '-'
    else if (arg === '--fixture') options.fixture = path.resolve(takeValue())
    else if (arg === '--input' || arg === '--candidates') options.input = takeValue()
    else if (arg === '--replay') {
      options.replay = true
      const next = argv[index + 1]
      if (next !== undefined && !next.startsWith('-')) {
        options.replayPath = path.resolve(next)
        index += 1
      }
    } else if (Object.hasOwn(thresholdFlags, arg)) {
      options.thresholds[thresholdFlags[arg]] = parseNumberOption(takeValue(), arg)
    } else if (arg.startsWith('-')) {
      throw new Error(`Unknown option: ${arg}`)
    } else if (options.input === null) {
      options.input = arg
    } else {
      throw new Error(`Unexpected positional argument: ${arg}`)
    }
  }
  if (options.replay && options.input !== null) throw new Error('Use either --replay or --input/--stdin, not both')
  if (options.builtin && options.input !== null) throw new Error('Use either --builtin or --input/--stdin, not both')
  if (options.builtin && options.replay) throw new Error('Use either --builtin or --replay, not both')
  return options
}

async function readStdin() {
  const chunks = []
  for await (const chunk of process.stdin) chunks.push(chunk)
  return decodeTextFile(Buffer.concat(chunks))
}

export async function runCli(argv = process.argv.slice(2)) {
  const options = parseArgs(argv)
  if (options.help) {
    process.stdout.write(HELP)
    return 0
  }
  const fixture = loadFixture(options.fixture)
  let report
  if (options.replay) {
    let replayPath = options.replayPath
    if (!replayPath) {
      replayPath = findReplayFile()
      if (!replayPath) throw new Error('No .tmp/*.json file containing accepted decisions was found')
    }
    report = replayFile(replayPath, fixture)
    if (options.check) report.check = checkThresholds(report, options.thresholds)
  } else if (options.input !== null) {
    const raw = options.input === '-'
      ? await readStdin()
      : decodeTextFile(await fsp.readFile(path.resolve(options.input)))
    if (!raw.trim()) throw new Error('Candidate input is empty')
    let parsed
    try {
      parsed = JSON.parse(raw.replace(/^\uFEFF/, ''))
    } catch (error) {
      throw new Error(`Candidate input is not valid JSON: ${error.message}`)
    }
    report = evaluateBenchmark(fixture, parsed, {
      mode: options.input === '-' ? 'stdin' : 'candidate-file',
      source: options.input === '-' ? 'stdin' : `file:${options.input.split(path.sep).join('/')}`,
      check: options.check,
      thresholds: options.thresholds,
    })
  } else {
    report = evaluateBenchmark(fixture, null, {
      mode: 'builtin-reference',
      source: 'fixture.built-in-candidates',
      check: options.check,
      thresholds: options.thresholds,
    })
  }
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`)
  return options.check && !report.check?.passed ? 1 : 0
}

const invokedPath = process.argv[1] ? path.resolve(process.argv[1]) : ''
if (fileURLToPath(import.meta.url) === invokedPath) {
  try {
    process.exitCode = await runCli()
  } catch (error) {
    process.stderr.write(`decision-benchmark: ${error.message}\n`)
    process.exitCode = 2
  }
}
