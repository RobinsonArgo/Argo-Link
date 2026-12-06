# Argo-Link

Turn Claude Code and Obsidian into a study system that knows your classes: a To Do list that keeps itself current, a timeline of every due date, grades with what you need to hit your goal, lecture transcripts turned into notes, lessons that teach you step by step, and notes that link themselves together. Works for any subject, on a Mac or a Windows PC.

## What you need
- A Mac (macOS 13 or later) or a Windows 10/11 PC.
- A paid Claude plan (Pro or Max), for Claude Code.
- About 20 minutes and your syllabi (PDFs are fine).
- Obsidian (free). Obsidian Sync is **not** needed.
- This month's access code, from the person who shared Argo-Link with you (see **Access code** below).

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
| Skills and Commands, Tools, Find Your Way | Notes in the vault (bookmarked in Obsidian) listing every skill and command, every tool and whether you need it, and how to get around |
| Long answers become notes | A lesson, walkthrough or other long piece of work is written into its own note, filed and linked, with a short summary in the chat |
| Opening routine | First Claude session each day: To Do, grades, catch-up, a short summary |
| 7am job (optional) | Rolls To Do forward every morning, even before you open anything |
| Add-ons | **[Bright Classes](https://github.com/RobinsonArgo/Bright-Classes)** (your Canvas classes, schedule, grades and study plan), **[Bright Career](https://github.com/RobinsonArgo/Bright-Career)** (internships and jobs that fit you, applications Claude fills in and you submit) and **[Bright Markets](https://github.com/RobinsonArgo/Bright-Markets)** (market data and a finance calculator). Downloaded from their GitHub releases during install, like Bright Anatomy. A vault installed before they were added gets them from the Setup screen in Argo-Link Web (**Install the add-ons**). Their skills, `/classes` and `/career`, come with Argo-Link |
| What you already have (optional, asked first) | The installer shows what it found and asks before copying anything: your past Claude Code and Codex chats, Claude.ai and ChatGPT exports, and documents from Documents, Desktop and Downloads, into `raw/Chats` and `raw/Documents`. Setup then reads those, plus your school email, Google Drive and Canvas, and writes your classes, schedule, four-year plan, projects and resume. Everything stays on your computer, keys found in chats are blanked out, and the originals aren't changed |
| Class notes by topic | Say "build my class notes": one detailed note per topic and per reading, organized under each class |
| Lecture transcription (optional) | Recordings (or iPhone Voice Memos on a Mac) → on-device transcript → notes |
| Connected tools | Gmail, Google Calendar and Drive (connect at claude.ai, free), Claude in Chrome for Canvas, plus Playwright (Claude's own browser) and Context7 (coding docs). Nothing needs a paid API key |
| Obsidian's skills for Claude | The installer adds [Obsidian's official skills](https://github.com/obsidianmd/obsidian-skills) (Markdown, Bases, Canvas, the Obsidian CLI, Defuddle) to Claude Code |
| Web Clipper templates and a yearly review | [Steph Ango's Web Clipper templates](https://github.com/kepano/clipper-templates) (YouTube, Wikipedia, arXiv, Goodreads, IMDb and more), saving into `raw/Clippings`, and a Year in Review template built on his [40 questions](https://stephanango.com/40-questions) |
| Obsidian plugins and look | Homepage, Spaced Repetition (flashcards), Omnisearch, Calendar, LaTeX Suite, Advanced Tables, Excalidraw, Rho Network (your vault as a galaxy), Nebula (a 3D constellation, a beta plugin from its GitHub release) and **[Bright Anatomy](https://github.com/RobinsonArgo/Bright-Anatomy)**, Argo-Link's own plugin (your vault as a glowing 3D brain and body: classes in the brain, your most-connected notes as the spine), plus the dark Rho Zero theme. All downloaded from their official sources during install |
| AI comparisons (optional) | After you hand work in, the AI's attempt next to your real grade |

Everything installs inside your vault (`.claude/`), so it doesn't change Claude Code anywhere else. To remove it, delete the vault folder and the Desktop launcher, plus the 7am job: on a Mac `~/Library/LaunchAgents/com.argolink.todo.plist`, on Windows the **ArgoLinkTodo** task in Task Scheduler.

## Argo-Link Web
Your notes, your Bright add-ons and Claude Code together in one browser window. The installer asks **Add Argo-Link Web?** and puts **Argo-Link Web** on your Desktop. Double-click it: a small window starts the app and your browser opens it. Leave that window open while you work; close it to stop.

- **It's the same vault.** Notes stay plain Markdown files in your vault folder, so Obsidian keeps working on them, even at the same time. A change made in Obsidian or by Claude shows up in the browser within a second. If a note changes on disk while you have unsaved typing in it, the app asks which version to keep and never overwrites either one.
- **Notes like Obsidian:** file list, tabs, open any note (Cmd/Ctrl+O), every command (Cmd/Ctrl+P), search (Cmd/Ctrl+Shift+F), an editor that shows links, math, tables, callouts, checkboxes and Mermaid diagrams as you type, a reading view (Cmd/Ctrl+E), and a panel of what links to and from the note. It uses your vault's own theme and colors.
- **Setup screen:** a new vault opens on a short checklist: Claude Code found, **Set me up** (Claude asks about your classes and goals and fills in your vault), add-ons installed, add-ons set up for you, classes synced. Each step turns green by itself when it's done. **Install the add-ons** downloads Bright Classes, Career, Markets and Anatomy from their GitHub releases, and nothing else. Find it again any time under **Setup** at the top left.
- **Pinned notes and bookmarks:** Home, To Do, How to Use and Setup stay at the top of the left side. The Bookmarks tab under them is the same list Obsidian shows (it's the same file), so a bookmark made in either app appears in both. Right-click a note or folder to bookmark it, or press Alt+B.
- **Your add-ons as tabs:** Bright Classes, Bright Career, Bright Markets and Bright Anatomy. They're the same add-ons with the same settings as in Obsidian, so an update in Obsidian is an update here.
- **Home screen:** today's To Do (the boxes work), next deadlines, what's due this week and your grades, your apply list, your watch list and a small picture of your notes. Each card opens its tab.
- **Claude Code panel:** Claude Code running in your vault, on the right. Buttons for the everyday jobs (Set me up, Sync my classes, Update my grades, Run my To Do, Set up my add-ons, Teach me, Walk me through) show the exact request before anything runs. When Claude needs your OK, it asks in the panel and you answer there. The app never starts Claude with permission prompts turned off.
- **It stays on your computer.** The app only answers your own browser on this computer (`127.0.0.1`). No account, no cloud copy of your notes, no tracking. The add-ons fetch the same public data they fetch in Obsidian (prices, job postings), and Claude Code talks to Anthropic as it always does. The app never sends, submits, buys or logs in for you.

What works in Obsidian but not here: Obsidian's other plugins (Spaced Repetition, Excalidraw, Bases, Omnisearch and so on), the graph view, and Bright Classes' built-in Canvas sign-in window (use **Sync my classes** in the Claude panel instead). Use Obsidian for those; both apps can be open at once. Running an add-on in both at the same moment is fine for reading, but change an add-on's settings in one place at a time.

To update it, run the installer again. To remove it, delete the Desktop launcher and the `.local/share/argo-link-web` folder in your user folder. Not in the Codex edition.

## Access code
Argo-Link asks for an access code that changes every month. You get it from the person who shared Argo-Link with you.
- **When it asks:** the installer asks before it installs anything, and the Argo-Link launcher and Argo-Link Web ask when the code is missing or has run out. The Bright add-ons inside Obsidian don't ask.
- **How long it lasts:** a code works for its month and 7 days into the next. In the last week Argo-Link says "Ask for next month's code"; paste the new one in when you have it.
- **Where it's kept:** in your user folder (`~/.argo-link/code` on a Mac, `%APPDATA%\Argo-Link\code` on Windows), never in your vault.
- **How it's checked:** on your computer, offline. A code is a digital signature over the month (Ed25519). The kit holds only the public key (`access/public-key.pem`), which can check a code but can't make one. Nothing is sent anywhere and there is no account.
- **What it is and isn't:** it stops casual sharing. It is not strong protection: this code is public, so someone who can program could remove the check from their own copy.

## Something not working?
Check the table at the end of the [Setup Guide](docs/Setup%20Guide.md#if-something-goes-wrong). Still stuck: [report a problem](https://github.com/RobinsonArgo/Argo-Link/issues/new?template=bug_report.yml) (it asks for your computer, what happened and the last lines of the installer; never paste passwords or keys).

## License
Free for personal, school and other noncommercial use under the [PolyForm Noncommercial License 1.0.0](LICENSE). You can't sell it or use it in a paid product or service without permission. To ask about commercial use, [open an issue](https://github.com/RobinsonArgo/Argo-Link/issues).
