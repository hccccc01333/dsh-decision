#!/usr/bin/env node
/**
 * Aggregate local, privacy-preserving product metrics from DSH Decision state.
 * Reads only <stateDir>/sessions/*.json; never reads transcripts or source code.
 *
 * Usage: node tools/local-metrics.mjs [--state-dir PATH] [--json]
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

function parseArgs(argv) {
  const out = { json: false, stateDir: '' }
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--json') out.json = true
    else if (argv[i] === '--state-dir' && argv[i + 1]) { out.stateDir = argv[i + 1]; i += 1 }
  }
  if (!out.stateDir) {
    const home = process.env.DSH_HOME || path.join(os.homedir(), '.dsh')
    out.stateDir = path.join(home, 'decision')
  }
  return out
}

export function aggregateStates(states = []) {
  const total = {
    sessions: states.length,
    analyzedAnswers: 0,
    decisionsDetected: 0,
    revisionsSubmitted: 0,
    revisionsVerified: 0,
    revisionsNotFollowed: 0,
    verificationRate: null,
    checkpointsCreated: 0,
    checkpointsResolved: 0,
    checkpointsTimedOut: 0,
    checkpointAllow: 0,
    checkpointAlternative: 0,
    checkpointCancel: 0,
    preflightsCreated: 0,
    preflightsSkipped: 0,
    observerTokens: 0,
    estimatedObserverCostUsd: 0,
  }
  for (const state of states) {
    const audit = Array.isArray(state?.audit) ? state.audit : []
    const decisionsSeen = new Set()
    for (const entry of audit) {
      const event = entry?.event
      if (event === 'analysis.completed' && (!entry.status || entry.status === 'completed')) {
        total.analyzedAnswers += 1
        total.observerTokens += Number(entry.tokens) || 0
        total.estimatedObserverCostUsd += Number(entry.costUsd) || 0
      } else if (event === 'decision.detected') {
        const key = entry.decisionId || `${entry.title || ''}:${entry.timestamp || ''}`
        if (!decisionsSeen.has(key)) { decisionsSeen.add(key); total.decisionsDetected += 1 }
      } else if (event === 'revision.submitted') total.revisionsSubmitted += 1
      else if (event === 'decision.verified') total.revisionsVerified += 1
      else if (event === 'decision.not_followed') total.revisionsNotFollowed += 1
      else if (event === 'checkpoint.created') total.checkpointsCreated += 1
      else if (event === 'checkpoint.timeout') total.checkpointsTimedOut += 1
      else if (event === 'checkpoint.resolved') {
        total.checkpointsResolved += 1
        if (entry.status === 'allow') total.checkpointAllow += 1
        else if (entry.status === 'cancel') total.checkpointCancel += 1
        else if (String(entry.status || '').startsWith('alternative:') || entry.status === 'reject') total.checkpointAlternative += 1
      } else if (event === 'preflight.created') total.preflightsCreated += 1
      else if (event === 'preflight.skipped') total.preflightsSkipped += 1
    }
    // History/decision fallback when audit was trimmed.
    for (const decision of state?.history || []) {
      if (decision?.status === 'verified' && !audit.some(entry => entry.event === 'decision.verified' && entry.decisionId === decision.id)) total.revisionsVerified += 1
    }
    for (const decision of state?.decisions || []) {
      if (decision?.status === 'not_followed' && !audit.some(entry => entry.event === 'decision.not_followed' && entry.decisionId === decision.id)) total.revisionsNotFollowed += 1
    }
  }
  const settled = total.revisionsVerified + total.revisionsNotFollowed
  total.verificationRate = settled > 0 ? total.revisionsVerified / settled : null
  total.estimatedObserverCostUsd = Math.round(total.estimatedObserverCostUsd * 1e6) / 1e6
  return total
}

function main() {
  const args = parseArgs(process.argv.slice(2))
  const sessionsDir = path.join(args.stateDir, 'sessions')
  if (!fs.existsSync(sessionsDir)) {
    console.error(`No decision sessions directory found: ${sessionsDir}`)
    process.exitCode = 1
    return
  }
  const states = []
  for (const name of fs.readdirSync(sessionsDir)) {
    if (!name.endsWith('.json')) continue
    try {
      const state = JSON.parse(fs.readFileSync(path.join(sessionsDir, name), 'utf8'))
      if (state && typeof state === 'object') states.push(state)
    } catch {
      // Ignore a corrupted session snapshot; count only readable ones.
    }
  }
  const metrics = aggregateStates(states)
  if (args.json) {
    console.log(JSON.stringify(metrics, null, 2))
    return
  }
  const pct = value => value === null ? 'n/a' : `${(value * 100).toFixed(1)}%`
  console.log('DSH Decision local metrics (local-only, no transcripts read)')
  console.log(`stateDir: ${args.stateDir}`)
  console.log(`sessions: ${metrics.sessions}`)
  console.log(`analyzed answers: ${metrics.analyzedAnswers}`)
  console.log(`implicit decisions detected: ${metrics.decisionsDetected}`)
  console.log(`revision requests: ${metrics.revisionsSubmitted}`)
  console.log(`verified / not_followed: ${metrics.revisionsVerified} / ${metrics.revisionsNotFollowed} (rate ${pct(metrics.verificationRate)})`)
  console.log(`checkpoints created/resolved/timeout: ${metrics.checkpointsCreated}/${metrics.checkpointsResolved}/${metrics.checkpointsTimedOut}`)
  console.log(`checkpoint choices allow/alternative/cancel: ${metrics.checkpointAllow}/${metrics.checkpointAlternative}/${metrics.checkpointCancel}`)
  console.log(`preflight created/skipped: ${metrics.preflightsCreated}/${metrics.preflightsSkipped}`)
  console.log(`observer tokens: ${metrics.observerTokens} · estimated observer cost: $${metrics.estimatedObserverCostUsd}`)
  console.log('Note: revision verification is evidence-based (visible output + tool/diff evidence), not a guarantee of semantic correctness; token cost covers observer/preflight calls only unless provider pricing is configured.')
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'))) main()
