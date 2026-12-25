import os from 'node:os'
import path from 'node:path'

export const DEFAULT_SETTINGS = Object.freeze({
  enabled: true,
  analysisMode: 'adaptive',
  minNewCharacters: 800,
  debounceMs: 2500,
  maxCallsPerResponse: 3,
  maxVisibleDecisions: 5,
  maxTotalDecisions: 12,
  analyzeOnCompletion: true,
  contextMessages: 6,
  requestTimeoutMs: 60000,
  inputPricePerMillion: 0,
  outputPricePerMillion: 0,
  budgetUsd: 0,
  budgetTokens: 0,
  gateEnabled: true,
  previewEnabled: false,
  contextInjection: true,
  realtimeCheckpoint: true,
  respectFullAccess: true,
  checkpointCategories: ['new_dependency', 'delete_existing_files', 'expose_credentials', 'architecture_change'],
  checkpointWaitMs: 30000,
  checkpointTimeoutAction: 'deny',
  workMode: 'auto',
  exploreMaxVisible: 8,
  executeMaxVisible: 1,
  interruptionCost: 20,
  confirmationDelayCost: 5,
  interventionThreshold: 0,
  stateDir: '',
  provider: '',
  model: '',
  reminderMode: 'ask',
  reminderMinPriority: 60,
  autoOpenSidebar: false,
})

function pickString(value, fallback = '') {
  return typeof value === 'string' && value.trim() ? value.trim() : fallback
}

function pickBoolean(value, fallback) {
  return typeof value === 'boolean' ? value : fallback
}

function pickInteger(value, fallback, min, max) {
  const number = Number(value)
  if (!Number.isFinite(number)) return fallback
  return Math.min(max, Math.max(min, Math.round(number)))
}

function pickNumber(value, fallback, min, max) {
  const number = Number(value)
  if (!Number.isFinite(number)) return fallback
  return Math.min(max, Math.max(min, number))
}

const CHECKPOINT_CATEGORY_NAMES = new Set([
  'new_dependency', 'delete_existing_files', 'expose_credentials', 'architecture_change',
  'write_files', 'edit_files', 'modify_files',
])

function pickCheckpointCategories(value, fallback) {
  const base = Array.isArray(fallback) && fallback.length
    ? fallback
    : ['new_dependency', 'delete_existing_files', 'expose_credentials', 'architecture_change']
  if (!Array.isArray(value)) return [...base]
  const picked = [...new Set(value.filter(item => typeof item === 'string' && CHECKPOINT_CATEGORY_NAMES.has(item)))]
  return picked.length ? picked : [...base]
}

export function normalizeSettings(input, fallback = DEFAULT_SETTINGS) {
  const raw = input && typeof input === 'object' ? input : {}
  const reminderModes = ['ask', 'sidebar', 'toast', 'both']
  const reminderMode = reminderModes.includes(raw.reminderMode)
    ? raw.reminderMode
    : (reminderModes.includes(fallback.reminderMode) ? fallback.reminderMode : 'ask')
  return {
    enabled: pickBoolean(raw.enabled, fallback.enabled),
    analysisMode: ['adaptive', 'completion', 'manual'].includes(raw.analysisMode)
      ? raw.analysisMode
      : fallback.analysisMode,
    minNewCharacters: pickInteger(raw.minNewCharacters, fallback.minNewCharacters, 1, 100000),
    debounceMs: pickInteger(raw.debounceMs, fallback.debounceMs, 0, 60000),
    maxCallsPerResponse: pickInteger(raw.maxCallsPerResponse, fallback.maxCallsPerResponse, 1, 10),
    maxVisibleDecisions: pickInteger(raw.maxVisibleDecisions, fallback.maxVisibleDecisions, 1, 12),
    maxTotalDecisions: pickInteger(raw.maxTotalDecisions, fallback.maxTotalDecisions, 1, 50),
    analyzeOnCompletion: pickBoolean(raw.analyzeOnCompletion, fallback.analyzeOnCompletion),
    contextMessages: pickInteger(raw.contextMessages, fallback.contextMessages, 0, 30),
    requestTimeoutMs: pickInteger(raw.requestTimeoutMs, fallback.requestTimeoutMs, 1000, 300000),
    inputPricePerMillion: pickNumber(raw.inputPricePerMillion, fallback.inputPricePerMillion, 0, 10000),
    outputPricePerMillion: pickNumber(raw.outputPricePerMillion, fallback.outputPricePerMillion, 0, 10000),
    budgetUsd: pickNumber(raw.budgetUsd, fallback.budgetUsd ?? 0, 0, Number.MAX_SAFE_INTEGER),
    budgetTokens: pickInteger(raw.budgetTokens, fallback.budgetTokens ?? 0, 0, Number.MAX_SAFE_INTEGER),
    gateEnabled: pickBoolean(raw.gateEnabled, fallback.gateEnabled ?? true),
    previewEnabled: pickBoolean(raw.previewEnabled, fallback.previewEnabled ?? false),
    contextInjection: pickBoolean(raw.contextInjection, fallback.contextInjection ?? true),
    realtimeCheckpoint: pickBoolean(raw.realtimeCheckpoint, fallback.realtimeCheckpoint ?? true),
    respectFullAccess: pickBoolean(raw.respectFullAccess, fallback.respectFullAccess ?? true),
    checkpointCategories: pickCheckpointCategories(raw.checkpointCategories, fallback.checkpointCategories),
    checkpointWaitMs: pickInteger(raw.checkpointWaitMs, fallback.checkpointWaitMs ?? 30000, 1000, 120000),
    checkpointTimeoutAction: ['ask', 'allow', 'deny'].includes(raw.checkpointTimeoutAction)
      ? raw.checkpointTimeoutAction
      : (['ask', 'allow', 'deny'].includes(fallback.checkpointTimeoutAction) ? fallback.checkpointTimeoutAction : 'deny'),
    workMode: ['auto', 'explore', 'execute'].includes(raw.workMode)
      ? raw.workMode
      : (['auto', 'explore', 'execute'].includes(fallback.workMode) ? fallback.workMode : 'auto'),
    exploreMaxVisible: pickInteger(raw.exploreMaxVisible, fallback.exploreMaxVisible ?? 8, 1, 12),
    executeMaxVisible: pickInteger(raw.executeMaxVisible, fallback.executeMaxVisible ?? 1, 1, 6),
    interruptionCost: pickNumber(raw.interruptionCost, fallback.interruptionCost ?? 20, 0, 100),
    confirmationDelayCost: pickNumber(raw.confirmationDelayCost, fallback.confirmationDelayCost ?? 5, 0, 100),
    interventionThreshold: pickNumber(raw.interventionThreshold, fallback.interventionThreshold ?? 0, -100, 100),
    stateDir: pickString(raw.stateDir, ''),
    provider: pickString(raw.provider, ''),
    model: pickString(raw.model, ''),
    reminderMode,
    reminderMinPriority: pickInteger(raw.reminderMinPriority, fallback.reminderMinPriority ?? 60, 0, 100),
    autoOpenSidebar: pickBoolean(raw.autoOpenSidebar, fallback.autoOpenSidebar ?? false),
  }
}

export function resolveStateDir(config = {}) {
  if (pickString(config.stateDir)) return path.resolve(config.stateDir)
  if (pickString(process.env.DECISION_STATE_DIR)) return path.resolve(process.env.DECISION_STATE_DIR)
  const home = pickString(process.env.DSH_HOME) || path.join(os.homedir(), '.dsh')
  return path.join(home, 'decision')
}

export const SETTINGS_ALLOWLIST = new Set([
  'enabled',
  'analysisMode',
  'inputPricePerMillion',
  'outputPricePerMillion',
  'budgetUsd',
  'budgetTokens',
  'gateEnabled',
  'previewEnabled',
  'contextInjection',
  'realtimeCheckpoint',
  'respectFullAccess',
  'checkpointCategories',
  'checkpointWaitMs',
  'checkpointTimeoutAction',
  'workMode',
  'exploreMaxVisible',
  'executeMaxVisible',
  'interruptionCost',
  'confirmationDelayCost',
  'interventionThreshold',
  'minNewCharacters',
  'debounceMs',
  'maxCallsPerResponse',
  'maxVisibleDecisions',
  'maxTotalDecisions',
  'analyzeOnCompletion',
  'contextMessages',
  'requestTimeoutMs',
  'provider',
  'model',
  'reminderMode',
  'reminderMinPriority',
  'autoOpenSidebar',
])
