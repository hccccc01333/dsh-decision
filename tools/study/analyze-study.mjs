// Analyze exported within-subject study JSON. No external dependencies.
import fs from 'node:fs'
import path from 'node:path'

const CONDITIONS = ['plain', 'review', 'actionable']
const METRICS = ['control', 'contestability', 'effort', 'satisfaction']
const T95 = { 2: 12.706, 3: 4.303, 4: 3.182, 5: 2.776, 6: 2.571, 7: 2.447, 8: 2.365, 9: 2.306, 10: 2.228, 12: 2.179, 15: 2.131, 20: 2.086, 24: 2.069, 30: 2.042 }

const inputPath = process.argv[2] || path.join(process.cwd(), 'tools', 'study', 'demo-studies.json')
let payload
try {
  payload = JSON.parse(fs.readFileSync(inputPath, 'utf8'))
} catch (error) {
  console.error(`Cannot read study JSON: ${error.message}`)
  process.exit(1)
}

const participants = Array.isArray(payload?.participants)
  ? payload.participants
  : Array.isArray(payload) ? payload : payload?.results ? [payload] : []
if (participants.length === 0) {
  console.error('No participants found in study JSON.')
  process.exit(1)
}

const errors = []
const clean = []
for (const [index, participant] of participants.entries()) {
  const label = participant?.participantId || `participant-${index + 1}`
  if (!participant?.results || typeof participant.results !== 'object') {
    errors.push(`${label}: missing results`)
    continue
  }
  const results = {}
  let valid = true
  for (const condition of CONDITIONS) {
    const row = participant.results[condition]
    if (!row) { errors.push(`${label}: missing condition ${condition}`); valid = false; continue }
    const scores = {}
    for (const metric of METRICS) {
      const value = Number(row.scores?.[metric])
      if (!Number.isFinite(value) || value < 1 || value > 7) {
        errors.push(`${label}/${condition}/${metric}: must be 1..7`)
        valid = false
      }
      scores[metric] = value
    }
    results[condition] = {
      ...row,
      scores,
      elapsedMs: Number(row.elapsedMs) || 0,
      clickCount: Number(row.clickCount) || 0,
      appliedCount: Number(row.appliedCount) || 0,
    }
  }
  if (valid) clean.push({ ...participant, participantId: label, results })
}
if (clean.length === 0) {
  console.error(errors.join('\n'))
  process.exit(1)
}

const mean = values => values.reduce((sum, value) => sum + value, 0) / values.length
const sd = values => {
  if (values.length < 2) return 0
  const m = mean(values)
  return Math.sqrt(values.reduce((sum, value) => sum + (value - m) ** 2, 0) / (values.length - 1))
}
const critical = df => T95[df] || 1.96

const perCondition = {}
for (const condition of CONDITIONS) {
  perCondition[condition] = {}
  for (const metric of METRICS) {
    const values = clean.map(participant => participant.results[condition].scores[metric])
    perCondition[condition][metric] = { mean: mean(values), sd: sd(values), n: values.length }
  }
  perCondition[condition].elapsedMs = mean(clean.map(p => p.results[condition].elapsedMs))
  perCondition[condition].clickCount = mean(clean.map(p => p.results[condition].clickCount))
  perCondition[condition].appliedCount = mean(clean.map(p => p.results[condition].appliedCount))
}

const comparisons = {}
for (const condition of ['review', 'actionable']) {
  comparisons[condition] = {}
  for (const metric of METRICS) {
    const differences = clean.map(participant =>
      participant.results[condition].scores[metric] - participant.results.plain.scores[metric])
    const m = mean(differences)
    const s = sd(differences)
    const df = Math.max(1, clean.length - 1)
    const se = s / Math.sqrt(clean.length)
    comparisons[condition][metric] = {
      meanDifference: m,
      sdDifference: s,
      ci95: [m - critical(df) * se, m + critical(df) * se],
      cohensDz: s > 0 ? m / s : 0,
    }
  }
}

const best = clean.map(participant => participant.preference?.best).filter(Boolean)
const worst = clean.map(participant => participant.preference?.worst).filter(Boolean)
const share = values => {
  const total = values.length || 1
  return Object.fromEntries(CONDITIONS.map(condition => [condition, values.filter(value => value === condition).length / total]))
}

const report = {
  input: inputPath,
  status: payload?.synthetic ? 'SYNTHETIC PIPELINE DEMO — NOT HUMAN EVIDENCE' : 'IMPORTED STUDY DATA',
  participants: clean.length,
  validationErrors: errors,
  perCondition,
  comparisons,
  preference: { n: best.length, bestShare: share(best), worstShare: share(worst) },
  note: 'CI uses a normal approximation; this is a lightweight analysis, not a substitute for preregistered statistics.',
}
console.log(JSON.stringify(report, null, 2))
if (errors.length > 0) process.exitCode = 1
