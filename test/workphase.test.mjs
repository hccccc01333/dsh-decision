import test from 'node:test'
import assert from 'node:assert/strict'
import { classifyWorkPhase } from '../src/host/workphase.js'
import { stagePolicy } from '../src/host/stage.js'

test('work phase classifier recognizes exploration and execution requests', () => {
  assert.equal(classifyWorkPhase({ userRequest: '帮我设计一个在线教育产品方案，讨论目标用户和商业模式' }), 'explore')
  assert.equal(classifyWorkPhase({ userRequest: '实现这个接口并跑测试，修一下构建错误' }), 'execute')
  assert.equal(classifyWorkPhase({ userRequest: '你好，今天天气不错' }), 'neutral')
  assert.equal(classifyWorkPhase({ userRequest: '实现接口', mode: 'explore' }), 'explore')
  assert.equal(classifyWorkPhase({ userRequest: '设计产品方案', mode: 'execute' }), 'execute')
})

test('exploration work mode exposes more alternatives and adds discovery guidance', () => {
  const policy = stagePolicy('exploratory', { maxVisibleDecisions: 5, exploreMaxVisible: 8 }, {
    decisions: [{ priority: 60 }],
    userRequest: '讨论一下在线教育产品的定位、目标用户和商业模式',
  })
  assert.equal(policy.workPhase, 'explore')
  assert.equal(policy.label, '需求探索')
  assert.equal(policy.maxVisible, 8)
  assert.match(policy.prompt, /目标用户/)
  assert.match(policy.prompt, /需求发现/)
})

test('execution work mode reduces ordinary cards and preserves only high-impact gating', () => {
  const policy = stagePolicy('refining', { maxVisibleDecisions: 5, executeMaxVisible: 1 }, {
    decisions: [{ priority: 70 }],
    userRequest: '实现这个功能并修复构建错误',
  })
  assert.equal(policy.workPhase, 'execute')
  assert.equal(policy.label, '执行阶段')
  assert.equal(policy.maxVisible, 1)
  assert.equal(policy.autoOpen, false)
  assert.match(policy.prompt, /允许返回空数组/)
})
