window.__ModuleLoader__.load({
  id: '@rainfun/dsh-decision',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useMemo, useRef, useState } = React

    const ID = '@rainfun/dsh-decision'
    const KIND = 'decision-panel'
    const API_BASE = 'api/decision/'
    const CUSTOM_ID = '__custom__'
    const REMINDER_MODES = new Set(['ask', 'sidebar', 'toast', 'both'])
    const REMINDER_ASKED_KEY = 'dsh.decision.reminderAsked'
    const REMINDER_DISMISSED_KEY = 'dsh.decision.reminderDismissed'
    const REMINDER_FOCUS_KEY = 'dsh.decision.focus'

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

    const CSS = `
      .dsh-decision-panel{--dsh-border-subtle:var(--dsw-alias-border-l1,rgba(128,128,128,.24));--dsh-border-strong:color-mix(in srgb,var(--dsw-alias-label-secondary,currentColor) 48%,var(--dsw-alias-border-l1,transparent));--dsh-surface-subtle:var(--dsw-alias-bg-layer-1,rgba(128,128,128,.06));--dsh-bg-primary:var(--dsw-alias-bg-base,Canvas);--dsh-text-secondary:var(--dsw-alias-label-secondary,color-mix(in srgb,currentColor 64%,transparent));--dsh-accent-bg:var(--dsw-alias-link,#2f6fed);--dsh-accent-bg-hover:color-mix(in srgb,var(--dsw-alias-link,#2f6fed) 84%,#000);display:flex;flex-direction:column;gap:12px;padding:14px 14px 96px;color:var(--dsw-alias-label-primary,inherit);font-family:inherit;font-size:var(--dsh-content-font-size,13px);line-height:1.55;overflow:auto;height:100%;box-sizing:border-box}
      .dsh-decision-panel *{box-sizing:border-box}
      .ddp-head{display:flex;align-items:flex-start;justify-content:space-between;gap:10px;position:sticky;top:0;z-index:3;padding:2px 0 10px;background:var(--dsh-bg-primary,Canvas);background:color-mix(in srgb,var(--dsh-bg-primary,Canvas) 94%,transparent);backdrop-filter:blur(8px)}
      .ddp-title{margin:0;font-size:15px;font-weight:650;letter-spacing:.01em}
      .ddp-sub{display:flex;align-items:center;gap:7px;margin-top:3px;color:var(--dsh-text-secondary,color-mix(in srgb,currentColor 62%,transparent));font-size:12px}
      .ddp-dot{width:7px;height:7px;border-radius:99px;background:#8b93a1;flex:none}
      .ddp-dot[data-state=analyzing]{background:#4f8cff;animation:ddp-pulse 1.1s ease-in-out infinite}
      .ddp-dot[data-state=completed]{background:#2eaa72}
      .ddp-dot[data-state=error]{background:#e55353}
      .ddp-dot[data-state=applied],.ddp-dot[data-state=applying]{background:#c58a2b}
      .ddp-actions{display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end}
      .ddp-btn{appearance:none;border:1px solid var(--dsh-border-subtle,rgba(128,128,128,.28));background:transparent;color:inherit;border-radius:8px;padding:5px 9px;font:inherit;font-size:12px;cursor:pointer;white-space:nowrap}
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
      .ddp-card-top{display:flex;align-items:flex-start;justify-content:space-between;gap:8px}
      .ddp-card-title{font-weight:650;font-size:13px}
      .ddp-badge{font-size:10px;padding:1px 6px;border-radius:99px;border:1px solid var(--dsh-border-subtle,rgba(128,128,128,.28));color:var(--dsh-text-secondary,color-mix(in srgb,currentColor 62%,transparent));white-space:nowrap}
      .ddp-badge.default{border-color:transparent;background:var(--dsh-surface-subtle,rgba(128,128,128,.12));color:inherit}
      .ddp-badge.verified{border-color:rgba(46,170,114,.45);color:#2eaa72}
      .ddp-badge.not_followed,.ddp-badge.error{border-color:rgba(229,83,83,.45);color:#d94b4b}
      .ddp-explain{margin:4px 0 9px;color:var(--dsh-text-secondary,color-mix(in srgb,currentColor 68%,transparent));font-size:12px}
      .ddp-justify{margin:4px 0 9px;padding:6px 8px;border-left:2px solid var(--dsh-border-subtle,rgba(128,128,128,.3));color:var(--dsh-text-secondary,color-mix(in srgb,currentColor 72%,transparent));font-size:12px;font-style:italic}
      .ddp-preview{margin:0 0 12px;padding:10px;border:1px dashed var(--dsh-border-subtle,rgba(128,128,128,.3));border-radius:11px;background:var(--dsh-surface-subtle,rgba(128,128,128,.05))}
      .ddp-preview-title{font-size:12px;font-weight:650;margin-bottom:2px}
      .ddp-preview-sub{font-size:11px;color:var(--dsh-text-secondary,color-mix(in srgb,currentColor 62%,transparent));margin-bottom:6px}
      .ddp-preview-item{padding:7px 8px;border-radius:8px;background:var(--dsh-bg-primary,Canvas);margin-top:5px}
      .ddp-preview-item strong{font-size:12px}
      .ddp-preview-item p{margin:3px 0;font-size:11px;color:var(--dsh-text-secondary,color-mix(in srgb,currentColor 66%,transparent))}
      .ddp-preview-options{display:flex;gap:5px;flex-wrap:wrap;margin-top:4px}
      .ddp-preview-option{font-size:11px;padding:2px 6px;border-radius:6px;background:var(--dsh-surface-subtle,rgba(128,128,128,.1));color:var(--dsh-text-secondary,color-mix(in srgb,currentColor 70%,transparent))}
      .ddp-preview-option.default{color:var(--dsh-text-primary,inherit);background:var(--dsh-surface-subtle,rgba(128,128,128,.18));font-weight:600}
      .ddp-drift{margin:0 0 12px;padding:9px 10px;border:1px solid rgba(229,83,83,.35);border-radius:11px;background:rgba(229,83,83,.05)}
      .ddp-drift-title{font-size:12px;font-weight:650;color:#d94b4b;margin-bottom:5px}
      .ddp-drift-item{font-size:11px;padding:4px 0;border-top:1px solid rgba(229,83,83,.15)}
      .ddp-drift-item strong{font-size:11px}
      .ddp-drift-item span{color:var(--dsh-text-secondary,color-mix(in srgb,currentColor 65%,transparent))}
      .ddp-graph-summary{margin:0 0 10px;font-size:11px;color:var(--dsh-text-secondary,color-mix(in srgb,currentColor 62%,transparent))}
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
      .ddp-meta{display:flex;align-items:center;gap:4px;margin-top:8px;flex-wrap:wrap}
      .ddp-evidence{margin-top:8px;border-left:2px solid var(--dsh-border-subtle,rgba(128,128,128,.3));padding:5px 8px;color:var(--dsh-text-secondary,color-mix(in srgb,currentColor 66%,transparent));font-size:12px;white-space:pre-wrap}
      .ddp-explore{margin-top:7px;padding:8px;border-radius:8px;background:var(--dsh-surface-subtle,rgba(128,128,128,.08));font-size:12px}
      .ddp-empty{padding:26px 14px;text-align:center;color:var(--dsh-text-secondary,color-mix(in srgb,currentColor 62%,transparent));border:1px dashed var(--dsh-border-subtle,rgba(128,128,128,.3));border-radius:12px}
      .ddp-empty strong{display:block;color:inherit;font-size:13px;margin-bottom:4px}
      .ddp-more{font-size:12px;color:var(--dsh-text-secondary,color-mix(in srgb,currentColor 62%,transparent));text-align:center;padding:2px}
      .ddp-footer{position:sticky;bottom:0;z-index:4;margin:0 -14px -96px;padding:10px 14px 14px;border-top:1px solid var(--dsh-border-subtle,rgba(128,128,128,.24));background:var(--dsh-bg-primary,Canvas);background:color-mix(in srgb,var(--dsh-bg-primary,Canvas) 95%,transparent);backdrop-filter:blur(10px)}
      .ddp-footer-row{display:flex;align-items:center;justify-content:space-between;gap:8px}
      .ddp-count{font-size:12px;color:var(--dsh-text-secondary,color-mix(in srgb,currentColor 66%,transparent))}
      .ddp-count b{color:inherit}
      .ddp-usage{font-size:11px;color:var(--dsh-text-secondary);margin-top:2px;font-variant-numeric:tabular-nums}
      .ddp-stage{font-size:10px;padding:1px 6px;border-radius:99px;border:1px solid var(--dsh-border-subtle,rgba(128,128,128,.24));color:var(--dsh-text-secondary)}
      .ddp-coverage-hint{font-size:11px;line-height:1.5;color:var(--dsh-text-secondary);padding:2px 2px 0}
      .ddp-note{min-height:52px;resize:vertical;line-height:1.5}
      .ddp-pref{font-size:10px;color:var(--dsh-text-secondary);margin-top:2px}
      .ddp-error{margin:0;padding:8px 10px;border-radius:8px;border:1px solid rgba(229,83,83,.35);background:rgba(229,83,83,.08);color:#d94b4b;font-size:12px;white-space:pre-wrap}
      .ddp-notice{margin:0;padding:7px 10px;border-radius:8px;background:rgba(46,170,114,.1);color:#2eaa72;font-size:12px}
      .ddp-settings{display:flex;flex-direction:column;gap:8px;padding:10px;border:1px solid var(--dsh-border-subtle,rgba(128,128,128,.24));border-radius:10px;background:var(--dsh-surface-subtle,rgba(128,128,128,.04))}
      .ddp-field{display:flex;flex-direction:column;gap:3px;font-size:11px;color:var(--dsh-text-secondary,color-mix(in srgb,currentColor 64%,transparent))}
      .ddp-row{display:flex;gap:8px;align-items:center}
      .ddp-row>*{flex:1}
      .ddp-switch{display:flex;align-items:center;gap:6px;font-size:12px;color:inherit}
      .ddp-history{margin-top:6px;font-size:11px;color:var(--dsh-text-secondary,color-mix(in srgb,currentColor 62%,transparent))}
      .ddp-reminder{position:fixed;right:16px;bottom:16px;z-index:45;width:min(360px,calc(100vw - 32px));pointer-events:auto;border:1px solid var(--dsw-alias-border-l1,rgba(128,128,128,.28));border-radius:12px;padding:12px;background:var(--dsw-alias-bg-base,Canvas);color:var(--dsw-alias-label-primary,inherit);box-shadow:0 10px 32px rgba(0,0,0,.2);font-family:inherit;font-size:13px;line-height:1.5}
      .ddp-reminder strong{display:block;font-size:13px;font-weight:650;margin-bottom:4px}
      .ddp-reminder-body{margin:0 0 8px;font-size:12px;color:var(--dsw-alias-label-secondary,color-mix(in srgb,currentColor 68%,transparent))}
      .ddp-reminder-meta{margin:0 0 8px;font-size:11px;color:var(--dsw-alias-label-secondary,color-mix(in srgb,currentColor 60%,transparent))}
      .ddp-reminder-actions{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}
      .ddp-reminder-btn{appearance:none;border:1px solid var(--dsw-alias-border-l1,rgba(128,128,128,.28));background:transparent;color:inherit;border-radius:8px;padding:5px 9px;font:inherit;font-size:12px;cursor:pointer}
      .ddp-reminder-btn:hover{background:var(--dsw-alias-bg-layer-1,rgba(128,128,128,.09))}
      .ddp-reminder-btn.primary{background:var(--dsw-alias-link,#2f6fed);border-color:transparent;color:#fff;font-weight:600}
      .ddp-msg-action{appearance:none;border:0;background:transparent;color:var(--dsw-alias-label-secondary,color-mix(in srgb,currentColor 62%,transparent));font:inherit;font-size:11px;cursor:pointer;padding:2px 6px;border-radius:6px}
      .ddp-msg-action:hover{color:inherit;background:var(--dsw-alias-bg-layer-1,rgba(128,128,128,.12))}
      @keyframes ddp-pulse{0%,100%{opacity:.45}50%{opacity:1}}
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
        throw new Error(`接口返回了无法解析的内容（HTTP ${response.status}）`)
      }
      if (!response.ok || payload?.ok === false) {
        const message = payload?.error?.message || `请求失败（HTTP ${response.status}）`
        const error = new Error(message)
        error.code = payload?.error?.code
        throw error
      }
      return payload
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
      return `${calls} 次观察 · ${compact(input)} in / ${compact(output)} out${cost > 0 ? ` · $${cost.toFixed(4)}` : ''}`
    }

    const DIMENSION_LABEL = {
      value: '价值',
      preference: '偏好',
      epistemic: '依据',
      practical: '执行',
    }

    const STATUS_LABEL = {
      detected: '',
      modified: '已修改',
      applying: '提交中',
      applied: '等待落实',
      verified: '已落实',
      not_followed: '未落实',
      dismissed: '已忽略',
      stale: '已过期',
      budget_blocked: '预算已用尽',
    }

    function Badge({ children, tone }) {
      return h('span', { className: `ddp-badge ${tone || ''}` }, children)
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

    function DecisionCard({ decision, edit, dirty, onSelect, onToggleCustom, onCustomText, onEvidence, onJump, evidenceOpen, onExplore, exploreOpen }) {
      const selectedIds = edit.optionIds || []
      const edited = isChanged(edit, decision)
      const statusLabel = STATUS_LABEL[decision.status] || ''
      const priority = decision.personalizedPriority ?? decision.priority
      const priorityLabel = `优先级 ${priority}${decision.preferenceBoost > 0 ? ` · 偏好 +${decision.preferenceBoost}` : ''}`
      return h('section', {
        className: 'ddp-card',
        'data-decision-id': decision.id,
        'data-edited': edited ? 'true' : 'false',
        'data-status': decision.status || 'detected',
      },
      h('div', { className: 'ddp-card-top' },
        h('div', { className: 'ddp-card-title' }, decision.title),
        h('div', { className: 'ddp-actions' },
          statusLabel ? h(Badge, { tone: decision.status }, statusLabel) : null,
          decision.policyAction === 'block' ? h(Badge, { tone: 'error' }, '策略禁止') : null,
          decision.policyAction === 'require_approval' ? h(Badge, { tone: 'default' }, '策略需确认') : null,
          decision.policyAction === 'remind' ? h(Badge, { tone: 'default' }, '策略提醒') : null,
          decision.status === 'not_followed' ? h(Badge, { tone: 'error' }, '未落实') : null)),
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
        h('button', { type: 'button', className: 'ddp-btn ghost', onClick: () => onEvidence(decision) }, `原文证据 · ${DIMENSION_LABEL[decision.dimension] || '执行'}`),
        h('button', {
          type: 'button',
          className: 'ddp-btn ghost',
          onClick: () => onJump?.(decision),
          title: '滚动到原回答所在消息',
        }, '定位原文'),
        decision.explorationQuestion ? h('button', { type: 'button', className: 'ddp-btn ghost', onClick: () => onExplore(decision) }, '探索此决策') : null,
        h('span', { className: 'ddp-history' }, priorityLabel),
      ),
      evidenceOpen ? h('div', { className: 'ddp-evidence' },
        `“${decision.evidence?.quote || ''}”`,
        h('div', { style: { marginTop: '4px', opacity: .68 } }, `来源消息 ${decision.evidence?.messageId || '未知'}`)) : null,
      exploreOpen ? h('div', { className: 'ddp-explore' }, decision.explorationQuestion) : null)
    }

    function Settings({ settings, onSave, onClose, saving }) {
      const [draft, setDraft] = useState(() => ({ ...settings }))
      useEffect(() => { setDraft({ ...settings }) }, [settings])
      const set = (key, value) => setDraft(previous => ({ ...previous, [key]: value }))
      return h('div', { className: 'ddp-settings' },
        h('div', { className: 'ddp-card-top' },
          h('strong', null, 'Decision 设置'),
          h('button', { type: 'button', className: 'ddp-btn ghost', onClick: onClose }, '收起')),
        h('label', { className: 'ddp-switch' },
          h('input', { type: 'checkbox', checked: draft.enabled !== false, onChange: event => set('enabled', event.target.checked) }),
          '启用自动观察'),
        h('div', { className: 'ddp-row' },
          h('label', { className: 'ddp-field' }, '分析模式',
            h('select', { className: 'ddp-input', value: draft.analysisMode || 'adaptive', onChange: event => set('analysisMode', event.target.value) },
              h('option', { value: 'adaptive' }, '长回答增量 + 完成复核'),
              h('option', { value: 'completion' }, '回答完成后'),
              h('option', { value: 'manual' }, '仅手动'))),
          h('label', { className: 'ddp-field' }, '侧栏最多显示',
            h('input', { className: 'ddp-input', type: 'number', min: 1, max: 12, value: draft.maxVisibleDecisions, onChange: event => set('maxVisibleDecisions', Number(event.target.value)) }))),
        h('div', { className: 'ddp-row' },
          h('label', { className: 'ddp-field' }, '提醒方式',
            h('select', { className: 'ddp-input', value: draft.reminderMode || 'ask', onChange: event => set('reminderMode', event.target.value) },
              h('option', { value: 'ask' }, '首次询问'),
              h('option', { value: 'sidebar' }, '仅侧栏'),
              h('option', { value: 'toast' }, '提醒卡片'),
              h('option', { value: 'both' }, '两者都开启'))),
          h('label', { className: 'ddp-field' }, '提醒最低优先级',
            h('input', { className: 'ddp-input', type: 'number', min: 0, max: 100, value: draft.reminderMinPriority ?? 60, onChange: event => set('reminderMinPriority', Number(event.target.value)) }))),
        h('div', { className: 'ddp-row' },
          h('label', { className: 'ddp-field' }, '每次回答最多观察次数',
            h('input', { className: 'ddp-input', type: 'number', min: 1, max: 10, value: draft.maxCallsPerResponse ?? 3, onChange: event => set('maxCallsPerResponse', Number(event.target.value)) })),
          h('label', { className: 'ddp-field' }, '增量触发字数',
            h('input', { className: 'ddp-input', type: 'number', min: 1, max: 100000, value: draft.minNewCharacters ?? 800, onChange: event => set('minNewCharacters', Number(event.target.value)) }))),
        h('div', { className: 'ddp-row' },
          h('label', { className: 'ddp-field' }, '输入价 $/百万 Token（可选）',
            h('input', { className: 'ddp-input', type: 'number', min: 0, step: '0.01', value: draft.inputPricePerMillion ?? 0, onChange: event => set('inputPricePerMillion', Number(event.target.value)) })),
          h('label', { className: 'ddp-field' }, '输出价 $/百万 Token（可选）',
            h('input', { className: 'ddp-input', type: 'number', min: 0, step: '0.01', value: draft.outputPricePerMillion ?? 0, onChange: event => set('outputPricePerMillion', Number(event.target.value)) }))),
        h('div', { className: 'ddp-row' },
          h('label', { className: 'ddp-field' }, '总费用预算 USD（0 不限）',
            h('input', { className: 'ddp-input', type: 'number', min: 0, step: '0.01', value: draft.budgetUsd ?? 0, onChange: event => set('budgetUsd', Number(event.target.value)) })),
          h('label', { className: 'ddp-field' }, '总 Token 预算（0 不限）',
            h('input', { className: 'ddp-input', type: 'number', min: 0, step: '1000', value: draft.budgetTokens ?? 0, onChange: event => set('budgetTokens', Number(event.target.value)) }))),
        h('div', { className: 'ddp-row' },
          h('label', { className: 'ddp-field' }, '观察器 Provider（留空跟随会话）',
            h('input', { className: 'ddp-input', value: draft.provider || '', placeholder: 'deepseek-official', onChange: event => set('provider', event.target.value) })),
          h('label', { className: 'ddp-field' }, '观察器 Model（留空跟随会话）',
            h('input', { className: 'ddp-input', value: draft.model || '', placeholder: 'deepseek-v4-flash', onChange: event => set('model', event.target.value) }))),
        h('label', { className: 'ddp-switch' },
          h('input', {
            type: 'checkbox',
            checked: draft.autoOpenSidebar === true,
            onChange: event => set('autoOpenSidebar', event.target.checked),
          }),
          '发现新决策时自动展开侧栏（默认关闭）'),
        h('label', { className: 'ddp-switch' },
          h('input', {
            type: 'checkbox',
            checked: draft.previewEnabled === true,
            onChange: event => set('previewEnabled', event.target.checked),
          }),
          '启用执行前决策预判（额外模型调用，默认关闭）'),
        h('div', { className: 'ddp-row' },
          h('label', { className: 'ddp-field' }, '打断成本（0-100）',
            h('input', { className: 'ddp-input', type: 'number', min: 0, max: 100, value: draft.interruptionCost ?? 20, onChange: event => set('interruptionCost', Number(event.target.value)) })),
          h('label', { className: 'ddp-field' }, '确认延迟成本（0-100）',
            h('input', { className: 'ddp-input', type: 'number', min: 0, max: 100, value: draft.confirmationDelayCost ?? 5, onChange: event => set('confirmationDelayCost', Number(event.target.value)) })),
          h('label', { className: 'ddp-field' }, '干预阈值',
            h('input', { className: 'ddp-input', type: 'number', min: -100, max: 100, value: draft.interventionThreshold ?? 0, onChange: event => set('interventionThreshold', Number(event.target.value)) }))),
        h('div', { className: 'ddp-actions', style: { justifyContent: 'flex-end' } },
          h('button', {
            type: 'button',
            className: 'ddp-btn primary',
            disabled: saving,
            onClick: () => onSave({
              enabled: draft.enabled !== false,
              analysisMode: draft.analysisMode,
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

    function DecisionReminder({ getSessionId, openDecision, saveSettings }) {
      const [view, setView] = useState(null)
      const aliveRef = useRef(true)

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
            const allDecisions = state.decisions || []
            const top = allDecisions.find(item => ['block', 'require_approval', 'remind'].includes(item.intervention?.action)) || allDecisions[0]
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
              const key = `${sessionId}:${state.activeGenerationId}:${top.id}:${top.updatedAt}`
              if (wasDismissed(key)) {
                setView(null)
                return
              }
              setView({ kind: 'reminder', sessionId, key, decision: top })
              return
            }
            if (state.pendingRevision) {
              const key = `${sessionId}:${state.activeGenerationId}:pending`
              if (wasDismissed(key)) {
                setView(null)
                return
              }
              setView({ kind: 'pending', sessionId, key })
              return
            }
            setView(null)
          } catch {
            if (aliveRef.current) setView(null)
          }
        }
        tick()
        const timer = setInterval(tick, 2500)
        return () => {
          aliveRef.current = false
          clearInterval(timer)
        }
      }, [getSessionId])

      const dismiss = key => {
        rememberDismissed(key)
        setView(null)
      }

      const chooseMode = async mode => {
        try {
          localStorage.setItem(REMINDER_ASKED_KEY, '1')
        } catch {
          // Ignore storage failures.
        }
        setView(null)
        try {
          await saveSettings({ reminderMode: mode })
        } catch {
          // If saving fails the user will be asked again on the next load.
        }
      }

      if (!view) return null
      if (view.kind === 'ask') {
        return h('div', { className: 'ddp-reminder', role: 'dialog', 'aria-label': '选择 Decision 提醒方式' },
          h('strong', null, 'Decision 提醒方式'),
          h('p', { className: 'ddp-reminder-body' }, '要怎样看到 AI 自主做出的选择？'),
          h('div', { className: 'ddp-reminder-actions' },
            h('button', { type: 'button', className: 'ddp-reminder-btn', onClick: () => chooseMode('sidebar') }, '仅侧栏'),
            h('button', { type: 'button', className: 'ddp-reminder-btn primary', onClick: () => chooseMode('toast') }, '提醒卡片'),
            h('button', { type: 'button', className: 'ddp-reminder-btn', onClick: () => chooseMode('both') }, '两者都开启')))
      }
      if (view.kind === 'pending') {
        return h('div', { className: 'ddp-reminder', role: 'status' },
          h('strong', null, '修改已提交'),
          h('p', { className: 'ddp-reminder-body' }, '下一轮回答会自动核验是否落实。'),
          h('div', { className: 'ddp-reminder-actions' },
            h('button', { type: 'button', className: 'ddp-reminder-btn primary', onClick: () => { setView(null); openDecision(view.sessionId, '') } }, '查看并修改'),
            h('button', { type: 'button', className: 'ddp-reminder-btn', onClick: () => dismiss(view.key) }, '稍后')))
      }
      const decision = view.decision
      const defaultOption = (decision.options || []).find(option => option.isDefault)
      return h('div', { className: 'ddp-reminder', role: 'status' },
        h('strong', null, decision.title),
        h('p', { className: 'ddp-reminder-body' }, decision.justification || decision.explanation || 'AI 在这里自主做出了选择。'),
        defaultOption ? h('div', { className: 'ddp-reminder-meta' }, `AI 默认：${defaultOption.label}`) : null,
        h('div', { className: 'ddp-reminder-actions' },
          h('button', { type: 'button', className: 'ddp-reminder-btn primary', onClick: () => { setView(null); openDecision(view.sessionId, decision.id) } }, '查看并修改'),
          h('button', { type: 'button', className: 'ddp-reminder-btn', onClick: () => dismiss(view.key) }, '稍后')))
    }

    function MessageAnchorAction({ messageId, open }) {
      if (!messageId) return null
      return h('button', {
        type: 'button',
        className: 'ddp-msg-action',
        'data-dsh-decision-anchor': messageId,
        title: '打开 Decision 侧栏',
        onClick: open,
      }, 'Decision')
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
      const dirtyRef = useRef(new Set())
      const aliveRef = useRef(true)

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
        if (!quiet) setLoading(true)
        try {
          const next = await request('session', { params: { sessionId } })
          if (!aliveRef.current) return
          sync(next)
          setError('')
        } catch (cause) {
          if (!quiet) setError(cause.message || String(cause))
        } finally {
          if (!quiet) setLoading(false)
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
        setError('')
        setNotice('')
        refresh(false)
        const timer = setInterval(() => {
          if (document.visibilityState !== 'hidden') refresh(true)
        }, 2200)
        return () => {
          aliveRef.current = false
          clearInterval(timer)
        }
      }, [sessionId, refresh])

      const decisions = payload?.state?.decisions || []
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
          setNotice('未在当前可见消息中找到原文定位点（可能来自计划段或已被折叠）。')
          return
        }
        anchor.scrollIntoView?.({ block: 'center', behavior: 'smooth' })
        setNotice('已定位到原文消息。')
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
          setNotice('已提交给 DSH，正在等待新输出验证。')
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
          setNotice('已恢复到 AI 的默认选择。')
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
          setNotice('已重新分析当前回答。')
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
      const statusText = status === 'analyzing'
        ? (analysis?.source === 'plan' ? '正在分析可见计划…' : analysis?.source === 'stream' ? '正在增量分析回答…' : '正在发现隐性决策…')
        : status === 'applying' || status === 'applied'
          ? '修改已提交，等待 Agent 落实'
          : status === 'error'
            ? '分析失败'
            : status === 'budget_blocked'
              ? '已达费用或 Token 预算，观察已暂停'
            : decisions.length > 0
              ? `当前回答分析完成 · ${decisions.length} 项`
              : '当前没有重要隐性决策'

      if (!sessionId) {
        return h('div', { className: 'dsh-decision-panel' },
          h('div', { className: 'ddp-empty' }, h('strong', null, '等待会话'), '打开一个正在运行的对话后，Decision 会分析该会话。'))
      }

      return h('div', { className: 'dsh-decision-panel' },
        h('header', { className: 'ddp-head' },
          h('div', null,
            h('div', { style: { display: 'flex', alignItems: 'center', gap: '6px' } },
              h('h1', { className: 'ddp-title' }, 'Decision'),
              stageInfo ? h('span', { className: 'ddp-stage' }, stageInfo.label) : null),
            h('div', { className: 'ddp-sub' },
              h('span', { className: 'ddp-dot', 'data-state': status }),
              h('span', null, loading ? '正在读取决策状态…' : statusText))),
          h('div', { className: 'ddp-actions' },
            h('button', { type: 'button', className: 'ddp-btn', onClick: () => analyze(), disabled: analyzing || loading }, analyzing ? '分析中…' : '重新分析'),
            h('button', { type: 'button', className: 'ddp-btn', onClick: () => setSettingsOpen(value => !value) }, '设置'))),
        preview && (previewDecisions.length > 0 || preview.status === 'analyzing') ? h('section', { className: 'ddp-preview' },
          h('div', { className: 'ddp-preview-title' }, preview.status === 'analyzing' ? '正在预判执行前决策…' : `执行前预判 · ${previewDecisions.length} 项（推断）`),
          h('div', { className: 'ddp-preview-sub' }, '这些是执行前的推断，不是已经发生的事实；可在下方补充要求中提前指定。'),
          ...previewDecisions.map(item => h('div', { key: item.id, className: 'ddp-preview-item' },
            h('strong', null, item.title),
            item.justification ? h('p', null, item.justification) : null,
            h('div', { className: 'ddp-preview-options' },
              ...(item.options || []).map(option => h('span', {
                key: option.id,
                className: `ddp-preview-option${option.isDefault ? ' default' : ''}`,
              }, option.isDefault ? `${option.label} · 默认` : option.label)))))) : null,
        driftFindings.length > 0 ? h('section', { className: 'ddp-drift' },
          h('div', { className: 'ddp-drift-title' }, `决策漂移 · ${driftFindings.length} 项`),
          ...driftFindings.slice(-5).map(item => h('div', { key: item.key || item.id, className: 'ddp-drift-item' },
            h('strong', null, item.title),
            item.detail ? h('span', null, ` — ${item.detail}`) : null))) : null,
        graphSummary && graphSummary.decisionNodes > 0 ? h('div', { className: 'ddp-graph-summary' },
          `决策依赖图：${graphSummary.decisionNodes} 个决策节点 · ${graphSummary.edges} 条边 · ${graphSummary.conflicts} 个冲突`) : null,
        error ? h('p', { className: 'ddp-error' }, error) : null,
        notice ? h('p', { className: 'ddp-notice' }, notice) : null,
        settingsOpen ? h(Settings, { settings: payload?.settings || {}, onSave: saveSettings, onClose: () => setSettingsOpen(false), saving: savingSettings }) : null,
        !payload && loading ? h('div', { className: 'ddp-empty' }, '正在读取决策状态…') : null,
        payload && decisions.length === 0 ? h('div', { className: 'ddp-empty' },
          h('strong', null, status === 'analyzing' ? '正在寻找重要选择' : '没有需要现在修改的隐性决策'),
          status === 'analyzing' ? 'Agent 回答完成后，这里会出现影响结果的决策卡片。' : 'Agent 的输出要么是你已经明确指定的，要么只是执行细节。继续对话即可。') : null,
        visible.map(decision => h(DecisionCard, {
          key: decision.id,
          decision,
          edit: editFor(edits, decision),
          dirty: dirtyRef.current.has(decision.id),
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
          h('button', { type: 'button', className: 'ddp-btn ghost', onClick: () => setShowAll(true) }, `展开其他 ${hiddenCount} 项决策`)) : null,
        showAll && decisions.length > maxVisible ? h('div', { className: 'ddp-more' },
          h('button', { type: 'button', className: 'ddp-btn ghost', onClick: () => setShowAll(false) }, '收起')) : null,
        h('div', { className: 'ddp-coverage-hint' },
          '侧栏只列有原文证据的决策；未列出的默认仍可能存在。没看到想改的，在下面补充一句，会一并交给 AI。'),
        h('textarea', {
          className: 'ddp-input ddp-note',
          value: extraNote,
          placeholder: '补充一个侧栏没有列出的修改或关注点…',
          'aria-label': '补充侧栏没有列出的要求',
          onChange: event => setExtraNote(event.target.value),
        }),
        pending ? h('p', { className: 'ddp-notice' },
          pending.changeCount > 0
            ? `已提交 ${pending.changeCount} 项修改${pending.extraNote ? '及补充要求' : ''}，等新的回答出来后会自动检查是否落实。`
            : '已提交补充要求，等新的回答出来后会自动检查是否落实。') : null,
        h('footer', { className: 'ddp-footer' },
          h('div', { className: 'ddp-footer-row' },
            h('div', { className: 'ddp-count' },
              changedCount > 0 ? h('b', null, `已修改 ${changedCount} 项`) : extraNote.trim() ? '补充 1 条' : '尚未修改',
              usage && usage.calls > 0 ? h('div', { className: 'ddp-usage' }, usageText(usage, payload?.settings)) : null,
              personalization?.totalEdits > 0 ? h('div', { className: 'ddp-pref' }, `偏好：${personalization.summary}`) : null),
            h('div', { className: 'ddp-actions' },
              h('button', { type: 'button', className: 'ddp-btn', onClick: reset, disabled: pending || !hasSubmit }, '重置'),
              h('button', { type: 'button', className: 'ddp-btn primary', onClick: apply, disabled: applying || pending || !hasSubmit },
                applying ? '提交中…' : pending ? '等待落实…' : '应用决策修改')))))
    }

    function apply(ctx) {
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
        title: () => 'Decision',
        guide: [{
          id: 'decision',
          order: 45,
          title: () => 'Decision',
          description: () => '查看并修改 AI 自主做出的重要选择',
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
          saveSettings: patch => request('settings', { body: patch }).then(payload => payload.settings),
        }),
      }, DecisionReminder))

      ctx.slots.inject('conversation.chat.assistant-actions', () => ctx.slots.register({
        name: 'conversation.chat.assistant-actions',
        id: 'dsh-decision.anchor',
        order: 120,
        inject: sessionId => ({
          open: () => ctx.sidebarRight?.openTabIn?.(sessionId, KIND),
        }),
      }, MessageAnchorAction))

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
      inject: ['slots', 'sidebarRightTabs', 'sidebarRight'],
      apply,
    }
  },
})
