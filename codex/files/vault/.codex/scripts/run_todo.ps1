# Refreshes the Argo-Link vault's To Do.md for today (Windows). Run by Task Scheduler
# ("ArgoLinkTodo", set up by the installer) at 7:00 and at logon; if the PC was
# off at 7, Windows runs it as soon as it can. Skips if today already worked.
$ErrorActionPreference = "Continue"
$env:ARGO_BACKGROUND_JOB = "1"  # the opening routine skips these runs
$env:PATH = "$env:USERPROFILE\.local\bin;$env:LOCALAPPDATA\Programs\OpenAI\Codex\bin;$env:PATH"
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
  try { Invoke-WebRequest -Uri "https://chatgpt.com" -Method Head -TimeoutSec 5 -UseBasicParsing | Out-Null; break }
  catch { if ($_.Exception.Response) { break } ; Start-Sleep -Seconds 15 }  # any HTTP answer means we're online
}

$PromptFile = Join-Path $Scripts "logs\todo-prompt-$Day.txt"
$Prompt = "Today is $(Get-Date -Format 'dddd, MMMM d, yyyy') ($Day).`n`n" + (Get-Content (Join-Path $Scripts "todo-prompt.md") -Raw -Encoding UTF8)
[IO.File]::WriteAllText($PromptFile, $Prompt)
$Codex = (Get-Command codex -ErrorAction SilentlyContinue).Source
# workspace-write: it may edit files in the vault and nothing else; it never stops to ask. "-" reads the prompt from stdin.
$CodexArgs = @("exec", "--cd", "`"$Vault`"", "--skip-git-repo-check", "--sandbox", "workspace-write", "-c", 'approval_policy="never"', "-")
$Out = Join-Path $Scripts "logs\todo-$Day.out.txt"
$code = 1
for ($try = 1; $try -le 3; $try++) {
  if (-not $Codex) { Write-Log "codex not found; run the Argo-Link installer again"; break }
  $p = Start-Process -FilePath $Codex -ArgumentList $CodexArgs -RedirectStandardInput $PromptFile `
    -RedirectStandardOutput $Out -RedirectStandardError "$Out.err" -NoNewWindow -PassThru
  $null = $p.Handle  # keeps the exit code readable after the process ends
  # Stop a hung run after 30 min, so one bad morning can't block the job for days.
  if (-not $p.WaitForExit(1800000)) { $p.Kill(); $code = 142; Write-Log "codex exec timed out after 30 min" } else { $code = $p.ExitCode }
  Get-Content $Out, "$Out.err" -ErrorAction SilentlyContinue | Add-Content -Path $Log -Encoding UTF8
  if (Select-String -Path $Out, "$Out.err" -Pattern "not logged in|please (log|sign) in|401 Unauthorized|refresh token" -Quiet -ErrorAction SilentlyContinue) {
    $code = 1; Write-Log "LOGIN EXPIRED: open PowerShell and type: codex login"
  }
  if ($code -eq 0 -or $try -eq 3) { break }
  Write-Log "attempt $try failed, retrying in 5 min"
  Start-Sleep -Seconds 300
}
Write-Log "finished with code $code"
& uv run --no-project --python 3.12 python (Join-Path $Scripts "vault_index.py") *>> $Log
exit $code  # report the run's real result to Task Scheduler
