/** Heuristic work-phase classification. Plugin inference, never a host fact. */

import { assessTaskIntent } from './taskintent.js'

export const WORK_PHASE_META = Object.freeze({
  explore: {
    label: '需求探索',
    summary: '更像需求讨论或方案设计：优先发现目标用户、价值取舍、产品形态、功能范围等会影响方向的选择。',
  },
  execute: {
    label: '执行阶段',
    summary: '更像在改代码或执行任务：减少普通卡片，只保留会阻塞或改变结果的高影响决策。',
  },
  neutral: {
    label: '一般对话',
    summary: '按对话阶段和决策影响程度决定展示与提醒。',
  },
})

const EXPLORE_PATTERN = /(讨论|方案|设计|规划|需求|产品|定位|策略|思路|调研|分析|研究|小说|剧情|人物|世界观|架构|选型|对比|比较|评估|头脑风暴|PRD|需求文档|requirements|product|design|brainstorm|strategy|roadmap|research|architecture|narrative)/i
const EXECUTE_PATTERN = /(实现|修复|部署|安装|运行|重构|改代码|写代码|提交代码|编译|构建|跑测试|修一下|fix\b|implement|refactor|deploy|install|build\b|debug|patch\b)/i

/**
 * Classify the likely work phase from the user request (and a small slice of
 * visible output). `mode` can force `explore` or `execute`. Unknown text stays
 * `neutral`, preserving the existing conversation-stage behavior.
 */
export function classifyWorkPhase({ userRequest = '', agentOutput = '', mode = 'auto' } = {}) {
  if (mode === 'explore' || mode === 'execute') return mode
  const request = String(userRequest || '').slice(0, 2000)
  if (!request.trim()) return 'neutral'
  const intent = assessTaskIntent({ userRequest: request, agentOutput })
  if (intent.kind === 'execution') return 'execute'
  if (intent.kind === 'exploration' || intent.kind === 'artifact') return 'explore'
  if (intent.kind === 'explanation') return 'neutral'
  const output = String(agentOutput || '').slice(0, 800)
  const exploreHits = (request.match(EXPLORE_PATTERN) || []).length + (output.match(/目标用户|商业模式|产品形态|需求|方案对比/) ? 1 : 0)
  const executeHits = (request.match(EXECUTE_PATTERN) || []).length
  if (executeHits > exploreHits && executeHits > 0) return 'execute'
  if (exploreHits > 0) return 'explore'
  return 'neutral'
}
