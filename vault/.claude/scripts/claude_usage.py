"""Write "Claude Usage.md" in the vault: how much Claude Code has been used on this Mac.

    python3 claude_usage.py

Reads Claude Code's own session logs (~/.claude/projects/*/*.jsonl), which record
the tokens of every reply. Your plan's actual limits aren't in those logs; type
/usage in Claude Code to see them live. The vault is found from this file's
location (<vault>/.claude/scripts/), or from STUDY_VAULT if it's set.
"""
import datetime as dt
import json
import os
import re
from collections import defaultdict
from pathlib import Path

VAULT = Path(os.environ.get("STUDY_VAULT") or Path(__file__).resolve().parents[2]).expanduser()
LOGS = Path.home() / ".claude/projects"
NOTE = VAULT / "Claude Usage.md"
DAYS = 14


def first_prompt(lines):
    """The first thing the person (or job) asked, as a short label."""
    for line in lines:
        try:
            d = json.loads(line)
        except ValueError:
            continue
        if d.get("type") != "user":
            continue
        c = (d.get("message") or {}).get("content")
        text = c if isinstance(c, str) else next((b.get("text", "") for b in c or [] if isinstance(b, dict) and b.get("type") == "text"), "")
        text = re.sub(r"\s+", " ", text or "").strip()
        if text and not text.startswith("<"):
            return text
    return ""


def kind(prompt):
    return "Background job" if prompt.startswith("Today is") or "runs unattended" in prompt[:400] else "Chat"


def day_label(d):
    """"Mon Nov 3" on every system (Windows can't do %-d)."""
    return f"{d:%a %b} {d.day}"


def clock(t):
    return f"{t.hour % 12 or 12}:{t:%M %p}"


def fmt(n):
    return f"{n / 1e6:.1f}M" if n >= 1e6 else f"{n / 1e3:.0f}k" if n >= 1e3 else str(n)


def main():
    today = dt.date.today()
    start = today - dt.timedelta(days=DAYS - 1)
    by_day = defaultdict(lambda: {"replies": 0, "out": 0, "inp": 0, "cached": 0, "jobs": 0})
    sessions = {}
    for f in LOGS.glob("*/*.jsonl"):
        if dt.date.fromtimestamp(f.stat().st_mtime) < start:
            continue
        lines = f.read_text(encoding="utf-8", errors="ignore").splitlines()
        label = first_prompt(lines)
        k = kind(label)
        seen = set()
        s = {"label": label, "kind": k, "out": 0, "replies": 0, "first": None}
        for line in lines:
            if '"usage"' not in line:
                continue
            try:
                d = json.loads(line)
            except ValueError:
                continue
            m = d.get("message") or {}
            u = m.get("usage") if isinstance(m, dict) else None
            if d.get("type") != "assistant" or not u or not d.get("timestamp"):
                continue
            mid = m.get("id") or d.get("uuid")
            if mid in seen:
                continue
            seen.add(mid)
            when = dt.datetime.fromisoformat(d["timestamp"].replace("Z", "+00:00")).astimezone()
            if when.date() < start:
                continue
            day = by_day[when.date()]
            out = u.get("output_tokens", 0)
            day["replies"] += 1
            day["out"] += out
            day["inp"] += u.get("input_tokens", 0) + u.get("cache_creation_input_tokens", 0)
            day["cached"] += u.get("cache_read_input_tokens", 0)
            day["jobs"] += out if k == "Background job" else 0
            s["out"] += out
            s["replies"] += 1
            s["first"] = s["first"] or when
        if s["replies"]:
            sessions[f.stem] = s

    # Sessions that left a folder but no log (Claude Code doesn't always save chat logs):
    # their usage can't be counted, so say how many there were.
    unlogged = defaultdict(int)
    for d in LOGS.glob("*/*"):
        if d.is_dir() and re.fullmatch(r"[0-9a-f-]{36}", d.name) and not d.with_suffix(".jsonl").exists():
            when = dt.date.fromtimestamp(d.stat().st_mtime)
            if when >= start:
                unlogged[when] += 1

    week = [today - dt.timedelta(days=i) for i in range(7)]
    week_out = sum(by_day[d]["out"] for d in week)
    week_jobs = sum(by_day[d]["jobs"] for d in week)
    busiest = max(by_day, key=lambda d: by_day[d]["out"], default=None)
    rows = []
    for i in range(DAYS):
        d = today - dt.timedelta(days=i)
        b = by_day.get(d)
        if (b and b["replies"]) or unlogged.get(d):
            b = b or {"replies": 0, "out": 0, "inp": 0, "cached": 0, "jobs": 0}
            rows.append(f"| {day_label(d)} | {b['replies']} | {fmt(b['out'])} | {fmt(b['inp'])} | {fmt(b['cached'])} | {fmt(b['jobs'])} | {unlogged.get(d, '')} |")
    top = sorted((s for s in sessions.values() if s["first"] and s["first"].date() >= week[-1]), key=lambda s: -s["out"])[:8]
    top_rows = [f"| {day_label(s['first'])}, {clock(s['first'])} | {s['kind']} | {fmt(s['out'])} | {s['replies']} | {(s['label'][:70] + '…') if len(s['label']) > 70 else s['label']} |" for s in top]

    how_to = next((p.stem for p in sorted(VAULT.glob("How to Use*.md"))), "How to Use")
    NOTE.write_text("\n".join([
        "---", "type: log", f"updated: {dt.datetime.now():%Y-%m-%d %H:%M}", "tags:", "  - claude", "  - usage", "---", "",
        "# Claude Usage", "",
        f"How much Claude Code has been used on this Mac, from its own session logs. Updated {day_label(dt.datetime.now())}, {clock(dt.datetime.now())} by `claude_usage.py` (the opening routine runs it; say **\"update my usage\"** to refresh).", "",
        "> [!info] Limits",
        "> These are token counts, not your plan's limits. Type **/usage** in Claude Code to see how much of your current limit is left and when it resets. When a limit is hit, Claude stops partway; finished work is saved, and saying \"continue\" later picks it back up.", "",
        "> [!warning] Coverage" if sum(unlogged.values()) else "",
        f"> {sum(unlogged.values())} Claude Code session(s) in the last {DAYS} days didn't save a log, so their usage isn't counted below; the real total is higher. (Claude Code only sometimes saves chat logs on this Mac; background jobs always do.)" if sum(unlogged.values()) else "",
        "",
        "## This week",
        f"- **{fmt(week_out)} output tokens** in the last 7 days" + (f", **{fmt(week_jobs)}** of them from background jobs" if week_jobs else "") + ".",
        f"- **Today:** {fmt(by_day[today]['out'])} output tokens over {by_day[today]['replies']} replies." if today in by_day else "- **Today:** no Claude use yet.",
        f"- **Busiest day (last {DAYS}):** {day_label(busiest)}, {fmt(by_day[busiest]['out'])} output tokens." if busiest else "",
        "", f"## By day (last {DAYS} days)",
        "Output = what Claude wrote; input = new text it read; cached = text it re-read cheaply.", "",
        "| Day | Replies | Output | Input | Cached reads | From background jobs | Sessions not logged |", "| --- | --- | --- | --- | --- | --- | --- |", *rows, "",
        "## Biggest sessions this week", "",
        "| Started | Kind | Output | Replies | First request |", "| --- | --- | --- | --- | --- |", *top_rows, "",
        "## Related", f"[[{how_to}]] · [[Home]]", "",
    ]), encoding="utf-8")
    print(f"Wrote {NOTE.name}: {fmt(week_out)} output tokens this week, {len(sessions)} logged sessions, {sum(unlogged.values())} not logged")


if __name__ == "__main__":
    main()
