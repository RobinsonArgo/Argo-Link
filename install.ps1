# Argo-Link installer (Windows). Double-click "Install Argo-Link.cmd", or run:
#   powershell -NoProfile -ExecutionPolicy Bypass -File install.ps1
# Safe to run again: it never overwrites your notes, and on an existing vault it only
# refreshes the kit's own files in .claude\.
#
# Answers can be preset for testing: SV_VAULT (path), SV_DAILY (y/n),
# SV_INSTALL_CLAUDE (y/n), SV_INSTALL_OBSIDIAN (y/n), SV_NODE (y/n), SV_PLUGINS (y/n), SV_WHERE (1 terminal, 2 the app). SV_NO_TASK=1 skips registering
# the 7am task. SV_HOME replaces your user folder (for testing). SV_CODE is the access code.
$ErrorActionPreference = "Stop"
$Kit = $PSScriptRoot
$UserHome = if ($env:SV_HOME) { $env:SV_HOME } else { $env:USERPROFILE }
$Version = if (Test-Path "$Kit\VERSION") { (Get-Content "$Kit\VERSION" -Raw).Trim() } else { "dev" }
$Bin = Join-Path $env:USERPROFILE ".local\bin"
$NodeDir = Join-Path $env:USERPROFILE ".local\node"
$env:PATH = "$Bin;$NodeDir;$env:PATH"

function Ask([string]$Question, [string]$Default, [string]$Preset) {
  if ($Preset) {
    $v = [Environment]::GetEnvironmentVariable($Preset)
    if ($v) { Write-Host "$Question $v"; return $v }
  }
  $r = Read-Host $Question
  if ([string]::IsNullOrWhiteSpace($r)) { return $Default } else { return $r }
}
function Yes([string]$Answer) { return $Answer -match '^[yY]' }
function Write-Utf8([string]$Path, [string]$Text) { [IO.File]::WriteAllText($Path, $Text) }  # UTF-8, no BOM

Write-Host "`nArgo-Link $Version`n" -ForegroundColor Cyan

# 0. This month's access code, before anything else is installed. It is checked on this computer, with Node if
#    it is here already, else with Python through uv (the small tool that brings Python, installed first if missing).
if ($env:SV_HOME) { $env:APPDATA = Join-Path $UserHome "AppData\Roaming" }  # testing: keep the code in the sandbox
function Access([string[]]$A, [switch]$Quiet) {  # true when the checker says yes; shows what it printed unless -Quiet
  if ((Get-Command node -ErrorAction SilentlyContinue) -and (Test-Path "$Kit\web\server\access_code.mjs")) { $said = & node "$Kit\web\server\access_code.mjs" @A }
  else {
    if (-not (Get-Command uv -ErrorAction SilentlyContinue)) {
      Write-Host "Installing uv, a small free tool that brings its own Python, to check your access code..."
      Invoke-RestMethod https://astral.sh/uv/install.ps1 | Invoke-Expression
    }
    $said = & uv run --no-project --python 3.12 python "$Kit\access\access_code.py" @A
  }
  $ok = $LASTEXITCODE -eq 0
  if (-not $Quiet) { $said | Out-Host }
  return $ok
}
if (-not (Access @("--check") -Quiet)) {
  Write-Host "Argo-Link needs an access code." -ForegroundColor Cyan
  Write-Host "Type the 6-digit code, or paste the long one that starts with ARGO-, and press Enter."
  for ($try = 1; ; $try++) {
    if (Access @("--save", (Ask "Access code:" "" "SV_CODE"))) { break }
    if ($try -ge 3 -or $env:SV_CODE) { Write-Host "Nothing was installed. Ask for a code, then run this again."; exit 1 }
  }
}
[void](Access @("--check"))  # says so when the code runs out within a week

# 1. Claude Code
$Claude = (Get-Command claude -ErrorAction SilentlyContinue).Source
if (-not $Claude -and (Test-Path "$Bin\claude.exe")) { $Claude = "$Bin\claude.exe" }
if (-not $Claude) {
  Write-Host "Claude Code isn't installed. It needs a paid Claude plan (Pro or Max) or an Anthropic Console account."
  if (Yes (Ask "Install it now with Anthropic's official installer? [Y/n]" "y" "SV_INSTALL_CLAUDE")) {
    Invoke-RestMethod https://claude.ai/install.ps1 | Invoke-Expression
    $Claude = "$Bin\claude.exe"
  } else { Write-Host "Install Claude Code first (docs\Setup Guide.md), then run this again."; exit 1 }
}
Write-Host "OK  Claude Code: $Claude"
# 1b. Obsidian's official skills for Claude Code (Obsidian Markdown, Bases, Canvas, the Obsidian CLI, Defuddle), from obsidianmd/obsidian-skills
if ($env:SV_OBSIDIAN_SKILLS -ne "n") {
  try {
    $have = (& $Claude plugin list 2>$null | Out-String) -match "obsidian@obsidian-skills"
    if ($have) { Write-Host "OK  Obsidian skills for Claude Code: already added" }
    else {
      & $Claude plugin marketplace add obsidianmd/obsidian-skills *> $null
      & $Claude plugin install obsidian@obsidian-skills *> $null
      if ($LASTEXITCODE -eq 0) { Write-Host "OK  Obsidian skills for Claude Code" } else { throw "failed" }
    }
  } catch { Write-Host "    Couldn't add Obsidian's skills. Later, in Claude Code, type: /plugin marketplace add obsidianmd/obsidian-skills" }
}
if (-not (Get-Command git -ErrorAction SilentlyContinue)) {
  Write-Host "    Tip: Git for Windows (https://git-scm.com/downloads/win) is optional, but lets Claude Code use its Bash tool."
}

# 2. uv and Python: the vault's scripts are Python, and Windows doesn't include it
if (-not (Get-Command uv -ErrorAction SilentlyContinue)) {
  Write-Host "Installing uv, a small free tool that brings its own Python for the vault's scripts..."
  Invoke-RestMethod https://astral.sh/uv/install.ps1 | Invoke-Expression
}
& uv python install 3.12 | Out-Null
Write-Host "OK  uv and Python 3.12"

# 3. Obsidian (free; no paid Sync needed)
$ObsidianPaths = @("$env:LOCALAPPDATA\Programs\Obsidian\Obsidian.exe", "$env:LOCALAPPDATA\Obsidian\Obsidian.exe", "$env:ProgramFiles\Obsidian\Obsidian.exe")
$Obsidian = $ObsidianPaths | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $Obsidian) {
  Write-Host "Obsidian isn't installed."
  if (Yes (Ask "Install Obsidian (free, about 340 MB) from its official GitHub releases? [Y/n]" "y" "SV_INSTALL_OBSIDIAN")) {
    try {
      $release = Invoke-RestMethod "https://api.github.com/repos/obsidianmd/obsidian-releases/releases/latest"
      $asset = $release.assets | Where-Object { $_.name -match '^Obsidian-[\d.]+\.exe$' } | Select-Object -First 1
      $exe = Join-Path $env:TEMP $asset.name
      Write-Host "Downloading $($asset.browser_download_url)"
      Invoke-WebRequest $asset.browser_download_url -OutFile $exe -UseBasicParsing
      Start-Process $exe -ArgumentList "/S" -Wait  # silent install, just for this user
      Remove-Item $exe -ErrorAction SilentlyContinue
      $Obsidian = $ObsidianPaths | Where-Object { Test-Path $_ } | Select-Object -First 1
      Write-Host "OK  Obsidian installed"
    } catch {
      Write-Host "Couldn't install Obsidian automatically. Get it from https://obsidian.md/download instead."
      Start-Process "https://obsidian.md/download"
    }
  } else { Write-Host "Get Obsidian later from https://obsidian.md/download (it's free)." }
} else { Write-Host "OK  Obsidian" }

# 4. Where the vault goes
$Default = Join-Path $UserHome "Argo-Link"
$Vault = if ($env:SV_VAULT) { $env:SV_VAULT } else { Ask "`nWhere should your vault go? Press Enter for $Default, or type a full path:" $Default "" }

# 5. Copy the vault (robocopy exit codes below 8 mean success)
if (Test-Path "$Vault\.claude\scripts\vault_hooks.py") {
  Write-Host "`nUpdating the kit's files in your existing vault (your notes stay as they are)."
  robocopy "$Kit\vault\.claude" "$Vault\.claude" /E /XD logs /XF config.json /NFL /NDL /NJH /NJS /NP | Out-Null
  # Notes a newer kit added (Improvement Goals, Learn and Do...) are copied in; nothing you already have is replaced.
  robocopy "$Kit\vault" $Vault /E /XC /XN /XO /XD obsidian-config .claude raw /NFL /NDL /NJH /NJS /NP | Out-Null
} else {
  Write-Host "`nCreating your vault at $Vault"
  New-Item -ItemType Directory -Force $Vault | Out-Null
  robocopy "$Kit\vault" $Vault /E /XC /XN /XO /XD obsidian-config /NFL /NDL /NJH /NJS /NP | Out-Null
  if (-not (Test-Path "$Vault\.obsidian")) { Copy-Item "$Kit\vault\obsidian-config" "$Vault\.obsidian" -Recurse }
}
# Newer Obsidian hides the ribbon (the icon strip on the far left) in new vaults. Vaults installed before the kit
# set it get the kit's appearance (ribbon on, Rho Zero theme), but only if they have no appearance settings of their own.
if ((Test-Path "$Vault\.obsidian") -and -not (Test-Path "$Vault\.obsidian\appearance.json")) {
  Copy-Item "$Kit\vault\obsidian-config\appearance.json" "$Vault\.obsidian\appearance.json"
}
if ($LASTEXITCODE -ge 8) { Write-Host "Copying the vault failed (robocopy code $LASTEXITCODE)."; exit 1 }
# Windows uses its own hook settings and To Do job; remove the Mac versions.
if (Test-Path "$Vault\.claude\settings.windows.json") { Move-Item -Force "$Vault\.claude\settings.windows.json" "$Vault\.claude\settings.json" }
Remove-Item "$Vault\.claude\scripts\run_todo.sh" -ErrorAction SilentlyContinue
# MCP servers (Context7, Playwright): Windows runs npx through cmd /c, so it has its own copy.
$McpSrc = if (Test-Path "$Kit\vault\.mcp.windows.json") { "$Kit\vault\.mcp.windows.json" } else { "$Kit\vault\.mcp.json" }
if (-not (Test-Path "$Vault\.mcp.json") -or (Test-Path "$Vault\.mcp.windows.json")) { Copy-Item -Force $McpSrc "$Vault\.mcp.json" }
Remove-Item "$Vault\.mcp.windows.json" -ErrorAction SilentlyContinue
Write-Host "OK  Vault ready"

# 5b. Obsidian plugins the vault turns on (obsidian-plugins.txt), downloaded the way Obsidian does:
# the GitHub release matching the version in each plugin's manifest. Plugins already there are kept.
if ((Yes $(if ($env:SV_PLUGINS) { $env:SV_PLUGINS } else { "y" })) -and (Test-Path "$Kit\obsidian-plugins.txt")) {
  $enabled = if (Test-Path "$Vault\.obsidian\community-plugins.json") { Get-Content "$Vault\.obsidian\community-plugins.json" -Raw | ConvertFrom-Json } else { @() }
  $got = 0
  foreach ($line in Get-Content "$Kit\obsidian-plugins.txt") {
    if ($line -match '^\s*(#|$)') { continue }
    $id, $repo = $line.Trim() -split '\s+'
    $dir = "$Vault\.obsidian\plugins\$id"
    if ((Test-Path "$dir\main.js") -or ($enabled -notcontains $id)) { continue }
    try {
      # raw.githubusercontent.com sends text/plain, so parse the JSON explicitly.
      $ver = ((Invoke-WebRequest "https://raw.githubusercontent.com/$repo/HEAD/manifest.json" -UseBasicParsing).Content | ConvertFrom-Json).version
      $base = "https://github.com/$repo/releases/download/$ver"
      New-Item -ItemType Directory -Force $dir | Out-Null
      Invoke-WebRequest "$base/main.js" -OutFile "$dir\main.js" -UseBasicParsing
      Invoke-WebRequest "$base/manifest.json" -OutFile "$dir\manifest.json" -UseBasicParsing
      try { Invoke-WebRequest "$base/styles.css" -OutFile "$dir\styles.css" -UseBasicParsing } catch { }
      $got++
    } catch {
      Remove-Item "$dir\main.js" -ErrorAction SilentlyContinue
      Write-Host "    Couldn't download the $id plugin. Add it later: Obsidian > Settings > Community plugins > Browse."
    }
  }
  Write-Host "OK  Obsidian plugins: $got downloaded (Homepage, Tasks, Spaced Repetition, Omnisearch, Calendar, LaTeX Suite, Advanced Tables, Excalidraw, Rho Network, Nebula, BRAT, Bright Anatomy, Bright Classes, Bright Career, Bright Markets)"
}
# 5c. Obsidian themes (obsidian-themes.txt), downloaded the way Obsidian does: manifest.json and theme.css from the repo.
if ((Yes $(if ($env:SV_PLUGINS) { $env:SV_PLUGINS } else { "y" })) -and (Test-Path "$Kit\obsidian-themes.txt")) {
  foreach ($line in Get-Content "$Kit\obsidian-themes.txt") {
    if ($line -match '^\s*(#|$)') { continue }
    $name, $repo = $line.Trim() -split '\|'
    $dir = "$Vault\.obsidian\themes\$name"
    if (Test-Path "$dir\theme.css") { continue }
    try {
      New-Item -ItemType Directory -Force $dir | Out-Null
      Invoke-WebRequest "https://raw.githubusercontent.com/$repo/HEAD/manifest.json" -OutFile "$dir\manifest.json" -UseBasicParsing
      Invoke-WebRequest "https://raw.githubusercontent.com/$repo/HEAD/theme.css" -OutFile "$dir\theme.css" -UseBasicParsing
      Write-Host "OK  Obsidian theme: $name"
    } catch {
      Remove-Item -Recurse -Force $dir -ErrorAction SilentlyContinue
      Write-Host "    Couldn't download the $name theme. Obsidian uses its default look; add it later in Settings > Appearance > Themes."
    }
  }
}

# 6. Background jobs (optional). Two more come with the 7am job and stay off until setup turns them on:
# research on the student's goals each night, and a tidy of their email twice a day.
$Daily = $false
if (Yes (Ask "`nEvery morning at 7, a background job can roll your To Do list forward. Set it up? [Y/n]" "y" "SV_DAILY")) {
  $Daily = $true
  if (-not $env:SV_NO_TASK) {
    $settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Hours 2)
    function Add-Job([string]$Name, [string]$Job, $Triggers) {
      $action = New-ScheduledTaskAction -Execute "powershell.exe" `
        -Argument "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$Vault\.claude\scripts\run_todo.ps1`" $Job"
      Register-ScheduledTask -TaskName $Name -Action $action -Trigger $Triggers -Settings $settings -Force | Out-Null
    }
    Add-Job "ArgoLinkTodo" "todo" @((New-ScheduledTaskTrigger -Daily -At 7am), (New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME))
    Add-Job "ArgoLinkResearch" "research" @((New-ScheduledTaskTrigger -Daily -At "21:30"))
    Add-Job "ArgoLinkTidy" "tidy" @((New-ScheduledTaskTrigger -Daily -At "12:30"), (New-ScheduledTaskTrigger -Daily -At "18:00"))
    Write-Host "OK  7am job on (Task Scheduler: ArgoLinkTodo; nightly research and the tidy start when you turn them on in setup)"
  } else { Write-Host "OK  7am job skipped (test mode)" }
}

# 6b. Node.js, for the Playwright MCP server (Claude's own browser for public pages) and for Argo-Link Web. Optional.
$Web = $false
if (Test-Path "$Kit\web") {
  Write-Host "`nArgo-Link Web shows your notes, your Bright add-ons and Claude Code together in one browser window."
  Write-Host "  It runs only on this computer, on the same vault folder, so Obsidian keeps working next to it."
  $Web = Yes (Ask "Add Argo-Link Web? [Y/n]" "y" "SV_WEB")
}
if (-not (Get-Command npx -ErrorAction SilentlyContinue)) {
  Write-Host "`nPlaywright (lets Claude open web pages in its own browser) and Argo-Link Web need Node.js, a free tool."
  if (Yes (Ask "Install Node.js just for you (no admin needed)? [Y/n]" "y" "SV_NODE")) {
    try {
      $nv = ((Invoke-RestMethod https://nodejs.org/dist/index.json) | Where-Object { $_.lts } | Select-Object -First 1).version
      $arch = if ($env:PROCESSOR_ARCHITECTURE -eq "ARM64") { "arm64" } else { "x64" }
      $file = "node-$nv-win-$arch.zip"
      $zip = Join-Path $env:TEMP $file
      Invoke-WebRequest "https://nodejs.org/dist/$nv/$file" -OutFile $zip -UseBasicParsing
      $sums = (Invoke-WebRequest "https://nodejs.org/dist/$nv/SHASUMS256.txt" -UseBasicParsing).Content
      $want = ($sums -split "`n" | Where-Object { $_ -match " $([regex]::Escape($file))$" }) -split '\s+' | Select-Object -First 1
      if ((Get-FileHash $zip -Algorithm SHA256).Hash -ne $want.ToUpper()) { throw "checksum mismatch" }
      $tmp = Join-Path $env:TEMP "node-unzip"
      Remove-Item -Recurse -Force $tmp, $NodeDir -ErrorAction SilentlyContinue
      Expand-Archive $zip -DestinationPath $tmp
      Move-Item (Get-ChildItem $tmp -Directory | Select-Object -First 1).FullName $NodeDir
      Remove-Item -Recurse -Force $tmp, $zip -ErrorAction SilentlyContinue
      $userPath = [Environment]::GetEnvironmentVariable("Path", "User")
      if ($userPath -notlike "*$NodeDir*") { [Environment]::SetEnvironmentVariable("Path", "$NodeDir;$userPath", "User") }
      Write-Host "OK  Node.js $nv"
    } catch {
      Write-Host "Couldn't install Node.js ($($_.Exception.Message)). Playwright and Argo-Link Web stay off until you install it from https://nodejs.org (LTS)."
    }
  }
}

# 6b2. Argo-Link Web: the app goes in your user folder (not the vault), with a Desktop shortcut that starts it.
# SV_NO_NPM=1 copies it without downloading its one helper package (for testing).
$WebDir = Join-Path $UserHome ".local\share\argo-link-web"
if ($Web) {
  if (-not $env:SV_NO_NPM -and -not (Get-Command npm -ErrorAction SilentlyContinue)) { Write-Host "Argo-Link Web needs Node.js. Install it from https://nodejs.org (LTS), then run this installer again."; $Web = $false }
  else {
    New-Item -ItemType Directory -Force $WebDir | Out-Null
    robocopy "$Kit\web" $WebDir /MIR /XD node_modules tests /NFL /NDL /NJH /NJS /NP | Out-Null
    if ($LASTEXITCODE -ge 8) { Write-Host "Couldn't copy Argo-Link Web."; $Web = $false }
    elseif (-not $env:SV_NO_NPM) {
      Push-Location $WebDir
      try {
        if ((Test-Path "public\build\main.js") -and (Test-Path "server\main.mjs")) { cmd /c "npm install --omit=dev --no-audit --no-fund >nul 2>&1" }
        else { Write-Host "  Building Argo-Link Web (about a minute)..."; cmd /c "npm install --no-audit --no-fund >nul 2>&1 && node build.mjs >nul 2>&1" }  # a copy straight from GitHub isn't built yet
        if ($LASTEXITCODE -ne 0) { Write-Host "Couldn't set up Argo-Link Web (are you online?). Run this installer again later."; $Web = $false }
      } finally { Pop-Location }
    }
  }
}

# 6c. Bring in what the student already has, only if they say yes
Write-Host "`nArgo-Link can copy what's already on this computer into your vault, so Claude knows you from the first day:" -ForegroundColor Cyan
Write-Host "  your past Claude Code and Codex chats, Claude.ai and ChatGPT exports, and documents (PDFs, Word, slides,"
Write-Host "  notes) from Documents, Desktop, Downloads and your cloud drive folders. If you say yes, setup also reads your school email,"
Write-Host "  Google Drive and Canvas once you connect them, and turns all of it into notes: your classes, schedule,"
Write-Host "  projects, skills and resume. It only copies: nothing leaves this computer, and the originals aren't changed."
Write-Host "  Then it sets up your add-ons for you (Career profile, Classes study hours, Markets watch list, Anatomy areas)"
Write-Host "  and looks up the companies, fields and programs you're aiming for. Searches name only those, never you.`n"
if ($env:SV_HOME) { $env:STUDY_VAULT_HOME = $UserHome }
$Importer = Join-Path $Vault ".claude\scripts\import_history.py"
& uv run --no-project --python 3.12 python $Importer $Vault --scan
$Import = $false
if (Yes (Ask "Bring all of this into your vault? [y/N]" "n" "SV_IMPORT")) {
  & uv run --no-project --python 3.12 python $Importer $Vault
  $Import = ($LASTEXITCODE -eq 0)
  Write-Host "  Chats in chat apps: ask for your data export (Claude: Settings, Privacy, Export data; ChatGPT: Settings, Data controls, Export data)."
  Write-Host "  When the email comes, download the zip and say 'bring in my chats' to Argo-Link. It finds the zip in Downloads."
} else {
  Write-Host "  Skipped. You can say 'bring in my chats and documents' to Argo-Link any time."
}

# 7. Record what was installed, and add a Desktop launcher
$Info = @{ kit_version = $Version; installed = (Get-Date -Format "yyyy-MM-dd"); vault = $Vault; daily_job = $Daily; platform = "windows"; import_approved = $Import } | ConvertTo-Json
Write-Utf8 "$Vault\.claude\scripts\install.json" $Info
$Desktop = if ($env:SV_HOME) { Join-Path $UserHome "Desktop" } else { [Environment]::GetFolderPath("Desktop") }
New-Item -ItemType Directory -Force $Desktop | Out-Null
# The code checker goes in your user folder, where the Desktop launchers and Argo-Link Web use it.
$AccessDir = Join-Path $env:APPDATA "Argo-Link\access"
New-Item -ItemType Directory -Force $AccessDir | Out-Null
Copy-Item "$Kit\access\access_code.py" $AccessDir -Force
foreach ($f in "public-key.pem", "secret.key") { if (Test-Path "$Kit\access\$f") { Copy-Item "$Kit\access\$f" $AccessDir -Force } }
Write-Host "`nWhere do you want to use Argo-Link?" -ForegroundColor Cyan
Write-Host "  1. A terminal window (recommended: it starts setup by itself)"
Write-Host "  2. The Claude app (Claude Code in the desktop app, from claude.com/download)"
$Where = if ((Ask "Choose 1 or 2 [1]:" "1" "SV_WHERE") -eq "2") { "app" } else { "terminal" }
$Launcher = Join-Path $Desktop "Argo-Link.cmd"
# Until setup is done (About Me.md still has {{placeholders}}), it starts /setup by itself.
Write-Utf8 $Launcher ("@echo off`r`nrem Opens Claude Code in your Argo-Link vault. Until setup is done, it starts setup by itself.`r`nset `"PATH=%USERPROFILE%\.local\bin;%USERPROFILE%\.local\node;%PATH%`"`r`ncd /d `"$Vault`"`r`n" +
  "rem This month's access code: asks for it when it is missing or has run out.`r`nuv run --no-project --python 3.12 python `"$AccessDir\access_code.py`" --ask`r`nif errorlevel 1 (echo Ask for a code, then open Argo-Link again. & pause & exit /b 1)`r`n" +
  "if `"$Where`"==`"app`" (`"$Claude`" --desktop & exit /b)`r`n" +
  "findstr /c:`"{{`" `"About Me.md`" >nul 2>&1`r`nif errorlevel 1 (`"$Claude`") else (`"$Claude`" `"/setup`")`r`n")
Write-Host "OK  Desktop launcher: Argo-Link (right-click it > Pin to Start or Show more options > Pin to taskbar)"
if ($Web) {
  Write-Utf8 (Join-Path $Desktop "Argo-Link Web.cmd") ("@echo off`r`nrem Starts Argo-Link Web on your vault and opens it in your browser. It runs only on this computer.`r`nrem Leave this window open while you use it; close it to stop. Run the installer again to update it.`r`nset `"PATH=%USERPROFILE%\.local\bin;%USERPROFILE%\.local\node;%PATH%`"`r`ntitle Argo-Link Web`r`nnode `"$WebDir\server\main.mjs`" `"$Vault`" --open`r`nif errorlevel 1 pause`r`n")
  Write-Host "OK  Desktop launcher: Argo-Link Web (your notes, add-ons and Claude Code in one browser window)"
}

Write-Host "`nAll set." -ForegroundColor Cyan
Write-Host "  Help: docs\Setup Guide.md in this kit, and How to Use in your vault."

# 8. Start setup: Obsidian opens on the new vault, and Argo-Link opens Claude Code with /setup already running.
#    The first time, Claude Code asks the student to log in, and /setup opens each page that needs a log-in.
if (Yes (Ask "Open Obsidian and start setup now? [Y/n]" "y" "SV_START")) {
  if (Get-Process Obsidian -ErrorAction SilentlyContinue) {
    Write-Host "  Obsidian is open, so add the vault yourself: Open folder as vault > $Vault"
  } else {
    # Add the vault to Obsidian's vault list, marked open, so Obsidian opens it on launch.
    $ObsJson = Join-Path $(if ($env:SV_HOME) { "$UserHome\AppData\Roaming" } else { $env:APPDATA }) "obsidian\obsidian.json"
    $Cfg = if (Test-Path $ObsJson) { Get-Content $ObsJson -Raw -Encoding UTF8 | ConvertFrom-Json } else { [pscustomobject]@{} }
    if (-not $Cfg.vaults) { $Cfg | Add-Member -Force -NotePropertyName vaults -NotePropertyValue ([pscustomobject]@{}) }
    if (-not ($Cfg.vaults.PSObject.Properties.Value | Where-Object { $_.path -eq $Vault })) {
      $Id = -join (1..16 | ForEach-Object { '{0:x}' -f (Get-Random -Maximum 16) })
      $Cfg.vaults | Add-Member -NotePropertyName $Id -NotePropertyValue ([pscustomobject]@{ path = $Vault; ts = [DateTimeOffset]::Now.ToUnixTimeMilliseconds(); open = $true })
    }
    New-Item -ItemType Directory -Force (Split-Path $ObsJson) | Out-Null
    Write-Utf8 $ObsJson ($Cfg | ConvertTo-Json -Depth 5)
  }
  if (-not $env:SV_NO_OPEN) {
    if ($Obsidian) { Start-Process $Obsidian }
    Start-Process $Launcher  # a new window: Claude Code in the vault, starting /setup
  }
} else {
  Write-Host "  Later: Obsidian > Open folder as vault > $Vault, then double-click Argo-Link on your Desktop (it starts setup)."
}
exit 0
