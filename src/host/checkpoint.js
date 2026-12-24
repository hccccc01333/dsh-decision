import { detectToolCategories } from './gate.js'

export const HIGH_RISK_CATEGORIES = Object.freeze([
  'new_dependency',
  'delete_existing_files',
  'expose_credentials',
  'architecture_change',
])

export const CATEGORY_LABEL = Object.freeze({
  new_dependency: '新增外部依赖',
  delete_existing_files: '删除已有文件',
  expose_credentials: '读取密钥或凭证',
  architecture_change: '改项目结构或构建配置',
  write_files: '修改项目文件',
  edit_files: '修改项目文件',
  modify_files: '修改项目文件',
})

const CATEGORY_RISK_TEXT = Object.freeze({
  new_dependency: '这个选择可能影响部署复杂度、维护成本和项目架构。',
  delete_existing_files: '删除后可能无法恢复。',
  expose_credentials: '这可能泄露密钥、令牌或其他敏感信息。',
  architecture_change: '这会改变项目结构或构建方式，影响后续开发。',
})

/** Return the highest-priority high-risk category for a tool call, or null. */
export function checkpointCategory(exec) {
  const categories = detectToolCategories(exec)
  for (const category of HIGH_RISK_CATEGORIES) {
    if (categories.includes(category)) return category
  }
  return null
}

/**
 * Build plain-language choices for the realtime checkpoint overlay. When a
 * related decision exists, its non-default alternatives become "reject and
 * replan" choices; the plugin never rewrites tool arguments.
 */
export function buildCheckpointChoices(exec, category, decision = null) {
  const choices = [{
    id: 'allow',
    kind: 'primary',
    label: '确认并继续',
    description: `允许本次 ${exec?.name || '工具'} 操作继续执行。`,
  }]
  if (decision && Array.isArray(decision.options)) {
    for (const option of decision.options) {
      if (!option || option.isDefault || typeof option.id !== 'string') continue
      choices.push({
        id: `alternative:${option.id}`,
        kind: 'alternative',
        label: option.label,
        description: option.description || '不执行刚才的工具，让 AI 改用这个方案重新规划。',
        optionId: option.id,
      })
    }
  }
  choices.push({
    id: 'reject',
    kind: 'alternative',
    label: '不采用这个方案，让 AI 重新规划',
    description: '不执行这次工具调用，把你的要求交回给 AI，让它换一种做法。',
  })
  choices.push({
    id: 'cancel',
    kind: 'ghost',
    label: '取消这次操作',
    description: '取消本次尚未执行的工具调用。',
  })
  return choices
}

export function buildCheckpointPrompt(exec, category, related = null) {
  const label = CATEGORY_LABEL[category] || category
  const title = `实时确认：${label}`
  const target = exec?.name ? `AI 准备调用工具「${exec.name}」` : 'AI 准备执行一个操作'
  const relatedText = related?.title ? `；关联选择：${related.title}` : ''
  return {
    title,
    message: `${target}，涉及「${label}」${relatedText}。${CATEGORY_RISK_TEXT[category] || ''}`,
    catalog: 'checkpoint',
    category,
  }
}

export function checkpointChoiceToDecision(choiceId, choiceLabel, exec) {
  if (choiceId === 'allow') return { kind: 'allow' }
  if (choiceId === 'cancel' || choiceId === '__cancel__') return { kind: 'cancel' }
  if (choiceId === '__timeout__') return null
  const chosen = choiceLabel && choiceLabel !== choiceId ? `「${choiceLabel}」` : ''
  return {
    kind: 'deny',
    reason: `用户没有同意继续执行工具「${exec?.name || ''}」。用户选择了${chosen || '其他方案'}。请不要执行刚才的操作，按用户的选择重新规划并说明将如何调整。`,
  }
}
