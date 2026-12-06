"""The monthly access code: which codes work and when (Python checker, the same cases as web/tests/access.test.ts),
that the Node checker agrees, that the Mac installer stops without a code, and that no private key is in the kit."""
import datetime
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import testkit  # noqa: E402
from testkit import KIT, ac, code, make_code  # noqa: E402

ok = True


def check(name, cond, detail=""):
    global ok
    ok &= bool(cond)
    print(("PASS " if cond else "FAIL ") + name + (f"  [{detail}]" if detail and not cond else ""))


def at(text):
    return datetime.datetime.fromisoformat(text).replace(tzinfo=datetime.timezone.utc)


PUB = ac.public_from_seed(testkit.SEED)
OTHER = os.urandom(32)
dec, nov, mid = code("2026-12"), code("2026-11"), at("2026-12-15T12:00:00")

# RFC 8032's first test vector: the signing and checking here are real Ed25519.
seed = bytes.fromhex("9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60")
check("Ed25519 matches the standard's test vector",
      ac.public_from_seed(seed).hex() == "d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a"
      and make_code.sign(seed, b"").hex().startswith("e5564300c360ac729086e2cc806e828a84877f1eb8e5d974d873e06522490155"))

check("this month's code works", ac.check(dec, PUB, mid)["ok"])
check("last month's code works inside the 7 days", ac.check(nov, PUB, at("2026-12-07T23:59:59"))["ok"])
check("last month's code fails after the 7 days", not ac.check(nov, PUB, at("2026-12-08T00:00:00"))["ok"])
check("December's code runs into the next year", ac.expires("2026-12") == at("2027-01-08T00:00:00"))
swapped = [dec[:i] + ("8" if dec[i] == "7" else "7") + dec[i + 1:] for i in (13, 40, len(dec) - 1)]
check("one changed character fails", not any(ac.check(c, PUB, mid)["ok"] for c in swapped))
check("an edited month fails", not ac.check(dec.replace("2026-12", "2027-01"), PUB, mid)["ok"])
check("a code signed by a different key fails", not ac.check(code("2026-12", OTHER), PUB, mid)["ok"])
check("junk fails", not any(ac.check(c, PUB, mid)["ok"] for c in ["", "hello", "ARGO-2026-12", "ARGO-2026-13-" + "0" * 103]))
check("small letters and spaces are fine", ac.check(" " + dec.lower().replace("-", " - ") + "\n", PUB, mid)["ok"])

home = os.environ.get("HOME")
sandbox = Path(tempfile.mkdtemp(prefix="svk-access-"))
os.environ["HOME"] = str(sandbox)
os.environ["USERPROFILE"] = str(sandbox)
try:
    folder = sandbox / "codes"
    check("no key file and no code: locked", not ac.status(mid, PUB, folder)["ok"])
    check("a wrong code isn't kept", not ac.save("ARGO-2026-12-NOPE", PUB, mid, folder)["ok"] and not ac.status(mid, PUB, folder)["ok"])
    check("a good code is kept, and it opens", ac.save(dec.lower(), PUB, mid, folder)["ok"] and (folder / "code").read_text().strip() == dec)
    st = ac.status(mid, PUB, folder)
    check("open, no warning mid-month", st["ok"] and not st["warn"] and not st["owner"] and st["days_left"] == 24, str(st))
    st = ac.status(at("2027-01-02T00:00:00"), PUB, folder)
    check("a warning in the last week", st["ok"] and st["warn"] and st["days_left"] == 6, str(st))
    check("locked again once it runs out", not ac.status(at("2027-01-08T00:00:01"), PUB, folder)["ok"])
    check("a kit with no public key has no lock", ac.status(mid, None, folder)["ok"])
    key = sandbox / ".argo-link" / "code-key.pem"
    key.parent.mkdir()
    key.write_text("")
    empty = sandbox / "none"
    check("an empty file by the key's name doesn't unlock", not ac.status(mid, PUB, empty)["ok"])
    key.write_text(make_code.pem("PRIVATE KEY", make_code.PRIVATE_HEAD + OTHER))
    check("someone else's private key doesn't unlock", not ac.status(mid, PUB, empty)["ok"])
    key.write_text(make_code.pem("PRIVATE KEY", make_code.PRIVATE_HEAD + testkit.SEED))
    st = ac.status(mid, PUB, empty)
    check("the matching private key: unlocked, never asked", st["ok"] and st["owner"])
finally:
    os.environ["HOME"] = home

# The Node checker reads the same key file and the same codes.
node = shutil.which("node")
if node:
    kit = testkit.locked_copy()
    fresh = tempfile.mkdtemp(prefix="svk-access-")
    env = dict(os.environ, HOME=fresh, USERPROFILE=fresh, APPDATA=str(Path(fresh) / "AppData"))
    run = lambda *a: subprocess.run([node, str(kit / "web/server/access_code.mjs"), *a], env=env, capture_output=True, text=True)  # noqa: E731
    py = lambda *a: subprocess.run([sys.executable, str(kit / "access/access_code.py"), *a], env=env, capture_output=True, text=True)  # noqa: E731
    check("Node: locked without a code", run("--check").returncode == 1)
    check("Node: refuses a code signed by a different key", run("--save", code(seed=OTHER)).returncode == 1)
    check("Node: takes the code Python made", run("--save", code()).returncode == 0, run("--save", code()).stdout)
    check("Python: open with the code Node saved", py("--check").returncode == 0, py("--check").stdout)
    shutil.rmtree(kit.parent)
else:
    print("SKIP: Node checker (Node isn't installed)")

# The Mac installer: nothing happens without a code that works.
if sys.platform == "darwin":
    kit = testkit.locked_copy()
    sb = Path(tempfile.mkdtemp(prefix="svk-access-"))
    fake = sb / "fakebin"
    fake.mkdir()
    (fake / "claude").write_text("#!/bin/sh\nexit 0\n")
    (fake / "claude").chmod(0o755)
    env = dict(os.environ, STUDY_VAULT_HOME=str(sb), SV_VAULT=str(sb / "Argo-Link"), SV_VAULT_CHOICE="1", SV_DAILY="n", SV_UV="n", SV_NO_LAUNCHD="1",
               SV_PLUGINS="n", SV_NODE="n", SV_WEB="n", SV_INSTALL_OBSIDIAN="n", SV_WHERE="1", SV_IMPORT="n", SV_START="y", SV_NO_OPEN="1",
               SV_OBSIDIAN_SKILLS="n", PATH=str(fake) + os.pathsep + os.environ["PATH"])
    install = lambda **more: subprocess.run(["/bin/zsh", str(kit / "install.sh")], env=dict(env, **more), capture_output=True, text=True, stdin=subprocess.DEVNULL)  # noqa: E731
    r = install()
    check("installer stops without a code", r.returncode == 1 and "Nothing was installed" in r.stdout and not (sb / "Argo-Link").exists(), r.stdout[-300:])
    r = install(SV_CODE=code(seed=OTHER))
    check("installer stops with a wrong code", r.returncode == 1 and not (sb / "Argo-Link").exists() and not (sb / ".argo-link/code").exists(), r.stdout[-300:])
    r = install(SV_CODE=code("2020-01"))
    check("installer stops with an old code", r.returncode == 1 and "run out" in r.stdout, r.stdout[-300:])
    r = install(SV_CODE=code())
    check("installer finishes with this month's code", r.returncode == 0 and (sb / "Argo-Link/About Me.md").exists(), (r.stdout + r.stderr)[-400:])
    check("the code is kept in the user folder, not the vault", (sb / ".argo-link/code").read_text().strip() == code() and not list((sb / "Argo-Link").rglob("code")))
    launcher = (sb / "Desktop/Argo-Link.command").read_text()
    check("the Desktop launcher checks the code before it starts", "access_code.py\" --ask" in launcher and launcher.index("--ask") < launcher.index("exec "))
    check("the checker and public key are installed, and nothing that makes codes", sorted(p.name for p in (sb / ".argo-link/access").iterdir()) == ["access_code.py", "public-key.pem"])
    r = install()
    check("a second run doesn't ask again", r.returncode == 0 and "Access code:" not in r.stdout, r.stdout[:300])
    (sb / ".argo-link/code").write_text(code("2020-01"))
    r = subprocess.run([sys.executable, str(sb / ".argo-link/access/access_code.py"), "--ask"], env=dict(env, HOME=str(sb)), capture_output=True, text=True, stdin=subprocess.DEVNULL)
    check("the launcher's check fails once the code has run out", r.returncode == 1 and "run out" in r.stdout, r.stdout)
    shutil.rmtree(kit.parent)

# No private key anywhere in the kit, and nothing that could carry one into a download.
bad = []
for f in KIT.rglob("*"):
    if not f.is_file() or {"node_modules", ".git", "dist"} & set(f.relative_to(KIT).parts):
        continue
    if f.name == "code-key.pem":
        bad.append(str(f))
        continue
    try:
        if any(line.startswith("-----BEGIN") and "PRIVATE KEY" in line for line in f.read_text(errors="ignore").splitlines()):
            bad.append(str(f.relative_to(KIT)))
    except OSError:
        pass
check("no private key anywhere in the kit", not bad, ", ".join(bad))
ignore, build, clean = (KIT / ".gitignore").read_text(), (KIT / "build.sh").read_text(), KIT / "tools/check_clean.sh"
publish = (KIT / "publish.sh").read_text() if (KIT / "publish.sh").exists() else None
check(".gitignore keeps the private key out", "code-key.pem" in ignore)
if sys.platform != "win32" and clean.exists():  # the check itself stays off GitHub, like publish.sh
    planted = Path(tempfile.mkdtemp(prefix="svk-clean-"))
    (planted / "notes.md").write_text("nothing to see\n")
    check("the publish check passes a clean folder", subprocess.run(["zsh", str(clean), str(planted)], capture_output=True).returncode == 0)
    (planted / "deep").mkdir()
    (planted / "deep/some.txt").write_text(make_code.pem("PRIVATE KEY", make_code.PRIVATE_HEAD + OTHER))
    check("the publish check refuses a private key under any file name", subprocess.run(["zsh", str(clean), str(planted)], capture_output=True).returncode == 1)
    (planted / "deep/some.txt").unlink()
    (planted / "deep/code-key.pem").write_text("")
    check("the publish check refuses the key's file name", subprocess.run(["zsh", str(clean), str(planted)], capture_output=True).returncode == 1)
if publish is not None:
    check("publish.sh runs that check", "tools/check_clean.sh" in publish)
if (KIT / "tools/student_zips.sh").exists():
    check("the student downloads run it too", "check_clean.sh" in (KIT / "tools/student_zips.sh").read_text())
check("the downloads leave out the tool that makes codes", "tools" not in build.replace("tools/ (which makes the codes)", ""))
pub = KIT / "access/public-key.pem"
if pub.exists():
    check("the kit's key file is a public key", ac.public_key(pub) is not None and "PUBLIC KEY" in pub.read_text())

print("\nACCESS TESTS:", "ALL PASS" if ok else "FAILURES")
sys.exit(0 if ok else 1)
