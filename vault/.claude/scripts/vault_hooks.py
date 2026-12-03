"""Claude Code hooks for an Argo-Link vault. Set up in the vault's .claude/settings.json.

    vault_hooks.py guard     # PreToolUse: blocks edits the vault's rules forbid
    vault_hooks.py reindex   # Stop: rebuilds wiki/Index.md if any note changed, then the self-connect check
    vault_hooks.py open      # SessionStart: the first session each day runs the opening routine

The vault is found from this file's location (<vault>/.claude/scripts/), so the
kit works wherever the student keeps the vault. A script run through Bash can
still get past the guard, because only simple shell commands are checked.
"""

import json
import os
import re
import subprocess
import sys
from datetime import date
from pathlib import Path

HERE = Path(__file__).resolve().parent
VAULT = HERE.parents[1]
SOURCES = VAULT / "raw/Sources"
SETTINGS = VAULT / ".obsidian"
INDEX = VAULT / "wiki/Index.md"
ABOUT = VAULT / "About Me.md"
LOGS = HERE / "logs"
OPEN_PROMPT = HERE / "open-prompt.md"
SKIP_DIRS = {".obsidian", ".trash", ".claude"}

SOURCES_MSG = "raw/Sources holds source documents, which the vault's rules say never to edit."
SETTINGS_MSG = "Obsidian is open and will overwrite its settings files. Quit Obsidian first."

BASH_SOURCES = re.compile(r"(\b(rm|del|truncate|Remove-Item|Set-Content)\b|\bsed\s+-i|>)[^|;&\n]*raw[\\/]Sources", re.I)
BASH_SETTINGS_WRITE = re.compile(r">|\bsed\s+-i|\b(tee|cp|mv|rm|python3?)\b")
HARMLESS_REDIRECT = re.compile(r"\d?>\s*/dev/null|\d>&\d")
PATCH_FILE = re.compile(r"^\*\*\* (Add File|Update File|Delete File|Move to): (.+)$", re.M)


def is_inside(path, folder):
    try:
        Path(path).relative_to(folder)
        return True
    except ValueError:
        return False


def obsidian_is_open():
    if os.name == "nt":
        out = subprocess.run(["tasklist", "/FI", "IMAGENAME eq Obsidian.exe", "/NH"], capture_output=True, text=True).stdout
        return "Obsidian.exe" in out
    return subprocess.run(["pgrep", "-x", "Obsidian"], capture_output=True).returncode == 0


def file_problem(tool, file_path):
    path = os.path.realpath(os.path.expanduser(file_path))
    if is_inside(path, os.path.realpath(SOURCES)):
        # New sources may be added; existing ones may not change.
        if tool != "Write" or os.path.exists(path):
            return SOURCES_MSG
    if is_inside(path, os.path.realpath(SETTINGS)) and obsidian_is_open():
        return SETTINGS_MSG
    return None


def bash_problem(command):
    command = HARMLESS_REDIRECT.sub("", command)
    if BASH_SOURCES.search(command):
        return SOURCES_MSG
    if (str(SETTINGS) in command or str(SETTINGS).replace("\\", "/") in command) and BASH_SETTINGS_WRITE.search(command) and obsidian_is_open():
        return SETTINGS_MSG
    return None


def guard():
    event = json.load(sys.stdin)
    tool = event.get("tool_name", "")
    tool_input = event.get("tool_input", {})
    if tool in ("Bash", "PowerShell"):
        problem = bash_problem(tool_input.get("command", ""))
    elif tool == "apply_patch":  # Codex edits files with a patch; check every file it names
        cwd = event.get("cwd") or str(VAULT)
        changes = PATCH_FILE.findall(tool_input.get("command", ""))
        problem = next(filter(None, (file_problem("Write" if op in ("Add File", "Move to") else "Edit", os.path.join(cwd, p.strip()))
                                     for op, p in changes)), None)
    else:
        file_path = tool_input.get("file_path") or tool_input.get("notebook_path")
        problem = file_problem(tool, file_path) if file_path else None
    if problem:
        print(json.dumps({"hookSpecificOutput": {
            "hookEventName": "PreToolUse", "permissionDecision": "deny", "permissionDecisionReason": problem}}))


def notes_changed():
    if not INDEX.exists():
        return True
    built = INDEX.stat().st_mtime
    for path in VAULT.rglob("*.md"):
        if SKIP_DIRS.isdisjoint(path.relative_to(VAULT).parts) and path.stat().st_mtime > built:
            return True
    return False


def reindex():
    """Stop hook: rebuild the index if notes changed, then make sure today's new notes link both ways.
    If any don't, send Claude back to add the missing links (once per reply, so it can't loop)."""
    try:
        event = json.load(sys.stdin)
    except ValueError:
        event = {}
    if not notes_changed():
        return
    subprocess.run([sys.executable, str(HERE / "vault_index.py")], capture_output=True)
    if event.get("stop_hook_active"):
        return
    out = subprocess.run([sys.executable, str(HERE / "vault_links.py"), "1"],
                         capture_output=True, text=True, encoding="utf-8").stdout
    m = re.search(r": (\d+) one-way link", out)
    if m and int(m.group(1)) > 0:
        print(json.dumps({"decision": "block", "reason":
            "Self-connect check: some notes added today link to notes that don't link back. Add a link back "
            "in each listed note (in its Connects to, Linked from or Related section; never inside My notes or "
            "a %% script block %%), then finish your reply. Checker output:\n" + out.strip()[-3000:]}))


def say(context):
    print(json.dumps({"hookSpecificOutput": {"hookEventName": "SessionStart", "additionalContext": context}}))


def open_check():
    # The daily job sets this so its own claude -p runs skip the routine.
    if os.environ.get("CLAUDE_BACKGROUND_JOB"):
        return
    if not ABOUT.exists() or "{{" in ABOUT.read_text(encoding="utf-8"):
        say("This Argo-Link isn't set up yet. Before anything else, tell the student to type /setup, "
            "which interviews them and builds their classes, timeline and grades. Then answer their message.")
        return
    LOGS.mkdir(exist_ok=True)
    marker = LOGS / f"open-check-{date.today()}"
    if marker.exists():
        return
    marker.touch()
    say("This is the first Claude Code session today. Before answering the student's first message, "
        "do the following, then answer that message.\n\n" + OPEN_PROMPT.read_text(encoding="utf-8"))


if __name__ == "__main__":
    {"guard": guard, "reindex": reindex, "open": open_check}[sys.argv[1]]()
