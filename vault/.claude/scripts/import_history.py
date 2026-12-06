"""Brings what a student already has into their Argo-Link vault, after they say yes.

  python3 .claude/scripts/import_history.py <vault> --scan     # only counts what's there; changes nothing
  python3 .claude/scripts/import_history.py <vault>            # copies it in
  python3 .claude/scripts/import_history.py <vault> --list     # copies it in and names each new file

What it brings in (each can be turned off):
  - Claude Code chats  (~/.claude/projects)            -> raw/Chats/Claude Code/
  - Codex chats        (~/.codex/sessions)             -> raw/Chats/Codex/
  - Claude.ai and ChatGPT exports (the zip each app emails you, found in raw/Inbox or Downloads)
                                                       -> raw/Chats/Claude/ and raw/Chats/ChatGPT/
  - Documents (PDF, Word, slides, sheets, notes) from Documents, Desktop and Downloads, and from
    iCloud Drive, Google Drive, OneDrive and Dropbox if their folders are on this computer
                                                       -> raw/Documents/<folder>/
    (files kept only in the cloud are downloaded as they're copied, so the first run can take a while)

Chats become one Markdown note each: just what was said, no tool output. Keys and tokens that
show up in chats are blanked out. Running it again only adds what's new or changed.
Everything stays on this computer.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import shutil
import sys
import zipfile
from datetime import datetime, timezone
from pathlib import Path

HOME = Path(os.environ.get("STUDY_VAULT_HOME") or Path.home())
DOC_TYPES = {".pdf", ".docx", ".doc", ".pptx", ".ppt", ".xlsx", ".xls", ".csv", ".md", ".txt", ".rtf", ".odt", ".pages", ".key", ".numbers", ".epub", ".tex"}
SKIP_DIRS = {"node_modules", "Library", "Applications", "site-packages", "__pycache__", "venv", ".venv", "env", "dist", "build", "target", "vendor", "Pods", "DerivedData"}
MAX_FILE = 50 * 2**20
CLOUD_NAMES = {"GoogleDrive": "Google Drive", "OneDrive": "OneDrive", "Dropbox": "Dropbox", "iCloudDrive": "iCloud Drive", "Box": "Box"}


def doc_folders(vault: Path) -> list[tuple[Path, str]]:
    """(folder, its name under raw/Documents) for every place a student's documents usually are, plus the folders they named in setup."""
    out = [(HOME / n, n) for n in ("Documents", "Desktop", "Downloads")]
    try:
        named = json.loads((vault / "raw/Profile/Sources.json").read_text(encoding="utf-8")).get("folders") or []
    except (OSError, ValueError, AttributeError):
        named = []
    for f in named:
        p = Path(HOME / f[2:]) if str(f).startswith("~/") else Path(str(f)).expanduser()
        out.append((p, safe(p.name)))
    out.append((HOME / "Library" / "Mobile Documents" / "com~apple~CloudDocs", "iCloud Drive"))  # Mac
    cloud = HOME / "Library" / "CloudStorage"  # Mac: Google Drive, OneDrive, Dropbox and Box each get a folder here
    if cloud.is_dir():
        for d in sorted(cloud.iterdir()):
            out.append((d, CLOUD_NAMES.get(d.name.split("-")[0], d.name.split("-")[0])))  # the part after "-" is an email address
    # Windows (and older Mac apps) keep them in the home folder; Windows often puts Documents and Desktop inside OneDrive
    out += [(HOME / "OneDrive", "OneDrive"), (HOME / "iCloudDrive", "iCloud Drive"), (HOME / "Dropbox", "Dropbox"),
            (HOME / "Google Drive", "Google Drive"), (HOME / "My Drive", "Google Drive")]
    return out
SECRETS = re.compile(r"\b(sk-ant-[\w-]{20,}|sk-[A-Za-z0-9_-]{20,}|gh[pousr]_[A-Za-z0-9]{30,}|github_pat_\w{30,}|AKIA[0-9A-Z]{16}|xox[abprs]-[\w-]{10,}|AIza[\w-]{35}|ya29\.[\w-]{20,})")
TAGGED = re.compile(r"<(system-reminder|command-[\w-]+|local-command-[\w-]+|task-notification|environment_context|user_instructions)>.*?</\1>", re.S)


def clean(text: str) -> str:
    text = TAGGED.sub("", text or "")
    return SECRETS.sub("[key removed]", text).strip()


def safe(name: str, n: int = 70) -> str:
    name = re.sub(r'[\\/:*?"<>|#^\[\]\n\r\t]+', " ", name or "").strip()
    name = re.sub(r"\s+", " ", name)[:n].strip(" .")
    return name or "Untitled"


def when(v) -> datetime | None:
    if v is None or v == "":
        return None
    try:
        if isinstance(v, (int, float)):
            return datetime.fromtimestamp(v / 1000 if v > 1e12 else v, timezone.utc)
        return datetime.fromisoformat(str(v).replace("Z", "+00:00"))
    except (ValueError, OSError):
        return None


class Chat:
    def __init__(self, source: str, cid: str, title: str, started: datetime | None, where: str = ""):
        self.source, self.cid, self.title, self.started, self.where = source, cid, title, started, where
        self.turns: list[tuple[str, str]] = []
        self.automated = False  # a scheduled or scripted run (claude -p), not a chat the student typed

    def add(self, who: str, text: str):
        text = clean(text)
        if not text:
            return
        if self.turns and self.turns[-1][0] == who:
            self.turns[-1] = (who, self.turns[-1][1] + "\n\n" + text)
        else:
            self.turns.append((who, text))

    def real(self) -> bool:
        return any(w == "You" for w, _ in self.turns) and len(self.turns) > 1

    def path(self, root: Path) -> Path:
        day = (self.started or datetime.now(timezone.utc)).astimezone()
        title = self.title or next((t for w, t in self.turns if w == "You"), "")
        name = f"{day:%Y-%m-%d} {safe(title.splitlines()[0] if title else '')} ({hashlib.sha1(self.cid.encode()).hexdigest()[:6]}).md"
        return root / "raw" / "Chats" / self.source / f"{day:%Y-%m}" / name

    def markdown(self) -> str:
        first = next((t for w, t in self.turns if w == "You"), "")
        title = self.title or safe(first.splitlines()[0] if first else "", 120)
        head = ["---", "type: chat", f"source: {self.source}"]
        if self.automated:
            head.append("automated: true")
        if self.where:
            head.append(f"project: {json.dumps(self.where)}")
        if self.started:
            head.append(f"started: {self.started.astimezone():%Y-%m-%d %H:%M}")
        head += [f"turns: {len(self.turns)}", "---", f"# {title}", ""]
        body = [f"**{w}:**\n{t}\n" for w, t in self.turns]
        return "\n".join(head + body)


# ---------- readers ----------

def claude_code() -> list[Chat]:
    chats = []
    for f in sorted((HOME / ".claude" / "projects").glob("*/*.jsonl")):
        chat, title = None, ""
        try:
            for line in f.open(encoding="utf-8", errors="replace"):
                try:
                    d = json.loads(line)
                except json.JSONDecodeError:
                    continue
                if d.get("type") == "summary" and d.get("summary"):
                    title = title or d["summary"]
                if d.get("type") not in ("user", "assistant") or d.get("isSidechain") or d.get("isMeta"):
                    continue
                if chat is None:
                    chat = Chat("Claude Code", f"cc:{f.stem}", "", when(d.get("timestamp")), Path(d.get("cwd") or "").name)
                    chat.automated = d.get("entrypoint") == "sdk-cli"
                content = (d.get("message") or {}).get("content")
                parts = [content] if isinstance(content, str) else [b.get("text", "") for b in content or [] if isinstance(b, dict) and b.get("type") == "text"]
                for p in parts:
                    if d["type"] == "user" and p.lstrip().startswith("<") and not TAGGED.sub("", p).strip():
                        continue  # command echoes, notifications, reminders
                    chat.add("You" if d["type"] == "user" else "Claude", p)
        except OSError:
            continue
        if chat and chat.real():
            chat.title = title
            chat.mtime = f.stat().st_mtime
            chats.append(chat)
    return chats


def codex() -> list[Chat]:
    chats = []
    for base in (HOME / ".codex" / "sessions", HOME / ".codex" / "archived_sessions"):
        for f in sorted(base.rglob("*.jsonl")):
            chat = None
            try:
                for line in f.open(encoding="utf-8", errors="replace"):
                    try:
                        d = json.loads(line)
                    except json.JSONDecodeError:
                        continue
                    p = d.get("payload") if isinstance(d.get("payload"), dict) else d
                    if p.get("type") == "session_meta" or d.get("type") == "session_meta":
                        meta = p.get("payload", p)
                        chat = chat or Chat("Codex", f"cx:{f.stem}", "", when(meta.get("timestamp") or d.get("timestamp")), Path(meta.get("cwd") or "").name)
                        continue
                    if p.get("type") != "message" or p.get("role") not in ("user", "assistant"):
                        continue
                    chat = chat or Chat("Codex", f"cx:{f.stem}", "", when(d.get("timestamp")))
                    for c in p.get("content") or []:
                        t = c.get("text", "") if isinstance(c, dict) else ""
                        if p["role"] == "user" and (t.lstrip().startswith(("<environment_context", "<user_instructions", "# AGENTS.md")) or not t.strip()):
                            continue
                        chat.add("You" if p["role"] == "user" else "Codex", t)
            except OSError:
                continue
            if chat and chat.real():
                chat.mtime = f.stat().st_mtime
                chats.append(chat)
    return chats


def from_claude_export(data: list) -> list[Chat]:
    chats = []
    for c in data:
        chat = Chat("Claude", f"ca:{c.get('uuid')}", c.get("name") or "", when(c.get("created_at")))
        for m in c.get("chat_messages") or []:
            text = m.get("text") or "\n\n".join(b.get("text", "") for b in m.get("content") or [] if isinstance(b, dict) and b.get("type") == "text")
            chat.add("You" if m.get("sender") == "human" else "Claude", text)
        if chat.real():
            chat.mtime = (when(c.get("updated_at")) or when(c.get("created_at")) or datetime.now(timezone.utc)).timestamp()
            chats.append(chat)
    return chats


def from_chatgpt_export(data: list) -> list[Chat]:
    chats = []
    for c in data:
        mapping, node, order = c.get("mapping") or {}, c.get("current_node"), []
        while node and node in mapping:  # the branch the student ended on, from the end back to the start
            order.append(mapping[node])
            node = mapping[node].get("parent")
        chat = Chat("ChatGPT", f"gpt:{c.get('id') or c.get('conversation_id') or c.get('title')}", c.get("title") or "", when(c.get("create_time")))
        for n in reversed(order):
            m = n.get("message") or {}
            role = (m.get("author") or {}).get("role")
            if role not in ("user", "assistant") or (m.get("metadata") or {}).get("is_visually_hidden_from_conversation"):
                continue
            parts = (m.get("content") or {}).get("parts") or []
            chat.add("You" if role == "user" else "ChatGPT", "\n\n".join(p for p in parts if isinstance(p, str)))
        if chat.real():
            chat.mtime = when(c.get("update_time") or c.get("create_time")).timestamp() if c.get("create_time") else 0
            chats.append(chat)
    return chats


def exports(vault: Path) -> tuple[list[Chat], list[Path]]:
    """Claude.ai and ChatGPT data exports: zips (or unzipped conversations.json) in raw/Inbox or Downloads."""
    found, chats = [], []
    for folder in (vault / "raw" / "Inbox", HOME / "Downloads"):
        if not folder.is_dir():
            continue
        for f in list(folder.glob("*.zip")) + list(folder.glob("*/conversations.json")) + list(folder.glob("conversations.json")):
            try:
                if f.suffix == ".zip":
                    if f.stat().st_size > 4 * 2**30:
                        continue
                    with zipfile.ZipFile(f) as z:
                        name = next((n for n in z.namelist() if n.split("/")[-1] == "conversations.json"), None)
                        if not name:
                            continue
                        data = json.loads(z.read(name).decode("utf-8"))
                else:
                    data = json.loads(f.read_text(encoding="utf-8"))
            except (OSError, ValueError, zipfile.BadZipFile):
                continue
            if not isinstance(data, list) or not data or not isinstance(data[0], dict):
                continue
            if "chat_messages" in data[0]:
                chats += from_claude_export(data)
            elif "mapping" in data[0]:
                chats += from_chatgpt_export(data)
            else:
                continue
            found.append(f)
    return chats, found


def documents(vault: Path, folders: list[tuple[Path, str]], max_bytes: int) -> list[tuple[Path, Path]]:
    """(source, destination) for each document worth copying, biggest folders' clutter skipped."""
    vault_r, out, total, seen = vault.resolve(), [], 0, set()
    for top, label in folders:
        if not top.is_dir():
            continue
        for d, dirs, files in os.walk(top):
            here = Path(d)
            real = here.resolve()
            if real == vault_r or vault_r in real.parents or real in seen:  # a folder reached twice (Documents kept in iCloud or OneDrive) is copied once
                dirs[:] = []
                continue
            seen.add(real)
            dirs[:] = sorted(x for x in dirs if not x.startswith(".") and x not in SKIP_DIRS and not x.endswith((".app", ".photoslibrary", ".bundle")))
            for name in sorted(files):
                src = here / name
                if name.startswith(".") or name.startswith("~$") or src.suffix.lower() not in DOC_TYPES:
                    continue
                try:
                    size = src.stat().st_size
                except OSError:
                    continue
                if not size or size > MAX_FILE or total + size > max_bytes:
                    continue
                total += size
                out.append((src, vault / "raw" / "Documents" / label / src.relative_to(top)))
    return out


# ---------- main ----------

def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("vault")
    ap.add_argument("--scan", action="store_true", help="only count what would come in")
    ap.add_argument("--list", action="store_true", help="also print each new chat and document, one per line")
    ap.add_argument("--no-chats", action="store_true")
    ap.add_argument("--no-docs", action="store_true")
    ap.add_argument("--docs", nargs="*", help="folders to copy documents from (default: Documents, Desktop, Downloads and cloud drive folders)")
    ap.add_argument("--max-gb", type=float, default=2.0, help="most document space to copy (default 2 GB)")
    a = ap.parse_args()
    vault = Path(a.vault).expanduser()
    if not vault.is_dir():
        print(f"No vault at {vault}")
        return 1

    chats, zips = [], []
    if not a.no_chats:
        chats = claude_code() + codex()
        more, zips = exports(vault)
        chats += more
    docs = [] if a.no_docs else documents(vault, [(Path(x).expanduser(), Path(x).expanduser().name) for x in a.docs] if a.docs is not None else doc_folders(vault), int(a.max_gb * 2**30))

    by_source: dict[str, int] = {}
    for c in chats:
        by_source[c.source] = by_source.get(c.source, 0) + 1
    mb = sum(s.stat().st_size for s, _ in docs) / 2**20
    if a.scan:
        print("Found on this computer:")
        for s, n in by_source.items():
            print(f"  {n} {s} chats")
        if not by_source:
            print("  no AI chats")
        if zips:
            print(f"  (from {len(zips)} export file{'s' if len(zips) > 1 else ''}: {', '.join(z.name for z in zips)})")
        print(f"  {len(docs)} documents ({mb:,.0f} MB) in {', '.join(sorted({d.relative_to(vault / 'raw' / 'Documents').parts[0] for _, d in docs})) or 'your folders'}")
        return 0

    new_chats = changed = copied = 0
    added: list[Path] = []
    for c in chats:
        p = c.path(vault)
        if p.exists() and p.stat().st_mtime >= getattr(c, "mtime", 0):
            continue
        new_chats += not p.exists()
        if not p.exists():
            added.append(p)
        changed += p.exists()
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(c.markdown(), encoding="utf-8")
    for src, dst in docs:
        if dst.exists() and dst.stat().st_size == src.stat().st_size:
            continue
        dst.parent.mkdir(parents=True, exist_ok=True)
        try:
            shutil.copy2(src, dst)
            copied += 1
            added.append(dst)
        except OSError:
            pass
    print(f"Brought in {new_chats} new chats ({changed} updated) and {copied} documents.")
    if a.list:
        for f in added:
            print(f"  {f.relative_to(vault).as_posix()}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
