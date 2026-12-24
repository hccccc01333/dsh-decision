window.__ModuleLoader__.load({
  id: '@rainfun/dsh-decision',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useMemo, useRef, useState } = React

    const ID = '@rainfun/dsh-decision'
    const KIND = 'decision-panel'
    const API_BASE = '/api/decision/'
    const CUSTOM_ID = '__custom__'
    const REMINDER_MODES = new Set(['ask', 'sidebar', 'toast', 'both'])
    const REMINDER_ASKED_KEY = 'dsh.decision.reminderAsked'
    const REMINDER_DISMISSED_KEY = 'dsh.decision.reminderDismissed'
    const REMINDER_ACK_KEY = 'dsh.decision.reminderAck.v2'
    const REMINDER_FOCUS_KEY = 'dsh.decision.focus'
    const NOT_FOUND_MESSAGE = '该功能接口不可用（HTTP 404），请重启 DSH 或确认插件已更新。'

    function readStoredJson(key, fallback) {
      try {
        const value = JSON.parse(localStorage.getItem(key) || 'null')
        return value ?? fallback
      } catch {
        return fallback
      }
    }

    function wasDismissed(key) {
      return Boolean(key && readStoredJson(REMINDER_DISMISSED_KEY, {})[key])
    }

    function rememberDismissed(key) {
      if (!key) return
      const entries = Object.entries(readStoredJson(REMINDER_DISMISSED_KEY, {}))
      const next = Object.fromEntries(entries.slice(-49))
      next[key] = Date.now()
      try {
        localStorage.setItem(REMINDER_DISMISSED_KEY, JSON.stringify(next))
      } catch {
        // Dismissal is best-effort; the reminder still stops for this page view.
      }
    }

    function reminderAckKey(sessionId, generationId) {
      return sessionId && generationId ? `${sessionId}:${generationId}` : ''
    }

    function reminderGenerationId(state) {
      if (!state) return ''
      const turn = Number(state.turnCount) || 0
      if (turn > 0) return `turn:${turn}`
      return String(state.activeGenerationId || state.analysis?.generationId || '')
    }

    function wasGenerationAcked(key) {
      return Boolean(key && readStoredJson(REMINDER_ACK_KEY, {})[key])
    }

    function ackGeneration(key) {
      if (!key) return
      const entries = Object.entries(readStoredJson(REMINDER_ACK_KEY, {}))
      const next = Object.fromEntries(entries.slice(-49))
      next[key] = Date.now()
      try {
        localStorage.setItem(REMINDER_ACK_KEY, JSON.stringify(next))
      } catch {
        // Acknowledgement is best-effort; the in-memory view still closes immediately.
      }
    }

    function requestFocus(sessionId, decisionId) {
      if (!sessionId || !decisionId) return
      try {
        localStorage.setItem(REMINDER_FOCUS_KEY, JSON.stringify({ sessionId, decisionId, at: Date.now() }))
      } catch {
        // The sidebar still opens even when focus cannot be remembered.
      }
    }

    function takeFocus(sessionId) {
      const value = readStoredJson(REMINDER_FOCUS_KEY, null)
      if (!value || value.sessionId !== sessionId || !value.decisionId) return ''
      try {
        localStorage.removeItem(REMINDER_FOCUS_KEY)
      } catch {
        // Ignore storage failures.
      }
      return String(value.decisionId)
    }

    function findDecisionAnchor(messageId) {
      const target = String(messageId || '')
      if (!target) return null
      return [...document.querySelectorAll('[data-dsh-decision-anchor]')]
        .find(element => element.getAttribute('data-dsh-decision-anchor') === target) || null
    }

    let governanceSnapshotCache = { sessionId: '', at: 0, payload: null }
    let preflightOverlayState = null
    const preflightOverlayListeners = new Set()
    function setPreflightOverlay(next) {
      preflightOverlayState = next
      for (const listener of preflightOverlayListeners) listener(next)
    }
    async function getGovernanceSnapshot(sessionId) {
      const now = Date.now()
      if (governanceSnapshotCache.sessionId === sessionId && governanceSnapshotCache.payload && now - governanceSnapshotCache.at < 2000) {
        return governanceSnapshotCache.payload
      }
      const payload = await request('session', { params: { sessionId } })
      governanceSnapshotCache = { sessionId, at: Date.now(), payload }
      return payload
    }

    const CSS = `
      .dsh-decision-panel{--dsh-border-subtle:var(--dsw-alias-border-l1,rgba(128,128,128,.24));--dsh-border-strong:color-mix(in srgb,var(--dsw-alias-label-secondary,currentColor) 48%,var(--dsw-alias-border-l1,transparent));--dsh-surface-subtle:var(--dsw-alias-bg-layer-1,rgba(128,128,128,.06));--dsh-bg-primary:var(--dsw-alias-bg-base,Canvas);--dsh-text-secondary:var(--dsw-alias-label-secondary,color-mix(in srgb,currentColor 64%,transparent));--dsh-accent-bg:var(--dsw-alias-link,#2f6fed);--dsh-accent-bg-hover:color-mix(in srgb,var(--dsw-alias-link,#2f6fed) 84%,#000);display:flex;flex-direction:column;gap:12px;padding:14px 14px 16px;color:var(--dsw-alias-label-primary,inherit);font-family:inherit;font-size:var(--dsh-content-font-size,13px);line-height:1.55;overflow:auto;height:100%;box-sizing:border-box}
      .dsh-decision-panel *{box-sizing:border-box}
      .ddp-head{display:flex;align-items:flex-start;justify-content:space-between;gap:10px;position:sticky;top:-16px;z-index:8;margin:-16px -14px 0;padding:16px 14px 10px;background:var(--dsh-bg-primary,Canvas);border-bottom:1px solid var(--dsh-border-subtle,rgba(128,128,128,.16));box-shadow:0 4px 12px rgba(15,23,42,.06);backdrop-filter:none}
      .ddp-title{margin:0;font-size:15px;font-weight:650;letter-spacing:.01em}
      .ddp-sub{display:flex;align-items:center;gap:7px;margin-top:3px;color:var(--dsh-text-secondary,color-mix(in srgb,currentColor 62%,transparent));font-size:12px}
      .ddp-dot{width:7px;height:7px;border-radius:99px;background:#8b93a1;flex:none}
      .ddp-dot[data-state=analyzing]{background:#4f8cff;animation:ddp-pulse 1.1s ease-in-out infinite}
      .ddp-dot[data-state=completed]{background:#2eaa72}
      .ddp-dot[data-state=error]{background:#e55353}
      .ddp-dot[data-state=applied],.ddp-dot[data-state=applying]{background:#c58a2b}
      .ddp-actions{display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end}
      .ddp-btn{appearance:none;border:1px solid var(--dsh-border-subtle,rgba(128,128,128,.28));background:transparent;color:inherit;border-radius:8px;min-height:28px;padding:5px 10px;font:inherit;font-size:12px;cursor:pointer;white-space:nowrap}
      .ddp-btn:hover:not(:disabled){background:var(--dsh-surface-subtle,rgba(128,128,128,.09))}
      .ddp-btn:disabled{opacity:.42;cursor:default}
      .ddp-btn.primary{background:var(--dsh-accent-bg,#2f6fed);border-color:transparent;color:#fff;font-weight:600}
      .ddp-btn.primary:hover:not(:disabled){background:var(--dsh-accent-bg-hover,#245fd4)}
      .ddp-btn.ghost{padding:3px 6px;border-color:transparent;color:var(--dsh-text-secondary,color-mix(in srgb,currentColor 64%,transparent))}
      .ddp-btn.ghost:hover{color:inherit}
      .ddp-card{border:1px solid var(--dsh-border-subtle,rgba(128,128,128,.24));border-radius:12px;padding:12px;background:var(--dsh-surface-subtle,rgba(128,128,128,.045));transition:border-color .16s ease,background .16s ease}
      .ddp-card[data-edited=true]{border-color:color-mix(in srgb,var(--dsh-accent-bg,#2f6fed) 55%,transparent);background:color-mix(in srgb,var(--dsh-accent-bg,#2f6fed) 6%,transparent)}
      .ddp-card[data-status=verified]{border-color:rgba(46,170,114,.5)}
      .ddp-card[data-status=not_followed]{border-color:rgba(229,83,83,.55)}
      .ddp-card-top{display:flex;align-items:flex-start;justify-content:space-between;gap:8px;flex-wrap:wrap;min-width:0}
      .ddp-card-title{font-weight:650;font-size:13px;min-width:0;flex:1 1 140px;overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
      .ddp-badge{font-size:10px;padding:1px 6px;border-radius:99px;border:1px solid var(--dsh-border-subtle,rgba(128,128,128,.28));color:var(--dsh-text-secondary,color-mix(in srgb,currentColor 62%,transparent));white-space:nowrap}
      .ddp-badge.default{border-color:transparent;background:var(--dsh-surface-subtle,rgba(128,128,128,.12));color:inherit}
      .ddp-badge.verified{border-color:rgba(46,170,114,.45);color:#2eaa72}
      .ddp-badge.not_followed,.ddp-badge.error{border-color:rgba(229,83,83,.45);color:#d94b4b}
      .ddp-explain{margin:4px 0 9px;color:var(--dsh-text-secondary,color-mix(in srgb,currentColor 68%,transparent));font-size:12px;overflow-wrap:anywhere}
      .ddp-justify{margin:4px 0 9px;padding:6px 8px;border-left:2px solid var(--dsh-border-subtle,rgba(128,128,128,.3));color:var(--dsh-text-secondary,color-mix(in srgb,currentColor 72%,transparent));font-size:12px;font-style:italic;overflow-wrap:anywhere}
      .ddp-preview{margin:0 0 12px;padding:10px;border:1px dashed var(--dsh-border-subtle,rgba(128,128,128,.3));border-radius:11px;background:var(--dsh-surface-subtle,rgba(128,128,128,.05))}
      .ddp-preview-title{font-size:12px;font-weight:650;margin-bottom:2px}
      .ddp-preview-sub{font-size:11px;color:var(--dsh-text-secondary,color-mix(in srgb,currentColor 62%,transparent));margin-bottom:6px}
      .ddp-preview-item{padding:7px 8px;border-radius:8px;background:var(--dsh-bg-primary,Canvas);margin-top:5px}
      .ddp-preview-item strong{font-size:12px}
      .ddp-preview-item p{margin:3px 0;font-size:11px;color:var(--dsh-text-secondary,color-mix(in srgb,currentColor 66%,transparent))}
      .ddp-preview-options{display:flex;gap:5px;flex-wrap:wrap;margin-top:4px}
      .ddp-preview-option{font:inherit;font-size:11px;min-height:24px;padding:3px 7px;border:0;cursor:pointer;border-radius:6px;background:var(--dsh-surface-subtle,rgba(128,128,128,.1));color:var(--dsh-text-secondary,color-mix(in srgb,currentColor 70%,transparent))}
      .ddp-preview-option.default{color:var(--dsh-text-primary,inherit);background:var(--dsh-surface-subtle,rgba(128,128,128,.18));font-weight:600}
      .ddp-drift{margin:0 0 12px;padding:9px 10px;border:1px solid rgba(229,83,83,.35);border-radius:11px;background:rgba(229,83,83,.05)}
      .ddp-drift-title{font-size:12px;font-weight:650;color:#d94b4b;margin-bottom:5px}
      .ddp-drift-hint{font-size:11px;line-height:1.5;color:var(--dsh-text-secondary,color-mix(in srgb,currentColor 65%,transparent));margin-bottom:5px}
      .ddp-drift-item{font-size:11px;padding:4px 0;border-top:1px solid rgba(229,83,83,.15)}
      .ddp-drift-item strong{font-size:11px}
      .ddp-drift-item span{color:var(--dsh-text-secondary,color-mix(in srgb,currentColor 65%,transparent))}
      .ddp-graph-summary{margin:0 0 10px;font-size:11px;color:var(--dsh-text-secondary,color-mix(in srgb,currentColor 62%,transparent))}
      .ddp-graph-legend{display:flex;flex-wrap:wrap;gap:10px;align-items:center;font-size:11px;color:var(--dsh-text-secondary,color-mix(in srgb,currentColor 62%,transparent))}
      .ddp-graph-legend-item{display:inline-flex;align-items:center;gap:4px}
      .ddp-graph-legend-dot{display:inline-block;width:8px;height:8px;border-radius:99px;flex:none}
      .ddp-tabs{display:flex;gap:4px;margin:0 0 12px;flex-wrap:wrap}
      .ddp-tab{appearance:none;border:1px solid var(--dsh-border-subtle,rgba(128,128,128,.25));background:transparent;color:var(--dsh-text-secondary,color-mix(in srgb,currentColor 68%,transparent));font:inherit;font-size:12px;min-height:28px;padding:4px 10px;border-radius:99px;cursor:pointer}
      .ddp-tab[data-active=true]{background:var(--dsw-alias-link,#2f6fed);border-color:transparent;color:#fff;font-weight:650}
      .ddp-tab-count{opacity:.75;margin-left:3px}
      .ddp-panel,.ddp-tabpanel{display:flex;flex-direction:column;gap:8px;min-width:0}
      .ddp-panel h3{margin:0 0 4px;font-size:13px}
      .ddp-panel-empty{font-size:12px;color:var(--dsh-text-secondary,color-mix(in srgb,currentColor 62%,transparent));min-width:0;overflow-wrap:anywhere}
      .ddp-panel-item{padding:8px 9px;border:1px solid var(--dsh-border-subtle,rgba(128,128,128,.2));border-radius:9px;background:var(--dsh-bg-primary,Canvas);font-size:11px;min-width:0;overflow-wrap:anywhere}
      .ddp-panel-item strong{font-size:12px}
      .ddp-panel-item .meta{color:var(--dsh-text-secondary,color-mix(in srgb,currentColor 60%,transparent));margin-top:3px;overflow-wrap:anywhere}
      .ddp-panel-item .ddp-drift-item{padding:2px 0;border:0}
      .ddp-graph-scroll{max-width:100%;overflow-x:auto;border:1px solid var(--dsh-border-subtle,rgba(128,128,128,.2));border-radius:11px;background:var(--dsh-bg-primary,Canvas)}
      .ddp-graph-svg{display:block;flex:none;margin:0 auto;max-width:none;background:transparent}
      .ddp-graph-node:focus{outline:none}
      .ddp-graph-node:focus rect{stroke:#f59e0b;stroke-width:3}
      .ddp-policy-text{width:100%;min-height:220px;font:11px ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;line-height:1.5;resize:vertical}
      .ddp-template-list{display:flex;flex-direction:column;gap:4px;font-size:11px;line-height:1.5;color:var(--dsh-text-secondary,color-mix(in srgb,currentColor 64%,transparent))}
      .ddp-template-list strong{color:inherit}
      .ddp-details{border:1px solid var(--dsh-border-subtle,rgba(128,128,128,.2));border-radius:8px;padding:7px 9px;background:var(--dsh-surface-subtle,rgba(128,128,128,.04));font-size:11px;line-height:1.5;min-width:0;overflow-wrap:anywhere}
      .ddp-details>summary{cursor:pointer;color:var(--dsh-text-secondary,color-mix(in srgb,currentColor 68%,transparent))}
      .ddp-details[open]>summary{margin-bottom:6px}
      .ddp-panel-actions{display:flex;gap:6px;align-items:center;margin-top:6px;flex-wrap:wrap}
      .ddp-panel-msg{font-size:11px;color:var(--dsh-text-secondary,color-mix(in srgb,currentColor 68%,transparent));overflow-wrap:anywhere}
      .ddp-panel-error{font-size:11px;color:#d94b4b;overflow-wrap:anywhere}
      .ddp-rule-wizard{gap:10px}
      .ddp-scope-note{border-color:rgba(47,111,237,.28)}
      .ddp-rule-step{border-top:1px solid var(--dsh-border-subtle,rgba(128,128,128,.2));padding-top:9px}
      .ddp-rule-step h4{margin:0 0 6px;font-size:12px}
      .ddp-rule-presets{display:flex;flex-direction:column;gap:6px}
      .ddp-rule-preset{display:block;width:100%;text-align:left;border:1px solid var(--dsh-border-subtle,rgba(128,128,128,.24));border-radius:10px;padding:8px 9px;background:transparent;color:inherit;font:inherit;cursor:pointer}
      .ddp-rule-preset:hover{background:var(--dsh-surface-subtle,rgba(128,128,128,.08))}
      .ddp-rule-preset[data-active=true]{border-color:var(--dsw-alias-link,#2f6fed);background:var(--dsh-surface-subtle,rgba(47,111,237,.07));box-shadow:0 0 0 1px var(--dsw-alias-link,#2f6fed)}
      .ddp-rule-preset-head{display:flex;align-items:center;gap:6px;margin-bottom:2px}
      .ddp-rule-row{display:flex;align-items:flex-start;justify-content:space-between;gap:8px;padding:7px 0;border-top:1px solid var(--dsh-border-subtle,rgba(128,128,128,.14))}
      .ddp-rule-copy{min-width:0;flex:1}
      .ddp-rule-copy strong{font-size:11px}
      .ddp-rule-copy .meta{font-size:10px;color:var(--dsh-text-secondary,color-mix(in srgb,currentColor 64%,transparent));line-height:1.4}
      .ddp-rule-seg{display:inline-flex;flex:none;border:1px solid var(--dsh-border-subtle,rgba(128,128,128,.28));border-radius:8px;overflow:hidden}
      .ddp-rule-seg-btn{appearance:none;border:0;background:transparent;padding:3px 6px;min-height:28px;font:inherit;font-size:10px;color:var(--dsh-text-secondary,color-mix(in srgb,currentColor 70%,transparent));cursor:pointer;white-space:nowrap}
      .ddp-rule-seg-btn[data-active=true]{background:var(--dsw-alias-link,#2f6fed);color:#fff}
      .ddp-rule-summary{display:flex;flex-direction:column;gap:3px;padding:8px 9px;border-radius:9px;background:var(--dsh-surface-subtle,rgba(128,128,128,.06));font-size:11px;line-height:1.5;overflow-wrap:anywhere}
      .ddp-impact-map{gap:9px}
      .ddp-map-goal{padding:9px 10px;border-radius:10px;background:var(--dsh-surface-subtle,rgba(47,111,237,.08));border:1px solid rgba(47,111,237,.22)}
      .ddp-map-eyebrow{font-size:10px;color:var(--dsh-text-secondary,color-mix(in srgb,currentColor 62%,transparent));margin-bottom:2px}
      .ddp-map-goal-text{font-size:12px;white-space:normal;overflow-wrap:anywhere}
      .ddp-map-section-title{font-size:11px;color:var(--dsh-text-secondary,color-mix(in srgb,currentColor 64%,transparent));margin-top:2px}
      .ddp-map-list{display:flex;flex-direction:column;gap:8px;padding-left:14px;border-left:2px solid var(--dsh-border-subtle,rgba(128,128,128,.28));margin-left:4px}
      .ddp-map-card{position:relative;padding:8px 9px;border:1px solid var(--dsh-border-subtle,rgba(128,128,128,.22));border-radius:10px;background:var(--dsh-bg-primary,Canvas);overflow-wrap:anywhere}
      .ddp-map-card::before{content:'';position:absolute;left:-19px;top:15px;width:8px;height:8px;border-radius:50%;background:var(--dsw-alias-link,#2f6fed);box-shadow:0 0 0 2px var(--dsh-bg-primary,Canvas)}
      .ddp-map-card-head{display:flex;align-items:flex-start;gap:6px;flex-wrap:wrap}
      .ddp-map-card-head strong{font-size:12px;flex:1;min-width:0}
      .ddp-map-index{font-size:10px;color:var(--dsh-text-secondary,color-mix(in srgb,currentColor 60%,transparent));padding-top:2px}
      .ddp-map-choice{font-size:11px;margin-top:4px;color:var(--dsh-text-primary,inherit)}
      .ddp-map-why{font-size:10px;margin:4px 0 0;color:var(--dsh-text-secondary,color-mix(in srgb,currentColor 62%,transparent));line-height:1.45}
      .ddp-map-links{margin-top:5px;padding-top:5px;border-top:1px dashed var(--dsh-border-subtle,rgba(128,128,128,.2));font-size:10px;line-height:1.5}
      .ddp-map-links.none{color:var(--dsh-text-secondary,color-mix(in srgb,currentColor 58%,transparent));border-top:0;padding-top:2px}
      .ddp-map-link-row b{font-weight:600}
      .ddp-map-infer{color:#b45309;margin-top:3px}
      .ddp-map-conflict{padding:8px 9px;border-radius:10px;border:1px solid rgba(229,83,83,.35);background:rgba(229,83,83,.06);font-size:11px;line-height:1.5}
      .ddp-map-conflict strong{color:#d94b4b}
      .ddp-map-replan{padding:8px 9px;border-radius:10px;border:1px solid var(--dsh-border-subtle,rgba(128,128,128,.2));font-size:11px;line-height:1.5}
      .ddp-map-card-actions{display:flex;justify-content:flex-end;margin-top:5px}
      .ddp-memory-group{margin-top:6px}
      .ddp-memory-group h4{margin:0 0 5px;font-size:12px}
      .ddp-memory-policy{border-color:rgba(47,111,237,.28)}
      .ddp-future-view{display:flex;flex-direction:column;gap:8px;min-width:0}
      .ddp-options{display:flex;flex-direction:column;gap:4px}
      .ddp-option{display:flex;align-items:flex-start;gap:8px;width:100%;text-align:left;appearance:none;border:1px solid transparent;background:transparent;color:inherit;padding:7px 8px;border-radius:8px;cursor:pointer;font:inherit}
      .ddp-option:hover{background:var(--dsh-surface-subtle,rgba(128,128,128,.09))}
      .ddp-option[data-selected=true]{background:color-mix(in srgb,var(--dsh-accent-bg,#2f6fed) 10%,transparent);border-color:color-mix(in srgb,var(--dsh-accent-bg,#2f6fed) 35%,transparent)}
      .ddp-mark{width:15px;height:15px;border:1px solid var(--dsh-border-strong,rgba(128,128,128,.55));border-radius:99px;flex:none;margin-top:2px;display:grid;place-items:center}
      .ddp-option[data-multiple=true] .ddp-mark{border-radius:4px}
      .ddp-option[data-selected=true] .ddp-mark{background:var(--dsh-accent-bg,#2f6fed);border-color:transparent}
      .ddp-option[data-selected=true] .ddp-mark:after{content:"";width:5px;height:8px;border:solid #fff;border-width:0 2px 2px 0;transform:rotate(42deg) translate(-1px,-1px)}
      .ddp-option[data-multiple=true][data-selected=true] .ddp-mark:after{width:7px;height:4px;border-width:0 0 2px 2px;transform:rotate(-45deg) translate(1px,-1px)}
      .ddp-option-body{min-width:0;flex:1}
      .ddp-option-label{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
      .ddp-option-desc,.ddp-option-tradeoff{font-size:11px;color:var(--dsh-text-secondary,color-mix(in srgb,currentColor 60%,transparent));margin-top:2px}
      .ddp-custom{margin-top:7px;display:flex;flex-direction:column;gap:5px}
      .ddp-input{width:100%;border:1px solid var(--dsh-border-subtle,rgba(128,128,128,.28));border-radius:8px;padding:6px 8px;background:var(--dsh-bg-primary,Canvas);color:inherit;font:inherit;font-size:12px}
      .ddp-input:focus{outline:2px solid color-mix(in srgb,var(--dsh-accent-bg,#2f6fed) 38%,transparent);outline-offset:-1px}
      .ddp-meta{display:flex;align-items:center;gap:4px;margin-top:8px;flex-wrap:wrap;min-width:0}
      .ddp-evidence{margin-top:8px;border-left:2px solid var(--dsh-border-subtle,rgba(128,128,128,.3));padding:5px 8px;color:var(--dsh-text-secondary,color-mix(in srgb,currentColor 66%,transparent));font-size:12px;white-space:pre-wrap;min-width:0;overflow-wrap:anywhere}
      .ddp-explore{margin-top:7px;padding:8px;border-radius:8px;background:var(--dsh-surface-subtle,rgba(128,128,128,.08));font-size:12px}
      .ddp-empty{padding:26px 14px;text-align:center;color:var(--dsh-text-secondary,color-mix(in srgb,currentColor 62%,transparent));border:1px dashed var(--dsh-border-subtle,rgba(128,128,128,.3));border-radius:12px}
      .ddp-empty strong{display:block;color:inherit;font-size:13px;margin-bottom:4px}
      .ddp-more{font-size:12px;color:var(--dsh-text-secondary,color-mix(in srgb,currentColor 62%,transparent));text-align:center;padding:2px}
      .ddp-footer{position:static;flex:none;margin:0;padding:12px 0 0;border-top:1px solid var(--dsh-border-subtle,rgba(128,128,128,.24));background:transparent}
      .ddp-footer-row{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
      .ddp-count{font-size:12px;color:var(--dsh-text-secondary,color-mix(in srgb,currentColor 66%,transparent))}
      .ddp-count b{color:inherit}
      .ddp-usage{font-size:11px;color:var(--dsh-text-secondary);margin-top:2px;font-variant-numeric:tabular-nums}
      .ddp-stage{font-size:10px;padding:1px 6px;border-radius:99px;border:1px solid var(--dsh-border-subtle,rgba(128,128,128,.24));color:var(--dsh-text-secondary)}
      .ddp-coverage-hint{font-size:11px;line-height:1.5;color:var(--dsh-text-secondary);padding:2px 2px 0;overflow-wrap:anywhere}
      .ddp-note{min-height:52px;resize:vertical;line-height:1.5}
      .ddp-pref{font-size:10px;color:var(--dsh-text-secondary);margin-top:2px}
      .ddp-error{margin:0;padding:8px 10px;border-radius:8px;border:1px solid rgba(229,83,83,.35);background:rgba(229,83,83,.08);color:#d94b4b;font-size:12px;white-space:pre-wrap;overflow-wrap:anywhere}
      .ddp-notice{margin:0;padding:7px 10px;border-radius:8px;background:rgba(46,170,114,.1);color:#2eaa72;font-size:12px;overflow-wrap:anywhere}
      .ddp-settings{display:flex;flex-direction:column;gap:8px;padding:10px;border:1px solid var(--dsh-border-subtle,rgba(128,128,128,.24));border-radius:10px;background:var(--dsh-surface-subtle,rgba(128,128,128,.04))}
      .ddp-field{display:flex;flex-direction:column;gap:3px;font-size:11px;color:var(--dsh-text-secondary,color-mix(in srgb,currentColor 64%,transparent))}
      .ddp-row{display:flex;gap:8px;align-items:center}
      .ddp-row>*{flex:1}
      .ddp-switch{display:flex;align-items:center;gap:6px;font-size:12px;color:inherit}
      .ddp-history{margin-top:6px;font-size:11px;color:var(--dsh-text-secondary,color-mix(in srgb,currentColor 62%,transparent));overflow-wrap:anywhere}
      .ddp-reminder{position:fixed;right:16px;bottom:16px;z-index:45;width:min(360px,calc(100vw - 32px));pointer-events:auto;border:1px solid var(--dsw-alias-border-l1,rgba(128,128,128,.28));border-radius:12px;padding:12px;background:var(--dsw-alias-bg-base,Canvas);color:var(--dsw-alias-label-primary,inherit);box-shadow:0 10px 32px rgba(0,0,0,.2);font-family:inherit;font-size:13px;line-height:1.5}
      .ddp-reminder strong{display:block;font-size:13px;font-weight:650;margin-bottom:4px}
      .ddp-reminder-body{margin:0 0 8px;font-size:12px;color:var(--dsw-alias-label-secondary,color-mix(in srgb,currentColor 68%,transparent))}
      .ddp-reminder-meta{margin:0 0 8px;font-size:11px;color:var(--dsw-alias-label-secondary,color-mix(in srgb,currentColor 60%,transparent))}
      .ddp-reminder-actions{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}
      .ddp-reminder-btn{appearance:none;border:1px solid var(--dsw-alias-border-l1,rgba(128,128,128,.28));background:transparent;color:inherit;border-radius:8px;padding:5px 9px;font:inherit;font-size:12px;cursor:pointer}
      .ddp-reminder-btn:hover{background:var(--dsw-alias-bg-layer-1,rgba(128,128,128,.09))}
      .ddp-reminder-btn.primary{background:var(--dsw-alias-link,#2f6fed);border-color:transparent;color:#fff;font-weight:600}
      .ddp-checkpoint{z-index:70;width:min(390px,calc(100vw - 32px));border-left:4px solid #f59e0b}
      .ddp-checkpoint .ddp-checkpoint-kicker{display:inline-flex;align-items:center;gap:4px;font-size:10px;font-weight:700;letter-spacing:.4px;color:#b45309;background:rgba(245,158,11,.14);padding:2px 7px;border-radius:999px;margin-bottom:6px}
      .ddp-checkpoint .ddp-checkpoint-title{display:block;font-size:14px;font-weight:720;margin-bottom:4px}
      .ddp-checkpoint .ddp-checkpoint-message{margin:0 0 8px;font-size:12px;line-height:1.55;color:var(--dsh-text-secondary,color-mix(in srgb,currentColor 70%,transparent))}
      .ddp-checkpoint-choices{display:flex;flex-direction:column;gap:6px}
      .ddp-checkpoint-choice{display:flex;flex-direction:column;align-items:flex-start;gap:1px;width:100%;text-align:left;padding:8px 10px;border-radius:10px;border:1px solid var(--dsh-border-subtle,rgba(128,128,128,.26));background:var(--dsh-bg-primary,Canvas);color:inherit;font:inherit;cursor:pointer}
      .ddp-checkpoint-choice:hover{border-color:var(--dsw-alias-link,#2f6fed)}
      .ddp-checkpoint-choice.primary{background:var(--dsw-alias-link,#2f6fed);border-color:transparent;color:#fff}
      .ddp-checkpoint-choice.ghost{background:transparent;color:var(--dsh-text-secondary,color-mix(in srgb,currentColor 68%,transparent))}
      .ddp-checkpoint-choice strong{font-size:12px;font-weight:650;margin:0}
      .ddp-checkpoint-choice span{font-size:10.5px;opacity:.78;line-height:1.4}
      .ddp-checkpoint-foot{margin-top:7px;font-size:10px;color:var(--dsh-text-secondary,color-mix(in srgb,currentColor 58%,transparent))}
      .ddp-reminder-kicker{font-size:10px;font-weight:700;letter-spacing:.2px;color:var(--dsw-alias-link,#2f6fed);margin-bottom:4px}
      .ddp-toolbar-preflight{display:inline-flex;align-items:center;gap:4px;height:28px;padding:0 9px;border:0;border-radius:var(--dsw-radius-sm,7px);background:transparent;color:var(--dsw-alias-label-secondary,color-mix(in srgb,currentColor 68%,transparent));font:inherit;font-size:13px;line-height:20px;font-weight:500;white-space:nowrap;cursor:pointer}
      .ddp-toolbar-preflight:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.12));color:var(--dsw-alias-label-primary,inherit)}
      .ddp-toolbar-preflight:focus-visible{outline:none;box-shadow:0 0 0 2px var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary,#2f6fed))}
      .ddp-toolbar-preflight:disabled{opacity:.55;cursor:default}
      .ddp-preflight-spark{font-size:12px;line-height:1;color:var(--dsw-alias-state-business-primary,#2f6fed)}
      .ddp-preflight-backdrop{position:fixed;inset:0;z-index:66;display:flex;align-items:center;justify-content:center;padding:18px;background:rgba(8,12,22,.38);backdrop-filter:blur(2px);box-sizing:border-box}
      .ddp-preflight-panel{width:min(560px,100%);max-height:min(82vh,680px);overflow:auto;box-sizing:border-box;border:1px solid rgba(47,111,237,.28);border-top:3px solid var(--dsw-alias-link,#2f6fed);border-radius:16px;padding:0 16px 16px;background:var(--dsw-alias-bg-base,Canvas);color:inherit;box-shadow:0 24px 70px rgba(0,0,0,.32);font-family:inherit;font-size:13px;line-height:1.55;pointer-events:auto}
      .ddp-preflight-head{display:flex;align-items:center;justify-content:space-between;gap:8px;position:sticky;top:0;z-index:2;background:var(--dsw-alias-bg-base,Canvas);padding:14px 0 8px;margin-bottom:4px}
      .ddp-preflight-footer{display:flex;align-items:center;gap:8px;position:sticky;bottom:-16px;z-index:2;background:var(--dsw-alias-bg-base,Canvas);padding:12px 0 0;margin-top:10px;border-top:1px solid var(--dsh-border-subtle,rgba(128,128,128,.18))}
      .ddp-preflight-close{appearance:none;border:0;background:transparent;color:var(--dsh-text-secondary,color-mix(in srgb,currentColor 60%,transparent));font-size:17px;line-height:1;width:26px;height:26px;border-radius:8px;cursor:pointer;display:inline-flex;align-items:center;justify-content:center}
      .ddp-preflight-close:hover{background:var(--dsh-surface-subtle,rgba(128,128,128,.1));color:inherit}
      .ddp-preflight-panel .ddp-checkpoint-kicker{color:var(--dsw-alias-link,#2f6fed);background:rgba(47,111,237,.12)}
      .ddp-preflight-item{padding:8px 9px;margin-top:6px;border:1px solid var(--dsh-border-subtle,rgba(128,128,128,.2));border-radius:10px;background:var(--dsh-bg-primary,Canvas)}
      .ddp-preflight-item strong{display:block;font-size:12.5px;margin-bottom:3px}
      .ddp-preflight-item .meta{font-size:11px;line-height:1.5;color:var(--dsh-text-secondary,color-mix(in srgb,currentColor 66%,transparent));margin-bottom:5px}
      .ddp-preflight-options{display:flex;flex-direction:column;gap:4px}
      .ddp-preflight-option{appearance:none;text-align:left;padding:6px 8px;border-radius:8px;border:1px solid var(--dsh-border-subtle,rgba(128,128,128,.24));background:transparent;color:inherit;font:inherit;font-size:11px;cursor:pointer}
      .ddp-preflight-option[data-active=true]{border-color:var(--dsw-alias-link,#2f6fed);background:color-mix(in srgb,var(--dsw-alias-link,#2f6fed) 10%,transparent);font-weight:600}
      .ddp-msg-action{appearance:none;border:0;background:transparent;color:var(--dsw-alias-label-secondary,color-mix(in srgb,currentColor 62%,transparent));font:inherit;font-size:11px;cursor:pointer;padding:2px 6px;border-radius:6px}
      .ddp-msg-action:hover{color:inherit;background:var(--dsw-alias-bg-layer-1,rgba(128,128,128,.12))}
      .ddp-msg-governance{display:inline-flex;gap:4px;align-items:center;flex-wrap:wrap}
      .ddp-msg-chip{appearance:none;border:1px solid var(--dsh-border-subtle,rgba(128,128,128,.28));background:transparent;color:var(--dsh-text-secondary,color-mix(in srgb,currentColor 68%,transparent));font:inherit;font-size:11px;line-height:1.5;min-height:24px;padding:3px 8px;border-radius:99px;cursor:pointer;white-space:nowrap}
      .ddp-msg-chip:hover{color:inherit;background:var(--dsh-surface-subtle,rgba(128,128,128,.12))}
      .ddp-msg-chip.warn{color:#b45309;border-color:rgba(180,83,9,.4)}
      .ddp-msg-chip.danger{color:#d94b4b;border-color:rgba(229,83,83,.4)}
      .ddp-input-governance-anchor{height:0;pointer-events:none}
      .ddp-input-governance{position:absolute;bottom:8px;right:8px;left:auto;max-width:calc(100% - 16px);box-sizing:border-box;display:flex;gap:5px;align-items:center;flex-wrap:wrap;padding:4px 8px;border:1px solid var(--dsh-border-subtle,rgba(128,128,128,.24));border-radius:10px;background:var(--dsw-alias-bg-base,var(--dsh-bg-primary,Canvas));box-shadow:0 3px 12px rgba(0,0,0,.14);font-size:11px;line-height:1.35;color:var(--dsh-text-secondary,color-mix(in srgb,currentColor 72%,transparent));pointer-events:auto}
      .ddp-input-governance .ddp-msg-chip{max-width:190px;overflow:hidden;text-overflow:ellipsis}
      .ddp-gov-label{font-size:10px;opacity:.75;margin-right:1px}
      .ddp-btn:focus-visible,.ddp-tab:focus-visible,.ddp-option:focus-visible,.ddp-msg-chip:focus-visible,.ddp-preview-option:focus-visible,.ddp-reminder-btn:focus-visible{outline:2px solid var(--dsw-alias-link,#2f6fed);outline-offset:2px}
      @keyframes ddp-pulse{0%,100%{opacity:.45}50%{opacity:1}}
      /* 2.6 visual polish: quieter hierarchy, stronger cards, clearer actions */
      .dsh-decision-panel{gap:14px;padding:16px 14px 20px;background:linear-gradient(180deg,color-mix(in srgb,var(--dsw-alias-bg-base,Canvas) 97%,var(--dsw-alias-link,#2f6fed) 3%),var(--dsw-alias-bg-base,Canvas))}
      .ddp-title{font-size:18px;font-weight:750;letter-spacing:-.2px}
      .ddp-sub{font-size:11px;gap:5px}
      .ddp-tabs{gap:4px;padding:4px;border:1px solid var(--dsh-border-subtle,rgba(128,128,128,.2));border-radius:13px;background:var(--dsh-surface-subtle,rgba(128,128,128,.06))}
      .ddp-tab{border:0;background:transparent;border-radius:9px;padding:5px 10px;min-height:30px;font-size:12px;font-weight:550;color:var(--dsh-text-secondary,color-mix(in srgb,currentColor 66%,transparent))}
      .ddp-tab[data-active=true]{background:var(--dsw-alias-link,#2f6fed);color:#fff;box-shadow:0 2px 6px rgba(47,111,237,.28);font-weight:650}
      .ddp-tab-count{opacity:.8;margin-left:3px;font-size:10px}
      .ddp-btn{border-radius:9px;min-height:30px;padding:5px 11px;font-size:12px;font-weight:550;background:var(--dsh-bg-primary,Canvas);box-shadow:0 1px 2px rgba(15,23,42,.04)}
      .ddp-btn.ghost{min-height:28px;padding:4px 9px;border-color:var(--dsh-border-subtle,rgba(128,128,128,.24));background:var(--dsh-bg-primary,Canvas);color:var(--dsh-text-secondary,color-mix(in srgb,currentColor 72%,transparent))}
      .ddp-btn.ghost:hover{color:inherit;border-color:var(--dsw-alias-link,#2f6fed);background:var(--dsh-surface-subtle,rgba(128,128,128,.06))}
      .ddp-btn.primary{background:linear-gradient(135deg,var(--dsw-alias-link,#2f6fed),color-mix(in srgb,var(--dsw-alias-link,#2f6fed) 78%,#7c3aed));border-color:transparent;color:#fff;box-shadow:0 2px 8px rgba(47,111,237,.25)}
      .ddp-btn.primary:disabled{opacity:.5;box-shadow:none}
      .ddp-flow-hint{display:flex;gap:8px;align-items:flex-start;padding:9px 11px;border-radius:12px;border:1px solid rgba(47,111,237,.2);background:linear-gradient(135deg,rgba(47,111,237,.09),rgba(124,58,237,.05));font-size:11px;line-height:1.55;color:var(--dsh-text-secondary,color-mix(in srgb,currentColor 74%,transparent))}
      .ddp-flow-hint strong{color:var(--dsh-text-primary,inherit);font-weight:650}
      .ddp-flow-icon{flex:none;display:inline-flex;align-items:center;justify-content:center;width:18px;height:18px;border-radius:50%;background:var(--dsw-alias-link,#2f6fed);color:#fff;font-size:11px;font-weight:700;margin-top:1px}
      .ddp-card{padding:14px;border-radius:16px;background:var(--dsh-bg-primary,Canvas);border:1px solid var(--dsh-border-subtle,rgba(128,128,128,.2));box-shadow:0 3px 12px rgba(15,23,42,.05);gap:0}
      .ddp-card:hover{border-color:color-mix(in srgb,var(--dsw-alias-link,#2f6fed) 32%,var(--dsh-border-subtle,rgba(128,128,128,.2)))}
      .ddp-card-top{align-items:flex-start;gap:10px}
      .ddp-card-head-main{display:flex;gap:10px;align-items:flex-start;min-width:0;flex:1}
      .ddp-priority-ring{position:relative;flex:none;width:46px;height:46px;display:flex;align-items:center;justify-content:center;color:var(--dsw-alias-link,#2f6fed)}
      .ddp-priority-ring svg{display:block;overflow:visible}
      .ddp-ring-value{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:9.5px;font-weight:750;color:var(--dsh-text-primary,inherit);letter-spacing:-.2px}
      .ddp-title-block{min-width:0;flex:1}
      .ddp-eyebrow-row{display:flex;align-items:center;gap:5px;flex-wrap:wrap;margin-bottom:2px}
      .ddp-eyebrow{font-size:10px;font-weight:600;letter-spacing:.2px;color:var(--dsh-text-secondary,color-mix(in srgb,currentColor 62%,transparent));text-transform:none}
      .ddp-card-title{font-size:15.5px;font-weight:720;line-height:1.35;letter-spacing:-.1px}
      .ddp-explain{font-size:12.5px;margin:9px 0 0;line-height:1.6;color:var(--dsh-text-secondary,color-mix(in srgb,currentColor 74%,transparent))}
      .ddp-justify{margin:9px 0 10px;padding:10px 12px;border-left:3px solid var(--dsw-alias-link,#2f6fed);border-radius:0 11px 11px 0;background:color-mix(in srgb,var(--dsw-alias-link,#2f6fed) 6%,transparent);font-size:12.5px;font-style:normal;line-height:1.6;color:var(--dsh-text-secondary,color-mix(in srgb,currentColor 78%,transparent))}
      .ddp-options{gap:6px;margin-top:10px}
      .ddp-option{padding:9px 10px;border:1px solid var(--dsh-border-subtle,rgba(128,128,128,.2));border-radius:11px;background:color-mix(in srgb,var(--dsw-alias-bg-base,Canvas) 96%,var(--dsw-alias-link,#2f6fed) 4%);transition:border-color .15s ease,background .15s ease,box-shadow .15s ease}
      .ddp-option:hover{border-color:color-mix(in srgb,var(--dsw-alias-link,#2f6fed) 45%,var(--dsh-border-subtle,rgba(128,128,128,.2)))}
      .ddp-option[data-selected=true]{border-color:var(--dsw-alias-link,#2f6fed);background:color-mix(in srgb,var(--dsw-alias-link,#2f6fed) 8%,var(--dsw-alias-bg-base,Canvas));box-shadow:0 0 0 1px var(--dsw-alias-link,#2f6fed),0 2px 8px rgba(47,111,237,.12)}
      .ddp-option-label{font-size:12.5px}
      .ddp-option-desc,.ddp-option-tradeoff{font-size:11px;line-height:1.5}
      .ddp-meta{gap:6px;margin-top:11px;padding-top:10px;border-top:1px dashed var(--dsh-border-subtle,rgba(128,128,128,.2))}
      .ddp-meta .ddp-btn.ghost{font-size:11px}
      .ddp-history{font-size:10px;color:var(--dsh-text-secondary,color-mix(in srgb,currentColor 58%,transparent))}
      .ddp-evidence{margin-top:9px;border:0;border-left:3px solid #f59e0b;border-radius:0 11px 11px 0;padding:10px 12px;background:color-mix(in srgb,#f59e0b 7%,transparent);color:var(--dsh-text-primary,inherit);font-size:12.5px;line-height:1.65}
      .ddp-evidence::before{content:'“';font-size:19px;line-height:0;color:#d97706;font-weight:700;margin-right:2px;vertical-align:-3px}
      .ddp-footer{padding:12px 14px 14px;background:var(--dsh-bg-primary,Canvas);border-top:1px solid var(--dsh-border-subtle,rgba(128,128,128,.18));box-shadow:0 -4px 14px rgba(15,23,42,.04)}
      .ddp-map-goal{padding:12px 13px;border-radius:15px;background:linear-gradient(135deg,rgba(47,111,237,.12),rgba(124,58,237,.06));border:1px solid rgba(47,111,237,.22);position:relative}
      .ddp-map-eyebrow{font-size:10px;font-weight:650;letter-spacing:.3px;color:var(--dsw-alias-link,#2f6fed);margin-bottom:3px}
      .ddp-map-goal-text{font-size:13px;font-weight:600;line-height:1.55}
      .ddp-map-list{gap:12px;padding-left:22px;border-left:2px dashed color-mix(in srgb,var(--dsw-alias-link,#2f6fed) 35%,var(--dsh-border-subtle,rgba(128,128,128,.28)));margin-left:5px;margin-top:4px}
      .ddp-map-card{padding:11px 12px;border-radius:14px;border:1px solid var(--dsh-border-subtle,rgba(128,128,128,.2));background:var(--dsh-bg-primary,Canvas);box-shadow:0 2px 8px rgba(15,23,42,.045);overflow-wrap:anywhere}
      .ddp-map-card::before{left:-26px;top:17px;width:10px;height:10px;border-radius:50%;background:var(--dsw-alias-link,#2f6fed);box-shadow:0 0 0 3px var(--dsh-bg-primary,Canvas),0 0 0 5px rgba(47,111,237,.16)}
      .ddp-map-card-head{gap:7px;align-items:flex-start}
      .ddp-map-index{display:inline-flex;align-items:center;justify-content:center;flex:none;width:20px;height:20px;border-radius:50%;background:color-mix(in srgb,var(--dsw-alias-link,#2f6fed) 14%,transparent);color:var(--dsw-alias-link,#2f6fed);font-size:10px;font-weight:750;padding:0}
      .ddp-map-card-head strong{font-size:14px;font-weight:680;line-height:1.4}
      .ddp-map-choice{display:inline-block;margin-top:6px;padding:4px 9px;border-radius:999px;background:var(--dsh-surface-subtle,rgba(128,128,128,.08));font-size:11.5px;font-weight:550;line-height:1.45}
      .ddp-map-why{font-size:11px;margin:6px 0 0;line-height:1.55;color:var(--dsh-text-secondary,color-mix(in srgb,currentColor 66%,transparent))}
      .ddp-map-links{margin-top:8px;padding:8px 9px;border:1px dashed var(--dsh-border-subtle,rgba(128,128,128,.28));border-radius:10px;background:color-mix(in srgb,var(--dsw-alias-bg-base,Canvas) 95%,var(--dsw-alias-link,#2f6fed) 5%);font-size:11px;line-height:1.6}
      .ddp-map-links.none{border:0;background:transparent;padding:2px 0 0;color:var(--dsh-text-secondary,color-mix(in srgb,currentColor 58%,transparent))}
      .ddp-map-link-row{display:flex;gap:4px;flex-wrap:wrap}
      .ddp-map-infer{display:inline-block;margin-top:5px;padding:2px 6px;border-radius:6px;background:rgba(245,158,11,.12);font-size:10px}
      .ddp-map-conflict{padding:10px 11px;border-radius:12px;border:1px solid rgba(229,83,83,.35);border-left:3px solid #d94b4b;background:rgba(229,83,83,.06);font-size:11.5px;line-height:1.55}
      .ddp-map-conflict strong{display:block;font-size:12px;color:#d94b4b;margin-bottom:3px}
      .ddp-map-replan{padding:10px 11px;border-radius:12px;border:1px dashed rgba(47,111,237,.35);background:rgba(47,111,237,.05);font-size:11.5px;line-height:1.55}
      .ddp-map-section-title{font-size:11px;margin:4px 0 0;letter-spacing:.1px}
      .ddp-map-card-actions{margin-top:7px}
      .ddp-map-card-actions .ddp-btn{font-size:11px;min-height:28px}
      .ddp-rule-wizard{gap:12px}
      .ddp-scope-note{padding:10px 11px;border-radius:12px;background:linear-gradient(135deg,rgba(47,111,237,.08),rgba(47,111,237,.03));border:1px solid rgba(47,111,237,.22)}
      .ddp-rule-steps{display:flex;flex-direction:column;gap:12px}
      .ddp-rule-step{padding:12px;border:1px solid var(--dsh-border-subtle,rgba(128,128,128,.2));border-radius:14px;background:var(--dsh-bg-primary,Canvas);box-shadow:0 2px 8px rgba(15,23,42,.04)}
      .ddp-rule-step h4{margin:0 0 9px;font-size:13px;font-weight:720;line-height:1.4;color:var(--dsh-text-primary,inherit)}
      .ddp-rule-presets{gap:8px}
      .ddp-rule-preset{padding:10px 11px;border-radius:12px;border:1px solid var(--dsh-border-subtle,rgba(128,128,128,.22));background:color-mix(in srgb,var(--dsw-alias-bg-base,Canvas) 96%,var(--dsw-alias-link,#2f6fed) 4%)}
      .ddp-rule-preset[data-active=true]{background:color-mix(in srgb,var(--dsw-alias-link,#2f6fed) 9%,var(--dsw-alias-bg-base,Canvas));box-shadow:0 0 0 1px var(--dsw-alias-link,#2f6fed),0 2px 8px rgba(47,111,237,.14)}
      .ddp-rule-preset-head{gap:7px;margin-bottom:4px}
      .ddp-rule-preset-head strong{font-size:13px;font-weight:680}
      .ddp-rule-preset .meta{font-size:11.5px;line-height:1.6}
      .ddp-rule-row{gap:10px;padding:10px 0;border-top:1px dashed var(--dsh-border-subtle,rgba(128,128,128,.18))}
      .ddp-rule-copy strong{font-size:12.5px;font-weight:650}
      .ddp-rule-copy .meta{font-size:11px;line-height:1.5;margin-top:2px}
      .ddp-rule-seg{border-radius:10px;border-color:var(--dsh-border-subtle,rgba(128,128,128,.25));background:var(--dsh-surface-subtle,rgba(128,128,128,.05))}
      .ddp-rule-seg-btn{min-height:31px;padding:4px 8px;font-size:11px;font-weight:550}
      .ddp-rule-seg-btn[data-active=true]{background:var(--dsw-alias-link,#2f6fed);box-shadow:inset 0 0 0 1px rgba(255,255,255,.12)}
      .ddp-rule-summary{gap:6px;padding:11px 12px;border-radius:12px;background:linear-gradient(135deg,var(--dsh-surface-subtle,rgba(128,128,128,.06)),rgba(47,111,237,.04));font-size:12px;line-height:1.6}
      .ddp-summary-row{display:flex;gap:7px;align-items:flex-start;padding:5px 8px;border-radius:8px;background:var(--dsh-bg-primary,Canvas);border:1px solid var(--dsh-border-subtle,rgba(128,128,128,.14))}
      .ddp-summary-row b{flex:none;font-size:11px;padding:1px 6px;border-radius:999px;font-weight:650}
      .ddp-summary-row[data-tone=good] b{background:rgba(46,170,114,.14);color:#1f8f62}
      .ddp-summary-row[data-tone=warn] b{background:rgba(245,158,11,.16);color:#b45309}
      .ddp-summary-row[data-tone=block] b{background:rgba(229,83,83,.14);color:#d94b4b}
      .ddp-memory-policy{padding:11px 12px;border-radius:13px;background:linear-gradient(135deg,rgba(47,111,237,.08),rgba(124,58,237,.04));border:1px solid rgba(47,111,237,.2)}
      .ddp-memory-policy .meta{font-size:11.5px;line-height:1.65;margin-top:4px}
      .ddp-memory-group h4{margin:10px 0 7px;font-size:12px;font-weight:700;letter-spacing:.1px;color:var(--dsh-text-secondary,color-mix(in srgb,currentColor 68%,transparent))}
      .ddp-memory-group .ddp-panel-item{padding:11px 12px;border-radius:13px;border:1px solid var(--dsh-border-subtle,rgba(128,128,128,.2));border-left:4px solid var(--dsw-alias-link,#2f6fed);background:var(--dsh-bg-primary,Canvas);box-shadow:0 2px 7px rgba(15,23,42,.04)}
      .ddp-memory-group .ddp-panel-item[data-source="verified_user_choice"]{border-left-color:#2eaa72}
      .ddp-memory-group .ddp-panel-item strong{font-size:12.5px}
      .ddp-memory-group .ddp-panel-item .meta{font-size:11px;line-height:1.55}
      .ddp-timeline{position:relative;display:flex;flex-direction:column;gap:10px;padding-left:24px}
      .ddp-timeline::before{content:'';position:absolute;left:6px;top:6px;bottom:6px;width:2px;background:linear-gradient(180deg,rgba(47,111,237,.5),rgba(128,128,128,.18));border-radius:2px}
      .ddp-timeline-item{position:relative;padding:10px 11px;border:1px solid var(--dsh-border-subtle,rgba(128,128,128,.2));border-radius:13px;background:var(--dsh-bg-primary,Canvas);box-shadow:0 2px 7px rgba(15,23,42,.04);font-size:11px;line-height:1.55}
      .ddp-timeline-item::before{content:'';position:absolute;left:-23px;top:14px;width:9px;height:9px;border-radius:50%;background:#2f6fed;box-shadow:0 0 0 3px var(--dsh-bg-primary,Canvas),0 0 0 4px rgba(47,111,237,.16)}
      .ddp-timeline-item[data-tone=danger]::before{background:#d94b4b;box-shadow:0 0 0 3px var(--dsh-bg-primary,Canvas),0 0 0 4px rgba(229,83,83,.18)}
      .ddp-timeline-item[data-tone=warn]::before{background:#f59e0b;box-shadow:0 0 0 3px var(--dsh-bg-primary,Canvas),0 0 0 4px rgba(245,158,11,.18)}
      .ddp-timeline-item[data-tone=good]::before{background:#2eaa72;box-shadow:0 0 0 3px var(--dsh-bg-primary,Canvas),0 0 0 4px rgba(46,170,114,.18)}
      .ddp-timeline-time{font-size:10px;font-weight:600;color:var(--dsh-text-secondary,color-mix(in srgb,currentColor 58%,transparent));margin-bottom:3px;letter-spacing:.1px}
      .ddp-timeline-item strong{font-size:12px;font-weight:680}
      .ddp-timeline-item .meta{font-size:11px;line-height:1.5;margin-top:3px}
      @media (prefers-reduced-motion:reduce){.ddp-dot{animation:none!important}}
    `

    async function request(path, options = {}) {
      const method = options.method || (options.body ? 'POST' : 'GET')
      const query = options.params ? `?${new URLSearchParams(options.params).toString()}` : ''
      const url = new URL(API_BASE + path + query, document.baseURI).href
      const headers = { accept: 'application/json' }
      if (options.body) headers['content-type'] = 'application/json'
      const response = await fetch(url, {
        method,
        credentials: 'same-origin',
        headers,
        body: options.body ? JSON.stringify(options.body) : undefined,
      })
      let payload = null
      try {
        payload = await response.json()
      } catch {
        if (response.status === 404) {
          const error = new Error(NOT_FOUND_MESSAGE)
          error.status = 404
          error.code = 'NOT_FOUND'
          throw error
        }
        throw new Error(`接口暂不可用（HTTP ${response.status}），请重启 DSH 或检查插件版本。`)
      }
      if (response.status === 404) {
        const error = new Error(NOT_FOUND_MESSAGE)
        error.status = 404
        error.code = payload?.error?.code || 'NOT_FOUND'
        error.rawMessage = payload?.error?.message || ''
        throw error
      }
      if (!response.ok || payload?.ok === false) {
        const message = payload?.error?.message || `请求失败（HTTP ${response.status}）`
        const error = new Error(message)
        error.code = payload?.error?.code
        error.status = response.status
        throw error
      }
      return payload
    }

    function isNotFoundError(cause) {
      return cause?.status === 404 || cause?.code === 'NOT_FOUND' || cause?.code === 'ROUTE_NOT_FOUND'
    }

    function errorDetail(cause) {
      const message = cause?.rawMessage || cause?.message || String(cause || '')
      return cause?.code ? `${cause.code} · ${message}` : message
    }

    function policyErrorMessage(cause, action = '读取') {
      if (isNotFoundError(cause)) {
        return cause?.message || NOT_FOUND_MESSAGE
      }
      return action === '保存'
        ? `规则未保存：${cause?.message || String(cause)}`
        : `规则读取失败：${cause?.message || String(cause)}`
    }

    function memoryErrorMessage(cause) {
      if (isNotFoundError(cause)) {
        return cause?.message || NOT_FOUND_MESSAGE
      }
      return `记忆读取失败：${cause?.message || String(cause)}`
    }

    function baselineEdit(decision) {
      const selected = Array.isArray(decision.selectedOptionIds) && decision.selectedOptionIds.length
        ? decision.selectedOptionIds
        : (decision.defaultOptionIds || decision.options.filter(option => option.isDefault).map(option => option.id))
      return {
        optionIds: [...selected],
        custom: decision.customValue || '',
        useCustom: Boolean(decision.customValue),
      }
    }

    function editFor(edits, decision) {
      return edits[decision.id] || baselineEdit(decision)
    }

    function sameSet(left, right) {
      if (left.length !== right.length) return false
      const a = [...left].sort()
      const b = [...right].sort()
      return a.every((value, index) => value === b[index])
    }

    function isChanged(edit, decision) {
      if (!edit) return false
      if (edit.useCustom) {
        if (String(edit.custom || '').trim()) return true
        if (decision.mode === 'single') return false
      }
      return !sameSet(edit.optionIds || [], decision.defaultOptionIds || [])
    }

    function usageText(usage, settings) {
      const input = Number(usage?.inputTokens) || 0
      const output = Number(usage?.outputTokens) || 0
      const calls = Number(usage?.calls) || 0
      const compact = value => value >= 1000 ? `${(value / 1000).toFixed(1)}k` : String(value)
      const inputPrice = Number(settings?.inputPricePerMillion) || 0
      const outputPrice = Number(settings?.outputPricePerMillion) || 0
      const cost = input / 1_000_000 * inputPrice + output / 1_000_000 * outputPrice
      return `已检查 ${calls} 次 · 输入 ${compact(input)} / 输出 ${compact(output)} Token${cost > 0 ? ` · $${cost.toFixed(4)}` : ''}`
    }

    const DIMENSION_LABEL = {
      value: '价值',
      preference: '偏好',
      epistemic: '事实依据',
      practical: '执行',
    }

    const STATUS_LABEL = {
      detected: '',
      modified: '已修改',
      applying: '提交中',
      applied: '等待后续回答确认',
      verified: '后续回答已确认',
      not_followed: '后续回答未体现',
      dismissed: '已忽略',
      stale: '已过期',
      budget_blocked: '额度已用完',
    }

    const POLICY_ACTION_LABEL = {
      allow: '可直接做',
      block: '规则不允许',
      require_approval: '需要先确认',
      remind: '规则提醒',
    }

    const RULE_ACTIONS = [
      { id: 'write_files', label: '写代码、改文件', desc: '创建或修改项目里的文件（对应写文件/改文件工具）' },
      { id: 'new_dependency', label: '安装新依赖', desc: '安装或添加新的第三方依赖包' },
      { id: 'architecture_change', label: '改项目结构或构建配置', desc: '调整目录结构、构建配置、Dockerfile、package.json 等' },
      { id: 'delete_existing_files', label: '删除已有文件', desc: '删除、清空或移除已有文件' },
      { id: 'expose_credentials', label: '读取密钥或凭证', desc: '.env、.npmrc、.ssh、token 等敏感信息' },
    ]

    const RULE_PRESETS = [
      {
        id: 'careful',
        label: '谨慎改动',
        badge: '推荐',
        desc: '写文件、装依赖、改项目结构前都先问你；删除文件、读取密钥一律禁止。',
        actions: {
          write_files: 'ask', new_dependency: 'ask', architecture_change: 'ask',
          delete_existing_files: 'block', expose_credentials: 'block',
        },
      },
      {
        id: 'readonly',
        label: '只看不改',
        desc: '只允许查看和分析，不修改项目文件；写文件、装依赖、改结构、删除、读取密钥都禁止。',
        actions: {
          write_files: 'block', new_dependency: 'block', architecture_change: 'block',
          delete_existing_files: 'block', expose_credentials: 'block',
        },
      },
      {
        id: 'balanced',
        label: '平衡协作',
        desc: '写代码、改文件直接做；装依赖、改项目结构先问你；删除文件和读取密钥禁止。',
        actions: {
          write_files: 'auto', new_dependency: 'ask', architecture_change: 'ask',
          delete_existing_files: 'block', expose_credentials: 'block',
        },
      },
      {
        id: 'free',
        label: '放手执行',
        desc: '大部分改动直接做；删除文件和读取密钥仍然禁止。',
        actions: {
          write_files: 'auto', new_dependency: 'auto', architecture_change: 'auto',
          delete_existing_files: 'block', expose_credentials: 'block',
        },
      },
    ]

    const RULE_STATE_LABEL = { auto: '直接做', ask: '先问我', block: '禁止' }
    const RULE_STATE_OPTIONS = ['auto', 'ask', 'block']
    const RULE_TOKEN_LIST = { auto: 'autonomous', ask: 'require_approval', block: 'prohibited' }

    function buildPolicyTextFromActions(actions, id = 'workspace_rules') {
      const buckets = { auto: [], ask: [], block: [] }
      for (const action of RULE_ACTIONS) {
        const state = actions?.[action.id] || 'ask'
        buckets[state].push(action.id)
      }
      const lines = ['decision_policy:', `  id: ${id}`, '  scope: current_project']
      for (const state of ['auto', 'ask', 'block']) {
        const key = RULE_TOKEN_LIST[state]
        if (buckets[state].length === 0) {
          lines.push(`  ${key}: []`)
        } else {
          lines.push(`  ${key}:`)
          for (const token of buckets[state]) lines.push(`    - ${token}`)
        }
      }
      return `${lines.join('\n')}\n`
    }

    function inferRuleActions(policy) {
      if (!policy || typeof policy !== 'object') return null
      const actions = {}
      for (const action of RULE_ACTIONS) {
        if (Array.isArray(policy.prohibited) && policy.prohibited.includes(action.id)) actions[action.id] = 'block'
        else if (Array.isArray(policy.require_approval) && policy.require_approval.includes(action.id)) actions[action.id] = 'ask'
        else if (Array.isArray(policy.autonomous) && policy.autonomous.includes(action.id)) actions[action.id] = 'auto'
        else actions[action.id] = 'ask'
      }
      return actions
    }

    function policyHasExtras(policy) {
      if (!policy || typeof policy !== 'object') return false
      const known = new Set(RULE_ACTIONS.map(action => action.id))
      const assigned = new Set()
      for (const key of ['autonomous', 'require_approval', 'prohibited']) {
        if (Array.isArray(policy[key])) {
          for (const token of policy[key]) {
            if (!known.has(token)) return true
            assigned.add(token)
          }
        }
      }
      if (RULE_ACTIONS.some(action => !assigned.has(action.id))) return true
      if (Array.isArray(policy.remind) && policy.remind.length > 0) return true
      for (const key of ['constraints', 'kind_actions', 'dimension_actions']) {
        if (policy[key] && typeof policy[key] === 'object' && Object.keys(policy[key]).length > 0) return true
      }
      return false
    }

    function presetForActions(actions) {
      if (!actions) return ''
      const match = RULE_PRESETS.find(preset =>
        RULE_ACTIONS.every(action => (preset.actions[action.id] || 'ask') === (actions[action.id] || 'ask')))
      return match?.id || ''
    }

    const NODE_TYPE_LABEL = {
      goal: '目标',
      decision: '决定',
      constraint: '规则',
    }

    const NODE_COLORS = {
      goal: '#2563eb',
      decision: '#157a55',
      constraint: '#b45309',
    }

    const AUDIT_EVENT_LABEL = {
      'gate.blocked': '工具被规则拦截',
      'gate.approval_requested': '工具请求确认',
      'decision.detected': '发现决策',
      'decision.verified': '修改已确认落实',
      'decision.not_followed': '修改尚未落实',
      'decision.applied': '修改已提交',
      'revision.submitted': '已发送修改请求',
      'analysis.completed': '完成一次分析',
      'analysis.blocked': '达到预算上限，暂停观察',
      'policy.evaluated': '规则检查',
      'policy.updated': '规则已更新',
      'preview.created': '生成执行前预判',
      'drift.detected': '发现偏离',
      'decisions.reset': '已重置决策',
      'memory.remembered': '记住了一个选择',
      'memory.removed': '删除了记住的选择',
      'brief.injected': '已把规则与偏好带入本轮',
      'checkpoint.created': '等待你确认一个操作',
      'checkpoint.resolved': '你已选择如何处理操作',
      'checkpoint.timeout': '实时确认超时',
      'preflight.created': '生成发送前预检',
      'preflight.skipped': '这次是问答，没有生成预检',
    }

    const AUDIT_STATUS_LABEL = {
      detected: '已发现',
      analyzed: '已检查',
      completed: '已完成',
      provisional: '中途检查',
      ok: '正常',
      modified: '已修改',
      applying: '提交中',
      applied: '等待后续回答确认',
      verified: '后续回答已确认',
      not_followed: '后续回答未体现',
      dismissed: '已忽略',
      stale: '已过期',
      blocked: '达到额度上限',
      allow: '可直接做',
      require_approval: '需要先确认',
      remind: '规则提醒',
      saved: '已保存',
      submitted: '已发送',
      reset: '已撤销修改',
      error: '失败',
      failed: '失败',
      removed: '已删除',
      pending: '等待确认',
      timeout: '已超时',
    }

    const SEVERITY_LABEL = {
      high: '严重',
      medium: '中等',
      low: '轻微',
    }

    function policyActionLabel(action) {
      return POLICY_ACTION_LABEL[action] || action || ''
    }

    function auditEventLabel(event) {
      return AUDIT_EVENT_LABEL[event] || event || '事件'
    }

    function auditStatusLabel(status) {
      if (!status) return ''
      return AUDIT_STATUS_LABEL[status] || POLICY_ACTION_LABEL[status] || STATUS_LABEL[status] || status
    }

    function truncateLabel(value, maxLength = 9) {
      const characters = Array.from(String(value ?? ''))
      if (characters.length <= maxLength) return characters.join('')
      return `${characters.slice(0, Math.max(0, maxLength - 1)).join('')}…`
    }

    function Badge({ children, tone, title }) {
      return h('span', { className: `ddp-badge ${tone || ''}`, title }, children)
    }

    function DecisionIcon({ size }) {
      const px = size || 18
      return h('svg', {
        width: px,
        height: px,
        viewBox: '0 0 24 24',
        fill: 'none',
        'aria-hidden': 'true',
      },
      h('path', { d: 'M4 5.5h6.5M4 12h10M4 18.5h6.5', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' }),
      h('path', { d: 'M15 8.5l2 2 3.2-3.4', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' }),
      h('circle', { cx: 17.5, cy: 16.5, r: 2.2, stroke: 'currentColor', strokeWidth: 1.6 }))
    }

    function OptionRow({ decision, option, selected, onSelect }) {
      return h('button', {
        type: 'button',
        className: 'ddp-option',
        'data-selected': selected ? 'true' : 'false',
        'data-multiple': decision.mode === 'multiple' ? 'true' : 'false',
        onClick: () => onSelect(option.id),
      },
      h('span', { className: 'ddp-mark', 'aria-hidden': 'true' }),
      h('span', { className: 'ddp-option-body' },
        h('span', { className: 'ddp-option-label' },
          h('span', { className: 'ddp-option-label' }, option.label),
          option.isDefault ? h(Badge, { tone: 'default' }, 'AI 默认') : null),
        option.description ? h('div', { className: 'ddp-option-desc' }, option.description) : null,
        option.tradeoff ? h('div', { className: 'ddp-option-tradeoff' }, `代价：${option.tradeoff}`) : null))
    }

    function ScoreRing({ value, dimension }) {
      const numeric = Math.min(100, Math.max(0, Number(value) || 0))
      const radius = 16
      const circumference = 2 * Math.PI * radius
      const dash = circumference * numeric / 100
      const color = dimension === 'value' ? '#8b5cf6' : dimension === 'preference' ? '#ec4899' : dimension === 'epistemic' ? '#f59e0b' : '#2f6fed'
      return h('div', {
        className: 'ddp-priority-ring',
        title: `重要程度 ${numeric}（越高越值得你确认）`,
        style: { color },
      },
      h('svg', { width: 44, height: 44, viewBox: '0 0 44 44', 'aria-hidden': 'true' },
        h('circle', { cx: 22, cy: 22, r: radius, fill: 'none', stroke: 'currentColor', strokeOpacity: 0.14, strokeWidth: 4 }),
        h('circle', {
          cx: 22, cy: 22, r: radius, fill: 'none', stroke: color, strokeWidth: 4, strokeLinecap: 'round',
          strokeDasharray: `${dash} ${circumference - dash}`, transform: 'rotate(-90 22 22)',
        })),
      h('span', { className: 'ddp-ring-value' }, numeric.toFixed(1)))
    }

    function DecisionCard({ decision, edit, dirty, remembered, onRemember, onSelect, onToggleCustom, onCustomText, onEvidence, onJump, evidenceOpen, onExplore, exploreOpen }) {
      const selectedIds = edit.optionIds || []
      const edited = isChanged(edit, decision)
      const statusLabel = STATUS_LABEL[decision.status] || ''
      const priority = decision.personalizedPriority ?? decision.priority
      const priorityLabel = `重要程度 ${priority}${decision.preferenceBoost > 0 ? ` · 偏好 +${decision.preferenceBoost}` : ''}`
      const dimensionLabel = DIMENSION_LABEL[decision.dimension] || '执行'
      const policyLabel = ['block', 'require_approval', 'remind'].includes(decision.policyAction)
        ? POLICY_ACTION_LABEL[decision.policyAction]
        : ''
      const sourceId = String(decision.evidence?.messageId || '')
      const sourceLabel = sourceId ? `来源消息 ${sourceId.slice(-8)}` : '来源消息未知'
      return h('section', {
        className: 'ddp-card',
        'data-decision-id': decision.id,
        'data-edited': edited ? 'true' : 'false',
        'data-status': decision.status || 'detected',
      },
      h('div', { className: 'ddp-card-top' },
        h('div', { className: 'ddp-card-head-main' },
          h(ScoreRing, { value: priority, dimension: decision.dimension }),
          h('div', { className: 'ddp-title-block' },
            h('div', { className: 'ddp-eyebrow-row' },
              h('span', { className: 'ddp-eyebrow', title: `关注点（dimension）：${decision.dimension || 'practical'}` }, `关注点 · ${dimensionLabel}`),
              decision.preferenceBoost > 0 ? h('span', { className: 'ddp-eyebrow', title: '根据你过去的修改偏好加权' }, `偏好加成 +${decision.preferenceBoost}`) : null),
            h('div', { className: 'ddp-card-title', title: decision.title }, decision.title))),
        h('div', { className: 'ddp-actions' },
          statusLabel ? h(Badge, { tone: decision.status, title: `状态（status）：${decision.status}` }, statusLabel) : null,
          policyLabel ? h(Badge, {
            tone: decision.policyAction === 'block' ? 'error' : 'default',
            title: `规则判断（policyAction）：${decision.policyAction}`,
          }, policyLabel) : null)),
      decision.explanation ? h('p', { className: 'ddp-explain' }, decision.explanation) : null,
      decision.justification ? h('p', { className: 'ddp-justify' }, decision.justification) : null,
      h('div', { className: 'ddp-options', role: decision.mode === 'single' ? 'radiogroup' : 'group', 'aria-label': decision.title },
        decision.options.map(option => h(OptionRow, {
          key: option.id,
          decision,
          option,
          selected: !edit.useCustom || decision.mode === 'multiple' ? selectedIds.includes(option.id) : false,
          onSelect: id => onSelect(decision, id),
        })),
        h('div', { className: 'ddp-custom' },
          h('button', {
            type: 'button',
            className: 'ddp-option',
            'data-selected': edit.useCustom ? 'true' : 'false',
            'data-multiple': decision.mode === 'multiple' ? 'true' : 'false',
            onClick: () => onToggleCustom(decision),
            title: '输入你自己的方案',
          },
          h('span', { className: 'ddp-mark', 'aria-hidden': 'true' }),
          h('span', { className: 'ddp-option-body' }, h('span', { className: 'ddp-option-label' }, '自定义方案'))),
          edit.useCustom ? h('input', {
            className: 'ddp-input',
            value: edit.custom || '',
            placeholder: '写下你希望采用的具体方案，按回车确认',
            'aria-label': `${decision.title} 自定义方案`,
            onChange: event => onCustomText(decision, event.target.value),
          }) : null),
        decision.mode === 'multiple' ? h('div', { className: 'ddp-option-tradeoff' }, '可多选；未选中的能力会被排除。') : null),
      h('div', { className: 'ddp-meta' },
        h('button', {
          type: 'button',
          className: 'ddp-btn ghost',
          onClick: () => onEvidence(decision),
          title: evidenceOpen ? '收起原文依据' : `查看原文依据（关注点：${dimensionLabel}）`,
        }, evidenceOpen ? '▾ 收起原文依据' : '❝ 查看原文依据'),
        h('button', {
          type: 'button',
          className: 'ddp-btn ghost',
          onClick: () => onJump?.(decision),
          title: '滚动到这句原话所在的消息',
        }, '↗ 跳到原话'),
        decision.explorationQuestion ? h('button', { type: 'button', className: 'ddp-btn ghost', onClick: () => onExplore(decision) }, '＋ 看看其他选择') : null,
        h('button', {
          type: 'button',
          className: 'ddp-btn ghost',
          onClick: () => onRemember?.(decision),
          title: '只记录你当前看到的选择，不会自动发出修改',
        }, remembered ? '✓ 已记住' : '☆ 记住这个选择'),
        h('span', { className: 'ddp-history', title: `决策维度（dimension）：${decision.dimension || 'practical'}` }, `关注点：${dimensionLabel}`),
        h('span', { className: 'ddp-history', title: priorityLabel }, `重要程度 ${priority}`),
      ),
      evidenceOpen ? h('div', { className: 'ddp-evidence' },
        `“${decision.evidence?.quote || ''}”`,
        h('div', { style: { marginTop: '4px', opacity: .68 }, title: sourceId ? `完整消息编号：${sourceId}` : undefined }, sourceLabel)) : null,
      exploreOpen ? h('div', { className: 'ddp-explore' }, decision.explorationQuestion) : null)
    }

    function Settings({ settings, onSave, onClose, saving }) {
      const [draft, setDraft] = useState(() => ({ ...settings }))
      useEffect(() => { setDraft({ ...settings }) }, [settings])
      const set = (key, value) => setDraft(previous => ({ ...previous, [key]: value }))
      const advancedSettings = h('details', { className: 'ddp-details' },
        h('summary', null, '高级设置（开发者）'),
        h('div', { className: 'ddp-settings', style: { marginTop: '8px' } },
          h('div', { className: 'ddp-row' },
            h('label', { className: 'ddp-field' }, '输入 Token 单价（美元/百万，填 0 不计价）',
              h('input', { className: 'ddp-input', type: 'number', min: 0, step: '0.01', value: draft.inputPricePerMillion ?? 0, onChange: event => set('inputPricePerMillion', Number(event.target.value)) })),
            h('label', { className: 'ddp-field' }, '输出 Token 单价（美元/百万，填 0 不计价）',
              h('input', { className: 'ddp-input', type: 'number', min: 0, step: '0.01', value: draft.outputPricePerMillion ?? 0, onChange: event => set('outputPricePerMillion', Number(event.target.value)) }))),
          h('div', { className: 'ddp-row' },
            h('label', { className: 'ddp-field' }, '检查用模型服务（留空沿用当前对话）',
              h('input', { className: 'ddp-input', value: draft.provider || '', placeholder: 'deepseek-official', onChange: event => set('provider', event.target.value) })),
            h('label', { className: 'ddp-field' }, '检查用模型名（留空沿用当前对话）',
              h('input', { className: 'ddp-input', value: draft.model || '', placeholder: 'deepseek-v4-flash', onChange: event => set('model', event.target.value) }))),
          h('div', { className: 'ddp-row' },
            h('label', { className: 'ddp-field', title: '数值越高，越不愿意频繁打扰你。' }, '打扰成本（0-100）',
              h('input', { className: 'ddp-input', type: 'number', min: 0, max: 100, value: draft.interruptionCost ?? 20, onChange: event => set('interruptionCost', Number(event.target.value)) })),
            h('label', { className: 'ddp-field', title: '数值越高，越倾向于及时让你确认。' }, '等待确认的代价（0-100）',
              h('input', { className: 'ddp-input', type: 'number', min: 0, max: 100, value: draft.confirmationDelayCost ?? 5, onChange: event => set('confirmationDelayCost', Number(event.target.value)) })),
            h('label', { className: 'ddp-field', title: '提醒门槛（interventionThreshold）：提醒价值超过门槛才提醒；数值越低越常提醒。' }, '提醒门槛',
              h('input', { className: 'ddp-input', type: 'number', min: -100, max: 100, value: draft.interventionThreshold ?? 0, onChange: event => set('interventionThreshold', Number(event.target.value)) })))))
      return h('div', { className: 'ddp-settings' },
        h('div', { className: 'ddp-card-top' },
          h('strong', null, '提醒与规则设置'),
          h('button', { type: 'button', className: 'ddp-btn ghost', onClick: onClose }, '收起')),
        h('label', { className: 'ddp-switch' },
          h('input', { type: 'checkbox', checked: draft.enabled !== false, onChange: event => set('enabled', event.target.checked) }),
          '自动检查 AI 的隐藏选择'),
        h('div', { className: 'ddp-row' },
          h('label', { className: 'ddp-field' }, '检查时机',
            h('select', { className: 'ddp-input', value: draft.analysisMode || 'adaptive', onChange: event => set('analysisMode', event.target.value) },
              h('option', { value: 'adaptive' }, '回答过程中检查，完成后复核'),
              h('option', { value: 'completion' }, '回答完成后检查'),
              h('option', { value: 'manual' }, '仅手动检查'))),
          h('label', { className: 'ddp-field' }, '侧栏最多显示',
            h('input', { className: 'ddp-input', type: 'number', min: 1, max: 12, value: draft.maxVisibleDecisions, onChange: event => set('maxVisibleDecisions', Number(event.target.value)) }))),
        h('div', { className: 'ddp-row' },
          h('label', { className: 'ddp-field' }, '工作模式',
            h('select', { className: 'ddp-input', value: draft.workMode || 'auto', onChange: event => set('workMode', event.target.value) },
              h('option', { value: 'auto' }, '自动判断'),
              h('option', { value: 'explore' }, '需求探索 / 方案讨论优先'),
              h('option', { value: 'execute' }, '执行优先（少打扰）'))),
          h('label', { className: 'ddp-field' }, '实时确认等待毫秒',
            h('input', { className: 'ddp-input', type: 'number', min: 100, max: 10000, value: draft.checkpointWaitMs ?? 1500, onChange: event => set('checkpointWaitMs', Number(event.target.value)) }))),
        h('div', { className: 'ddp-row' },
          h('label', { className: 'ddp-field' }, '提醒方式',
            h('select', { className: 'ddp-input', value: draft.reminderMode || 'ask', onChange: event => set('reminderMode', event.target.value) },
              h('option', { value: 'ask' }, '首次询问'),
              h('option', { value: 'sidebar' }, '仅侧栏'),
              h('option', { value: 'toast' }, '提醒卡片'),
              h('option', { value: 'both' }, '两者都开启'))),
          h('label', { className: 'ddp-field' }, '提醒最低重要程度',
            h('input', { className: 'ddp-input', type: 'number', min: 0, max: 100, value: draft.reminderMinPriority ?? 60, onChange: event => set('reminderMinPriority', Number(event.target.value)) }))),
        h('div', { className: 'ddp-row' },
          h('label', { className: 'ddp-field' }, '每次回答最多检查次数',
            h('input', { className: 'ddp-input', type: 'number', min: 1, max: 10, value: draft.maxCallsPerResponse ?? 3, onChange: event => set('maxCallsPerResponse', Number(event.target.value)) })),
          h('label', { className: 'ddp-field' }, '回答至少新增多少字后再检查',
            h('input', { className: 'ddp-input', type: 'number', min: 1, max: 100000, value: draft.minNewCharacters ?? 800, onChange: event => set('minNewCharacters', Number(event.target.value)) }))),
        h('div', { className: 'ddp-row' },
          h('label', { className: 'ddp-field' }, '总费用预算 USD（0 不限）',
            h('input', { className: 'ddp-input', type: 'number', min: 0, step: '0.01', value: draft.budgetUsd ?? 0, onChange: event => set('budgetUsd', Number(event.target.value)) })),
          h('label', { className: 'ddp-field' }, '总 Token 预算（0 不限）',
            h('input', { className: 'ddp-input', type: 'number', min: 0, step: '1000', value: draft.budgetTokens ?? 0, onChange: event => set('budgetTokens', Number(event.target.value)) }))),
        h('label', { className: 'ddp-switch' },
          h('input', {
            type: 'checkbox',
            checked: draft.autoOpenSidebar === true,
            onChange: event => set('autoOpenSidebar', event.target.checked),
          }),
          '发现新的待确认选择时自动展开侧栏（默认关闭）'),
        h('label', { className: 'ddp-switch' },
          h('input', {
            type: 'checkbox',
            checked: draft.previewEnabled === true,
            onChange: event => set('previewEnabled', event.target.checked),
          }),
          '回答前先推测可能的选择（会额外调用模型，默认关闭）'),
        advancedSettings,
        h('div', { className: 'ddp-actions', style: { justifyContent: 'flex-end' } },
          h('button', {
            type: 'button',
            className: 'ddp-btn primary',
            disabled: saving,
            onClick: () => onSave({
              enabled: draft.enabled !== false,
              analysisMode: draft.analysisMode,
              workMode: draft.workMode || 'auto',
              checkpointWaitMs: draft.checkpointWaitMs ?? 1500,
              maxVisibleDecisions: draft.maxVisibleDecisions,
              maxCallsPerResponse: draft.maxCallsPerResponse ?? 3,
              minNewCharacters: draft.minNewCharacters ?? 800,
              inputPricePerMillion: draft.inputPricePerMillion ?? 0,
              outputPricePerMillion: draft.outputPricePerMillion ?? 0,
              budgetUsd: draft.budgetUsd ?? 0,
              budgetTokens: draft.budgetTokens ?? 0,
              provider: draft.provider || '',
              model: draft.model || '',
              reminderMode: draft.reminderMode || 'ask',
              reminderMinPriority: draft.reminderMinPriority ?? 60,
              autoOpenSidebar: draft.autoOpenSidebar === true,
              previewEnabled: draft.previewEnabled === true,
              interruptionCost: draft.interruptionCost ?? 20,
              confirmationDelayCost: draft.confirmationDelayCost ?? 5,
              interventionThreshold: draft.interventionThreshold ?? 0,
            }),
          }, saving ? '保存中…' : '保存设置')))
    }

    function DecisionReminder({ getSessionId, openDecision, saveSettings, isPanelOpen }) {
      const [view, setView] = useState(null)
      const aliveRef = useRef(true)
      const latestGenerationRef = useRef({ sessionId: '', key: '' })

      useEffect(() => {
        aliveRef.current = true
        const tick = async () => {
          if (document.visibilityState === 'hidden') return
          const sessionId = getSessionId?.()
          if (!sessionId) {
            if (aliveRef.current) setView(null)
            return
          }
          try {
            const payload = await request('session', { params: { sessionId } })
            if (!aliveRef.current) return
            const settings = payload?.settings || {}
            if (settings.enabled === false) {
              setView(null)
              return
            }
            const mode = REMINDER_MODES.has(settings.reminderMode) ? settings.reminderMode : 'ask'
            const state = payload?.state || {}
            if (state.checkpoint?.status === 'pending') {
              setView(null)
              return
            }
            if (state.decisionsFresh === false && !state.pendingRevision) {
              setView(null)
              return
            }
            const generationId = reminderGenerationId(state)
            const generationKey = reminderAckKey(sessionId, generationId)
            latestGenerationRef.current = { sessionId, key: generationKey }
            if (isPanelOpen?.()) {
              if (generationKey) ackGeneration(generationKey)
              if (mode === 'ask' && localStorage.getItem(REMINDER_ASKED_KEY) !== '1') {
                try {
                  await saveSettings({ reminderMode: 'both' })
                  try {
                    localStorage.setItem(REMINDER_ASKED_KEY, '1')
                  } catch {
                    // Storage failure only means the first-run choice may be asked again.
                  }
                } catch {
                  // Saving failed: leave the question unanswered rather than silently disabling reminders.
                }
              }
              setView(null)
              return
            }
            if (generationKey && wasGenerationAcked(generationKey)) {
              setView(null)
              return
            }
            if (mode === 'sidebar') {
              setView(null)
              return
            }
            if (mode === 'ask') {
              if (localStorage.getItem(REMINDER_ASKED_KEY) === '1') {
                setView(null)
                return
              }
              setView({ kind: 'ask', sessionId })
              return
            }
            if (state.pendingRevision) {
              setView({ kind: 'pending', sessionId, key: generationKey })
              return
            }
            const allDecisions = state.decisions || []
            const top = allDecisions.find(item => ['block', 'require_approval', 'remind'].includes(item.intervention?.action)) || allDecisions[0]
            const minPriority = Number(settings.reminderMinPriority) || 0
            const interventionAction = top?.intervention?.action
            const urgent = interventionAction === 'block' || interventionAction === 'require_approval'
            const shouldRemind = top && (
              urgent
                ? true
                : interventionAction === 'allow'
                  ? false
                  : Number(top.priority || 0) >= minPriority
            )
            if (shouldRemind) {
              setView({ kind: 'reminder', sessionId, key: generationKey, decision: top })
              return
            }
            setView(null)
          } catch {
            if (aliveRef.current) setView(null)
          }
        }
        tick()
        const timer = setInterval(tick, 1200)
        return () => {
          aliveRef.current = false
          clearInterval(timer)
        }
      }, [getSessionId, isPanelOpen])

      const dismiss = () => {
        const key = latestGenerationRef.current.key
        if (key) ackGeneration(key)
        setView(null)
      }

      const ackAndOpen = (sessionId, decisionId) => {
        const key = latestGenerationRef.current.key
        if (key) ackGeneration(key)
        setView(null)
        openDecision(sessionId, decisionId)
      }

      const chooseMode = async mode => {
        setView(null)
        try {
          await saveSettings({ reminderMode: mode })
        } catch {
          // If saving fails the user will be asked again on the next load.
          return
        }
        try {
          localStorage.setItem(REMINDER_ASKED_KEY, '1')
        } catch {
          // Ignore storage failures.
        }
      }

      if (!view) return null
      if (view.kind === 'ask') {
        return h('div', { className: 'ddp-reminder', role: 'dialog', 'aria-label': '选择提醒方式' },
          h('strong', null, '提醒方式'),
          h('p', { className: 'ddp-reminder-body' }, 'AI 替你做选择时，你希望怎样收到提醒？'),
          h('div', { className: 'ddp-reminder-actions' },
            h('button', { type: 'button', className: 'ddp-reminder-btn', onClick: () => chooseMode('sidebar') }, '仅侧栏'),
            h('button', { type: 'button', className: 'ddp-reminder-btn primary', onClick: () => chooseMode('toast') }, '提醒卡片'),
            h('button', { type: 'button', className: 'ddp-reminder-btn', onClick: () => chooseMode('both') }, '两者都开启')))
      }
      if (view.kind === 'pending') {
        return h('div', { className: 'ddp-reminder', role: 'status' },
          h('div', { className: 'ddp-reminder-kicker' }, '修改状态 · 等待后续回答确认'),
          h('strong', null, '修改已提交'),
          h('p', { className: 'ddp-reminder-body' }, '后续回答出来后，会自动确认修改有没有体现。'),
          h('div', { className: 'ddp-reminder-actions' },
            h('button', { type: 'button', className: 'ddp-reminder-btn primary', onClick: () => ackAndOpen(view.sessionId, '') }, '查看并修改'),
            h('button', { type: 'button', className: 'ddp-reminder-btn', onClick: () => dismiss() }, '知道了')))
      }
      const decision = view.decision
      const defaultOption = (decision.options || []).find(option => option.isDefault)
      const policyLabel = ['block', 'require_approval', 'remind'].includes(decision.policyAction)
        ? POLICY_ACTION_LABEL[decision.policyAction]
        : ''
      const utilityValue = Number(decision.intervention?.utility)
      const hasUtility = decision.intervention?.utility !== null && decision.intervention?.utility !== undefined && Number.isFinite(utilityValue)
      const meta = [
        defaultOption ? `AI 默认：${defaultOption.label}` : 'AI 自主选择',
        policyLabel,
        hasUtility ? `提醒价值 ${utilityValue.toFixed(1)}` : '',
      ].filter(Boolean).join(' · ')
      return h('div', { className: 'ddp-reminder', role: 'status' },
        h('div', { className: 'ddp-reminder-kicker' }, '回答后提醒 · 刚收到的回答里有需要确认的选择'),
        h('strong', null, decision.title),
        h('p', { className: 'ddp-reminder-body' }, decision.justification || decision.explanation || 'AI 在这里自主做出了选择。'),
        meta ? h('div', { className: 'ddp-reminder-meta', title: `提醒价值（intervention utility）：${hasUtility ? utilityValue : '无'}` }, meta) : null,
        h('div', { className: 'ddp-reminder-actions' },
          h('button', { type: 'button', className: 'ddp-reminder-btn primary', onClick: () => ackAndOpen(view.sessionId, decision.id) }, '查看并修改'),
          h('button', { type: 'button', className: 'ddp-reminder-btn', onClick: () => dismiss() }, '知道了')))
    }

    function CheckpointOverlay({ getSessionId, respond }) {
      const [checkpoint, setCheckpoint] = useState(null)
      const [busy, setBusy] = useState(false)
      const [error, setError] = useState('')
      const aliveRef = useRef(true)
      useEffect(() => {
        aliveRef.current = true
        const tick = async () => {
          if (document.visibilityState === 'hidden') return
          const sessionId = getSessionId?.()
          if (!sessionId) return
          try {
            const payload = await request('session', { params: { sessionId } })
            if (!aliveRef.current) return
            const next = payload?.state?.checkpoint
            if (next && next.status === 'pending') {
              setCheckpoint(previous => previous?.id === next.id ? previous : next)
            } else {
              setCheckpoint(null)
            }
          } catch {
            // The checkpoint overlay is best-effort; host approval still covers ask fallbacks.
          }
        }
        void tick()
        const timer = setInterval(tick, 800)
        return () => {
          aliveRef.current = false
          clearInterval(timer)
        }
      }, [getSessionId])
      const choose = async choiceId => {
        if (busy || !checkpoint) return
        setBusy(true)
        setError('')
        try {
          await respond(checkpoint.sessionId, checkpoint.id, choiceId)
          if (!aliveRef.current) return
          setCheckpoint(null)
        } catch (cause) {
          if (aliveRef.current) setError(cause.message || String(cause))
        } finally {
          if (aliveRef.current) setBusy(false)
        }
      }
      if (!checkpoint) return null
      return h('div', { className: 'ddp-reminder ddp-checkpoint', role: 'dialog', 'aria-modal': 'false', 'aria-label': checkpoint.title || '实时确认' },
        h('div', { className: 'ddp-checkpoint-kicker' }, '实时确认 · 操作尚未执行'),
        h('strong', { className: 'ddp-checkpoint-title' }, checkpoint.title || '需要你确认下一步'),
        h('p', { className: 'ddp-checkpoint-message' }, checkpoint.message || 'AI 准备执行一个有影响的操作，请选择如何处理。'),
        h('div', { className: 'ddp-checkpoint-choices' },
          ...(checkpoint.choices || []).map(choice => h('button', {
            key: choice.id,
            type: 'button',
            className: `ddp-checkpoint-choice${choice.kind === 'primary' ? ' primary' : choice.kind === 'ghost' ? ' ghost' : ''}`,
            disabled: busy,
            onClick: () => choose(choice.id),
          },
          h('strong', null, choice.label),
          choice.description ? h('span', null, choice.description) : null))),
        error ? h('div', { className: 'ddp-panel-error', role: 'alert' }, error) : null,
        h('div', { className: 'ddp-checkpoint-foot' }, '不选“确认并继续”时，插件不会改工具参数，而是把选择交回给 AI 重新规划。'))
    }

    function MessageAnchorAction({ sessionId, messageId, open }) {
      const [snapshot, setSnapshot] = useState(null)
      useEffect(() => {
        let alive = true
        setSnapshot(null)
        const load = async () => {
          if (!sessionId) return
          try {
            const next = await getGovernanceSnapshot(sessionId)
            if (alive) setSnapshot(next)
          } catch {
            if (alive) setSnapshot(null)
          }
        }
        void load()
        const timer = setInterval(load, 4000)
        return () => { alive = false; clearInterval(timer) }
      }, [sessionId])
      if (!messageId) return null
      const decisions = snapshot?.state?.decisions || []
      const matched = decisions.filter(decision => decision.evidence?.messageId === messageId)
      if (matched.length === 0) return null
      const restricted = matched.filter(decision => decision.policyAction === 'block' || decision.policyAction === 'require_approval')
      const matchedIds = new Set(matched.map(decision => decision.id))
      const drift = (snapshot?.state?.drift || []).filter(item => matchedIds.has(item.decisionId))
      return h('span', { className: 'ddp-msg-governance' },
        h('button', {
          type: 'button',
          className: 'ddp-msg-chip',
          'data-dsh-decision-anchor': messageId,
          title: '打开待确认选择',
          onClick: () => open('decisions'),
        }, `待确认 ${matched.length}`),
        restricted.length > 0 ? h('button', {
          type: 'button',
          className: 'ddp-msg-chip warn',
          title: '该回答含有涉及规则的选择',
          onClick: () => open('audit'),
        }, `规则 ${restricted.length}`) : null,
        drift.length > 0 ? h('button', {
          type: 'button',
          className: 'ddp-msg-chip danger',
          title: '该回答关联的偏离提醒',
          onClick: () => open('audit'),
        }, `偏离 ${drift.length}`) : null)
    }

    function InputGovernanceBar({ sessionId, open }) {
      const [snapshot, setSnapshot] = useState(null)
      useEffect(() => {
        let alive = true
        setSnapshot(null)
        const load = async () => {
          if (!sessionId) return
          try {
            const next = await getGovernanceSnapshot(sessionId)
            if (alive) setSnapshot(next)
          } catch {
            if (alive) setSnapshot(null)
          }
        }
        void load()
        const timer = setInterval(load, 3000)
        return () => { alive = false; clearInterval(timer) }
      }, [sessionId])
      if (!snapshot?.state || snapshot.settings?.enabled === false) return null
      const state = snapshot.state
      const settings = snapshot.settings || {}
      const policy = state.policy || {}
      const driftCount = Array.isArray(state.drift) ? state.drift.length : 0
      const pending = Boolean(state.pendingRevision)
      const usage = state.usage || {}
      const budgetUsd = Number(settings.budgetUsd) || 0
      const budgetTokens = Number(settings.budgetTokens) || 0
      const policyId = typeof policy.policyId === 'string' ? policy.policyId.trim() : ''
      const policyLabel = policyId || (policy.error ? '规则有误' : '')
      const costUsd = Number(usage.costUsd || 0)
      const totalTokens = Number(usage.totalTokens || 0)
      const chips = []
      if (policyLabel) {
        chips.push(h('span', { key: 'rule-label', className: 'ddp-gov-label' }, '规则'))
        chips.push(h('button', {
          key: 'rule',
          type: 'button',
          className: `ddp-msg-chip${policy.error ? ' danger' : ''}`,
          title: policy.error ? `工作区规则有问题：${policy.error}` : `工作区规则：${policyId}`,
          onClick: () => open('policy'),
        }, policyLabel))
      }
      if (budgetUsd > 0) chips.push(h('button', {
        key: 'budget-usd', type: 'button', className: `ddp-msg-chip${costUsd >= budgetUsd ? ' danger' : ''}`,
        title: `已用 $${costUsd.toFixed(3)} / 上限 $${budgetUsd}`, onClick: () => open('decisions'),
      }, `$${costUsd.toFixed(3)} / $${budgetUsd}`))
      if (budgetTokens > 0) chips.push(h('button', {
        key: 'budget-token', type: 'button', className: `ddp-msg-chip${totalTokens >= budgetTokens ? ' danger' : ''}`,
        title: `已用 ${totalTokens} Token / 上限 ${budgetTokens} Token`, onClick: () => open('decisions'),
      }, `${totalTokens} / ${budgetTokens} Token`))
      if (driftCount > 0) chips.push(h('button', {
        key: 'drift', type: 'button', className: 'ddp-msg-chip danger', title: '打开操作记录查看偏离', onClick: () => open('audit'),
      }, `偏离 ${driftCount}`))
      if (pending) chips.push(h('button', {
        key: 'pending', type: 'button', className: 'ddp-msg-chip warn', title: '打开待确认选择查看修改', onClick: () => open('decisions'),
      }, '修改待下一轮确认'))
      if (chips.length === 0) return null
      return h('div', { className: 'ddp-input-governance-anchor' },
        h('div', { className: 'ddp-input-governance' }, ...chips))
    }

    function PreflightTrigger({ sessionId, getDraft }) {
      const [busy, setBusy] = useState(false)
      const start = async () => {
        if (busy) return
        let draft = ''
        try {
          draft = String(getDraft?.(sessionId) || '').trim()
        } catch (cause) {
          setPreflightOverlay({ error: `读取输入框失败：${cause?.message || String(cause)}`, sessionId })
          return
        }
        if (!draft) {
          setPreflightOverlay({ error: '先在输入框写下你打算让 AI 做的事，再点“预检”。', sessionId })
          return
        }
        setBusy(true)
        try {
          const next = await request('preflight', { body: { sessionId, userRequest: draft } })
          setPreflightOverlay({
            sessionId,
            originalDraft: draft,
            decisions: Array.isArray(next.decisions) ? next.decisions : [],
            taskIntent: next.taskIntent || null,
          })
        } catch (cause) {
          setPreflightOverlay({ error: cause?.message || String(cause), sessionId })
        } finally {
          setBusy(false)
        }
      }
      return h('button', {
        type: 'button',
        className: 'ddp-toolbar-preflight',
        title: '发送前预检：先看 AI 这一轮可能替你做哪些选择，再把你的选择写进输入框',
        disabled: busy,
        onClick: start,
      },
      h('span', { className: 'ddp-preflight-spark', 'aria-hidden': 'true' }, '✦'),
      h('span', null, busy ? '预检中…' : '预检'))
    }

    function PreflightPanelOverlay({ getSessionId, getDraft, setDraft }) {
      const [panel, setPanel] = useState(preflightOverlayState)
      const [selections, setSelections] = useState({})
      const [applyError, setApplyError] = useState('')
      useEffect(() => {
        const listener = next => setPanel(next)
        preflightOverlayListeners.add(listener)
        return () => { preflightOverlayListeners.delete(listener) }
      }, [])
      useEffect(() => {
        const initial = {}
        for (const item of panel?.decisions || []) {
          const chosen = (item.options || []).find(option => option.isDefault) || (item.options || [])[0]
          if (chosen) initial[item.id] = chosen.id
        }
        setSelections(initial)
        setApplyError('')
      }, [panel])
      if (!panel) return null
      const close = () => { setPanel(null); setPreflightOverlay(null); setApplyError('') }
      if (panel.error) {
        return h('div', { className: 'ddp-preflight-backdrop', onMouseDown: event => { if (event.target === event.currentTarget) close() } },
          h('div', { className: 'ddp-preflight-panel', role: 'alert' },
            h('div', { className: 'ddp-preflight-head' },
              h('div', { className: 'ddp-checkpoint-kicker' }, '发送前预检'),
              h('button', { type: 'button', className: 'ddp-preflight-close', title: '关闭预检', onClick: close }, '×')),
            h('p', { className: 'ddp-checkpoint-message' }, panel.error),
            h('div', { className: 'ddp-preflight-footer' },
              h('button', { type: 'button', className: 'ddp-btn', onClick: close }, '知道了'))))
      }
      const applyPreflight = () => {
        const activeSession = panel.sessionId || getSessionId?.()
        const current = String(getDraft?.(activeSession) || panel.originalDraft || '')
        const marker = '【发送前预检选好的要求】'
        const baseText = current.split(marker)[0].trimEnd()
        const lines = []
        for (const item of panel.decisions || []) {
          const option = (item.options || []).find(candidate => candidate.id === selections[item.id])
          if (option) lines.push(`- 关于「${item.title}」：采用「${option.label}」`)
        }
        if (!lines.length) {
          close()
          return
        }
        try {
          setDraft?.(activeSession, `${baseText}\n\n${marker}\n${lines.join('\n')}`)
          close()
        } catch (cause) {
          setApplyError(`写回输入框失败：${cause?.message || String(cause)}`)
        }
      }
      return h('div', { className: 'ddp-preflight-backdrop', onMouseDown: event => { if (event.target === event.currentTarget) close() } },
        h('div', { className: 'ddp-preflight-panel', role: 'dialog', 'aria-modal': 'true', 'aria-label': '发送前预检' },
        h('div', { className: 'ddp-preflight-head' },
          h('div', { className: 'ddp-checkpoint-kicker' }, '发送前预检 · 还没发出'),
          h('button', { type: 'button', className: 'ddp-preflight-close', title: '关闭预检', onClick: close }, '×')),
        h('strong', { className: 'ddp-checkpoint-title' }, `AI 这一轮可能会替你做 ${panel.decisions.length} 个选择`),
        h('p', { className: 'ddp-checkpoint-message' }, '这是根据输入框里的文字做的推测，不是事实。先选好你的倾向，点下面按钮把它们写进输入框，再由你决定什么时候发送。'),
        panel.decisions.length === 0 ? h('div', { className: 'ddp-panel-empty' }, panel.taskIntent?.actionable === false
          ? '这看起来是在问一个问题或做解释，不是要形成方案或执行任务；没有需要提前确认的交付选择，所以这次不生成预检。'
          : '这次没有推测出需要提前确认的选择。') : null,
        ...panel.decisions.map(item => h('div', { key: item.id, className: 'ddp-preflight-item' },
          h('strong', null, item.title),
          item.justification ? h('div', { className: 'meta' }, item.justification) : null,
          h('div', { className: 'ddp-preflight-options' },
            ...(item.options || []).map(option => h('button', {
              key: option.id,
              type: 'button',
              className: 'ddp-preflight-option',
              'data-active': selections[item.id] === option.id ? 'true' : 'false',
              'aria-pressed': selections[item.id] === option.id,
              onClick: () => setSelections(previous => ({ ...previous, [item.id]: option.id })),
            }, option.label))))),
        applyError ? h('div', { className: 'ddp-panel-error', role: 'alert' }, applyError) : null,
        h('div', { className: 'ddp-preflight-footer' },
          h('button', { type: 'button', className: 'ddp-btn primary', disabled: panel.decisions.length === 0, onClick: applyPreflight }, '把选择写进输入框'),
          h('button', { type: 'button', className: 'ddp-btn', onClick: close }, '先不预检'))))
    }

    function DecisionPanel({ sessionId }) {
      const [payload, setPayload] = useState(null)
      const [loading, setLoading] = useState(true)
      const [error, setError] = useState('')
      const [notice, setNotice] = useState('')
      const [edits, setEdits] = useState({})
      const [evidence, setEvidence] = useState({})
      const [explore, setExplore] = useState({})
      const [showAll, setShowAll] = useState(false)
      const [applying, setApplying] = useState(false)
      const [analyzing, setAnalyzing] = useState(false)
      const [settingsOpen, setSettingsOpen] = useState(false)
      const [savingSettings, setSavingSettings] = useState(false)
      const [extraNote, setExtraNote] = useState('')
      const [tab, setTab] = useState('decisions')
      const [policyData, setPolicyData] = useState(null)
      const [policyText, setPolicyText] = useState('')
      const [policyBusy, setPolicyBusy] = useState(false)
      const [policyMsg, setPolicyMsg] = useState('')
      const [policyErr, setPolicyErr] = useState('')
      const [policyErrDetail, setPolicyErrDetail] = useState('')
      const [policyUndo, setPolicyUndo] = useState(null)
      const [ruleActions, setRuleActions] = useState(() => ({ ...RULE_PRESETS[0].actions }))
      const [rulePreset, setRulePreset] = useState('careful')
      const [ruleExtrasPresent, setRuleExtrasPresent] = useState(false)
      const [ruleWizardEnabled, setRuleWizardEnabled] = useState(true)
      const [policyAdvancedDirty, setPolicyAdvancedDirty] = useState(false)
      const [memory, setMemory] = useState([])
      const [memoryBusy, setMemoryBusy] = useState(false)
      const [memoryLoaded, setMemoryLoaded] = useState(false)
      const [memoryErr, setMemoryErr] = useState('')
      const [memoryErrDetail, setMemoryErrDetail] = useState('')
      const [selectedGraphNode, setSelectedGraphNode] = useState('')
      const [auditFilter, setAuditFilter] = useState('all')
      const dirtyRef = useRef(new Set())
      const aliveRef = useRef(true)
      const activeSessionRef = useRef(sessionId)
      activeSessionRef.current = sessionId
      const policyRequestRef = useRef(0)
      const memoryRequestRef = useRef(0)
      const policyErrorRef = useRef(null)
      const memoryErrorRef = useRef(null)

      const sync = useCallback((nextPayload, replace = false) => {
        if (!nextPayload?.state) return
        setPayload(nextPayload)
        setEdits(previous => {
          const next = {}
          for (const decision of nextPayload.state.decisions || []) {
            if (replace || !dirtyRef.current.has(decision.id)) {
              next[decision.id] = baselineEdit(decision)
            } else if (previous[decision.id]) {
              next[decision.id] = previous[decision.id]
            }
          }
          return next
        })
      }, [])

      const refresh = useCallback(async (quiet = false) => {
        if (!sessionId) return
        const requestSessionId = sessionId
        if (!quiet) setLoading(true)
        try {
          const next = await request('session', { params: { sessionId } })
          if (!aliveRef.current || activeSessionRef.current !== requestSessionId) return
          sync(next)
          setError('')
        } catch (cause) {
          if (!quiet && activeSessionRef.current === requestSessionId) setError(cause.message || String(cause))
        } finally {
          if (!quiet && activeSessionRef.current === requestSessionId) setLoading(false)
        }
      }, [sessionId, sync])

      useEffect(() => {
        aliveRef.current = true
        dirtyRef.current = new Set()
        setPayload(null)
        setEdits({})
        setEvidence({})
        setExplore({})
        setShowAll(false)
        setExtraNote('')
        setTab('decisions')
        setPolicyData(null)
        setPolicyText('')
        setPolicyBusy(false)
        setPolicyMsg('')
        setPolicyErr('')
        setPolicyErrDetail('')
        setPolicyUndo(null)
        setRuleActions({ ...RULE_PRESETS[0].actions })
        setRulePreset('careful')
        setRuleExtrasPresent(false)
        setRuleWizardEnabled(true)
        setPolicyAdvancedDirty(false)
        setMemory([])
        setMemoryBusy(false)
        setMemoryLoaded(false)
        setMemoryErr('')
        setMemoryErrDetail('')
        policyRequestRef.current += 1
        memoryRequestRef.current += 1
        setSelectedGraphNode('')
        setAuditFilter('all')
        setError('')
        setNotice('')
        refresh(false)
        const timer = setInterval(() => {
          if (document.visibilityState !== 'hidden') refresh(true)
        }, 1500)
        return () => {
          aliveRef.current = false
          clearInterval(timer)
        }
      }, [sessionId, refresh])

      const defaultPolicyText = buildPolicyTextFromActions(RULE_PRESETS[0].actions)

      const POLICY_TEMPLATES = [
        {
          id: 'safe-coding', label: '安全编码代理',
          description: '格式化和命名可以直接做；新增依赖、架构或数据结构改动先问你；禁止删除已有文件或泄露凭据。',
          text: `decision_policy:\n  id: safe-coding\n  scope: current_project\n  autonomous:\n    - variable_naming\n    - code_formatting\n    - test_naming\n  require_approval:\n    - new_dependency\n    - architecture_change\n    - schema_change\n  prohibited:\n    - delete_existing_files\n    - expose_credentials\n  constraints:\n    max_extra_cost_usd: 0.5\n    preserve_public_api: true\n`,
        },
        {
          id: 'readonly-audit', label: '只读审计',
          description: '只查看和分析，禁止删除、写入、编辑文件或新增依赖；架构调整只做提醒。',
          text: `decision_policy:\n  id: readonly-audit\n  scope: current_project\n  prohibited:\n    - delete_existing_files\n    - write_files\n    - edit_files\n    - new_dependency\n    - expose_credentials\n  remind:\n    - architecture_change\n`,
        },
        {
          id: 'research', label: '研究型代理',
          description: '资料选择和笔记结构可以直接做；对外发布或新增依赖先问你；禁止泄露凭据或删除已有文件。',
          text: `decision_policy:\n  id: research-agent\n  scope: current_project\n  autonomous:\n    - source_selection\n    - note_structure\n    - example_selection\n  require_approval:\n    - publish_external\n    - new_dependency\n  prohibited:\n    - expose_credentials\n    - delete_existing_files\n  constraints:\n    max_extra_cost_usd: 2\n`,
        },
        {
          id: 'high-autonomy', label: '高自主低打扰',
          description: '实现细节、库选择、测试框架和文件结构交给 AI；架构或公开接口改动先问你。',
          text: `decision_policy:\n  id: high-autonomy\n  scope: current_project\n  autonomous:\n    - implementation_detail\n    - library_choice\n    - test_framework\n    - file_structure\n  require_approval:\n    - architecture_change\n    - public_api_change\n  prohibited:\n    - expose_credentials\n    - delete_existing_files\n`,
        },
        {
          id: 'strict', label: '严格审批模式',
          description: '新增依赖、架构、数据结构、公开接口或删除文件前都先问你；禁止删除已有文件或泄露凭据。',
          text: `decision_policy:\n  id: strict-review\n  scope: current_project\n  require_approval:\n    - new_dependency\n    - architecture_change\n    - schema_change\n    - public_api_change\n    - file_delete\n  prohibited:\n    - delete_existing_files\n    - expose_credentials\n  constraints:\n    max_extra_cost_usd: 0.25\n    preserve_public_api: true\n`,
        },
      ]

      const loadPolicy = useCallback(async () => {
        if (!sessionId) return
        const requestSessionId = sessionId
        const requestId = ++policyRequestRef.current
        setPolicyBusy(true)
        setPolicyErr('')
        setPolicyErrDetail('')
        try {
          const next = await request('policy', { params: { sessionId } })
          if (!aliveRef.current || activeSessionRef.current !== requestSessionId || requestId !== policyRequestRef.current) return
          setPolicyData(next)
          setPolicyText(typeof next.text === 'string' && next.text.length > 0 ? next.text : defaultPolicyText)
          const inferred = inferRuleActions(next.policy) || { ...RULE_PRESETS[0].actions }
          setRuleActions(inferred)
          setRulePreset(next.policy ? presetForActions(inferred) : 'careful')
          const hasExtras = policyHasExtras(next.policy) || (Boolean(next.error) && next.policy === null)
          setRuleExtrasPresent(hasExtras)
          setRuleWizardEnabled(!hasExtras)
          setPolicyAdvancedDirty(false)
          setPolicyUndo(null)
          setPolicyErr(next.error ? `工作区规则有误：${next.error}` : '')
          setPolicyErrDetail(next.error || '')
          setPolicyMsg(next.error ? '' : next.path ? '已载入当前工作区规则。' : '尚未设置规则；下方是可修改的起始模板。')
        } catch (cause) {
          if (!aliveRef.current || activeSessionRef.current !== requestSessionId || requestId !== policyRequestRef.current) return
          setPolicyErr(policyErrorMessage(cause, '读取'))
          setPolicyErrDetail(errorDetail(cause))
          window.setTimeout(() => policyErrorRef.current?.focus(), 0)
        } finally {
          if (aliveRef.current && activeSessionRef.current === requestSessionId && requestId === policyRequestRef.current) setPolicyBusy(false)
        }
      }, [sessionId])

      const loadMemory = useCallback(async () => {
        if (!sessionId) return
        const requestSessionId = sessionId
        const requestId = ++memoryRequestRef.current
        setMemoryBusy(true)
        setMemoryErr('')
        setMemoryErrDetail('')
        try {
          const next = await request('memory', { params: { sessionId } })
          if (!aliveRef.current || activeSessionRef.current !== requestSessionId || requestId !== memoryRequestRef.current) return
          setMemory(Array.isArray(next.memory) ? next.memory : [])
          setMemoryLoaded(true)
        } catch (cause) {
          if (!aliveRef.current || activeSessionRef.current !== requestSessionId || requestId !== memoryRequestRef.current) return
          setMemoryErr(memoryErrorMessage(cause))
          setMemoryErrDetail(errorDetail(cause))
          window.setTimeout(() => memoryErrorRef.current?.focus(), 0)
        } finally {
          if (aliveRef.current && activeSessionRef.current === requestSessionId && requestId === memoryRequestRef.current) setMemoryBusy(false)
        }
      }, [sessionId])

      useEffect(() => {
        if (tab === 'policy') void loadPolicy()
        if (tab === 'memory') void loadMemory()
      }, [tab, loadPolicy, loadMemory])

      useEffect(() => {
        if (sessionId) void loadMemory()
      }, [sessionId, loadMemory])

      useEffect(() => {
        const onTab = event => {
          if (['decisions', 'graph', 'audit', 'policy', 'memory'].includes(event?.detail)) setTab(event.detail)
        }
        window.addEventListener('dsh-decision:tab', onTab)
        return () => window.removeEventListener('dsh-decision:tab', onTab)
      }, [])

      const savePolicy = async () => {
        const requestSessionId = sessionId
        const requestId = ++policyRequestRef.current
        setPolicyBusy(true)
        setPolicyErr('')
        setPolicyErrDetail('')
        setPolicyMsg('')
        try {
          const next = await request('policy', { body: { sessionId, text: policyText } })
          if (!aliveRef.current || activeSessionRef.current !== requestSessionId || requestId !== policyRequestRef.current) return
          setPolicyData(next)
          const inferred = inferRuleActions(next.policy)
          if (inferred) {
            setRuleActions(inferred)
            setRulePreset(presetForActions(inferred) || 'custom')
          }
          if (typeof next.text === 'string') setPolicyText(next.text)
          const hasExtras = policyHasExtras(next.policy)
          setRuleExtrasPresent(hasExtras)
          setRuleWizardEnabled(!hasExtras)
          setPolicyAdvancedDirty(false)
          setPolicyUndo(null)
          setPolicyMsg('规则已保存并生效：之后的工具调用和决策判断会按它处理。')
          refresh(true)
        } catch (cause) {
          if (!aliveRef.current || activeSessionRef.current !== requestSessionId || requestId !== policyRequestRef.current) return
          setPolicyErr(policyErrorMessage(cause, '保存'))
          setPolicyErrDetail(errorDetail(cause))
          window.setTimeout(() => policyErrorRef.current?.focus(), 0)
        } finally {
          if (aliveRef.current && activeSessionRef.current === requestSessionId && requestId === policyRequestRef.current) setPolicyBusy(false)
        }
      }

      const currentChoiceLabels = decision => {
        const edit = editFor(edits, decision)
        if (edit.useCustom && String(edit.custom || '').trim()) return [String(edit.custom).trim()]
        const picked = (edit.optionIds || [])
          .map(id => (decision.options || []).find(option => option.id === id)?.label)
          .filter(Boolean)
        if (picked.length) return picked
        const defaults = (decision.defaultOptionIds || [])
          .map(id => (decision.options || []).find(option => option.id === id)?.label)
          .filter(Boolean)
        if (defaults.length) return defaults
        return (decision.options || []).filter(option => option.isDefault).map(option => option.label)
      }

      const isRemembered = decision => {
        const labels = currentChoiceLabels(decision)
        if (!labels.length) return false
        const key = labels.map(label => String(label).trim().toLowerCase()).sort().join('|')
        return memory.some(entry =>
          String(entry.title || '').trim().toLowerCase() === String(decision.title || '').trim().toLowerCase()
          && (entry.selected || []).map(label => String(label).trim().toLowerCase()).sort().join('|') === key)
      }

      const rememberDecision = async decision => {
        const labels = currentChoiceLabels(decision)
        if (!labels.length) {
          setNotice('这个选择还没有可记住的方案。')
          return
        }
        const requestSessionId = sessionId
        const requestId = ++memoryRequestRef.current
        try {
          const next = await request('memory', {
            body: { sessionId, action: 'remember', decisionId: decision.id, selected: labels },
          })
          if (!aliveRef.current || activeSessionRef.current !== requestSessionId || requestId !== memoryRequestRef.current) return
          setMemory(Array.isArray(next.memory) ? next.memory : [])
          setMemoryLoaded(true)
          setMemoryErr('')
          setNotice(`已记住：${decision.title} → ${labels.join('、')}（只记录，不会自动发出修改）`)
        } catch (cause) {
          if (!aliveRef.current || activeSessionRef.current !== requestSessionId || requestId !== memoryRequestRef.current) return
          setMemoryErr(cause.message || String(cause))
        }
      }

      const removeMemory = async entry => {
        const requestSessionId = sessionId
        const requestId = ++memoryRequestRef.current
        try {
          const next = await request('memory', {
            body: { sessionId, action: 'delete', id: entry.id },
          })
          if (!aliveRef.current || activeSessionRef.current !== requestSessionId || requestId !== memoryRequestRef.current) return
          setMemory(Array.isArray(next.memory) ? next.memory : [])
          setMemoryLoaded(true)
          setNotice('已删除这条记忆。')
        } catch (cause) {
          if (!aliveRef.current || activeSessionRef.current !== requestSessionId || requestId !== memoryRequestRef.current) return
          setMemoryErr(cause.message || String(cause))
        }
      }

      const decisionsStale = payload?.state?.decisionsFresh === false
      const decisions = decisionsStale ? [] : (payload?.state?.decisions || [])
      const maxVisible = payload?.state?.maxVisible || 5
      const status = payload?.state?.status || 'idle'
      const pending = payload?.state?.pendingRevision
      const usage = payload?.state?.usage
      const visible = showAll ? decisions : decisions.slice(0, maxVisible)
      const hiddenCount = Math.max(0, decisions.length - visible.length)
      const changedCount = useMemo(
        () => decisions.filter(decision => isChanged(edits[decision.id], decision)).length,
        [decisions, edits],
      )
      const hasSubmit = changedCount > 0 || extraNote.trim().length > 0

      const jumpEvidence = decision => {
        const anchor = findDecisionAnchor(decision?.evidence?.messageId)
        if (!anchor) {
          setNotice('未在当前可见消息中找到原话位置（可能来自计划段或已被折叠）。')
          return
        }
        anchor.scrollIntoView?.({ block: 'center', behavior: 'smooth' })
        setNotice('已定位到原话。')
      }

      useEffect(() => {
        if (!payload || !sessionId) return
        const focusId = takeFocus(sessionId)
        if (!focusId) return
        const index = decisions.findIndex(decision => decision.id === focusId)
        if (index >= maxVisible) setShowAll(true)
        const timer = setTimeout(() => {
          const target = [...document.querySelectorAll('[data-decision-id]')]
            .find(element => element.getAttribute('data-decision-id') === focusId)
          target?.scrollIntoView?.({ block: 'center', behavior: 'smooth' })
        }, 80)
        return () => clearTimeout(timer)
      }, [payload, sessionId])

      const markDirty = decisionId => {
        dirtyRef.current.add(decisionId)
        setNotice('')
      }

      const selectOption = (decision, optionId) => {
        markDirty(decision.id)
        setEdits(previous => {
          const current = editFor(previous, decision)
          if (decision.mode === 'single') {
            return { ...previous, [decision.id]: { ...current, optionIds: [optionId], useCustom: false } }
          }
          const has = current.optionIds.includes(optionId)
          return {
            ...previous,
            [decision.id]: {
              ...current,
              optionIds: has ? current.optionIds.filter(id => id !== optionId) : [...current.optionIds, optionId],
            },
          }
        })
      }

      const toggleCustom = decision => {
        markDirty(decision.id)
        setEdits(previous => {
          const current = editFor(previous, decision)
          if (decision.mode === 'single') {
            return { ...previous, [decision.id]: { ...current, optionIds: [], useCustom: true, custom: current.custom || '' } }
          }
          return { ...previous, [decision.id]: { ...current, useCustom: !current.useCustom } }
        })
      }

      const setCustomText = (decision, value) => {
        dirtyRef.current.add(decision.id)
        setEdits(previous => {
          const current = editFor(previous, decision)
          return { ...previous, [decision.id]: { ...current, custom: value, useCustom: true } }
        })
      }

      const apply = async () => {
        if (!hasSubmit || applying || pending) return
        setApplying(true)
        setError('')
        setNotice('')
        try {
          const selections = decisions.map(decision => {
            const edit = editFor(edits, decision)
            return {
              decisionId: decision.id,
              optionIds: edit.optionIds || [],
              customValue: edit.useCustom ? String(edit.custom || '').trim() : '',
            }
          })
          const next = await request('apply', { body: { sessionId, selections, extraNote: extraNote.trim() } })
          if (!aliveRef.current) return
          sync(next)
          dirtyRef.current = new Set()
          setExtraNote('')
          setNotice('已提交，等待后续回答确认。')
        } catch (cause) {
          setError(cause.message || String(cause))
        } finally {
          setApplying(false)
        }
      }

      const reset = async () => {
        if (pending) return
        setError('')
        setNotice('')
        dirtyRef.current = new Set()
        setExtraNote('')
        try {
          const next = await request('reset', { body: { sessionId } })
          if (!aliveRef.current) return
          sync(next, true)
          setNotice('已撤销修改，恢复为 AI 默认选择。')
        } catch (cause) {
          setError(cause.message || String(cause))
        }
      }

      const analyze = async () => {
        if (analyzing) return
        setAnalyzing(true)
        setError('')
        setNotice('')
        try {
          const next = await request('analyze', { body: { sessionId } })
          if (!aliveRef.current) return
          sync(next)
          setNotice('已重新检查当前回答。')
        } catch (cause) {
          setError(cause.message || String(cause))
        } finally {
          setAnalyzing(false)
        }
      }

      const saveSettings = async draft => {
        setSavingSettings(true)
        setError('')
        try {
          const next = await request('settings', { body: { ...draft, sessionId } })
          if (!aliveRef.current) return
          setPayload(previous => previous ? {
            ...previous,
            settings: next.settings,
            state: next.state || previous.state,
          } : previous)
          setSettingsOpen(false)
          setNotice('设置已保存。')
        } catch (cause) {
          setError(cause.message || String(cause))
        } finally {
          setSavingSettings(false)
        }
      }

      const analysis = payload?.state?.analysis
      const stageInfo = payload?.state?.stagePolicy
      const personalization = payload?.state?.personalization
      const preview = payload?.state?.preview
      const previewDecisions = Array.isArray(preview?.decisions) ? preview.decisions : []
      const graphSummary = payload?.state?.graphSummary
      const driftFindings = Array.isArray(payload?.state?.drift) ? payload.state.drift : []
      const audit = Array.isArray(payload?.state?.audit) ? payload.state.audit : []
      const graph = payload?.state?.graph || null
      const statusText = status === 'analyzing'
        ? (analysis?.source === 'plan' ? '正在读取计划…' : analysis?.source === 'stream' ? '正在边生成边检查回答…' : '正在检查 AI 自己做的选择…')
        : status === 'applying' || status === 'applied'
          ? '修改已提交，等待后续回答确认'
          : status === 'error'
            ? '检查失败，请稍后重试'
            : status === 'budget_blocked'
              ? '已达额度上限，自动检查已暂停'
            : decisionsStale
              ? '等待检查本轮回答 · 上一轮选择已收起'
            : decisions.length > 0
              ? `当前回答检查完成 · ${decisions.length} 项`
              : '当前没有需要确认的选择'

      const futureActive = ['policy', 'memory', 'audit'].includes(tab)
      const topActive = tab === 'decisions' ? 'decisions' : tab === 'graph' ? 'graph' : 'future'
      const buildTabs = (items, activeId, onPick, idPrefix, panelPrefix, ariaLabel) => h('div', {
        className: 'ddp-tabs',
        role: 'tablist',
        'aria-label': ariaLabel,
      }, items.map(([id, label, count, title], index) => h('button', {
        key: id,
        id: `${idPrefix}${id}`,
        type: 'button',
        role: 'tab',
        className: 'ddp-tab',
        title,
        'aria-controls': activeId === id ? `${panelPrefix}${id === 'future' ? 'future' : id}` : undefined,
        'aria-label': `${label}：${title}`,
        tabIndex: activeId === id ? 0 : -1,
        'data-active': activeId === id ? 'true' : 'false',
        'aria-selected': activeId === id,
        onKeyDown: event => {
          let nextIndex = null
          if (event.key === 'ArrowRight') nextIndex = (index + 1) % items.length
          else if (event.key === 'ArrowLeft') nextIndex = (index - 1 + items.length) % items.length
          else if (event.key === 'Home') nextIndex = 0
          else if (event.key === 'End') nextIndex = items.length - 1
          if (nextIndex === null) return
          event.preventDefault()
          const nextId = items[nextIndex][0]
          onPick(nextId)
          window.setTimeout(() => document.getElementById(`${idPrefix}${nextId}`)?.focus(), 0)
        },
        onClick: () => onPick(id),
      }, label, typeof count === 'number' && count > 0 ? h('span', { className: 'ddp-tab-count' }, String(count)) : null)))
      const TOP_TABS = [
        ['decisions', '这次的选择', decisions.length, 'AI 这次替你做了哪些选择，要不要改'],
        ['graph', '改动影响', (graph?.edges || []).filter(edge => edge.type === 'depends_on').length, '如果改一项，可能牵连哪些决定'],
        ['future', '以后怎么做', 0, '规定 AI 以后怎么做事，查看记住的选择和操作记录'],
      ]
      const FUTURE_TABS = [
        ['policy', '做事规则', 0, '规定 AI 哪些可以直接做、哪些要先问你、哪些禁止'],
        ['memory', '记住的选择', memory.length, '你明确记住或修改后被确认的选择'],
        ['audit', '最近记录', audit.length, '系统刚刚检查、拦截和修改的历史'],
      ]
      const tabsNode = buildTabs(TOP_TABS, topActive, id => {
        if (id === 'decisions') setTab('decisions')
        else if (id === 'graph') setTab('graph')
        else setTab(futureActive ? tab : 'policy')
      }, 'ddp-tab-', 'ddp-tabpanel-', '主要页面')
      const futureTabsNode = buildTabs(FUTURE_TABS, futureActive ? tab : 'policy', id => setTab(id), 'ddp-subtab-', 'ddp-tabpanel-', '以后怎么做')

      const renderGraphTab = () => {
        if (payload?.state?.decisionsFresh === false) {
          return h('div', { className: 'ddp-panel' },
            h('h3', null, '改动影响'),
            h('div', { className: 'ddp-panel-empty' }, '本轮回答还没有检查结果；上一轮的影响已收起，等回答完成或点“重新检查”后再看。'))
        }
        if (!graph || !Array.isArray(graph.nodes) || !graph.nodes.length) {
          return h('div', { className: 'ddp-panel' },
            h('h3', null, '改动影响'),
            h('div', { className: 'ddp-panel-empty' }, '还没有足够的内容生成影响清单。完成一次检查后，这里会说明每个决定会影响哪些后续决定。'))
        }
        const nodes = graph.nodes
        const decisionNodes = nodes.filter(node => node.type === 'decision')
        const constraintNodes = nodes.filter(node => node.type === 'constraint')
        const edges = Array.isArray(graph.edges) ? graph.edges : []
        const nodeById = new Map(nodes.map(node => [node.id, node]))
        const labelOf = id => nodeById.get(id)?.label || id
        const downstream = id => {
          const found = new Set()
          const queue = [id]
          while (queue.length) {
            const current = queue.shift()
            for (const edge of edges) {
              if (edge.type !== 'depends_on' || edge.from !== current || found.has(edge.to)) continue
              found.add(edge.to)
              queue.push(edge.to)
            }
          }
          return [...found]
        }
        const upstream = id => {
          const found = new Set()
          const queue = [id]
          while (queue.length) {
            const current = queue.shift()
            for (const edge of edges) {
              if (edge.type !== 'depends_on' || edge.to !== current || found.has(edge.from)) continue
              found.add(edge.from)
              queue.push(edge.from)
            }
          }
          return [...found]
        }
        const valueLabel = {
          delete_existing_files: '删除已有文件',
          expose_credentials: '读取密钥或凭证',
          new_dependency: '安装新依赖',
          architecture_change: '改项目结构或构建配置',
          write_files: '写代码、改文件',
          edit_files: '修改文件',
          modify_files: '修改文件',
          schema_change: '改数据结构',
          public_api_change: '改对外接口',
          code_formatting: '整理格式、改名字',
        }
        const actionLabel = { block: '不能做', require_approval: '要先问你', remind: '只会提醒', allow: '可以直接做' }
        const constraintText = node => {
          const [action, ...rest] = String(node.label || '').split(':')
          const token = rest.join(':')
          return `${valueLabel[token] || token || node.label}：${actionLabel[action] || action}`
        }
        const choiceFor = nodeId => {
          const decision = decisions.find(item => item.id === nodeId)
          if (!decision) return '还没有选定方案'
          const labels = currentChoiceLabels(decision)
          return labels.length ? labels.join('、') : '还没有选定方案'
        }
        const goalText = graph.goal || nodes.find(node => node.type === 'goal')?.label || ''
        return h('div', { className: 'ddp-panel ddp-impact-map' },
          h('h3', null, '改动影响'),
          h('div', { className: 'ddp-panel-empty' }, '如果改了某项选择，哪些后续决定也要重新看？下面按卡片列出来，不需要读节点图。'),
          goalText ? h('div', { className: 'ddp-map-goal' },
            h('div', { className: 'ddp-map-eyebrow' }, '你这次要做的'),
            h('div', { className: 'ddp-map-goal-text' }, goalText)) : null,
          constraintNodes.length > 0 ? h('div', { className: 'ddp-panel-item ddp-map-rules' },
            h('strong', null, '当前规则对这些决定的要求'),
            ...constraintNodes.map(node => h('div', { key: node.id, className: 'meta' }, constraintText(node)))) : null,
          graph.conflicts?.length > 0 ? h('div', { className: 'ddp-map-conflict', role: 'note' },
            h('strong', null, '这两项选择可能对不上'),
            ...graph.conflicts.map((conflict, index) => h('div', { key: `conflict-${index}`, className: 'meta' },
              `${labelOf(conflict.a)} ↔ ${labelOf(conflict.b)}：同一类事情选了不同做法，请核对是否符合你的本意。`))) : null,
          h('div', { className: 'ddp-map-section-title' },
            `共 ${decisionNodes.length} 个决定，${edges.filter(edge => edge.type === 'depends_on').length} 条影响关系`),
          h('div', { className: 'ddp-map-list' },
            ...decisionNodes.map((node, index) => {
              const decision = decisions.find(item => item.id === node.id)
              const down = downstream(node.id)
              const up = upstream(node.id)
              const outgoing = edges.filter(edge => edge.from === node.id && edge.type === 'depends_on')
              const incoming = edges.filter(edge => edge.to === node.id && edge.type === 'depends_on')
              const inferred = outgoing.some(edge => edge.confidence === 'inferred') || incoming.some(edge => edge.confidence === 'inferred')
              const policyLabel = decision && ['block', 'require_approval', 'remind'].includes(decision.policyAction)
                ? POLICY_ACTION_LABEL[decision.policyAction]
                : ''
              return h('article', { key: node.id, className: 'ddp-map-card' },
                h('div', { className: 'ddp-map-card-head' },
                  h('span', { className: 'ddp-map-index' }, String(index + 1)),
                  h('strong', null, labelOf(node.id)),
                  policyLabel ? h('span', { className: 'ddp-badge default' }, policyLabel) : null),
                h('div', { className: 'ddp-map-choice' }, `现在选的是：${choiceFor(node.id)}`),
                decision?.justification ? h('p', { className: 'ddp-map-why' }, decision.justification) : null,
                (up.length > 0 || down.length > 0) ? h('div', { className: 'ddp-map-links' },
                  up.length > 0 ? h('div', { className: 'ddp-map-link-row' },
                    h('b', null, '受这些影响：'), up.map(labelOf).join('、')) : null,
                  down.length > 0 ? h('div', { className: 'ddp-map-link-row' },
                    h('b', null, '改了它还要重看：'), down.map(labelOf).join('、')) : null,
                  inferred ? h('div', { className: 'ddp-map-infer' }, '其中“提到另一项”的关系是系统推测的，请核对是否符合你的本意。') : null) : h('div', { className: 'ddp-map-links none' }, '目前没有和其他决定连在一起。'),
                h('div', { className: 'ddp-map-card-actions' },
                  h('button', {
                    type: 'button',
                    className: 'ddp-btn ghost',
                    onClick: () => {
                      requestFocus(sessionId, node.id)
                      setTab('decisions')
                    },
                  }, '去改这个选择')))
            })),
          graph.replan?.reviewNodes?.length ? h('div', { className: 'ddp-map-replan' },
            h('strong', null, '如果改动前面的选择，需要重新检查：'),
            graph.replan.reviewNodes.map(node => node.label || node.id).join('、')) : null)
      }

      const AUDIT_FILTERS = [['all', '全部'], ['gate', '工具拦截'], ['drift', '发现偏离'], ['revision', '修改核验'], ['budget', '预算'], ['policy', '规则']]
      const matchesAudit = entry => {
        if (auditFilter === 'all') return true
        const event = String(entry.event || '')
        if (auditFilter === 'gate') return event.startsWith('gate.')
        if (auditFilter === 'drift') return event.startsWith('drift.')
        if (auditFilter === 'revision') return event.startsWith('revision.') || event.startsWith('decision.')
        if (auditFilter === 'budget') return event === 'analysis.blocked'
        if (auditFilter === 'policy') return event.startsWith('policy.')
        return true
      }
      const exportAudit = format => {
        const data = { sessionId, exportedAt: new Date().toISOString(), summary: payload?.state?.auditSummary || null, drift: driftFindings, audit }
        let content
        let type
        let ext
        if (format === 'json') {
          content = JSON.stringify(data, null, 2)
          type = 'application/json'
          ext = 'json'
        } else {
          const lines = [`# DSH Decision 操作记录 — ${sessionId}`, '', `导出时间：${data.exportedAt}`, '', `记录：${audit.length}`, '']
          for (const entry of [...audit].reverse()) {
            const eventLabel = auditEventLabel(entry.event)
            const rawEvent = entry.event && entry.event !== eventLabel ? `（原始事件：${entry.event}）` : ''
            lines.push(`- **${eventLabel}**${rawEvent}${entry.status ? ` · ${auditStatusLabel(entry.status)}` : ''}${entry.title ? ` · ${entry.title}` : ''}${entry.toolName ? ` · 工具：${entry.toolName}` : ''}${entry.policyId ? ` · 规则：${entry.policyId}` : ''}${entry.timestamp ? ` · ${new Date(entry.timestamp).toISOString()}` : ''}`)
          }
          lines.push('', '## 发现偏离', '')
          if (!driftFindings.length) lines.push('- 无')
          for (const item of driftFindings) lines.push(`- **${SEVERITY_LABEL[item.severity] || item.severity || '中等'}** · ${item.title}${item.detail ? ` — ${item.detail}` : ''}`)
          content = lines.join('\n')
          type = 'text/markdown'
          ext = 'md'
        }
        const url = URL.createObjectURL(new Blob([content], { type }))
        const link = document.createElement('a')
        link.href = url
        link.download = `dsh-decision-audit-${Date.now()}.${ext}`
        link.click()
        setTimeout(() => URL.revokeObjectURL(url), 1000)
      }
      const renderAuditTab = () => {
        const visibleAudit = audit.filter(matchesAudit)
        const toneFor = event => {
          const value = String(event || '')
          if (value === 'gate.blocked' || value === 'drift.detected') return 'danger'
          if (value === 'gate.approval_requested' || value === 'analysis.blocked' || value === 'decision.not_followed') return 'warn'
          if (value === 'decision.verified' || value === 'memory.remembered') return 'good'
          return 'info'
        }
        return h('div', { className: 'ddp-panel' },
          h('h3', null, '最近记录'),
          h('div', { className: 'ddp-panel-empty' }, `按时间列出系统做过的事，共 ${visibleAudit.length} 条。点“技术详情”才能看到程序用的原始字段名。`),
          h('div', { className: 'ddp-tabs', role: 'group', 'aria-label': '记录筛选' },
            AUDIT_FILTERS.map(([id, label]) => h('button', {
              key: id,
              type: 'button',
              className: 'ddp-tab',
              'aria-pressed': auditFilter === id,
              'data-active': auditFilter === id ? 'true' : 'false',
              onClick: () => setAuditFilter(id),
            }, label))),
          h('div', { className: 'ddp-panel-actions' },
            h('button', { type: 'button', className: 'ddp-btn ghost', disabled: audit.length === 0, onClick: () => exportAudit('json') }, '导出 JSON'),
            h('button', { type: 'button', className: 'ddp-btn ghost', disabled: audit.length === 0, onClick: () => exportAudit('markdown') }, '导出 Markdown')),
          driftFindings.length > 0 ? h('div', { className: 'ddp-map-conflict' },
            h('strong', null, `需要注意：发现 ${driftFindings.length} 处偏离`),
            ...driftFindings.slice().reverse().map(item => h('div', { key: item.key || item.id, className: 'meta' }, `${SEVERITY_LABEL[item.severity] || item.severity || '中等'} · ${item.title}${item.detail ? ` — ${item.detail}` : ''}`))) : null,
          visibleAudit.length === 0 ? h('div', { className: 'ddp-panel-empty' }, '当前筛选下没有记录。') : h('div', { className: 'ddp-timeline' },
            visibleAudit.slice().reverse().map((entry, index) => h('div', { key: `${entry.timestamp || 0}-${index}`, className: 'ddp-timeline-item', 'data-tone': toneFor(entry.event) },
              h('div', { className: 'ddp-timeline-time' }, entry.timestamp ? new Date(entry.timestamp).toLocaleString() : '时间未知'),
              h('strong', { title: entry.event ? `原始事件名：${entry.event}` : undefined }, auditEventLabel(entry.event)),
              h('div', { className: 'meta' }, [
                entry.title,
                entry.toolName ? `工具 ${entry.toolName}` : '',
                entry.status ? `状态 ${auditStatusLabel(entry.status)}` : '',
                entry.policyId ? `规则 ${entry.policyId}` : '',
              ].filter(Boolean).join(' · ')),
              entry.event || entry.status || entry.reason ? h('details', { className: 'ddp-details' },
                h('summary', null, '技术详情'),
                h('div', { className: 'meta' }, [
                  entry.event ? `事件：${entry.event}` : '',
                  entry.status ? `状态：${entry.status}` : '',
                  entry.reason ? `原因：${entry.reason}` : '',
                ].filter(Boolean).join(' · '))) : null))))
      }

      const selectRulePreset = preset => {
        if (!preset || !ruleWizardEnabled || policyBusy || !policyData) return
        const nextActions = { ...preset.actions }
        setRuleActions(nextActions)
        setRulePreset(preset.id)
        setPolicyText(buildPolicyTextFromActions(nextActions))
        setPolicyUndo(null)
        setPolicyErr('')
        setPolicyErrDetail('')
        setPolicyAdvancedDirty(false)
        setPolicyMsg(`已填入「${preset.label}」：${preset.desc} 还需要点“保存规则”才会生效。`)
      }

      const setRuleActionState = (actionId, state) => {
        if (!ruleWizardEnabled || policyBusy || !policyData) return
        const next = { ...ruleActions, [actionId]: state }
        setRuleActions(next)
        setRulePreset(presetForActions(next) || 'custom')
        setPolicyText(buildPolicyTextFromActions(next))
        setPolicyMsg('已更新选择；还需要点“保存规则”才会生效。')
        setPolicyErr('')
        setPolicyErrDetail('')
        setPolicyAdvancedDirty(false)
      }

      const renderPolicyTab = () => {
        const heading = h('h3', null, '做事规则（Decision Contract）')
        const hint = h('div', { className: 'ddp-panel-empty' }, '这里规定 AI 在这个项目里能做什么：哪些可以直接做，哪些要先问你，哪些一律禁止。')
        if (!policyData && !policyErr) {
          return h('div', { className: 'ddp-panel' },
            heading, hint,
            h('div', { className: 'ddp-panel-empty', role: 'status', 'aria-live': 'polite' }, '正在读取当前项目规则…'))
        }
        if (!policyData) {
          return h('div', { className: 'ddp-panel' },
            heading, hint,
            h('div', { className: 'ddp-panel-error', role: 'alert', tabIndex: -1, ref: policyErrorRef }, policyErr,
              policyErrDetail ? h('details', { className: 'ddp-details' },
                h('summary', null, '技术详情'),
                h('div', { className: 'meta' }, policyErrDetail)) : null),
            h('div', { className: 'ddp-panel-actions' },
              h('button', { type: 'button', className: 'ddp-btn primary', disabled: policyBusy, onClick: loadPolicy }, policyBusy ? '读取中…' : '重试读取')))
        }
        const policyErrorNode = policyErr ? h('div', {
          className: 'ddp-panel-error',
          role: 'alert',
          tabIndex: -1,
          ref: policyErrorRef,
        }, policyErr,
          policyErrDetail ? h('details', { className: 'ddp-details' },
            h('summary', null, '技术详情'),
            h('div', { className: 'meta' }, policyErrDetail)) : null) : null
        const currentPreset = RULE_PRESETS.find(preset => preset.id === rulePreset) || null
        const summary = { auto: [], ask: [], block: [] }
        for (const action of RULE_ACTIONS) {
          const state = ruleActions[action.id] || 'ask'
          summary[state].push(action.label)
        }
        const pathText = policyData?.path ? `：${policyData.path}` : ''
        const scopeNote = policyData?.workspace === false
          ? '当前会话没有可用工作区，暂时不能保存规则。'
          : `只作用于当前工作区${pathText}；换到别的项目不会生效。`
        return h('div', { className: 'ddp-panel ddp-rule-wizard' },
          heading, hint,
          h('div', { className: 'ddp-panel-item ddp-scope-note' },
            h('strong', null, '只影响当前项目（工作区）'),
            h('div', { className: 'meta' }, scopeNote)),
          !ruleWizardEnabled ? h('div', { className: 'ddp-panel-item' },
            h('strong', null, '当前规则包含高级设置'),
            h('div', { className: 'meta' }, '这份规则里有向导不认识的条目（例如只提醒、费用限制或自定义分类）。为避免误删，向导暂时只读；请用下方高级编辑修改并保存。'),
            policyErrorNode,
            h('div', { className: 'ddp-panel-actions' },
              h('button', {
                type: 'button',
                className: 'ddp-btn primary',
                disabled: policyBusy || !policyData || policyData.workspace === false,
                onClick: savePolicy,
              }, policyBusy ? '保存中…' : '保存原文修改'),
              h('button', { type: 'button', className: 'ddp-btn', disabled: policyBusy || !policyData, onClick: loadPolicy }, '重新读取'),
              h('button', {
                type: 'button',
                className: 'ddp-btn ghost',
                disabled: policyBusy,
                onClick: () => {
                  const preset = RULE_PRESETS[0]
                  const nextActions = { ...preset.actions }
                  setRuleWizardEnabled(true)
                  setRuleExtrasPresent(false)
                  setRuleActions(nextActions)
                  setRulePreset(preset.id)
                  setPolicyText(buildPolicyTextFromActions(nextActions))
                  setPolicyAdvancedDirty(false)
                  setPolicyErr('')
                  setPolicyErrDetail('')
                  setPolicyMsg('已改为「谨慎改动」，其他高级项会被移除；保存后才会生效。')
                },
              }, '用向导重新设置（会去掉高级项）'))) : h('div', { className: 'ddp-rule-steps' },
            h('section', { className: 'ddp-rule-step' },
              h('h4', null, '第 1 步：先选一种整体风格'),
              h('div', { className: 'ddp-rule-presets' },
                RULE_PRESETS.map(preset => h('button', {
                  key: preset.id,
                  type: 'button',
                  className: 'ddp-rule-preset',
                  'data-active': rulePreset === preset.id ? 'true' : 'false',
                  'aria-pressed': rulePreset === preset.id,
                  disabled: policyBusy || !policyData || policyAdvancedDirty,
                  onClick: () => selectRulePreset(preset),
                },
                h('div', { className: 'ddp-rule-preset-head' },
                  h('strong', null, preset.label),
                  preset.badge ? h('span', { className: 'ddp-badge default' }, preset.badge) : null),
                h('div', { className: 'meta' }, preset.desc))))),
            h('section', { className: 'ddp-rule-step' },
              h('h4', null, '第 2 步：逐项决定 AI 可以怎么做'),
              h('div', { className: 'ddp-panel-empty' }, '直接做 = 不用问你；先问我 = 停下来等你同意；禁止 = 直接拦下。这里五项都能在工具调用前生效。改完记得在下一步保存。'),
              ...RULE_ACTIONS.map(action => h('div', { key: action.id, className: 'ddp-rule-row' },
                h('div', { className: 'ddp-rule-copy' },
                  h('strong', null, action.label),
                  h('div', { className: 'meta' }, action.desc)),
                h('div', { className: 'ddp-rule-seg', role: 'group', 'aria-label': `${action.label}怎么处理` },
                  RULE_STATE_OPTIONS.map(state => h('button', {
                    key: state,
                    type: 'button',
                    className: 'ddp-rule-seg-btn',
                    'data-active': (ruleActions[action.id] || 'ask') === state ? 'true' : 'false',
                    'aria-pressed': (ruleActions[action.id] || 'ask') === state,
                    disabled: policyBusy || !policyData || policyAdvancedDirty,
                    onClick: () => setRuleActionState(action.id, state),
                  }, RULE_STATE_LABEL[state])))))),
            h('section', { className: 'ddp-rule-step' },
              h('h4', null, '第 3 步：核对并保存'),
              h('div', { className: 'ddp-rule-summary' },
                h('div', { className: 'ddp-summary-row', 'data-tone': 'good' }, h('b', null, '可以直接做'), h('span', null, summary.auto.join('、') || '（没有）')),
                h('div', { className: 'ddp-summary-row', 'data-tone': 'warn' }, h('b', null, '会先问你'), h('span', null, summary.ask.join('、') || '（没有）')),
                h('div', { className: 'ddp-summary-row', 'data-tone': 'block' }, h('b', null, '禁止'), h('span', null, summary.block.join('、') || '（没有）'))),
              policyAdvancedDirty ? h('div', { className: 'ddp-panel-error', role: 'alert' }, '高级原文已被手动修改，上面的摘要与原文可能不一致；保存会以原文为准。要用向导请点“恢复推荐设置”。') : null,
              h('div', { className: 'ddp-panel-empty' }, '规则只决定 AI 能不能直接做；不会替它写代码，也不会自动修改项目。保存后，后续新的操作按这套规则检查。'),
              policyErrorNode,
              policyMsg ? h('div', { className: 'ddp-panel-msg', role: 'status', 'aria-live': 'polite' }, policyMsg) : null,
              h('div', { className: 'ddp-panel-actions' },
                h('button', {
                  type: 'button',
                  className: 'ddp-btn primary',
                  disabled: policyBusy || !policyData || policyData.workspace === false,
                  onClick: savePolicy,
                }, policyBusy ? '保存中…' : '保存规则'),
                h('button', { type: 'button', className: 'ddp-btn', disabled: policyBusy || !policyData, onClick: loadPolicy }, '重新读取'),
                h('button', { type: 'button', className: 'ddp-btn ghost', disabled: policyBusy || !policyData, onClick: () => selectRulePreset(RULE_PRESETS[0]) }, '恢复推荐设置'))))
          ,
          h('details', { className: 'ddp-details' },
            h('summary', null, '高级：查看或直接编辑规则原文（了解 YAML 再用）'),
            h('div', { className: 'ddp-panel-empty' }, '规则原文保存在当前项目的 .dsh-decision.policy.yml。向导保存会重写这份文件；在这里编辑的是原文，保存前请确认没有写错。'),
            h('textarea', {
              className: 'ddp-input ddp-policy-text',
              value: typeof policyText === 'string' ? policyText : '',
              spellCheck: false,
              disabled: policyBusy,
              'aria-label': '规则原文（YAML）',
              onChange: event => {
                setPolicyText(event.target.value)
                setRulePreset('custom')
                setPolicyAdvancedDirty(true)
              },
            }),
            h('div', { className: 'ddp-panel-empty' }, '高级字段：autonomous=直接做，remind=只提醒，require_approval=先问，prohibited=禁止；constraints 可限制费用和公开接口。')))
      }

      const renderMemoryTab = () => {
        const errorNode = memoryErr ? h('div', {
          className: 'ddp-panel-error',
          role: 'alert',
          tabIndex: -1,
          ref: memoryErrorRef,
        }, memoryErr,
          memoryErrDetail ? h('details', { className: 'ddp-details' },
            h('summary', null, '技术详情'),
            h('div', { className: 'meta' }, memoryErrDetail)) : null) : null
        const manualEntries = memory.filter(entry => entry.source === 'user_saved_choice').slice().reverse()
        const autoEntries = memory.filter(entry => entry.source !== 'user_saved_choice').slice().reverse()
        const renderGroup = (title, entries, emptyText) => h('div', { className: 'ddp-memory-group' },
          h('h4', null, title),
          entries.length === 0
            ? h('div', { className: 'ddp-panel-empty' }, emptyText)
            : entries.map(entry => h('div', { key: entry.id || `${entry.title}-${entry.updatedAt}`, className: 'ddp-panel-item', 'data-source': entry.source || 'manual' },
              h('strong', null, entry.title),
              h('div', { className: 'meta' }, `记住的做法：${(entry.selected || []).join('、')}`),
              h('div', { className: 'meta' }, [
                entry.source === 'user_saved_choice' ? '你主动点“记住这个选择”保存的' : '你改过，后续回答确认改到位后自动记住的',
                entry.updatedAt ? new Date(entry.updatedAt).toLocaleString() : '',
              ].filter(Boolean).join(' · ')),
              h('div', { className: 'ddp-panel-actions' },
                h('button', {
                  type: 'button',
                  className: 'ddp-btn ghost',
                  disabled: memoryBusy,
                  onClick: () => removeMemory(entry),
                }, '删除这条记忆')))))
        return h('div', { className: 'ddp-panel' },
          h('h3', null, '记住的选择（Decision Memory）'),
          h('div', { className: 'ddp-panel-item ddp-memory-policy' },
            h('strong', null, '什么会出现在这里？'),
            h('div', { className: 'meta' }, 'AI 没问你就选的默认项：不会自动记住。'),
            h('div', { className: 'meta' }, '你改过后提交，后续回答确认改到位：自动记住。'),
            h('div', { className: 'meta' }, '任何时候点卡片上的“记住这个选择”：立刻记住（只记录，不会发出修改）。')),
            h('div', { className: 'ddp-panel-empty' }, '这里只记录当前项目，不会混入其他项目；记住的偏好会作为参考带入下一轮上下文（最多 8 条），但它不是硬性规则，也不是发送修改。要强制限制 AI，请到“做事规则”。'),
          memoryErr ? errorNode : null,
          memoryErr ? h('div', { className: 'ddp-panel-actions' },
            h('button', { type: 'button', className: 'ddp-btn', disabled: memoryBusy, onClick: loadMemory }, memoryBusy ? '读取中…' : '重试读取')) : null,
          !memoryLoaded && !memoryErr ? h('div', { className: 'ddp-panel-empty', role: 'status', 'aria-live': 'polite' }, '正在读取…') : null,
          memoryLoaded && !memoryBusy && !memoryErr ? h('div', null,
            renderGroup('我亲手记住的', manualEntries, '还没有你亲手记住的选择。在“这次的选择”里点“记住这个选择”即可。'),
            renderGroup('改过后，后续回答确认的', autoEntries, '还没有修改后被确认的选择。')) : null)
      }

      const headerNode = h('header', { className: 'ddp-head' },
        h('div', null,
          h('div', { style: { display: 'flex', alignItems: 'center', gap: '6px' } },
            h('h1', { className: 'ddp-title', title: '决策治理' }, 'Decision'),
            stageInfo ? h('span', { className: 'ddp-stage' }, stageInfo.label) : null),
          h('div', { className: 'ddp-sub' },
            h('span', { className: 'ddp-dot', 'data-state': status }),
            h('span', null, loading ? '正在读取选择状态…' : statusText))),
        h('div', { className: 'ddp-actions' },
          h('button', { type: 'button', className: 'ddp-btn', onClick: () => analyze(), disabled: analyzing || loading }, analyzing ? '检查中…' : '重新检查'),
          h('button', { type: 'button', className: 'ddp-btn', onClick: () => setSettingsOpen(value => !value) }, '设置')))

      if (!sessionId) {
        return h('div', { className: 'dsh-decision-panel' },
          headerNode,
          h('div', { className: 'ddp-empty' }, h('strong', null, '等待会话'), '打开对话后，这里会列出需要你确认的 AI 选择。'))
      }

      if (tab === 'graph') {
        return h('div', { className: 'dsh-decision-panel' },
          headerNode, tabsNode,
          h('div', {
            className: 'ddp-tabpanel',
            role: 'tabpanel',
            id: 'ddp-tabpanel-graph',
            'aria-labelledby': 'ddp-tab-graph',
            tabIndex: 0,
          }, renderGraphTab()))
      }

      if (tab !== 'decisions') {
        return h('div', { className: 'dsh-decision-panel' },
          headerNode, tabsNode,
          h('div', {
            className: 'ddp-tabpanel',
            id: 'ddp-tabpanel-future',
          },
          futureTabsNode,
          h('div', {
            className: 'ddp-future-view',
            role: 'tabpanel',
            id: `ddp-tabpanel-${tab}`,
            'aria-labelledby': `ddp-subtab-${tab}`,
            tabIndex: 0,
          }, tab === 'policy' ? renderPolicyTab() : tab === 'memory' ? renderMemoryTab() : renderAuditTab())))
      }

      return h('div', { className: 'dsh-decision-panel' },
        headerNode, tabsNode,
        h('div', {
          className: 'ddp-tabpanel',
          role: 'tabpanel',
          id: 'ddp-tabpanel-decisions',
          'aria-labelledby': 'ddp-tab-decisions',
          tabIndex: 0,
        },
        h('div', { className: 'ddp-flow-hint' },
          h('span', { className: 'ddp-flow-icon', 'aria-hidden': 'true' }, 'ⓘ'),
          h('div', null,
            h('strong', null, '修改什么时候生效？'),
            ' 你在下面改完并点“发送修改给 AI”后，插件会把修改作为下一条消息发给 AI，在下一轮回答中生效。上一轮已经完成的动作不会被倒回；只想留档请点“记住这个选择”，它不会发送修改。')),
        preview && (previewDecisions.length > 0 || preview.status === 'analyzing') ? h('section', { className: 'ddp-preview' },
          h('div', { className: 'ddp-preview-title' }, preview.status === 'analyzing' ? '正在推测执行前可能需要你确认的选择…' : `执行前推测 · ${previewDecisions.length} 项（不是已发生的事）`),
          h('div', { className: 'ddp-preview-sub' }, '执行前的推测，不是已经发生的事实；点选项可写入下方补充要求'),
          ...previewDecisions.map(item => h('div', { key: item.id, className: 'ddp-preview-item' },
            h('strong', null, item.title),
            item.justification ? h('p', null, item.justification) : null,
            h('div', { className: 'ddp-preview-options' },
              ...(item.options || []).map(option => h('button', {
                key: option.id,
                type: 'button',
                className: `ddp-preview-option${option.isDefault ? ' default' : ''}`,
                title: '执行前的推测，不是已经发生的事实；点选项可写入下方补充要求',
                onClick: () => setExtraNote(previous => `${previous}${previous.trim() ? '\n' : ''}「${item.title}」选择「${option.label}」。`),
              }, option.isDefault ? `${option.label} · 默认` : option.label)))))) : null,
        driftFindings.length > 0 ? h('section', { className: 'ddp-drift' },
          h('div', { className: 'ddp-drift-title' }, `发现偏离 · ${driftFindings.length} 项`),
          h('div', { className: 'ddp-drift-hint' }, '和之前确认的选择、规则或实际操作不一致'),
          ...driftFindings.slice(-5).map(item => h('div', { key: item.key || item.id, className: 'ddp-drift-item' },
            h('strong', null, item.title),
            item.detail ? h('span', null, ` — ${item.detail}`) : null))) : null,
        !decisionsStale && graphSummary && graphSummary.decisionNodes > 0 ? h('div', { className: 'ddp-graph-summary' },
          `这些选择之间有 ${(graph?.edges || []).filter(edge => edge.type === 'depends_on').length} 条影响关系${graphSummary.conflicts > 0 ? `，${graphSummary.conflicts} 处可能对不上` : ''}。`,
          h('button', {
            type: 'button',
            className: 'ddp-btn ghost',
            onClick: () => setTab('graph'),
          }, '看看改动影响')) : null,
        error ? h('p', { className: 'ddp-error', role: 'alert' }, error) : null,
        notice ? h('p', { className: 'ddp-notice', role: 'status', 'aria-live': 'polite' }, notice) : null,
        settingsOpen ? h(Settings, { settings: payload?.settings || {}, onSave: saveSettings, onClose: () => setSettingsOpen(false), saving: savingSettings }) : null,
        !payload && loading ? h('div', { className: 'ddp-empty' }, '正在读取选择状态…') : null,
        payload && decisions.length === 0 ? h('div', { className: 'ddp-empty' },
          h('strong', null, decisionsStale ? '本轮回答还没有检查结果' : status === 'analyzing' ? '正在检查 AI 自己做的选择' : '没有需要现在确认的选择'),
          decisionsStale
            ? '上一轮的选择已经收起，避免把旧决策当成这一轮的。回答完成后会自动分析当前回答；也可以点“重新检查”。'
            : status === 'analyzing' ? '回答完成后，这里会列出会影响结果的选择。' : '当前回答里的选择要么已经明确指定，要么只是执行细节。你可以继续对话。') : null,
        visible.map(decision => h(DecisionCard, {
          key: decision.id,
          decision,
          edit: editFor(edits, decision),
          dirty: dirtyRef.current.has(decision.id),
          remembered: isRemembered(decision),
          onRemember: rememberDecision,
          onSelect: selectOption,
          onToggleCustom: toggleCustom,
          onCustomText: setCustomText,
          onEvidence: item => setEvidence(previous => ({ ...previous, [item.id]: !previous[item.id] })),
          onJump: jumpEvidence,
          evidenceOpen: Boolean(evidence[decision.id]),
          onExplore: item => setExplore(previous => ({ ...previous, [item.id]: !previous[item.id] })),
          exploreOpen: Boolean(explore[decision.id]),
        })),
        hiddenCount > 0 ? h('div', { className: 'ddp-more' },
          h('button', { type: 'button', className: 'ddp-btn ghost', onClick: () => setShowAll(true) }, `展开其余 ${hiddenCount} 项选择`)) : null,
        showAll && decisions.length > maxVisible ? h('div', { className: 'ddp-more' },
          h('button', { type: 'button', className: 'ddp-btn ghost', onClick: () => setShowAll(false) }, '收起')) : null,
        h('div', { className: 'ddp-coverage-hint' },
          '这里只列出能找到原话依据的选择；没有列出的选择仍可能存在。没看到想改的，可以在下面补充一句，一并交给 AI。'),
        h('textarea', {
          className: 'ddp-input ddp-note',
          value: extraNote,
          placeholder: '补充一个侧栏没有列出的修改或关注点…',
          'aria-label': '补充侧栏没有列出的要求',
          onChange: event => setExtraNote(event.target.value),
        }),
        pending ? h('p', { className: 'ddp-notice', role: 'status', 'aria-live': 'polite' },
          pending.changeCount > 0
            ? `已提交 ${pending.changeCount} 项修改${pending.extraNote ? '及补充要求' : ''}，等后续回答出来后会自动确认有没有体现。`
            : '已提交补充要求，等后续回答出来后会自动确认有没有体现。') : null,
        h('footer', { className: 'ddp-footer' },
          h('div', { className: 'ddp-footer-row' },
            h('div', { className: 'ddp-count' },
              changedCount > 0 ? h('b', null, `已修改 ${changedCount} 项`) : extraNote.trim() ? '补充 1 条' : '尚未修改',
              usage && usage.calls > 0 ? h('div', { className: 'ddp-usage' }, usageText(usage, payload?.settings)) : null,
              personalization?.totalEdits > 0 ? h('div', { className: 'ddp-pref' }, `偏好：${personalization.summary}`) : null),
            h('div', { className: 'ddp-actions' },
              h('button', { type: 'button', className: 'ddp-btn', onClick: reset, disabled: pending || !hasSubmit }, '撤销修改'),
              h('button', { type: 'button', className: 'ddp-btn primary', onClick: apply, disabled: applying || pending || !hasSubmit },
                applying ? '提交中…' : pending ? '等待回答确认…' : '发送修改给 AI'))))))
    }

    function apply(ctx) {
      const openGovernanceTab = (sessionId, targetTab = 'decisions') => {
        if (governanceSnapshotCache.sessionId === sessionId && governanceSnapshotCache.payload?.state) {
          const state = governanceSnapshotCache.payload.state
          const generationId = reminderGenerationId(state)
          ackGeneration(reminderAckKey(sessionId, generationId))
        }
        ctx.sidebarRight?.openTabIn?.(sessionId, KIND)
        window.setTimeout(() => {
          window.dispatchEvent(new CustomEvent('dsh-decision:tab', { detail: targetTab || 'decisions' }))
        }, 160)
      }
      const inputFor = sessionId => {
        const scope = ctx.sessions?.scope?.(sessionId)
        const conversation = scope?.get?.('conversation')
        return conversation?.input?.for?.(scope)
      }
      const readDraft = sessionId => String(inputFor(sessionId)?.state?.getSnapshot?.().draft || '')
      const writeDraft = (sessionId, text) => {
        const input = inputFor(sessionId)
        if (!input) throw new Error('输入框暂不可用')
        input.setDraft(String(text))
      }
      ctx.effect(() => {
        const style = document.createElement('style')
        style.dataset.dshDecision = 'true'
        style.textContent = CSS
        document.head.appendChild(style)
        return () => style.remove()
      }, 'decision: styles')

      ctx.effect(() => ctx.sidebarRightTabs.register({
        id: ID,
        kind: KIND,
        priority: 'extension',
        title: () => '待确认选择',
        guide: [{
          id: 'decision',
          order: 45,
          title: () => '待确认选择',
          description: () => '查看 AI 替你做的选择，需要时改成你的方案',
          icon: DecisionIcon,
        }],
      }), 'decision: sidebar tab type')

      ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({
        name: 'sidebar.right.pane.tab',
        key: ID,
        inject: sessionId => ({ sessionId }),
      }, DecisionPanel))

      ctx.slots.inject('shell.overlay', () => ctx.slots.register({
        name: 'shell.overlay',
        id: 'dsh-decision.reminder',
        order: 80,
        inject: () => ({
          getSessionId: () => ctx.sidebarRight?.mounted?.getSnapshot?.(),
          openDecision: (sessionId, decisionId) => {
            requestFocus(sessionId, decisionId)
            ctx.sidebarRight?.openTabIn?.(sessionId, KIND)
          },
          isPanelOpen: () => ctx.sidebarRight?.isExpanded?.() === true && ctx.sidebarRight?.active?.()?.kind === KIND,
          saveSettings: patch => request('settings', { body: patch }).then(payload => payload.settings),
        }),
      }, DecisionReminder))

      ctx.slots.inject('shell.overlay', () => ctx.slots.register({
        name: 'shell.overlay',
        id: 'dsh-decision.checkpoint',
        order: 75,
        inject: () => ({
          getSessionId: () => ctx.sidebarRight?.mounted?.getSnapshot?.(),
          respond: (sessionId, id, choice) => request('checkpoint', { body: { sessionId, id, choice } }),
        }),
      }, CheckpointOverlay))

      ctx.slots.inject('shell.overlay', () => ctx.slots.register({
        name: 'shell.overlay',
        id: 'dsh-decision.preflight-panel',
        order: 68,
        inject: () => ({
          getSessionId: () => ctx.sidebarRight?.mounted?.getSnapshot?.(),
          getDraft: sessionId => readDraft(sessionId),
          setDraft: (sessionId, text) => writeDraft(sessionId, text),
        }),
      }, PreflightPanelOverlay))

      ctx.slots.inject('conversation.chat.assistant-actions', () => ctx.slots.register({
        name: 'conversation.chat.assistant-actions',
        id: 'dsh-decision.anchor',
        order: 120,
        inject: sessionId => ({
          sessionId,
          open: targetTab => openGovernanceTab(sessionId, targetTab),
        }),
      }, MessageAnchorAction))

      ctx.slots.inject('conversation.input.overlay', () => ctx.slots.register({
        name: 'conversation.input.overlay',
        id: 'dsh-decision.governance-bar',
        order: 30,
        inject: sessionId => ({
          sessionId,
          open: targetTab => openGovernanceTab(sessionId, targetTab),
        }),
      }, InputGovernanceBar))

      ctx.slots.inject('conversation.input.left', () => ctx.slots.register({
        name: 'conversation.input.left',
        id: 'dsh-decision.preflight-trigger',
        order: 40,
        inject: sessionId => ({
          sessionId,
          getDraft: id => readDraft(id),
        }),
      }, PreflightTrigger))

      // Open the panel once per analysed generation so new implicit decisions
      // are visible without requiring the user to hunt for the sidebar entry.
      ctx.effect(() => {
        let stopped = false
        let lastKey = ''
        const tick = async () => {
          if (stopped || document.visibilityState === 'hidden') return
          const sidebar = ctx.sidebarRight
          const sessionId = sidebar?.mounted?.getSnapshot?.()
          if (!sessionId) return
          if (sidebar.isExpanded?.() && sidebar.active?.()?.kind === KIND) return
          try {
            const payload = await request('session', { params: { sessionId } })
            if (payload?.settings?.autoOpenSidebar !== true) return
            const state = payload?.state
            const decisions = state?.decisions || []
            if (!state?.stagePolicy?.autoOpen) return
            if (decisions.length === 0 && !state?.pendingRevision) return
            const key = `${sessionId}:${payload.state.activeGenerationId}:${payload.state.updatedAt}`
            if (key === lastKey) return
            lastKey = key
            sidebar.openTabIn(sessionId, KIND)
          } catch {
            // The panel still works when opened manually; auto-open is best-effort.
          }
        }
        const timer = setInterval(tick, 3000)
        return () => {
          stopped = true
          clearInterval(timer)
        }
      }, 'decision: auto open')
    }

    return {
      inject: ['slots', 'sidebarRightTabs', 'sidebarRight', 'sessions'],
      apply,
    }
  },
})
