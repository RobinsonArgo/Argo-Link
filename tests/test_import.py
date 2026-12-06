"""Tests for import_history.py: every chat kind, documents, secrets, and running it twice. Uses a fake home folder."""
import json
import os
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path

SCRIPT = Path(__file__).resolve().parents[1] / "vault/.claude/scripts/import_history.py"
ROOT = Path(tempfile.mkdtemp(prefix="svk-import-"))
HOME, VAULT = ROOT / "home", ROOT / "home/Argo-Link"
ok = True


def check(name, cond, detail=""):
    global ok
    ok &= bool(cond)
    print(("PASS " if cond else "FAIL ") + name + (f"  [{detail}]" if detail and not cond else ""))


def jsonl(path, rows):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("\n".join(json.dumps(r) for r in rows) + "\n", encoding="utf-8")


def run(*args):
    r = subprocess.run([sys.executable, str(SCRIPT), str(VAULT), *args], capture_output=True, text=True, env=dict(os.environ, STUDY_VAULT_HOME=str(HOME)))
    check(f"runs {' '.join(args) or '(import)'}", r.returncode == 0, r.stderr[-400:])
    return r.stdout


(VAULT / "raw/Inbox").mkdir(parents=True)
# Claude Code: a typed chat with tool calls and a reminder, and a scheduled run
t = "2026-11-02T15:00:00Z"
jsonl(HOME / ".claude/projects/-home-hw/a1.jsonl", [
    {"type": "user", "timestamp": t, "cwd": "/home/hw", "entrypoint": "cli", "message": {"content": "Help me plan my lab report"}},
    {"type": "assistant", "timestamp": t, "message": {"content": [{"type": "thinking", "thinking": "hidden"}, {"type": "text", "text": "Start with the data table."}, {"type": "tool_use", "name": "Read"}]}},
    {"type": "user", "timestamp": t, "message": {"content": [{"type": "tool_result", "content": "file text"}]}},
    {"type": "user", "timestamp": t, "message": {"content": "<system-reminder>ignore me</system-reminder>"}},
    {"type": "user", "timestamp": t, "message": {"content": "my key is sk-ant-api03-abcdefghijklmnopqrstuvwxyz"}},
    {"type": "assistant", "timestamp": t, "isSidechain": True, "message": {"content": [{"type": "text", "text": "subagent chatter"}]}},
    {"type": "assistant", "timestamp": t, "message": {"content": [{"type": "text", "text": "Never paste keys."}]}},
])
jsonl(HOME / ".claude/projects/-home-hw/b2.jsonl", [
    {"type": "user", "timestamp": t, "entrypoint": "sdk-cli", "message": {"content": "Write today's plan"}},
    {"type": "assistant", "timestamp": t, "message": {"content": [{"type": "text", "text": "Done."}]}},
])
jsonl(HOME / ".claude/projects/-home-hw/empty.jsonl", [{"type": "user", "message": {"content": "<command-name>/clear</command-name>"}}])
# Codex
jsonl(HOME / ".codex/sessions/2026/11/03/rollout-x.jsonl", [
    {"timestamp": t, "type": "session_meta", "payload": {"timestamp": t, "cwd": "/home/code"}},
    {"type": "response_item", "payload": {"type": "message", "role": "developer", "content": [{"type": "input_text", "text": "system stuff"}]}},
    {"type": "response_item", "payload": {"type": "message", "role": "user", "content": [{"type": "input_text", "text": "<environment_context>cwd</environment_context>"}]}},
    {"type": "response_item", "payload": {"type": "message", "role": "user", "content": [{"type": "input_text", "text": "Explain recursion"}]}},
    {"type": "response_item", "payload": {"type": "message", "role": "assistant", "content": [{"type": "output_text", "text": "A function that calls itself."}]}},
])
# Claude.ai export in the Inbox, ChatGPT export in Downloads
with zipfile.ZipFile(VAULT / "raw/Inbox/data-2026-11-04.zip", "w") as z:
    z.writestr("conversations.json", json.dumps([{"uuid": "u1", "name": "Essay ideas", "created_at": t, "chat_messages": [
        {"sender": "human", "text": "Ideas for my history essay?"}, {"sender": "assistant", "text": "", "content": [{"type": "text", "text": "Try the trade routes."}]}]}]))
(HOME / "Downloads").mkdir(parents=True)
with zipfile.ZipFile(HOME / "Downloads/chatgpt-export.zip", "w") as z:
    z.writestr("conversations.json", json.dumps([{"id": "g1", "title": "Calc help", "create_time": 1793000000, "current_node": "c", "mapping": {
        "a": {"message": None, "parent": None},
        "b": {"message": {"author": {"role": "user"}, "content": {"parts": ["What is a derivative?"]}}, "parent": "a"},
        "x": {"message": {"author": {"role": "assistant"}, "content": {"parts": ["(an edited-away answer)"]}}, "parent": "b"},
        "c": {"message": {"author": {"role": "assistant"}, "content": {"parts": ["The rate of change."]}}, "parent": "b"}}}]))
# Documents
for p in ["Documents/School/syllabus.pdf", "Documents/notes.md", "Desktop/resume.docx", "Documents/proj/node_modules/x/readme.md", "Documents/.hidden/a.txt", "Documents/photo.jpg"]:
    (HOME / p).parent.mkdir(parents=True, exist_ok=True)
    (HOME / p).write_text("x" * 10, encoding="utf-8")

out = run("--scan")
check("scan counts each kind", all(s in out for s in ["2 Claude Code chats", "1 Codex chats", "1 Claude chats", "1 ChatGPT chats"]), out)
check("scan counts documents only", "3 documents" in out, out)
check("scan writes nothing", not (VAULT / "raw/Chats").exists())

out = run()
notes = {p.relative_to(VAULT / "raw/Chats").parts[0]: p for p in (VAULT / "raw/Chats").rglob("*.md")}
allnotes = list((VAULT / "raw/Chats").rglob("*.md"))
check("one note per real chat", len(allnotes) == 5, [str(p) for p in allnotes])
check("every source", set(notes) == {"Claude Code", "Codex", "Claude", "ChatGPT"}, notes)
cc = next(p.read_text(encoding="utf-8") for p in allnotes if "lab report" in p.read_text(encoding="utf-8"))
check("Claude Code keeps what was said", "Start with the data table." in cc and "Never paste keys." in cc)
check("drops tools, thinking, reminders, subagents", not any(s in cc for s in ["file text", "hidden", "ignore me", "subagent chatter"]))
check("blanks keys", "sk-ant" not in cc and "[key removed]" in cc)
check("project from the folder", 'project: "hw"' in cc)
auto = next(p.read_text(encoding="utf-8") for p in allnotes if "today's plan" in p.read_text(encoding="utf-8"))
check("marks scheduled runs", "automated: true" in auto and "automated" not in cc)
cx = notes["Codex"].read_text(encoding="utf-8")
check("Codex skips system text", "Explain recursion" in cx and "environment_context" not in cx and "system stuff" not in cx)
gpt = notes["ChatGPT"].read_text(encoding="utf-8")
check("ChatGPT follows the branch you ended on", "The rate of change." in gpt and "edited-away" not in gpt and "# Calc help" in gpt)
check("Claude.ai export", "Try the trade routes." in notes["Claude"].read_text(encoding="utf-8"))
docs = sorted(p.relative_to(VAULT / "raw/Documents").as_posix() for p in (VAULT / "raw/Documents").rglob("*") if p.is_file())
check("documents copied, clutter skipped", docs == ["Desktop/resume.docx", "Documents/School/syllabus.pdf", "Documents/notes.md"], docs)
check("second run adds nothing", "0 new chats (0 updated) and 0 documents" in run(), "")
(HOME / "Documents/new essay.pdf").write_bytes(b"%PDF new")
out = run("--list")
check("--list names only what's new", "0 new chats (0 updated) and 1 documents" in out and out.strip().endswith("raw/Documents/Documents/new essay.pdf") and len(out.strip().splitlines()) == 2, out)
# Cloud drive folders: iCloud Drive, a Google Drive folder named with an email, and Documents reached twice through a link
ic = HOME / "Library/Mobile Documents/com~apple~CloudDocs"
(ic / "School").mkdir(parents=True)
(ic / "School/lab report.docx").write_bytes(b"lab")
gd = HOME / "Library/CloudStorage/GoogleDrive-someone@school.edu/My Drive"
gd.mkdir(parents=True)
(gd / "resume v2.pdf").write_bytes(b"%PDF r2")
(gd / "notes.gdoc").write_text("{}")
try:
    os.symlink(HOME / "Documents", ic / "Documents", target_is_directory=True)
    (HOME / "OneDrive").mkdir()
    os.symlink(HOME / "Documents", HOME / "OneDrive/Documents", target_is_directory=True)
except OSError:
    pass  # Windows without permission to make links
out = run("--list")
cloud = sorted(l.strip() for l in out.splitlines()[1:])
check("cloud drive folders come in once, with plain names", cloud == ["raw/Documents/Google Drive/My Drive/resume v2.pdf", "raw/Documents/iCloud Drive/School/lab report.docx"], out)
check("no email address in vault paths", not any("@" in str(p) for p in (VAULT / "raw/Documents").rglob("*")))
# A folder the student named in setup (raw/Profile/Sources.json) is copied too, on every run
(HOME / "School/Physics").mkdir(parents=True)
(HOME / "School/Physics/lab 3.pdf").write_bytes(b"%PDF lab3")
(VAULT / "raw/Profile").mkdir(parents=True)
(VAULT / "raw/Profile/Sources.json").write_text(json.dumps({"sources": ["documents"], "folders": ["~/School", "~/Nowhere"]}), encoding="utf-8")
out = run("--list")
check("folders named in setup come in", out.strip().splitlines()[1:] == ["  raw/Documents/School/Physics/lab 3.pdf"], out)
print("\nIMPORT TESTS:", "ALL PASS" if ok else "FAILURES ABOVE")
sys.exit(0 if ok else 1)
