import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const analyzer = path.join(root, 'tools', 'study', 'analyze-study.mjs')
const demo = path.join(root, 'tools', 'study', 'demo-studies.json')

test('study analyzer validates the synthetic demo and computes paired comparisons', () => {
  assert.equal(fs.existsSync(demo), true)
  const output = execFileSync(process.execPath, [analyzer, demo], { encoding: 'utf8' })
  const report = JSON.parse(output)
  assert.match(report.status, /SYNTHETIC/)
  assert.equal(report.participants, 24)
  assert.equal(report.validationErrors.length, 0)
  assert.equal(report.perCondition.plain.control.n, 24)
  assert.ok(report.comparisons.actionable.control.meanDifference > 0)
  assert.ok(report.comparisons.actionable.contestability.meanDifference > 0)
  assert.equal(report.preference.n, 24)
  assert.equal(report.preference.bestShare.plain, 0)
  assert.ok(report.preference.bestShare.actionable > report.preference.bestShare.review)
})
