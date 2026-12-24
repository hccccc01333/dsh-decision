import { randomUUID } from 'node:crypto'
import fs from 'node:fs'
import nodePath from 'node:path'
import { DEFAULT_SETTINGS, normalizeSettings, SETTINGS_ALLOWLIST } from './config.js'
import { DecisionStore } from './store.js'
import { appendAudit, auditSummary } from './audit.js'
import { evaluatePolicy, loadPolicy, parsePolicy, POLICY_FILENAMES } from './policy.js'
import { evaluateToolPolicy, toPreToolDecision } from './gate.js'
import { PREVIEW_SYSTEM, buildPreviewUser, parsePreviewResult } from './preview.js'
import { evaluateIntervention } from './intervention.js'
import { buildDecisionGraph, graphSummary, localReplan } from './graph.js'
import { findDecisionDrift, findToolDrift, mergeFindings } from './drift.js'
import {
  chosenLabels,
  memoryEntryForChoice,
  memoryEntryFromDecision,
  memoryForWorkspace,
  mergeMemory,
} from './memory.js'
import { BRIEF_SOURCE_KIND, buildDecisionBrief, createBriefMessage } from './brief.js'
import {
  buildCheckpointChoices,
  buildCheckpointPrompt,
  checkpointCategory,
  checkpointChoiceToDecision,
  findRelatedDecision,
} from './checkpoint.js'
import { assessTaskIntent, filterWorthyDecisions, normalizeModelTaskIntent, publicTaskIntent } from './taskintent.js'
import { callObserverModel, runObserver } from './observer.js'
import { buildChangeSet, buildRevisionText } from './revision.js'
import { isUserConfirmed } from './deduplicate.js'
import { addUsage, estimateCostUsd, normalizeUsage } from './budget.js'
import {
  buildPlanExtractionPrompt,
  createPlanSegment,
  extractTodos,
  mergeObserverSegments,
} from './plan.js'
import { createAdaptiveStreamTracker } from './stream.js'
import { resolveConversationStage, stagePolicy } from './stage.js'
import {
  normalizePreferences,
  personalizeDecisions,
  preferenceSummary,
  recordPreferenceEdits,
} from './preferences.js'

export const name = 'dsh-decision'
export const inject = ['llm', 'sessions', 'agents']

const ROUTE_PREFIX = '/api/decision'

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    },
  })
}

function extractText(content) {
  if (!Array.isArray(content)) return ''
  return content
    .filter(block => block && block.type === 'text' && typeof block.text === 'string')
    .map(block => block.text)
    .join('')
}

function clipText(value, max) {
  const source = String(value ?? '').trim()
  return source.length > max ? `${source.slice(0, max)}…` : source
}

const AUDIT_TITLE_MAX = 120
const AUDIT_QUOTE_MAX = 240
const AUDIT_REASON_MAX = 240

function addAuditEntry(state, entry) {
  state.audit = appendAudit(state, entry).audit
  return state.audit
}

function publicState(state, settings, preferences) {
  const prefs = normalizePreferences(preferences)
  const audit = Array.isArray(state.audit) ? state.audit : []
  const stage = resolveConversationStage({
    turnCount: state.turnCount,
    historyCount: state.history?.length,
    revisionCount: state.revisionHistory?.length,
  })
  const policy = stagePolicy(stage, settings, {
    decisions: state.decisions,
    pendingRevision: state.pendingRevision,
    userRequest: state.lastUserRequest || '',
  })
  return {
    sessionId: state.sessionId,
    activeMessageId: state.activeMessageId,
    activeGenerationId: state.activeGenerationId,
    status: settings.enabled === false ? 'disabled' : state.status,
    decisions: state.decisions,
    history: state.history.slice(-30),
    revisionHistory: state.revisionHistory.slice(-10),
    audit: audit.slice(-50),
    auditSummary: auditSummary(state),
    preview: state.preview || null,
    checkpoint: state.checkpoint || null,
    taskIntent: state.taskIntent || null,
    decisionsFresh: state.decisionsFresh !== false,
    decisionsProvisional: state.decisionsProvisional === true,
    decisionsGenerationId: state.decisionsGenerationId || '',
    policy: state.policy || null,
    graph: state.graph || null,
    graphSummary: state.graph ? graphSummary(state.graph) : null,
    drift: Array.isArray(state.drift) ? state.drift.slice(-50) : [],
    pendingRevision: state.pendingRevision
      ? {
          submittedAt: state.pendingRevision.submittedAt,
          baseGenerationId: state.pendingRevision.baseGenerationId,
          changeCount: state.pendingRevision.changes?.length ?? 0,
          extraNote: state.pendingRevision.extraNote || '',
        }
      : null,
    analysis: state.analysis,
    usage: state.usage,
    budget: {
      analysisMode: settings.analysisMode,
      maxCallsPerResponse: settings.maxCallsPerResponse,
      callsThisTurn: state.analysis?.callsThisTurn || 0,
      budgetUsd: settings.budgetUsd,
      budgetTokens: settings.budgetTokens,
    },
    stage,
    stagePolicy: policy,
    turnCount: state.turnCount || 0,
    maxVisible: policy.maxVisible,
    personalization: {
      summary: preferenceSummary(prefs),
      totalEdits: prefs.totalEdits,
      totalApplications: prefs.totalApplications,
    },
    updatedAt: state.updatedAt,
  }
}

function collectTurnData(session, wantedTurn) {
  const events = session.snapshotEvents()
  let startIndex = 0
  let turn = wantedTurn
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const event = events[index]
    if (event?.type === 'turn/start' && (turn === undefined || event.data?.turn === turn)) {
      startIndex = index
      turn = event.data?.turn
      break
    }
  }
  let userRequest = ''
  const segments = []
  let lastSeq = 0
  let planSegment = null
  for (let index = startIndex; index < events.length; index += 1) {
    const event = events[index]
    if (!event) continue
    if (event.surfaceOp === 'replace') continue
    if (event.type === 'user/message' && event.data?.source?.kind === 'user') {
      userRequest = extractText(event.data.content)
    } else if (event.type === 'todo/write') {
      const segment = createPlanSegment({ seq: event.seq, todos: extractTodos(event) })
      if (segment) planSegment = segment
    } else if (event.type === 'assistant/message') {
      if (turn !== undefined && event.data?.turn !== turn) continue
      const value = extractText(event.data?.message?.content)
      if (value.trim()) {
        segments.push({ messageId: String(event.data.message.id), text: value })
        lastSeq = event.seq
      }
    }
  }
  const merged = mergeObserverSegments(segments, planSegment)
  return {
    turn,
    generationId: `${turn ?? 'turn'}:${lastSeq}`,
    messageId: segments.at(-1)?.messageId || planSegment?.messageId || '',
    userRequest,
    segments: merged.segments,
    agentOutput: merged.agentOutput,
    source: planSegment && segments.length === 0 ? 'plan' : 'manual',
  }
}

function historyBefore(session, currentMessageId, limit) {
  try {
    const messages = session.deriveMessages()
    const currentIndex = messages.findIndex(message => String(message?.id) === String(currentMessageId))
    const before = currentIndex === -1 ? messages : messages.slice(0, currentIndex)
    return before
      .filter(message => message.role === 'user' || message.role === 'assistant')
      .map(message => ({ role: message.role, text: extractText(message.content) }))
      .filter(message => message.text.trim())
      .slice(-Math.max(0, limit))
  } catch {
    return []
  }
}

function pendingFromState(state) {
  return (state.pendingRevision?.changes || []).map(change => ({
    decisionId: change.decisionId,
    title: change.title,
    previousValues: change.previousValues,
    nextValues: change.nextValues,
  }))
}

function memorySelectedLabels(decision) {
  const chosen = chosenLabels(decision)
  if (chosen.length) return chosen
  const options = Array.isArray(decision?.options) ? decision.options : []
  const defaultIds = Array.isArray(decision?.defaultOptionIds) && decision.defaultOptionIds.length
    ? decision.defaultOptionIds
    : options.filter(option => option?.isDefault).map(option => option.id)
  return defaultIds
    .map(id => options.find(option => option.id === id)?.label)
    .filter(label => typeof label === 'string' && label.trim())
    .map(label => label.trim())
}

/**
 * Host half: observes real session events, calls the configured auxiliary
 * model, persists only decision state, and turns approved panel edits into a
 * normal user-role follow-up for the live Agent.
 */
export function apply(ctx, rawConfig = {}) {
  const store = new DecisionStore(rawConfig)
  store.setRuntimeConfig(rawConfig || {})
  store.loadSettings()
  const states = new Map()
  const runtimes = new Map()
  const timers = new Map()
  let preferences = normalizePreferences(store.loadPreferences())
  let disposed = false

  const ensureRuntime = sessionId => {
    let runtime = runtimes.get(sessionId)
    if (!runtime) {
      runtime = {
        turn: undefined,
        segments: [],
        userRequest: '',
        latestMessageId: '',
        latestSeq: 0,
        planSegment: null,
        callsThisTurn: 0,
        queuedSnapshot: null,
        stream: createAdaptiveStreamTracker({
          minNewCharacters: store.settings.minNewCharacters,
          maxCallsPerResponse: store.settings.maxCallsPerResponse,
        }),
        abort: null,
        runToken: 0,
        busy: false,
        requested: false,
        manual: false,
        previewAbort: null,
        previewToken: 0,
        checkpoints: new Map(),
        analysisPromise: null,
        toolCalls: new Map(),
        toolResults: [],
      }
      runtimes.set(sessionId, runtime)
    }
    return runtime
  }

  const getState = sessionId => {
    let state = states.get(sessionId)
    if (!state) {
      state = store.loadSession(sessionId)
      states.set(sessionId, state)
    }
    return state
  }

  const saveState = state => {
    const saved = store.saveSession(state)
    states.set(state.sessionId, saved)
    return saved
  }

  const clearTimer = sessionId => {
    const timer = timers.get(sessionId)
    if (timer) clearTimeout(timer)
    timers.delete(sessionId)
  }

  const resolveRoute = (sessionId, override) => {
    const settings = store.settings
    const header = ctx.sessions.get(sessionId)?.requestHeader?.()
    return {
      provider: override?.provider || settings.provider || header?.config?.provider || '',
      model: override?.model || settings.model || header?.config?.model || '',
    }
  }

  const markVerified = (state, verifications, toolEvidence = null) => {
    if (!state.pendingRevision || !Array.isArray(verifications)) return
    const pendingIds = new Set((state.pendingRevision.changes || []).map(change => change.decisionId))
    const toolResults = Array.isArray(toolEvidence?.toolResults) ? toolEvidence.toolResults : []
    const failedTools = toolResults.filter(item => item && item.ok === false)
    const successfulTools = toolResults.filter(item => item && item.ok !== false)
    const changedPaths = [...new Set(toolResults.flatMap(item => Array.isArray(item?.changedPaths) ? item.changedPaths : []))]
      .filter(value => typeof value === 'string' && value)
      .slice(0, 20)
    const evidence = {
      basis: changedPaths.length > 0 ? 'visible_output+fs_diff' : toolResults.length > 0 ? 'visible_output+tools' : 'visible_output_only',
      toolCalls: toolResults.length,
      successfulTools: successfulTools.length,
      failedTools: failedTools.length,
      changedPaths,
    }
    for (const decision of [...state.decisions]) {
      if (!pendingIds.has(decision.id)) continue
      const verification = verifications.find(item => item.decisionId === decision.id)
      if (!verification) continue
      decision.updatedAt = Date.now()
      decision.verificationEvidence = evidence
      if (verification.fulfilled === true && failedTools.length > 0 && successfulTools.length === 0) {
        decision.status = 'not_followed'
        decision.verificationReason = `${String(verification.reason ?? '')}（本轮只有失败的工具调用，不能仅凭回答文字视为已落实）`
        addAuditEntry(state, {
          event: 'decision.not_followed',
          status: 'not_followed',
          decisionId: decision.id,
          title: clipText(decision.title, AUDIT_TITLE_MAX),
          reason: clipText(decision.verificationReason, AUDIT_REASON_MAX),
          verificationBasis: evidence.basis,
          failedTools: evidence.failedTools,
          timestamp: decision.updatedAt,
        })
      } else if (verification.fulfilled === true) {
        decision.status = 'verified'
        decision.verificationReason = String(verification.reason ?? '')
        state.history.push(decision)
        state.decisions = state.decisions.filter(item => item.id !== decision.id)
        addAuditEntry(state, {
          event: 'decision.verified',
          status: 'verified',
          decisionId: decision.id,
          title: clipText(decision.title, AUDIT_TITLE_MAX),
          reason: clipText(verification.reason, AUDIT_REASON_MAX),
          verificationBasis: evidence.basis,
          toolCalls: evidence.toolCalls,
          failedTools: evidence.failedTools,
          changedPathsCount: evidence.changedPaths.length,
          timestamp: decision.updatedAt,
        })
      } else if (verification.fulfilled === false) {
        decision.status = 'not_followed'
        decision.verificationReason = String(verification.reason ?? '')
        addAuditEntry(state, {
          event: 'decision.not_followed',
          status: 'not_followed',
          decisionId: decision.id,
          title: clipText(decision.title, AUDIT_TITLE_MAX),
          reason: clipText(verification.reason, AUDIT_REASON_MAX),
          timestamp: decision.updatedAt,
        })
      } else {
        decision.status = 'applied'
        decision.verificationReason = String(verification.reason ?? '')
        addAuditEntry(state, {
          event: 'decision.applied',
          status: 'applied',
          pending: true,
          decisionId: decision.id,
          title: clipText(decision.title, AUDIT_TITLE_MAX),
          reason: clipText(verification.reason, AUDIT_REASON_MAX),
          timestamp: decision.updatedAt,
        })
      }
    }
    state.pendingRevision = null
  }

  const confirmedFromState = state => state.history
    .filter(isUserConfirmed)
    .slice(-8)
    .map(decision => ({
      title: decision.title,
      values: decision.selectedOptionIds
        ?.map(id => decision.options?.find(option => option.id === id)?.label)
        .filter(Boolean) || [],
    }))

  const runtimeSnapshot = runtime => {
    const merged = mergeObserverSegments(runtime.segments, runtime.planSegment)
    return {
      turn: runtime.turn,
      generationId: `${runtime.turn ?? 'turn'}:${runtime.latestSeq}`,
      messageId: runtime.latestMessageId || runtime.planSegment?.messageId || '',
      userRequest: runtime.userRequest,
      segments: merged.segments,
      agentOutput: merged.agentOutput,
      provisional: false,
      source: 'completion',
      toolEvidence: {
        toolCalls: [...(runtime.toolCalls?.values?.() || [])].map(item => ({ callId: item.callId, name: item.name })),
        toolResults: Array.isArray(runtime.toolResults) ? runtime.toolResults : [],
      },
    }
  }

  const budgetStatus = state => {
    const normalized = normalizeUsage(state.usage)
    const rawTotalTokens = Number(state.usage?.totalTokens)
    const totalTokens = Number.isFinite(rawTotalTokens) && rawTotalTokens >= 0
      ? rawTotalTokens
      : normalized.totalTokens
    const usage = { ...normalized, totalTokens }
    const costUsd = estimateCostUsd(usage, store.settings)
    const budgetUsd = store.settings.budgetUsd
    const budgetTokens = store.settings.budgetTokens
    const costExceeded = budgetUsd > 0 && costUsd >= budgetUsd
    const tokensExceeded = budgetTokens > 0 && usage.totalTokens >= budgetTokens
    return {
      exceeded: costExceeded || tokensExceeded,
      costExceeded,
      tokensExceeded,
      costUsd,
      usage,
      budgetUsd,
      budgetTokens,
    }
  }

  const analyzeOnce = async (session, runtime, { manual = false, snapshot = null } = {}) => {
    const sessionId = String(session.id)
    const state = getState(sessionId)
    const data = snapshot || runtimeSnapshot(runtime)
    const source = manual ? 'manual' : (data.source || 'completion')
    const provisional = data.provisional === true
    const budget = budgetStatus(state)
    if (budget.exceeded) {
      const now = Date.now()
      const usage = { ...budget.usage, costUsd: budget.costUsd }
      state.usage = usage
      state.status = 'budget_blocked'
      state.analysis = {
        ...state.analysis,
        generationId: data.generationId,
        messageId: data.messageId,
        completedAt: now,
        model: state.analysis?.model || '',
        source,
        provisional,
        callsThisTurn: runtime.callsThisTurn,
        inputTokens: 0,
        outputTokens: 0,
        costUsd: budget.costUsd,
        dropped: 0,
        error: 'BUDGET_EXCEEDED',
        code: 'BUDGET_EXCEEDED',
        budgetUsd: budget.budgetUsd,
        budgetTokens: budget.budgetTokens,
      }
      addAuditEntry(state, {
        event: 'analysis.blocked',
        status: 'blocked',
        reason: 'BUDGET_EXCEEDED',
        budgetUsd: budget.budgetUsd,
        budgetTokens: budget.budgetTokens,
        usage,
        source,
        generationId: data.generationId,
        messageId: data.messageId,
        timestamp: now,
      })
      return saveState(state)
    }
    const output = String(data.agentOutput || '').trim()
    if (output.length < 20) {
      state.decisionsFresh = true
      state.decisionsProvisional = false
      state.decisionsGenerationId = String(data.generationId || '')
      state.decisionsMessageId = String(data.messageId || '')
      state.decisionsTurn = runtime.turn ?? state.turnCount
      if (!state.pendingRevision) {
        state.decisions = []
        if (!['budget_blocked', 'applying', 'applied'].includes(state.status)) state.status = 'completed'
      }
      return saveState(state)
    }
    const maxCalls = store.settings.maxCallsPerResponse
    if (!manual && source === 'completion' && runtime.callsThisTurn >= maxCalls) return state
    if (!manual && (source === 'stream' || source === 'plan')) {
      // Leave one call in the per-response budget for the final persisted output.
      if (runtime.callsThisTurn >= Math.max(1, maxCalls - 1)) return state
    }
    const route = resolveRoute(sessionId)
    if (!route.provider || !route.model) {
      state.status = 'error'
      state.analysis = {
        ...state.analysis,
        generationId: data.generationId,
        messageId: data.messageId,
        completedAt: Date.now(),
        error: 'NO_MODEL',
      }
      return saveState(state)
    }
    runtime.abort?.abort()
    const controller = new AbortController()
    runtime.abort = controller
    const token = ++runtime.runToken
    const timeout = setTimeout(() => controller.abort(), store.settings.requestTimeoutMs)
    state.activeGenerationId = data.generationId
    state.activeMessageId = data.messageId || state.activeMessageId
    if (data.userRequest && !data.userRequest.startsWith('继续完成当前用户任务。')) {
      state.lastUserRequest = data.userRequest
    }
    if (!manual) runtime.callsThisTurn += 1
    state.status = 'analyzing'
    state.analysis = {
      generationId: data.generationId,
      messageId: data.messageId,
      startedAt: Date.now(),
      completedAt: 0,
      model: `${route.provider}/${route.model}`,
      source,
      provisional,
      callsThisTurn: runtime.callsThisTurn,
      inputTokens: 0,
      outputTokens: 0,
      costUsd: 0,
      dropped: 0,
      error: '',
    }
    saveState(state)
    try {
      const userRequest = data.userRequest || state.lastUserRequest || ''
      const stage = resolveConversationStage({
        turnCount: state.turnCount,
        historyCount: state.history?.length,
        revisionCount: state.revisionHistory?.length,
      })
      const stageInfo = stagePolicy(stage, store.settings, {
        decisions: state.decisions,
        pendingRevision: state.pendingRevision,
        userRequest,
        agentOutput: output,
      })
      const history = historyBefore(
        session,
        data.historyAnchorMessageId || runtime.latestMessageId || data.messageId,
        store.settings.contextMessages,
      )
      const prompt = data.planOnly
        ? buildPlanExtractionPrompt({
            userRequest,
            history,
            confirmed: confirmedFromState(state),
            existing: state.decisions,
            planText: output,
          })
        : null
      const result = await runObserver({
        llm: ctx.llm,
        provider: route.provider,
        model: route.model,
        signal: controller.signal,
        prompt,
        input: {
          sessionId,
          messageId: data.messageId,
          generationId: data.generationId,
          userRequest,
          history,
          agentOutput: output,
          segments: data.segments,
          stage: stageInfo,
        },
        existing: state.decisions,
        confirmed: confirmedFromState(state),
        pending: data.planOnly ? [] : pendingFromState(state),
      })
      if (disposed || runtime.runToken !== token || controller.signal.aborted) return state
      const previousIds = new Set(state.decisions.map(decision => decision.id))
      const now = Date.now()
      const workspaceDir = session?.header?.cwd || ''
      let policyInfo = { policy: null, path: null, error: null }
      if (workspaceDir) {
        try {
          policyInfo = loadPolicy(workspaceDir)
        } catch (error) {
          policyInfo = { policy: null, path: null, error: error?.message || String(error) }
        }
      }
      state.policy = {
        policyId: policyInfo.policy?.id || null,
        path: policyInfo.path || null,
        error: policyInfo.error || null,
        loadedAt: now,
      }
      const taskIntent = result.taskIntent && typeof result.taskIntent === 'object'
        ? result.taskIntent
        : normalizeModelTaskIntent(null, { userRequest, agentOutput: output })
      const worthyDecisions = filterWorthyDecisions(result.decisions, { taskIntent, userRequest })
      state.taskIntent = publicTaskIntent(taskIntent)
      state.decisions = personalizeDecisions(worthyDecisions, preferences)
        .slice(0, store.settings.maxTotalDecisions)
      for (const decision of state.decisions) {
        const evaluation = evaluatePolicy(decision, policyInfo.policy)
        decision.policyAction = evaluation.action
        decision.policyReasons = evaluation.reasons
        decision.policyId = evaluation.policyId
        decision.intervention = evaluateIntervention(decision, store.settings)
      }
      state.graph = buildDecisionGraph({
        decisions: state.decisions,
        history: state.history,
        policy: policyInfo.policy,
        userRequest: data.userRequest || state.lastUserRequest || '',
        now,
      })
      if (state.graph.conflicts.length) {
        const changedIds = [...new Set(state.graph.conflicts.flatMap(conflict => [conflict.a, conflict.b]))]
        state.graph.replan = localReplan(state.graph, changedIds)
      }
      for (const decision of state.decisions) {
        if (previousIds.has(decision.id)) continue
        addAuditEntry(state, {
          event: 'decision.detected',
          status: 'detected',
          decisionId: decision.id,
          title: clipText(decision.title, AUDIT_TITLE_MAX),
          evidence: {
            quote: clipText(decision.evidence?.quote, AUDIT_QUOTE_MAX),
            messageId: String(decision.evidence?.messageId || decision.messageId || data.messageId || ''),
            generationId: String(decision.evidence?.generationId || decision.generationId || data.generationId || ''),
          },
          priority: decision.priority,
          policyAction: decision.policyAction,
          timestamp: now,
        })
        if (policyInfo.policy && decision.policyAction !== 'allow') {
          addAuditEntry(state, {
            event: 'policy.evaluated',
            status: decision.policyAction,
            decisionId: decision.id,
            title: clipText(decision.title, AUDIT_TITLE_MAX),
            policyId: decision.policyId,
            reasons: Array.isArray(decision.policyReasons) ? decision.policyReasons : [],
            timestamp: now,
          })
        }
      }
      if (!provisional && !data.planOnly) markVerified(state, result.verifications, data.toolEvidence)
      if (!provisional && !data.planOnly) {
        const driftFindings = findDecisionDrift({
          decisions: state.decisions,
          history: state.history,
          policy: policyInfo.policy,
        }, now)
        const knownKeys = new Set((state.drift || []).map(item => item.key || item.id))
        state.drift = mergeFindings(state.drift || [], driftFindings, 50)
        for (const drift of driftFindings) {
          if (knownKeys.has(drift.key)) continue
          addAuditEntry(state, {
            event: 'drift.detected',
            status: 'detected',
            driftKind: drift.kind,
            severity: drift.severity,
            title: clipText(drift.title, AUDIT_TITLE_MAX),
            decisionId: drift.decisionId || undefined,
            toolName: drift.toolName || undefined,
            timestamp: now,
          })
        }
        const memoryEntries = []
        for (const decision of state.history) {
          if (decision.status !== 'verified' || decision.memoryPromoted === true) continue
          const entry = memoryEntryFromDecision(decision, { workspace: workspaceDir || 'global', now })
          if (!entry) continue
          memoryEntries.push(entry)
          decision.memoryPromoted = true
        }
        if (memoryEntries.length) {
          saveState(state)
          store.saveMemory(mergeMemory(store.loadMemory(), memoryEntries, { limit: 500 }))
        }
      }
      const callUsage = { ...normalizeUsage(result.usage), calls: 1 }
      state.usage = addUsage(state.usage, callUsage)
      const costUsd = estimateCostUsd(state.usage, store.settings)
      state.usage.costUsd = costUsd
      state.status = provisional ? 'analyzing' : 'completed'
      state.decisionsFresh = true
      state.decisionsProvisional = provisional === true
      state.decisionsGenerationId = String(data.generationId || '')
      state.decisionsMessageId = String(data.messageId || '')
      state.decisionsTurn = runtime.turn ?? state.turnCount
      state.analysis = {
        ...state.analysis,
        completedAt: now,
        dropped: result.dropped,
        inputTokens: callUsage.inputTokens,
        outputTokens: callUsage.outputTokens,
        costUsd,
        error: '',
      }
      addAuditEntry(state, {
        event: 'analysis.completed',
        status: provisional ? 'provisional' : 'completed',
        model: clipText(state.analysis.model, AUDIT_TITLE_MAX),
        dropped: result.dropped,
        tokens: callUsage.totalTokens,
        inputTokens: callUsage.inputTokens,
        outputTokens: callUsage.outputTokens,
        costUsd,
        source,
        provisional,
        generationId: data.generationId,
        messageId: data.messageId,
        timestamp: now,
      })
      return saveState(state)
    } catch (error) {
      if (controller.signal.aborted || runtime.runToken !== token) return state
      state.status = 'error'
      state.analysis = {
        ...state.analysis,
        completedAt: Date.now(),
        error: error?.message || String(error),
      }
      return saveState(state)
    } finally {
      clearTimeout(timeout)
      if (runtime.abort === controller) runtime.abort = null
    }
  }

  const runPreview = async (session, runtime) => {
    if (disposed || !store.settings.enabled || !store.settings.previewEnabled) return
    const sessionId = String(session.id)
    const state = getState(sessionId)
    const budget = budgetStatus(state)
    if (budget.exceeded) return
    const route = resolveRoute(sessionId)
    if (!route.provider || !route.model) return
    const userRequest = runtime.userRequest || state.lastUserRequest || ''
    if (userRequest.trim().length < 4) return
    runtime.previewAbort?.abort()
    const controller = new AbortController()
    runtime.previewAbort = controller
    const token = ++runtime.previewToken
    const timeout = setTimeout(() => controller.abort(), store.settings.requestTimeoutMs)
    const generationId = `preview:${runtime.turn ?? 'turn'}:${runtime.latestSeq ?? 0}`
    state.preview = {
      generationId,
      messageId: runtime.latestMessageId || '',
      status: 'analyzing',
      model: `${route.provider}/${route.model}`,
      startedAt: Date.now(),
      completedAt: 0,
      decisions: [],
      taskIntent: null,
      error: '',
    }
    saveState(state)
    try {
      const history = historyBefore(session, runtime.latestMessageId, store.settings.contextMessages)
      const stage = resolveConversationStage({
        turnCount: state.turnCount,
        historyCount: state.history?.length,
        revisionCount: state.revisionHistory?.length,
      })
      const stageInfo = stagePolicy(stage, store.settings, {
        decisions: state.decisions,
        pendingRevision: state.pendingRevision,
        userRequest,
      })
      const response = await callObserverModel({
        llm: ctx.llm,
        provider: route.provider,
        model: route.model,
        system: PREVIEW_SYSTEM,
        user: buildPreviewUser({
          userRequest,
          history,
          confirmed: confirmedFromState(state),
          existing: state.decisions,
          stage: stageInfo,
        }),
        signal: controller.signal,
        maxTokens: 2500,
      })
      if (disposed || runtime.previewToken !== token || controller.signal.aborted) return
      const parsedPreview = parsePreviewResult(response.text, { limit: 6, userRequest })
      const previewTaskIntent = parsedPreview.taskIntent
      const decisions = filterWorthyDecisions(parsedPreview.decisions, {
        taskIntent: previewTaskIntent,
        userRequest,
      })
      const workspaceDir = session?.header?.cwd || ''
      let policyInfo = { policy: null, path: null, error: null }
      if (workspaceDir) {
        try {
          policyInfo = loadPolicy(workspaceDir)
        } catch {
          policyInfo = { policy: null, path: null, error: null }
        }
      }
      for (const preview of decisions) {
        const evaluation = evaluatePolicy({ ...preview, policyAction: 'allow' }, policyInfo.policy)
        preview.policyAction = evaluation.action
        preview.policyReasons = evaluation.reasons
        preview.policyId = evaluation.policyId
        preview.intervention = evaluateIntervention(preview, store.settings)
      }
      const callUsage = { ...normalizeUsage(response.usage), calls: 1 }
      state.usage = addUsage(state.usage, callUsage)
      state.usage.costUsd = estimateCostUsd(state.usage, store.settings)
      state.preview = {
        ...state.preview,
        status: 'completed',
        completedAt: Date.now(),
        decisions,
        taskIntent: publicTaskIntent(previewTaskIntent),
        error: '',
      }
      addAuditEntry(state, {
        event: 'preview.created',
        status: 'completed',
        generationId,
        count: decisions.length,
        titles: decisions.slice(0, 6).map(item => clipText(item.title, AUDIT_TITLE_MAX)),
        timestamp: Date.now(),
      })
      return saveState(state)
    } catch (error) {
      if (controller.signal.aborted || runtime.previewToken !== token) return state
      state.preview = {
        ...state.preview,
        status: 'error',
        completedAt: Date.now(),
        error: error?.message || String(error),
      }
      return saveState(state)
    } finally {
      clearTimeout(timeout)
      if (runtime.previewAbort === controller) runtime.previewAbort = null
    }
  }

  const runPreflight = async (session, userRequest) => {
    const sessionId = String(session.id)
    const state = getState(sessionId)
    const taskIntent = assessTaskIntent({ userRequest })
    if (!taskIntent.actionable) {
      addAuditEntry(state, {
        event: 'preflight.skipped',
        status: 'unactionable',
        reason: taskIntent.reason,
        timestamp: Date.now(),
      })
      saveState(state)
      return { decisions: [], taskIntent }
    }
    const budget = budgetStatus(state)
    if (budget.exceeded) {
      throw Object.assign(new Error('已达到费用或 Token 预算，无法执行发送前预检。'), { code: 'BUDGET_EXCEEDED' })
    }
    const route = resolveRoute(sessionId)
    if (!route.provider || !route.model) {
      throw Object.assign(new Error('没有可用的模型路由，无法执行发送前预检。'), { code: 'NO_MODEL' })
    }
    const history = historyBefore(session, runtimeSnapshot(ensureRuntime(sessionId)).latestMessageId, store.settings.contextMessages)
    const stage = resolveConversationStage({
      turnCount: state.turnCount,
      historyCount: state.history?.length,
      revisionCount: state.revisionHistory?.length,
    })
    const stageInfo = stagePolicy(stage, store.settings, {
      decisions: state.decisions,
      pendingRevision: state.pendingRevision,
      userRequest,
    })
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), store.settings.requestTimeoutMs)
    try {
      const response = await callObserverModel({
        llm: ctx.llm,
        provider: route.provider,
        model: route.model,
        system: PREVIEW_SYSTEM,
        user: buildPreviewUser({
          userRequest,
          history,
          confirmed: confirmedFromState(state),
          existing: state.decisions,
          stage: stageInfo,
        }),
        signal: controller.signal,
        maxTokens: 2500,
      })
      const parsedPreview = parsePreviewResult(response.text, { limit: 6, userRequest })
      const modelTaskIntent = parsedPreview.taskIntent
      const decisions = filterWorthyDecisions(parsedPreview.decisions, {
        taskIntent: modelTaskIntent,
        userRequest,
      })
      const workspaceDir = session?.header?.cwd || ''
      let policyInfo = { policy: null }
      if (workspaceDir) {
        try {
          policyInfo = loadPolicy(workspaceDir)
        } catch {
          policyInfo = { policy: null }
        }
      }
      for (const preview of decisions) {
        const evaluation = evaluatePolicy({ ...preview, policyAction: 'allow' }, policyInfo.policy)
        preview.policyAction = evaluation.action
        preview.policyReasons = evaluation.reasons
        preview.policyId = evaluation.policyId
        preview.intervention = evaluateIntervention(preview, store.settings)
      }
      const callUsage = { ...normalizeUsage(response.usage), calls: 1 }
      state.usage = addUsage(state.usage, callUsage)
      state.usage.costUsd = estimateCostUsd(state.usage, store.settings)
      addAuditEntry(state, {
        event: 'preflight.created',
        status: 'completed',
        count: decisions.length,
        model: `${route.provider}/${route.model}`,
        timestamp: Date.now(),
      })
      saveState(state)
      return { decisions, taskIntent: modelTaskIntent }
    } finally {
      clearTimeout(timeout)
    }
  }

  const kick = async (session, runtime, options = {}) => {
    if (runtime.busy) {
      runtime.requested = true
      runtime.manual = runtime.manual || options.manual === true
      if (options.snapshot) runtime.queuedSnapshot = options.snapshot
      return
    }
    runtime.busy = true
    runtime.manual = options.manual === true
    runtime.queuedSnapshot = options.snapshot || null
    try {
      do {
        runtime.requested = false
        const manual = runtime.manual
        runtime.manual = false
        const snapshot = runtime.queuedSnapshot
        runtime.queuedSnapshot = null
        runtime.analysisPromise = analyzeOnce(session, runtime, { manual, snapshot })
        try {
          await runtime.analysisPromise
        } finally {
          runtime.analysisPromise = null
        }
      } while (runtime.requested && !disposed)
    } finally {
      runtime.busy = false
    }
  }

  const scheduleAutomatic = (session, runtime, snapshot = null, onFire = null) => {
    const sessionId = String(session.id)
    clearTimer(sessionId)
    const state = getState(sessionId)
    if (budgetStatus(state).exceeded && state.status === 'budget_blocked') {
      if (onFire) onFire()
      return
    }
    const delay = Math.max(0, store.settings.debounceMs)
    const timer = setTimeout(() => {
      timers.delete(sessionId)
      if (disposed || !store.settings.enabled) return
      if (onFire) onFire()
      void kick(session, runtime, { manual: false, snapshot })
    }, delay)
    timers.set(sessionId, timer)
  }

  ctx.on('session/event', (session, event) => {
    const sessionId = String(session.id)
    const runtime = ensureRuntime(sessionId)
    if (event.type === 'turn/start') {
      runtime.abort?.abort()
      runtime.previewAbort?.abort()
      runtime.previewAbort = null
      runtime.previewToken += 1
      runtime.runToken += 1
      runtime.turn = event.data?.turn
      runtime.segments = []
      runtime.planSegment = null
      runtime.userRequest = ''
      runtime.latestMessageId = ''
      runtime.latestSeq = event.seq
      runtime.callsThisTurn = 0
      runtime.toolCalls = new Map()
      runtime.toolResults = []
      runtime.requested = false
      runtime.manual = false
      runtime.queuedSnapshot = null
      runtime.stream.resetCallsForTurn()
      clearTimer(sessionId)
      const previewState = getState(sessionId)
      if (previewState.preview) {
        previewState.preview = null
        saveState(previewState)
      }
      const turnNumber = Number(event.data?.turn)
      if (Number.isFinite(turnNumber) && turnNumber > 0) {
        const state = getState(sessionId)
        if (turnNumber > (state.turnCount || 0)) {
          state.turnCount = turnNumber
        }
        state.decisionsFresh = false
        state.decisionsProvisional = false
        state.decisionsTurn = turnNumber
        if (!state.pendingRevision && !['applying', 'applied', 'budget_blocked'].includes(state.status)) state.status = 'idle'
        saveState(state)
      }
      return
    }
    if (event.type === 'tool/call') {
      const callId = String(event.data?.callId || '')
      if (callId) {
        runtime.toolCalls.set(callId, {
          callId,
          name: String(event.data?.name || ''),
          arguments: String(event.data?.arguments || ''),
          turn: event.data?.turn,
          step: event.data?.step,
        })
      }
      const workspaceDir = session?.header?.cwd || ''
      if (!workspaceDir || !store.settings.enabled) return
      let policyInfo
      try {
        policyInfo = loadPolicy(workspaceDir)
      } catch {
        return
      }
      if (!policyInfo.policy) return
      const state = getState(sessionId)
      const now = Date.now()
      const findings = findToolDrift({
        name: event.data?.name,
        arguments: event.data?.arguments,
        seq: event.seq,
        turn: event.data?.turn,
      }, policyInfo.policy, { workspaceDir, now })
      if (!findings.length) return
      const knownKeys = new Set((state.drift || []).map(item => item.key || item.id))
      state.drift = mergeFindings(state.drift || [], findings, 50)
      for (const drift of findings) {
        if (knownKeys.has(drift.key)) continue
        addAuditEntry(state, {
          event: 'drift.detected',
          status: 'detected',
          driftKind: drift.kind,
          severity: drift.severity,
          title: clipText(drift.title, AUDIT_TITLE_MAX),
          toolName: drift.toolName || clipText(event.data?.name, 80),
          timestamp: now,
        })
      }
      saveState(state)
      return
    }
    if (event.type === 'tool/result') {
      const message = event.data?.message
      const callId = String(message?.toolCallId || '')
      const meta = event.data?.meta
      const changedPaths = []
      if (meta && typeof meta === 'object') {
        if (Array.isArray(meta.diffs)) {
          for (const diff of meta.diffs) {
            if (diff && typeof diff.path === 'string' && diff.path) changedPaths.push(diff.path)
          }
        }
        if (typeof meta.path === 'string' && meta.path) changedPaths.push(meta.path)
      }
      runtime.toolResults.push({
        callId,
        name: runtime.toolCalls.get(callId)?.name || '',
        ok: message?.isError !== true && !event.data?.error,
        error: event.data?.error?.reason || event.data?.error?.code || '',
        changedPaths: [...new Set(changedPaths)].slice(0, 20),
      })
      return
    }
    if (event.type === 'user/message' && event.surfaceOp !== 'replace') {
      if (event.data?.source?.kind === 'user') {
        runtime.userRequest = extractText(event.data.content)
        if (store.settings.enabled && store.settings.previewEnabled) {
          void runPreview(session, runtime)
        }
      }
      return
    }
    if (event.type === 'todo/write') {
      const segment = createPlanSegment({ seq: event.seq, todos: extractTodos(event) })
      if (!segment) return
      runtime.planSegment = segment
      if (!store.settings.enabled || store.settings.analysisMode !== 'adaptive') return
      const plan = mergeObserverSegments([], segment)
      scheduleAutomatic(session, runtime, {
        turn: runtime.turn,
        generationId: `plan:${event.seq}`,
        messageId: segment.messageId,
        historyAnchorMessageId: runtime.latestMessageId,
        userRequest: runtime.userRequest,
        segments: plan.segments,
        agentOutput: plan.agentOutput,
        provisional: true,
        planOnly: true,
        source: 'plan',
      })
      return
    }
    if (event.type === 'assistant/message' && event.surfaceOp !== 'replace') {
      const message = event.data?.message
      const value = extractText(message?.content)
      if (value.trim()) {
        runtime.segments.push({ messageId: String(message?.id || ''), text: value })
        runtime.latestMessageId = String(message?.id || runtime.latestMessageId)
        runtime.latestSeq = event.seq
      }
      return
    }
    if (event.type === 'turn/end') {
      if (!store.settings.enabled) return
      if (runtime.segments.length === 0) {
        const state = getState(sessionId)
        state.decisionsFresh = true
        state.decisionsProvisional = false
        state.decisionsGenerationId = `turn:${runtime.turn ?? state.turnCount}`
        state.decisionsTurn = runtime.turn ?? state.turnCount
        if (!state.pendingRevision) {
          state.decisions = []
          if (!['budget_blocked', 'applying', 'applied'].includes(state.status)) state.status = 'completed'
        }
        saveState(state)
        return
      }
      if (!store.settings.analyzeOnCompletion) return
      if (store.settings.analysisMode === 'manual') return
      if (runtime.segments.length === 0) return
      scheduleAutomatic(session, runtime)
    }
  })

  // True pre-dispatch gate: a workspace decision policy can deny or ask before
  // any tool body runs. With no policy file the listener is a pass-through.
  const waitFor = (ms, signal) => new Promise(resolve => {
    if (signal?.aborted) return resolve()
    const done = () => {
      clearTimeout(timer)
      signal?.removeEventListener('abort', done)
      resolve()
    }
    const timer = setTimeout(done, ms)
    signal?.addEventListener('abort', done, { once: true })
  })

  const requestCheckpoint = (session, runtime, exec, category) => {
    const sessionId = String(session.id)
    const state = getState(sessionId)
    const id = `cp_${randomUUID()}`
    const relatedMatch = state.decisionsFresh === false ? null : findRelatedDecision(exec, state.decisions, category)
    const related = relatedMatch?.decision || null
    const prompt = buildCheckpointPrompt(exec, category, related)
    const choices = buildCheckpointChoices(exec, category, related)
    return new Promise(resolve => {
      let timer = null
      let settled = false
      const finish = result => {
        if (settled) return
        settled = true
        if (timer) clearTimeout(timer)
        runtime.checkpoints.delete(id)
        const current = getState(sessionId)
        if (current.checkpoint?.id === id) {
          current.checkpoint = null
          saveState(current)
        }
        resolve(result)
      }
      runtime.checkpoints.set(id, { resolve: finish })
      state.checkpoint = {
        id,
        sessionId,
        toolName: String(exec?.name || ''),
        category,
        correlation: relatedMatch
          ? { decisionId: related.id, confidence: 'inferred', strength: relatedMatch.strength, score: relatedMatch.score, reason: relatedMatch.reason }
          : { decisionId: null, confidence: 'none', reason: '未找到关联决策' },
        title: prompt.title,
        message: prompt.message,
        choices,
        status: 'pending',
        createdAt: Date.now(),
        expiresAt: Date.now() + store.settings.checkpointWaitMs,
      }
      addAuditEntry(state, {
        event: 'checkpoint.created',
        status: 'pending',
        checkpointId: id,
        toolName: clipText(exec?.name, 80),
        category,
        timestamp: Date.now(),
      })
      saveState(state)
      timer = setTimeout(() => {
        if (!settled) {
          const current = getState(sessionId)
          addAuditEntry(current, {
            event: 'checkpoint.timeout',
            status: 'timeout',
            checkpointId: id,
            toolName: clipText(exec?.name, 80),
            category,
            timestamp: Date.now(),
          })
          saveState(current)
        }
        finish({ id: '__timeout__', label: '' })
      }, store.settings.checkpointWaitMs)
      exec?.signal?.addEventListener('abort', () => finish({ id: '__cancel__', label: '' }), { once: true })
    })
  }

  ctx.on('tools/pre-execute', async (exec, next) => {
    if (!store.settings.enabled || store.settings.gateEnabled === false) return next()
    const session = exec?.agent?.session
    const workspaceDir = session?.header?.cwd || ''
    if (!session || !workspaceDir) return next()
    const sessionId = String(session.id)
    const runtime = ensureRuntime(sessionId)
    const state = getState(sessionId)
    let policyInfo = { policy: null }
    try {
      policyInfo = loadPolicy(workspaceDir)
    } catch {
      policyInfo = { policy: null }
    }
    const evaluation = policyInfo.policy
      ? evaluateToolPolicy(exec, policyInfo.policy)
      : { action: 'allow', reasons: [], policyId: null }
    if (evaluation.action === 'block' || evaluation.action === 'require_approval') {
      try {
        addAuditEntry(state, {
          event: evaluation.action === 'block' ? 'gate.blocked' : 'gate.approval_requested',
          status: evaluation.action,
          toolName: clipText(exec?.name, 80),
          policyId: evaluation.policyId,
          reasons: Array.isArray(evaluation.reasons) ? evaluation.reasons : [],
          timestamp: Date.now(),
        })
        saveState(state)
      } catch {
        // Audit persistence must never prevent a gate decision from being returned.
      }
      return toPreToolDecision(evaluation, exec)
    }
    const category = checkpointCategory(exec, store.settings.checkpointCategories)
    const explicitlyAllowed = Boolean(policyInfo.policy
      && Array.isArray(policyInfo.policy.autonomous)
      && category
      && policyInfo.policy.autonomous.includes(category))
    if (category && !explicitlyAllowed && store.settings.realtimeCheckpoint !== false) {
      if (runtime.analysisPromise) {
        await Promise.race([
          runtime.analysisPromise.catch(() => {}),
          waitFor(Math.min(store.settings.checkpointWaitMs, 800), exec?.signal),
        ])
      }
      const result = await requestCheckpoint(session, runtime, exec, category)
      if (result.id !== '__timeout__') {
        const decision = checkpointChoiceToDecision(result.id, result.label, exec)
        if (decision) return decision
      }
      const fallback = store.settings.checkpointTimeoutAction
      if (fallback === 'allow') return next()
      if (fallback === 'deny') {
        return {
          kind: 'deny',
          reason: `实时确认超时，未执行工具「${exec?.name || ''}」。请不要执行刚才的操作，先向用户确认。`,
        }
      }
      return {
        kind: 'ask',
        reason: `实时确认超时，需要宿主审批工具「${exec?.name || ''}」。`,
        displayReason: {
          en: 'Realtime confirmation timed out; host approval is required.',
          zh: '实时确认超时，需要你确认这次工具操作。',
        },
      }
    }
    return next()
  })

  // Generation-time context injection: verified DSH `agent/pre-step` waterfall
  // lets us append one plugin-sourced user-role context message before step 1.
  ctx.on('agent/pre-step', async (payload, next) => {
    const decision = await next()
    if (!decision || decision.kind !== 'enter') return decision
    if (!store.settings.enabled || store.settings.contextInjection === false) return decision
    if (payload?.signal?.aborted || Number(payload?.step) !== 1) return decision
    const session = payload?.agent?.session
    const workspace = session?.header?.cwd || ''
    if (!session || !workspace) return decision
    if (Array.isArray(decision.messages) && decision.messages.some(message => message?.source?.kind === BRIEF_SOURCE_KIND)) {
      return decision
    }
    let policyInfo = { policy: null }
    try {
      policyInfo = loadPolicy(workspace)
    } catch {
      policyInfo = { policy: null }
    }
    const memory = store.settings.memoryInjection === true
      ? memoryForWorkspace(store.loadMemory(), workspace, 8)
      : []
    const brief = buildDecisionBrief({ policy: policyInfo.policy, memory })
    if (!brief) return decision
    const message = createBriefMessage(brief, randomUUID())
    try {
      const state = getState(String(session.id))
      addAuditEntry(state, {
        event: 'brief.injected',
        status: 'delivered',
        policyId: policyInfo.policy?.id || null,
        memoryCount: memory.length,
        timestamp: Date.now(),
      })
      saveState(state)
    } catch {
      // Injection must not fail the model step because an audit write failed.
    }
    return { ...decision, messages: [...(Array.isArray(decision.messages) ? decision.messages : []), message] }
  })

  ctx.on('session/disposed', (session) => {
    const id = String(session.id)
    clearTimer(id)
    const runtime = runtimes.get(id)
    runtime?.abort?.abort()
    runtime?.previewAbort?.abort()
    for (const entry of runtime?.checkpoints?.values?.() || []) {
      entry.resolve({ id: '__cancel__', label: '' })
    }
    runtime?.checkpoints?.clear?.()
    if (runtime) runtime.previewToken += 1
    if (runtime) runtime.runToken += 1
  })

  ctx.on('agent/assistant-stream', (payload) => {
    const session = payload?.agent?.session
    const frame = payload?.frame
    if (!session || !frame) return
    const sessionId = String(session.id)
    const runtime = ensureRuntime(sessionId)
    const tracker = runtime.stream
    if (frame.type === 'start') {
      tracker.start(frame)
      return
    }
    if (frame.type === 'chunk') {
      const live = tracker.push(frame)
      if (!live) return
      if (!store.settings.enabled || store.settings.analysisMode !== 'adaptive') return
      const maxCalls = store.settings.maxCallsPerResponse
      if (runtime.callsThisTurn >= Math.max(1, maxCalls - 1)) return
      if (!tracker.shouldAnalyze(live)) return
      const merged = mergeObserverSegments(
        [{ messageId: live.messageId, text: live.text, source: 'stream' }],
        runtime.planSegment,
      )
      scheduleAutomatic(session, runtime, {
        turn: live.turn,
        generationId: live.generationId,
        messageId: live.messageId,
        historyAnchorMessageId: runtime.latestMessageId,
        userRequest: runtime.userRequest,
        segments: merged.segments,
        agentOutput: merged.agentOutput,
        provisional: true,
        planOnly: false,
        source: 'stream',
      }, () => tracker.markAnalyzed(live))
      return
    }
    if (frame.type === 'end') {
      const abandoned = tracker.end(frame)
      if (!abandoned) return
      clearTimer(sessionId)
      runtime.abort?.abort()
      runtime.runToken += 1
      const state = getState(sessionId)
      if (state.status === 'analyzing') state.status = 'idle'
      state.analysis = { ...state.analysis, error: '生成已停止' }
      saveState(state)
    }
  })

  const errorResponse = (error, status = 400) => {
    const code = error?.code || 'BAD_REQUEST'
    return jsonResponse({ ok: false, error: { code, message: error?.message || String(error) } }, status)
  }

  const requireSession = (sessionId) => {
    if (!sessionId) throw Object.assign(new Error('缺少 sessionId。'), { code: 'MISSING_SESSION_ID' })
    const session = ctx.sessions.get(sessionId)
    if (!session) throw Object.assign(new Error('当前会话不在运行中，无法分析或提交修改。'), { code: 'SESSION_NOT_LIVE' })
    return session
  }

  const route = async (request) => {
    const url = new URL(request.url)
    const path = url.pathname
    try {
      if (path === `${ROUTE_PREFIX}/session` && request.method === 'GET') {
        const sessionId = url.searchParams.get('sessionId') || ''
        if (!sessionId) return errorResponse(Object.assign(new Error('缺少 sessionId。'), { code: 'MISSING_SESSION_ID' }))
        const state = getState(sessionId)
        return jsonResponse({ ok: true, state: publicState(state, store.settings, preferences), settings: store.settings })
      }
      if (path === `${ROUTE_PREFIX}/policy` && request.method === 'GET') {
        const sessionId = url.searchParams.get('sessionId') || ''
        const session = sessionId ? ctx.sessions.get(sessionId) : null
        const workspaceDir = session?.header?.cwd || ''
        if (!workspaceDir) {
          return jsonResponse({ ok: true, policy: null, path: null, error: null, text: '', workspace: false })
        }
        const info = loadPolicy(workspaceDir)
        let text = ''
        if (info.path) {
          try {
            text = fs.readFileSync(info.path, 'utf8')
          } catch {
            text = ''
          }
        }
        return jsonResponse({ ok: true, policy: info.policy, path: info.path, error: info.error, text, workspace: true })
      }
      if (path === `${ROUTE_PREFIX}/policy` && request.method === 'POST') {
        const body = await request.json().catch(() => ({}))
        const sessionId = String(body.sessionId || '')
        const session = sessionId ? ctx.sessions.get(sessionId) : null
        const workspaceDir = session?.header?.cwd || ''
        if (!workspaceDir) {
          return errorResponse(Object.assign(new Error('当前会话没有可用工作区，无法保存策略文件。'), { code: 'NO_WORKSPACE' }), 400)
        }
        const text = String(body.text || '')
        const parsed = parsePolicy(text)
        const target = nodePath.join(workspaceDir, POLICY_FILENAMES[0])
        const temporary = `${target}.${process.pid}.${Date.now()}.tmp`
        fs.writeFileSync(temporary, text, 'utf8')
        fs.renameSync(temporary, target)
        const state = getState(sessionId)
        state.policy = { policyId: parsed.id, path: target, error: null, loadedAt: Date.now() }
        addAuditEntry(state, {
          event: 'policy.updated',
          status: 'saved',
          policyId: parsed.id,
          timestamp: Date.now(),
        })
        saveState(state)
        return jsonResponse({ ok: true, policy: parsed, path: target, error: null, text })
      }
      if (path === `${ROUTE_PREFIX}/memory` && request.method === 'GET') {
        const sessionId = url.searchParams.get('sessionId') || ''
        const session = sessionId ? ctx.sessions.get(sessionId) : null
        const workspace = session?.header?.cwd || 'global'
        return jsonResponse({ ok: true, memory: memoryForWorkspace(store.loadMemory(), workspace, 100), workspace })
      }
      if (path === `${ROUTE_PREFIX}/checkpoint` && request.method === 'POST') {
        const body = await request.json().catch(() => ({}))
        const sessionId = String(body.sessionId || '')
        const id = String(body.id || '')
        const choice = String(body.choice || '')
        const runtime = runtimes.get(sessionId)
        const entry = runtime?.checkpoints?.get(id)
        const state = getState(sessionId)
        if (!entry || !state.checkpoint || state.checkpoint.id !== id) {
          return errorResponse(Object.assign(new Error('实时确认已结束或不存在。'), { code: 'CHECKPOINT_GONE' }), 409)
        }
        const option = (state.checkpoint.choices || []).find(item => item.id === choice)
        if (!option) {
          return errorResponse(Object.assign(new Error('无效的实时确认选项。'), { code: 'INVALID_CHECKPOINT_CHOICE' }), 400)
        }
        addAuditEntry(state, {
          event: 'checkpoint.resolved',
          status: choice,
          checkpointId: id,
          toolName: clipText(state.checkpoint.toolName, 80),
          category: state.checkpoint.category,
          label: clipText(option.label, 80),
          timestamp: Date.now(),
        })
        saveState(state)
        entry.resolve({ id: choice, label: option.label })
        return jsonResponse({ ok: true, state: publicState(getState(sessionId), store.settings, preferences), settings: store.settings })
      }
      if (path === `${ROUTE_PREFIX}/preflight` && request.method === 'POST') {
        const body = await request.json().catch(() => ({}))
        const sessionId = String(body.sessionId || '')
        const userRequest = String(body.userRequest || '').trim()
        if (!sessionId || userRequest.length < 4) {
          return errorResponse(Object.assign(new Error('请先在输入框写下想做的事情，再进行发送前预检。'), { code: 'INVALID_PREFLIGHT' }), 400)
        }
        const session = ctx.sessions.get(sessionId)
        if (!session) {
          return errorResponse(Object.assign(new Error('会话不可用，无法进行发送前预检。'), { code: 'SESSION_NOT_LIVE' }), 409)
        }
        const preflight = await runPreflight(session, userRequest)
        return jsonResponse({
          ok: true,
          decisions: preflight.decisions,
          predicted: true,
          taskIntent: publicTaskIntent(preflight.taskIntent),
        })
      }
      if (path === `${ROUTE_PREFIX}/memory` && request.method === 'POST') {
        const body = await request.json().catch(() => ({}))
        const sessionId = String(body.sessionId || '')
        const action = String(body.action || '').trim().toLowerCase()
        if (action !== 'remember' && action !== 'delete') {
          return errorResponse(Object.assign(new Error('不支持的记忆操作。'), { code: 'INVALID_MEMORY_ACTION' }), 400)
        }
        const session = sessionId ? ctx.sessions.get(sessionId) : null
        const workspace = session?.header?.cwd || ''
        if (!workspace) {
          return errorResponse(Object.assign(new Error('当前会话没有可用工作区，无法修改记忆。'), { code: 'NO_WORKSPACE' }), 400)
        }
        const state = getState(sessionId)
        if (action === 'remember') {
          const decisionId = String(body.decisionId || '')
          const decision = state.decisions.find(item => item.id === decisionId)
          if (!decision) {
            return errorResponse(Object.assign(new Error('没有找到要记住的决策。'), { code: 'DECISION_NOT_FOUND' }), 400)
          }
          const provided = Array.isArray(body.selected)
            ? body.selected.filter(item => typeof item === 'string' && item.trim()).map(item => item.trim())
            : []
          const selected = provided.length ? provided : memorySelectedLabels(decision)
          const now = Date.now()
          const entry = memoryEntryForChoice({
            title: decision.title,
            selected,
            dimension: decision.dimension,
            kind: decision.kind,
          }, { workspace, now })
          if (!entry) {
            return errorResponse(Object.assign(new Error('该决策没有可记住的选项。'), { code: 'INVALID_MEMORY_CHOICE' }), 400)
          }
          store.saveMemory(mergeMemory(store.loadMemory(), [entry], { limit: 500 }))
          addAuditEntry(state, {
            event: 'memory.remembered',
            status: 'saved',
            decisionId: decision.id,
            title: clipText(entry.title, AUDIT_TITLE_MAX),
            timestamp: now,
          })
          saveState(state)
          return jsonResponse({ ok: true, entry, memory: memoryForWorkspace(store.loadMemory(), workspace, 100) })
        }
        const id = String(body.id || '').trim()
        if (!id) {
          return errorResponse(Object.assign(new Error('缺少要删除的记忆 id。'), { code: 'MISSING_MEMORY_ID' }), 400)
        }
        const all = store.loadMemory()
        const scoped = memoryForWorkspace(all, workspace, Math.max(all.length, 1))
        const target = scoped.find(entry => entry.id === id)
        if (!target) {
          return errorResponse(Object.assign(new Error('没有找到要删除的记忆。'), { code: 'MEMORY_NOT_FOUND' }), 400)
        }
        store.saveMemory(all.filter(entry => entry !== target))
        const now = Date.now()
        addAuditEntry(state, {
          event: 'memory.removed',
          status: 'removed',
          memoryId: target.id,
          title: clipText(target.title, AUDIT_TITLE_MAX),
          timestamp: now,
        })
        saveState(state)
        return jsonResponse({ ok: true, removed: target, memory: memoryForWorkspace(store.loadMemory(), workspace, 100) })
      }
      if (path === `${ROUTE_PREFIX}/analyze` && request.method === 'POST') {
        const body = await request.json().catch(() => ({}))
        const sessionId = String(body.sessionId || '')
        const session = requireSession(sessionId)
        const runtime = ensureRuntime(sessionId)
        const manualSnapshot = {
          ...collectTurnData(session),
          provisional: false,
          source: 'manual',
        }
        if (body.provider || body.model) {
          const routeOverride = { provider: body.provider, model: body.model }
          // Persist an explicit per-request override only for this analysis call.
          const saved = { provider: store.settings.provider, model: store.settings.model }
          store.settings.provider = routeOverride.provider || saved.provider
          store.settings.model = routeOverride.model || saved.model
          try {
            await kick(session, runtime, { manual: true, snapshot: manualSnapshot })
          } finally {
            store.settings.provider = saved.provider
            store.settings.model = saved.model
          }
        } else {
          await kick(session, runtime, { manual: true, snapshot: manualSnapshot })
        }
        const state = getState(sessionId)
        return jsonResponse({ ok: true, state: publicState(state, store.settings, preferences), settings: store.settings })
      }
      if (path === `${ROUTE_PREFIX}/apply` && request.method === 'POST') {
        const body = await request.json().catch(() => ({}))
        const sessionId = String(body.sessionId || '')
        const session = requireSession(sessionId)
        const agent = ctx.agents.get(sessionId)
        if (!agent) {
          return errorResponse(Object.assign(new Error('当前会话没有可接收修改的 Agent。'), { code: 'AGENT_NOT_LIVE' }), 409)
        }
        const state = getState(sessionId)
        const selections = Array.isArray(body.selections) ? body.selections : []
        const extraNote = String(body.extraNote ?? '').trim()
        const changeSet = buildChangeSet({ state, selections, extraNote })
        if (changeSet.changes.length === 0 && !changeSet.extraNote) {
          return jsonResponse({ ok: false, error: { code: 'NO_CHANGES', message: '没有可应用的修改。' } })
        }
        const previousDecisions = JSON.parse(JSON.stringify(state.decisions))
        const previousPending = state.pendingRevision
        const originalRequest = state.lastUserRequest || runtimeRequest(sessionId)
        changeSet.originalRequest = originalRequest
        const selectionById = new Map(selections.map(item => [item.decisionId, item]))
        for (const decision of state.decisions) {
          const selection = selectionById.get(decision.id)
          if (!selection || !changeSet.changes.some(change => change.decisionId === decision.id)) continue
          decision.selectedOptionIds = (selection.optionIds || []).filter(id => id !== '__custom__')
          decision.customValue = String(selection.customValue ?? '').trim()
          decision.userModified = true
          decision.status = 'applying'
          decision.updatedAt = Date.now()
        }
        const changedIds = new Set(changeSet.changes.map(change => change.decisionId))
        const changedDecisions = state.decisions.filter(decision => changedIds.has(decision.id))
        if (changedDecisions.length > 0) {
          const recorded = recordPreferenceEdits(preferences, changedDecisions)
          preferences = recorded.preferences
          store.savePreferences(preferences)
        }
        state.revisionHistory.push(changeSet)
        if (state.revisionHistory.length > 50) state.revisionHistory = state.revisionHistory.slice(-50)
        state.pendingRevision = {
          changes: changeSet.changes,
          extraNote: changeSet.extraNote,
          submittedAt: Date.now(),
          baseGenerationId: state.activeGenerationId,
          baseMessageId: state.activeMessageId,
        }
        state.status = 'applying'
        saveState(state)
        try {
          const text = buildRevisionText(changeSet)
          agent.followup({
            id: randomUUID(),
            role: 'user',
            content: [{ type: 'text', text }],
            source: { kind: 'user' },
          })
        } catch (error) {
          state.decisions = previousDecisions
          state.pendingRevision = previousPending
          state.revisionHistory.pop()
          state.status = 'error'
          state.analysis = { ...state.analysis, error: error?.message || String(error) }
          saveState(state)
          throw error
        }
        addAuditEntry(state, {
          event: 'revision.submitted',
          status: 'submitted',
          changeCount: changeSet.changes.length,
          changes: changeSet.changes.map(change => ({
            decisionId: change.decisionId,
            title: clipText(change.title, AUDIT_TITLE_MAX),
            previousValues: (change.previousValues || []).map(value => clipText(value, AUDIT_TITLE_MAX)),
            nextValues: (change.nextValues || []).map(value => clipText(value, AUDIT_TITLE_MAX)),
          })),
          hasExtraNote: Boolean(changeSet.extraNote),
          generationId: changeSet.generationId,
          messageId: changeSet.messageId,
          timestamp: Date.now(),
        })
        state.status = 'applied'
        const saved = saveState(state)
        return jsonResponse({ ok: true, state: publicState(saved, store.settings, preferences), settings: store.settings })
      }
      if (path === `${ROUTE_PREFIX}/reset` && request.method === 'POST') {
        const body = await request.json().catch(() => ({}))
        const sessionId = String(body.sessionId || '')
        const state = getState(sessionId)
        if (state.pendingRevision) {
          return jsonResponse({ ok: false, error: { code: 'REVISION_PENDING', message: '修改正在落实，等待新的输出后再重置。' } })
        }
        state.decisions = state.decisions.map(decision => ({
          ...decision,
          selectedOptionIds: [...decision.defaultOptionIds],
          customValue: '',
          userModified: false,
          status: 'detected',
        }))
        state.graph = null
        state.drift = []
        addAuditEntry(state, {
          event: 'decisions.reset',
          status: 'reset',
          decisionCount: state.decisions.length,
          decisions: state.decisions.map(decision => ({
            decisionId: decision.id,
            title: clipText(decision.title, AUDIT_TITLE_MAX),
          })),
          timestamp: Date.now(),
        })
        return jsonResponse({ ok: true, state: publicState(saveState(state), store.settings, preferences), settings: store.settings })
      }
      if (path === `${ROUTE_PREFIX}/settings` && request.method === 'POST') {
        const body = await request.json().catch(() => ({}))
        const patch = {}
        for (const [key, value] of Object.entries(body || {})) {
          if (SETTINGS_ALLOWLIST.has(key)) patch[key] = value
        }
        const settings = store.saveSettings(patch)
        for (const runtime of runtimes.values()) {
          runtime.stream = createAdaptiveStreamTracker({
            minNewCharacters: settings.minNewCharacters,
            maxCallsPerResponse: settings.maxCallsPerResponse,
          })
        }
        for (const [sessionId, state] of states) {
          if (settings.enabled === false) state.status = 'disabled'
          state.usage = {
            ...(state.usage || {}),
            costUsd: estimateCostUsd(state.usage || {}, settings),
          }
          states.set(sessionId, state)
        }
        return jsonResponse({ ok: true, settings, state: body.sessionId ? publicState(getState(String(body.sessionId)), settings, preferences) : null })
      }
      if (path === `${ROUTE_PREFIX}/health` && request.method === 'GET') {
        return jsonResponse({
          ok: true,
          name,
          dshVersion: '0.3.0-rc.2',
          liveSessions: ctx.sessions.list().length,
          providers: ctx.llm.listProviders().map(item => item.id ?? item.provider ?? item),
        })
      }
      return jsonResponse({ ok: false, error: { code: 'NOT_FOUND', message: 'Unknown Decision route.' } }, 404)
    } catch (error) {
      return errorResponse(error, error?.code === 'SESSION_NOT_LIVE' ? 409 : 400)
    }
  }

  const runtimeRequest = sessionId => runtimes.get(sessionId)?.userRequest || ''

  const connection = ctx.get('connection')
  if (connection?.fetch?.register) {
    const paths = ['/session', '/policy', '/memory', '/checkpoint', '/preflight', '/analyze', '/apply', '/reset', '/settings', '/health']
    for (const suffix of paths) {
      ctx.effect(() => connection.fetch.register({
        path: ROUTE_PREFIX + suffix,
        methods: suffix === '/policy' || suffix === '/memory'
          ? ['GET', 'POST']
          : suffix === '/session' || suffix === '/health'
            ? ['GET']
            : ['POST'],
        requestBody: 'buffered',
        fetch: request => route(request),
      }), `decision:route:${suffix}`)
    }
  }

  ctx.effect(() => () => {
    disposed = true
    for (const timer of timers.values()) clearTimeout(timer)
    timers.clear()
    for (const runtime of runtimes.values()) runtime.abort?.abort()
  }, 'decision:cleanup')
}
