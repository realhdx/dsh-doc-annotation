# 文档批注（Document annotations）

改稿的力气多半花在交代上：哪句不对、该怎么改，要说得清楚，对方才找得到、改得准。这是沟通问题，**纸质时代的“古人”早就把答案写在页边：把对象指出来**。这个插件把页边搬进 DeepSeek Harness（DSH）的右侧栏：选中即可**引用**或**就地留一条批注**，批注挂在文件上、有状态、随下一条消息交给 agent，agent 再用 `annotations` 工具读取并逐条销账。

下文是行为与边界；安装、配置分别见 [INSTALL.md](../INSTALL.md) 与 [CONFIG.md](CONFIG.md)。

## 用法

1. 入口有三个：
   - **输入框上方的文稿 + 笔图标**（常驻，最可靠）；
   - 标签条「+」→「开始」页里的「批注视图」（该页有 guide 提供方时）；
   - 打开右栏「批注视图」页后，在输入框里填工作区路径（如 `paper/稿件.md`）点「打开」，或在「批注」页点「回到文档」。
2. 插件自己的批注页会渲染这个文件。
3. 在批注页里选中一段文字 → 选区**下方**浮出一个小工具条「引用 / 批注」（贴近窗口底部时翻到上方，不压住选中行；取消选中即收起）：
   - **引用**：把所选文本复制到剪贴板（文档/插件席位拿不到输入框的编辑接口，所以不直接插入；复制后粘贴即可）。
   - **批注**：编辑区**停靠在页面底部**，正文仍在上方可见可滚动；写完保存后正文出现高亮，输入框上方出现“N 条批注将随本条消息发出”。
4. 点正文高亮或「批注」标签页里的条目，条目详情在底部面板里打开（不遮原文）：
   - **文字区**：回车保存、Shift+回车换行，输入框下方空着时会显示一行小字提示；保存按钮保留防呆；
   - **编辑**：改备注文字（锚点不变）；
   - **回复**：在批注里继续讨论，形成线程（AI 的回复也追加到同一线程）；
   - **解决**：等于自动归档——正文不再高亮、列表默认隐藏，记录保留；
   - **继续讨论**：把已归档/已解决的批注召回，重新进入待发状态（回复框自动聚焦）；
   - 你的回复会自动把该批注重新置为待发，随下一条消息到达 agent；AI 的回复不会重新触发；
   - 列表顶部有「显示已归档」开关，可以随时召回；
   - **删除**：直接删掉这条批注；
   - **关闭**：只收起面板，不改任何状态。

## 列表里的「跳转」与「回到文档」

- **批注列表跨文档**：列表遍历存储里所有文件，每条显示 `文件名 · 行号`，所以一个会话里可以对多个文档留批注、在同一个列表里管理。
- **跳转**：打开该条批注所属文件，并**滚动到该批注位置、闪一下高亮**。
- **返回**：按文档访问顺序多级后退（保留最近 50 个），回退到底时退回最近打开过的文档。
5. 发送：点 dock 上的「发送批注」，Host 会把当前所有待发批注作为一条消息投递到本会话，随后自动标记为「已发」（`clearOnSend: true` 时删除）。

## 为什么是“另一个页”而不是直接接管内置预览

试过把批注视图注册成文档渲染器（`ctx.documentPreviews.register` + `sidebar.right.tab.document` 正文）。在这个版本里，外部插件注册的渲染器**会被选中**（工具栏显示其名字），但正文 slot 从不派发，预览会一直停在“文档渲染中”。所以改成：内置预览保持原样，插件用自己的侧栏页渲染文档（`sidebar.right.pane.tab` 这条通道是验证可用的）。

## 行为

- 批注存**本机 profile**（默认 `<profile>/storage/doc-annotation/annotations.json`；宿主进程没有 `DSH_PROFILE_DIR` 时退到 `~/.dsh/doc-annotation/`），不进工作区、不进 git。
- 默认**不打断** agent：批注只在你发送消息时被带出去。
- `clearOnSend: true` 时，发送后批注从列表消失（Antigravity 的行为）；默认保留并标为「已发」，方便回头核对改没改。
- 批注按文件路径索引；工作区外或跨工作区同名路径会合并到同一条键上。
- **配色跟随宿主主题**：所有面板/按钮用 DSH 主题 token（`--dsw-alias-*`），缺失时退回系统色（`Canvas`/`CanvasText`）；`theme: auto` 跟随系统明暗，`light`/`dark` 可强制。

## 边界

- 目前只支持 Markdown / 纯文本；PDF、Word 仍是内置预览，没有行内批注。
- 高亮只出现在插件自己的批注页；内置预览里看不到高亮，但批注仍在列表里。
- 「随下一条消息发送」默认走 `attachMode: context`：你在 `agent/pre-step` 的第一步把待发批注作为本轮材料追加进去，聊天里不多出气泡；`attachMode: message` 则改为单独投递一条用户消息（dock 的「立即发送」始终走这条）。
- 界面文案目前中文优先。
- 批注状态只在本机；换机器需要自行备份 `annotations.json`。



## 时间线

每条批注都留事件时间，归档后不丢信息：

- 记录字段：`createdAt`（创建）、`sentAt`（首次发送）、`replies[].at`（每次回复）、`resolvedAt`（标记解决）、`archivedAt`（归档）。召回为待发时清空 `sentAt/resolvedAt/archivedAt`，历史回复保留。
- 列表卡片：一行灰色摘要 `创建 MM-DD HH:MM · N 次回复 · 归档 MM-DD HH:MM`。
- 面板：可折叠的「时间线 (n)」，按时间列出创建、首次发送、每条回复（标注 我/AI）、标记解决、归档。
- 本功能上线前已归档的旧记录没有 `archivedAt`，只显示创建与回复次数。
## 列表视图

- 顶部三个控件：**返回**（文档多级后退）、**显示/隐藏已归档 (n)**、**按文件分组**（勾选后按文件分节，每节标题显示完整路径与条数）。
- 未勾选时按存储顺序平铺，每条卡片带 `创建 · N 次回复 · 归档` 的灰色摘要。
- 跳转到**已归档**的批注时，正文会临时渲染出该条（灰色虚线底），滚动到位置并闪一下，避免“点了没反应”。


## 旧数据回填

`tools/backfill-archived-at.mjs` 给 `archivedAt` 上线前就归档的记录补一个估值（取 `resolvedAt → sentAt → createdAt` 的第一个非空），并打上 `archivedAtInferred: true`；写盘前自动备份为 `annotations.json.bak-<时间戳>`。该标记表示"推断时间"，不是真实归档时刻。

## 送达日志（留痕）

每次把批注交出去（context 或 message 模式、或 dock 的立即发送），Host 会往 `store.meta.deliveries` 追加一条记录（保留最近 100 条）：

```json
{ "at": "…", "mode": "context", "count": 2, "ids": ["an_…","an_…"], "text": "（随上一条消息一起提交的 2 条批注）\n\n## User Comment · …" }
```

`text` 是**原样投递的载荷**，因此事后可以逐字复盘"当时到底送出去了什么"，不受之后编辑/追加回复的影响。agent 侧用 `annotations(action:"history")` 读取最近 10 条。

与时间线配合，可还原：某条批注何时创建、何时首次送出、送出的原文、之后每次回复与解决/归档时刻。唯一仍靠时间戳近似的，是"这条批注跟哪一条具体消息绑定"——除非另存消息 id。

## 非文本格式（当前边界）

- 现在只有 Markdown 与纯文本进入批注视图；PDF、Word 仍由内置预览打开，不能内联批注。
- Antigravity 在 PDF/Word 上有两种批注形态：拖矩形（区域）与选文字（文本）。区域只需要页图 + 透明覆盖；文本选择需要页面上的 textLayer。业界通行锚点：区域 = `{page, rect}`（0..1），文本 = `{page, rects[], quote}`。
- 因此 0.2 的锚点模型是双轨的：文本文件用字符区间与行号（现状），版式文件用 `{page, rect}`。
- 区域批注不要求用户描述"这里是什么"：客户端保存时把该区域裁成小图存进批注，`annotations` 工具把裁图作为图片块返回，agent 自己看图并结合该页文本理解位置；上下文注入里只提示"某页有一处区域批注"。

## 版式文件的路由（0.2 M1，已实现）

Host 新增三条只读路由，供前端渲染 PDF 与 Office 文档：

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/doc-annotation/file?path=` | 原样返回文件字节；PDF 为 `application/pdf`，供浏览器端 pdf.js 拉取 |
| GET | `/doc-annotation/pages?path=` | 返回 `{format, extension, renderer}`；`renderer` 为 `host`（Office 系）、`client`（PDF）、`text` |
| GET | `/doc-annotation/page?path=&n=&dpi=` | 单页 PNG（仅 Office 系），响应头带 `x-page-count`、`x-missing-fonts` |

实现要点：

- 渲染走 profile 里已装的 `officeKit`：`renderImages({extension, source, pages:[n], dpi, maxImages:1, maxPixels:16000000, ...})`。`source` 只需 `{key, version, bytes, read()}`，用 `fs.resolve` + `fs.stat` + `fs.readBytes` 构造，**不需要 session scope**（已实测）。
- 结果缓存在 `<profile>/storage/doc-annotation/pages/<sha1(path|size|mtime|page|dpi)>.{png,json}`；命中约 35 ms，未命中需数秒。
- 缓存上限 240 页，超出按最久未写淘汰；`dpi` 限制 72–220，`maxPixels` 不得超过 16777216（kit 的硬限制）。
- 文本文件走 `/read`，不产生页图。

## 区域批注的投递原则（0.2）

文本锚点与区域锚点**都要带上下文**，缺一不可：文本锚点带引文与行号，区域锚点带页码、矩形与该区域裁图。agent 依据位置自行取上下文，不要求用户在批注里描述"这里是什么"。

## 页视图（M1，已实测）

Office 系文档在批注视图里按页显示：Host 用 `officeKit.renderImages` 出 PNG，前端逐页 `<img>` + 透明覆盖层拖框。

实测链路（2026-12-10，DSH 0.2.2-rc.5）：

1. 打开 `.docx` → 右侧显示第 1 页页图（935×1210，dpi 110）；
2. 在页面上拖出矩形 → 出现虚线框与气泡（textarea + 取消 / 添加批注）；
3. 写意见点保存 → 落库为 `{kind:'region', page, rect:{x,y,w,h}, note, crop}`，`rect` 已归一化（示例 `x 0.1652 y 0.2135 w 0.4748 h 0.0954`）；
4. 保存后页面上出现实线红框（锚点来自存储），输入框上方提示"1 条批注将随下一条消息发出"；
5. `crop` 是客户端 canvas 裁出的区域小图（示例 2070 字符 base64，约 1.5 KB）。

已知交互细节：

- 只有拖动距离超过页面 1% 才生成批注，单击不会产生空框；
- 气泡里的意见为必填（`note` 不能为空），因为位图本身没有文字可引用；
- `pointermove` 必须在 `setState` 之前读取 `getBoundingClientRect()`，否则 React 会把 `currentTarget` 置空导致整块视图崩溃（已修，事故记录见 REVIEW）。

### 工具附图（M1 完成）

`annotations` 工具的 `list` 返回 `{text, images}`，`render` 把 `images` 输出为 `{type:'image', attachment}` 块（与 `office_render` 同形），因此 agent 能直接看到区域裁图。装配逻辑：批注里的 `crop`（data URL）解码为字节 → `attachments.saveImages()` → 附件引用；最多最近 8 张、单张 ≤400 KB，附件服务缺失时静默降级，文本里仍带坐标。

自检路由 `GET /doc-annotation/tool-check` 复用同一段装配逻辑并回报结果，实测：

```json
{"textLength":113,"textHead":"- [sent] .tmp/fmt/probe.docx:page 1 an_62baf20c…","imageCount":1,"firstImage":{"mediaType":"image/png","bytes":1536}}
```

## PDF 视图（M2，已实测）

PDF 由插件自己用 **pdf.js** 渲染（`vendor/pdfjs/` 随包发布，Host 路由 `/doc-annotation/vendor/*` 提供，离线可用），每页渲到 canvas，并按 `getTextContent()` 建立可选中文本层。

两种批注方式，实测均可用：

| 方式 | 操作 | 结果 |
|---|---|---|
| 选文字 | 直接拖选页面文字（默认模式，不铺覆盖层） | 气泡显示 `引用：…`，保存后落库带 `quote` |
| 框区域 | 点「框选区域」后拖矩形，再点「退出框选」 | 落库带 `rect`（归一化） |

实测记录（`.tmp/fmt/probe.pdf`，1 页）：

```json
{"page":1,"rect":{"x":0.1914,"y":0.9705,"w":0.4568,"h":0.0295},"quote":"Second line for selection testing.","note":"…"}
{"page":1,"rect":{"x":0.1557,"y":0.2384,"w":0.5223,"h":0.0672},"quote":"","note":"…"}
```

### 矩形必须 fit-inside

`normalizeRect` 原来先定左上角、再按 `1-left` 收缩宽高，于是贴着页底/页右的选区会算出 `height = 0` 而被拒绝（实测 `y: 1, h: 0.0295` → HTTP 400）。现在改为**先定宽高、再把左上角压回页内**：

```js
const width = Math.min(w, 1)
const height = Math.min(h, 1)
const left = Math.min(Math.max(x, 0), 1 - width)
const top = Math.min(Math.max(y, 0), 1 - height)
```

客户端同样如此，并在宽高退化为 0 时退回整页矩形 `{0,0,1,1}`，避免纯文本选区（只有一行高）保存失败。

### 已知缺口

- PDF 的区域批注暂未生成 `crop`（Office 那条链路有）；文字选区本身已带 `quote`，位置由 `page + rect` 表达。
- 大 PDF 首屏只渲染当前页，翻页按需加载。

## Word 文字模式（M3，已实测）

Office 文档有两种视图，用页签工具条的 `● 页面 / ○ 文字` 切换：

- **页面**：页图 + 区域框选（M1 那套）
- **文字**：Host 提取纯文本，用现有 Markdown 渲染器展示，于是**选字批注复用文本锚点**（字符区间 + 行号）

提取走 `GET /doc-annotation/text?path=`：

| 格式 | 做法 |
|---|---|
| `.docx` | 自带 ZIP 读取（中央目录 + `inflateRaw`）→ `word/document.xml` → 按 `<w:t>`/`<w:tab>`/`<w:br>` 抽段落并解实体 |
| `.odt` | `content.xml` 去标签 |
| `.doc/.ppt/.xls` | `officeKit.convertTo({format:'txt'})` |

实测（`.tmp/fmt/probe.docx`）：

```json
{"kind":"text","start":15,"end":34,"line":3,
 "quote":"一段：用于验证 Word 渲染与提取。","note":"…"}
```

### 两个必须记住的坑

1. **选区必须针对提取文本**：视图显示的是 `extracted.text`，但 `AnnotatedView` 的 `source` 原本取 DocPane 传来的原始字节解码结果（docx 二进制当 UTF-8 读，全是乱码），于是 `quote` 落库成 `"\u0001\u0000…"`。修法是 `source = officeText ?? …`。
2. **effect 的依赖数组是渲染期求值**：`useEffect(..., [isOffice, officeMode, path])` 若引用了声明在后面的 `const`，会抛 `ReferenceError: Cannot access 'isOffice' before initialization`，整块槽位静默崩溃、右侧一片空白且不进错误日志。必须把 effect 放在这些 const 之后。

## 统一视图（0.2 修订，按用户反馈）

用户反馈三点：面板黑底黑字看不清、不能用回车确认、页面/文字两个模式割裂。对应改动：

- **Office 统一走 pdf.js**：Host 新增 `GET /doc-annotation/pdf?path=`，用 `officeKit.convert()` 把 docx/pptx/xlsx 转成 PDF 并缓存（`storage/doc-annotation/pdf/`，上限 40 个），前端一律用 `PdfPane` 渲染。于是 docx 也只有**一个视图**：既能直接选字，也能拖框，`● 页面 / ○ 文字` 切换已移除。
- **气泡跟随主题**：两处气泡从写死的深色 `rgba(24,24,27,0.94)` 改为 `C.panel` / `C.text` / `C.border`，浅色主题下不再黑底黑字。
- **回车保存**：气泡的 textarea 增加 `onKeyDown`，`Enter` 保存、`Shift+Enter` 换行，与 Markdown 批注面板一致。
- **点击已有框可编辑**：`PdfPane` 页面容器加了命中测试，点击落在某条批注的 `rect` 内即打开该批注面板。

实测：`/doc-annotation/pdf?path=.tmp/fmt/probe.docx` → 200，35607 字节，magic `%PDF`；视图里 docx 正常显示为 PDF 页面，已有批注按 `rect` 画红框，选字后气泡为浅色且可读。

## 交互收口（2026-12-10，实测）

统一交互：**页面上选字即批注，空白处拖动即框选**，没有模式按钮。

拖动与选区的判定：

- `pointerdown` 记录起点（`dragRef = {ox, oy}`）
- `pointerup` 用事件坐标与起点求差得到矩形，**不依赖 `pointermove`**（指针捕获下 move 不保证送达）
- 有选区且拖动幅度 < 3% → 文字批注；否则 → 区域批注
- 气泡与页面共用容器，气泡内的 `pointerdown` / `click` 直接 `return`，否则会被当成「0 尺寸拖动」或「点击空白」而清掉草稿

批注输入框位于面板底部（`position: sticky`），始终可见，`autoFocus` + `Enter` 保存 / `Shift+Enter` 换行。

实测（`probe.docx`）：

```
pointerup page 1 quote_len 32 w 0.475 h 0.103
save called draft yes dragging no note_len 4
annotations.json → {kind:'region', rect:{0.1083,0.2100,0.4748,0.1027}, note:'note', status:'draft'}
```

投递：`agent/pre-step` 把批注块**追加到用户那条消息的 content 末尾**（不再新增一条消息），界面显示为「（随上一条消息一起提交的 N 条批注）」。

存储：`readStore` / `writeStore` 现在保留 `meta`，投递记录（`meta.deliveries`）不再被覆盖清空。

## 交互实测结论（2026-12-10 收口）

页面为三段 flex 布局：工具条 / 页面区（`flex:1` + `overflow:auto`）/ 批注输入区（`flex:0 0 auto`）。输入区是固定尾部行，不是 sticky——sticky 在没有滚动参照的容器里会被排到可视区之外。

两条判定规则与两个必踩的坑：

- **有选区即文字批注**，尺寸不参与判断；起手在空白处时先 `removeAllRanges()`，再进入框选
- **`pointerup` 之后紧跟的 `click` 必须被消费**（`ignoreClick.current = true`），否则它会把刚建立的草稿清成 null——表现为“日志里有 `draft set`，却没有 `render draft`”

以 `probe.docx` 实测（落库为 `kind:'region'` 并携带 quote，与 PDF 一致）：

```
选区 → 底部输入框（autoFocus）→ 打字 → Enter
count 7 → 8
{kind:'region', quote:'Format probe第一段：用于验证 Wor…', note:'okok', status:'draft'}
```

清理全部临时诊断日志后复测仍成立（count 8 → 9）。

## 文本层坐标（2026-12-10 实测定案）

三个真实缺陷，逐个被日志/红色对齐层证实：

1. **二次翻转**：`viewport.transform` 已把 PDF 坐标映射成自上而下，代码又做 `viewport.height - y`，把每个 span 推到页面 80% 处（实测 `y=0.80`，文字实际在 11%）。正解：`top = y - fontSize`。
2. **宽度二次缩放**：`item.width` 已含字号缩放，再乘 `transform.scale` 得到 3 倍宽（实测 `w=2.99`）。正解：`width = item.width × viewport.scale`。
3. **指针捕获吞掉文字选择**：`pointerdown` 里无条件 `setPointerCapture` 会抑制浏览器原生拖选，无论坐标多正确都选不中。正解：只在空白处起手（框选）时捕获。

另有两处环境事实：

- 本仓库 vendored 的 `pdf.min.mjs` **不导出 `TextLayer`**，只能自建文本层
- 文本层与 span 需显式 `pointer-events: auto` / `user-select: text`，否则宿主样式下不可命中

实测证据（`probe.docx` 第一行）：

```
sel box {"x":0.1472,"y":0.1175,"w":0.3043,"h":0.0829}
落库 rect {"x":0.1472,"y":0.1175,"w":0.3043,"h":0.0829}
```

坐标与文字位置一致（首行在页高 11.7% 处）。

## 选框只标一行（2026-12-10 收口）

文字批注的框取**选区起点所在行**的矩形，而不是所有行矩形的并集：并集在拖选稍微带过下一行时就会膨胀成两三行高的块。

```js
const first = rects.reduce((best, rect) => (rect.top < best.top ? rect : best), rects[0])
box = { x: first.left, y: first.top, w: first.width, h: first.height }
```

实测（`probe.docx` 首行，`Format probe`）：

```
rect {x:0.1472, y:0.1175, w:0.1381, h:0.0234}
```

`h=0.0234` 正好是一行的高度（约页高的 2.3%），框只覆盖被选中的那一行。

## 格式覆盖（2026-12-10 实测）

| 格式 | 路由 | 实测 |
|---|---|---|
| docx / odt | `/text`（自带 ZIP 解析） | 200 |
| pptx / xlsx / doc / ppt / xls | `/pdf`（officeKit 转 PDF，前端 pdf.js） | 200，`%PDF` |
| pdf | `/file`（pdf.js） | 200 |
| txt / csv / md / 代码 | `/text`（直接 UTF-8 读取） | 200 |
| png / jpg / jpeg / webp / gif / bmp | `/file` + 客户端 `ImagePane`（只能框选） | 200 |

修复记录：

- `extractDocumentText` 曾把 txt/csv 也交给 officeKit，报 `Unsupported conversion: txt → txt`（500）；现按 UTF-8 直读
- 图片此前被当作文本解码；现 `formatOf` 增加 `image`，客户端用 `ImagePane` 只做区域框选

## 多页与定位

- 批注的 `page` 字段按页存储（实测第 2、3 页各存一条，读回 `page 2` / `page 3`）
- 页面视图原只渲染已加载页（初始仅第 1 页），因此第 2/3 页的框不显示；现按“最远批注页”自动加载：
  `setPages(...Array.from({length: farthest}))`

## 引用/批注浮动条（2026-12-10 收口）

Word/PDF/图片与 Markdown 复用同一个浮层（`position: fixed`，由选区或框的矩形定位），三个动作：

- **引用**：把块插入输入框。文字为原句，区域为 `> 区域引用：第 N 页 x …% y …% w …% h …%`
- **批注**：收起浮条，改在面板底部展开输入框
- **点空白**：清草稿（框线消失）、关面板、收浮条

三个必须注意的时序/边界：

1. 区域没有 DOM 选区，`selectionchange` 的清理会立刻收掉浮条 → 清理时对 `kind: 'page' | 'region'` 保持不动
2. 父级的 `setPopover` 不能写在子组件 `setDraft` 的 updater 里（updater 必须纯），否则浮条不出现
3. 框选后要**保留 draft**（画虚线框）但 `composing=false`，输入框条件为 `composing && draft && !draft.dragging`

图片（`ImagePane`）同样支持：只能框选，浮条贴在框右下角（容器 rect + 框相对位置）。

### 收起浮条的三层保障（2026-12-10）

1. `ignoreClick` 只在拖拽后的尾随 click 上生效，**400ms 后自动释放**——原实现只在被消费时清零，一次落空就会永久吞掉后续点击
2. 页面/图片内部的空白点击 → `onDismissStrip()` + 清草稿 + 关面板
3. `document` 捕获阶段监听 `pointerdown`：不在 `[data-annotation-bubble]`（浮条与输入框）也不在 `[data-annotation-page]`（页面/图片）上的按下，一律 `setPopover(null)`

## 2026-12-10 22:2x 交互收口（按实测逐条修复）

这一轮全部由日志/截图确认后修复，不再是并行改多处：

1. **文字选不中**：已保存的批注框（`position:absolute` 覆盖在文字层上）没有 `pointer-events:none`，`elementFromPoint` 命中框而不是文字 span，按下被判成“空白拖动”并 `preventDefault()`，于是无法选中。改为 `pointerEvents:'none'` 后文字可选中。
2. **选中后不出浮条 / 点框无反应**：`PdfPane` 里 `ignoreClick` 的声明被我误删，`pointerup` 与 `onClick` 一进入就抛 `ReferenceError`。补回声明后两条链路同时恢复。
3. **框选后输入框自动弹出**：输入框渲染条件缺 `composing` 门控，只要有草稿就出现。改为 `composing && draft && !draft.dragging`，`registerCompose` 时才置 `composing=true`。
4. **框选只出现虚线框、浮条闪没**：区域分支在 `onSelectRegion()` 之后直接 `return`，没有设置尾随 click 的守卫，导致拖完那次 `click` 被页面当作空白点击收起浮条。
5. **区域批注保存报 `quote must be a non-empty string`**：浮条只把 `kind==='page'` 送到页面输入框，`region` 落到 md 的 compose 面板，载荷缺 `kind/page/rect`，服务端按文字批注校验。改为 `page | region` 都走页面视图输入框。
6. **图片点空白不收条**：图片元素只覆盖自身像素，周围画布空白没有处理器；且 `frameAt` 在 `pointerdown` 就刷新，尾随 click 永远被吞。改为“仅在真正出框时记录时间戳”，并给图片面板根节点加收条（排除图片内与浮条内）。
7. **在文字上无法框选**：从文字起手拖动默认选中文字；新增 `Alt` 强制框选（`!event.altKey` 才判定为文字拖动）。

守卫统一用时间戳（`frameAt`），不再用布尔量 + `setTimeout` 复位，避免“一次落空后永久吞点击”。

### 图片点空白收条（2026-12-10 实测确认）

`ImagePane` 的 `boxRef` 只在 `pointermove` 里更新，按下时没有清空。于是单击空白时 `pointerup` 读到的是**上一次拖框留下的矩形**，被当成新框，浮条因此不会消失——表现为“点空白不消失”。

修复：`onPointerDown` 里 `boxRef.current = null`，单击必然走“几何过小 → 收条”分支。

验证方式（可复现）：把窗口最大化，用带 DPI 感知的截图（`SetProcessDPIAware` + `CopyFromScreen`，否则只能截到 1440×900 的缩略区域，看不到右栏）：
1. 在图片上拖框 → 出现虚线框 + 「引用 / 批注」
2. 点图片内部空白 → 框与浮条一起消失
3. 再拖一次 → 正常出条，再点 → 再次消失

## 表格与公式（2026-12-10，最终做法）

- **csv / tsv**：`parseDelimited` + `renderDelimited` 渲染为表格；单元格带 `data-s`/`data-e`，选中仍可批注。
- **Markdown 公式**：`inlineWithMath` 支持 `$…$`、`$$…$$`、`\(…\)`、`\[…\]`；`mathNode` 输出 MathML（frac/sqrt/上下标/希腊字母/常见算子/`\begin{aligned}`）。
- **Word / PDF**：保持页面视图（pdf.js 画布）。文档里的公式是页面渲染结果——Word 的 OMML 经 Office 转换后成为 PDF 里的矢量文字，再由画布描绘。**不**把 Word 转成 Markdown，因为那会丢掉原有版式（已试过并回退）。

- **csv / tsv**：不再按纯文本显示。`parseDelimited` 按分隔符切分并尊重引号，`renderDelimited` 输出 `<table>`（首行作表头）。每个单元格包一层带 `data-s`/`data-e` 的 span，指向原始文件偏移，因此选中单元格仍能出「引用 / 批注」并正确落库。
- **Markdown 公式**：`inlineWithMath` 扫描 `$…$` 与 `$$…$$`，`mathMl` 把 LaTeX 子集转成 MathML（`mfrac`/`msqrt`/`msup`/`msub`/希腊字母/`\sum`/`\int`/`\mathbf` 等）。公式外层同样带 `data-s`/`data-e`，所以跨公式选中不会断。
- **Word / PDF**：公式本来就在页面上，由 pdf.js 渲染成图形，天然"渲染正确"；文字层里的公式字符仍可选中（引文是字符而非排版），也可以用框选把整块公式当作区域批注。

验证（自测，含截图）：pptx 两页（第 2 页框选 → 引用为“第 2 页”）、xlsx 表格、csv 表格选中、md 公式行内/块级 + 跨公式选中出浮条。

## 格式 × 功能矩阵（2026-12-10 实测）

脚本：`.tmp\matrix.mjs`（只走 HTTP 路由，可重复运行）。12 个真实素材全部 PASS。

| 素材 | 打开 | 文本 | PDF 转换 | Markdown | 页数类型 | 文字批注 | 区域批注 | 投递 |
|---|---|---|---|---|---|---|---|---|
| formula.docx | ok | 63 字 | 53 KB | 301 字 | office | ok | ok | ok |
| math.md | ok | 323 字 | — | — | — | ok | ok | ok |
| multi.pdf | ok | n/a | n/a（/file 直出） | — | pdf | ok | ok | ok |
| page1.png | ok | — | — | — | — | ok | ok | ok |
| probe.csv | ok | 27 字 | — | — | — | ok | ok | ok |
| probe.docx | ok | 71 字 | 34 KB | 79 字 | office | ok | ok | ok |
| probe.pdf | ok | n/a | n/a（/file 直出） | — | pdf | ok | ok | ok |
| probe.png | ok | — | — | — | — | ok | ok | ok |
| probe.pptx | ok | n/a① | 35 KB | n/a① | office | ok | ok | ok |
| probe.txt | ok | 56 字 | — | — | — | ok | ok | ok |
| probe.xlsx | ok | n/a① | 18 KB | n/a① | office | ok | ok | ok |
| probe2.docx | ok | 57 字 | 26 KB | 61 字 | office | ok | ok | ok |

① pptx/xlsx 没有 docx 文本抽取与 pandoc 读取路径，客户端对这两种走 PDF 页面视图，因此这两列不适用（路由返回 500 属预期）。

UI 侧另经截图确认：md 公式（行内/块级/跨公式选中出浮条）、csv 表格（表头吸顶、单元格选中出浮条）、pptx 第 2 页框选引用为“第 2 页”、docx/pdf 文字与框选、图片框选与点空白收条。

### 矩阵脚本的自我清理（重要）

`tools/format-matrix.mjs` 会在每个素材上真实保存一条文字批注和一条区域批注，然后**立刻用 `POST /doc-annotation/delete` 删掉**它们，并且**不调用 `/send`**。

原因：`/send` 会把草稿标记为已投递，下一条用户消息就会带上这些测试批注。矩阵首次运行时漏了这一步，导致 72 条测试批注进入了聊天上下文——脚本已修正，运行后 `drafts=0 / matrix=0`。

### 投递：自动插入 + 本次不带（2026-12-10 收口）

批注块**自动**以引用形式进入输入框（`insertQuote(commentBlock(...))`），随用户发出的消息到达模型——插入是默认行为，不需要按钮。dock 只保留一个「本次不带」：它**不是归档**，只是本条消息不发送——批注仍是草稿，已插入的段落从输入框移除，并在本次不再插回。

曾经的第二条路——`POST /doc-annotation/send` → `sessionController.prompt(..., mode:'queue')`——会把批注变成**独立的待发送消息**，用户要点一次箭头才发出。已确认这不是期望行为：同一份批注不应有两种投递形态。路由保留给工具/测试脚本，界面不再调用。

### dock 的开关与勾选列表（2026-12-10）

- **开关**：默认「插入批注」高亮——批注块自动进入输入框，随下一条消息发出；关掉变为「本次不带」，批注**驻留为草稿**（不归档），随时可再打开。
- **列表**：「展开列表 (N)」列出所有驻留批注，逐条勾选；「应用勾选」只插入被勾选的那些，未勾选的从输入框移除、仍留作草稿。
- 「批注视图」入口在**两种状态下都常驻**（此前有批注排队时会被挤掉）。

### dock 最终形态（2026-12-10 收尾）

一行，恒定渲染（永不 `return null`）：

```
☑ 插入批注 | 批注随下一条消息发出 | [▸] | [批注视图入口]
```

- **开关**：勾上 = 批注块插入输入框、随下一条消息发出；取消 = 全部从输入框移除，批注仍是草稿
- **[▸] 箭头**：展开/收起列表（默认收起）；逐条勾选默认全选，「应用勾选」只插入勾中的那些，未勾选的移除并保留为草稿
- **取消顶部勾选 = 本次不带**：批注块从输入框移除、草稿保留；不再有单独的「本次不带」按钮
- 无待发批注时同一行显示 `批注视图` 入口

实现要点：`showPending` 布尔决定附加内容，**没有 early return**；上一版用 `if (pending.length === 0 || hidden) return …` 让整行在有批注时消失，是这次事故的根因。

### dock 交互定稿（2026-12-11）

```
☑ 插入批注   批注随下一条消息发出    ▶    ⧉
▼ 展开后 →
  ☑ 文件 · 第 N 行 · 摘录
```

- **勾选即时生效**：没有「应用勾选」按钮，勾/去勾当场插入或移除对应块
- 顶部勾选 = 全选/全不选（全不选即「本次不带」，草稿保留）
- 箭头为实心 ▶/▼（字号 15、加粗），点击展开/收起，默认收起
- 样式无边框无底色，字号 11，减少视觉重量
- 同一批注只插入一次：输入框已含同一块时跳过（`draft.includes(block)`），避免重启后重复叠加

### 引用块为什么只能追加（2026-12-11 查证）

`@deepseek-ai/dsh-client-ui-conversation` 的 README（安装在
`resources/app.asar/dsh/node_modules/@deepseek-ai/dsh-client-ui-conversation/README.md`）写明：

- `inputActions.insertQuote(text, summary?)`：只在纯文本模式插入一段引用；
- `InputActions.captureInsertion()` + `insertText(text, span)`：整块替换的写入口；
- **没有任何“删除某段草稿”的 API**。

所以插件无法把已插入的引用块撤回。曾经的“自愈”逻辑（发现块不在输入框里就清掉已插入记录）导致每次重启重新插入一份，是重复引用的根因；现已移除。现在同一批注只插入一次，记录持久化在 `localStorage`，用户手动删掉后不会自动补回。

### 一条批注只插一个引用（2026-12-11 定案）

重复引用的真因不是重启，而是**插入点有两处**：

1. 保存批注时 `saveComment` 里 `actions().insertQuote(block)`；
2. dock 的自动插入 effect 又插了一次。

另外，面板的保存按钮与键盘回车可能各触发一次保存，服务端会因此生成两条相同批注。

处置：

- dock **不再插入**任何东西，只负责显示与选择；
- 保存路径只插一次，并用持久化 id 记录兜底；
- 服务端 `saveAnnotation` 对完全相同的草稿（同 kind/start/end/quote/note）返回已有那条并标记 `existing`，客户端遇到 `existing` 不再插入。

验证：UI 里新建一条批注 → 输入框只出现 **1 个** 蓝色引用块（截图核对），dock 一行显示 `☑ 插入批注 批注随下一条消息发出 > 📝`。

### 界面语言（0.2.1）

- 文案表：`client.js` 顶部的 `ZH` / `EN`，取值统一走 `L(zh, en)`；容器文案走 `T.<key>`（每次渲染现算语言）。
- 判定：`prefersChinese()` = `<html lang>` 以 `zh` 开头 → 中文；否则看 `navigator.languages[0]` 首选语言 → 中文；其余英文。
- 实时切换：`MutationObserver` 监听 `<html lang>`，变化时 `emit('*')` 触发重绘。
- 宿主持有的侧栏 tab 标题在打开时缓存，**叉掉重开**才更新（这是实测结论，不是推测）。
- 自检：`tools/i18n-check.mjs`（禁止绕过 `L` 的中文文案）、`tools/language-check.mjs`（判定用例）。

### 默认渲染器（0.2.2）

`ctx.sidebarRightTabs.register` 增加 `patterns`（`*.md`/`*.txt`/`*.csv`/`*.pdf`/`*.docx`…）与 `priority: 'extension'`，因此在侧栏解析器里**扩展名注册优先级最高**：文件链接、工具行、工作区列表点开文件时直接进批注视图；内置预览降级为查看器下拉里的另一个选项。`title(address)` 返回文件名，标签页与内置预览同名。

实测（CDP）：点开 `TASK_OS.md` 后侧栏新标签内 `[data-s]` / `[data-e]` 各 28 个（只有批注视图的渲染器会输出这两个属性；内置预览为 0）。

### 0.2.3：多标签与跨会话的文档地址

- 每个标签用**自己的** `resourceAddress` 加载文档（此前 `DocPane` 读全局 `view.address`，多个标签会显示同一份文件）。
- 只有入口页（无 `resourceAddress`）才回退到全局视图状态；切换会话时清空该全局地址，避免上一个会话的文档残留在新会话。
- 批注视图根节点带 `data-annotation-doc="<路径>"`，可直接核对「标签 ↔ 文件」对应关系。

### 0.2.4：资源地址的真实来源

- 本插件注册的 `sidebar.right.pane.tab` body 收到的是标准 props（含 `useTabInfo`）与自定义回调，**不包含 `resourceAddress`**。
- 文档地址取自 `useTabInfo().tab.contentId`：资源标签为 `dsh-resource://…/path`，入口页为 `sidebar://annotated`。只有前者当作文档地址，后者回退到模块级视图状态。
- 实测两条：`TASK_OS.md` → `data-annotation-doc="yutogpt-bridge/TASK_OS.md"`；`WRITING.md` → `data-annotation-doc="yutogpt-bridge/WRITING.md"`。

### 公式内批注（0.2.14）

公式内的选区保存为「整条公式的 start/end + `prefix` 里记录选中的字形」：范围稳定可重锚，绘制时只包住 `prefix` 对应的字形。正文选区仍然保存精确字符范围，`prefix` 为空。


### 公式字形与出现次序（0.2.17+）

公式内的批注把 `start/end` 锚定整条公式；`prefix` 记录选中的字形文本（可含空格/零宽字符，绘制时过滤），`suffix` 记录该字形序列在公式内的第几次出现（0 起）。绘制时按 `suffix` 取匹配，因此 `K_k` 出现两次时可以精确高亮你选中的那一次。`0.2.18` 起「引用」插入选中字形/可见文字，而不是整条公式或 Markdown 源码。
