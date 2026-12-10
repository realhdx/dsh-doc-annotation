## 0.2.18 (2026-12-11)

- **「引用」按钮引用你选中的内容**：公式里选 `K_k` 引用插入 `K k`（选中字形），正文/混排选 `下文考察 Φ 的两种形式` 引用插入可见文字，不再插入整条公式源码或 Markdown 源码；没有字形/可见文字时回退到源码切片。
- 实测：公式第二次出现的 K_k → 引用插入 `K k`；混排选区 → 引用插入 `下文考察 Φ 的两种形式`。
## 0.2.17 (2026-12-11)

- **同一个字形多次出现时，高亮选中的那一次**：公式里 `K_k` 出现两次时，选第一个就高亮第一个、选第二个就高亮第二个（批注记录 `suffix` = 第几次出现，绘制按 occurrence 取）；写批注期间与保存后一致。实测：第一个 K_k 选区 left=904 → 高亮 903/919；第二个 left=951 → 高亮 949/966。
## 0.2.16 (2026-12-11)

- **多字形公式批注也能高亮**：选中 `K_k` 这类跨多个 KaTeX 文本节点的片段时，按字符序列匹配，分别包住 `K`、`k` 两个字形（写批注期间与保存后都生效），不再出现“面板打开了但没有高亮”。
## 0.2.15 (2026-12-11)

- **删除未发送的批注时，会话输入框里的蓝色引用块会一起移除**：删除批注与移除 `## User Comment · <id>` 这一段在同一个动作里完成，清理 `insertedBlocks` 记忆，输入框剩下的文字原样保留（实测：保存后输入框有引用块 → 删除批注 → 输入框为空、批注存储为 0）。
- 批注列表里删除（第二个入口）同样会清理引用块。
- **选区更稳**：`mouseup` 直接触发一次选区处理（不再只依赖 selectionchange），行内/公式附近选区不再偶尔没有浮条。
- **跨公式边界选区**：边界落在公式里时吸附到该公式的源码范围，选中「公式里的 K_k,」这类片段保存后范围正确。
- 全量回归：15 项主流程 + 同一段两处批注、点高亮查看/关闭、列表行删除、公式单字（K/=/下标 2）全部通过。
## 0.2.14 (2026-12-11)

- **批注面板加高**：填写框最小高度 76px（实测 94px，约三行），面板最大高度 52%，不再是“只剩一行字高”。
- 说明一：公式内部子表达式的批注范围仍是近似（KaTeX 字形与 LaTeX 命令不是一一对应，选中 `R` 可能覆盖相邻符号）；正文与“文字+行内公式”混排选区已验证精确。
- 说明二：点稿面空白会收起「引用 / 批注」浮条（已验证），但**不会**取消正在填写的批注面板——尝试在空白点击时取消会打断面板打开流程，故暂缓实现。
## 0.2.13 (2026-12-11)

- **文字 + 行内公式混排现在可以精确批注**：可见字符表改用批注解析器自己的 segment 偏移（每段文字带精确源码位置），公式范围整段剔除，不再靠字符猜测；公式后的正文也不会漂移。实测「下文考察 $\Phi$ 的两种形式」保存为 17 字符、`source.slice === quote`。
- **拖选结束不再被当成点击**：在已有高亮的公式上拖选时，不再因为 mouseup 触发 mark 的点击而打开面板/重建 DOM 导致选区消失。
- **写批注期间有草稿高亮**：面板打开时草稿范围画高亮（含公式内部），保存后转为正式高亮。
- **点空白收起浮条并清选区**：未保存的选中高亮随之消失。
- **公式内部片段映射**：KaTeX 文本按 LaTeX 可见字符对齐，公式里选中的子表达式得到局部范围。
## 0.2.12 (2026-12-11)

- **公式里选中的片段现在按片段高亮**：KaTeX 内部文本按 LaTeX 可见字符表建立偏移，选中等号/字母只覆盖对应的一小段，不再整条公式一起包。
- **编辑批注期间的草稿高亮恢复**：面板打开时按草稿范围画高亮（含公式内部），保存后转为正式高亮。
- **点稿面任意空白处收起浮条**：全局 mousedown 判定点在浮条 / 高亮 / 输入框之外就收起「引用 / 批注」。
- 真实鼠标验证：标题选区 → 浮条出现；点空白 → `[data-annotation-popover]` 消失、浮条按钮为 0；公式内部选择保存后范围为公式内一小段（`source.slice(start,end) === quote` 为真）。
## 0.2.11 (2026-12-11)

- **公式区可以选中并加批注**：在 KaTeX 公式里拖选时，选区边界吸附到该公式的源码范围（`$...$`/`$$...$$` 原文），保存后批注覆盖整条公式，公式本身会加上批注底色。
- **批注范围不再错位**：选区偏移与选中文字长度不一致时，用选中文字在块内（找不到再全文）定位；高亮时若偏移没有命中任何文本，也按批注自己的 quote 在渲染文本中定位后包裹。这样即使个别段落的映射有偏差，批注范围也不会落到别的段落上。
- **点击空白收起浮条**：在稿面上点击没选中文字的地方，引用/批注浮条会立刻消失。
- 真实鼠标验证（CDP `Input.dispatchMouseEvent`）：公式之后的正文 `灭对下一周期的影响超`、作者行 `i Han,^1^ Qiang Zho`、靠后的通信作者行 `信作者：qzhong@ca`、公式 `$$2\pi\rho R^{3}...$$` 四处保存后 `source.slice(start,end) === quote` 全部为真；空白点击后浮条数量为 0。
## 0.2.10 (2026-12-11)

- **修复选区偏移在文档后半段失准**：映射改为**按块**——markdown-it 给每个渲染块打上它来自的源码范围（`data-s`/`data-e`），块内只在该片段里对齐文本；一个块的偏差不会再推移后面所有块（之前作者行、正文后半段会选不中或得到零长度区间）。
- 对齐算法改为小窗搜索（24 字符）+ 失配不前进；`*`/`_`/`~` 只在同行成对出现时按强调标记跳过，避免 `*通信作者…` 这类单独星号把整块推到末尾。
- 真实鼠标逐点验证（CDP `Input.dispatchMouseEvent`）：`审读说明` 31..35、`Dixi` 633..637、`qzhong` 1089..1095，三处源码切片与选中文本完全一致；保存/删除批注后高亮正确增删。
## 0.2.9 (2026-12-11)

- **修复批注视图里无法用鼠标选中文本**：选区偏移改为按文本节点登记的 WeakMap 逐字映射，DOM 不再逐字拆成 `<span>`；高亮 effect 的依赖改为稳定签名，避免每次渲染重建 `innerHTML` 把选区清掉。
- 顺带修掉 0.2.8 中 `WeakMap.keys()` 不存在导致批注视图整块空白的问题。
- 真实鼠标验证：在稿件标题上拖选「以溃灭事」→ 浮条出现「引用/批注」→ 保存后批注 `data-s=2 data-e=6`（与源码偏移一致）→ 点击高亮打开面板 → 删除后高亮消失。
## 0.2.8 (2026-12-11)

- **批注视图的 Markdown 改用真正的渲染引擎**：`markdown-it`（HTML 透传）+ 随包 KaTeX，与内置预览同款。公式（含 `\big`/`\quad`/`\tag`/`\dot`）、图片（`![alt](相对路径)` 经 `/doc-annotation/raw`）、内联 HTML（`<sup>`/`<mark>`）、表格、代码块、脚注式上标都按原文渲染。
- 批注偏移改为**可见字符对齐**：把源码里读者能看到的字符与源码偏移建表（跳过标记语法、HTML 标签、链接目标、公式体），渲染后按连续段给每个文本片段写 `data-s/data-e`，选区→偏移继续精确；高亮按同一张表回贴。
- 新增 `vendor/markdown-it`（123 KB）与 `vendor/katex`（含字体，1.4 MB），离线可用。
- 选区偏移改为按文本节点登记的 **WeakMap 逐字映射**：DOM 不再逐字切分，真实鼠标拖选可直接选中并落回源码偏移；高亮 effect 依赖稳定签名，不再重建 innerHTML 清掉选区。
- 实测：真实鼠标拖选标题「以溃灭事」→ 批注 data-s=2 data-e=6（源码偏移一致）；点击高亮打开面板、删除后高亮消失。
- 实测：测试文档里公式 2 处、图片 1 张、`<sup>`/`<mark>`、表格、代码块全部正确；选中「普通」保存批注得到 `data-s=13 data-e=15`，与源码偏移一致。稿件 16,959 字：KaTeX 节点 289 个、块级公式 18 个、无 `\big` 等原样文本、`scrollWidth = clientWidth`。
## 0.2.7 (2026-12-11)

- 公式渲染**回到 0.2.0 的实现**：撤销本轮新增的 KaTeX 层（含 1.4 MB 字体资源）、`$$` 独立块解析、内联 HTML 白名单与“像散文就跳过”的启发式；批注视图继续用历史版本就在用的 LaTeX→MathML 子集渲染器。
- Markdown 仍由原生预览渲染（公式、图片、内联 HTML 与原生一致），插件只声明 `pdf/doc/docx/odt/rtf/pptx/xlsx/png/jpg/jpeg/gif/webp/bmp`。
- 插件对稿件只读，从不写回；批注保存在独立存储。
## 0.2.6 (2026-12-11)

- **Markdown 交回原生预览渲染**：插件不再声明接管 `md/markdown/txt/log/csv/tsv`，公式、图片、内联 HTML 与内置预览完全一致；批注视图仍可从文件头的按钮一键进入。
- 插件只对内置预览无法呈现为可批注页面的格式生效：`pdf/doc/docx/odt/rtf/pptx/xlsx/png/jpg/jpeg/gif/webp/bmp`。
- **公式渲染回到 0.2.0 的实现**：撤销本轮新增的 KaTeX 层（含 1.4 MB 字体资源）、`$$` 独立块解析、内联 HTML 白名单与“像散文就跳过”的启发式；批注视图里继续用 0.2.0 起就在用的 LaTeX→MathML 子集渲染器，不再重复造轮子。
- 声明：插件对稿件**只读**——只读取文本用于渲染，从不写回；批注保存在独立存储 `storage/doc-annotation/annotations.json`。
## 0.2.5 (2026-12-11)

- 修复窄面板下文档不换行、内容被右侧裁掉：文档区 `width:100% / minWidth:0 / boxSizing:border-box`，段落 `overflowWrap:anywhere`。
- 修复公式渲染吞掉整段正文：含中文或超过长度上限（行内 240 / 块级 2000）的 `$…$` 不再当公式；块级公式限宽并可横向滚动。
- 实测（CDP）：此前出问题的 `01_正文与EndMatter_中文通读稿_v23候选.md`，最宽元素从 1840px 降到 <700px，`scrollWidth ≈ clientWidth`，正文正常换行。
## 0.2.4 (2026-12-11)

- 修复：资源标签仍显示其它文档。`sidebar.right.pane.tab` 的 slot props **没有** `resourceAddress`，地址在 `useTabInfo().tab.contentId` 里；现在从这里取（`dsh-resource://…` 才当作文档地址，入口页 `sidebar://annotated` 仍回退到全局视图状态）。
- 实测（CDP）：`TASK_OS.md` 标签 → `data-annotation-doc="yutogpt-bridge/TASK_OS.md"`；`WRITING.md` 标签 → `data-annotation-doc="yutogpt-bridge/WRITING.md"`，两者各自独立。
## 0.2.3 (2026-12-11)

- 修复：同时打开多个文件时，所有标签显示同一份文档。`DocPane` 之前读全局地址 `view.address`，现在每个标签用自己的 `resourceAddress`；入口页（无地址）才回退到全局视图状态。
- 切换会话时清空批注视图的全局地址，避免上一个会话的文档残留在新会话的标签里。
- 批注视图根节点新增 `data-annotation-doc="<路径>"`，便于核对「标签 ↔ 文件」对应关系。
## 0.2.2 (2026-12-11)

- 受支持的格式（md/txt/csv/tsv/pdf/doc/docx/odt/rtf/pptx/xlsx/图片）在侧栏解析器里以 `extension` 优先级注册：**点开文件直接进批注视图**，不再先落到只读的内置预览；内置预览仍可从文件头的查看器下拉选择。
- 标签页标题取文件名，与内置预览一致。
## 0.2.1 (2026-12-11)

- 界面文案中英双语：仅当 DSH 或系统首选语言是中文时用中文，其余一律英文；文案在每次渲染时解析，切换语言无需重启（已打开的侧栏标签页标题由宿主持有，叉掉重开即可更新）。
- 新增 `tools/i18n-check.mjs`（防止新文案绕过 `L()`）与 `tools/language-check.mjs`（语言判定用例）。
- 插件页（`locale/zh.json`、`locale/en.json`）描述更新到支持的格式范围。
- 修复一条批注出现两个引用：dock 与保存路径都会插入，现在只由保存插入一次，服务端对相同草稿返回已有记录。
- 修复「批注不进会话 / dock 整行消失」：一个会抛错的诊断 effect 让整个 dock 挂载失败。
- 新增自重启工具 `tools/restart-and-wake.ps1` + `restart-worker.ps1` 与 `docs/RESTART-TOOL.md`，安装目录自动探测。

## 0.2.0 (2026-12-11)


- 修复一条批注出现两个引用：dock 与保存路径都会插入；现在只由保存插入一次，服务端对相同草稿返回已有记录。
- 修复“批注不进会话 / dock 整行消失”：一个会抛错的诊断 effect 让整个 dock 挂载失败；同时插入逻辑改为“每条新批注各插一次”（原先只处理第一批）。
- 修复重复引用：`insertQuote` 只能追加、无法删除；移除会重复插入的“自愈”逻辑，插入记录持久化，同一批注只插一次。
- 「批注视图」入口在有待发批注时不再被 dock 挤掉；hidden 只影响开关行。
- dock 改为「开关 + 勾选列表」：默认插入、可关闭为本次不带（草稿保留），可展开逐条勾选后应用；批注视图入口常驻。
- 批注块自动以引用形式进入输入框（无需按钮）；dock 只保留「本次不带」= 本条消息暂不发送，批注仍是草稿、不归档。
- 新增 `tools/format-matrix.mjs`：12 种格式 × 打开/文本/转换/公式/文字批注/区域批注 的自动化矩阵，跑完自动删除自己造的批注，不污染会话。
- csv/tsv 渲染为表格（保留单元格源码偏移，选中仍可批注）；Markdown 支持 LaTeX 公式（MathML，含 frac/sqrt/上下标/希腊字母/算子/aligned）。Word/PDF 保持页面视图，公式随页渲染。
- 修复图片视图点空白不收条：`boxRef` 在按下时未清空，单击复用了上一次的框；现每次按下重置，单击即收条（已实测：拖框出条 → 点空白框与浮条一起消失）。
- 引用/批注浮动条统一到 Word/PDF/图片：框选后保留框线并出条，点「引用」插区域引用块、点「批注」在底部展开输入框、点空白收条。
- 格式覆盖：pptx/xlsx 走 Office→PDF 已验证；txt/csv/md/代码改为 UTF-8 直读（修掉 500）；新增 png/jpg/webp/gif/bmp 图片框选；批注所在页自动加载。
- 文字批注的框只标选区起点那一行（此前取所有行并集，稍带过下一行就变成多行高的大框）。
- 修正 PDF/Word 文本层坐标：去掉二次垂直翻转、去掉宽度二次缩放、仅在框选时捕获指针（否则抑制原生文字选择）；显式开启文本层命中与选择。
- 交互收口：页面区与批注输入区分离（输入框固定尾部、自动聚焦、回车保存）；选字与框选统一判定；修掉 pointerup 后 click 清草稿、sticky 布局错位、文本层与画面缩放不一致、canvas 未按 dpr 渲染四个缺陷。
- 统一交互：页面内选字/拖框无需切换模式；输入框固定在面板底部（sticky）、自动聚焦、回车保存；批注随消息末尾提交而非单独成条；修复存储层丢弃 `meta` 导致投递记录为空。
- 统一视图：Office 文档由 Host 转成 PDF（`/doc-annotation/pdf`，带缓存）后交给 pdf.js，一个页面里既能选字也能框选；气泡改用主题色、支持回车保存；点击已有框打开批注面板。
- Word 文字模式（M3）：`GET /doc-annotation/text` 提取 DOCX/ODT/其余 Office 文本（自带 ZIP 解析，无第三方依赖）；`● 页面 / ○ 文字` 切换，选字批注复用文本锚点（实测 `quote` 为中文原文）。
- PDF 视图：pdf.js 随包发布 + `/doc-annotation/vendor/*` 静态路由；canvas 渲染 + 文本层，支持选字批注与框选批注（实测落库）。矩形改为 fit-inside，修掉贴边选区 HTTP 400。
- 页视图跑通：页图逐页加载、拖框选区、气泡写意见、保存时 client 端 canvas 裁剪 `crop`；页面上已存批注按 `rect` 画成红框。
- 客户端错误上报 `POST /doc-annotation/log`：`window.error`、`unhandledrejection` 与页视图异常写入 `storage/doc-annotation/client-errors.log`（本次靠它定位 `currentTarget` 为 null 的崩溃）。
- 列表对区域批注显示"第 N 页"，不再落到"第 0 行"。
- `annotations` 工具的 `list` 现在附带区域裁图（image 块），agent 直接看图定位；新增 `GET /doc-annotation/tool-check` 自检路由。

- Office 文档（doc/docx/odt/rtf/ppt/pptx/xls/xlsx）走 Host 页图：新增 `/doc-annotation/file`、`/doc-annotation/pages`、`/doc-annotation/page` 三条只读路由，页图按 `path|size|mtime|page|dpi` 缓存，命中约 35 ms。
- 批注新增 `kind: "region"`：`{page, rect:{x,y,w,h}}` 归一化到页面 0..1，可带 `crop`（该区域的小图 data URL），供 agent 直接查看。
- 投递文本对区域批注输出 `Where: page N · region x/y/w/h`，并明确要求 agent 自己看裁剪图与页面文本，不要求用户描述。
- 客户端新增页视图：逐页加载、拖框选区、气泡写意见、保存时用 canvas 裁剪区域。
- 重启辅助：`tools/restart-and-wake.ps1` 写恢复标记，Host 在启动 8 秒后把"继续"提示塞回原会话。
# Changelog

All notable changes to this project. The format follows Keep a Changelog; versions follow SemVer.


## [0.1.1] — 2026-12-10

### Fixed

- **Entry point.** No document-toolbar seat is dispatched for extensions in this DSH build, so a fresh install had no way into the annotated view. The composer dock now always carries a 「批注视图」 button that opens it; the button sits beside the delivery receipt when one exists.
- **Client factory id.** The module registered itself as `@local/dsh-doc-annotation-v2` while the package is `dsh-doc-annotation`; the mismatch made DSH register the same client twice and crash the renderer (`duplicate factory registration`).
- The annotated tab type no longer declares a guide entry; a resource type claiming file patterns should not also claim a guide box.

## [0.1.0] — 2026-12-10

First public release.

### Added

- Annotated Markdown view in the DSH right sidebar: headings, lists, quotes, inline code and fenced blocks, with annotated ranges highlighted and badged by line number.
- Selection popover with **Quote** (copies the passage) and **Comment**, placed below the selection and dismissed when the selection collapses.
- Docked comment panel at the bottom of the pane (max 34% height, scrolls internally) so the document stays visible while writing.
- Comment threads: replies from you and from the agent, inline editing, resolve (which archives), reopen (which recalls), archive, delete, close.
- Timeline per annotation: `createdAt`, `sentAt`, `replies[].at`, `resolvedAt`, `archivedAt`; a one-line summary in the list and a collapsible history in the panel.
- Cross-document list with jump-to-anchor (scrolls and flashes, including archived annotations rendered temporarily), multi-level back history, and optional grouping by file.
- Delivery with the next message: `attachMode: context` injects pending annotations into the turn's first step (no extra chat bubble) and leaves a receipt line in the composer area; `attachMode: message` sends them as a separate user message.
- Delivery log: `meta.deliveries` keeps the last 100 payloads (timestamp, mode, annotation ids and the exact text), readable through `annotations(action: "history")`.
- Agent tool `annotations` with `list`, `reply`, `resolve`, `reopen`, `archive`, `history`.
- `clearOnSend`, `theme` (`auto`/`light`/`dark`), `attachMode`, `maxAnnotationsPerFile`, `storageDir` configuration.
- `tools/parse-smoke.mjs`: regression check for the Markdown parser (blank-line infinite loop) and a guard against non-existent theme tokens.
- `tools/backfill-archived-at.mjs`: one-off migration that stamps `archivedAt` on records archived before this release, marking them `archivedAtInferred`.

### Known limitations

- Markdown and plain text only; PDF and Word have no inline annotations.
- Client code is loaded at start-up only: UI changes require restarting DSH.
- The composer editor API is not reachable from a document pane, so Quote copies to the clipboard instead of inserting a quote block.
- In `context` mode the attached comments are not part of the chat transcript; the receipt, the delivery log and the annotation timeline are the record.
- Annotations are stored per machine, inside the profile; they are not synchronised between devices.























