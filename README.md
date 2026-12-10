# dsh-doc-annotation：DeepSeek Harness 里的文档批注

**简体中文** · [English](README.en.md)　｜　[功能概览](#功能概览) · [安装](#安装) · [配置](#配置) · [限制](#已知限制)

AI 一晚能改十稿。拜它所赐，稿子的架子很容易搭起来，精修依旧是件难事：哪句不对、该怎么改，要说到它听得懂、找得到、改得准。稿子是它写的，改也是它改的，人却还要把要求翻译来翻译去：对着屏幕比划半天，只为讲清同一处"第三段那句"到底哪里不合我意。随着工具变强，这笔**交代的成本**反而越显眼：明明只是指一句话，却得先用一段话把它描述出来。

不是吧，一整个童年的纠正都没把我培养成语言学家或逻辑学家，好不容易才学会跟人把话说明白；怎么对面一换成智能体，就又要叫我上一门叫做什么"提示词工程"的课？

逃课券其实早就发过一张。**纸质时代的人把意见写在出问题的那一句旁边**，位置本身就是上下文，谁在哪儿说什么一目了然，不必另开一段对话去解释。

dsh-doc-annotation 把这块页边搬回屏幕：在 DeepSeek Harness（DSH）右侧栏打开 Markdown，选中哪句就在哪句上批注；批注随你的下一条消息交给 agent，它回复、你复核，处理完归档，需要时召回。**意见留在原文旁边，而不是散在聊天记录里。**

它是一款 DSH 插件包（host 与 client 两个模块），当前版本 `0.1.1`。**把笔放回你手里**，让工具真正成为你高效的助力。

## 功能概览

| 场景 | 当前行为 |
| --- | --- |
| 在稿面上说 | 侧栏渲染 Markdown，选中即可「引用」或「批注」，被批注的句子高亮并标出行号 |
| 写的时候看得见原文 | 编辑区停在页面底部，正文始终可见；回车保存，Shift+回车换行 |
| 一条意见一条线程 | 你与 agent 都能追加回复、编辑、标记解决（即归档）、召回、删除 |
| 处理过的不占版面 | agent 确认修复后同一轮归档；需要时从「显示已归档 → 继续讨论」召回 |
| 事后能对上账 | 时间线记录创建、送出、每条回复与归档；投递原文留在 `meta.deliveries`，可用 `annotations(action:"history")` 回放 |
| 多个文件一起管 | 列表跨文档汇总，支持跳转定位与按文件分组 |

## 安装

二选一，安装完成后需要重启 DSH。

| 自己装 | 交给 AI |
| --- | --- |
| 下载 [v0.1.1 发行包](https://github.com/realhdx/dsh-doc-annotation/releases/tag/v0.1.1) 的 ZIP 与 `.sha256`，按 [INSTALL.md](INSTALL.md) 操作。 | 把下面这句发给能操作目标电脑的 agent，它按 [AI 部署指南](docs/AI-DEPLOY.md) 装好并核验。 |

```text
请从 https://github.com/realhdx/dsh-doc-annotation/releases 下载最新的 dsh-doc-annotation 发行包，
按包内 docs/AI-DEPLOY.md 在目标电脑的 DSH 上用起来：装进指定 profile、重启 DSH、
用 HTTP 路由和界面两项核验，把结果告诉我。
```

要求：DSH 可用（本版在 `0.2.2-rc.5` 上验收）；profile 的 `package.json` 必须是 **UTF-8 无 BOM**，带 BOM 会让 DSH 启动报 `Unexpected token ''`。

## 配置

写在插件行的 `config`：

| 键 | 默认 | 说明 |
| --- | --- | --- |
| `attachMode` | `context` | 批注并入本轮上下文，不产生聊天气泡；`message` 则单独发一条 |
| `clearOnSend` | `false` | `true` 投递后即删除，`false` 保留并标记已发 |
| `theme` | `auto` | 跟随宿主明暗，或 `light` / `dark` 强制 |
| `maxAnnotationsPerFile` | `500` | 单文件上限 |
| `storageDir` | profile 下 `storage/doc-annotation` | 覆盖存储目录 |

全部细节见 [docs/CONFIG.md](docs/CONFIG.md)。

## 数据位置

`<profile>/storage/doc-annotation/annotations.json`：批注单独存放在这里，工作区保持原样，也不必为它改动版本控制。

## 适用边界

- 行内批注覆盖 Markdown 与纯文本；PDF、Word 继续用内置预览。
- 高亮出现在批注视图里；内置预览保持原样，仍是熟悉的只读预览，两者互不影响。
- 「引用」把文字放进剪贴板，粘贴即用：文档区域够不到输入框的编辑接口，走剪贴板反而更稳。
- `context` 模式下批注作为本轮材料送达：聊天记录里只有你的原话，回执、投递日志与时间线负责留痕。
- 界面改动在重启 DSH 后生效（客户端模块只在启动时加载）。
- 0.1.0 之前归档的记录，归档时间为推算值（`archivedAtInferred`）。

## 目录

```
index.js              host：存储、HTTP 路由、agent 工具、投递钩子
client.js             React UI：批注视图、选区浮层、底部面板、列表、输入框 dock
cordis.patch.yml      插件行与默认配置
locale/               插件页文案
docs/DETAIL.md        行为与限制
docs/CONFIG.md        全部配置项
docs/AI-DEPLOY.md     交给 AI 的部署指南
tools/parse-smoke.mjs 解析器与主题变量回归自检
tools/backfill-archived-at.mjs 旧记录时间戳补全
```

## License

MIT，见 [LICENSE](LICENSE)。
















































