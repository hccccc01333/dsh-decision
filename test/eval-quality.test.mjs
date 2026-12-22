import test from 'node:test'
import assert from 'node:assert/strict'
import { EVIDENCE_BASELINE, summarizeCardQuality } from '../tools/eval-quality.mjs'

function card(extra = {}) {
  return {
    title: '数据存储',
    justification: '我选了离线保存，因为你要求免登录。如果要多端同步，云端账号更合适。',
    options: [
      { label: '离线保存', isDefault: true },
      { label: '云端同步', isDefault: false },
    ],
    ...extra,
  }
}

test('quality report keeps the 5-candidate/4-evidence baseline and groups rejections', () => {
  const report = summarizeCardQuality({
    decisions: [
      card(),
      card({ justification: '', options: [{ label: 'A', isDefault: true }, { label: 'B', isDefault: false }, { label: 'C', isDefault: false }] }),
      card(),
      card(),
    ],
    rejected: [{ title: '账户模型', errors: ['EVIDENCE_NOT_FOUND'] }],
    candidateCount: 5,
  })
  assert.equal(report.validCards, 4)
  assert.equal(report.justificationCards, 3)
  assert.equal(report.justificationShare, 0.75)
  assert.deepEqual(report.alternativesDistribution, { 1: 3, 2: 1 })
  assert.equal(report.rejectionReasons.EVIDENCE_NOT_FOUND.count, 1)
  assert.deepEqual(report.rejectionReasons.EVIDENCE_NOT_FOUND.titles, ['账户模型'])
  assert.equal(report.evidencePassed, 4)
  assert.equal(report.evidencePassRate, EVIDENCE_BASELINE.rate)
  assert.equal(report.evidencePassRateNotDropped, true)
})

test('quality report flags an evidence pass rate below baseline', () => {
  const report = summarizeCardQuality({
    decisions: [card(), card(), card()],
    rejected: [
      { title: 'A', errors: ['EVIDENCE_NOT_FOUND', 'EVIDENCE_TOO_SHORT'] },
      { title: 'B', errors: ['EVIDENCE_NOT_FOUND'] },
    ],
    candidateCount: 5,
  })
  assert.equal(report.evidencePassRate, 0.6)
  assert.equal(report.evidencePassRateNotDropped, false)
  assert.equal(report.rejectionReasons.EVIDENCE_NOT_FOUND.count, 2)
  assert.equal(report.rejectionReasons.EVIDENCE_TOO_SHORT.count, 1)
})
