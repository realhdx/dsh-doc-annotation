# 可移植性 / 原创性评估（2026-12-10）

本文回答三个问题：这套东西是什么形态、能移植到哪些客户端、换一台机器好不好装；以及它的原创程度到底在哪一层。

## 1. 形态：一个 DeepSeek Harness 插件包

- 它是 **DSH 的 Cordis 插件包**：`index.js`（host，约 950 行）+ `client.js`（React，约 1400 行）+ `cordis.patch.yml`（插件行与配置）。
- host 用 DSH 的 `webServer.register` / `tools.register` / `ctx.on('session/event')` / `agent/pre-step` / `sessionController.prompt`。
- client 用 `window.__ModuleLoader__.load` 往 `sidebar.right.pane.tab`、`conversation.input.dock`、`sidebar.right.tab.document.actions` 这些 slot 里渲染。
- 与 MCP server、skill 的差别在于职责：skill 只能写提示，MCP 只能暴露工具，二者都拿不到侧栏 UI。

## 2. 分层可移植矩阵

| 层 | 内容 | 可移植性 | 说明 |
|---|---|---|---|
| A 数据与语义 | 存储结构、`## User Comment` 块、线程、解决=归档、时间线 | ≈100% | 纯 JSON + 文本约定，换语言也不受影响 |
| B Agent 工具 | `list / reply / resolve / reopen / archive` | 高 | 天然对应一个 MCP server，任何支持 MCP 的客户端可复用同一份存储 |
| C 送达时机 | 随下一条消息进本轮 | 中 | 依赖宿主钩子：DSH 是 `agent/pre-step`；Claude Code 有 hooks；Codex 侧接口待核实 |
| D UI | 侧栏渲染、选区浮层、行内高亮、停靠面板 | 低 | 需要宿主的 UI 扩展面，每个客户端各写一版 |

**结论**：A + B 可以做成跨客户端的核心；D 注定是"一户一写"。

## 3. 客户端事实核查

- **Verified（本机实测）**：本机装有多种带图形界面的客户端（Claude 桌面版、Codex 桌面版等）
- **推断（未验证）**：这些桌面客户端是否允许第三方侧栏 UI、是否支持 DSH 这种 slot 注入，没有实测，不做断言；`claude-science.exe` 说明其外壳大概率也是 Electron 系（推断）。
- 因此修正早前判断：**"Claude / Codex 没有图形宿主"是错的**；正确说法是"它们各有 GUI，但插件面与 DSH 不同，UI 层需要各自适配"。

## 4. 另一台设备（同为 DSH）

可行，且不需要改代码：

1. 拷贝 `dsh-doc-annotation/` 整个目录到目标机；
2. `plugin_manager install_bundle`（target 指向该目录），或在 profile 的 `package.json` 里加 `link:` / `file:` 依赖；
3. 重启 DSH（客户端模块只在启动时加载）。

注意：**批注数据存在各自机器的 profile 里，不随插件同步**。要跨机共享需要另外做同步（git 或网盘指向 `storage/doc-annotation/annotations.json`），当前未实现。

## 5. 公开发布形态（参考 xdev 的做法）

xdev 的发布纪律可借鉴的关键点：公开源码树 + 版本 ZIP + 同名 `.sha256` + 单独维护的发布说明 + **匿名回读核验**（不登录下载，逐字节校验哈希）。据此，本项目的发布包应当是：

```
doc-annotation/
  package.json           # dsh.bundle.patch + dsh.client
  index.js  client.js
  cordis.patch.yml
  docs/DETAIL.md         # 用法与限制
  docs/CONFIG.md         # 全部配置项与默认值
  tools/parse-smoke.mjs  # 回归自检
  tools/install.ps1      # 一键装入指定 profile
README.md                # 安装、使用、截图、限制
LICENSE
CHANGELOG.md
```

发布流程：打 tag → 打 ZIP → 生成 `.sha256` → 写 Release 说明（含限制与已知问题）→ 匿名下载回读校验。

## 6. 原创性

- **概念**：不高。内联批注 + 随消息交给 agent，Antigravity 在做；VS Code 的 review comment API、Word/Docs 批注线程更早；Copilot Chat 的 "add selection to chat" 覆盖了"引用"那一半。
- **实现**：中等偏上。价值主要在这几条踩出来的非显然结论：
  1. 外部插件的文档渲染器在 DSH 里"会被选中但不派发"，接管内置预览走不通；
  2. `conversation.input.dock` 拿不到 `inputActions`，"插入草稿"做不到，只能换送达机制；
  3. 用 `agent/pre-step` 在首步注入，才能实现"不出气泡、随消息走"；
  4. "解决=归档 + 可召回 + 回复自动重新待发"是需求逼出来的闭环；
  5. 跳转归档条目必须先"临时渲染"该条，否则没有可定位节点。
- **可复用价值**：第 1–5 条比代码本身更值得沉淀，是别人重做也会踩的坑。




