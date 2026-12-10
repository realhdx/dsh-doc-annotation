# 安装手册

**简体中文** · [English](INSTALL.en.md)

两种路径，任选其一；**装完都要重启 DSH**。

---

## 一、自己安装

### 1. 取包

从 [Releases](https://github.com/realhdx/dsh-doc-annotation/releases) 下载 `dsh-doc-annotation-0.1.0.zip` 与同名 `.sha256`，先核验：

```powershell
Get-FileHash .\dsh-doc-annotation-0.1.0.zip -Algorithm SHA256
# 与 .sha256 文件里的值逐字符比对
```

解压到稳定位置（不要放在临时目录），例如：

```powershell
$dst = Join-Path $env:USERPROFILE '.dsh\plugins\dsh-doc-annotation'
New-Item -ItemType Directory -Force (Split-Path $dst) | Out-Null
Expand-Archive .\dsh-doc-annotation-0.1.0.zip -DestinationPath (Split-Path $dst) -Force
# 解压后应存在 $dst\package.json，且 name 为 dsh-doc-annotation
```

### 2. 接进 profile

设 `<profile>` 为要装的 profile 目录，例如 `%USERPROFILE%\.dsh\profiles\desktop`。

**先备份** `package.json`，然后用编辑器（注意保存为 **UTF-8 无 BOM**）改成：

```json
{
  "dependencies": {
    "dsh-doc-annotation": "link:C:/Users/<you>/.dsh/plugins/dsh-doc-annotation"
  },
  "dsh": {
    "profile": {
      "bundles": [ "...原有 bundles...", "dsh-doc-annotation" ]
    }
  }
}
```

> 关键点：`link:` 后面用**正斜杠**；`bundles` 里加的 id 必须与 `package.json` 的 `name` 一致。
> **不要用 PowerShell 5.1 的 `Set-Content -Encoding utf8`**——它会写入 BOM，DSH 启动会报 `Unexpected token ''`。需要改文件时用 `[System.IO.File]::WriteAllText($p, $text, (New-Object System.Text.UTF8Encoding($false)))`。

### 3. 让 profile 能解析到它

```cmd
mkdir "%USERPROFILE%\.dsh\profiles\desktop\node_modules" 2>nul
mklink /J "%USERPROFILE%\.dsh\profiles\desktop\node_modules\dsh-doc-annotation" "%USERPROFILE%\.dsh\plugins\dsh-doc-annotation"
```

（如果你的 DSH 会为 profile 跑 `pnpm install`，它会依据 `link:` 依赖自动重建这个链接，等价。）

### 4. 重启 DSH

关掉 DeepSeek Harness 再启动。打开任一 Markdown 预览，工具栏右侧应出现批注图标。

### 5. 核验
```powershell
# 端口从应用 URL 或启动输出里取，形如 http://127.0.0.1:<port>
Invoke-WebRequest 'http://127.0.0.1:<port>/doc-annotation/all' -UseBasicParsing
# 期望 200，body 含 {"version":1,"files":{...},"settings":{"attachMode":"context",...}}

node <插件目录>\tools\parse-smoke.mjs      # 期望 parse-smoke: PASS
```

界面上：预览工具栏出现批注图标 → 点开进入批注视图 → 选中文字出现「引用 / 批注」→ agent 侧能看到 `annotations` 工具。

### 进入批注视图

0.1.0 的入口有两个：

1. 右侧栏标签条右侧的「+」→ `开始` 页里的「批注视图」条目（若显示）；
2. 会话中已有批注时，输入框上方的 dock 会自动打开批注视图页签。

**已知缺陷**：Markdown 预览工具栏里的批注图标在 0.2.2-rc.5 上未渲染，因此从预览一键进入的入口缺失，计划在 0.1.1 补齐。在补齐之前，可先在与 agent 的对话中让它创建一条批注（或使用已有批注），由 dock 自动打开页签。

---

## 二、交给 AI 安装

把下面这段发给能操作目标电脑的 agent：

```text
请从 https://github.com/realhdx/dsh-doc-annotation/releases 下载最新的 dsh-doc-annotation 发行包，
按包内 docs/AI-DEPLOY.md 在目标电脑的 DSH 上用起来：装进指定 profile、重启 DSH、
用 HTTP 路由和界面两项核验，把结果告诉我。
```

它会按 [docs/AI-DEPLOY.md](docs/AI-DEPLOY.md) 执行：核验 ZIP 哈希 → 解压到稳定路径 → 改 profile（UTF-8 无 BOM）→ 建 junction → 重启 → 用 HTTP 与界面两项自证。

---

## 卸载

1. 从 `dependencies` 与 `dsh.profile.bundles` 里删掉 `dsh-doc-annotation`；
2. 删除 `<profile>\node_modules\dsh-doc-annotation`（那是 junction，不会删到源目录）；
3. 可选：删除 `<profile>\storage\doc-annotation`（会一起删掉批注数据）；
4. 重启 DSH。

## 排查

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| DSH 启动失败，报 `Unexpected token ''` | profile 的 `package.json` 带 BOM | 用 UTF-8 无 BOM 重写该文件 |
| 工具栏没有批注图标 | 客户端模块没加载 | 确认 `bundles` 里有 `dsh-doc-annotation`，重启 DSH |
| `GET /doc-annotation/all` 404 | host 模块没加载 | 重装 bundle，重启 |
| 列表有批注但正文没高亮 | 文件被改过（锚点偏移）或你在内置预览里 | 打开批注视图；改过的文件需要重新批注 |
| 改了代码界面没变 | 客户端代码只在启动时加载 | 重启 DSH |
