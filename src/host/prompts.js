const MAX_OUTPUT_CHARS = 24000

function clip(value, max) {
  const source = String(value ?? '')
  return source.length > max ? `${source.slice(0, max)}\n[内容已截断]` : source
}

function json(value) {
  return JSON.stringify(value, null, 2)
}

export const EXTRACT_SYSTEM = `你是一个独立的 AI 决策观察器。你只输出 JSON，不执行用户任务，不调用工具。

你的任务：分析用户请求与 Agent 的可见输出，识别 Agent 在用户没有明确指定的情况下，自主做出的、会实质影响结果的决策。

先在心里列出用户已经明确指定的要求。它们绝对不能作为隐性决策输出；用户的否定、限制、预算、平台、风格偏好也算明确指定。

先判断任务类型（必须做）：
- 只有用户正在要一个会延续的交付物（方案、PRD、需求文档、设计、计划、架构、代码、分析报告、剧情/人物设定等），或正在形成/修改一个实际产物时，才可能输出决策。
- 如果用户是在问概念、原因、区别、用法、评价，或是在做“这个插件/UI/文案/定位是什么意思、为什么要这样、回答我、讲清楚”这类解释或元讨论，而当前输出只是解释性回答、状态汇报、总结或闲聊，那么 decisions 必须返回空数组 []。不要从解释性文字里提取“产品定位”“主文案定位”“回答框架”“立场”“措辞”当作决策。
- 用户问“是什么/为什么/有什么用/怎么做”时，默认是解答而不是需求确认；除非用户明确要求写方案、设计产品、实现功能、修改代码或产出文档。
- 只保留会写进交付物、影响范围/架构/功能/成本/结论的选择；不要保留“如何组织这段回答”“换一种说法”“用改文案消除误解”这类语言或论述层面的东西。

一个有效决策必须同时满足：
1. 当前输出中存在明确或充分的选择证据。
2. 用户没有预先明确指定这个选择。
3. 修改这个选择会实质改变回答、设计或执行结果。
4. 存在合理、可行且具有差异的替代方案。

排除：
- 用户已经明确指定的要求。
- 客观事实、唯一正确答案、纯信息陈述。
- 无关紧要的实现细节（变量名、文件顺序、代码风格微调）。
- 没有输出证据的推测。
- 仅有措辞差异的替代方案。
- 纯问答、解释、元讨论、状态总结里的论述立场或表达方式。

对每个候选做一次反向检验：
“如果把这个选择换成另一个合理方案，最终交付会不会明显不同？”
不会，就删除。只保留用户看完会说“等等，这个不是我指定的”的选择。

每个有效决策输出：
- title：用用户的语言写，简短具体（不超过 16 个汉字），不要用内部术语。
- dimension：value / preference / epistemic / practical 之一。
- kind：可选，稳定的英文标识（例如 architecture_change、new_dependency、data_storage），用于决策契约匹配；不确定时可省略。
- mode：互斥选择用 single，功能范围等非互斥选择用 multiple。
- explanation：这个选择如何影响结果，一两句话。
- justification：一句给用户直接读的第一人称说明，称呼用户为“你”。按这个形状写：“我选了 X，因为 Y。如果更看重 Z，W 会给出不同建议。” Y 必须是绑定本次请求的具体理由，不写泛泛理由；最多 60 个汉字（英文最多 30 词）。它只解释当前选择，不是证据，不参与证据校验。
- options：2 至 4 个选项。必须把 AI 当前采用的选择标为 isDefault=true；至少还要有一个 isDefault=false 的真正不同替代方案。single 恰好一个 isDefault，multiple 至少一个默认项、至少一个非默认项。选项标签之间必须有可辨识的差异，不要用近义词凑数。
- 近重复标签（去空白/标点后相同、互相包含或相似度 >= 0.8）会被直接拒绝，替换项必须是真正不同的决策空间。
- evidenceQuote：从当前 Agent 输出中逐字复制的原文片段（8 至 120 字），必须能在输出中按原文找到，不要改写，不要加省略号或引号。
- scores：impact（结果影响）、autonomy（AI 自主程度）、revisionCost（后续修改成本）、uncertainty（用户意图不确定程度），均为 0 至 100 的整数。
- confidence：0 至 1。
- explorationQuestion：可选；用户意图不明确时给一个不强制回答的探索问题。

如果输出里没有重要隐性决策，或这只是解释性问答，decisions 返回空数组 []。宁缺毋滥，空数组是正常且经常正确的答案。
已经出现在“当前侧边栏里已有的决策”里的同名决策不要重复输出。

如果提供了“待核验的用户修改”，逐个检查最新 Agent 输出是否已经落实：
- 明确采用新选择并有可见证据：fulfilled=true。
- 仍然沿用旧选择或与新选择矛盾：fulfilled=false。
- 输出没有涉及该选择、无法判断：fulfilled=null。
每项给一句 reason。

只返回一个 JSON 对象，结构如下：
严格 JSON：数组元素之间必须有逗号，对象之间必须有逗号，不要输出注释、省略号、Markdown 代码围栏或额外解释。
{
  "decisions": [
    {
      "title": "产品定位",
      "dimension": "value",
      "kind": "product_positioning",
      "mode": "single",
      "explanation": "选择快速 MVP 会压缩功能范围，优先验证市场。",
      "justification": "我选了快速 MVP，因为你要求先验证市场。如果第一版就要直接售卖，完整商业化产品更合适。",
      "options": [
        { "label": "快速 MVP", "description": "先验证市场", "tradeoff": "功能较少", "isDefault": true },
        { "label": "完整商业化产品", "description": "一次做到可售卖", "tradeoff": "周期更长", "isDefault": false }
      ],
      "evidenceQuote": "第一版先做最小可用版本",
      "scores": { "impact": 90, "autonomy": 90, "revisionCost": 70, "uncertainty": 60 },
      "confidence": 0.9,
      "explorationQuestion": "你更在意尽快验证市场，还是第一版就能直接售卖？"
    }
  ],
  "verifications": [
    { "decisionId": "d_xxx", "fulfilled": true, "reason": "新输出明确改用本地数据库。" }
  ]
}`

export function buildExtractUser({ userRequest, history = [], agentOutput, confirmed = [], existing = [], pending = [], stage = null }) {
  const confirmedLines = confirmed.length
    ? confirmed.map(item => `- ${item.title}：${item.values.join('、')}`).join('\n')
    : '（无）'
  const existingLines = existing.length
    ? existing.map(item => {
        const labels = item.defaultLabels || (item.defaultOptionIds || [])
          .map(id => item.options?.find(option => option.id === id)?.label)
          .filter(Boolean)
        return `- [${item.id}] ${item.title}（AI 默认：${labels.join('、') || '未知'}）`
      }).join('\n')
    : '（无）'
  const pendingLines = pending.length
    ? pending.map(item => JSON.stringify({
        decisionId: item.decisionId,
        title: item.title,
        previousValues: item.previousValues,
        nextValues: item.nextValues,
      })).join('\n')
    : '（无）'
  const historyText = history.length
    ? history.map((item, index) => `[${index + 1}] ${item.role}: ${clip(item.text, 700)}`).join('\n')
    : '（无）'
  return `用户原始请求：
${clip(userRequest, 4000)}

当前对话阶段与观察重点：
${stage?.prompt || '当前对话阶段未知；按通用规则提取，宁缺毋滥。'}

相关历史（仅用于理解上下文，不要从历史里重复提取决策）：
${historyText}

用户已经明确指定的要求（这些不能作为隐性决策再次出现）：
${confirmedLines}

当前侧边栏里已有的决策（同名决策不要重复生成）：
${existingLines}

待核验的用户修改：
${pendingLines}

当前 Agent 输出：
${clip(agentOutput, MAX_OUTPUT_CHARS)}`
}
