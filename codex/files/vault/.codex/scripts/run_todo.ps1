# Argo-Link's background jobs (Windows). Run by Task Scheduler (set up by the installer):
#   run_todo.ps1            7:00 and at logon  refreshes To Do.md for today (ArgoLinkTodo)
#   run_todo.ps1 research   21:30              researches the student's Improvement Goals (ArgoLinkResearch)
#   run_todo.ps1 tidy       12:30 and 18:00    labels email (ArgoLinkTidy; saving Chrome tabs is Mac only)
# Research and tidy do nothing until About Me.md turns them on ($setup asks). If the PC was off,
# Windows runs a job as soon as it can; each skips if it already worked.
param([ValidateSet("todo", "research", "tidy")][string]$Job = "todo")
$ErrorActionPreference = "Continue"
$env:ARGO_BACKGROUND_JOB = "1"  # the opening routine skips these runs
$env:PATH = "$env:USERPROFILE\.local\bin;$env:LOCALAPPDATA\Programs\OpenAI\Codex\bin;$env:PATH"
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
$Extra = ""
$Done = ""
$Search = @()
$Limit = 1800000
$Tries = 3
if ($Job -eq "research") {
  if (-not (Test-Feature "Nightly research")) { exit 0 }
  $Limit = 2400000
  $Search = @("-c", 'web_search="live"')  # research needs the web
  $hour = (Get-Date).Hour
  if (-not $env:ARGO_NOW -and $hour -ge 6 -and $hour -lt 21) { exit 0 }  # research waits for the evening
} elseif ($Job -eq "tidy") {
  if (-not (Test-Feature "Tidy job")) { exit 0 }
  $Limit = 1500000
  $Tries = 2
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
  try { Invoke-WebRequest -Uri "https://chatgpt.com" -Method Head -TimeoutSec 5 -UseBasicParsing | Out-Null; break }
  catch { if ($_.Exception.Response) { break } ; Start-Sleep -Seconds 15 }  # any HTTP answer means we're online
}

$PromptFile = Join-Path $Scripts "logs\$Job-prompt-$Day.txt"
$Prompt = "Today is $(Get-Date -Format 'dddd, MMMM d, yyyy') ($Day).`n$Extra`n" + (Get-Content (Join-Path $Scripts "$Job-prompt.md") -Raw -Encoding UTF8)
[IO.File]::WriteAllText($PromptFile, $Prompt)
$Codex = (Get-Command codex -ErrorAction SilentlyContinue).Source
# workspace-write: it may edit files in the vault and nothing else; it never stops to ask. "-" reads the prompt from stdin.
$CodexArgs = @("exec", "--cd", "`"$Vault`"", "--skip-git-repo-check", "--sandbox", "workspace-write", "-c", 'approval_policy="never"') + $Search + @("-")
$Out = Join-Path $Scripts "logs\$Job-$Day.out.txt"
$code = 1
for ($try = 1; $try -le $Tries; $try++) {
  if (-not $Codex) { Write-Log "codex not found; run the Argo-Link installer again"; break }
  $p = Start-Process -FilePath $Codex -ArgumentList $CodexArgs -RedirectStandardInput $PromptFile `
    -RedirectStandardOutput $Out -RedirectStandardError "$Out.err" -NoNewWindow -PassThru
  $null = $p.Handle  # keeps the exit code readable after the process ends
  # Stop a hung run, so one bad run can't block the job for days.
  if (-not $p.WaitForExit($Limit)) { $p.Kill(); $code = 142; Write-Log "codex exec timed out after $($Limit / 60000) min" } else { $code = $p.ExitCode }
  Get-Content $Out, "$Out.err" -ErrorAction SilentlyContinue | Add-Content -Path $Log -Encoding UTF8
  if (Select-String -Path $Out, "$Out.err" -Pattern "not logged in|please (log|sign) in|401 Unauthorized|refresh token" -Quiet -ErrorAction SilentlyContinue) {
    $code = 1; Write-Log "LOGIN EXPIRED: open PowerShell and type: codex login"
  }
  if ($code -eq 0 -or $try -eq $Tries) { break }
  Write-Log "attempt $try failed, retrying in 5 min"
  Start-Sleep -Seconds 300
}
if ($Done -and $code -eq 0) { New-Item -ItemType File -Force $Done | Out-Null }
Write-Log "finished with code $code"
& uv run --no-project --python 3.12 python (Join-Path $Scripts "vault_index.py") *>> $Log
exit $code  # report the run's real result to Task Scheduler
