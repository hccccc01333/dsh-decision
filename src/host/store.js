import fs from 'node:fs'
import path from 'node:path'
import { normalizeSettings, resolveStateDir } from './config.js'
import { normalizeJustification } from './validate.js'
import { AUDIT_LIMIT } from './audit.js'

/** 1.1 sessions predate `justification`; fill it in without touching other fields. */
function withJustification(decision) {
  if (!decision || typeof decision !== 'object') return decision
  return { ...decision, justification: normalizeJustification(decision.justification) }
}

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch {
    return fallback
  }
}

function writeJsonAtomic(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const temporary = `${file}.${process.pid}.${Date.now()}.tmp`
  fs.writeFileSync(temporary, `${JSON.stringify(value, null, 2)}\n`, 'utf8')
  fs.renameSync(temporary, file)
}

export function emptySession(sessionId) {
  return {
    sessionId,
    activeMessageId: '',
    activeGenerationId: '',
    lastUserRequest: '',
    turnCount: 0,
    status: 'idle',
    decisions: [],
    history: [],
    revisionHistory: [],
    audit: [],
    pendingRevision: null,
    preview: null,
    graph: null,
    drift: [],
    usage: {
      calls: 0,
      inputTokens: 0,
      outputTokens: 0,
      totalTokens: 0,
      costUsd: 0,
    },
    analysis: {
      generationId: '',
      messageId: '',
      startedAt: 0,
      completedAt: 0,
      model: '',
      dropped: 0,
      error: '',
    },
    updatedAt: Date.now(),
  }
}

export class DecisionStore {
  constructor(config = {}) {
    this.dir = resolveStateDir(config)
    this.settingsFile = path.join(this.dir, 'settings.json')
    this.preferencesFile = path.join(this.dir, 'preferences.json')
    this.memoryFile = path.join(this.dir, 'memory.json')
    this.sessionsDir = path.join(this.dir, 'sessions')
    this.settings = normalizeSettings({
      ...(readJson(this.settingsFile, {})),
      ...config,
    })
  }

  setRuntimeConfig(config = {}) {
    if (config && typeof config === 'object') {
      this.settings = normalizeSettings({ ...this.settings, ...config }, this.settings)
    }
    return this.settings
  }

  loadSettings() {
    const saved = readJson(this.settingsFile, {})
    this.settings = normalizeSettings({ ...this.settings, ...saved }, this.settings)
    return this.settings
  }

  saveSettings(next) {
    this.settings = normalizeSettings({ ...this.settings, ...next }, this.settings)
    writeJsonAtomic(this.settingsFile, this.settings)
    return this.settings
  }

  sessionFile(sessionId) {
    const key = Buffer.from(String(sessionId), 'utf8').toString('base64url')
    return path.join(this.sessionsDir, `${key}.json`)
  }

  loadSession(sessionId) {
    const value = readJson(this.sessionFile(sessionId), null)
    if (!value || typeof value !== 'object') return emptySession(sessionId)
    return {
      ...emptySession(sessionId),
      ...value,
      decisions: Array.isArray(value.decisions) ? value.decisions.map(withJustification) : [],
      history: Array.isArray(value.history) ? value.history.map(withJustification) : [],
      revisionHistory: Array.isArray(value.revisionHistory) ? value.revisionHistory : [],
      drift: Array.isArray(value.drift) ? value.drift : [],
      audit: Array.isArray(value.audit)
        ? value.audit.filter(entry => entry && typeof entry === 'object').slice(-AUDIT_LIMIT)
        : [],
      usage: value.usage && typeof value.usage === 'object' ? value.usage : emptySession(sessionId).usage,
      analysis: { ...emptySession(sessionId).analysis, ...(value.analysis || {}) },
    }
  }

  saveSession(state) {
    const next = {
      ...state,
      audit: Array.isArray(state.audit)
        ? state.audit.filter(entry => entry && typeof entry === 'object').slice(-AUDIT_LIMIT)
        : [],
      updatedAt: Date.now(),
    }
    writeJsonAtomic(this.sessionFile(next.sessionId), next)
    return next
  }

  loadPreferences() {
    return readJson(this.preferencesFile, null)
  }

  savePreferences(preferences) {
    writeJsonAtomic(this.preferencesFile, preferences)
    return preferences
  }

  loadMemory() {
    const value = readJson(this.memoryFile, [])
    return Array.isArray(value) ? value : []
  }

  saveMemory(memory) {
    const next = Array.isArray(memory) ? memory : []
    writeJsonAtomic(this.memoryFile, next)
    return next
  }
}
