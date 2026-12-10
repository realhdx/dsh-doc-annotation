# Installation

[简体中文](INSTALL.md) · **English**

Two paths, pick one; **installation finishes with a restart of DeepSeek Harness (DSH)**.

## 1. Install it yourself

**Fetch and verify**

Download `dsh-doc-annotation-0.1.1.zip` and its `.sha256` from [Releases](https://github.com/realhdx/dsh-doc-annotation/releases):

```powershell
Get-FileHash .\dsh-doc-annotation-0.1.1.zip -Algorithm SHA256   # compare with the .sha256 file
```

**Unpack somewhere stable**

```powershell
$parent = Join-Path $env:USERPROFILE '.dsh\plugins'
New-Item -ItemType Directory -Force $parent | Out-Null
Expand-Archive .\dsh-doc-annotation-0.1.1.zip -DestinationPath $parent -Force
Test-Path (Join-Path $parent 'dsh-doc-annotation\package.json')      # True
```

**Wire the profile**

With `<profile>` = `%USERPROFILE%\.dsh\profiles\<name>`, back up its `package.json` and set:

```json
{
  "dependencies": { "dsh-doc-annotation": "link:C:/Users/<you>/.dsh/plugins/dsh-doc-annotation" },
  "dsh": { "profile": { "bundles": [ "...existing bundles...", "dsh-doc-annotation" ] } }
}
```

Use forward slashes in `link:`; the bundle id must match `package.json`'s `name`.
**Do not** write this file with PowerShell 5.1's `Set-Content -Encoding utf8`, which adds a BOM and makes DSH fail at start-up with `Unexpected token ''`. Use:

```powershell
[System.IO.File]::WriteAllText($p, $text, (New-Object System.Text.UTF8Encoding($false)))
```

**Link it into the profile**

```cmd
mkdir "%USERPROFILE%\.dsh\profiles\desktop\node_modules" 2>nul
mklink /J "%USERPROFILE%\.dsh\profiles\desktop\node_modules\dsh-doc-annotation" "%USERPROFILE%\.dsh\plugins\dsh-doc-annotation"
```

If the profile runs `pnpm install`, it rebuilds this link from the `link:` dependency; that is equivalent.

**Restart and verify**

```powershell
# port from the app URL
Invoke-WebRequest 'http://127.0.0.1:<port>/doc-annotation/all' -UseBasicParsing   # 200 with settings
node <plugin>\tools\parse-smoke.mjs                                             # parse-smoke: PASS
```

In the UI: a document-and-pen icon above the composer opens the annotated view; selecting text shows the quote/comment popover; the agent sees the `annotations` tool.

## 2. Hand it to an AI

```text
Download the latest dsh-doc-annotation release from https://github.com/realhdx/dsh-doc-annotation/releases
and follow docs/AI-DEPLOY.md inside the package to install it into the target DSH profile, restart DSH,
and verify both the HTTP route and the UI. Report what you checked.
```

## Uninstall

Remove `dsh-doc-annotation` from `dependencies` and `dsh.profile.bundles`, delete `<profile>\node_modules\dsh-doc-annotation` (the junction, not its target), optionally delete `<profile>\storage\doc-annotation` (this deletes your annotations), restart DSH.

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| Start-up fails with `Unexpected token ''` | the profile `package.json` has a BOM; rewrite it as in step 3 |
| No comment icon | check the bundle id in `dsh.profile.bundles`, restart DSH |
| `GET /doc-annotation/all` returns 404 | host module not loaded; reinstall and restart |
| Annotations listed but no highlight | the file changed (anchors moved) or you are in the built-in preview; open the annotated view |

