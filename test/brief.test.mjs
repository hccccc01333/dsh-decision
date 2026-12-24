import test from 'node:test'
import assert from 'node:assert/strict'
import { buildDecisionBrief, createBriefMessage } from '../src/host/brief.js'
import { parsePolicy } from '../src/host/policy.js'

test('decision brief explains rules and remembered choices in plain language', () => {
  const policy = parsePolicy(`
decision_policy:
  id: project-rules
  autonomous:
    - code_formatting
  require_approval:
    - new_dependency
  prohibited:
    - delete_existing_files
    - expose_credentials
  constraints:
    max_extra_cost_usd: 0.5
    preserve_public_api: true
`)
  const brief = buildDecisionBrief({
    policy,
    memory: [{ title: '数据存储', selected: ['SQLite 本地存储'] }],
  })
  assert.match(brief, /工作区约束/)
  assert.match(brief, /可以直接做：整理格式、改名字/)
  assert.match(brief, /必须先问用户：安装新依赖/)
  assert.match(brief, /一律禁止：删除已有文件、读取密钥或凭证/)
  assert.match(brief, /数据存储：SQLite 本地存储/)
  assert.match(brief, /以用户最新消息为准/)
})

test('empty brief is null and brief message uses plugin source', () => {
  assert.equal(buildDecisionBrief({ policy: null, memory: [] }), null)
  const message = createBriefMessage('hello', 'm1')
  assert.equal(message.role, 'user')
  assert.equal(message.source.kind, 'dsh-decision')
  assert.equal(message.content[0].text, 'hello')
})
