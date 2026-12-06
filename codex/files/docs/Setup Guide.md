# Setup Guide (Codex)

Every step, with a check after each one. If a check doesn't match, use the table at the end.

## 1. Run the installer (5 min)
- **Mac:** unzip the kit if it came as a zip, then double-click **Install Argo-Link.command** in the kit folder. If macOS says Apple could not verify it (this happens when the kit came as a download, not from a flash drive): click **Done**, open **System Settings → Privacy & Security**, scroll down, click **Open Anyway** next to "Install Argo-Link.command", and enter your Mac password. Or skip that: open Terminal, type `zsh ` (with a space), drag **install.sh** from the kit folder into the window, and press Return.
- **Windows:** if the kit came as a zip, right-click it → **Extract All** first. Then double-click **Install Argo-Link.cmd**. If Windows says "Windows protected your PC": More info → Run anyway. It also installs **uv** (brings its own Python; Windows doesn't include one).
- It finds or installs **Codex** (OpenAI's official installer) and **Obsidian** (the official release from Obsidian's GitHub, about 230 MB on a Mac, 340 MB on Windows). If the Obsidian download fails, it opens obsidian.md/download instead.
- **Where should your vault go?** Press Return/Enter for `Argo-Link` in your home folder. On a Mac, choose iCloud only if you want the vault on your iPhone too (see [Obsidian without Sync](Obsidian%20without%20Sync.md)).
- **Node.js?** Press Return/Enter for yes. It's free and lets Codex use its own browser (Playwright).
- **Where do you want to use Argo-Link?** Press Return/Enter for Terminal (it starts setup by itself), or choose 2 for the Codex app. Run the installer again to switch.
- **7am job?** Press Return/Enter for yes. (Mac: a launchd job. Windows: a Task Scheduler task called ArgoLinkTodo.) Two more jobs come with it and stay off until you turn them on during setup: research on your goals at 9:30pm, and a tidy of your tabs and email at 12:30pm and 6pm.
- **Start setup now?** Press Return/Enter for yes. Obsidian opens on your new vault, and a window opens with Argo-Link already running $setup (close Obsidian before installing so this works).
- **Check:** it ends with "All set", an Argo-Link icon appears on your Desktop, and Obsidian and Argo-Link open.

## 2. Open the vault in Obsidian (1 min)
The installer opens it for you. If it didn't (Obsidian was already open): Obsidian → **Open folder as vault** → choose the Argo-Link vault folder. When it asks whether you trust the author, choose **Trust author and enable plugins** (the plugins came from Obsidian's own plugin list).
- **Check:** Home opens by itself, the left sidebar shows Home, To Do, Grades and How to Use, Settings → Community plugins lists 16 plugins, all switched on, and the dark Rho Zero theme is on. The ribbon (the strip of icons down the far left edge) has Graph view, Rho Network (a galaxy of your notes) and Nebula (a 3D constellation). If those icons or the theme are missing, Obsidian is in Restricted mode: Settings → Community plugins → **Turn on community plugins**.

## 3. Open Codex and trust the vault (2 min)
The installer opened Argo-Link for you (later, double-click **Argo-Link** on your Desktop). The first time:
- **Sign in with ChatGPT** in the browser window that opens. Codex needs a ChatGPT plan that includes it (Plus, Pro, Business, Edu or Enterprise).
- **Trust the folder:** say yes when Codex asks whether to trust the Argo-Link folder. Without that, Codex ignores the vault's settings and hooks.
- **Trust the hooks:** if Codex says hooks need review, type `/hooks`, look them over and trust them. They are the vault's own: one stops edits to your original sources, one keeps the index and links current after each reply, and one runs the morning check the first time you open Codex each day.
- **Check:** type `/mcp`: context7 and playwright are listed. Type `/hooks`: three hooks, all trusted.

## 4. Connect Gmail, Calendar, Drive and Canvas (3 min)
- **Gmail, Google Calendar and Google Drive:** in Codex, type `/apps` (or go to chatgpt.com → Settings → Apps) and connect them, with the school Google account if school email is Gmail. Codex uses the same apps as ChatGPT.
- **Canvas and other sites you sign in to:** Codex uses its own browser (Playwright). The first time a task needs Canvas, Codex opens it there; sign in yourself in that window. It keeps the login, so you only do this once. Codex never types your passwords.
- **How often Codex asks:** type `/permissions` to choose whether it asks before each change or works on its own inside the vault. Some things stay with you in every mode: passwords, purchases and creating accounts.
- **Check:** type `/apps`: Gmail, Google Calendar and Google Drive show as connected.

## 4b. Add your syllabi (2 min)
Drag your syllabi (PDF, Word or screenshots) into the vault's `raw/Inbox` folder, in Finder, File Explorer or Obsidian's sidebar.

## 4c. Optional: save web pages (2 min)
Install **Obsidian Web Clipper** ([obsidian.md/clipper](https://obsidian.md/clipper)), then in its settings → **Templates** → **Import**, pick the `.json` files in your vault's `templates/Web Clipper` folder. Clipped pages go to `raw/Clippings`.

## 5. Run $setup (10 min)
Until setup is done, Argo-Link starts **$setup** by itself (or type it, or pick setup from **/skills**). Answer its questions.
- **Check:** each class has a note in `wiki/Courses`, the Semester Timeline lists your due dates, Remaining Exams and Essays lists what's still to come, and To Do shows the next two weeks.

## 6. Every day after that
Open Argo-Link from your Desktop, Dock or taskbar. The first session each day sums up what's due. See **How to Use** in the vault for everything else you can ask.

## If something goes wrong
| What you see | Fix |
| --- | --- |
| `command not found: codex` | Close Terminal, open a new one, and run the installer again. Still failing: run `echo 'export PATH="$HOME/.local/bin:$PATH"' >> ~/.zshrc`, then open a new Terminal. |
| Windows: `codex` or `uv` is not recognized | Close the window, open a new PowerShell, and run the installer again. Windows only picks up newly installed tools in new windows. |
| Windows: "running scripts is disabled on this system" | Use **Install Argo-Link.cmd** (it allows the installer for that one run), not install.ps1 directly. |
| Windows: the 7am job didn't run | Open Task Scheduler → ArgoLinkTodo → History, and read today's `todo-…log` in `.codex\scripts\logs`. The PC must be on and logged in; it also runs when you log in. |
| Codex doesn't follow the vault's rules, or `/mcp` lists no servers | The folder isn't trusted. Quit Codex, open Argo-Link again and say yes to trusting the folder. |
| No morning summary, or new notes don't get linked back | The hooks aren't trusted yet. Type `/hooks` and trust Argo-Link's three hooks. |
| `/mcp` shows playwright failed | Node.js is missing. Run the installer again and say yes to Node.js, then reopen Argo-Link. |
| No icon strip (ribbon) down the left edge, so no Graph view, Rho Network, Nebula or Bright Anatomy buttons | Newer Obsidian hides it in new vaults. Turn it on: **View → Ribbon**, or Settings → Appearance → **Show ribbon**, or Cmd/Ctrl+P → "Toggle ribbon". Running the installer again also turns it on. |
| Codex can't reach Canvas | Ask it to open Canvas in its browser, then sign in in that window. |
| Gmail or Calendar missing | Type `/apps` in Codex and connect them, then `/exit` and reopen Argo-Link. |
| Obsidian shows no plugins | Settings → Community plugins → Turn on community plugins. If a plugin is missing, Browse and install it by name. |
| Codex says your plan doesn't include it | Codex needs a ChatGPT Plus, Pro, Business, Edu or Enterprise plan. |
| Sign-in finished in the browser but Terminal still waits | Quit Codex, run `codex login` in Terminal, then open Argo-Link again. |
| Codex keeps saying to run $setup | `About Me.md` still has `{{...}}` placeholders. Run $setup again, or fill them in yourself. |
| Mac: the 7am job didn't run | Open `.codex/scripts/logs/` in the vault and read today's `todo-…log`. A login error means run `codex login` in Terminal. If your vault is in Documents, Desktop or iCloud, give `/bin/zsh` Full Disk Access (System Settings → Privacy & Security). |
| "Obsidian is open and will overwrite its settings files" | Codex was about to change Obsidian's settings. Quit Obsidian, then ask again. |
| Codex stops partway through | Your plan's usage limit was reached (`/status` shows when it resets). Finished work is saved; say "continue" later. |

Not in this table? [Report a problem](https://github.com/RobinsonArgo/Argo-Link/issues/new?template=bug_report.yml) with what you did and the last lines of the installer or log, and say you use the Codex version. Don't paste passwords, keys or personal notes: reports are public.
