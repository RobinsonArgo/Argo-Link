# Refreshes the Argo-Link vault's To Do.md for today (Windows). Run by Task Scheduler
# ("ArgoLinkTodo", set up by the installer) at 7:00 and at logon; if the PC was
# off at 7, Windows runs it as soon as it can. Skips if today already worked.
$ErrorActionPreference = "Continue"
$env:CLAUDE_BACKGROUND_JOB = "1"  # the opening routine skips these runs
$env:PATH = "$env:USERPROFILE\.local\bin;$env:PATH"
$Scripts = $PSScriptRoot
$Vault = (Resolve-Path (Join-Path $Scripts "..\..")).Path
$Day = Get-Date -Format "yyyy-MM-dd"
New-Item -ItemType Directory -Force (Join-Path $Scripts "logs") | Out-Null
$Log = Join-Path $Scripts "logs\todo-$Day.log"
function Write-Log([string]$Message) { Add-Content -Path $Log -Value "$(Get-Date): $Message" -Encoding UTF8 }

if ((Test-Path $Log) -and (Select-String -Path $Log -Pattern "finished with code 0" -Quiet)) {
  Write-Log "already ran today, skipping"
  exit 0
}
Write-Log "starting"
Set-Location $Vault

# At 7:00 the PC can wake before Wi-Fi connects, so wait up to 20 min for the internet.
$deadline = (Get-Date).AddMinutes(20)
while ((Get-Date) -lt $deadline) {
  try { Invoke-WebRequest -Uri "https://api.anthropic.com" -Method Head -TimeoutSec 5 -UseBasicParsing | Out-Null; break }
  catch { if ($_.Exception.Response) { break } ; Start-Sleep -Seconds 15 }  # any HTTP answer means we're online
}

$PromptFile = Join-Path $Scripts "logs\todo-prompt-$Day.txt"
$Prompt = "Today is $(Get-Date -Format 'dddd, MMMM d, yyyy') ($Day).`n`n" + (Get-Content (Join-Path $Scripts "todo-prompt.md") -Raw -Encoding UTF8)
[IO.File]::WriteAllText($PromptFile, $Prompt)
$Claude = Join-Path $env:USERPROFILE ".local\bin\claude.exe"
$ClaudeArgs = @("-p", "--model", "claude-sonnet-5-5", "--permission-mode", "acceptEdits", "--allowedTools", "Read", "Edit", "Glob", "Grep",
  "mcp__claude_ai_Google_Calendar__list_events", "mcp__claude_ai_Gmail__search_threads", "mcp__claude_ai_Gmail__get_thread")
$Out = Join-Path $Scripts "logs\todo-$Day.out.txt"
# Calendar and Gmail (claude.ai connectors) can take a while to connect after the PC wakes. Before each try,
# wait up to 10 min until every connected claude.ai Gmail/Calendar connector reports Connected.
# Connectors that were never set up don't hold it up.
function Wait-ForConnectors {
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
for ($try = 1; $try -le 3; $try++) {
  Wait-ForConnectors
  $p = Start-Process -FilePath $Claude -ArgumentList $ClaudeArgs -RedirectStandardInput $PromptFile `
    -RedirectStandardOutput $Out -RedirectStandardError "$Out.err" -NoNewWindow -PassThru
  $null = $p.Handle  # keeps the exit code readable after the process ends
  # Stop a hung run after 30 min, so one bad morning can't block the job for days.
  if (-not $p.WaitForExit(1800000)) { $p.Kill(); $code = 142; Write-Log "claude -p timed out after 30 min" } else { $code = $p.ExitCode }
  Get-Content $Out, "$Out.err" -ErrorAction SilentlyContinue | Add-Content -Path $Log -Encoding UTF8
  # claude -p can exit 0 after an API error, so check its output too.
  if (Select-String -Path $Out, "$Out.err" -Pattern "API Error" -Quiet -ErrorAction SilentlyContinue) { $code = 1 }
  if (Select-String -Path $Out, "$Out.err" -Pattern "Failed to authenticate" -Quiet -ErrorAction SilentlyContinue) {
    $code = 1; Write-Log "LOGIN EXPIRED: open Claude Code and type /login"
  }
  if ($code -eq 0 -or $try -eq 3) { break }
  Write-Log "attempt $try failed, retrying in 5 min"
  Start-Sleep -Seconds 300
}
Write-Log "finished with code $code"
& uv run --no-project --python 3.12 python (Join-Path $Scripts "vault_index.py") *>> $Log
exit $code  # report the run's real result to Task Scheduler
