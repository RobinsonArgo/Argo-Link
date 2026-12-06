"""Builds the Codex edition of Argo-Link from the kit, so both editions come from the same files.

    python3 codex/convert.py <output folder>

The output has the kit's layout (vault/, docs/, install.sh, build.sh ...), changed for OpenAI's Codex:
CLAUDE.md becomes AGENTS.md, .claude/scripts becomes .codex/scripts, skills and commands become
.agents/skills, hooks and MCP servers move to .codex/hooks.json and .codex/config.toml, and the
installers and 7am job use Codex. Files that differ too much to convert (the 7am job, the usage
report, README, Setup Guide, START HERE) live in codex/files/ and are copied over the result.

Every targeted replacement must match exactly once, and no mention of Claude may be left at the
end, so a change to the kit that the Codex edition doesn't cover stops the build instead of
shipping half-converted.
"""
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path

KIT = Path(__file__).resolve().parents[1]
FILES = KIT / "codex" / "files"
TEXT = {".md", ".py", ".sh", ".ps1", ".json", ".txt", ".js", ".cmd", ".command", ".yml", ".toml", "", ".ts", ".mts", ".mjs", ".css", ".html"}
LEAVE_OUT = {".git", "dist", "codex", "tests", "PLAN.md", ".DS_Store", "node_modules", ".github", "tools"}
BUILT = {"web/public/build", "web/server/main.mjs"}  # Argo-Link Web is built again from the converted files

# Kit files replaced by codex/files or not needed with Codex.
DROP = [
    "vault/.claude/settings.json", "vault/.claude/settings.windows.json", "vault/.mcp.json", "vault/.mcp.windows.json",
    "vault/.claude/scripts/claude_usage.py", "vault/.claude/scripts/run_todo.sh", "vault/.claude/scripts/run_todo.ps1",
    "vault/Claude Usage.md", "bootstrap.sh", "bootstrap.ps1", "publish.sh", "START HERE.txt", "README.md", "docs/Setup Guide.md",
]
MOVE = [
    ("vault/CLAUDE.md", "vault/AGENTS.md"),
    ("vault/.claude/scripts", "vault/.codex/scripts"),
    ("vault/.claude/skills", "vault/.agents/skills"),
    ("vault/output/Claude Sessions/Claude Sessions.md", "vault/output/Codex Sessions/Codex Sessions.md"),
    ("web/app/claude.ts", "web/app/codex.ts"),
]

CODEX_INSTALL_MAC = '''# 1. Codex
CODEX_BIN="$(command -v codex 2>/dev/null || true)"
[[ -z "$CODEX_BIN" && -x "$H/.local/bin/codex" ]] && CODEX_BIN="$H/.local/bin/codex"
if [[ -z "$CODEX_BIN" ]]; then
  bold "Codex isn't installed."
  print "It needs a ChatGPT plan that includes Codex (Plus, Pro, Business, Edu or Enterprise)."
  ask "Install it now with OpenAI's official installer? [Y/n]" "y" SV_INSTALL_CODEX
  if yes "$REPLY"; then
    curl -fsSL https://chatgpt.com/codex/install.sh | sh || { print "Codex didn't install. See docs/Setup Guide.md, then run this again."; exit 1; }
    CODEX_BIN="$H/.local/bin/codex"
  else
    print "Install Codex first (docs/Setup Guide.md), then run this again."; exit 1
  fi
fi
print "✓ Codex: $CODEX_BIN"

# 1b. Obsidian's official skills for Codex (Obsidian Markdown, Bases, Canvas, the Obsidian CLI, Defuddle), from obsidianmd/obsidian-skills
if yes "${SV_OBSIDIAN_SKILLS:-y}"; then
  if "$CODEX_BIN" plugin list 2>/dev/null | grep -q "obsidian@obsidian-skills *installed"; then
    print "✓ Obsidian skills for Codex: already added"
  elif "$CODEX_BIN" plugin marketplace add obsidianmd/obsidian-skills >/dev/null 2>&1; "$CODEX_BIN" plugin add obsidian@obsidian-skills >/dev/null 2>&1; then
    print "✓ Obsidian skills for Codex"
  else
    print "  Couldn't add Obsidian's skills. Later, in Terminal: codex plugin marketplace add obsidianmd/obsidian-skills, then codex plugin add obsidian@obsidian-skills"
  fi
fi

'''

CODEX_INSTALL_WIN = '''# 1. Codex
$CodexBin = Join-Path $env:LOCALAPPDATA "Programs\\OpenAI\\Codex\\bin"
$env:PATH = "$CodexBin;$env:PATH"
$Codex = (Get-Command codex -ErrorAction SilentlyContinue).Source
if (-not $Codex) {
  Write-Host "Codex isn't installed. It needs a ChatGPT plan that includes Codex (Plus, Pro, Business, Edu or Enterprise)."
  if (Yes (Ask "Install it now with OpenAI's official installer? [Y/n]" "y" "SV_INSTALL_CODEX")) {
    Invoke-RestMethod https://chatgpt.com/codex/install.ps1 | Invoke-Expression
    $Codex = (Get-Command codex -ErrorAction SilentlyContinue).Source
    if (-not $Codex) { $Codex = "$CodexBin\\codex.exe" }
  } else { Write-Host "Install Codex first (docs\\Setup Guide.md), then run this again."; exit 1 }
}
Write-Host "OK  Codex: $Codex"
# 1b. Obsidian's official skills for Codex (Obsidian Markdown, Bases, Canvas, the Obsidian CLI, Defuddle), from obsidianmd/obsidian-skills
if ($env:SV_OBSIDIAN_SKILLS -ne "n") {
  try {
    $have = (& $Codex plugin list 2>$null | Out-String) -match "obsidian@obsidian-skills\\s+installed"
    if ($have) { Write-Host "OK  Obsidian skills for Codex: already added" }
    else {
      & $Codex plugin marketplace add obsidianmd/obsidian-skills *> $null
      & $Codex plugin add obsidian@obsidian-skills *> $null
      if ($LASTEXITCODE -eq 0) { Write-Host "OK  Obsidian skills for Codex" } else { throw "failed" }
    }
  } catch { Write-Host "    Couldn't add Obsidian's skills. Later, in PowerShell: codex plugin marketplace add obsidianmd/obsidian-skills, then codex plugin add obsidian@obsidian-skills" }
}

'''

HOOKS_MAC = '''print "✓ Vault ready"
# Codex runs the vault's hooks (.codex/hooks.json) with the full path to this vault's scripts.
python3 - "$KIT/vault/.codex/hooks.json" "$VAULT/.codex/hooks.json" "$VAULT/.codex/scripts" <<'PY'
import json, sys
src, dst, scripts = sys.argv[1:]
text = open(src, encoding="utf-8").read().replace("{{SCRIPTS}}", json.dumps(scripts)[1:-1])
open(dst, "w", encoding="utf-8").write(text)
PY
# Codex loads a folder's settings and hooks only once that folder is trusted (by its full real path).
CFG="${CODEX_HOME:-$H/.codex}/config.toml"; mkdir -p "${CFG:h}"
grep -qF "${VAULT:A}" "$CFG" 2>/dev/null || printf "\n[projects.'%s']\ntrust_level = \\"trusted\\"\n" "${VAULT:A}" >> "$CFG"
'''

HOOKS_WIN = '''Write-Host "OK  Vault ready"
# Codex runs the vault's hooks (.codex\\hooks.json) with the full path to this vault's scripts (JSON needs \\\\ for \\).
$Hooks = (Get-Content "$Kit\\vault\\.codex\\hooks.json" -Raw -Encoding UTF8).Replace("{{SCRIPTS}}", ("$Vault\\.codex\\scripts" -replace '\\\\', '\\\\'))
Write-Utf8 "$Vault\\.codex\\hooks.json" $Hooks
# Codex loads a folder's settings and hooks only once that folder is trusted (by its full path).
$CodexCfg = Join-Path $(if ($env:CODEX_HOME) { $env:CODEX_HOME } else { "$HOME\\.codex" }) "config.toml"
New-Item -ItemType Directory -Force (Split-Path $CodexCfg) | Out-Null
if (-not ((Test-Path $CodexCfg) -and (Select-String -Path $CodexCfg -SimpleMatch $Vault -Quiet))) {
  [IO.File]::AppendAllText($CodexCfg, "`n[projects.'$Vault']`ntrust_level = `"trusted`"`n", (New-Object Text.UTF8Encoding $false))
}
'''

CODEX_SETUP_TOOLS = '''- **Gmail and Google Calendar** (needed for the To Do job's email and event checks) and **Google Drive** (class files): Codex gets these from ChatGPT's apps. If no Gmail or Google Calendar tools are available, have them type `/apps` in Codex (or go to chatgpt.com → Settings → Apps) and connect **Gmail**, **Google Calendar** and **Google Drive**, with the school Google account if school email is Gmail, then type `/exit` and reopen Argo-Link.
- **Canvas and other signed-in sites** (needed for "update my grades"): use the Playwright browser. Open Canvas in it and have the student sign in there themselves; the browser keeps the login, so it's needed only once. Never type a password for them.
- **How often you ask:** ask whether they want you to work without stopping to ask each step. If yes, tell them to type `/permissions` and pick the mode they're comfortable with (you can't change it for them). Passwords, purchases and account creation stay with them in every mode.
- **Hooks:** if `/hooks` shows Argo-Link's hooks as needing review, have them open `/hooks` and trust them: one guards the source files, one keeps the index and links current, and one runs the daily opening routine.
'''

# (file, old, new): each old must appear exactly once in that file (after the moves, before the general replacements).
RULES = [
    # Installers
    ("install.sh", re.compile(r"# 1\. Claude Code\n.*?(?=# 2\. Obsidian)", re.S), CODEX_INSTALL_MAC),
    ("install.sh", '[[ -f "$VAULT/.mcp.json" ]] || cp "$KIT/vault/.mcp.json" "$VAULT/.mcp.json"  # MCP servers (Context7, Playwright)\n', ""),
    ("install.sh", 'rsync -a --exclude "logs/" --exclude "config.json" "$KIT/vault/.claude/" "$VAULT/.claude/"\n',
     'rsync -a --exclude "logs/" --exclude "config.json" "$KIT/vault/.claude/" "$VAULT/.claude/"\n  rsync -a "$KIT/vault/.agents/" "$VAULT/.agents/"\n'),
    ("install.sh", '# Windows has its own hook settings, MCP config and To Do job; a Mac vault doesn\'t need them.\nrm -f "$VAULT/.claude/settings.windows.json" "$VAULT/.claude/scripts/run_todo.ps1" "$VAULT/.mcp.windows.json"\n',
     '# Windows has its own MCP config and To Do job; a Mac vault doesn\'t need them.\nrm -f "$VAULT/.claude/config.windows.toml" "$VAULT/.claude/scripts/run_todo.ps1"\n'),
    ("install.sh", 'print "✓ Vault ready"\n', HOOKS_MAC),
    ("install.sh", 'exec "$CLAUDE_BIN" --desktop', 'exec "$CLAUDE_BIN" app .'),
    ("install.ps1", '`"$Claude`" --desktop', '`"$Claude`" app .'),
    ("install.sh", "Claude Code in the desktop app, from claude.com/download", "the Codex desktop app; it opens the installer if it's missing"),
    ("install.ps1", "Claude Code in the desktop app, from claude.com/download", "the Codex desktop app; it opens the installer if it's missing"),
    ("install.sh", 'exec "$CLAUDE_BIN" "/setup"', "exec \"$CLAUDE_BIN\" '\\$setup'"),
    ("install.ps1", '`"$Claude`" `"/setup`"', '`"$Codex`" `"`$setup`"'),
    ("install.sh", "it only refreshes the kit's own files in .claude/.", "it only refreshes the kit's own files in .codex/ and .agents/."),
    ("install.ps1", re.compile(r"# 1\. Claude Code\n.*?(?=# 2\. uv and Python)", re.S), CODEX_INSTALL_WIN),
    ("install.ps1", 'robocopy "$Kit\\vault\\.claude" "$Vault\\.claude" /E /XD logs /XF config.json /NFL /NDL /NJH /NJS /NP | Out-Null\n',
     'robocopy "$Kit\\vault\\.claude" "$Vault\\.claude" /E /XD logs /XF config.json /NFL /NDL /NJH /NJS /NP | Out-Null\n'
     '  robocopy "$Kit\\vault\\.agents" "$Vault\\.agents" /E /NFL /NDL /NJH /NJS /NP | Out-Null\n'),
    ("install.ps1", re.compile(r"# Windows uses its own hook settings and To Do job; remove the Mac versions\.\n.*?Remove-Item \"\$Vault\\\.mcp\.windows\.json\" -ErrorAction SilentlyContinue\n", re.S),
     '# Windows uses its own MCP config and To Do job; remove the Mac versions.\n'
     'if (Test-Path "$Vault\\.claude\\config.windows.toml") { Move-Item -Force "$Vault\\.claude\\config.windows.toml" "$Vault\\.claude\\config.toml" }\n'
     'Remove-Item "$Vault\\.claude\\scripts\\run_todo.sh" -ErrorAction SilentlyContinue\n'),
    ("install.ps1", 'Write-Host "OK  Vault ready"\n', HOOKS_WIN),
    ("install.ps1", "refreshes the kit's own files in .claude\\.", "refreshes the kit's own files in .codex\\ and .agents\\."),
    ("install.ps1", "SV_INSTALL_CLAUDE (y/n)", "SV_INSTALL_CODEX (y/n)"),
    ("install.sh", "SV_INSTALL_CLAUDE (y/n)", "SV_INSTALL_CODEX (y/n)"),
    # Build: names and the per-system config files
    ("build.sh", 'local name="Argo-Link for $1"', 'local name="Argo-Link for Codex ($1)"'),
    ("build.sh", 'build Mac "settings.windows.json" "run_todo.ps1" ".mcp.windows.json" --', 'build Mac "config.windows.toml" "run_todo.ps1" --'),
    ("build.sh", 'chmod +x "$KIT/dist/Argo-Link for Mac/install.sh" "$KIT/dist/Argo-Link for Mac/Install Argo-Link.command"',
     'chmod +x "$KIT/dist/Argo-Link for Codex (Mac)/install.sh" "$KIT/dist/Argo-Link for Codex (Mac)/Install Argo-Link.command"'),
    ("build.sh", re.compile(r"# Windows gets only its own hook settings.*?\nW=\"\$KIT/dist/Argo-Link for Windows\"\n.*?\.mcp\.json\"\n", re.S),
     '# Windows gets its own MCP config (npx through cmd /c).\nW="$KIT/dist/Argo-Link for Codex (Windows)"\nmv -f "$W/vault/.claude/config.windows.toml" "$W/vault/.claude/config.toml"\n'),
    ("build.sh", 'ditto -c -k --sequesterRsrc --keepParent "Argo-Link for $s" "Argo-Link for $s $VER.zip"',
     'ditto -c -k --sequesterRsrc --keepParent "Argo-Link for Codex ($s)" "Argo-Link for Codex ($s) $VER.zip"'),
    ("build.sh", 'print "Zips:  $KIT/dist/Argo-Link for Mac $VER.zip and ...for Windows $VER.zip"',
     'print "Zips:  $KIT/dist/Argo-Link for Codex (Mac) $VER.zip and ...(Windows) $VER.zip"'),
    # Opening routine: Codex has no Monitor tool, keeps sessions elsewhere, and reaches Canvas through Playwright
    ("vault/.claude/scripts/open-prompt.md", "(use Monitor with an until-loop)", "(check every 30 seconds with a short shell loop)"),
    ("vault/.claude/scripts/open-prompt.md", "Chrome with Claude in Chrome is available and signed in to Canvas",
     "the Playwright browser is available and signed in to Canvas"),
    ("vault/.claude/scripts/open-prompt.md", "the most recent earlier session in this vault's `~/.claude/projects/` folder",
     "the most recent earlier Codex session for this vault (in `~/.codex/sessions/YYYY/MM/DD/`, the files whose first line has this vault as its `cwd`)"),
    # Rules: run the opening routine even if the student hasn't trusted the hooks yet
    ("vault/CLAUDE.md", "\n\n## Layout\n",
     "\n\n**Start of every session:** if Argo-Link's SessionStart hook gave you no message, run `echo '{}' | python3 .claude/scripts/vault_hooks.py open` "
     "before answering and follow what it prints (it prints nothing once today's routine has started). Then tell the student to type `/hooks` and trust Argo-Link's hooks, "
     "so this runs by itself.\n\n## Layout\n"),
    # Rules: the tools table
    ("vault/CLAUDE.md", "| Gmail, Google Calendar, Google Drive (claude.ai connectors) |", "| Gmail, Google Calendar, Google Drive (ChatGPT apps, `/apps`) |"),
    ("vault/CLAUDE.md", re.compile(r"\| Claude in Chrome \| Any site.*?\n\| Playwright \(`\.mcp\.json`\) \|.*?\n", re.S),
     "| Playwright (`.codex/config.toml`) | Codex's own browser, for public pages and for any site the student signs in to there: Canvas, school email and portals, library databases. It keeps their logins, so they sign in once, themselves, when a task first needs a site. Never type a password, and leave purchases, account creation and permission changes to the student |\n"),
    ("vault/CLAUDE.md", "| Context7 (`.mcp.json`) |", "| Context7 (`.codex/config.toml`) |"),
    ("vault/CLAUDE.md", "in Chrome (Claude in Chrome), read each class's scores", "in the Playwright browser (signed in to Canvas), read each class's scores"),
    ("vault/CLAUDE.md", "the Canvas modules through Claude in Chrome if the student is signed in", "the Canvas modules through the Playwright browser if the student is signed in there"),
    # Setup skill: connecting tools
    ("vault/.claude/skills/setup/SKILL.md", re.compile(r"- \*\*Gmail and Google Calendar\*\*.*?(?=- \*\*Playwright and Context7\*\*)", re.S), CODEX_SETUP_TOOLS),
    ("vault/.claude/skills/setup/SKILL.md", "if they use Canvas and Claude in Chrome is available and signed in,", "if they use Canvas and the Playwright browser is signed in to it,"),
    ("vault/.claude/skills/guide/SKILL.md", "a Canvas page (Claude in Chrome)", "a Canvas page (the Playwright browser)"),
    # Student notes
    ("vault/How to Use.md", "Connect your tools if `/setup` asks: Gmail, Calendar and Drive at claude.ai, and Claude in Chrome for Canvas (type `/chrome` and turn it on by default).",
     "Connect your tools if `/setup` asks: Gmail, Calendar and Drive through ChatGPT's apps (type `/apps`), and sign in to Canvas once in Codex's browser. The first time, also trust the folder and its hooks (`/hooks`)."),
    ("vault/How to Use.md", "Type `/usage` in Claude Code to see your plan's live limits.", "Type `/status` in Codex to see your plan's live limits."),
    ("vault/How to Use.md", "- Can't reach Canvas: make sure Chrome is open and the Claude extension is signed in, then type `/chrome`.",
     "- Can't reach Canvas: ask Codex to open Canvas in its browser, then sign in in that window."),
    ("vault/Skills and Commands.md", "Type a slash command (like `/guide`) in Claude Code, or just say the phrase.",
     "Type a skill with a `$` (like `/guide`) in Claude Code, or pick it from `/skills`, or just say the phrase."),
    ("vault/Skills and Commands.md", "| `/usage` | Your plan's live usage limits |", "| `/status` | Your plan's live usage limits |"),
    ("vault/Skills and Commands.md", "| `/chrome` | Connect Claude to Chrome (needed for Canvas). Choose to turn it on by default |",
     "| `/apps` | Connect Gmail, Google Calendar and Google Drive |\n| `/hooks` | Review and trust Argo-Link's hooks (once, the first time) |"),
    ("vault/Skills and Commands.md", "| `/mcp` | See which tools (Gmail, Calendar, Drive, Playwright…) are connected |", "| `/mcp` | See which tools (Playwright, Context7) are connected |"),
    ("vault/.claude/scripts/vault_index.py", '".trash", ".claude"', '".trash", ".claude", ".agents"'),
    ("vault/.claude/scripts/vault_hooks.py", '".trash", ".claude"', '".trash", ".claude", ".agents"'),
    ("docs/Obsidian without Sync.md", "iCloud keeps the `.claude` folder in sync too.", "iCloud keeps the `.codex` and `.agents` folders in sync too."),
    # Past chats: the Codex edition names only Codex and ChatGPT (the importer still reads any other assistant's chats it finds).
    ("install.sh", "your past Claude Code and Codex chats, Claude.ai and ChatGPT exports, and documents", "your past Codex chats and other AI chats on this computer, ChatGPT exports, and documents"),
    ("install.sh", "(Claude: Settings → Privacy → Export data; ChatGPT:", "(ChatGPT:"),
    ("install.ps1", "your past Claude Code and Codex chats, Claude.ai and ChatGPT exports, and documents", "your past Codex chats and other AI chats on this computer, ChatGPT exports, and documents"),
    ("install.ps1", "(Claude: Settings, Privacy, Export data; ChatGPT:", "(ChatGPT:"),
    # Argo-Link Web: the panel runs Codex.
    ("web/app/setup.ts", 'how.createEl("code", { text: "curl -fsSL https://claude.ai/install.sh | bash" });', 'how.createEl("code", { text: "curl -fsSL https://chatgpt.com/codex/install.sh | sh" });'),
    ("web/app/setup.ts", 'how.createEl("code", { text: "irm https://claude.ai/install.ps1 | iex" });', 'how.createEl("code", { text: "npm install -g @openai/codex" });'),
    ("web/server/term.ts", 'path.join(home, ".local", "bin"), path.join(home, ".claude", "local"), path.join(home, ".claude", "bin"),', 'path.join(home, ".local", "bin"), path.join(home, ".codex", "bin"),'),
    ("access/START HERE.md", "- **A paid Claude plan** (Pro or Max). Claude Code needs it; you sign in yourself during setup.",
     "- **A ChatGPT plan that includes Codex** (Plus, Pro, Business, Edu or Enterprise). You sign in yourself during setup."),
    ("vault/Tools.md", "| **Claude Code** | Anthropic's assistant that works inside your vault folder: it reads and writes your notes and runs the skills. Open it with **Argo-Link** on your Desktop | A paid Claude plan (Pro or Max) | Yes |",
     "| **Codex** | OpenAI's assistant that works inside your vault folder: it reads and writes your notes and runs the skills. Open it with **Argo-Link** on your Desktop | A ChatGPT plan that includes Codex | Yes |"),
    ("vault/Tools.md", "| **The Claude app** | Claude Code in Anthropic's desktop app, if you chose it when installing |", "| **The Codex app** | Codex in OpenAI's desktop app, if you chose it when installing |"),
    ("vault/Tools.md", re.compile(r"\| \*\*Claude in Chrome\*\* \|.*?\n"), ""),
    ("vault/Tools.md", "| Connect them at claude.ai (Settings → Connectors) |", "| Turn them on with `/apps` in Codex |"),
    ("vault/Tools.md", "| **Playwright** | Public web pages in Claude's own browser, for research with no login | Already set up; needs Node.js, which the installer offers |",
     "| **Playwright** | Codex's own browser: public web pages, and Canvas and school sites once you sign in there yourself | Already set up; needs Node.js, which the installer offers |"),
    ("vault/Skills and Commands.md", "Copies new Claude Code, Codex, Claude.ai and ChatGPT chats", "Copies new Codex chats, other AI chats on this computer and ChatGPT exports"),
    ("vault/CLAUDE.md", "(Claude Code, Codex, Claude.ai, ChatGPT)", "(Codex, other coding assistants, ChatGPT)"),
    ("vault/CLAUDE.md", "new Claude Code and Codex chats and any Claude.ai or ChatGPT export zip", "new Codex and other coding-assistant chats and any ChatGPT export zip"),
    ("vault/.claude/skills/setup/SKILL.md", "Past Claude Code, Codex, Claude.ai and ChatGPT chats", "Past Codex, other coding-assistant and ChatGPT chats"),
    ("vault/.claude/skills/setup/SKILL.md", "their Claude.ai or ChatGPT history, tell them how to request each app's data export (Claude: Settings → Privacy → Export data; ChatGPT:", "their ChatGPT history, tell them how to request its data export (ChatGPT:"),
]

# Applied to every text file after the rules, in this order.
GENERAL = [
    (".claude/skills", ".agents/skills"), (".claude\\skills", ".agents\\skills"),
    (".claude", ".codex"), ("CLAUDE.md", "AGENTS.md"), ('"CLAUDE"', '"AGENTS"'),
    ("claude_usage.py", "codex_usage.py"), ("CLAUDE_BACKGROUND_JOB", "ARGO_BACKGROUND_JOB"), ("CLAUDE_BIN", "CODEX_BIN"),
    ("claude -p", "codex exec"), ("Claude Code", "Codex"), ("Claude Usage", "Codex Usage"), ("Claude Sessions", "Codex Sessions"),
    ("claude-session", "codex-session"), ("Claude session", "Codex session"), ("Claude in Chrome", "the Playwright browser"),
    ("`AskUserQuestion`", "numbered choices in the chat (the student answers with the numbers)"),
    ("Claude", "Codex"), ("  - claude\n", "  - codex\n"),
]
WEB_GENERAL = [("claude", "codex")]  # in Argo-Link Web only: the program's name, and the panel's own names in the code
SLASH = re.compile(r"(?<![\w/.\\])/(setup|teach|guide|photo|todo)\b")  # skills are typed with $ in Codex
LEFTOVER = re.compile(r"claude|anthropic", re.I)
# Copied as they are: the importer reads each assistant's own chat folders (~/.claude, ~/.codex) by their real names.
VERBATIM = {"vault/.codex/scripts/import_history.py"}


def convert(out):
    if out.exists():
        shutil.rmtree(out)
    shutil.copytree(KIT, out, ignore=lambda d, names: [n for n in names if n in LEAVE_OUT or n.endswith(".zip")
                                                       or (Path(d) / n).relative_to(KIT).as_posix() in BUILT])
    for rel in DROP:
        (out / rel).unlink(missing_ok=rel == "publish.sh")  # publish.sh is never in the GitHub copy
    for a, b in MOVE:
        (out / b).parent.mkdir(parents=True, exist_ok=True)
        shutil.move(out / a, out / b)
        if not any((out / a).parent.iterdir()):
            (out / a).parent.rmdir()
    # Slash commands become skills: Codex runs project skills from .agents/skills.
    for cmd in sorted((out / "vault/.claude/commands").glob("*.md")):
        head, body = re.match(r"---\n(.*?)\n---\n(.*)", cmd.read_text(encoding="utf-8"), re.S).groups()
        body = body.replace("$ARGUMENTS", "Use anything the student typed after the skill's name.")
        skill = out / "vault/.agents/skills" / cmd.stem / "SKILL.md"
        skill.parent.mkdir(parents=True)
        skill.write_text(f"---\nname: {cmd.stem}\n{head}\n---\n{body}", encoding="utf-8")
    shutil.rmtree(out / "vault/.claude/commands")
    (out / "vault/.claude").rmdir()

    def where(rel):
        for a, b in MOVE:
            if rel == a or rel.startswith(a + "/"):
                return b + rel[len(a):]
        return rel

    for rel, old, new in RULES:
        p = out / where(rel)
        text = p.read_text(encoding="utf-8")
        n = len(old.findall(text)) if isinstance(old, re.Pattern) else text.count(old)
        if n != 1:
            sys.exit(f"codex/convert.py: rule for {rel} matched {n} times, not once: {str(getattr(old, 'pattern', old))[:80]!r}")
        text = old.sub(lambda m: new, text) if isinstance(old, re.Pattern) else text.replace(old, new)
        p.write_text(text, encoding="utf-8")

    for p in out.rglob("*"):
        if p.is_file() and p.suffix in TEXT and p.relative_to(out).as_posix() not in VERBATIM:
            text = p.read_text(encoding="utf-8")
            for old, new in GENERAL + (WEB_GENERAL if p.relative_to(out).parts[0] == "web" else []):
                text = text.replace(old, new)
            p.write_text(SLASH.sub(r"$\1", text), encoding="utf-8")
    shutil.copytree(FILES, out, dirs_exist_ok=True)
    (out / "vault/.codex/scripts/run_todo.sh").chmod(0o755)

    left = [f"{p.relative_to(out)}:{i}: {line.strip()[:100]}" for p in sorted(out.rglob("*")) if p.is_file() and p.suffix in TEXT
            and p.relative_to(out).as_posix() not in VERBATIM for i, line in enumerate(p.read_text(encoding="utf-8").splitlines(), 1) if LEFTOVER.search(line)]
    left += [str(p.relative_to(out)) for p in out.rglob("*") if LEFTOVER.search(p.name)]
    if left:
        sys.exit("codex/convert.py: Claude is still mentioned in the Codex edition:\n" + "\n".join(left))
    # Build Argo-Link Web from the converted files, with the kit's own build packages (a kit that never installed them ships the source).
    packages = KIT / "web" / "node_modules"
    if packages.exists():
        link = out / "web" / "node_modules"
        os.symlink(packages, link, target_is_directory=True)
        try:
            built = subprocess.run(["node", "build.mjs"], cwd=out / "web", capture_output=True, text=True)
        finally:
            link.unlink()
        if built.returncode:
            sys.exit("codex/convert.py: Argo-Link Web didn't build for the Codex edition:\n" + built.stderr[-1500:])
    print(f"Codex edition: {out}")


if __name__ == "__main__":
    convert(Path(sys.argv[1]).resolve())
