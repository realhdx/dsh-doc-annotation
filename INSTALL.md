# 安装手册

**简体中文** · [English](INSTALL.en.md)

两条路，任选其一；**安装完成后需要重启 DeepSeek Harness（DSH）**。

## 一、自己装

**1. 取包并核验**

从 [Releases](https://github.com/realhdx/dsh-doc-annotation/releases) 下载 `dsh-doc-annotation-0.1.1.zip` 与同名 `.sha256`：

```powershell
Get-FileHash .\dsh-doc-annotation-0.1.1.zip -Algorithm SHA256   # 与 .sha256 逐字符比对
```

**2. 解压到稳定位置**

```powershell
$parent = Join-Path $env:USERPROFILE '.dsh\plugins'
New-Item -ItemType Directory -Force $parent | Out-Null
Expand-Archive .\dsh-doc-annotation-0.1.1.zip -DestinationPath $parent -Force
Test-Path (Join-Path $parent 'dsh-doc-annotation\package.json')      # True
```

**3. 接进 profile**

设 `<profile>` 为 `%USERPROFILE%\.dsh\profiles\<name>`，先备份其 `package.json`，再改成：

```json
{
  "dependencies": { "dsh-doc-annotation": "link:C:/Users/<you>/.dsh/plugins/dsh-doc-annotation" },
  "dsh": { "profile": { "bundles": [ "...原有 bundles...", "dsh-doc-annotation" ] } }
}
```

`link:` 用正斜杠；bundles 里的 id 与 `package.json` 的 `name` 一致。
**不要用 PowerShell 5.1 的 `Set-Content -Encoding utf8`** 写这个文件，它会加 BOM，DSH 启动会报 `Unexpected token ''`。需要改时用：

```powershell
[System.IO.File]::WriteAllText($p, $text, (New-Object System.Text.UTF8Encoding($false)))
```

**4. 建链接**

```cmd
mkdir "%USERPROFILE%\.dsh\profiles\desktop\node_modules" 2>nul
mklink /J "%USERPROFILE%\.dsh\profiles\desktop\node_modules\dsh-doc-annotation" "%USERPROFILE%\.dsh\plugins\dsh-doc-annotation"
```

profile 若会跑 `pnpm install`，它会依据 `link:` 依赖自动重建这个链接，等价。

**5. 重启并核验**

```powershell
# 端口取应用 URL 里的值
Invoke-WebRequest 'http://127.0.0.1:<port>/doc-annotation/all' -UseBasicParsing   # 200，含 settings
node <插件目录>\tools\parse-smoke.mjs                                            # parse-smoke: PASS
```

界面：输入框上方出现**文稿 + 笔**图标，点开即批注视图；选中文字弹出「引用 / 批注」；agent 侧可见 `annotations` 工具。

## 二、交给 AI

```text
请从 https://github.com/realhdx/dsh-doc-annotation/releases 下载最新的 dsh-doc-annotation 发行包，
按包内 docs/AI-DEPLOY.md 在目标电脑的 DSH 上用起来：装进指定 profile、重启 DSH、
用 HTTP 路由和界面两项核验，把结果告诉我。
```

## 卸载

从 `dependencies` 与 `dsh.profile.bundles` 删掉 `dsh-doc-annotation`，删除 `<profile>\node_modules\dsh-doc-annotation`（junction，不会删到源目录），可选删 `<profile>\storage\doc-annotation`（会丢批注），重启 DSH。

## 排查

| 现象 | 处理 |
| --- | --- |
| 启动报 `Unexpected token ''` | profile 的 `package.json` 带 BOM，按上面第 3 步重写 |
| 没有批注图标 | 确认 bundles 里有 `dsh-doc-annotation`，重启 DSH |
| `GET /doc-annotation/all` 404 | host 模块没加载，重装后重启 |
| 列表有批注但正文不高亮 | 文件被改过（锚点偏移），或你在内置预览里；打开批注视图 |

