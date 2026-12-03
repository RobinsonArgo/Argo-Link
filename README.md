# Argo-Link

Turn Claude Code and Obsidian into a study system that knows your classes: a To Do list that keeps itself current, a timeline of every due date, grades with what you need to hit your goal, lecture transcripts turned into notes, lessons that teach you step by step, and notes that link themselves together. Works for any subject, on a Mac or a Windows PC.

## What you need
- A Mac (macOS 13 or later) or a Windows 10/11 PC.
- A paid Claude plan (Pro or Max), for Claude Code.
- About 20 minutes and your syllabi (PDFs are fine).
- Obsidian (free). Obsidian Sync is **not** needed.

## Install on a Mac
**One line, in Terminal** (installs Claude Code, Obsidian and the vault; press Return to accept each recommended answer):
```
curl -fsSL https://raw.githubusercontent.com/RobinsonArgo/Argo-Link/main/bootstrap.sh | zsh
```
Then do steps 3–5 below.

**Or from a flash drive or downloaded folder:**
1. Unzip it if it's a zip, then double-click **Install Argo-Link.command**. If macOS says Apple could not verify it (this happens when the kit came as a download, not from a flash drive): click **Done**, open **System Settings → Privacy & Security**, scroll down, click **Open Anyway** next to "Install Argo-Link.command", and enter your Mac password. Or skip that: open Terminal, type `zsh ` (with a space), drag **install.sh** from the kit folder into the window, and press Return.
2. Answer the questions; pressing Return takes the recommended choice each time. It installs Claude Code and Obsidian if they're missing, then opens Obsidian on your new vault and Argo-Link with /setup already running.
3. If Obsidian didn't open your vault (it was already open): **Open folder as vault** → choose your new Argo-Link folder.
4. Drop your syllabi into the vault's `raw/Inbox` folder.
5. Log in to Claude when asked and answer /setup's questions; it opens each page that needs a log-in. Later, double-click **Argo-Link** on your Desktop (until setup is done, it starts /setup by itself).

## Install on Windows
**One line, in PowerShell** (Start menu → type PowerShell → Enter):
```
irm https://raw.githubusercontent.com/RobinsonArgo/Argo-Link/main/bootstrap.ps1 | iex
```
Then do steps 3–5 above.

**Or from a flash drive or downloaded folder:** if it's a zip, right-click it → **Extract All** first (it won't run from inside the zip). Then double-click **Install Argo-Link.cmd**. If Windows shows "Windows protected your PC", click **More info → Run anyway**. Then do steps 2–5 above. Windows also gets **uv**, a small free tool that brings the Python the vault's scripts need.

Step-by-step help, with fixes for common problems: [docs/Setup Guide.md](docs/Setup%20Guide.md). Phone access without paying for Sync: [docs/Obsidian without Sync.md](docs/Obsidian%20without%20Sync.md).

## What's inside
| Part | What it does |
| --- | --- |
| Template vault | `raw / wiki / output` folders, Home, To Do, Semester Timeline, Remaining Exams and Essays, Grades, About Me, How to Use |
| Rules (`CLAUDE.md`) | How Claude keeps the vault organized, links notes both ways, and follows each class's AI policy |
| `/setup` | Reads your syllabi and builds your classes, timeline, To Do dates and grades |
| `/teach` | Lessons that find what you know, plan a path and quiz you, saved as notes |
| `/guide` | Step-by-step walkthroughs of a problem, leaving the last step for you (follows each class's AI policy) |
| `/photo`, `/todo` | Walk through the problems in a photo you AirDropped; run the morning To Do check on demand |
| Pinned notes | To Do, Home, How to Use, Skills and Commands, Semester Timeline, Remaining Exams and Essays and Grades are bookmarked in Obsidian's sidebar |
| Skills and Commands, Find Your Way | Notes in the vault (bookmarked in Obsidian) listing every skill and command, and how to get around |
| Opening routine | First Claude session each day: To Do, grades, catch-up, a short summary |
| 7am job (optional) | Rolls To Do forward every morning, even before you open anything |
| Add-ons (separate downloads) | **[Bright Classes](https://github.com/RobinsonArgo/Bright-Classes)** (your Canvas classes, schedule, grades and study plan) and **[Bright Career](https://github.com/RobinsonArgo/Bright-Career)** (internships and jobs that fit you, applications Claude fills in and you submit). Each installs on its own, but runs only in an Argo-Link vault; their skills, `/classes` and `/career`, come with Argo-Link |
| What you already have (optional, asked first) | The installer shows what it found and asks before copying anything: your past Claude Code and Codex chats, Claude.ai and ChatGPT exports, and documents from Documents, Desktop and Downloads, into `raw/Chats` and `raw/Documents`. Setup then reads those, plus your school email, Google Drive and Canvas, and writes your classes, schedule, four-year plan, projects and resume. Everything stays on your computer, keys found in chats are blanked out, and the originals aren't changed |
| Class notes by topic | Say "build my class notes": one detailed note per topic and per reading, organized under each class |
| Lecture transcription (optional) | Recordings (or iPhone Voice Memos on a Mac) → on-device transcript → notes |
| Connected tools | Gmail, Google Calendar and Drive (connect at claude.ai, free), Claude in Chrome for Canvas, plus Playwright (Claude's own browser) and Context7 (coding docs). Nothing needs a paid API key |
| Obsidian's skills for Claude | The installer adds [Obsidian's official skills](https://github.com/obsidianmd/obsidian-skills) (Markdown, Bases, Canvas, the Obsidian CLI, Defuddle) to Claude Code |
| Web Clipper templates and a yearly review | [Steph Ango's Web Clipper templates](https://github.com/kepano/clipper-templates) (YouTube, Wikipedia, arXiv, Goodreads, IMDb and more), saving into `raw/Clippings`, and a Year in Review template built on his [40 questions](https://stephanango.com/40-questions) |
| Obsidian plugins and look | Homepage, Spaced Repetition (flashcards), Omnisearch, Calendar, LaTeX Suite, Advanced Tables, Excalidraw, Rho Network (your vault as a galaxy), Nebula (a 3D constellation, a beta plugin from its GitHub release) and **[Bright Anatomy](https://github.com/RobinsonArgo/Bright-Anatomy)**, Argo-Link's own plugin (your vault as a glowing 3D brain and body: classes in the brain, your most-connected notes as the spine), plus the dark Rho Zero theme. All downloaded from their official sources during install |
| AI comparisons (optional) | After you hand work in, the AI's attempt next to your real grade |

Everything installs inside your vault (`.claude/`), so it doesn't change Claude Code anywhere else. To remove it, delete the vault folder and the Desktop launcher, plus the 7am job: on a Mac `~/Library/LaunchAgents/com.argolink.todo.plist`, on Windows the **ArgoLinkTodo** task in Task Scheduler.

## Something not working?
Check the table at the end of the [Setup Guide](docs/Setup%20Guide.md#if-something-goes-wrong). Still stuck: [report a problem](https://github.com/RobinsonArgo/Argo-Link/issues/new?template=bug_report.yml) (it asks for your computer, what happened and the last lines of the installer; never paste passwords or keys).

## License
Free for personal, school and other noncommercial use under the [PolyForm Noncommercial License 1.0.0](LICENSE). You can't sell it or use it in a paid product or service without permission. To ask about commercial use, [open an issue](https://github.com/RobinsonArgo/Argo-Link/issues).
