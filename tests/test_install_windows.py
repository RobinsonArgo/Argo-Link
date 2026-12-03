"""Windows installer test: run install.ps1 in a sandbox user folder, twice (fresh install, then update).
Runs only on Windows (GitHub Actions' windows-latest). Never registers the 7am task or downloads Claude Code or Obsidian."""
import sys
if sys.platform != "win32":
    print("SKIP: Windows installer test (runs on Windows only)")
    sys.exit(0)
import json
import os
import shutil
import subprocess
import tempfile
from pathlib import Path

KIT = Path(__file__).resolve().parents[1]
SB = Path(tempfile.mkdtemp(prefix="svk-win-"))
V = SB / "Argo-Link"
# A stand-in for Claude Code, so the installer never downloads the real one.
fake_bin = SB / "fakebin"
fake_bin.mkdir()
(fake_bin / "claude.cmd").write_text("@echo off\r\n")
env = dict(os.environ, SV_HOME=str(SB), SV_VAULT=str(V), SV_DAILY="y", SV_NO_TASK="1",
           SV_INSTALL_CLAUDE="n", SV_INSTALL_OBSIDIAN="n", SV_NODE="n", SV_PLUGINS="n", SV_WHERE="1", SV_IMPORT="n", SV_START="y", SV_NO_OPEN="1",
           PATH=str(fake_bin) + os.pathsep + os.environ["PATH"])
ok = True


def check(name, cond, detail=""):
    global ok
    ok &= bool(cond)
    print(("PASS " if cond else "FAIL ") + name + (f"  [{detail}]" if detail and not cond else ""))


def install():
    return subprocess.run(["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", str(KIT / "install.ps1")],
                          env=env, capture_output=True, text=True, encoding="utf-8", errors="replace")


# PowerShell scripts parse cleanly (a typo would otherwise only show up on a student's PC at 7am).
for ps1 in [KIT / "install.ps1", KIT / "bootstrap.ps1", KIT / "vault/.claude/scripts/run_todo.ps1"]:
    cmd = ("$e=$null; [void][System.Management.Automation.Language.Parser]::ParseFile('%s',[ref]$null,[ref]$e); "
           "if ($e) { $e | ForEach-Object { $_.Message }; exit 1 }" % str(ps1).replace("'", "''"))
    pr = subprocess.run(["powershell", "-NoProfile", "-Command", cmd], capture_output=True, text=True)
    check(f"{ps1.name} parses", pr.returncode == 0, pr.stdout[-300:] + pr.stderr[-300:])

r = install()
check("fresh install exits 0", r.returncode == 0, r.stdout[-600:] + r.stderr[-600:])
check("vault notes copied", (V / "Home.md").exists() and (V / "CLAUDE.md").exists() and (V / "templates/Reading.md").exists())
check("Obsidian settings renamed into place", (V / ".obsidian/app.json").exists() and not (V / "obsidian-config").exists())
settings = (V / ".claude/settings.json").read_text(encoding="utf-8") if (V / ".claude/settings.json").exists() else ""
check("Windows hook settings in place (uv, not python3)", '"uv"' in settings and "python3" not in settings, settings[:300])
check("Windows To Do job present, Mac one removed",
      (V / ".claude/scripts/run_todo.ps1").exists() and not (V / ".claude/scripts/run_todo.sh").exists())
mcp = (V / ".mcp.json").read_text(encoding="utf-8") if (V / ".mcp.json").exists() else ""
check("MCP config runs npx through cmd /c", '"cmd"' in mcp and not (V / ".mcp.windows.json").exists(), mcp[:300])
info_path = V / ".claude/scripts/install.json"
info = json.loads(info_path.read_text(encoding="utf-8-sig")) if info_path.exists() else {}
check("install.json records Windows and the 7am job", info.get("platform") == "windows" and info.get("daily_job") is True, str(info))
launcher = SB / "Desktop/Argo-Link.cmd"
check("Desktop launcher opens Claude in the vault", launcher.exists() and str(V) in launcher.read_text(encoding="utf-8"))

# The vault's own hooks run on Windows through uv, as settings.json runs them.
uv = shutil.which("uv")
if uv:
    run = lambda *a, stdin="{}": subprocess.run([uv, "run", "--no-project", "--python", "3.12", "python",
                                                 str(V / ".claude/scripts/vault_hooks.py"), *a],
                                                input=stdin, capture_output=True, text=True, encoding="utf-8")
    out = run("open").stdout
    check("open hook runs and asks for /setup", "/setup" in out, out[-300:])
    src = V / "raw/Sources/syllabus.md"
    src.parent.mkdir(parents=True, exist_ok=True)
    src.write_text("x", encoding="utf-8")
    ev = json.dumps({"tool_name": "Edit", "tool_input": {"file_path": str(src)}})
    check("guard hook blocks editing a source", "deny" in run("guard", stdin=ev).stdout)
    r2 = subprocess.run([uv, "run", "--no-project", "--python", "3.12", "python", str(V / ".claude/scripts/vault_index.py")],
                        capture_output=True, text=True, encoding="utf-8")
    check("index script runs", r2.returncode == 0 and (V / "wiki/Index.md").exists(), r2.stderr[-300:])
else:
    check("uv is available to run the hooks", False)

# Simulate a used vault, then update
(V / "To Do.md").write_text("MY OWN TODO\n", encoding="utf-8")
(V / ".obsidian/app.json").write_text('{"mine": true}', encoding="utf-8")
(V / ".claude/scripts/open-prompt.md").write_text("OLD", encoding="utf-8")
(V / ".obsidian/appearance.json").unlink()  # like a vault installed before the kit set the ribbon
r = install()
check("update restores the ribbon setting when missing", '"showRibbon": true' in (V / ".obsidian/appearance.json").read_text(encoding="utf-8") if (V / ".obsidian/appearance.json").exists() else False)
check("second run exits 0 in update mode", r.returncode == 0 and "Updating the kit's files" in r.stdout, r.stdout[-400:] + r.stderr[-400:])
check("notes untouched on update", (V / "To Do.md").read_text(encoding="utf-8") == "MY OWN TODO\n")
check("Obsidian settings kept on update", (V / ".obsidian/app.json").read_text(encoding="utf-8") == '{"mine": true}')
check("kit scripts refreshed on update", (V / ".claude/scripts/open-prompt.md").read_text(encoding="utf-8") != "OLD")
check("still the Windows hook settings after update", '"uv"' in (V / ".claude/settings.json").read_text(encoding="utf-8"))
print("\nALL PASS" if ok else "\nSOME FAILED")
sys.exit(0 if ok else 1)
