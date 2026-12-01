"""Builds both downloads into a scratch copy of the kit and checks each has only its own system's files."""
import sys
if sys.platform != "darwin":
    print("SKIP: Mac build test (runs on macOS only)")
    sys.exit(0)
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

KIT = Path(__file__).resolve().parents[1]
ok = True


def check(name, cond):
    global ok
    ok &= bool(cond)
    print(("PASS " if cond else "FAIL ") + name)


with tempfile.TemporaryDirectory() as tmp:
    k = Path(tmp) / "kit"
    shutil.copytree(KIT, k, ignore=shutil.ignore_patterns("dist", ".git", "logs"))
    subprocess.run(["zsh", str(k / "build.sh")], check=True, capture_output=True)
    ver = (k / "VERSION").read_text().strip()
    mac, win = k / "dist/Argo-Link for Mac", k / "dist/Argo-Link for Windows"
    check("both zips built", (k / f"dist/Argo-Link for Mac {ver}.zip").exists() and (k / f"dist/Argo-Link for Windows {ver}.zip").exists())
    check("Mac: installer and launchd job, no Windows files",
          (mac / "Install Argo-Link.command").exists() and (mac / "vault/.claude/scripts/run_todo.sh").exists()
          and not list(mac.rglob("*.ps1")) and not list(mac.rglob("*.cmd")) and not (mac / "vault/.claude/settings.windows.json").exists())
    check("Windows: installer and scheduled job, no Mac files",
          (win / "Install Argo-Link.cmd").exists() and (win / "vault/.claude/scripts/run_todo.ps1").exists()
          and not list(win.rglob("*.sh")) and not list(win.rglob("*.command")))
    s = (win / "vault/.claude/settings.json").read_text()
    check("Windows hooks run through uv, not python3", '"uv"' in s and "python3" not in s)
    check("Windows .cmd files use CRLF line endings", b"\r\n" in (win / "Install Argo-Link.cmd").read_bytes())
    mw = (win / "vault/.mcp.json").read_text()
    check("Windows MCP config runs npx through cmd /c", '"cmd"' in mw and not (win / "vault/.mcp.windows.json").exists())
    check("Mac MCP config runs npx directly", '"npx"' in (mac / "vault/.mcp.json").read_text() and not (mac / "vault/.mcp.windows.json").exists())
    check("both ship the plugin list and Homepage settings", all((d / "obsidian-plugins.txt").exists()
          and (d / "vault/obsidian-config/plugins/homepage/data.json").exists() for d in (mac, win)))
    check("no tests or PLAN.md shipped", not any((d / n).exists() for d in (mac, win) for n in ("tests", "PLAN.md", "build.sh")))

print("ALL PASS" if ok else "SOME FAILED")
sys.exit(0 if ok else 1)
