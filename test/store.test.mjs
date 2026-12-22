import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { DecisionStore, emptySession } from '../src/host/store.js'

test('settings and session state persist without storing chat text', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-decision-'))
  try {
    const store = new DecisionStore({ stateDir: dir, maxVisibleDecisions: 3 })
    store.saveSettings({ maxVisibleDecisions: 4, provider: 'deepseek-official' })
    const state = emptySession('session/with:special')
    state.decisions = [{ id: 'd1', title: '数据存储', evidence: { quote: '先放云端' } }]
    state.lastUserRequest = '帮我做一个记账 APP'
    store.saveSession(state)
    const loaded = new DecisionStore({ stateDir: dir }).loadSession('session/with:special')
    assert.equal(loaded.decisions[0].title, '数据存储')
    assert.equal(loaded.lastUserRequest, '帮我做一个记账 APP')
    assert.equal(loaded.decisions[0].evidence.quote, '先放云端')
    const settings = store.loadSettings()
    assert.equal(settings.maxVisibleDecisions, 4)
    assert.equal(settings.provider, 'deepseek-official')
    store.savePreferences({ totalEdits: 2, dimensionEdits: { practical: 2 } })
    assert.equal(new DecisionStore({ stateDir: dir }).loadPreferences().totalEdits, 2)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('legacy session state without justification still loads', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-decision-'))
  try {
    const store = new DecisionStore({ stateDir: dir })
    const file = store.sessionFile('legacy-session')
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, JSON.stringify({
      sessionId: 'legacy-session',
      decisions: [{
        id: 'd_legacy',
        title: '数据存储',
        mode: 'single',
        options: [
          { id: 'o1', label: '云端数据库', isDefault: true },
          { id: 'o2', label: 'SQLite 本地存储', isDefault: false },
        ],
        defaultOptionIds: ['o1'],
        selectedOptionIds: ['o1'],
        evidence: { quote: '数据先放云端' },
        status: 'detected',
        userModified: false,
      }],
      history: [{ id: 'd_old', title: '旧卡', options: [] }],
    }), 'utf8')
    const loaded = new DecisionStore({ stateDir: dir }).loadSession('legacy-session')
    assert.equal(loaded.decisions.length, 1)
    assert.equal(loaded.decisions[0].title, '数据存储')
    assert.equal(loaded.decisions[0].justification, '')
    assert.equal(loaded.history[0].justification, '')
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('reminder settings have safe defaults and survive invalid patches', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-decision-'))
  try {
    const store = new DecisionStore({ stateDir: dir })
    assert.equal(store.settings.reminderMode, 'ask')
    assert.equal(store.settings.reminderMinPriority, 60)
    assert.equal(store.settings.autoOpenSidebar, false)
    store.saveSettings({ reminderMode: 'toast', reminderMinPriority: 75, autoOpenSidebar: true })
    assert.equal(store.loadSettings().reminderMode, 'toast')
    assert.equal(store.loadSettings().reminderMinPriority, 75)
    assert.equal(store.loadSettings().autoOpenSidebar, true)
    store.saveSettings({ reminderMode: 'bogus', reminderMinPriority: 999, autoOpenSidebar: 'yes' })
    assert.equal(store.settings.reminderMode, 'toast')
    assert.equal(store.settings.reminderMinPriority, 100)
    assert.equal(store.settings.autoOpenSidebar, true)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
