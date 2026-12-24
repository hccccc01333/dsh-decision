import { classifyWorkPhase, WORK_PHASE_META } from './workphase.js'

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

export function stagePolicy(stage, settings = {}, { decisions = [], pendingRevision = null, userRequest = '', agentOutput = '' } = {}) {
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
  const workPhase = classifyWorkPhase({
    userRequest,
    agentOutput,
    mode: ['explore', 'execute'].includes(settings.workMode) ? settings.workMode : 'auto',
  })
  const phaseMeta = WORK_PHASE_META[workPhase] || WORK_PHASE_META.neutral
  let prompt = meta.prompt
  let label = meta.label
  if (workPhase === 'explore') {
    maxVisible = Math.min(12, Math.max(maxVisible, Number(settings.exploreMaxVisible) || 8))
    autoOpen = true
    label = phaseMeta.label
    prompt += '\n\n' + phaseMeta.summary + ' 重点发现用户可能尚未想到、但会改变方向的选择：目标用户、商业模式、核心价值、产品形态、功能范围、定位与差异化；每个选择给出真正不同的替代方案与代价。这是需求发现/偏好形成/设计空间探索的推断，不要声称已经验证用户偏好。'
  } else if (workPhase === 'execute') {
    maxVisible = Math.min(maxVisible, Math.max(1, Number(settings.executeMaxVisible) || 1))
    autoOpen = Boolean(pendingRevision) || highest >= 95
    label = phaseMeta.label
    prompt += '\n\n' + phaseMeta.summary + ' 普通实现细节允许返回空数组；只保留会阻塞、造成不可逆后果或明显改变交付结果的高影响选择。工具调用前的高风险动作由实时确认检查点处理。'
  }
  return {
    stage,
    workPhase,
    workPhaseLabel: phaseMeta.label,
    workPhaseSummary: phaseMeta.summary,
    label,
    summary: meta.summary,
    prompt,
    maxVisible,
    autoOpen,
    highestPriority: Math.round(highest * 10) / 10,
  }
}
