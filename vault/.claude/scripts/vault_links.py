"""List one-way links from recently added notes, so new notes get linked back.

    python3 vault_links.py          # notes added in the last day
    python3 vault_links.py 7        # ... in the last 7 days

For each note created in that window, prints the notes it links to that don't
link back. Hubs, maps and logs (type: map or log, To Do, Index, session notes)
are skipped, since they list many notes by design. Links to raw/ (sources and
attachments) are skipped too, since those files are never edited. The vault is found from this
file's location (<vault>/.claude/scripts/), or from STUDY_VAULT if it's set.
"""
import os
import re
import sys
import time
from pathlib import Path

VAULT = Path(os.environ.get("STUDY_VAULT") or Path(__file__).resolve().parents[2]).expanduser()
SKIP = {"To Do", "Index", "Log", "Home", "Claude Sessions", "Queue", "Semester Timeline", "CLAUDE", "README"}
LINK = re.compile(r"\[\[([^\]|#\\]+)")  # stops at |, # and the \| used inside tables
DAILY = os.environ.get("STUDY_VAULT_DAILY", "output/Daily")  # daily notes link out by design; not checked


def is_hub(path):
    head = path.read_text(encoding="utf-8", errors="ignore")[:300]
    return bool(re.search(r"^type: (map|log|index)\s*$", head, re.M))


def main() -> None:
    days = float(sys.argv[1]) if len(sys.argv) > 1 else 1
    notes = {p.stem: p for p in VAULT.rglob("*.md")
             if not any(part.startswith(".") or part == "templates" for part in p.relative_to(VAULT).parts)
             and not p.relative_to(VAULT).as_posix().startswith(("raw/Chats/", "raw/Documents/"))}  # imported in bulk
    links = {n: {m.strip() for m in LINK.findall(p.read_text(encoding="utf-8", errors="ignore"))} for n, p in notes.items()}
    since = time.time() - days * 86400
    recent = sorted(
        n for n, p in notes.items()
        if getattr(p.stat(), "st_birthtime", p.stat().st_mtime) >= since
        and n not in SKIP and "Claude Sessions" not in str(p) and not is_hub(p)
        and not p.relative_to(VAULT).as_posix().startswith(DAILY + "/")
    )
    problems = 0
    for n in recent:
        one_way = sorted(t for t in links[n]
                         if t in notes and t not in SKIP and not is_hub(notes[t]) and n not in links[t] and t != n
                         and notes[t].relative_to(VAULT).parts[0] != "raw")
        if one_way:
            problems += len(one_way)
            print(f"{n}\n  links to, but isn't linked back from: {', '.join(one_way)}")
    print(f"\nChecked {len(recent)} note(s) added in the last {days:g} day(s): {problems} one-way link(s).")


if __name__ == "__main__":
    main()
