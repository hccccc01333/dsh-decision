/** Build the compact context brief injected before a model step. Pure and bounded. */

export const BRIEF_SOURCE_KIND = 'dsh-decision'

const TOKEN_LABELS = {
  write_files: '写代码、改文件',
  edit_files: '修改文件',
  modify_files: '修改文件',
  new_dependency: '安装新依赖',
  architecture_change: '改项目结构或构建配置',
  schema_change: '改数据结构',
  public_api_change: '改对外接口',
  delete_existing_files: '删除已有文件',
  expose_credentials: '读取密钥或凭证',
  code_formatting: '整理格式、改名字',
  variable_naming: '变量命名',
  test_naming: '测试命名',
  publish_external: '对外发布或发送内容',
  file_delete: '删除文件',
  write_files_and_edit: '写文件或改文件',
}

function labels(tokens) {
  return (Array.isArray(tokens) ? tokens : []).map(token => TOKEN_LABELS[token] || token)
}

/**
 * Build a plain-language decision brief from the active workspace policy and
 * remembered choices. Returns null when there is nothing to inject.
 */
export function buildDecisionBrief({ policy = null, memory = [] } = {}) {
  const lines = []
  if (policy && typeof policy === 'object') {
    const autonomous = labels(policy.autonomous)
    const remind = labels(policy.remind)
    const approval = labels(policy.require_approval)
    const prohibited = labels(policy.prohibited)
    if (autonomous.length) lines.push(`- 可以直接做：${autonomous.join('、')}`)
    if (remind.length) lines.push(`- 只需要提醒、不必等待：${remind.join('、')}`)
    if (approval.length) lines.push(`- 做之前必须先问用户：${approval.join('、')}`)
    if (prohibited.length) lines.push(`- 一律禁止：${prohibited.join('、')}`)
    const constraints = policy.constraints && typeof policy.constraints === 'object' ? policy.constraints : {}
    if (typeof constraints.max_extra_cost_usd === 'number') {
      lines.push(`- 额外费用上限：$${constraints.max_extra_cost_usd}`)
    }
    if (constraints.preserve_public_api === true) lines.push('- 尽量保持现有公开接口不变')
  }
  const prefs = Array.isArray(memory) ? memory.slice(-8) : []
  const preferenceLines = prefs
    .filter(entry => entry && typeof entry.title === 'string' && Array.isArray(entry.selected) && entry.selected.length)
    .map(entry => `- ${entry.title}：${entry.selected.join('、')}`)
  if (!lines.length && !preferenceLines.length) return null
  const output = [
    '【DSH Decision 工作区约束 — 插件自动附加，不是新的用户任务】',
    '请在本轮开始前和调用工具前遵守以下用户事先设置的要求；它们只约束做法，不改变当前用户请求的目标。若与用户最新明确要求冲突，以用户最新消息为准。',
  ]
  if (lines.length) output.push('工作区规则（只影响当前项目）：', ...lines)
  if (preferenceLines.length) {
    output.push('用户已记住的偏好（仅作参考；不相关时不要硬套）：', ...preferenceLines)
  }
  output.push('不要复述这段说明；只在实际选择和调用工具时遵守。遇到“必须先问”或“禁止”的动作，先停下来等待用户决定。')
  return output.join('\n').slice(0, 1800)
}

export function createBriefMessage(text, id) {
  return {
    id,
    role: 'user',
    content: [{ type: 'text', text }],
    source: { kind: BRIEF_SOURCE_KIND, form: 'instructions', summary: '工作区决策约束' },
  }
}
