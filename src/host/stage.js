export const STAGE_META = {
  exploratory: {
    label: '探索阶段',
    summary: '用户信息少，优先发现会改变方向的大选择。',
    prompt: '当前处于对话早期（探索阶段）。用户提供的信息通常较少，优先发现会显著改变方向、范围、价值取舍或交付形态的默认选择；替代方案要真正不同，不要用近义词凑数。',
  },
  refining: {
    label: '细化阶段',
    summary: '任务方向已明确，只补仍会影响结果的关键选择。',
    prompt: '当前处于对话中期（细化阶段）。用户目标已较明确，只补仍会实质改变结果、且用户尚未指定的关键选择；不要重复已经确认的决策，不要提出仅影响措辞或实现琐事的卡片。',
  },
  settled: {
    label: '稳定阶段',
    summary: '对话已较成熟，只保留高影响新决策。',
    prompt: '当前处于对话后期（稳定阶段）。用户已经多次明确要求，除非存在高影响、未被用户指定且确实会改变交付结果的新选择，否则允许 decisions 返回空数组。宁缺毋滥。',
  },
}

export function resolveConversationStage({ turnCount = 1, historyCount = 0, revisionCount = 0 } = {}) {
  const turns = Math.max(1, Number(turnCount) || 0)
  const prior = Math.max(0, Number(historyCount) || 0) + Math.max(0, Number(revisionCount) || 0)
  if (turns >= 7 || prior >= 8) return 'settled'
  if (turns >= 3 || prior >= 4) return 'refining'
  return 'exploratory'
}

export function stagePolicy(stage, settings = {}, { decisions = [], pendingRevision = null } = {}) {
  const meta = STAGE_META[stage] || STAGE_META.exploratory
  const baseVisible = Math.max(1, Number(settings.maxVisibleDecisions) || 5)
  const highest = decisions.reduce((max, decision) => {
    const score = Number(decision.personalizedPriority ?? decision.priority) || 0
    return Math.max(max, score)
  }, 0)
  let maxVisible = baseVisible
  let autoOpen = true
  if (stage === 'refining') {
    maxVisible = Math.min(baseVisible, 3)
    autoOpen = Boolean(pendingRevision) || highest >= 88
  } else if (stage === 'settled') {
    maxVisible = Math.min(baseVisible, 2)
    autoOpen = Boolean(pendingRevision) || highest >= 92
  }
  return {
    stage,
    label: meta.label,
    summary: meta.summary,
    prompt: meta.prompt,
    maxVisible,
    autoOpen,
    highestPriority: Math.round(highest * 10) / 10,
  }
}
