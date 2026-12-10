# dsh-doc-annotation —— DSH 里的文档批注

**简体中文** · [English](README.en.md)　｜　[功能](#能做什么) · [安装](#开始使用) · [配置](#配置) · [限制](#已知限制)

在 DeepSeek Harness（DSH）右侧栏读一份 Markdown 稿件，选中一句就能像在纸上写页边批注一样留意见；批注随你下一条消息作为上下文交给 agent，agent 用工具读取、回复并归档。

> 版本 `0.1.0`，首个公开版。这是 **DSH 插件包**（host + client 两个模块），不是 MCP server，也不是 skill。

## 能做什么

| 想做什么 | 现在的行为 |
| --- | --- |
| 边看边提意见 | 侧栏「批注视图」自渲染 Markdown：标题、列表、引用、行内代码、代码块；被批注的片段高亮并带行号角标 |
| 选中一段再说 | 选区下方浮出「引用 / 批注」，不盖住你选的字；取消选中即收起 |
| 写的时候还想看原文 | 编辑区停靠在页面底部（最高约占窗格 1/3，内部滚动），正文始终可见；回车保存，Shift+回车换行 |
| 讨论而不是单向留言 | 每条批注是一条线程：你和我都能追加回复、编辑、解决（=归档）、继续讨论（召回）、删除 |
| 事后复盘 | 时间线记录创建、首次送出、每次回复、解决、归档；列表给一行摘要，面板给完整历史 |
| 多文件统一管理 | 列表跨文档；「跳转」滚到锚点并闪一下，「返回」多级后退，可「按文件分组」 |
| 归档不丢证据 | 每次投递都记 `meta.deliveries`（最近 100 条，含**实际送出的原文**），`annotations(action:"history")` 可回放 |
| 页面保持干净 | 我回复并确认已修后会在同一轮归档；你随时可从「显示已归档 → 继续讨论」召回 |

## 开始使用

两种安装方式，任选一种。**装完都要重启 DSH**——客户端模块只在启动时加载。

| 自己安装 | 交给 AI 安装 |
| --- | --- |
| 下载 [v0.1.0 发行包](https://github.com/realhdx/dsh-doc-annotation/releases/tag/v0.1.0) 的 ZIP 和同名 `.sha256`，按 [INSTALL.md](INSTALL.md) 操作。 | 把下面这句话发给能操作目标电脑的 AI，它按 [AI 部署指南](docs/AI-DEPLOY.md) 自行安装、核验并汇报。 |

```text
请从 https://github.com/realhdx/dsh-doc-annotation/releases 下载最新的 dsh-doc-annotation 发行包，
按包内 docs/AI-DEPLOY.md 在目标电脑的 DSH 上用起来：装进指定 profile、重启 DSH、用 HTTP 路由和界面两项核验，把结果告诉我。
```

### 运行要求

- 一个可用的 DSH 安装（本版在 `0.2.2-rc.5` 上开发与验收）。
- 目标 profile 的 `package.json` 必须是 **无 BOM 的 UTF-8**（带 BOM 会让 DSH 启动时报 `Unexpected token ''`）。
- 批注只支持 Markdown / 纯文本；PDF、Word 仍是内置预览。

## 配置

写在插件行的 `config` 里（或 profile 的 `cordis.patch.yml`）：

| 键 | 默认 | 说明 |
| --- | --- | --- |
| `attachMode` | `context` | 批注并入本轮上下文，聊天里不出气泡，输入框上方有回执；改 `message` 则单独发一条消息 |
| `clearOnSend` | `false` | `true` 投递后即删除；`false` 保留并标为已发 |
| `theme` | `auto` | 跟随宿主明暗；`light` / `dark` 强制面板配色 |
| `maxAnnotationsPerFile` | `500` | 单文件上限 |
| `storageDir` | profile 下 `storage/doc-annotation` | 存储目录覆盖 |

完整说明见 [docs/CONFIG.md](docs/CONFIG.md)。

## 数据在哪

`<profile>/storage/doc-annotation/annotations.json`。不写工作区、不进 git；**只在本机**，不随仓库或插件目录同步。

## 已知限制

- 仅 Markdown / 纯文本有行内批注。
- 高亮只出现在插件的批注视图，内置预览里没有。
- 文档席位拿不到输入框的编辑接口，所以「引用」是把文字复制到剪贴板，不能插进草稿。
- `context` 模式下附带的批注不进聊天记录；回执、投递日志和批注时间线是记录来源。
- 客户端代码不能热更新，任何界面改动都要重启 DSH。
- 0.1.0 之前归档的旧记录，其归档时间是推算值（`archivedAtInferred`）。

## 目录

```
index.js              host：存储、HTTP 路由、agent 工具、投递钩子
client.js             React UI：批注视图、选区浮层、底部面板、列表、输入框 dock
cordis.patch.yml      插件行与默认配置
locale/               插件页文案
docs/DETAIL.md        行为与限制细节
docs/CONFIG.md        全部配置项
docs/AI-DEPLOY.md     交给 AI 的部署指南
tools/parse-smoke.mjs Markdown 解析器与主题变量回归自检
tools/backfill-archived-at.mjs 旧归档记录的一次性补时间戳
```

## License

MIT，见 [LICENSE](LICENSE)。
