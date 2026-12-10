<#
Restart DeepSeek Harness from inside DSH, without dying with it.

DSH runs this script as a child process, so stopping the app kills anything it
started directly. The launch therefore goes through `tools/restart-worker.ps1`,
spawned with WMI so it becomes a root process that survives the app's death.

  pwsh -File tools/restart-and-wake.ps1 [-Session <id>] [-Prompt "..."] [-DebugPort 9222]

The marker `<profile>/storage/doc-annotation/.resume.json` makes the plugin
queue the prompt back into the session a few seconds after start-up.

Exit codes: 0 = worker spawned (the app is about to close); 1 = spawn failed.
#>
param(
    [string]$Session = '',
    [string]$Prompt = '继续 dsh-doc-annotation 0.2 的任务：读设计稿与 docs/DETAIL.md 的最新状态，检查 Host 路由与客户端进度，然后接着做。',
    [string]$Profile = 'desktop',
    [int]$DebugPort = 0,
    [int]$GraceSeconds = 3,
    # Empty = the worker auto-detects the install directory.
    [string]$InstallDir = ''
)

$ErrorActionPreference = 'Stop'

$here = Split-Path -Parent $PSScriptRoot
$worker = Join-Path $PSScriptRoot 'restart-worker.ps1'
if (-not (Test-Path $worker)) { throw "worker missing: $worker" }

$storeDir = Join-Path $env:USERPROFILE ".dsh\profiles\$Profile\storage\doc-annotation"
New-Item -ItemType Directory -Force $storeDir | Out-Null
$marker = Join-Path $storeDir '.resume.json'
$resultFile = Join-Path $storeDir '.restart-result.json'

if ($Session -ne '') {
    $payload = @{ sessionId = $Session; prompt = $Prompt; at = (Get-Date).ToString('o') } | ConvertTo-Json
    [System.IO.File]::WriteAllText($marker, $payload, (New-Object System.Text.UTF8Encoding($false)))
    "marker: $marker"
} else {
    Remove-Item $marker -Force -ErrorAction SilentlyContinue
    'no resume marker (restart only)'
}

$arguments = @(
    '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', "`"$worker`"",
    '-ResultFile', "`"$resultFile`"",
    '-WaitSeconds', '120',
    '-GraceSeconds', "$GraceSeconds"
)
if ($DebugPort -gt 0) { $arguments += @('-DebugPort', "$DebugPort") }
if ($InstallDir -ne '') { $arguments += @('-InstallDir', "$InstallDir") }

$pwshPath = (Get-Command pwsh -ErrorAction Stop).Source
$launcher = Join-Path $storeDir 'restart-worker.cmd'
$workerArgs = @(
    '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', "`"$worker`"",
    '-ResultFile', "`"$resultFile`"",
    '-WaitSeconds', '120',
    '-GraceSeconds', "$GraceSeconds"
)
if ($DebugPort -gt 0) { $workerArgs += @('-DebugPort', "$DebugPort") }
if ($InstallDir -ne '') { $workerArgs += @('-InstallDir', "$InstallDir") }
$lines = @(
    '@echo off',
    ('start "" "{0}" {1}' -f $pwshPath, ($workerArgs -join ' '))
)
[System.IO.File]::WriteAllLines($launcher, $lines, (New-Object System.Text.UTF8Encoding($false)))

# Explorer launches the wrapper, so the worker belongs to Explorer's tree and
# survives the app exiting. A direct Start-Process would die with DSH.
Start-Process -FilePath 'explorer.exe' -ArgumentList "`"$launcher`"" | Out-Null
'worker launched through Explorer; the app closes in a few seconds'
'this session will close; the worker relaunches the app and the plugin resumes it'
