import test from 'node:test'
import assert from 'node:assert/strict'
import { assessTaskIntent, filterWorthyDecisions } from '../src/host/taskintent.js'

test('meta explanation questions are not actionable decision tasks', () => {
  const meta = assessTaskIntent({
    userRequest: '你这个插件定位一定要讲清楚，三套 UI 到底干什么？这个提醒 UI 是为了什么？这些一定要回答我。',
  })
  assert.equal(meta.kind, 'explanation')
  assert.equal(meta.actionable, false)
  const filtered = filterWorthyDecisions([
    { title: '产品主卖定位', explanation: '把主卖点定为需求探索', options: [{ label: '需求探索' }, { label: '执行期控制' }] },
    { title: '用改文案消除误解', options: [{ label: '改文案' }, { label: '改产品' }] },
  ], { taskIntent: meta })
  assert.deepEqual(filtered, [])
})

test('artifact and execution requests remain actionable and filter discourse-only cards', () => {
  const design = assessTaskIntent({ userRequest: '帮我设计一个在线教育产品，先讨论定位和目标用户' })
  assert.equal(design.actionable, true)
  assert.ok(['artifact', 'exploration'].includes(design.kind))
  const implementation = assessTaskIntent({ userRequest: '帮我优化这个项目的性能，实现缓存并修复慢查询' })
  assert.equal(implementation.kind, 'execution')
  assert.equal(implementation.actionable, true)
  const filtered = filterWorthyDecisions([
    { title: '缓存方案', explanation: 'Redis 或进程内缓存', options: [{ label: 'Redis' }, { label: '进程内缓存' }] },
    { title: '回答方式', explanation: '这只是在措辞层面的选择', options: [{ label: '更正式' }, { label: '更口语' }] },
    { title: '单一选项', options: [{ label: '只有一个' }] },
  ], { taskIntent: implementation })
  assert.equal(filtered.length, 1)
  assert.equal(filtered[0].title, '缓存方案')
})
