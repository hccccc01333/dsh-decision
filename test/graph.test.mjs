import test from 'node:test'
import assert from 'node:assert/strict'
import { buildDecisionGraph, graphSummary, impactScope, localReplan } from '../src/host/graph.js'

const option = (label, isDefault) => ({ id: label, label, isDefault })

test('graph links goal, explicit/inferred dependencies and policy constraints', () => {
  const graph = buildDecisionGraph({
    userRequest: '开发一个记账 APP',
    decisions: [
      { id: 'd1', title: '数据存储', dimension: 'practical', kind: 'data_storage', options: [option('SQLite', true), option('云端', false)] },
      { id: 'd2', title: '多端同步', dimension: 'practical', kind: 'sync', explanation: '在云端账号和本地模式间选择', dependsOn: ['d1'], options: [option('本地模式', true), option('云端账号', false)] },
      { id: 'd3', title: '数据存储副本', dimension: 'practical', kind: 'data_storage', options: [option('云端账号', true), option('SQLite', false)] },
    ],
    policy: { prohibited: ['data_storage'], require_approval: [], constraints: {} },
    now: 1,
  })
  const summary = graphSummary(graph)
  assert.equal(summary.decisionNodes, 3)
  assert.ok(summary.edges >= 3)
  assert.ok(graph.edges.some(edge => edge.from === 'd1' && edge.to === 'd2' && edge.confidence === 'explicit'))
  assert.ok(graph.edges.some(edge => edge.type === 'constrains'))
  assert.ok(graph.conflicts.some(conflict => conflict.a === 'd1' && conflict.b === 'd3'))
  assert.equal(summary.conflicts, 1)
})

test('impactScope walks transitive dependents only', () => {
  const graph = {
    edges: [
      { from: 'd1', to: 'd2', type: 'depends_on' },
      { from: 'd2', to: 'd3', type: 'depends_on' },
      { from: 'd4', to: 'd1', type: 'depends_on' },
      { from: 'd1', to: 'd3', type: 'conflicts_with' },
    ],
  }
  assert.deepEqual(impactScope(graph, 'd1').sort(), ['d2', 'd3'])
  assert.deepEqual(impactScope(graph, ['d1']).sort(), ['d2', 'd3'])
  const replan = localReplan(graph, 'd1')
  assert.deepEqual(replan.affectedIds.sort(), ['d2', 'd3'])
  assert.equal(replan.changedIds[0], 'd1')
})
