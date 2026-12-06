# Argo-Link for Codex

Turn Codex and Obsidian into a study system that knows your classes: a To Do list that keeps itself current, a timeline of every due date, grades with what you need to hit your goal, lecture transcripts turned into notes, lessons that teach you step by step, and notes that link themselves together. Works for any subject, on a Mac or a Windows PC.

This is the Codex version of Argo-Link: the same vault, skills and daily routine, run by OpenAI's Codex.

## What you need
- A Mac (macOS 13 or later) or a Windows 10/11 PC.
- A ChatGPT plan that includes Codex (Plus, Pro, Business, Edu or Enterprise).
- About 20 minutes and your syllabi (PDFs are fine).
- Obsidian (free). Obsidian Sync is **not** needed.
- An access code, from the person who shared Argo-Link with you (see **Access code** below).

## Install on a Mac
1. Unzip it if it's a zip, then double-click **Install Argo-Link.command**. If macOS says Apple could not verify it: click **Done**, open **System Settings → Privacy & Security**, scroll down, click **Open Anyway** next to "Install Argo-Link.command", and enter your Mac password. Or skip that: open Terminal, type `zsh ` (with a space), drag **install.sh** from this folder into the window, and press Return.
2. Answer the questions; pressing Return takes the recommended choice each time. It installs Codex and Obsidian if they're missing, then opens Obsidian on your new vault and Argo-Link with $setup already running.
3. If Obsidian didn't open your vault (it was already open): **Open folder as vault** → choose your new Argo-Link folder.
4. Drop your syllabi into the vault's `raw/Inbox` folder.
5. In the Argo-Link window, sign in with ChatGPT, trust the folder and its hooks (`/hooks`), and answer $setup's questions. Later, double-click **Argo-Link** on your Desktop (until setup is done, it starts $setup by itself).

## Install on Windows
If it's a zip, right-click it → **Extract All** first (it won't run from inside the zip). Then double-click **Install Argo-Link.cmd**. If Windows shows "Windows protected your PC", click **More info → Run anyway**. Then do steps 2–5 above. Windows also gets **uv**, a small free tool that brings the Python the vault's scripts need.

Step-by-step help, with fixes for common problems: [docs/Setup Guide.md](docs/Setup%20Guide.md). Phone access without paying for Sync: [docs/Obsidian without Sync.md](docs/Obsidian%20without%20Sync.md).

## What's inside
| Part | What it does |
| --- | --- |
| Template vault | `raw / wiki / output` folders, Home, To Do, Semester Timeline, Remaining Exams and Essays, Grades, About Me, How to Use |
| Rules (`AGENTS.md`) | How Codex keeps the vault organized, links notes both ways, and follows each class's AI policy |
| `$setup` | Reads your syllabi and builds your classes, timeline, To Do dates and grades |
| `$teach` | Lessons that find what you know, plan a path and quiz you, saved as notes |
| `$guide` | Step-by-step walkthroughs of a problem, leaving the last step for you (follows each class's AI policy) |
| `$photo`, `$todo` | Walk through the problems in a photo you AirDropped; run the morning To Do check on demand |
| Pinned notes | To Do, Home, How to Use, Skills and Commands, Semester Timeline, Remaining Exams and Essays and Grades are bookmarked in Obsidian's sidebar |
| Skills and Commands, Find Your Way | Notes in the vault (bookmarked in Obsidian) listing every skill and command, and how to get around |
| Opening routine | First Codex session each day: To Do, grades, catch-up, a short summary |
| 7am job (optional) | Rolls To Do forward every morning, even before you open anything |
| Add-ons (separate downloads) | **[Bright Classes](https://github.com/RobinsonArgo/Bright-Classes)** (your Canvas classes, schedule, grades and study plan) and **[Bright Career](https://github.com/RobinsonArgo/Bright-Career)** (internships and jobs that fit you). Each installs on its own, but runs only in an Argo-Link vault; their skills come with Argo-Link |
| What you already have (optional, asked first) | The installer shows what it found and asks before copying anything: your past Codex chats and other AI chats on this computer, ChatGPT exports, and documents from Documents, Desktop, Downloads and your cloud drive folders (iCloud Drive, Google Drive, OneDrive, Dropbox), into `raw/Chats` and `raw/Documents`. Setup then reads those, plus your school email, Google Drive and Canvas, and writes your classes, schedule, four-year plan, projects and resume. Everything stays on your computer, keys found in chats are blanked out, and the originals aren't changed |
| Class notes by topic | Say "build my class notes": one detailed note per topic and per reading, organized under each class |
| Lecture transcription (optional) | Recordings (or iPhone Voice Memos on a Mac) → on-device transcript → notes |
| Connected tools | Gmail, Google Calendar and Drive (ChatGPT's apps, `/apps`), Playwright (Codex's own browser, where you sign in to Canvas once) and Context7 (coding docs). Nothing needs a paid API key |
| Obsidian's skills for Codex | The installer adds [Obsidian's official skills](https://github.com/obsidianmd/obsidian-skills) (Markdown, Bases, Canvas, the Obsidian CLI, Defuddle) to Codex |
| Web Clipper templates and a yearly review | [Steph Ango's Web Clipper templates](https://github.com/kepano/clipper-templates) (YouTube, Wikipedia, arXiv, Goodreads, IMDb and more), saving into `raw/Clippings`, and a Year in Review template built on his [40 questions](https://stephanango.com/40-questions) |
| Obsidian plugins and look | Homepage, Spaced Repetition (flashcards), Omnisearch, Calendar, LaTeX Suite, Advanced Tables, Excalidraw, Rho Network (your vault as a galaxy), Nebula (a 3D constellation, a beta plugin from its GitHub release) and **[Bright Anatomy](https://github.com/RobinsonArgo/Bright-Anatomy)**, Argo-Link's own plugin (your vault as a glowing 3D brain and body: classes in the brain, your most-connected notes as the spine), plus the dark Rho Zero theme. All downloaded from their official sources during install |
| AI comparisons (optional) | After you hand work in, the AI's attempt next to your real grade |

The vault's settings live inside it (`.codex/` and `.agents/`), so Codex works as before in your other folders. The installer adds only Obsidian's skills plugin to Codex itself, and Codex remembers that you trusted the vault. To remove Argo-Link, delete the vault folder and the Desktop launcher, plus the background jobs: on a Mac `~/Library/LaunchAgents/com.argolink.todo.plist`, `com.argolink.research.plist`, `com.argolink.tidy.plist` and `com.brightcareer.search.plist`, on Windows the **ArgoLinkTodo**, **ArgoLinkResearch** and **ArgoLinkTidy** tasks in Task Scheduler.

## Argo-Link Web
The installer can also add **Argo-Link Web**: your notes, the Bright add-ons and Codex in one browser window, on this computer only. Double-click **Argo-Link Web** on your Desktop, or bookmark `http://127.0.0.1:4848` (on a Mac the installer can keep it running so the bookmark always opens). It works on the same vault folder as Obsidian, so use them side by side. The **Codex** tab has a button for each everyday job; it shows the exact request before it runs, and Codex asks for your OK in the panel.

## Access code
Argo-Link asks for an access code. You get it from the person who shared Argo-Link with you.
- **A 6-digit code:** it changes every 30 seconds, like the code from an authenticator app, so ask for it when you are ready to type it. Entering one opens Argo-Link for the rest of the month and 7 days more.
- **A long code** that starts with `ARGO-` and the month works the same way and can be sent ahead of time. Copy and paste it.
- **A permanent code:** some people are given a code that starts with `ARGO-FOREVER-`. It is entered once and never runs out.
- **When it asks:** the installer asks before it installs anything, and the Argo-Link launcher asks when your access is missing or has run out. In the last week Argo-Link says "Ask for next month's code".
- **Where it's kept:** in your user folder (`~/.argo-link/code` on a Mac, `%APPDATA%\Argo-Link\code` on Windows), never in your vault.
- **How it's checked:** on your computer, offline. Nothing is sent anywhere and there is no account. Long and permanent codes are digital signatures (Ed25519) checked with the public key in `access/public-key.pem`. 6-digit codes are checked with a secret that comes only inside the download you were handed, so a copy taken straight from GitHub can't use them.
- **What it is and isn't:** it stops casual sharing. It is not strong protection: someone who can program could remove the check from their own copy, or read the secret out of a download.

## Something not working?
Check the table at the end of the [Setup Guide](docs/Setup%20Guide.md#if-something-goes-wrong). Still stuck: [report a problem](https://github.com/RobinsonArgo/Argo-Link/issues/new?template=bug_report.yml) and say you use the Codex version (never paste passwords or keys).

## License
Free for personal, school and other noncommercial use under the [PolyForm Noncommercial License 1.0.0](LICENSE). You can't sell it or use it in a paid product or service without permission. To ask about commercial use, [open an issue](https://github.com/RobinsonArgo/Argo-Link/issues).
