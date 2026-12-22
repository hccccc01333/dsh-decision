# Host Investigation — DSH 0.3.0-rc.2

调查对象：`$DSH_INSTALL_DIR` 下的 `@deepseek-ai/dsh` 与同目录已安装包。

## 结论

原方案把 TypeScript、React、宿主事件接口、侧边栏注册和模型调用列为待验证选型。核对真实包后，映射如下。

| 方案抽象 | 真实宿主接口 | 证据 |
|---|---|---|
| 插件加载、初始化、销毁 | `export const name/inject` + `export function apply(ctx, config)`；`ctx.effect()` 管清理 | `dsh` 开发文档 `basic/index.zh.md`；已安装本地插件 `index.js` |
| 监听消息与生成 | `ctx.on('session/event', (session, event) => ...)`；事件包括 `turn/start`、`user/message`、`assistant/message`、`turn/end` | `dsh-session/src/types.ts` 的 `SessionEventMap`；`dsh-session-store/src/index.ts` 第 375–420 行实际派发 `(session, event)` |
| 读取可见输出 | `assistant/message` 事件的 `data.message.content` 文本块；不读取隐藏推理 | `dsh-session/src/types.ts` `assistant/message`；`dsh-llm/src/message.ts` `extractTextContent` |
| 辅助模型调用 | `ctx.llm.stream({ provider, model, system, messages, temperature, maxTokens, signal })`，累加 `text-delta`，以 `finish` 结束 | `dsh-llm/src/types.ts` `GenerateOptions`、`StreamChunk`；`dsh-llm/README.zh.md` |
| 当前会话模型 | `session.requestHeader()?.config.provider/model` | `dsh-session/src/session.ts` `requestHeader()`；`EpochHeader.config` |
| 修改上下文提交 | `ctx.agents.get(sessionId)?.followup(userMessage)`；会话运行中会排队，空闲时开启下一轮 | `dsh-agent/src/runtime-types.ts` `followup()`；`dsh-agent/README.zh.md` |
| 构造 user 消息 | `{ id, role: 'user', content: [{ type:'text', text }], source: { kind:'user' } }` | `dsh-llm/src/message.ts` `UserMessage`、`createUserMessage()` |
| 会话隔离 | 所有运行时与状态按 `session.id` 建 Map；`session/disposed` 收到 `Session` 对象 | 实际类型声明 `'session/disposed'(session: Session)` |
| HTTP 桥 | `ctx.get('connection').fetch.register({ path, methods, requestBody, fetch })` | `dsh-client-connection/src/rpc.ts` `ConnectionFetchRoute` |
| 右侧栏 tab 类型 | `ctx.sidebarRightTabs.register({ id, kind, priority, title, guide })` | `dsh-client-ui-sidebar-right/README.zh.md`；`dsh-timeline/src/client/index.ts` |
| 右侧栏正文 | slot `sidebar.right.pane.tab`，key 为注册的 `id`；`inject: (sessionId) => ...` 可取到会话 | `dsh-timeline` 同文件 |
| 客户端模块格式 | `window.__ModuleLoader__.load({ id, factory(require) { ... return { inject, apply } } })` | 已安装本地插件 `client.js`；`package.json` 的 `dsh.client` |
| 持久化 | 无数据库；JSON 文件原子写入，目录可由插件配置覆盖 | 本项目 `src/host/store.js` |
| 流式文本 | `ctx.on('agent/assistant-stream', ({agent,frame}) => ...)`；`frame.type` 为 `start/chunk/end`，文本在 `chunk.chunk.type === 'text-delta'` | `dsh-agent/src/runtime-types.ts`；`dsh-agent-loop/src/agent.ts` 第 468 行；`dsh-headless/src/index.ts` 第 126 行 |
| 可见计划 | `session/event` 的 `todo/write`，载荷 `{todos:[{content,status}]}`，last-write-wins | `dsh-tool-todo/src/types.ts`、`dsh-tool-todo/src/index.ts` |
| 计划到模型投影 | 最新 todo 写入是可见 UI 状态，不是模型历史；观察器必须把计划文本作为独立证据段 | `dsh-tool-todo/README.zh.md` |
| 连接服务可选 | `connection` 只用于 Web HTTP 桥；Headless profile 没有 `connection`。插件 `inject` 只保留 `llm/sessions/agents`，`ctx.get('connection')` 可选注册路由 | 本项目 headless 真实模型测试暴露该兼容点并已修复 |

## 为什么仍用纯 JavaScript

宿主实际加载的是构建后的 ESM 模块和浏览器 bundle。DSH 0.3.0-rc.2 的本地已安装插件直接以 `index.js` + `client.js` 运行，没有运行时 TypeScript 转译步骤。采用纯 JS 后：

- 不需要额外构建工具即可被宿主加载；
- 测试用 Node 内置 `node:test`；
- 客户端仍使用宿主提供的 React 与 `require('react')`，不是重写 UI 框架。

## 关键约束（真实代码里已验证）

1. `assistant/message` 在模型步骤结算时写入，不是 token 流；因此 V0.1 用回答完成后分析，而不是按 token 调模型。
2. `Agent.followup()` 只排队，不中断当前工具执行；符合“不重跑已完成工具动作”的要求。
3. Observer 直接调用 `ctx.llm.stream()`，不写入会话日志，因此不会被自己的 `session/event` 监听器再次捕获，递归风险被结构性消除。
4. 会话切换通过 slot 传入的 `sessionId` 与 Host 侧按会话的 Map 隔离；过期请求用 `runToken` + `AbortController` 丢弃。
5. `agent/assistant-stream` 是进程内瞬时事件，最终持久消息仍由 `assistant/message` 提交；Adaptive 分析必须先落临时快照，最终消息到达后再覆盖并核验。
6. Headless profile 缺少 `connection` 服务，因此不能把 `connection` 设为必需注入；否则插件会在 headless 中停在 pending，虽然不影响主 Agent，但观察器完全不会运行。
7. 真实 Opendesign/OpenAI-compatible 网关会返回带缺失逗号或多余右括号的 JSON；本地必须有严格解析失败后的修复回退，否则整次分析会丢。
