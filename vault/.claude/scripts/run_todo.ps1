# Argo-Link's background jobs (Windows). Run by Task Scheduler (set up by the installer):
#   run_todo.ps1            7:00 and at logon  refreshes To Do.md for today (ArgoLinkTodo)
#   run_todo.ps1 research   21:30              researches the student's Improvement Goals (ArgoLinkResearch)
#   run_todo.ps1 tidy       12:30 and 18:00    labels email (ArgoLinkTidy; saving Chrome tabs is Mac only)
# Research and tidy do nothing until About Me.md turns them on (/setup asks). If the PC was off,
# Windows runs a job as soon as it can; each skips if it already worked.
param([ValidateSet("todo", "research", "tidy")][string]$Job = "todo")
$ErrorActionPreference = "Continue"
$env:CLAUDE_BACKGROUND_JOB = "1"  # the opening routine skips these runs
$env:PATH = "$env:USERPROFILE\.local\bin;$env:PATH"
$Scripts = $PSScriptRoot
$Vault = (Resolve-Path (Join-Path $Scripts "..\..")).Path
$Day = Get-Date -Format "yyyy-MM-dd"
New-Item -ItemType Directory -Force (Join-Path $Scripts "logs") | Out-Null
$Log = Join-Path $Scripts "logs\$Job-$Day.log"
function Write-Log([string]$Message) { Add-Content -Path $Log -Value "$(Get-Date): $Message" -Encoding UTF8 }

# A feature is on when About Me.md has a line like "- **Nightly research:** on".
function Test-Feature([string]$Name) {
  $about = Join-Path $Vault "About Me.md"
  (Test-Path $about) -and (Select-String -Path $about -Pattern ("^- \*\*" + [regex]::Escape($Name) + ":\*\* *on") -Quiet)
}
$Tools = @("Read", "Edit", "Write", "Glob", "Grep")
$Extra = ""
$Done = ""
$Limit = 1800000
$Tries = 3
if ($Job -eq "todo") {
  $Tools += "mcp__claude_ai_Google_Calendar__list_events", "mcp__claude_ai_Gmail__search_threads", "mcp__claude_ai_Gmail__get_thread"
  # Study blocks are the only thing this job may add to a calendar, and only if the student asked for them.
  if (Test-Feature "Study blocks on my calendar") { $Tools += "mcp__claude_ai_Google_Calendar__create_event" }
} elseif ($Job -eq "research") {
  if (-not (Test-Feature "Nightly research")) { exit 0 }
  $Limit = 2400000
  $Tools += "WebSearch", "WebFetch"
  $hour = (Get-Date).Hour
  if (-not $env:ARGO_NOW -and $hour -ge 6 -and $hour -lt 21) { exit 0 }  # research waits for the evening
} else {
  if (-not (Test-Feature "Tidy job")) { exit 0 }
  $Limit = 1500000
  $Tries = 2
  $Tools += "mcp__claude_ai_Gmail__list_labels", "mcp__claude_ai_Gmail__create_label", "mcp__claude_ai_Gmail__search_threads",
    "mcp__claude_ai_Gmail__get_thread", "mcp__claude_ai_Gmail__label_thread", "mcp__claude_ai_Gmail__unlabel_thread"
  $Slot = if ((Get-Date).Hour -lt 15) { "midday" } else { "evening" }
  $Done = Join-Path $Scripts "logs\tidy-$Day-$Slot.done"
  $Extra = "Slot: $Slot ($(Get-Date -Format 'HH:mm')).`n`nOpen tabs (JSON): {`"running`": false, `"tabs`": [], `"error`": `"tabs are read on a Mac only`"}`n`nDuplicates already closed (JSON): {`"closed`": []}`n"
}
$Already = if ($Done) { Test-Path $Done } else { (Test-Path $Log) -and (Select-String -Path $Log -Pattern "finished with code 0" -Quiet) }
if ($Already -and -not $env:ARGO_NOW) {
  Write-Log "already ran, skipping"
  exit 0
}
Write-Log "starting"
Set-Location $Vault

# The PC can wake before Wi-Fi connects, so wait up to 20 min for the internet.
$deadline = (Get-Date).AddMinutes(20)
while ((Get-Date) -lt $deadline) {
  try { Invoke-WebRequest -Uri "https://api.anthropic.com" -Method Head -TimeoutSec 5 -UseBasicParsing | Out-Null; break }
  catch { if ($_.Exception.Response) { break } ; Start-Sleep -Seconds 15 }  # any HTTP answer means we're online
}

$PromptFile = Join-Path $Scripts "logs\$Job-prompt-$Day.txt"
$Prompt = "Today is $(Get-Date -Format 'dddd, MMMM d, yyyy') ($Day).`n$Extra`n" + (Get-Content (Join-Path $Scripts "$Job-prompt.md") -Raw -Encoding UTF8)
[IO.File]::WriteAllText($PromptFile, $Prompt)
$Claude = Join-Path $env:USERPROFILE ".local\bin\claude.exe"
$ClaudeArgs = @("-p", "--model", "claude-sonnet-5-5", "--permission-mode", "acceptEdits", "--allowedTools") + $Tools
$Out = Join-Path $Scripts "logs\$Job-$Day.out.txt"
# Calendar and Gmail (claude.ai connectors) can take a while to connect after the PC wakes. Before each try,
# wait up to 10 min until every connected claude.ai Gmail/Calendar connector reports Connected.
# Connectors that were never set up don't hold it up.
function Wait-ForConnectors {
  if ($Job -eq "research") { return }  # research uses the web, not the connectors
  for ($n = 0; $n -lt 20; $n++) {
    $lines = & $Claude mcp list 2>$null | Select-String -Pattern '^claude\.ai (Gmail|Google Calendar):'
    if (-not $lines -or -not ($lines | Where-Object { $_.Line -notmatch 'Connected' })) {
      if ($n -gt 0) { Write-Log "waited $($n * 30)s for Calendar/Gmail to connect" }
      return
    }
    Start-Sleep -Seconds 30
  }
  Write-Log "waited 600s for Calendar/Gmail to connect (gave up; trying anyway)"
}
$code = 1
for ($try = 1; $try -le $Tries; $try++) {
  Wait-ForConnectors
  $p = Start-Process -FilePath $Claude -ArgumentList $ClaudeArgs -RedirectStandardInput $PromptFile `
    -RedirectStandardOutput $Out -RedirectStandardError "$Out.err" -NoNewWindow -PassThru
  $null = $p.Handle  # keeps the exit code readable after the process ends
  # Stop a hung run, so one bad run can't block the job for days.
  if (-not $p.WaitForExit($Limit)) { $p.Kill(); $code = 142; Write-Log "claude -p timed out after $($Limit / 60000) min" } else { $code = $p.ExitCode }
  Get-Content $Out, "$Out.err" -ErrorAction SilentlyContinue | Add-Content -Path $Log -Encoding UTF8
  # claude -p can exit 0 after an API error, so check its output too.
  if (Select-String -Path $Out, "$Out.err" -Pattern "API Error" -Quiet -ErrorAction SilentlyContinue) { $code = 1 }
  if (Select-String -Path $Out, "$Out.err" -Pattern "Failed to authenticate" -Quiet -ErrorAction SilentlyContinue) {
    $code = 1; Write-Log "LOGIN EXPIRED: open Claude Code and type /login"
  }
  if ($code -eq 0 -or $try -eq $Tries) { break }
  Write-Log "attempt $try failed, retrying in 5 min"
  Start-Sleep -Seconds 300
}
if ($Done -and $code -eq 0) { New-Item -ItemType File -Force $Done | Out-Null }
Write-Log "finished with code $code"
& uv run --no-project --python 3.12 python (Join-Path $Scripts "vault_index.py") *>> $Log
exit $code  # report the run's real result to Task Scheduler
