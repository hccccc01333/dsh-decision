// Generates a clearly labelled SYNTHETIC dataset for validating the study
// analysis pipeline. These are not human participants.
import fs from 'node:fs'
import path from 'node:path'

function rng(seed) {
  let state = seed >>> 0
  return () => {
    state = (1664525 * state + 1013904223) >>> 0
    return state / 4294967296
  }
}

const random = rng(20261222)
const gauss = () => {
  const u = Math.max(1e-6, random())
  const v = random()
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v)
}

const conditions = ['plain', 'review', 'actionable']
const orders = [
  ['plain', 'review', 'actionable'],
  ['plain', 'actionable', 'review'],
  ['review', 'plain', 'actionable'],
  ['review', 'actionable', 'plain'],
  ['actionable', 'plain', 'review'],
  ['actionable', 'review', 'plain'],
]

const participants = []
for (let index = 0; index < 24; index += 1) {
  const order = orders[index % orders.length]
  const results = {}
  for (const condition of order) {
    const actionable = condition === 'actionable'
    const review = condition === 'review'
    results[condition] = {
      elapsedMs: Math.round(45000 + random() * 60000 + (actionable ? 15000 : 0)),
      clickCount: Math.round(4 + random() * 6 + (actionable ? 4 : review ? 1 : 0)),
      appliedCount: actionable ? Math.round(random() * 2) : 0,
      scores: {
        control: Math.max(1, Math.min(7, (actionable ? 5.2 : review ? 4.4 : 3.4) + gauss() * 0.9)),
        contestability: Math.max(1, Math.min(7, (actionable ? 5.6 : review ? 4.0 : 3.1) + gauss() * 0.9)),
        effort: Math.max(1, Math.min(7, (actionable ? 3.2 : review ? 3.1 : 3.0) + gauss() * 0.8)),
        satisfaction: Math.max(1, Math.min(7, (actionable ? 5.2 : review ? 4.5 : 3.8) + gauss() * 0.8)),
      },
      comment: '',
    }
  }
  participants.push({
    participantId: `synth-${String(index + 1).padStart(3, '0')}`,
    synthetic: true,
    order,
    results,
    preference: {
      best: index % 3 === 0 ? 'review' : 'actionable',
      worst: 'plain',
    },
  })
}

const output = {
  schemaVersion: 1,
  synthetic: true,
  warning: 'SYNTHETIC PIPELINE TEST DATA — NOT HUMAN SUBJECTS',
  participants,
}
const target = path.join(process.cwd(), 'tools', 'study', 'demo-studies.json')
fs.writeFileSync(target, `${JSON.stringify(output, null, 2)}\n`, 'utf8')
console.log(`wrote ${target} (${participants.length} synthetic participants)`)
