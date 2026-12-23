import test from 'node:test'
import assert from 'node:assert/strict'
import { evaluateIntervention } from '../src/host/intervention.js'

test('intervention utility formula and policy precedence', () => {
  const result = evaluateIntervention(
    { uncertainty: 80, impact: 90, policyAction: 'allow' },
    { interruptionCost: 20, confirmationDelayCost: 5, interventionThreshold: 10 },
  )
  assert.equal(result.utility, 47)
  assert.equal(result.action, 'remind')
  const blocked = evaluateIntervention(
    { uncertainty: 10, impact: 10, policyAction: 'block' },
    { interruptionCost: 20, confirmationDelayCost: 5, interventionThreshold: 50 },
  )
  assert.equal(blocked.action, 'block')
  const approval = evaluateIntervention(
    { uncertainty: 10, impact: 10, policyAction: 'require_approval' },
    { interruptionCost: 20, confirmationDelayCost: 5 },
  )
  assert.equal(approval.action, 'require_approval')
})

test('low utility suppresses reminder when policy allows', () => {
  const result = evaluateIntervention(
    { uncertainty: 20, impact: 30, policyAction: 'allow' },
    { interruptionCost: 20, confirmationDelayCost: 5, interventionThreshold: 0 },
  )
  assert.ok(result.utility < 0)
  assert.equal(result.action, 'allow')
})
