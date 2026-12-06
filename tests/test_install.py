"""Step 5 test: run install.sh in a sandbox home, twice (fresh install, then update)."""
import sys
if sys.platform != "darwin":
    print("SKIP: Mac installer test (runs on macOS only)")
    sys.exit(0)
import json
import sys
import os
import plistlib
import shutil
import subprocess
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import testkit
# A copy locked with a throwaway key: the real kit's codes can only be made on one computer.
KIT = testkit.locked_copy(Path(os.environ.get("KIT_DIR") or Path(__file__).resolve().parents[1]))
import tempfile
SB = Path(tempfile.mkdtemp(prefix="svk-install-"))
shutil.rmtree(SB, ignore_errors=True)
SB.mkdir()
V = SB / "Argo-Link"
env = dict(os.environ, STUDY_VAULT_HOME=str(SB), SV_VAULT=str(V), SV_VAULT_CHOICE="1",
           SV_DAILY="y", SV_UV="n", SV_NO_LAUNCHD="1", SV_PLUGINS="n", SV_NODE="n", SV_WEB="y", SV_WEB_ALWAYS="y", SV_NO_NPM="1", SV_INSTALL_OBSIDIAN="n", SV_WHERE="1", SV_IMPORT="n", SV_START="y", SV_NO_OPEN="1", SV_CODE=testkit.code())
# A stand-in for Claude Code, so a machine without it (like CI) never downloads the real one.
(SB / ".local/bin").mkdir(parents=True)
(SB / ".local/bin/claude").write_text("#!/bin/sh\n")
(SB / ".local/bin/claude").chmod(0o755)
ok = True


def check(name, cond, detail=""):
    global ok
    ok &= bool(cond)
    print(("PASS " if cond else "FAIL ") + name + (f"  [{detail}]" if detail and not cond else ""))


r = subprocess.run(["/bin/zsh", str(KIT / "install.sh")], env=env, capture_output=True, text=True)
check("fresh install exits 0", r.returncode == 0, r.stdout[-400:] + r.stderr[-400:])
check("vault notes copied", (V / "Home.md").exists() and (V / "CLAUDE.md").exists() and (V / "templates/Course.md").exists())
check("Obsidian settings renamed into place", (V / ".obsidian/app.json").exists() and not (V / "obsidian-config").exists())
check("no Windows-only files in a Mac vault", not (V / ".claude/settings.windows.json").exists() and not (V / ".claude/scripts/run_todo.ps1").exists())
check("MCP servers set up (Context7, Playwright), no Windows copy", '"context7"' in (V / ".mcp.json").read_text() and not (V / ".mcp.windows.json").exists())
check("vault turns on the kit's Obsidian plugins", "obsidian-spaced-repetition" in (V / ".obsidian/community-plugins.json").read_text())
check("Claude auto-approves the vault's MCP servers", json.loads((V / ".claude/settings.json").read_text()).get("enableAllProjectMcpServers") is True)
check("kit .claude copied", (V / ".claude/settings.json").exists() and (V / ".claude/skills/setup/SKILL.md").exists())
check("scripts executable", os.access(V / ".claude/scripts/run_todo.sh", os.X_OK))
plist = plistlib.loads((SB / "Library/LaunchAgents/com.argolink.todo.plist").read_bytes())
check("7am job points at this vault", plist["ProgramArguments"][1] == str(V / ".claude/scripts/run_todo.sh")
      and plist["StartCalendarInterval"] == {"Hour": 7, "Minute": 0})
jobs = {n: plistlib.loads((SB / f"Library/LaunchAgents/com.argolink.{n}.plist").read_bytes()) for n in ("research", "tidy")}
check("research and tidy jobs run the same script with their job name, at their times",
      all(j["ProgramArguments"][1:] == [str(V / ".claude/scripts/run_todo.sh"), n] for n, j in jobs.items())
      and jobs["research"]["StartCalendarInterval"] == {"Hour": 21, "Minute": 30}
      and jobs["tidy"]["StartCalendarInterval"] == [{"Hour": 12, "Minute": 30}, {"Hour": 18, "Minute": 0}], str(jobs))
check("new vault has the goals, research, assignments and Learn and Do notes, and the startup tab plugin",
      all((V / p).exists() for p in ("wiki/Planning/Improvement Goals.md", "wiki/Planning/Improvement Backlog.md", "wiki/Planning/Deadlines.base",
          "output/Research/Research.md", "output/Assignments/Assignments.md", "wiki/Projects/Learn and Do/Learn and Do Map.md", "templates/Idea.md"))
      and "open-todo:open-todo-tab" in (V / (".obsi" + "dian") / "plugins/homepage/data.json").read_text()
      and (V / (".obsi" + "dian") / "plugins/open-todo/main.js").exists()
      and "RobinsonArgo/Bright-Career" in (V / (".obsi" + "dian") / "plugins/obsidian42-brat/data.json").read_text())
launcher = (SB / "Desktop/Argo-Link.command").read_text()
check("Desktop launcher opens Claude in the vault", f'cd "{V}"' in launcher and os.access(SB / "Desktop/Argo-Link.command", os.X_OK))
web = SB / "Desktop/Argo-Link Web.command"
check("Argo-Link Web launcher starts the app on this vault and opens the browser", web.exists() and os.access(web, os.X_OK)
      and f'"{SB}/.local/share/argo-link-web/server/main.mjs" "{V}" --open' in web.read_text())
webjob = SB / "Library/LaunchAgents/com.argolink.web.plist"
check("Argo-Link Web's start-at-login job runs the server on the vault, without opening a browser",
      webjob.exists() and plistlib.loads(webjob.read_bytes())["ProgramArguments"][2].endswith(f'exec node "{SB}/.local/share/argo-link-web/server/main.mjs" "{V}"')
      and plistlib.loads(webjob.read_bytes())["RunAtLoad"] is True)
check("Argo-Link Web copied outside the vault, without tests", (SB / ".local/share/argo-link-web/server/main.ts").exists()
      and not (SB / ".local/share/argo-link-web/tests").exists() and not (V / "web").exists())
check("launcher starts /setup until setup is done", 'grep -q \'{{\' "About Me.md"' in launcher and '"/setup"' in launcher)
obs = json.loads((SB / "Library/Application Support/obsidian/obsidian.json").read_text())
check("vault added to Obsidian's list, marked open", [v["open"] for v in obs["vaults"].values() if v["path"] == str(V)] == [True])
info = json.loads((V / ".claude/scripts/install.json").read_text())
check("install.json records the 7am job", info["daily_job"] is True and info["vault"] == str(V))
check("nothing brought in without a yes", info["import_approved"] is False and not (V / "raw/Chats").exists() and not (V / "raw/Documents").exists())
check("installer shows what it would bring in first", "Found on this computer:" in r.stdout and "Bring all of this into your vault?" in r.stdout)

# Simulate a used vault, then update
(V / "To Do.md").write_text("MY OWN TODO\n")
(V / "wiki/Planning/Improvement Goals.md").unlink()  # like a vault made before the kit had this note
(V / ".claude/scripts/config.json").write_text('{"classes": [{"name": "X", "days": "M", "start": "09:00"}]}')
(V / ".obsidian/app.json").write_text('{"mine": true}')
(V / ".claude/scripts/open-prompt.md").write_text("OLD")
(V / ".obsidian/appearance.json").unlink()  # like a vault installed before the kit set the ribbon
web.unlink()
r = subprocess.run(["/bin/zsh", str(KIT / "install.sh")], env=dict(env, SV_WHERE="2", SV_WEB="n"), capture_output=True, text=True)
check("saying no to Argo-Link Web adds no launcher", not web.exists())
check("choosing the app makes the launcher open the Claude app", '[[ "app" == app ]] && exec' in (SB / "Desktop/Argo-Link.command").read_text())
check("second run exits 0 in update mode", r.returncode == 0 and "Updating the kit's files" in r.stdout, r.stdout[-300:])
check("notes untouched on update", (V / "To Do.md").read_text() == "MY OWN TODO\n")
check("update adds notes a newer kit brought, without re-adding the inbox's starter note twice",
      (V / "wiki/Planning/Improvement Goals.md").exists() and not (V / "obsidian-config").exists())
check("config.json kept on update", '"X"' in (V / ".claude/scripts/config.json").read_text())
check("Obsidian settings kept on update", (V / ".obsidian/app.json").read_text() == '{"mine": true}')
check("kit scripts refreshed on update", (V / ".claude/scripts/open-prompt.md").read_text() != "OLD")
check("Rho Zero theme turned on, ribbon shown", json.loads((V / ".obsidian/appearance.json").read_text()) == {"cssTheme": "Rho Zero", "showRibbon": True})
check("Rho Network and Nebula turned on with their settings",
      {"rho-network", "nebula"} <= set(json.loads((V / ".obsidian/community-plugins.json").read_text()))
      and (V / ".obsidian/plugins/rho-network/data.json").exists() and (V / ".obsidian/plugins/nebula/data.json").exists())

# Saying yes brings in chats and documents from the (sandbox) home folder
(SB / ".claude/projects/-x").mkdir(parents=True, exist_ok=True)
(SB / ".claude/projects/-x/s.jsonl").write_text(json.dumps({"type": "user", "timestamp": "2026-11-02T15:00:00Z", "message": {"content": "hi"}}) + "\n"
                                                + json.dumps({"type": "assistant", "message": {"content": [{"type": "text", "text": "hello"}]}}) + "\n")
(SB / "Documents").mkdir(exist_ok=True)
(SB / "Documents/essay.docx").write_text("x")
r = subprocess.run(["/bin/zsh", str(KIT / "install.sh")], env=dict(env, SV_IMPORT="y"), capture_output=True, text=True)
check("yes brings in chats and documents", r.returncode == 0 and len(list((V / "raw/Chats").rglob("*.md"))) == 1
      and (V / "raw/Documents/Documents/essay.docx").exists(), r.stdout[-400:])
check("install.json records the yes", json.loads((V / ".claude/scripts/install.json").read_text())["import_approved"] is True)

# Optional: ARGO_NETWORK=1 also downloads every plugin and theme for real into a fresh sandbox vault.
if os.environ.get("ARGO_NETWORK"):
    V2 = SB / "Argo-Link-net"
    r = subprocess.run(["/bin/zsh", str(KIT / "install.sh")], env=dict(env, SV_VAULT=str(V2), SV_PLUGINS="y"),
                       capture_output=True, text=True)
    check("network install exits 0", r.returncode == 0, r.stdout[-400:] + r.stderr[-400:])
    plugins = [l.split()[0] for l in (KIT / "obsidian-plugins.txt").read_text().splitlines() if l.strip() and not l.startswith("#")]
    missing = [p for p in plugins if not (V2 / ".obsidian/plugins" / p / "main.js").exists()]
    check(f"all {len(plugins)} plugins downloaded", not missing, str(missing))
    t = V2 / ".obsidian/themes/Rho Zero"
    check("Rho Zero theme downloaded", (t / "theme.css").stat().st_size > 1000 if (t / "theme.css").exists() else False)
    check("bundled plugin settings kept after download", '"theme": "deep"' in (V2 / ".obsidian/plugins/rho-network/data.json").read_text())
print("\nALL PASS" if ok else "\nSOME FAILED")
sys.exit(0 if ok else 1)
