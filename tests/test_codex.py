"""Codex edition: convert the kit, install it in a sandbox home, and check what's Codex-specific."""
import json
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

KIT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(KIT / "tests"))
import testkit
SB = Path(tempfile.mkdtemp(prefix="svk-codex-"))
OUT = SB / "kit"
ok = True


def check(name, cond, detail=""):
    global ok
    ok &= bool(cond)
    print(("PASS " if cond else "FAIL ") + name + (f"  [{detail}]" if detail and not cond else ""))


r = subprocess.run([sys.executable, str(KIT / "codex/convert.py"), str(OUT)], capture_output=True, text=True)
check("converts with every rule matched and no Claude left", r.returncode == 0, r.stdout[-600:] + r.stderr[-600:])
if r.returncode:
    sys.exit(1)
check("rules file is AGENTS.md", (OUT / "vault/AGENTS.md").exists() and not (OUT / "vault/CLAUDE.md").exists())
check("skills and commands are Codex skills",
      all((OUT / f"vault/.agents/skills/{s}/SKILL.md").exists() for s in ("setup", "teach", "guide", "photo", "todo"))
      and (OUT / "vault/.agents/skills/todo/SKILL.md").read_text().startswith("---\nname: todo\n"))
skills = "".join(f.read_text(encoding="utf-8") for f in (OUT / "vault/.agents/skills").rglob("SKILL.md"))
check("no Claude-only question tool; setup has the source checklist", "AskUserQuestion" not in skills and "numbered choices in the chat" in skills and "Sources.json" in skills and "Handshake" in skills)
check("hooks.json is valid", "{{SCRIPTS}}" in (OUT / "vault/.codex/hooks.json").read_text()
      and json.loads((OUT / "vault/.codex/hooks.json").read_text())["hooks"]["PreToolUse"])

(OUT / "access/public-key.pem").write_text(testkit.public_pem())  # a throwaway lock, opened with testkit.code()
if sys.platform == "darwin":
    H, V = SB / "home", SB / "home/Argo-Link"
    (H / ".local/bin").mkdir(parents=True)
    (H / ".local/bin/codex").write_text("#!/bin/sh\n")  # a stand-in, so the test never downloads Codex
    (H / ".local/bin/codex").chmod(0o755)
    env = {k: v for k, v in os.environ.items() if k != "CODEX_HOME"}
    env.update(STUDY_VAULT_HOME=str(H), SV_VAULT=str(V), SV_VAULT_CHOICE="1", SV_DAILY="y", SV_UV="n", SV_NO_LAUNCHD="1",
               SV_PLUGINS="n", SV_NODE="n", SV_INSTALL_OBSIDIAN="n", SV_OBSIDIAN_SKILLS="n", SV_WHERE="1", SV_IMPORT="n", SV_START="y", SV_NO_OPEN="1", SV_CODE=testkit.code(),
               SV_WEB="y", SV_WEB_ALWAYS="y", SV_NO_NPM="1")
    for run in ("fresh install", "update"):
        r = subprocess.run(["/bin/zsh", str(OUT / "install.sh")], env=env, capture_output=True, text=True)
        check(f"{run} exits 0", r.returncode == 0, r.stdout[-500:] + r.stderr[-500:])
    web = H / ".local/share/argo-link-web"
    check("Argo-Link Web is installed with a Desktop launcher, and its panel runs Codex",
          (H / "Desktop/Argo-Link Web.command").exists() and "codex" in (web / "server/term.ts").read_text() and '"$setup"' in (web / "app/codex.ts").read_text()
          and not (web / "app/claude.ts").exists())
    cfg = next(f for f in ((SB / "codexhome/config.toml"), (H / ".codex/config.toml")) if f.exists()).read_text() if any(f.exists() for f in ((SB / "codexhome/config.toml"), (H / ".codex/config.toml"))) else ""
    check("the vault is marked trusted in a form Codex accepts (a quoted word)", 'trust_level = "trusted"' in cfg, cfg[-200:])
    hooks = json.loads((V / ".codex/hooks.json").read_text())
    guard = hooks["hooks"]["PreToolUse"][0]["hooks"][0]["command"]
    check("hooks point at this vault's scripts", f'"{V}/.codex/scripts/vault_hooks.py" guard' in guard, guard)
    cfg = (H / ".codex/config.toml").read_text()
    check("vault trusted once in Codex's config", cfg.count(f"[projects.'{V.resolve()}']") == 1, cfg)
    check("Mac vault has the Mac MCP config only", 'command = "npx"' in (V / ".codex/config.toml").read_text()
          and not (V / ".codex/config.windows.toml").exists() and not (V / ".codex/scripts/run_todo.ps1").exists())
    check("the 7am job can use the vault's tools without asking",
          (V / ".codex/config.toml").read_text().count('default_tools_approval_mode = "approve"') == 2)
    check("rules run the opening routine if the hooks aren't trusted", "vault_hooks.py open" in (V / "AGENTS.md").read_text())
    check("launcher starts $setup until setup is done", "'$setup'" in (H / "Desktop/Argo-Link.command").read_text())
    r = subprocess.run(["/bin/zsh", str(OUT / "install.sh")], env=dict(env, SV_WHERE="2"), capture_output=True, text=True)
    check("choosing the app makes the launcher open the Codex app", '[[ "app" == app ]] && exec' in (H / "Desktop/Argo-Link.command").read_text()
          and '" app .' in (H / "Desktop/Argo-Link.command").read_text())
    check("launcher opens Codex in the vault", f'cd "{V}"' in (H / "Desktop/Argo-Link.command").read_text()
          and "codex" in (H / "Desktop/Argo-Link.command").read_text())

    def hook(event):
        return subprocess.run(["python3", str(V / ".codex/scripts/vault_hooks.py"), "guard"], input=json.dumps(event),
                              capture_output=True, text=True).stdout
    (V / "raw/Sources/a.md").write_text("source\n")
    patch = lambda op, p: {"tool_name": "apply_patch", "cwd": str(V), "tool_input": {"command": f"*** Begin Patch\n*** {op}: {p}\n+x\n*** End Patch"}}
    check("guard blocks a patch that edits a source", "deny" in hook(patch("Update File", "raw/Sources/a.md")))
    check("guard allows a patch that edits a note", "deny" not in hook(patch("Update File", "wiki/x.md")))
    check("guard allows adding a new source", "deny" not in hook(patch("Add File", "raw/Sources/b.md")))

    day = SB / "codexhome/sessions/2026/01/05"
    day.mkdir(parents=True)
    import datetime as dt
    now = dt.datetime.now(dt.timezone.utc).isoformat().replace("+00:00", "Z")
    lines = [{"type": "session_meta", "payload": {"cwd": str(V), "source": "cli"}},
             {"type": "response_item", "payload": {"type": "message", "role": "user", "content": [{"type": "input_text", "text": "teach me limits"}]}}]
    for total in (1000, 1000, 2500):  # the middle one repeats the first turn
        lines.append({"type": "event_msg", "timestamp": now, "payload": {"type": "token_count",
                      "info": {"total_token_usage": {"total_tokens": total}, "last_token_usage": {"output_tokens": 300, "input_tokens": 900, "cached_input_tokens": 100}},
                      "rate_limits": {"primary": {"used_percent": 12.0, "resets_at": 1900000000}, "secondary": {"used_percent": 40.0}}}})
    (day / "rollout-x.jsonl").write_text("\n".join(map(json.dumps, lines)))
    r = subprocess.run(["python3", str(V / ".codex/scripts/codex_usage.py")], env=dict(env, CODEX_HOME=str(SB / "codexhome")), capture_output=True, text=True)
    note = (V / "Codex Usage.md").read_text()
    check("usage note counts each turn once", r.returncode == 0 and "| 2 | 600 |" in note, r.stderr[-300:] + note[-600:])
    check("usage note shows the plan limits", "12% used" in note and "40% used" in note)
    r = subprocess.run(["python3", str(V / ".codex/scripts/vault_index.py")], capture_output=True, text=True)
    check("index skips the skills folder", r.returncode == 0 and "SKILL" not in (V / "wiki/Index.md").read_text())
else:
    print("SKIP: Codex install test (runs on macOS only)")

shutil.rmtree(SB, ignore_errors=True)
print("CODEX:", "ALL PASS" if ok else "FAILURES")
sys.exit(0 if ok else 1)
