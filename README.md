# dsh-doc-annotation：DeepSeek Harness 里的文档批注

**简体中文** · [English](README.en.md)　｜　[功能概览](#功能概览) · [安装](#安装) · [配置](#配置) · [限制](#已知限制)

AI 一晚能改十稿，出稿早已不是问题，难的是精修：哪句不对、该怎么改，得说得让它听得懂、找得到、改得准。稿子是它写的，改也是它改的，我却整天把要求反复翻译给它听，对着屏幕比划半天，只为讲清同一处"第三段那句"到底哪里不合我意。工具明明升级了，我干的活反倒越来越繁杂、越来越低效：到底是我在用工具，还是工具在用我？

可这个问题并不新，**纸质时代早已把答案写在页边**：意见直接落在出问题的那一句旁边，位置本身就是上下文，谁在哪儿说什么一目了然，不必另开一段对话去解释。

dsh-doc-annotation 把这块页边搬回屏幕：在 DeepSeek Harness（DSH）右侧栏打开 Markdown，选中哪句就在哪句上批注；批注随你的下一条消息交给 agent，它回复、你复核，处理完归档，需要时召回。**意见留在原文旁边，而不是散在聊天记录里。**

它是一款 DSH 插件包（host 与 client 两个模块），当前版本 `0.1.0`。

## 功能概览

| 使用场景 | 当前行为 |
| --- | --- |
| 阅读时标记问题 | 侧栏「批注视图」自行渲染 Markdown（标题、列表、引用、行内代码、代码块）；被批注的片段高亮，并在末尾标注行号 |
| 对某段文字表态 | 选中后在选区下方出现「引用 / 批注」，不遮挡选中的内容；清除选区即收起 |
| 撰写批注时对照原文 | 编辑区停靠在页面底部（最高约占窗格三分之一，内部可滚动），正文保持可见；回车保存，Shift+回车换行 |
| 就同一条意见继续讨论 | 每条批注是一个线程：双方均可追加回复、编辑内容、标记解决（即归档）、继续讨论（召回）、删除 |
| 事后核对处理过程 | 时间线记录创建、首次送出、每次回复、解决与归档；列表显示一行摘要，面板显示完整历史 |
| 在多个文件间切换 | 列表跨文档汇总；「跳转」定位到锚点并闪烁，「返回」沿访问历史后退，可按文件分组 |
| 归档后仍需追溯 | 每次投递写入 `meta.deliveries`（保留最近 100 条，含实际送出的原文），可用 `annotations(action: "history")` 回放 |
| 保持界面整洁 | agent 回复并确认修复后，会在同一轮归档；需要时从「显示已归档 → 继续讨论」召回 |

## 安装

两种方式，任选其一。**安装完成后都需要重启 DSH**：客户端模块只在启动时加载。

| 自行安装 | 交由 AI 安装 |
| --- | --- |
| 下载 [v0.1.0 发行包](https://github.com/realhdx/dsh-doc-annotation/releases/tag/v0.1.0) 的 ZIP 与同名 `.sha256`，按 [INSTALL.md](INSTALL.md) 操作。 | 将下面这句话发给可操作目标电脑的 agent，它会依照 [AI 部署指南](docs/AI-DEPLOY.md) 安装、核验并汇报。 |

```text
请从 https://github.com/realhdx/dsh-doc-annotation/releases 下载最新的 dsh-doc-annotation 发行包，
按包内 docs/AI-DEPLOY.md 在目标电脑的 DSH 上用起来：装进指定 profile、重启 DSH、
用 HTTP 路由和界面两项核验，把结果告诉我。
```

### 运行要求

- 可用的 DSH 安装（本版在 `0.2.2-rc.5` 上开发与验收）。
- 目标 profile 的 `package.json` 必须是 **UTF-8 且不带 BOM**；带 BOM 时 DSH 启动会报 `Unexpected token ''`。
- 批注仅支持 Markdown 与纯文本；PDF、Word 仍使用内置预览。

## 配置

写入插件行的 `config`（或 profile 的 `cordis.patch.yml`）：

| 键 | 默认值 | 说明 |
| --- | --- | --- |
| `attachMode` | `context` | 批注并入本轮上下文，聊天记录中不出现额外消息，输入框上方显示回执；设为 `message` 则单独发送一条消息 |
| `clearOnSend` | `false` | 设为 `true` 时投递后即删除；默认保留并标记为已发送 |
| `theme` | `auto` | 跟随宿主明暗；`light` / `dark` 强制面板配色 |
| `maxAnnotationsPerFile` | `500` | 单文件批注上限 |
| `storageDir` | profile 下 `storage/doc-annotation` | 覆盖存储目录 |

完整说明见 [docs/CONFIG.md](docs/CONFIG.md)。

## 数据位置

`<profile>/storage/doc-annotation/annotations.json`。不写入工作区，也不进入版本控制；数据仅保存在本机，不随仓库或插件目录同步。

## 已知限制

- 仅 Markdown 与纯文本支持行内批注。
- 高亮只出现在插件的批注视图，内置预览中不可见。
- 文档区域无法访问输入框的编辑接口，因此「引用」是把文字复制到剪贴板，不能直接插入草稿。
- `context` 模式下附带的批注不进入聊天记录；回执、投递日志与批注时间线是记录来源。
- 客户端代码不支持热更新，界面改动需重启 DSH 后生效。
- 0.1.0 之前归档的记录，其归档时间为推算值（`archivedAtInferred`）。
- 进入批注视图的入口见 [INSTALL.md](INSTALL.md#进入批注视图)；0.1.1 起输入框上方有常驻图标，0.1.0 只能依赖会话中出现批注后自动打开。

## 目录结构

```
index.js              host：存储、HTTP 路由、agent 工具、投递钩子
client.js             React UI：批注视图、选区浮层、底部面板、列表、输入框 dock
cordis.patch.yml      插件行与默认配置
locale/               插件页文案
docs/DETAIL.md        行为与限制细节
docs/CONFIG.md        全部配置项
docs/AI-DEPLOY.md     交由 AI 执行的部署指南
tools/parse-smoke.mjs Markdown 解析器与主题变量的回归自检
tools/backfill-archived-at.mjs 旧归档记录的一次性时间戳补全
```

## License

MIT，见 [LICENSE](LICENSE)。











