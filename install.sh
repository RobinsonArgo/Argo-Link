#!/bin/zsh
# Argo-Link installer (Mac). Run it from the kit folder, or double-click
# "Install Argo-Link.command". Safe to run again: it never overwrites your
# notes, and on an existing vault it only refreshes the kit's own files in .claude/.
#
# Answers can be preset for testing: SV_VAULT (path), SV_DAILY (y/n), SV_UV (y/n),
# SV_INSTALL_CLAUDE (y/n), SV_INSTALL_OBSIDIAN (y/n), SV_NODE (y/n), SV_PLUGINS (y/n).
# SV_APPS replaces /Applications. SV_WHERE (1 Terminal, 2 the app). SV_START (y/n) opens Obsidian and setup at the end; SV_NO_OPEN=1 does everything but open them.
# SV_WEB (y/n) adds Argo-Link Web; SV_WEB_ALWAYS (y/n) starts it at login; SV_NO_NPM=1 copies it without downloading its one helper package.
# SV_NO_LAUNCHD=1 writes the 7am job but doesn't load it. SV_IMPORT (y/n) brings in past chats and documents.
# STUDY_VAULT_HOME replaces $HOME (for testing in a sandbox). SV_CODE is the access code.
set -u
KIT="${0:A:h}"
H="${STUDY_VAULT_HOME:-$HOME}"
VERSION="$(cat "$KIT/VERSION" 2>/dev/null || echo dev)"

bold() { print -P "%B$1%b"; }
ask() {  # ask "question" "default" PRESET_VAR  -> sets REPLY
  local preset="${(P)3:-}"
  if [[ -n "$preset" ]]; then REPLY="$preset"; print "$1 $REPLY"; return; fi
  read "REPLY?$1 "
  [[ -z "$REPLY" ]] && REPLY="$2"
}
yes() { [[ "$1" == [yY]* ]]; }

bold "\nArgo-Link $VERSION\n"
[[ "$(uname)" == Darwin ]] || { print "This installer is for Mac only for now."; exit 1; }

# 0. This month's access code, before anything is installed. It is checked on this computer (access/access_code.py).
access() { HOME="$H" python3 "$KIT/access/access_code.py" "$@"; }
if ! access --check >/dev/null; then
  bold "Argo-Link needs an access code."
  print "Type the 6-digit code, or paste the long one that starts with ARGO-, and press Return."
  for try in 1 2 3; do
    ask "Access code:" "" SV_CODE
    access --save "$REPLY" && break
    [[ $try == 3 || -n "${SV_CODE:-}" ]] && { print "Nothing was installed. Ask for a code, then run this again."; exit 1; }
  done
fi
access --check  # says so when the code runs out within a week

# 1. Claude Code
CLAUDE_BIN="$(command -v claude 2>/dev/null || true)"
[[ -z "$CLAUDE_BIN" && -x "$H/.local/bin/claude" ]] && CLAUDE_BIN="$H/.local/bin/claude"
if [[ -z "$CLAUDE_BIN" ]]; then
  bold "Claude Code isn't installed."
  print "It needs a paid Claude plan (Pro or Max) or an Anthropic Console account."
  ask "Install it now with Anthropic's official installer? [Y/n]" "y" SV_INSTALL_CLAUDE
  if yes "$REPLY"; then
    curl -fsSL https://claude.ai/install.sh | bash || { print "Claude Code didn't install. See docs/Setup Guide.md, then run this again."; exit 1; }
    CLAUDE_BIN="$H/.local/bin/claude"
  else
    print "Install Claude Code first (docs/Setup Guide.md), then run this again."; exit 1
  fi
fi
print "✓ Claude Code: $CLAUDE_BIN"

# 1b. Obsidian's official skills for Claude Code (Obsidian Markdown, Bases, Canvas, the Obsidian CLI, Defuddle), from obsidianmd/obsidian-skills
if yes "${SV_OBSIDIAN_SKILLS:-y}"; then
  if "$CLAUDE_BIN" plugin list 2>/dev/null | grep -q "obsidian@obsidian-skills"; then
    print "✓ Obsidian skills for Claude Code: already added"
  elif "$CLAUDE_BIN" plugin marketplace add obsidianmd/obsidian-skills >/dev/null 2>&1 && "$CLAUDE_BIN" plugin install obsidian@obsidian-skills >/dev/null 2>&1; then
    print "✓ Obsidian skills for Claude Code"
  else
    print "  Couldn't add Obsidian's skills. Later, in Claude Code, type: /plugin marketplace add obsidianmd/obsidian-skills"
  fi
fi

# 2. Obsidian (free; no paid Sync needed)
APPS="${SV_APPS:-/Applications}"
[[ -w "$APPS" ]] || APPS="$H/Applications"  # not an admin: install just for this user
if [[ -n "${SV_APPS:-}" ]]; then HAVE_OBSIDIAN="$([[ -d "$APPS/Obsidian.app" ]] && echo 1)"  # test: look only in SV_APPS
else HAVE_OBSIDIAN="$([[ -d /Applications/Obsidian.app || -d "$H/Applications/Obsidian.app" ]] && echo 1)"; fi
if [[ -z "$HAVE_OBSIDIAN" ]]; then
  bold "Obsidian isn't installed."
  ask "Install Obsidian (free, about 230 MB) from its official GitHub releases? [Y/n]" "y" SV_INSTALL_OBSIDIAN
  if yes "$REPLY"; then
    URL="$(curl -fsSL https://api.github.com/repos/obsidianmd/obsidian-releases/releases/latest |
      grep -o '"browser_download_url": *"[^"]*/Obsidian-[0-9.]*\.dmg"' | head -1 | sed 's/.*"\(https[^"]*\)"/\1/')"
    TMP="$(mktemp -d)"
    if [[ -n "$URL" ]] && print "Downloading $URL" && curl -fL --progress-bar -o "$TMP/Obsidian.dmg" "$URL"; then
      MNT="$(hdiutil attach -nobrowse -readonly "$TMP/Obsidian.dmg" | awk -F'\t' '/\/Volumes\// {print $NF}' | tail -1)"
      mkdir -p "$APPS" && cp -R "$MNT/Obsidian.app" "$APPS/" && print "✓ Obsidian installed in $APPS"
      hdiutil detach -quiet "$MNT"
    else
      print "Couldn't download Obsidian. Get it from https://obsidian.md/download instead."
      open "https://obsidian.md/download"
    fi
    rm -rf "$TMP"
  else
    print "Get Obsidian later from https://obsidian.md/download (it's free)."
  fi
else
  print "✓ Obsidian"
fi

# 3. Where the vault goes
ICLOUD="$H/Library/Mobile Documents/iCloud~md~obsidian/Documents"
bold "\nWhere should your vault go?"
print "  1) $H/Argo-Link  (recommended: works with the 7am job without extra permissions)"
[[ -d "$ICLOUD" ]] && print "  2) iCloud Drive, Obsidian folder  (free sync to Obsidian on your iPhone)"
print "  3) Somewhere else"
ask "Choose 1, 2 or 3 [1]:" "1" SV_VAULT_CHOICE
case "$REPLY" in
  2) VAULT="$ICLOUD/Argo-Link" ;;
  3) read "VAULT?Full path for the vault folder: "; VAULT="${VAULT/#\~/$H}" ;;
  *) VAULT="$H/Argo-Link" ;;
esac
[[ -n "${SV_VAULT:-}" ]] && VAULT="$SV_VAULT"

# 4. Copy the vault
if [[ -f "$VAULT/.claude/scripts/vault_hooks.py" ]]; then
  bold "\nUpdating the kit's files in your existing vault (your notes stay as they are)."
  rsync -a --exclude "logs/" --exclude "config.json" "$KIT/vault/.claude/" "$VAULT/.claude/"
  # Notes a newer kit added (Improvement Goals, Learn and Do...) are copied in; nothing you already have is replaced.
  rsync -a --ignore-existing --exclude "obsidian-config/" --exclude ".claude/" --exclude "raw/" "$KIT/vault/" "$VAULT/"
else
  bold "\nCreating your vault at $VAULT"
  mkdir -p "$VAULT"
  rsync -a --ignore-existing --exclude "obsidian-config/" "$KIT/vault/" "$VAULT/"
  [[ -d "$VAULT/.obsidian" ]] || cp -R "$KIT/vault/obsidian-config" "$VAULT/.obsidian"
fi
# Newer Obsidian hides the ribbon (the icon strip on the far left) in new vaults. Vaults installed before the kit
# set it get the kit's appearance (ribbon on, Rho Zero theme), but only if they have no appearance settings of their own.
[[ -d "$VAULT/.obsidian" && ! -f "$VAULT/.obsidian/appearance.json" ]] && cp "$KIT/vault/obsidian-config/appearance.json" "$VAULT/.obsidian/appearance.json"
[[ -f "$VAULT/.mcp.json" ]] || cp "$KIT/vault/.mcp.json" "$VAULT/.mcp.json"  # MCP servers (Context7, Playwright)
# Windows has its own hook settings, MCP config and To Do job; a Mac vault doesn't need them.
rm -f "$VAULT/.claude/settings.windows.json" "$VAULT/.claude/scripts/run_todo.ps1" "$VAULT/.mcp.windows.json"
chmod +x "$VAULT/.claude/scripts/"*.sh "$VAULT/.claude/scripts/"*.py
print "✓ Vault ready"

# 4b. Obsidian plugins the vault turns on (obsidian-plugins.txt), downloaded the way Obsidian does:
# the GitHub release matching the version in each plugin's manifest. Plugins already there are kept.
if yes "${SV_PLUGINS:-y}" && [[ -f "$KIT/obsidian-plugins.txt" ]]; then
  GOT=0
  while read -r id repo; do
    [[ -z "$id" || "$id" == \#* ]] && continue
    dir="$VAULT/.obsidian/plugins/$id"
    [[ -f "$dir/main.js" ]] && continue
    grep -q "\"$id\"" "$VAULT/.obsidian/community-plugins.json" 2>/dev/null || continue
    ver="$(curl -fsSL "https://raw.githubusercontent.com/$repo/HEAD/manifest.json" | sed -n 's/.*"version": *"\([^"]*\)".*/\1/p' | head -1)"
    base="https://github.com/$repo/releases/download/$ver"
    mkdir -p "$dir"
    if [[ -n "$ver" ]] && curl -fsSL -o "$dir/main.js" "$base/main.js" && curl -fsSL -o "$dir/manifest.json" "$base/manifest.json"; then
      curl -fsSL -o "$dir/styles.css" "$base/styles.css" 2>/dev/null || rm -f "$dir/styles.css"
      # Bright Career also ships the search it runs while Obsidian is closed (step 6c).
      [[ "$id" == bright-career ]] && { curl -fsSL -o "$dir/career-run.mjs" "$base/career-run.mjs" 2>/dev/null || rm -f "$dir/career-run.mjs"; }
      GOT=$((GOT + 1))
    else
      rm -f "$dir/main.js"
      print "  Couldn't download the $id plugin. Add it later: Obsidian → Settings → Community plugins → Browse."
    fi
  done < "$KIT/obsidian-plugins.txt"
  print "✓ Obsidian plugins: $GOT downloaded (Homepage, Tasks, Spaced Repetition, Omnisearch, Calendar, LaTeX Suite, Advanced Tables, Excalidraw, Rho Network, Nebula, BRAT, Bright Anatomy, Bright Classes, Bright Career, Bright Markets)"
fi
# 4c. Obsidian themes (obsidian-themes.txt), downloaded the way Obsidian does: manifest.json and theme.css from the repo.
if yes "${SV_PLUGINS:-y}" && [[ -f "$KIT/obsidian-themes.txt" ]]; then
  while IFS='|' read -r name repo; do
    [[ -z "$name" || "$name" == \#* ]] && continue
    dir="$VAULT/.obsidian/themes/$name"
    [[ -f "$dir/theme.css" ]] && continue
    mkdir -p "$dir"
    if curl -fsSL -o "$dir/manifest.json" "https://raw.githubusercontent.com/$repo/HEAD/manifest.json" &&
       curl -fsSL -o "$dir/theme.css" "https://raw.githubusercontent.com/$repo/HEAD/theme.css"; then
      print "✓ Obsidian theme: $name"
    else
      rm -rf "$dir"
      print "  Couldn't download the $name theme. Obsidian uses its default look; add it later in Settings → Appearance → Themes."
    fi
  done < "$KIT/obsidian-themes.txt"
fi

# 5. Background jobs (optional)
bold "\nEvery morning at 7, a background job can roll your To Do list forward and carry over unfinished work."
print "  Two more come with it and stay off until you turn them on during setup: research on your goals each night,"
print "  and a tidy of your open tabs and email twice a day."
ask "Set up the 7am job? [Y/n]" "y" SV_DAILY
DAILY=false
job() {  # job <label> <job name, or "" for To Do> <when, as launchd XML>
  local plist="$H/Library/LaunchAgents/$1.plist"
  cat > "$plist" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$1</string>
  <key>ProgramArguments</key><array><string>/bin/zsh</string><string>$VAULT/.claude/scripts/run_todo.sh</string>${2:+<string>$2</string>}</array>
  <key>StartCalendarInterval</key>$3
  <key>RunAtLoad</key><true/>
  <key>StandardOutPath</key><string>$VAULT/.claude/scripts/logs/launchd.log</string>
  <key>StandardErrorPath</key><string>$VAULT/.claude/scripts/logs/launchd.log</string>
</dict>
</plist>
EOF
  [[ -n "${SV_NO_LAUNCHD:-}" ]] && return 0
  launchctl bootout "gui/$(id -u)/$1" 2>/dev/null
  launchctl bootstrap "gui/$(id -u)" "$plist"
}
at() { print -n "<dict><key>Hour</key><integer>$1</integer><key>Minute</key><integer>$2</integer></dict>"; }
if yes "$REPLY"; then
  DAILY=true
  mkdir -p "$H/Library/LaunchAgents" "$VAULT/.claude/scripts/logs"
  job com.argolink.research research "$(at 21 30)"
  job com.argolink.tidy tidy "<array>$(at 12 30)$(at 18 0)</array>"
  if job com.argolink.todo "" "$(at 7 0)"; then
    if [[ -z "${SV_NO_LAUNCHD:-}" ]]; then
      print "✓ 7am job on (nightly research and the tidy start when you turn them on in setup)"
      [[ "$VAULT" == *"Mobile Documents"* || "$VAULT" == "$H/Documents"* || "$VAULT" == "$H/Desktop"* || "$VAULT" == "$H/Downloads"* ]] &&
        print "  Your vault is in a protected folder, so the job needs Full Disk Access: System Settings → Privacy & Security → Full Disk Access → + → /bin/zsh (press Cmd+Shift+G, type /bin/zsh)."
    else
      print "✓ 7am job written (not loaded, test mode)"
    fi
  fi
fi

# 6. Lecture transcription needs uv (optional)
if ! command -v uv >/dev/null 2>&1 && [[ ! -x "$H/.local/bin/uv" ]]; then
  bold "\nLecture transcription (record a class → transcript → notes) needs a small free tool called uv."
  ask "Install uv? [y/N]" "n" SV_UV
  yes "$REPLY" && { curl -LsSf https://astral.sh/uv/install.sh | sh && print "✓ uv installed"; }
fi

# 6b. Node.js, for the Playwright MCP server (Claude's own browser for public pages) and for Argo-Link Web. Optional.
WEB=false
if [[ -d "$KIT/web" ]]; then
  bold "\nArgo-Link Web shows your notes, your Bright add-ons and Claude Code together in one browser window."
  print "  It runs only on this computer, on the same vault folder, so Obsidian keeps working next to it."
  ask "Add Argo-Link Web? [Y/n]" "y" SV_WEB
  yes "$REPLY" && WEB=true
fi
if ! command -v npx >/dev/null 2>&1 && [[ ! -x "$H/.local/bin/npx" ]]; then
  bold "\nPlaywright (lets Claude open web pages in its own browser) and Argo-Link Web need Node.js, a free tool."
  ask "Install Node.js just for you (no admin password)? [Y/n]" "y" SV_NODE
  if yes "$REPLY"; then
    NV="$(curl -fsSL https://nodejs.org/dist/index.json | python3 -c 'import json,sys; print(next(r["version"] for r in json.load(sys.stdin) if r["lts"]))' 2>/dev/null)"
    ARCH="$([[ "$(uname -m)" == arm64 ]] && echo arm64 || echo x64)"
    FILE="node-$NV-darwin-$ARCH.tar.gz"
    TMP="$(mktemp -d)"
    if [[ -n "$NV" ]] && curl -fsSL -o "$TMP/$FILE" "https://nodejs.org/dist/$NV/$FILE" &&
       curl -fsSL "https://nodejs.org/dist/$NV/SHASUMS256.txt" | grep " $FILE\$" | (cd "$TMP" && shasum -a 256 -c -s -); then
      rm -rf "$H/.local/share/node" && mkdir -p "$H/.local/share/node" "$H/.local/bin"
      tar -xzf "$TMP/$FILE" -C "$H/.local/share/node" --strip-components 1
      for b in node npm npx; do ln -sf "$H/.local/share/node/bin/$b" "$H/.local/bin/$b"; done
      print "✓ Node.js $NV"
    else
      print "Couldn't install Node.js. Playwright and Argo-Link Web stay off until you install it from https://nodejs.org (LTS)."
    fi
    rm -rf "$TMP"
  fi
fi

# 6c. Bright Career's search, every 30 minutes even with Obsidian closed. It only searches while the add-on's
# search window is on, and steps aside while Obsidian is open. Needs Node.js and the background jobs.
CAREER_RUN="$VAULT/.obsidian/plugins/bright-career/career-run.mjs"
NODE_BIN="$(PATH="$H/.local/bin:$PATH" command -v node 2>/dev/null || true)"
if $DAILY && [[ -f "$CAREER_RUN" && -n "$NODE_BIN" ]]; then
  CPLIST="$H/Library/LaunchAgents/com.brightcareer.search.plist"
  mkdir -p "$H/Library/Logs"
  cat > "$CPLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>com.brightcareer.search</string>
  <key>ProgramArguments</key><array><string>$NODE_BIN</string><string>$CAREER_RUN</string><string>$VAULT</string></array>
  <key>StartInterval</key><integer>1800</integer>
  <key>RunAtLoad</key><true/>
  <key>StandardOutPath</key><string>$H/Library/Logs/bright-career.log</string>
  <key>StandardErrorPath</key><string>$H/Library/Logs/bright-career.log</string>
</dict>
</plist>
EOF
  if [[ -z "${SV_NO_LAUNCHD:-}" ]]; then
    launchctl bootout "gui/$(id -u)/com.brightcareer.search" 2>/dev/null
    launchctl bootstrap "gui/$(id -u)" "$CPLIST" && print "✓ Bright Career searches in the background while its search window is on"
  fi
fi

# 6b2. Argo-Link Web: the app goes in your user folder (not the vault), with a Desktop shortcut that starts it.
WEBDIR="$H/.local/share/argo-link-web"
if $WEB; then
  export PATH="$H/.local/bin:$PATH"
  if [[ -z "${SV_NO_NPM:-}" ]] && ! command -v npm >/dev/null 2>&1; then
    print "Argo-Link Web needs Node.js. Install it from https://nodejs.org (LTS), then run this installer again."; WEB=false
  else
    mkdir -p "$WEBDIR"
    rsync -a --delete --exclude node_modules --exclude tests "$KIT/web/" "$WEBDIR/"
    if [[ -n "${SV_NO_NPM:-}" ]]; then :
    elif [[ -f "$WEBDIR/public/build/main.js" && -f "$WEBDIR/server/main.mjs" ]]; then
      (cd "$WEBDIR" && npm install --omit=dev --no-audit --no-fund >/dev/null 2>&1) || { print "Couldn't download Argo-Link Web's helper package (are you online?). Run this installer again later."; WEB=false; }
    else  # a copy straight from GitHub isn't built yet: build it here (about a minute)
      print "  Building Argo-Link Web (about a minute)..."
      (cd "$WEBDIR" && npm install --no-audit --no-fund >/dev/null 2>&1 && node build.mjs >/dev/null 2>&1) || { print "Couldn't build Argo-Link Web (are you online?). Run this installer again later."; WEB=false; }
    fi
  fi
fi

# 6c. Bring in what the student already has, only if they say yes
bold "\nArgo-Link can copy what's already on this computer into your vault, so Claude knows you from the first day:"
print "  your past Claude Code and Codex chats, Claude.ai and ChatGPT exports, and documents (PDFs, Word, slides,"
print "  notes) from Documents, Desktop, Downloads and your cloud drive folders. If you say yes, setup also reads your school email, Google"
print "  Drive and Canvas once you connect them, and turns all of it into notes: your classes, schedule, projects,"
print "  skills and resume. It only copies: nothing leaves this computer, and the originals aren't changed."
print "  Then it sets up your add-ons for you (Career profile, Classes study hours, Markets watch list, Anatomy areas)"
print "  and looks up the companies, fields and programs you're aiming for. Searches name only those, never you."
print "  (macOS may ask to let Terminal see those folders. Click OK.)\n"
STUDY_VAULT_HOME="$H" python3 "$VAULT/.claude/scripts/import_history.py" "$VAULT" --scan
ask "Bring all of this into your vault? [y/N]" "n" SV_IMPORT
IMPORT=false
if yes "$REPLY"; then
  STUDY_VAULT_HOME="$H" python3 "$VAULT/.claude/scripts/import_history.py" "$VAULT" && IMPORT=true
  print "  Chats in chat apps: ask for your data export (Claude: Settings → Privacy → Export data; ChatGPT: Settings → Data controls → Export data)."
  print "  When the email comes, download the zip and say \"bring in my chats\" to Argo-Link. It finds the zip in Downloads."
else
  print "  Skipped. You can say \"bring in my chats and documents\" to Argo-Link any time."
fi

# 7. Record what was installed, and add a Desktop launcher
cat > "$VAULT/.claude/scripts/install.json" <<EOF
{"kit_version": "$VERSION", "installed": "$(date +%F)", "vault": "$VAULT", "daily_job": $DAILY, "import_approved": $IMPORT}
EOF
mkdir -p "$H/Desktop"
# The code checker goes in your user folder, where the Desktop launchers and Argo-Link Web use it.
ACCESS="$H/.argo-link/access"
mkdir -p "$ACCESS" && cp "$KIT/access/access_code.py" "$ACCESS/"
for f in public-key.pem secret.key; do [[ -f "$KIT/access/$f" ]] && cp "$KIT/access/$f" "$ACCESS/"; done
bold "\nWhere do you want to use Argo-Link?"
print "  1. Terminal (recommended: it starts setup by itself)"
print "  2. The Claude app (Claude Code in the desktop app, from claude.com/download)"
ask "Choose 1 or 2 [1]:" "1" SV_WHERE
WHERE=terminal; [[ "$REPLY" == 2 ]] && WHERE=app
LAUNCHER="$H/Desktop/Argo-Link.command"
cat > "$LAUNCHER" <<EOF
#!/bin/zsh
# Opens Claude Code in your Argo-Link vault ($WHERE; run the installer again to switch). In Terminal, it starts setup by itself until setup is done.
export PATH="\$HOME/.local/bin:\$PATH"  # Node.js for Playwright, if the installer added it
cd "$VAULT" || exit 1
# This month's access code: asks for it when it is missing or has run out.
python3 "$ACCESS/access_code.py" --ask || { print "\nAsk for a code, then open Argo-Link again."; read -k1 "?Press any key to close."; exit 1; }
[[ "$WHERE" == app ]] && exec "$CLAUDE_BIN" --desktop
grep -q '{{' "About Me.md" 2>/dev/null && exec "$CLAUDE_BIN" "/setup"
exec "$CLAUDE_BIN"
EOF
chmod +x "$LAUNCHER"
print "✓ Desktop launcher: Argo-Link.command (drag it next to the Trash in your Dock)"
if $WEB; then
  cat > "$H/Desktop/Argo-Link Web.command" <<EOF
#!/bin/zsh
# Starts Argo-Link Web on your vault and opens it in your browser. It runs only on this computer.
# Leave this window open while you use it; close it to stop. Run the installer again to update it.
export PATH="\$HOME/.local/bin:\$PATH"
exec node "$WEBDIR/server/main.mjs" "$VAULT" --open
EOF
  chmod +x "$H/Desktop/Argo-Link Web.command"
  print "✓ Desktop launcher: Argo-Link Web.command (your notes, add-ons and Claude Code in one browser window)"
  # Optional: start it when you log in, so its address (and a browser bookmark to it) always works.
  ask "Keep Argo-Link Web running in the background, so a bookmark to it always opens? [Y/n]" "y" SV_WEB_ALWAYS
  WEBPLIST="$H/Library/LaunchAgents/com.argolink.web.plist"
  if yes "$REPLY"; then
    mkdir -p "${WEBPLIST:h}" "$H/.argo-link"
    cat > "$WEBPLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>com.argolink.web</string>
  <key>ProgramArguments</key><array><string>/bin/zsh</string><string>-c</string><string>export PATH="\$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:\$PATH"; exec node "$WEBDIR/server/main.mjs" "$VAULT"</string></array>
  <key>RunAtLoad</key><true/>
  <key>StandardOutPath</key><string>$H/.argo-link/web.log</string>
  <key>StandardErrorPath</key><string>$H/.argo-link/web.log</string>
</dict>
</plist>
EOF
    if [[ -z "${SV_NO_LAUNCHD:-}" ]]; then
      launchctl bootout "gui/$(id -u)/com.argolink.web" 2>/dev/null
      launchctl bootstrap "gui/$(id -u)" "$WEBPLIST" && print "✓ Argo-Link Web starts when you log in. Bookmark http://127.0.0.1:4848 in your browser (Cmd+D)."
    else
      print "✓ Argo-Link Web background job written (not loaded: SV_NO_LAUNCHD)"
    fi
  else
    [[ -z "${SV_NO_LAUNCHD:-}" ]] && launchctl bootout "gui/$(id -u)/com.argolink.web" 2>/dev/null
    rm -f "$WEBPLIST"
  fi
fi

bold "\nAll set."
print "  Help: docs/Setup Guide.md in this kit, and How to Use in your vault."

# 8. Start setup: Obsidian opens on the new vault, and Argo-Link opens Claude Code with /setup already running.
#    The first time, Claude Code asks the student to log in, and /setup opens each page that needs a log-in.
ask "Open Obsidian and start setup now? [Y/n]" "y" SV_START
OBS_JSON="$H/Library/Application Support/obsidian/obsidian.json"
OBS_RUNNING=""; [[ "$H" == "$HOME" ]] && pgrep -xq Obsidian && OBS_RUNNING=1  # a running Obsidian rewrites its vault list
if yes "$REPLY" && [[ -z "$OBS_RUNNING" ]]; then
  # Add the vault to Obsidian's vault list, marked open, so Obsidian opens it on launch (Obsidian must be closed).
  python3 - "$OBS_JSON" "$VAULT" <<'PY'
import json, os, secrets, sys, time
cfg, vault = sys.argv[1:]
data = json.load(open(cfg, encoding="utf-8")) if os.path.exists(cfg) else {}
vaults = data.setdefault("vaults", {})
if not any(v.get("path") == vault for v in vaults.values()):
    vaults[secrets.token_hex(8)] = {"path": vault, "ts": int(time.time() * 1000), "open": True}
os.makedirs(os.path.dirname(cfg), exist_ok=True)
json.dump(data, open(cfg, "w", encoding="utf-8"))
PY
fi
if yes "$REPLY"; then
  [[ -n "$OBS_RUNNING" ]] && print "  Obsidian is open, so add the vault yourself: Open folder as vault → $VAULT"
  if [[ -z "${SV_NO_OPEN:-}" ]]; then
    [[ -d "$APPS/Obsidian.app" ]] && open -a Obsidian
    open "$LAUNCHER"  # a new Terminal window: Claude Code in the vault, starting /setup
  fi
else
  print "  Later: Obsidian → Open folder as vault → $VAULT, then double-click Argo-Link on your Desktop (it starts setup)."
fi
exit 0
