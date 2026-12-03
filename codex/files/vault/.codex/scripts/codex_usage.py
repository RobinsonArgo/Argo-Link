"""Write "Codex Usage.md" in the vault: how much Codex has been used on this computer.

    python3 codex_usage.py

Reads Codex's own session logs (~/.codex/sessions/YYYY/MM/DD/*.jsonl, or $CODEX_HOME),
which record the tokens of every turn and how much of the plan's limits is used.
The vault is found from this file's location (<vault>/.codex/scripts/), or from
STUDY_VAULT if it's set.
"""
import datetime as dt
import json
import os
import re
from collections import defaultdict
from pathlib import Path

VAULT = Path(os.environ.get("STUDY_VAULT") or Path(__file__).resolve().parents[2]).expanduser()
LOGS = Path(os.environ.get("CODEX_HOME") or Path.home() / ".codex") / "sessions"
NOTE = VAULT / "Codex Usage.md"
DAYS = 14


def user_text(p):
    """The text of a user message line, or "" for anything Codex added itself."""
    text = " ".join(b.get("text", "") for b in p.get("content") or [] if isinstance(b, dict))
    text = re.sub(r"\s+", " ", text).strip()
    return "" if not text or text.startswith("<") or text.startswith("# AGENTS.md") else text


def kind(prompt, source):
    return "Background job" if source == "exec" or prompt.startswith("Today is") or "runs unattended" in prompt[:400] else "Chat"


def day_label(d):
    """"Mon Nov 3" on every system (Windows can't do %-d)."""
    return f"{d:%a %b} {d.day}"


def clock(t):
    return f"{t.hour % 12 or 12}:{t:%M %p}"


def fmt(n):
    return f"{n / 1e6:.1f}M" if n >= 1e6 else f"{n / 1e3:.0f}k" if n >= 1e3 else str(n)


def reset(ts):
    return f"{day_label(dt.datetime.fromtimestamp(ts))}, {clock(dt.datetime.fromtimestamp(ts))}"


def main():
    today = dt.date.today()
    start = today - dt.timedelta(days=DAYS - 1)
    by_day = defaultdict(lambda: {"replies": 0, "out": 0, "inp": 0, "cached": 0, "jobs": 0})
    sessions = {}
    limits, limits_at = None, None
    for f in LOGS.glob("*/*/*/*.jsonl"):
        if dt.date.fromtimestamp(f.stat().st_mtime) < start:
            continue
        s = {"label": "", "source": "", "out": 0, "replies": 0, "first": None}
        last_total = 0
        for line in f.read_text(encoding="utf-8", errors="ignore").splitlines():
            try:
                d = json.loads(line)
            except ValueError:
                continue
            p = d.get("payload") or {}
            if d.get("type") == "session_meta":
                s["source"] = str(p.get("source") or "")
            elif d.get("type") == "response_item" and p.get("type") == "message" and p.get("role") == "user" and not s["label"]:
                s["label"] = user_text(p)
            elif d.get("type") == "event_msg" and p.get("type") == "token_count" and d.get("timestamp"):
                when = dt.datetime.fromisoformat(d["timestamp"].replace("Z", "+00:00")).astimezone()
                if p.get("rate_limits") and (limits_at is None or when > limits_at):
                    limits, limits_at = p["rate_limits"], when
                total = ((p.get("info") or {}).get("total_token_usage") or {})
                u = ((p.get("info") or {}).get("last_token_usage") or {})
                if not u or total.get("total_tokens", 0) <= last_total:
                    continue  # the same turn reported twice
                last_total = total.get("total_tokens", 0)
                if when.date() < start:
                    continue
                k = kind(s["label"], s["source"])
                day = by_day[when.date()]
                out = u.get("output_tokens", 0)
                day["replies"] += 1
                day["out"] += out
                day["inp"] += u.get("input_tokens", 0) - u.get("cached_input_tokens", 0)
                day["cached"] += u.get("cached_input_tokens", 0)
                day["jobs"] += out if k == "Background job" else 0
                s["out"] += out
                s["replies"] += 1
                s["first"] = s["first"] or when
        if s["replies"]:
            sessions[f.stem] = s

    week = [today - dt.timedelta(days=i) for i in range(7)]
    week_out = sum(by_day[d]["out"] for d in week)
    week_jobs = sum(by_day[d]["jobs"] for d in week)
    busiest = max(by_day, key=lambda d: by_day[d]["out"], default=None)
    rows = []
    for i in range(DAYS):
        d = today - dt.timedelta(days=i)
        b = by_day.get(d)
        if b and b["replies"]:
            rows.append(f"| {day_label(d)} | {b['replies']} | {fmt(b['out'])} | {fmt(b['inp'])} | {fmt(b['cached'])} | {fmt(b['jobs'])} |")
    top = sorted((s for s in sessions.values() if s["first"] and s["first"].date() >= week[-1]), key=lambda s: -s["out"])[:8]
    top_rows = [f"| {day_label(s['first'])}, {clock(s['first'])} | {kind(s['label'], s['source'])} | {fmt(s['out'])} | {s['replies']} | "
                f"{(s['label'][:70] + '…') if len(s['label']) > 70 else s['label']} |" for s in top]
    limit_lines = []
    for name, w in (("5-hour limit", (limits or {}).get("primary")), ("Weekly limit", (limits or {}).get("secondary"))):
        if w and w.get("used_percent") is not None:
            limit_lines.append(f"- **{name}:** {w['used_percent']:.0f}% used" + (f", resets {reset(w['resets_at'])}" if w.get("resets_at") else "") + ".")
    if limit_lines:
        limit_lines.append(f"- As of {day_label(limits_at)}, {clock(limits_at)} (the last Codex reply). Type **/status** in Codex to see it live.")

    how_to = next((p.stem for p in sorted(VAULT.glob("How to Use*.md"))), "How to Use")
    NOTE.write_text("\n".join([
        "---", "type: log", f"updated: {dt.datetime.now():%Y-%m-%d %H:%M}", "tags:", "  - codex", "  - usage", "---", "",
        "# Codex Usage", "",
        f"How much Codex has been used on this computer, from its own session logs. Updated {day_label(dt.datetime.now())}, {clock(dt.datetime.now())} by `codex_usage.py` (the opening routine runs it; say **\"update my usage\"** to refresh).", "",
        "## Plan limits", *(limit_lines or ["- No limit information in the logs yet. Type **/status** in Codex to see it."]), "",
        "> [!info] Limits",
        "> When a limit is hit, Codex stops partway; finished work is saved, and saying \"continue\" after it resets picks it back up.", "",
        "## This week",
        f"- **{fmt(week_out)} output tokens** in the last 7 days" + (f", **{fmt(week_jobs)}** of them from background jobs" if week_jobs else "") + ".",
        f"- **Today:** {fmt(by_day[today]['out'])} output tokens over {by_day[today]['replies']} replies." if today in by_day else "- **Today:** no Codex use yet.",
        f"- **Busiest day (last {DAYS}):** {day_label(busiest)}, {fmt(by_day[busiest]['out'])} output tokens." if busiest else "",
        "", f"## By day (last {DAYS} days)",
        "Output = what Codex wrote; input = new text it read; cached = text it re-read cheaply.", "",
        "| Day | Replies | Output | Input | Cached reads | From background jobs |", "| --- | --- | --- | --- | --- | --- |", *rows, "",
        "## Biggest sessions this week", "",
        "| Started | Kind | Output | Replies | First request |", "| --- | --- | --- | --- | --- |", *top_rows, "",
        "## Related", f"[[{how_to}]] · [[Home]]", "",
    ]), encoding="utf-8")
    print(f"Wrote {NOTE.name}: {fmt(week_out)} output tokens this week, {len(sessions)} sessions")


if __name__ == "__main__":
    main()
