# One-line install of Argo-Link on Windows (in PowerShell):
#   irm https://raw.githubusercontent.com/RobinsonArgo/Argo-Link/main/bootstrap.ps1 | iex
# Downloads the kit to a temporary folder, runs its installer, then deletes the download.
$ErrorActionPreference = "Stop"
$Repo = if ($env:SVK_REPO) { $env:SVK_REPO } else { "RobinsonArgo/Argo-Link" }
$Tmp = Join-Path $env:TEMP ("argo-link-" + [guid]::NewGuid())
New-Item -ItemType Directory $Tmp | Out-Null
try {
  Write-Host "Downloading Argo-Link from github.com/$Repo ..."
  $Zip = Join-Path $Tmp "kit.zip"
  $Url = if ($env:SVK_ZIP) { $env:SVK_ZIP } else { "https://github.com/$Repo/archive/refs/heads/main.zip" }
  Invoke-WebRequest $Url -OutFile $Zip -UseBasicParsing
  Expand-Archive $Zip -DestinationPath $Tmp
  $KitDir = Get-ChildItem $Tmp -Directory | Select-Object -First 1
  & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $KitDir.FullName "install.ps1")
} finally {
  Remove-Item -Recurse -Force $Tmp -ErrorAction SilentlyContinue
}
