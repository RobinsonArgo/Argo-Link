"""Run the Study Vault Kit's tests: python3 study-vault-kit/tests/run_all.py
Uses temporary folders and never loads a launchd job."""
import subprocess
import sys
from pathlib import Path

here = Path(__file__).resolve().parent
codes = [subprocess.run([sys.executable, str(t)]).returncode for t in sorted(here.glob("test_*.py"))]
print("\nKIT TESTS:", "ALL PASS" if not any(codes) else "FAILURES ABOVE")
sys.exit(1 if any(codes) else 0)
