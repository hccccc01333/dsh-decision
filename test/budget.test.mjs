import test from 'node:test'
import assert from 'node:assert/strict'
import { addUsage, estimateCostUsd, formatUsage, normalizeUsage } from '../src/host/budget.js'

test('normalizeUsage clamps invalid and negative values', () => {
  assert.deepEqual(normalizeUsage({ inputTokens: 12.4, outputTokens: -3, calls: '2' }), {
    inputTokens: 12,
    outputTokens: 0,
    totalTokens: 12,
    calls: 2,
  })
})

test('addUsage accumulates totals and calls', () => {
  assert.deepEqual(addUsage(
    { inputTokens: 100, outputTokens: 50, calls: 1 },
    { inputTokens: 200, outputTokens: 60, calls: 1 },
  ), { inputTokens: 300, outputTokens: 110, totalTokens: 410, calls: 2 })
})

test('estimateCostUsd uses configured per-million prices', () => {
  const usage = { inputTokens: 1_000_000, outputTokens: 500_000, calls: 1 }
  assert.equal(estimateCostUsd(usage, { inputPricePerMillion: 0.27, outputPricePerMillion: 1.1 }), 0.82)
  assert.equal(estimateCostUsd(usage, {}), 0)
})

test('formatUsage is compact and stable', () => {
  assert.equal(formatUsage({ inputTokens: 2500, outputTokens: 600, calls: 2 }), '2 次 · 2.5k in / 600 out')
})
