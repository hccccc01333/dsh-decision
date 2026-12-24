import test from 'node:test'
import assert from 'node:assert/strict'
import { aggregateStates } from '../tools/local-metrics.mjs'

test('local metrics aggregates audit events without reading transcripts', () => {
  const metrics = aggregateStates([{
    audit: [
      { event: 'analysis.completed', status: 'completed', tokens: 1200, costUsd: 0.01 },
      { event: 'decision.detected', decisionId: 'd1', title: 'A' },
      { event: 'decision.detected', decisionId: 'd1', title: 'A' },
      { event: 'revision.submitted' },
      { event: 'decision.verified', decisionId: 'd1' },
      { event: 'checkpoint.created' },
      { event: 'checkpoint.resolved', status: 'allow' },
      { event: 'checkpoint.created' },
      { event: 'checkpoint.timeout' },
      { event: 'preflight.created' },
    ],
    history: [],
    decisions: [],
  }])
  assert.equal(metrics.sessions, 1)
  assert.equal(metrics.analyzedAnswers, 1)
  assert.equal(metrics.decisionsDetected, 1)
  assert.equal(metrics.revisionsSubmitted, 1)
  assert.equal(metrics.revisionsVerified, 1)
  assert.equal(metrics.verificationRate, 1)
  assert.equal(metrics.checkpointsCreated, 2)
  assert.equal(metrics.checkpointsResolved, 1)
  assert.equal(metrics.checkpointsTimedOut, 1)
  assert.equal(metrics.checkpointAllow, 1)
  assert.equal(metrics.preflightsCreated, 1)
  assert.equal(metrics.observerTokens, 1200)
  assert.equal(metrics.estimatedObserverCostUsd, 0.01)
})
