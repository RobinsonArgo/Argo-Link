"""Runs Argo-Link Web's own tests (web/tests) with Node. Skips if Node or the web packages aren't installed."""
import shutil
import subprocess
import sys
from pathlib import Path

WEB = Path(__file__).resolve().parents[1] / "web"
npm = shutil.which("npm")
if not npm or not (WEB / "node_modules").exists():
    print("SKIP: Argo-Link Web tests (run `npm install` in study-vault-kit/web first)")
    sys.exit(0)
r = subprocess.run([npm, "test"], cwd=WEB, capture_output=True, text=True)
print("\n".join(l for l in r.stdout.splitlines() if l.startswith(("✖", "ℹ pass", "ℹ fail"))))
print("ALL PASS" if r.returncode == 0 else r.stdout[-3000:] + r.stderr[-1000:] + "\nSOME FAILED")
sys.exit(r.returncode)
