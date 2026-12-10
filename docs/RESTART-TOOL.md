# 自重启工具（restart-and-wake）

在 DSH 会话里改完客户端模块后，需要重启 DSH 才能加载新代码；但 agent 自己就在 DSH 进程里，直接重启会把执行命令的子进程一起杀掉，重启动作做不完。

`tools/restart-and-wake.ps1` + `tools/restart-worker.ps1` 解决这件事：把一个 **看得懂** 的重启动作交给 WMI 托管的根进程，它不受 DSH 退出影响，等应用退出后再把它拉起来。

## 用法

```powershell
pwsh -File tools/restart-and-wake.ps1 -Session '<会话 id>' -Prompt '重启后要做的事'
```

| 参数 | 说明 |
| --- | --- |
| `-Session` | 重启后自动唤醒的会话 id；留空则只重启不唤醒 |
| `-Prompt` | 唤醒时投递给该会话的提示词 |
| `-Profile` | DSH profile 名，默认 `desktop` |
| `-InstallDir` | DSH 安装目录；默认由 worker 自动探测（运行中的进程 → `%LOCALAPPDATA%\Programs\DeepSeek Harness`） |
| `-GraceSeconds` | 给应用留的退出时间，默认 3 秒 |
| `-DebugPort` | 可选，带上 `--remote-debugging-port` 便于排查 |

退出码：`0` = 已成功交给 worker（应用即将关闭）；`1` = 派发失败。

## 它做了什么

1. 在 `<profile>/storage/doc-annotation/` 写 `.resume.json`（会话 id + 提示词），插件启动后据此把提示词投回该会话；写 `.restart-result.json` 记录每次重启的步骤；
2. 通过 WMI 派生 `restart-worker.ps1`，让它成为**根进程**（父进程是 WMI provider，而不是 DSH）；
3. worker 等应用退出、等待旧进程彻底消失，再 `Start-Process` 拉起 `DeepSeek Harness.exe`，最后把结果写回 `.restart-result.json`。

## 边界

- 唤醒依赖 `dsh-doc-annotation` 插件（它负责读 `.resume.json` 并投递）；只想要「重启」的话不带 `-Session` 即可。
- 仅 Windows：用了 WMI 与 `user32.dll` 的窗口前置。
- 会话 id 写错不会报错，只是不会唤醒——这也是最容易踩的坑：**先确认 id 再重启**。
- 杀掉进程到重新拉起之间有几秒空窗，正在进行的工具调用会中断（`.restart-result.json` 里能看到步骤）。

## 为什么单独留一份

这套东西和批注功能无关，凡是「改完宿主 UI 需要重启 + 想接着干活」的场景都用得上：换插件、升级 DSH、改 profile 都能套。工具已参数化安装目录，拷到别的机器上可以直接用。
