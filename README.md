# dsh-doc-annotation

DSH 插件：右侧栏文档批注。选中文字 → 引用到输入框 / 就地批注；批注存本机 profile，随下一条消息交给 agent，agent 用 `annotations` 工具读取与销账。

- 设计稿：`../DSH文档批注插件_设计稿_20261210.md`
- 详情页：`docs/DETAIL.md`
- 安装：`plugin_manager install_bundle` 指向本目录（或 Plugins → Add plugin）

## 结构

| 文件 | 作用 |
|---|---|
| `index.js` | Host：批注存储（profile JSON）、`/doc-annotation/*` 路由、`annotations` 工具 |
| `client.js` | Client：批注视图渲染器、选区浮层、高亮、批注 tab、输入框 dock |
| `cordis.patch.yml` | 插入 `doc-annotation` 行并给出默认配置 |
| `locale/*.json` | 插件页标题/描述/详情路径 |
| `icon.svg`、`docs/DETAIL.md` | 显示资源 |

## 配置

| 键 | 默认 | 说明 |
|---|---|---|
| `defaultView` | `annotated` | 占位；目前客户端固定以 `extension` 档注册 |
| `clearOnSend` | `false` | 发送后删除批注（Antigravity 行为）；默认只标为已发 |
| `theme` | `auto` | `auto` 跟随系统明暗；`light` / `dark` 强制插件面板的字色与底色 |
| `attachMode` | `context` | `context` 批注并入本轮上下文（不多出气泡）；`message` 单独投递一条消息 |
| `maxAnnotationsPerFile` | `500` | 单文件批注上限 |
| `storageDir` | profile 下 `storage/doc-annotation` | 存储目录覆盖 |
