# /// script
# requires-python = ">=3.10"
# dependencies = ["faster-whisper", "av<16"]
# ///
"""Transcribe new lecture recordings into the Argo-Link vault, on this computer.

    uv run <vault>/.claude/scripts/transcribe.py            # small.en model
    uv run <vault>/.claude/scripts/transcribe.py medium.en  # slower, more accurate

Picks up audio/video files in the recordings folder from config.json, plus
iPhone Voice Memos synced through iCloud that were recorded during a class time
(only from the date in config.json on, so personal memos are never touched).
Each one becomes raw/Sources/Lectures/<date> <class> (transcript).md.

Brain dumps: transcribe exactly the files you name, never anything else:
    uv run <vault>/.claude/scripts/transcribe.py --dump <audio file>...
Each becomes raw/Brain Dumps/<date time> Brain dump (transcript).md, marked unsorted.
"""
import datetime as dt
import json
import os
import re
import sys
from pathlib import Path

from faster_whisper import WhisperModel

HERE = Path(__file__).resolve().parent
# STUDY_VAULT and STUDY_VAULT_CONFIG let it run on a vault set up another way.
VAULT = Path(os.environ.get("STUDY_VAULT") or HERE.parents[1]).expanduser()
CONFIG = json.loads(Path(os.environ.get("STUDY_VAULT_CONFIG") or HERE / "config.json").expanduser().read_text(encoding="utf-8"))
OUT = VAULT / "raw/Sources/Lectures"
RECORDINGS = Path(CONFIG.get("recordings", "~/Lectures/Recordings")).expanduser()
VOICE_MEMOS = Path.home() / "Library/Group Containers/group.com.apple.VoiceMemos.shared/Recordings"
EXTS = {".mp3", ".m4a", ".wav", ".mp4", ".mov", ".aac", ".flac"}
DAYS = {"M": 0, "T": 1, "W": 2, "R": 3, "F": 4, "S": 5, "U": 6}  # R = Thursday, U = Sunday


def start_time(path: Path) -> dt.datetime:
    """Voice Memos names files 20261130 090512-ABCD.m4a and Sony recorders 261130_0905.mp3
    (both local time); otherwise use the file's creation time."""
    m = re.match(r"(\d{8}) (\d{6})", path.stem)
    if m:
        return dt.datetime.strptime(m.group(1) + m.group(2), "%Y%m%d%H%M%S")
    m = re.search(r"(\d{6})_(\d{4})", path.stem)
    if m:
        return dt.datetime.strptime(m.group(1) + m.group(2), "%y%m%d%H%M")
    st = path.stat()
    return dt.datetime.fromtimestamp(getattr(st, "st_birthtime", st.st_mtime))


def guess_class(when: dt.datetime) -> str:
    """The class whose start time is 15 min before to 60 min after the recording's start."""
    for c in CONFIG.get("classes", []):
        if when.weekday() not in {DAYS[d] for d in c.get("days", "")}:
            continue
        h, m = map(int, c["start"].split(":"))
        start = when.replace(hour=h, minute=m, second=0, microsecond=0)
        if -15 <= (when - start).total_seconds() / 60 <= 60:
            return c["name"]
    return "Lecture"


def duration(path: Path) -> float:
    """Length in seconds from the file's header (no decoding); 0 if it can't be read."""
    try:
        import av
        with av.open(str(path)) as f:
            return (f.duration or 0) / 1_000_000
    except Exception:
        return 0.0


def stamp(seconds: float) -> str:
    return str(dt.timedelta(seconds=int(seconds)))


def paragraphs(segments) -> list[str]:
    """One paragraph per ~minute of speech, each starting with its time."""
    paras, cur, cur_start = [], [], None
    for s in segments:
        if cur_start is None:
            cur_start = s.start
        cur.append(s.text.strip())
        if s.end - cur_start >= 60:
            paras.append(f"**[{stamp(cur_start)}]** " + " ".join(cur))
            cur, cur_start = [], None
    if cur:
        paras.append(f"**[{stamp(cur_start)}]** " + " ".join(cur))
    return paras


def dump(files: list[str], model_name: str) -> None:
    """Transcribe the voice notes the student hands over into raw/Brain Dumps, for Claude to sort."""
    out = VAULT / "raw/Brain Dumps"
    out.mkdir(parents=True, exist_ok=True)
    done = {line.split("source_file: ", 1)[1].strip()
            for f in out.glob("*.md") for line in f.read_text(encoding="utf-8").splitlines() if line.startswith("source_file: ")}
    paths = [Path(f).expanduser() for f in files]
    missing = [p for p in paths if not p.is_file()]
    for p in missing:
        print(f"Not found: {p}")
    todo = [p for p in paths if p.is_file() and p.suffix.lower() in EXTS and p.name not in done]
    if not todo:
        print("Nothing new to transcribe" + (" (already done)" if paths and not missing else ""))
        return
    model = WhisperModel(model_name, device="cpu", compute_type="int8")
    for path in todo:
        when = start_time(path)
        print(f"Transcribing {path.name} ({when:%a %b %d %H:%M})...", flush=True)
        segments, info = model.transcribe(str(path), vad_filter=True)
        name = f"{when:%Y-%m-%d %H%M} Brain dump (transcript).md"
        (out / name).write_text(
            f"---\ntype: source\nrecorded: {when:%Y-%m-%d %H:%M}\nlength: {stamp(info.duration)}\n"
            f"source_file: {path.name}\nstatus: unsorted\ntags:\n  - source\n  - brain-dump\n---\n\n"
            f"# Brain dump · {when:%a %b} {when.day}, {when:%H:%M} (transcript)\n\n"
            "Automatic transcript (Whisper, on this computer); words may be misheard. "
            f"Audio: `{path}`.\n\n" + "\n\n".join(paragraphs(segments)) + "\n", encoding="utf-8")
        print(f"  → {out / name}")


def main() -> None:
    if "--dump" in sys.argv:
        i = sys.argv.index("--dump")
        dump(sys.argv[i + 1:], sys.argv[1] if i > 1 else "small.en")
        return
    RECORDINGS.mkdir(parents=True, exist_ok=True)
    OUT.mkdir(parents=True, exist_ok=True)
    done = {line.split("source_file: ", 1)[1].strip()
            for f in OUT.glob("*.md") for line in f.read_text(encoding="utf-8").splitlines() if line.startswith("source_file: ")}
    todo = [p for p in RECORDINGS.iterdir() if p.suffix.lower() in EXTS]
    memos_from = CONFIG.get("voice_memos_from")
    if memos_from and VOICE_MEMOS.is_dir():
        since = dt.datetime.fromisoformat(memos_from)
        todo += [p for p in VOICE_MEMOS.glob("*.m4a")
                 if start_time(p) >= since and guess_class(start_time(p)) != "Lecture"]
    todo = sorted(p for p in todo if p.name not in done)
    # A Voice Memo that was also AirDropped or copied into the recordings folder is the same audio
    # under another name: skip the memo when a recordings-folder file has the same length.
    folder_lengths = [duration(p) for p in RECORDINGS.iterdir() if p.suffix.lower() in EXTS]
    todo = [p for p in todo if p.parent == RECORDINGS
            or not any(abs(duration(p) - d) < 1.5 for d in folder_lengths if d)]
    if not todo:
        print(f"No new recordings in {RECORDINGS}" + (" or Voice Memos" if memos_from else ""))
        return

    model = WhisperModel(sys.argv[1] if len(sys.argv) > 1 else "small.en", device="cpu", compute_type="int8")
    for path in todo:
        when = start_time(path)
        course = guess_class(when)
        print(f"Transcribing {path.name} ({course}, {when:%a %b %d %H:%M})...", flush=True)
        segments, info = model.transcribe(str(path), vad_filter=True)
        paras = paragraphs(segments)
        name = f"{when:%Y-%m-%d} {course} (transcript).md"
        n = 2
        while (OUT / name).exists():
            name = f"{when:%Y-%m-%d} {course} {n} (transcript).md"
            n += 1
        (OUT / name).write_text(
            f"---\ntype: source\ncourse: {course}\nrecorded: {when:%Y-%m-%d %H:%M}\n"
            f"length: {stamp(info.duration)}\nsource_file: {path.name}\ntags:\n  - source\n  - lecture\n---\n\n"
            f"# {course} lecture · {when:%a %b} {when.day} (transcript)\n\n"
            "Automatic transcript (Whisper, on this computer); names and equations may be misheard. "
            f"Audio: `{path}`.\n\n" + "\n\n".join(paras) + "\n", encoding="utf-8")
        print(f"  → {OUT / name}")


if __name__ == "__main__":
    main()
