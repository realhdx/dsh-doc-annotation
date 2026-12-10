# Installation

[简体中文](INSTALL.md) · **English**

Two paths, pick one. **Either way, restart DeepSeek Harness (DSH) afterwards.**

---

## 1. Install it yourself

### Fetch and verify

Download `dsh-doc-annotation-0.1.0.zip` and its `.sha256` from [Releases](https://github.com/realhdx/dsh-doc-annotation/releases), then:

```powershell
Get-FileHash .\dsh-doc-annotation-0.1.0.zip -Algorithm SHA256   # compare with the .sha256 file
```

Unpack somewhere stable (not a temp directory):

```powershell
$parent = Join-Path $env:USERPROFILE '.dsh\plugins'
New-Item -ItemType Directory -Force $parent | Out-Null
Expand-Archive .\dsh-doc-annotation-0.1.0.zip -DestinationPath $parent -Force
Test-Path (Join-Path $parent 'dsh-doc-annotation\package.json')      # True
```

### Wire the profile

Back up `<profile>\package.json` first, then edit it (**UTF-8 without BOM**):

```json
{
  "dependencies": { "dsh-doc-annotation": "link:C:/Users/<you>/.dsh/plugins/dsh-doc-annotation" },
  "dsh": { "profile": { "bundles": [ "...existing bundles...", "dsh-doc-annotation" ] } }
}
```

> Use forward slashes in the `link:` path, and make the bundle id match `package.json`'s `name`.
> Do **not** write the file with PowerShell 5.1's `Set-Content -Encoding utf8` — it adds a BOM and DSH fails at start-up with `Unexpected token ''`. Use `[System.IO.File]::WriteAllText($p, $text, (New-Object System.Text.UTF8Encoding($false)))`.

### Make it resolvable

```cmd
mkdir "%USERPROFILE%\.dsh\profiles\desktop\node_modules" 2>nul
mklink /J "%USERPROFILE%\.dsh\profiles\desktop\node_modules\dsh-doc-annotation" "%USERPROFILE%\.dsh\plugins\dsh-doc-annotation"
```

### Restart and verify

Close DeepSeek Harness and start it again. Then:

```powershell
Invoke-WebRequest 'http://127.0.0.1:<port>/doc-annotation/all' -UseBasicParsing   # 200 + settings
node <plugin>\tools\parse-smoke.mjs                                              # parse-smoke: PASS
```

In the UI: a 「批注视图」 button sits permanently above the composer → it opens the annotated view → selecting text shows the quote/comment popover → the agent sees the `annotations` tool.

---

## 2. Hand it to an AI

Send this to an agent that can operate the target machine:

```text
Download the latest dsh-doc-annotation release from https://github.com/realhdx/dsh-doc-annotation/releases
and follow docs/AI-DEPLOY.md inside the package to install it into the target DSH profile, restart DSH,
and verify both the HTTP route and the UI. Report what you checked.
```

It follows [docs/AI-DEPLOY.md](docs/AI-DEPLOY.md): verify the ZIP hash, unpack, edit the profile without a BOM, create the junction, restart, then prove both layers.

---

## Uninstall

1. Remove `dsh-doc-annotation` from `dependencies` and `dsh.profile.bundles`.
2. Delete `<profile>\node_modules\dsh-doc-annotation` (the junction, not its target).
3. Optionally delete `<profile>\storage\doc-annotation` (this deletes your annotations).
4. Restart DSH.

## Troubleshooting

| Symptom | Cause | Fix |
| --- | --- | --- |
| DSH fails to start with `Unexpected token ''` | the profile `package.json` has a BOM | rewrite it as UTF-8 without BOM |
| No comment icon in the toolbar | client bundle not loaded | check the bundle id in `dsh.profile.bundles`, restart |
| `GET /doc-annotation/all` returns 404 | host module not loaded | reinstall the bundle, restart |
| Annotations listed but no highlight | the file changed (anchors moved) or you are in the built-in preview | open the annotated view; re-annotate edited text |
| Code changes have no effect | client code loads at start-up only | restart DSH |


