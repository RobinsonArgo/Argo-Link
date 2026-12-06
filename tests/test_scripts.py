"""Step 1 tests for Argo-Link, run against a scratch copy of the template vault."""
import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

KIT = Path(__file__).resolve().parents[1] / "vault"
import tempfile
ROOT = Path(tempfile.mkdtemp(prefix="svk-scripts-"))
V = ROOT / "Argo-Link"
H = V / ".claude/scripts"
shutil.rmtree(ROOT, ignore_errors=True)
ROOT.mkdir()
shutil.copytree(KIT, V)
ok = True
# Python 3.10+ can flag default-encoding file access (what breaks on Windows); use uv's 3.12 if this one is older.
_uv = shutil.which("uv") or str(Path.home() / ".local/bin/uv")
PY = [sys.executable] if sys.version_info >= (3, 10) or not os.path.exists(_uv) else [_uv, "run", "--no-project", "--python", "3.12", "python"]


def run(*args, stdin="{}", env=None):
    e = dict(os.environ, **(env or {}))
    e.pop("CLAUDE_BACKGROUND_JOB", None) if not env else None
    # Fail on any file read or write that relies on the system's default encoding (cp1252 on Windows).
    r = subprocess.run([*PY, "-X", "warn_default_encoding", "-W", "error::EncodingWarning", *map(str, args)],
                       input=stdin, capture_output=True, text=True, env=e)
    if "EncodingWarning" in r.stderr:
        check(f"{Path(str(args[0])).name} uses UTF-8 explicitly", False, r.stderr[-300:])
    return r.stdout


def check(name, cond, detail=""):
    global ok
    ok &= bool(cond)
    print(("PASS " if cond else "FAIL ") + name + (f"  [{detail}]" if detail and not cond else ""))


out = run(H / "vault_hooks.py", "open")
check("open before setup says /setup", "/setup" in out, out[:120])
import re as _re
(V / "About Me.md").write_text(_re.sub(r"\{\{[^}]*\}\}", "Test", (V / "About Me.md").read_text()))
out = run(H / "vault_hooks.py", "open")
check("first open runs the opening routine", "first Claude Code session today" in out, out[:120])
check("second open is quiet", run(H / "vault_hooks.py", "open").strip() == "")
for m in (H / "logs").glob("open-check-*"):
    m.unlink()
check("background job skips the routine", run(H / "vault_hooks.py", "open", env={"CLAUDE_BACKGROUND_JOB": "1"}).strip() == "")

src = V / "raw/Sources/syllabus.md"
src.write_text("x")
ev = lambda tool, **inp: json.dumps({"tool_name": tool, "tool_input": inp})
check("guard blocks editing a source", "deny" in run(H / "vault_hooks.py", "guard", stdin=ev("Edit", file_path=str(src))))
check("guard allows a new source", run(H / "vault_hooks.py", "guard", stdin=ev("Write", file_path=str(V / "raw/Sources/new.md"))).strip() == "")
check("guard blocks rm of a source", "deny" in run(H / "vault_hooks.py", "guard", stdin=ev("Bash", command=f"rm '{src}'")))
check("guard allows a normal note edit", run(H / "vault_hooks.py", "guard", stdin=ev("Edit", file_path=str(V / "To Do.md"))).strip() == "")

(V / "wiki/Courses/PHYS 101.md").write_text("---\ntype: course\n---\n# PHYS 101\nIntro physics. See [[Kinematics]].\n")
(V / "wiki/Concepts/Kinematics.md").write_text("---\ntype: concept\n---\n# Kinematics\nMotion without forces, the basics.\n")
out = run(H / "vault_index.py", "--lint")
index = (V / "wiki/Index.md").read_text()
check("index lists notes by folder", "## Courses" in index and "## Concepts" in index and "[[PHYS 101]]" in index, out)
out = run(H / "vault_links.py")
check("link checker finds the one-way link", "PHYS 101" in out and "Kinematics" in out, out)
(V / "wiki/Concepts/Kinematics.md").write_text("---\ntype: concept\n---\n# Kinematics\nMotion without forces. Used in [[PHYS 101]]. Source: [[syllabus]].\n")
check("link checker passes once linked back, and skips links to raw/ sources", "0 one-way link(s)" in run(H / "vault_links.py"))
check("guard blocks PowerShell Remove-Item of a source (Windows)", "deny" in run(H / "vault_hooks.py", "guard", stdin=ev("PowerShell", command=f"Remove-Item '{str(src).replace('/', chr(92))}'")))
out = run(H / "claude_usage.py")
usage = (V / "Claude Usage.md").read_text(encoding="utf-8")
check("usage tracker writes its note", "# Claude Usage" in usage and "Wrote Claude Usage.md" in out, out[-200:])
check("no Windows-incompatible date formats in scripts", not any("%-" in l and "Windows can't" not in l for f in H.glob("*.py") for l in f.read_text(encoding="utf-8").splitlines()))
if shutil.which("zsh"):
    check("To Do job script parses", subprocess.run(["zsh", "-n", str(H / "run_todo.sh")]).returncode == 0)
    # The background jobs, with a stand-in for claude that records how it was called.
    home = ROOT / "home"
    (home / ".local/bin").mkdir(parents=True)
    fake = home / ".local/bin/claude"
    fake.write_text('#!/bin/sh\n[ "$1" = mcp ] && exit 0\nprintf "%s\\n" "$@" > "$HOME/called.txt"\n')
    fake.chmod(0o755)
    about = V / "About Me.md"
    template = about.read_text(encoding="utf-8")

    def job(name, features="", now=True):
        about.write_text(template + "".join(f"- **{f}:** on\n" for f in features.split(",") if f), encoding="utf-8")
        (home / "called.txt").unlink(missing_ok=True)
        e = dict(os.environ, HOME=str(home), SV_NO_TABS="1", **({"ARGO_NOW": "1"} if now else {}))  # never touch the real Chrome
        r = subprocess.run(["zsh", str(H / "run_todo.sh"), *([name] if name else [])], capture_output=True, text=True, env=e)
        called = (home / "called.txt").read_text(encoding="utf-8") if (home / "called.txt").exists() else ""
        return r.returncode, called

    def tools(called):
        return called.split("--allowedTools")[-1]

    code, called = job("research")
    check("research job does nothing until About Me turns it on", code == 0 and called == "" and not list((H / "logs").glob("research-*")))
    code, called = job("research", "Nightly research")
    check("research job, once on, runs its own prompt with web tools and no email or calendar tools",
          code == 0 and "tonight's research" in called and "WebSearch" in tools(called) and "Gmail" not in tools(called) and "Calendar" not in tools(called), called[-300:])
    code, called = job("tidy")
    check("tidy job does nothing until About Me turns it on", code == 0 and called == "")
    code, called = job("tidy", "Tidy job")
    check("tidy job, once on, gets the tabs and may label and archive but never send or trash",
          code == 0 and "Open tabs (JSON)" in called and "__label_thread" in tools(called) and "__unlabel_thread" in tools(called)
          and not any(t in tools(called) for t in ("send", "trash", "delete", "reply", "create_event")), called[-300:])
    code, called = job("", now=False)
    check("To Do job can't add calendar events unless study blocks are on", code == 0 and "list_events" in tools(called) and "create_event" not in tools(called), called[-300:])
    for f in (H / "logs").glob("todo-*.log"):
        f.unlink()
    code, called = job("", "Study blocks on my calendar", now=False)
    check("To Do job may add study blocks once the student asks for them", code == 0 and "mcp__claude_ai_Google_Calendar__create_event" in tools(called), called[-300:])
    check("an unknown job name is refused", subprocess.run(["zsh", str(H / "run_todo.sh"), "nope"], capture_output=True).returncode == 2)
    about.write_text(template, encoding="utf-8")
    for f in (H / "logs").glob("*"):
        f.unlink() if f.name != ".keep" else None
import time as _t
_t.sleep(1.1)  # so the new note is newer than the index
(V / "wiki/Concepts/Momentum.md").write_text("---\ntype: concept\n---\n# Momentum\nMass times velocity. Used in [[PHYS 101]].\n", encoding="utf-8")
out = run(H / "vault_hooks.py", "reindex", stdin="{}")
check("self-connect hook sends Claude back for a one-way link", '"decision": "block"' in out and "Momentum" in out, out[-300:])
out = run(H / "vault_hooks.py", "reindex", stdin=json.dumps({"stop_hook_active": True}))
check("self-connect hook never blocks twice in a row", out.strip() == "", out[-200:])
_t.sleep(1.1)
p101 = V / "wiki/Courses/PHYS 101.md"
p101.write_text(p101.read_text(encoding="utf-8") + "\nAlso: [[Momentum]].\n", encoding="utf-8")
out = run(H / "vault_hooks.py", "reindex", stdin="{}")
check("self-connect hook is quiet once everything links both ways", out.strip() == "", out[-300:])
bm = json.loads((KIT / "obsidian-config/bookmarks.json").read_text(encoding="utf-8"))
def bm_paths(items):
    for i in items:
        yield from bm_paths(i.get("items", [])) if i["type"] == "group" else [i["path"]]
missing = [p for p in bm_paths(bm["items"]) if not (KIT / p).exists()]
check("every Obsidian bookmark points at a real note or folder", not missing, str(missing))
import re as _re2
named = set(_re2.findall(r"\*\*/([a-z]+)\*\*", (KIT / "Skills and Commands.md").read_text(encoding="utf-8")))
have = {p.parent.name for p in (KIT / ".claude/skills").glob("*/SKILL.md")} | {p.stem for p in (KIT / ".claude/commands").glob("*.md")}
check("every skill and command in Skills and Commands exists", named and named <= have, str(named - have))
print("\nALL PASS" if ok else "\nSOME FAILED")
sys.exit(0 if ok else 1)
