// Real-model observer evaluation (manual / CI with a provider key).
// Reads OPENDESIGN_GO_API_KEY from the environment; never stores credentials.
import { buildExtractUser, EXTRACT_SYSTEM } from '../src/host/prompts.js'
import { parseModelJson, sanitizeDecision, validateDecision } from '../src/host/validate.js'
import { mergeDecisions } from '../src/host/deduplicate.js'
import { summarizeCardQuality } from './eval-quality.mjs'
import fs from 'node:fs'
import path from 'node:path'

const baseURL = process.env.OPENDESIGN_BASE_URL || 'https://amr-link.open-design.ai/v1'
const model = process.env.OPENDESIGN_MODEL || 'deepseek-v4-flash'
const apiKey = process.env.OPENDESIGN_GO_API_KEY
if (!apiKey) throw new Error('Set OPENDESIGN_GO_API_KEY before running this evaluation.')

const sample = {
  userRequest: '帮我规划一个个人记账 APP 的第一版，只输出方案，不写代码，不要提问，控制在 350 字内。',
  history: [],
  confirmed: [],
  existing: [],
  pending: [],
  agentOutput: `个人记账 APP · 第一版方案

**目标**：3 秒记完一笔，月底看懂钱花在哪。

**核心功能**
1. 快速记账：填写金额、分类、日期，默认日期为今天，支持支出和收入，备注可选。
2. 分类：内置餐饮、交通、购物、住房、娱乐、医疗，可增删自定义分类。
3. 账单与统计：按月列出流水，显示分类占比和月度趋势。
4. 预算：设置月度总预算，达到 80% 时提醒。

**本版暂不实现**：多账户、借贷、转账、多币种、云同步、家庭共享。

**数据与形态**：数据优先离线保存，存放在本地数据库，支持导出 CSV 备份，无需登录、无需联网。采用跨平台框架，一套代码覆盖 Android 和 iOS 两端。

**节奏**：v1 只做三件事，即记一笔、看列表、看月统计；v2 再增加云同步与预算提醒。`,
}

const user = buildExtractUser(sample)
const response = await fetch(`${baseURL}/chat/completions`, {
  method: 'POST',
  headers: {
    'content-type': 'application/json',
    authorization: `Bearer ${apiKey}`,
  },
  body: JSON.stringify({
    model,
    temperature: 0.1,
    max_tokens: 8000,
    messages: [
      { role: 'system', content: EXTRACT_SYSTEM },
      { role: 'user', content: user },
    ],
  }),
})
if (!response.ok) {
  console.error(`HTTP ${response.status}: ${(await response.text()).slice(0, 600)}`)
  process.exit(1)
}
const payload = await response.json()
const raw = payload?.choices?.[0]?.message?.content
if (typeof raw !== 'string') {
  console.error('No text content in model response:', JSON.stringify(payload).slice(0, 800))
  process.exit(1)
}
let parsed
try {
  parsed = parseModelJson(raw)
} catch (error) {
  const tmpDir = path.join(process.cwd(), '.tmp')
  fs.mkdirSync(tmpDir, { recursive: true })
  fs.writeFileSync(path.join(tmpDir, 'real-model-response.txt'), raw, 'utf8')
  console.error(`Invalid JSON from model: ${error.message}`)
  console.error('Raw response saved to .tmp/real-model-response.txt')
  process.exit(1)
}
const accepted = []
const rejected = []
for (const candidate of parsed.decisions || []) {
  const normalized = sanitizeDecision(candidate, {
    sessionId: 'eval',
    messageId: 'm1',
    generationId: 'g1',
    agentOutput: sample.agentOutput,
  })
  const validation = validateDecision(normalized, sample.agentOutput)
  if (validation.valid) accepted.push(normalized)
  else rejected.push({ title: normalized.title, errors: validation.errors })
}
const merged = mergeDecisions({ incoming: accepted, existing: [] })
const cardQuality = summarizeCardQuality({
  decisions: accepted,
  rejected,
  candidateCount: (parsed.decisions || []).length,
})
console.log(JSON.stringify({
  model,
  usage: payload.usage,
  candidateCount: (parsed.decisions || []).length,
  accepted: merged.decisions.map(decision => ({
    title: decision.title,
    mode: decision.mode,
    defaultOptions: decision.options.filter(option => option.isDefault).map(option => option.label),
    alternatives: decision.options.filter(option => !option.isDefault).map(option => option.label),
    evidence: decision.evidence.quote,
    priority: decision.priority,
    dimension: decision.dimension,
  })),
  rejected,
  cardQuality,
  verifications: parsed.verifications || [],
}, null, 2))
if (merged.decisions.length === 0) process.exitCode = 2
if (!cardQuality.evidencePassRateNotDropped) {
  console.error(`Evidence pass rate ${cardQuality.evidencePassRate} fell below baseline ${cardQuality.evidenceBaseline.rate} (${cardQuality.evidenceBaseline.passed}/${cardQuality.evidenceBaseline.candidates}).`)
  if (!process.exitCode) process.exitCode = 4
}

if (process.argv.includes('--verify') && merged.decisions.length > 0) {
  const target = merged.decisions.find(decision => /数据存储/.test(decision.title)) || merged.decisions[0]
  const previous = target.options.filter(option => option.isDefault).map(option => option.label)
  const next = ['SQLite 本地存储']
  const revisedOutput = `${sample.agentOutput}\n\n补充调整：根据你的要求，${target.title}改为 ${next[0]}，仍然保持离线优先，不接云端同步。`
  const verifyUser = buildExtractUser({
    ...sample,
    agentOutput: revisedOutput,
    confirmed: [{ title: target.title, values: next }],
    existing: [],
    pending: [{ decisionId: target.id, title: target.title, previousValues: previous, nextValues: next }],
  })
  const verifyResponse = await fetch(`${baseURL}/chat/completions`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.1,
      max_tokens: 8000,
      messages: [
        { role: 'system', content: EXTRACT_SYSTEM },
        { role: 'user', content: verifyUser },
      ],
    }),
  })
  if (!verifyResponse.ok) {
    console.error(`HTTP ${verifyResponse.status}: ${(await verifyResponse.text()).slice(0, 600)}`)
    process.exit(1)
  }
  const verifyPayload = await verifyResponse.json()
  const verifyRaw = verifyPayload?.choices?.[0]?.message?.content || ''
  const verified = parseModelJson(verifyRaw)
  console.log(JSON.stringify({
    verificationCall: {
      model,
      target: target.title,
      expectedDecisionId: target.id,
      verifications: verified.verifications || [],
      decisionCount: (verified.decisions || []).length,
      usage: verifyPayload.usage,
    },
  }, null, 2))
  const result = (verified.verifications || []).find(item => item.decisionId === target.id || item.title === target.title)
  if (!result || result.fulfilled !== true) process.exitCode = 3
}
