# Development

## Commands

```powershell
cd D:\Projects\dsh-decision
node --test test/*.test.mjs
node tools/release/verify-release.mjs
node tools/release-smoke.mjs
```

当前测试输出：`tests 68 / pass 68 / fail 0`，其中 `test/scenarios.test.mjs` 内含 60 个固定回归场景。

## Isolated profile install

```powershell
$dsh = "$env:DSH_INSTALL_DIR\lib\bin.js"
node $dsh --profile decision-test --from-default-profile web --dump-config
node $dsh plugin --profile decision-test add "D:\Projects\dsh-decision"
node $dsh --profile decision-test --no-open --port 0
```

`--dump-config` 在创建 profile 后可能非零退出，但 `profiles\decision-test` 会生成；随后 `plugin add` 会把它加入 `dsh.profile.bundles`。

## Release

```powershell
node tools/release/build-release.mjs
node tools/release/verify-release.mjs
node tools/release-smoke.mjs
```

## Comparative study harness

```powershell
node tools/study/make-demo.mjs
node tools/study/analyze-study.mjs
# open tools/study/study.html for the human-facing within-subject study
```

- 构建：`release/dsh-decision-2.12.3.tgz`、`release/release-manifest.json`、`release/SHA256SUMS.txt`
- 验证：哈希、manifest 文件列表、必要入口文件
- 冒烟：新建独立 web profile → 安装 tarball → 启动 → 页面/Client bundle/health → 杀子进程 → 移除插件 → 清理 profile

## Real-model evaluation

需要环境中存在 `OPENDESIGN_GO_API_KEY`（或通过 `OPENDESIGN_BASE_URL` / `OPENDESIGN_MODEL` 指向其他 OpenAI-compatible 网关）：

```powershell
node tools/real-model-eval.mjs
node tools/real-model-eval.mjs --verify
```

脚本不会打印或保存密钥，只输出提取结果、校验拒绝列表、用量与核验结果。

## Host smoke (web)

With the authenticated Web URL:

```powershell
node tools/smoke-client.mjs "http://127.0.0.1:<port>/?token=<token>" 9334 "继续;;新建会话"
```

## Test boundaries

- 单元测试：校验、JSON 修复、显式指定过滤、评分、去重、变更集、持久化、预算、Plan、Stream。
- Host fake 集成：真实 `session/event`/`agent/assistant-stream` 形状 → 自适应分析、计划分析、应用、`followup`、下一轮核验、调用预算、取消。
- 真实宿主：隔离 profile 启动、health 路由、Web boot、client bundle 返回 200、release 安装/卸载。
- 真实模型：观察器提取与修改核验。
- 未覆盖：桌面端真实点击级录制、不同 DSH 版本兼容性矩阵。
