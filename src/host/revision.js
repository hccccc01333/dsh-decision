const CUSTOM_ID = '__custom__'

function labelOf(decision, optionId) {
  if (optionId === CUSTOM_ID) return ''
  return decision.options.find(option => option.id === optionId)?.label ?? ''
}

export function selectedLabels(decision) {
  return (decision.selectedOptionIds || [])
    .map(id => labelOf(decision, id))
    .filter(Boolean)
}

export function defaultLabels(decision) {
  const ids = decision.defaultOptionIds?.length
    ? decision.defaultOptionIds
    : decision.options.filter(option => option.isDefault).map(option => option.id)
  return ids.map(id => labelOf(decision, id)).filter(Boolean)
}

function sameValues(left, right) {
  if (left.length !== right.length) return false
  const a = [...left].sort()
  const b = [...right].sort()
  return a.every((value, index) => value === b[index])
}

/**
 * Turn the panel's selection map into the exact minimal change set. A card
 * left on its AI default contributes nothing.
 */
export function buildChangeSet({ state, selections = [], extraNote = '', now = Date.now() }) {
  const byId = new Map(state.decisions.map(decision => [decision.id, decision]))
  const changes = []
  for (const selection of selections) {
    const decision = byId.get(selection.decisionId)
    if (!decision) continue
    const nextValues = (selection.optionIds || [])
      .map(id => (id === CUSTOM_ID ? '' : labelOf(decision, id)))
      .filter(Boolean)
    const customValue = String(selection.customValue ?? '').trim()
    if (customValue) {
      if (decision.mode === 'single') nextValues.splice(0, nextValues.length, customValue)
      else if (!nextValues.includes(customValue)) nextValues.push(customValue)
    }
    const previousValues = defaultLabels(decision)
    if (nextValues.length === 0 || sameValues(previousValues, nextValues)) continue
    changes.push({
      decisionId: decision.id,
      title: decision.title,
      previousValues,
      nextValues,
      ...(customValue ? { customValue } : {}),
    })
  }
  return {
    sessionId: state.sessionId,
    messageId: state.activeMessageId,
    generationId: state.activeGenerationId,
    changes,
    extraNote: String(extraNote ?? '').trim(),
    originalRequest: '',
    createdAt: now,
  }
}

export function buildRevisionText(changeSet) {
  const lines = []
  lines.push('继续完成当前用户任务。')
  lines.push('')
  lines.push('这是一次局部修订，不是整段重写。')
  lines.push('')
  if (changeSet.changes.length > 0) {
    lines.push('用户已明确修改以下决策：')
    lines.push('')
    changeSet.changes.forEach((change, index) => {
      lines.push(`${index + 1}. ${change.title}`)
      lines.push(`   原选择：${change.previousValues.join('、') || '（未指定）'}`)
      lines.push(`   新选择：${change.nextValues.join('、')}`)
      lines.push('')
    })
  }
  if (changeSet.extraNote) {
    lines.push('用户补充了侧栏没有列出的要求：')
    lines.push('')
    lines.push(`> ${changeSet.extraNote}`)
    lines.push('')
  }
  lines.push('执行要求：')
  lines.push('')
  lines.push('- 只修改上述决策直接影响的段落、文件或步骤，不要因为一个选择重写整个回答或项目。')
  lines.push('- 未涉及的段落、文件、功能、风格和已经完成的工作原样保留。')
  lines.push('- 先在现有成果上定位受影响内容，再做最小改动。')
  lines.push('- 输出简短变更说明和实际修改点。')
  lines.push('- 将上述新选择视为用户明确要求。')
  lines.push('- 保留原始任务目标。')
  lines.push('- 保留其他未修改且仍然兼容的要求。')
  lines.push('- 不增加无关功能。')
  lines.push('- 如果任务尚未执行，更新执行计划。')
  lines.push('- 如果任务已经执行，基于当前状态继续修改。')
  lines.push('- 不重复执行已经完成且不受影响的操作。')
  lines.push('- 如存在不可兼容的要求，说明冲突。')
  return lines.join('\n')
}

export { CUSTOM_ID }
