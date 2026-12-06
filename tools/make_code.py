#!/usr/bin/env python3
"""Makes Argo-Link's monthly access codes. Run it on the computer that hands out the codes:

  python3 study-vault-kit/tools/make_code.py            this month's code and next month's; this month's is copied
  python3 study-vault-kit/tools/make_code.py --notify   a notification with next month's code (the reminder job runs this)
  python3 study-vault-kit/tools/make_code.py --write FILE   also save both codes in a text file

The first run makes the key pair. The private key stays in ~/.argo-link/code-key.pem on this computer and must
never be copied into the kit, a repo or a zip: whoever has it can make codes. The public key goes into the kit
(access/public-key.pem), where the installers and apps use it to check codes. This tool is not put in the downloads.
"""
import base64
import datetime
import hashlib
import os
import subprocess
import sys
from pathlib import Path

KIT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(KIT / "access"))
import access_code as ac  # noqa: E402

PRIVATE_HEAD = bytes.fromhex("302e020100300506032b657004220420")  # what comes before the 32 secret bytes in a private key file
PUBLIC_FILE = KIT / "access" / "public-key.pem"


def pem(kind, der):
    return "-----BEGIN %s-----\n%s\n-----END %s-----\n" % (kind, base64.b64encode(der).decode(), kind)


def sign(seed, msg):
    """An Ed25519 signature (RFC 8032)."""
    h = hashlib.sha512(seed).digest()
    a = bytearray(h[:32])
    a[0] &= 248
    a[31] = (a[31] & 127) | 64
    a = int.from_bytes(a, "little")
    public = ac._bytes(ac._mul(a, ac.BASE))
    r = int.from_bytes(hashlib.sha512(h[32:] + msg).digest(), "little") % ac.Q
    rs = ac._bytes(ac._mul(r, ac.BASE))
    k = int.from_bytes(hashlib.sha512(rs + public + msg).digest(), "little") % ac.Q
    return rs + ((r + k * a) % ac.Q).to_bytes(32, "little")


def code_for(seed, month):
    body = ac.encode(sign(seed, ac.message(month)))
    return "ARGO-%s-%s" % (month, "-".join(body[i:i + 5] for i in range(0, len(body), 5)))


def new_seed():
    return os.urandom(32)


def load_seed():
    """This computer's private key, made on the first run. Returns (seed, made_now)."""
    f = ac.private_key_file()
    if f.exists():
        return ac.pem_bytes(f.read_text())[-32:], False
    f.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    seed = new_seed()
    fd = os.open(str(f), os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(fd, "w") as out:
        out.write(pem("PRIVATE KEY", PRIVATE_HEAD + seed))
    return seed, True


def months(today=None):
    today = today or datetime.date.today()
    nxt = (today.replace(day=1) + datetime.timedelta(days=32)).replace(day=1)
    return today.strftime("%Y-%m"), nxt.strftime("%Y-%m")


def main(argv):
    seed, made = load_seed()
    public = pem("PUBLIC KEY", ac.KEY_HEAD + ac.public_from_seed(seed))
    if made:
        print("Made your key pair. The private key is in %s: keep it on this computer only." % ac.private_key_file())
    if not PUBLIC_FILE.exists() or PUBLIC_FILE.read_text() != public:
        PUBLIC_FILE.write_text(public)
        print("Wrote the public key into the kit (access/public-key.pem). Students' copies need it: say \"publish the kit\".")
    this, nxt = months()
    codes = {m: code_for(seed, m) for m in (this, nxt)}
    text = "".join("%s (works until %s):\n%s\n\n" % (m, ac.expires(m).date(), codes[m]) for m in (this, nxt))
    if "--write" in argv:
        out = Path(argv[argv.index("--write") + 1])
        out.write_text("Argo-Link access codes. Send a student the code for the month; they paste it in when asked.\n\n" + text)
    if "--notify" in argv:
        subprocess.run(["osascript", "-e", 'display notification "%s" with title "Argo-Link code for %s" subtitle "Send it to your students"' % (codes[nxt], nxt)])
        return 0
    print(text, end="")
    if "--no-copy" not in argv and sys.platform == "darwin":
        subprocess.run(["pbcopy"], input=codes[this].encode())
        print("This month's code is copied.")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
