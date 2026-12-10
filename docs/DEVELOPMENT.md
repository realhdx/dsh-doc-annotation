# dsh-doc-annotation（canonical 源码目录）

DSH 插件：右侧栏文档批注。选中即批注或引用，批注存本机 profile，随下一条消息交给 agent；agent 用 `annotations` 工具读取、回复与归档。

- 公开仓库：<https://github.com/realhdx/dsh-doc-annotation>（`v0.1.0`、`v0.1.1`）
- 当前版本：`0.1.1`（包名 `dsh-doc-annotation`，插件行 `doc-annotation`）
- 设计稿与变更史：`../DSH文档批注插件_设计稿_20261210.md`
- 交接与验收：`../DeepSeekHelpMe/projects/dsh-doc-annotation/`

## 目录

| 路径 | 作用 |
|---|---|
| `index.js` | Host：profile 存储、`/doc-annotation/*` 路由、`annotations` 工具、投递钩子 |
| `client.js` | Client：批注视图、选区浮层、底部面板、批注列表、输入框 dock 与入口图标 |
| `cordis.patch.yml` | 插入 `doc-annotation` 行与默认配置 |
| `locale/*.json` | 插件页标题/描述/详情路径 |
| `docs/DETAIL.md` | 行为、边界、时间线与送达日志 |
| `docs/CONFIG.md` | 全部配置项与数据形状 |
| `docs/PORTABILITY.md` | 形态、可移植性、原创性评估 |
| `docs/AI-DEPLOY.md` | 交给 agent 的无人值守安装指南 |
| `README.md` / `README.en.md` | 面向使用者的说明（公开发布用） |
| `INSTALL.md` / `INSTALL.en.md` | 安装手册（自己装 / 交给 AI 两条路） |
| `CHANGELOG.md`、`LICENSE` | 版本记录与 MIT 许可 |
| `tools/parse-smoke.mjs` | 解析器与主题变量回归自检 |
| `tools/backfill-archived-at.mjs` | 旧归档记录的时间戳补全 |
| `tools/sync-public.ps1` | 由本目录重新生成公开仓库的目录树 |
| `MANIFEST.sha256` | 本目录文件哈希（hub 校验用） |

## 安装（本机已装）

`plugin_manager install_bundle` 指向本目录即可（profile 里已有 `link:` 依赖）。改动 **Host** 后 `remove_bundle` + `install_bundle` 即热更新；改动 **Client** 必须重启 DSH。

## 发布流程

```powershell
# 1. 以本目录为准，刷新公开仓库的目录树
pwsh -File tools\sync-public.ps1

# 2. 在 dsh-doc-annotation-public 里审 diff、提交、打 tag
git -C ..\dsh-doc-annotation-public status
# 3. 打包 zip + .sha256，创建 GitHub Release，并做一次匿名回读校验
```

## 配置

| 键 | 默认 | 说明 |
|---|---|---|
| `defaultView` | `annotated` | 占位；客户端固定以 `extension` 档注册 |
| `clearOnSend` | `false` | `true` 投递后即删除；默认保留并标记为已发 |
| `theme` | `auto` | `auto` 跟随宿主明暗；`light` / `dark` 强制面板配色 |
| `attachMode` | `context` | `context` 批注并入本轮上下文（不出气泡）；`message` 单独投递一条 |
| `maxAnnotationsPerFile` | `500` | 单文件批注上限 |
| `storageDir` | profile 下 `storage/doc-annotation` | 覆盖存储目录 |
