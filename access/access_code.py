#!/usr/bin/env python3
"""Checks an Argo-Link access code. Works offline and needs nothing but Python.

A code looks like ARGO-2027-01-XXXXX-XXXXX-... It is a signature over the month, made with a private key that
only the person who hands out the codes has. This file can only CHECK a code, using the public key next to it
(public-key.pem); it cannot make one. A code works for its month and 7 days into the next.
A permanent code (ARGO-FOREVER-0001-...) is a signature over its number and never runs out.

A short code is 6 digits and changes every 30 seconds, like an authenticator app. It is worked out from a
secret (secret.key next to this file) that only comes inside the download a student is handed, never from
GitHub. Entering one opens Argo-Link for the rest of the month and 7 days more.

  access_code.py --check        exit 0 if this computer may use Argo-Link (a saved code that still works)
  access_code.py --save CODE    check a code and remember it for this user
  access_code.py --ask          like --check, but asks for a code when one is needed

The computer that holds the private key never needs a code. A kit with no public-key.pem has no lock.
The same rules are in web/server/access_code.mjs (for Node); change them together.
"""
import datetime
import hashlib
import hmac
import json
import os
import re
import sys
from pathlib import Path

GRACE_DAYS = 7  # a code still works this long after its month ends
WARN_DAYS = 7  # how long before the end the student is told to ask for the next one
ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"  # no I, L, O or U: they are easy to misread
KEY_HEAD = bytes.fromhex("302a300506032b6570032100")  # what comes before the 32 key bytes in a public key file


def user_dir():
    """Where this user's code is kept: never in the vault."""
    if sys.platform == "win32":
        return Path(os.environ.get("APPDATA") or Path.home() / "AppData" / "Roaming") / "Argo-Link"
    return Path.home() / ".argo-link"


def private_key_file():
    return Path.home() / ".argo-link" / "code-key.pem"


STEP = 30  # seconds a short code lasts


def secret(path=None):
    """The secret short codes are made from, or None when this copy has none (then only long codes work)."""
    for f in ([Path(path)] if path else [Path(__file__).with_name("secret.key"), Path.home() / ".argo-link" / "code-secret"]):
        try:
            data = bytes.fromhex(f.read_text().strip())
            if len(data) >= 16:
                return data
        except (OSError, ValueError):
            pass
    return None


def short_code(key, when):
    """The 6-digit code for the 30 seconds that contain `when` (seconds since 1970)."""
    mac = hmac.new(key, b"argo-link:pass:%d" % (int(when) // STEP), hashlib.sha256).digest()
    return "%06d" % (int.from_bytes(mac[:4], "big") % 1000000)


def unlock_record(key, month):
    """What is saved after a short code is accepted: proof, for that month, that one was entered."""
    return "ARGO-PASS-%s-%s" % (month, hmac.new(key, ("argo-link:unlock:" + month).encode(), hashlib.sha256).hexdigest()[:32].upper())


def pem_bytes(text):
    import base64
    body = "".join(l for l in text.splitlines() if l and not l.startswith("-----"))
    return base64.b64decode(body)


def public_key(path=None):
    """The 32 bytes of the public key, or None when the kit has none (no lock)."""
    path = Path(path) if path else Path(__file__).with_name("public-key.pem")
    try:
        der = pem_bytes(path.read_text())
    except (OSError, ValueError):
        return None
    return der[-32:] if der.startswith(KEY_HEAD) and len(der) == len(KEY_HEAD) + 32 else None


# ---- Ed25519, checking side only (RFC 8032) ----
P = 2**255 - 19
Q = 2**252 + 27742317777372353535851937790883648493
D = -121665 * pow(121666, P - 2, P) % P
SQRT_M1 = pow(2, (P - 1) // 4, P)


def _add(a, b):
    A, B = (a[1] - a[0]) * (b[1] - b[0]) % P, (a[1] + a[0]) * (b[1] + b[0]) % P
    C, Dd = 2 * a[3] * b[3] * D % P, 2 * a[2] * b[2] % P
    E, F, G, H = B - A, Dd - C, Dd + C, B + A
    return (E * F % P, G * H % P, F * G % P, E * H % P)


def _mul(s, pt):
    out = (0, 1, 1, 0)
    while s > 0:
        if s & 1:
            out = _add(out, pt)
        pt = _add(pt, pt)
        s >>= 1
    return out


def _x(y, sign):
    if y >= P:
        return None
    x2 = (y * y - 1) * pow(D * y * y + 1, P - 2, P) % P
    if x2 == 0:
        return None if sign else 0
    x = pow(x2, (P + 3) // 8, P)
    if (x * x - x2) % P:
        x = x * SQRT_M1 % P
    if (x * x - x2) % P:
        return None
    return P - x if (x & 1) != sign else x


def _point(b):
    y = int.from_bytes(b, "little")
    sign, y = y >> 255, y & ((1 << 255) - 1)
    x = _x(y, sign)
    return None if x is None else (x, y, 1, x * y % P)


def _bytes(pt):
    zi = pow(pt[2], P - 2, P)
    x, y = pt[0] * zi % P, pt[1] * zi % P
    return (y | ((x & 1) << 255)).to_bytes(32, "little")


_GY = 4 * pow(5, P - 2, P) % P
BASE = (_x(_GY, 0), _GY, 1, _x(_GY, 0) * _GY % P)


def verify(public, message, signature):
    if len(public) != 32 or len(signature) != 64:
        return False
    a, r = _point(public), _point(signature[:32])
    s = int.from_bytes(signature[32:], "little")
    if a is None or r is None or s >= Q:
        return False
    h = int.from_bytes(hashlib.sha512(signature[:32] + public + message).digest(), "little") % Q
    left, right = _mul(s, BASE), _add(r, _mul(h, a))
    return (left[0] * right[2] - right[0] * left[2]) % P == 0 and (left[1] * right[2] - right[1] * left[2]) % P == 0


def public_from_seed(seed):
    """The public key that belongs to a private key (used to recognize the computer that makes the codes)."""
    h = bytearray(hashlib.sha512(seed).digest()[:32])
    h[0] &= 248
    h[31] = (h[31] & 127) | 64
    return _bytes(_mul(int.from_bytes(h, "little"), BASE))


# ---- codes ----
def encode(data):
    bits = "".join(format(b, "08b") for b in data)
    bits += "0" * (-len(bits) % 5)
    return "".join(ALPHABET[int(bits[i:i + 5], 2)] for i in range(0, len(bits), 5))


def decode(text):
    try:
        bits = "".join(format(ALPHABET.index(c), "05b") for c in text)
    except ValueError:
        return None
    return bytes(int(bits[i:i + 8], 2) for i in range(0, len(bits) - len(bits) % 8, 8))


def message(month):
    return ("argo-link:" + month).encode()


def parse(code):
    """(month, signature) from what was typed or pasted: any capitals, spaces or line breaks; O, I, L read as 0, 1, 1."""
    m = re.match(r"^ARGO-?(\d{4})-?(\d{2})-?([0-9A-Z-]+)$", re.sub(r"\s+", "", str(code)).upper())
    if not m:
        return None
    body = m.group(3).replace("-", "").replace("O", "0").replace("I", "1").replace("L", "1")
    sig = decode(body)
    if sig is None or len(sig) != 64 or encode(sig) != body or not 1 <= int(m.group(2)) <= 12:  # one spelling per code
        return None
    return m.group(1) + "-" + m.group(2), sig


def parse_forever(code):
    """(number, signature) from a permanent code, or None."""
    m = re.match(r"^ARGO-?FOREVER-?(\d{4})-?([0-9A-Z-]+)$", re.sub(r"\s+", "", str(code)).upper())
    if not m:
        return None
    body = m.group(2).replace("-", "").replace("O", "0").replace("I", "1").replace("L", "1")
    sig = decode(body)
    return (m.group(1), sig) if sig is not None and len(sig) == 64 and encode(sig) == body else None


def expires(month):
    """The moment a month's code stops working: 7 days into the next month (UTC)."""
    y, mo = int(month[:4]), int(month[5:])
    first = datetime.datetime(y + mo // 12, mo % 12 + 1, 1, tzinfo=datetime.timezone.utc)
    return first + datetime.timedelta(days=GRACE_DAYS)


def check(code, public, now=None, key=False):
    """{"ok", "month", "expires", "reason"} for one code. "keep" is what to save in place of a short code."""
    now = now or datetime.datetime.now(datetime.timezone.utc)
    key = secret() if key is False else key
    text = re.sub(r"[\s-]+", "", str(code)).upper()
    if re.fullmatch(r"\d{6}", text):
        if key and any(hmac.compare_digest(text, short_code(key, now.timestamp() + d * STEP)) for d in (-1, 0, 1)):
            month = now.strftime("%Y-%m")
            return {"ok": True, "month": month, "expires": expires(month), "keep": unlock_record(key, month)}
        return {"ok": False, "reason": "That code isn't right, or it has already changed. Ask for the code showing now." if key
                else "This copy of Argo-Link can't check short codes. Use the download you were given, or a long code that starts with ARGO-."}
    m = re.fullmatch(r"ARGOPASS(\d{4})(\d{2})([0-9A-F]{32})", text)
    if m:
        month = m.group(1) + "-" + m.group(2)
        if not key or not hmac.compare_digest("ARGOPASS" + m.group(1) + m.group(2) + m.group(3), unlock_record(key, month).replace("-", "")):
            return {"ok": False, "reason": "Argo-Link needs an access code."}
        if now >= expires(month):
            return {"ok": False, "month": month, "reason": "Your access for %s has run out. Ask for a new code." % month}
        return {"ok": True, "month": month, "expires": expires(month)}
    forever = parse_forever(code)
    if forever:
        if verify(public, message("forever:" + forever[0]), forever[1]):
            return {"ok": True, "month": "forever", "expires": None}
        return {"ok": False, "reason": "That code isn't right. Check it against the one you were given."}
    parsed = parse(code)
    if not parsed:
        looks = re.sub(r"\s+", "", str(code)).upper().startswith("ARGO")
        return {"ok": False, "reason": "That code isn't right. Check it against the one you were given." if looks else "That isn't an Argo-Link code. It starts with ARGO- and the month."}
    month, sig = parsed
    if not verify(public, message(month), sig):
        return {"ok": False, "reason": "That code isn't right. Check it against the one you were given."}
    end = expires(month)
    if now >= end:
        return {"ok": False, "month": month, "reason": "That code was for %s and has run out. Ask for this month's code." % month}
    return {"ok": True, "month": month, "expires": end}


def is_owner(public):
    """True on the computer that holds the private key matching this kit's public key."""
    try:
        der = pem_bytes(private_key_file().read_text())
    except (OSError, ValueError):
        return False
    return len(der) >= 32 and public_from_seed(der[-32:]) == public


def status(now=None, public=False, folder=None, key=False):
    """May this computer use Argo-Link right now? {"ok", "owner", "month", "expires", "days_left", "warn", "reason"}"""
    now = now or datetime.datetime.now(datetime.timezone.utc)
    public = public_key() if public is False else public
    if public is None:
        return {"ok": True, "owner": False, "warn": False, "reason": "This copy of Argo-Link has no lock."}
    if is_owner(public):
        return {"ok": True, "owner": True, "warn": False}
    try:
        saved = (Path(folder or user_dir()) / "code").read_text().strip()
    except OSError:
        return {"ok": False, "owner": False, "warn": False, "reason": "Argo-Link needs an access code."}
    out = check(saved, public, now, key)
    out.pop("keep", None)
    out["owner"] = False
    if out["ok"] and out["expires"] is None:
        out["warn"] = False
    elif out["ok"]:
        left = out["expires"] - now
        out["days_left"] = left.days + (1 if left.seconds or left.microseconds else 0)
        out["warn"] = left <= datetime.timedelta(days=WARN_DAYS)
        out["expires"] = out["expires"].isoformat()
    else:
        out["warn"] = False
    return out


def save(code, public=False, now=None, folder=None, key=False):
    """Checks a code and, if it works, remembers it for this user. Returns check()'s answer."""
    public = public_key() if public is False else public
    if public is None:
        return {"ok": True}
    out = check(code, public, now, key)
    if out["ok"]:
        folder = Path(folder or user_dir())
        folder.mkdir(parents=True, exist_ok=True)
        (folder / "code").write_text(out.pop("keep", None) or re.sub(r"\s+", "", str(code)).upper() + "\n")
    return out


def main(argv):
    mode = argv[0] if argv else "--check"
    if mode == "--save":
        out = save(argv[1] if len(argv) > 1 else "")
        good = "Code accepted. It doesn't run out." if out.get("expires") is None else "Code accepted, good through %s." % out["expires"].date()
        print(good if out["ok"] and "expires" in out else out.get("reason", "OK"))
        return 0 if out["ok"] else 1
    st = status()
    if mode == "--status":
        print(json.dumps(st))
        return 0 if st["ok"] else 1
    for _ in range(3):
        if st["ok"] or mode != "--ask" or not sys.stdin.isatty():
            break
        print(st["reason"])
        try:
            typed = input("Access code: ").strip()
        except EOFError:
            break
        if not typed:
            break
        out = save(typed)
        if not out["ok"]:
            print(out["reason"])
        st = status()
    if not st["ok"]:
        print(st["reason"])
        return 1
    if st.get("warn"):
        print("Your access code runs out in %d day%s. Ask for next month's code." % (st["days_left"], "" if st["days_left"] == 1 else "s"))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
