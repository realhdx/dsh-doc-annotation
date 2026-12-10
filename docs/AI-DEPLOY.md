# AI deploy guide

Machine-oriented steps for an agent asked to install `dsh-doc-annotation` into a DeepSeek Harness (DSH) profile. Follow them in order, verify after each stage, and report the evidence (commands and their output), not just "done".

## 0. Preconditions you must check

```powershell
# DSH installed?
Test-Path "$env:LOCALAPPDATA\Programs\DeepSeek Harness\DeepSeek Harness.exe"
# profile present?
Test-Path "$env:USERPROFILE\.dsh\profiles\desktop\package.json"
```

The release was verified against DSH `0.2.2-rc.5`; read the version from
`$env:LOCALAPPDATA\Programs\DeepSeek Harness\resources\app.asar\dsh\package.json`.

## 1. Fetch and verify the release

```powershell
$zip = "$env:TEMP\dsh-doc-annotation.zip"
Invoke-WebRequest 'https://github.com/realhdx/dsh-doc-annotation/releases/latest/download/dsh-doc-annotation-0.1.0.zip' -OutFile $zip -UseBasicParsing
$side = "$env:TEMP\dsh-doc-annotation.zip.sha256"
Invoke-WebRequest 'https://github.com/realhdx/dsh-doc-annotation/releases/latest/download/dsh-doc-annotation-0.1.0.zip.sha256' -OutFile $side -UseBasicParsing
(Get-FileHash $zip -Algorithm SHA256).Hash.ToLower() -eq (Get-Content $side -Raw).Trim().ToLower()   # must be True
```

If the hash does not match, stop and report — do not install.

## 2. Unpack to a stable path

```powershell
$plugin = Join-Path $env:USERPROFILE '.dsh\plugins\dsh-doc-annotation'
New-Item -ItemType Directory -Force (Split-Path $plugin) | Out-Null
if (Test-Path $plugin) { Remove-Item $plugin -Recurse -Force }
Expand-Archive $zip -DestinationPath (Split-Path $plugin) -Force
# ZIP contains a top-level dsh-doc-annotation/ folder; move it into place if Expand-Archive nested it
(Get-Content (Join-Path $plugin 'package.json') -Raw | ConvertFrom-Json).name   # must be dsh-doc-annotation
```

## 3. Wire the profile (UTF-8 **without BOM**)

```powershell
$profileDir = Join-Path $env:USERPROFILE '.dsh\profiles\desktop'
$pkg = Join-Path $profileDir 'package.json'
Copy-Item $pkg "$pkg.bak-$(Get-Date -Format yyyyMMdd-HHmmss)" -Force
$json = Get-Content $pkg -Raw | ConvertFrom-Json
$json.dependencies | Add-Member -NotePropertyName 'dsh-doc-annotation' -NotePropertyValue ("link:" + ($plugin -replace '\\','/')) -Force
if (-not ($json.dsh.profile.bundles -contains 'dsh-doc-annotation')) {
  $json.dsh.profile.bundles = @($json.dsh.profile.bundles) + 'dsh-doc-annotation'
}
$text = $json | ConvertTo-Json -Depth 10
[System.IO.File]::WriteAllText($pkg, $text, (New-Object System.Text.UTF8Encoding($false)))
```

**Never** write this file with `Set-Content -Encoding utf8` under Windows PowerShell 5.1: it emits a BOM and DSH then refuses to start with `Unexpected token ''`.

## 4. Make it resolvable from the profile

```powershell
$nm = Join-Path $profileDir 'node_modules'
New-Item -ItemType Directory -Force $nm | Out-Null
$link = Join-Path $nm 'dsh-doc-annotation'
if (Test-Path $link) { Remove-Item $link -Recurse -Force }
cmd /c mklink /J "$link" "$plugin" | Out-Null
(Get-Item $link).LinkType      # Junction
```

## 5. Restart DSH

The client module is loaded only at start-up, so the app must be closed and started again. If the user is present, ask them to restart it; otherwise start it in their interactive session (a plain child process launched from a remote shell usually dies with the shell — a scheduled task with `/it`, or the user's own shortcut, is what works).

## 6. Verify — both layers

**Host layer** (proves the host module, routes and tool are live):

```powershell
# port: read it from the app URL or from netstat for the DSH processes
$port = <port>
(Invoke-WebRequest "http://127.0.0.1:$port/doc-annotation/all" -UseBasicParsing).StatusCode      # 200
(Invoke-WebRequest "http://127.0.0.1:$port/doc-annotation/all" -UseBasicParsing).Content         # has version/settings{attachMode}
node "$plugin\tools\parse-smoke.mjs"                                                              # parse-smoke: PASS
```

**Client layer** (must be seen, not inferred):

1. open a Markdown preview in the right sidebar;
2. a comment icon appears in the preview toolbar;
3. clicking it opens the annotated view tab;
4. selecting text shows the quote/comment popover below the selection;
5. the agent side lists the `annotations` tool.

## 7. Report

State explicitly: ZIP hash matched (value), profile path, plugin path, junction type, DSH version, host probe result, and which of the five client checks you actually observed. If the app could not be restarted in an interactive session, say so — the client layer must then be confirmed by the user.

## Uninstall

Remove the dependency and the bundle id, delete the junction (not its target), restart DSH, and optionally delete `<profile>\storage\doc-annotation`.

