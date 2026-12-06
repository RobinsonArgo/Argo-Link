"""For tests: a copy of the kit locked with a throwaway key pair, and codes that open it.
The real kit's codes can only be made with the private key on one computer, so tests never use the real lock."""
import datetime
import os
import shutil
import sys
import tempfile
from pathlib import Path

KIT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(KIT / "tools"))
import make_code  # noqa: E402
from make_code import ac  # noqa: E402

SEED = os.urandom(32)
SECRET = os.urandom(32)  # for 6-digit codes
THIS_MONTH = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m")


def public_pem(seed=SEED):
    return make_code.pem("PUBLIC KEY", ac.KEY_HEAD + ac.public_from_seed(seed))


def code(month=THIS_MONTH, seed=SEED):
    return make_code.code_for(seed, month)


def locked_copy(kit=KIT):
    """A copy of the kit (without downloads or build folders) whose lock opens with code()."""
    out = Path(tempfile.mkdtemp(prefix="svk-kit-")) / "kit"
    shutil.copytree(kit, out, ignore=shutil.ignore_patterns("node_modules", "dist", ".git", "__pycache__", ".DS_Store"))
    (out / "access" / "public-key.pem").write_text(public_pem())
    (out / "access" / "secret.key").write_text(SECRET.hex() + "\n")  # the real one only ever sits in a student download
    return out
