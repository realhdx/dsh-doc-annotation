<#
Detached restart worker for DeepSeek Harness.

This is the half that must NOT live inside DSH: the primary process is a child
of the app, so stopping the app would kill it before it could relaunch anything.
`restart-and-wake.ps1` spawns this script through WMI, which makes it a root
process owned by the WMI provider host instead of a child of DSH.

  pwsh -File tools/restart-worker.ps1 -ResultFile <path> [-DebugPort 9222] [-WaitSeconds 120]

It writes a JSON result so the next session can see whether the relaunch worked.
#>
param(
    [Parameter(Mandatory = $true)][string]$ResultFile,
    [int]$DebugPort = 0,
    [int]$WaitSeconds = 120,
    [int]$GraceSeconds = 3,
    # Empty = auto-detect from the running process or the per-user install.
    [string]$InstallDir = ''
)

$ErrorActionPreference = 'Stop'
if ($InstallDir -ne '') { $install = $InstallDir }
else {
    $running = Get-Process -Name 'DeepSeek Harness' -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($running -and $running.Path) { $install = Split-Path -Parent $running.Path }
    elseif (Test-Path (Join-Path $env:LOCALAPPDATA 'Programs\DeepSeek Harness')) {
        $install = Join-Path $env:LOCALAPPDATA 'Programs\DeepSeek Harness'
    }
    else { throw 'cannot locate DeepSeek Harness; pass -InstallDir' }
}
$exe = Join-Path $install 'DeepSeek Harness.exe'
$result = @{ startedAt = (Get-Date).ToString('o'); steps = @() }

function Note([string]$text) { $script:result.steps += $text; $text | Out-Host }

try {
    Start-Sleep -Seconds $GraceSeconds

    Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public class WinW {
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int cmd);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
}
"@ -ErrorAction SilentlyContinue

    function Get-App {
        Get-CimInstance Win32_Process -Filter "Name = 'DeepSeek Harness.exe'" -ErrorAction SilentlyContinue |
            Where-Object { $_.ExecutablePath -like "$install*" }
    }

    $before = Get-App
    Note "stopping $($before.Count) process(es)"
    foreach ($process in $before) { Stop-Process -Id $process.ProcessId -Force -ErrorAction SilentlyContinue }

    $deadline = (Get-Date).AddSeconds(25)
    while ((Get-App).Count -gt 0 -and (Get-Date) -lt $deadline) { Start-Sleep -Milliseconds 500 }
    if ((Get-App).Count -gt 0) { throw 'processes did not exit' }
    Note 'closed'

    $arguments = @()
    if ($DebugPort -gt 0) { $arguments += "--remote-debugging-port=$DebugPort" }
    Start-Process -FilePath $exe -ArgumentList $arguments | Out-Null
    Note "launched$($arguments -join ' ')"

    $deadline = (Get-Date).AddSeconds($WaitSeconds)
    $windowOk = $false
    $webOk = ''
    while ((Get-Date) -lt $deadline) {
        Start-Sleep -Seconds 2
        $visible = Get-Process -Name 'DeepSeek Harness' -ErrorAction SilentlyContinue |
            Where-Object { $_.MainWindowHandle -ne 0 }
        foreach ($candidate in $visible) {
            $handle = $candidate.MainWindowHandle
            if (-not [WinW]::IsWindowVisible($handle)) { [void][WinW]::ShowWindow($handle, 9) }
            [void][WinW]::ShowWindow($handle, 3)
            [void][WinW]::SetForegroundWindow($handle)
            $windowOk = $true
        }
        if ($webOk -eq '') {
            foreach ($connection in Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue) {
                if ($connection.LocalAddress -ne '127.0.0.1') { continue }
                if ($connection.LocalPort -eq 9230 -or $connection.LocalPort -eq $DebugPort) { continue }
                try {
                    $probe = Invoke-WebRequest "http://127.0.0.1:$($connection.LocalPort)/doc-annotation/all" -UseBasicParsing -TimeoutSec 2
                    if ($probe.StatusCode -eq 200) { $webOk = "http://127.0.0.1:$($connection.LocalPort)" }
                } catch { /* not the app server */ }
            }
        }
        if ($windowOk -and $webOk -ne '') { break }
    }
    $result.window = $windowOk
    $result.web = $webOk
    $result.ok = ($windowOk -and $webOk -ne '')
    Note "window=$windowOk web=$webOk"
} catch {
    $result.ok = $false
    $result.error = String($_.Exception.Message)
    Note "FAILED: $($result.error)"
} finally {
    $result.finishedAt = (Get-Date).ToString('o')
    try {
        $json = $result | ConvertTo-Json -Depth 5
        [System.IO.File]::WriteAllText($ResultFile, $json, (New-Object System.Text.UTF8Encoding($false)))
    } catch { /* best effort */ }
}
