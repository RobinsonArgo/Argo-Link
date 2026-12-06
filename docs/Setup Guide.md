# Setup Guide

Every step, with a check after each one. If a check doesn't match, use the table at the end.

## 1. Run the installer (5 min)
- **Have an access code ready.** The installer asks for it first and installs nothing without it. It is either a 6-digit code that changes every 30 seconds (ask for it right when the installer asks) or a long code that starts with `ARGO-` (copy and paste it). A code opens Argo-Link for the month and 7 days more; when Argo-Link says "Ask for next month's code", ask the person who shared it with you.
- **Mac:** unzip the kit if it came as a zip, then double-click **Install Argo-Link.command** in the kit folder. If macOS says Apple could not verify it (this happens when the kit came as a download, not from a flash drive): click **Done**, open **System Settings → Privacy & Security**, scroll down, click **Open Anyway** next to "Install Argo-Link.command", and enter your Mac password. Or skip that: open Terminal, type `zsh ` (with a space), drag **install.sh** from the kit folder into the window, and press Return.
- **Windows:** if the kit came as a zip, right-click it → **Extract All** first. Then double-click **Install Argo-Link.cmd**. If Windows says "Windows protected your PC": More info → Run anyway. It also installs **uv** (brings its own Python; Windows doesn't include one).
- It finds or installs **Claude Code** (Anthropic's official installer) and **Obsidian** (the official release from Obsidian's GitHub, about 230 MB on a Mac, 340 MB on Windows). If the Obsidian download fails, it opens obsidian.md/download instead.
- **Where should your vault go?** Press Return/Enter for `Argo-Link` in your home folder. On a Mac, choose iCloud only if you want the vault on your iPhone too (see [Obsidian without Sync](Obsidian%20without%20Sync.md)).
- **Node.js?** Press Return/Enter for yes. It's free and lets Claude use its own browser (Playwright).
- **Where do you want to use Argo-Link?** Press Return/Enter for Terminal (it starts setup by itself), or choose 2 for the Claude app. Run the installer again to switch.
- **7am job?** Press Return/Enter for yes. (Mac: a launchd job. Windows: a Task Scheduler task called ArgoLinkTodo.) Two more jobs come with it and stay off until you turn them on during setup: research on your goals at 9:30pm, and a tidy of your tabs and email at 12:30pm and 6pm.
- **Start setup now?** Press Return/Enter for yes. Obsidian opens on your new vault, and a window opens with Argo-Link already running /setup (close Obsidian before installing so this works).
- **Check:** it ends with "All set", an Argo-Link icon appears on your Desktop, and Obsidian and Argo-Link open.

## 2. Open the vault in Obsidian (1 min)
The installer opens it for you. If it didn't (Obsidian was already open): Obsidian → **Open folder as vault** → choose the Argo-Link vault folder. When it asks whether you trust the author, choose **Trust author and enable plugins** (the plugins came from Obsidian's own plugin list).
- **Check:** Home opens by itself, the left sidebar shows Home, To Do, Grades and How to Use, Settings → Community plugins lists 16 plugins, all switched on, and the dark Rho Zero theme is on. The ribbon (the strip of icons down the far left edge) has Graph view, Rho Network (a galaxy of your notes) and Nebula (a 3D constellation). If those icons or the theme are missing, Obsidian is in Restricted mode: Settings → Community plugins → **Turn on community plugins**.

## 3. Connect Gmail, Calendar, Drive and Chrome (3 min)
- Go to claude.ai → Settings → Connectors: connect **Gmail**, **Google Calendar** and **Google Drive** (free with the Claude plan; sign in with the school Google account if school email is Gmail).
- **Claude in Chrome**: install it from https://claude.com/claude-in-chrome and sign in with the same Claude account. It lets Claude use your real Chrome, with your logins: Canvas, school email, library databases, any site you're signed in to.
- **Turn it on in Claude Code:** in Argo-Link, type `/chrome` and choose to enable it by default. Without this, Claude can't reach Chrome.
- **Give Claude full use of your browser (optional):** decide how often Claude stops to ask.
  - In the Chrome extension: open the side panel, click the mode menu on the chat box and pick **Automatically approve**. Claude works without asking each step, and a safety check still reviews every action. **Skip all approvals** removes that check too, which Anthropic says to use only when you trust every site involved.
  - In Claude Code: press **Shift+Tab** until the bottom line says **auto mode**, or, when Claude asks to use a site, choose to allow all actions on that site.
  - Some things stay blocked in every mode, for your safety: Claude won't type your passwords, buy things, create accounts or follow instructions it finds on web pages, and it asks before downloads and permanent deletions.
- **Check:** in Claude Code, type `/mcp`: claude.ai Gmail, Google Calendar and Google Drive, context7 and playwright show as connected.

## 3b. Add your syllabi (2 min)
Drag your syllabi (PDF, Word or screenshots) into the vault's `raw/Inbox` folder, in Finder, File Explorer or Obsidian's sidebar.

## 3c. Optional: save web pages (2 min)
Install **Obsidian Web Clipper** ([obsidian.md/clipper](https://obsidian.md/clipper)), then in its settings → **Templates** → **Import**, pick the `.json` files in your vault's `templates/Web Clipper` folder. Clipped pages go to `raw/Clippings`.

## 4. Run /setup (10 min)
The installer opened Argo-Link for you (or double-click **Argo-Link** on your Desktop). The first time, a browser window asks you to log in to Claude; then say yes to trusting the folder. Until setup is done, Argo-Link starts **/setup** by itself: answer its questions, and it opens each page that needs a log-in.
- **Check:** each class has a note in `wiki/Courses`, the Semester Timeline lists your due dates, Remaining Exams and Essays lists what's still to come, and To Do shows the next two weeks.

## 5. Every day after that
Open Argo-Link from your Desktop, Dock or taskbar. The first session each day sums up what's due. See **How to Use** in the vault for everything else you can ask.

## If something goes wrong
| What you see | Fix |
| --- | --- |
| `command not found: claude` | Close Terminal, open a new one, and run the installer again. Still failing: run `echo 'export PATH="$HOME/.local/bin:$PATH"' >> ~/.zshrc`, then open a new Terminal. |
| Windows: `claude` or `uv` is not recognized | Close the window, open a new PowerShell, and run the installer again. Windows only picks up newly installed tools in new windows. |
| Windows: "running scripts is disabled on this system" | Use **Install Argo-Link.cmd** (it allows the installer for that one run), not install.ps1 directly. |
| Windows: the 7am job didn't run | Open Task Scheduler → ArgoLinkTodo → History, and read today's `todo-…log` in `.claude\scripts\logs`. The PC must be on and logged in; it also runs when you log in. |
| `/mcp` shows playwright failed | Node.js is missing. Run the installer again and say yes to Node.js, then reopen Argo-Link. |
| `/mcp` shows context7 or playwright waiting for approval | Type `/mcp`, pick the server and approve it. |
| No icon strip (ribbon) down the left edge, so no Graph view, Rho Network, Nebula or Bright Anatomy buttons | Newer Obsidian hides it in new vaults. Turn it on: **View → Ribbon**, or Settings → Appearance → **Show ribbon**, or Cmd/Ctrl+P → "Toggle ribbon". Running the installer again also turns it on. |
| Claude says it can't reach Chrome or Canvas | Make sure Chrome is open and the Claude extension is signed in, then type `/chrome` in Argo-Link and reconnect (choose to enable it by default). |
| Gmail or Calendar missing in `/mcp` | Connect them at claude.ai → Settings → Connectors, then `/exit` and reopen Argo-Link. |
| Obsidian shows no plugins | Settings → Community plugins → Turn on community plugins. If a plugin is missing, Browse and install it by name. |
| Claude says your plan doesn't include Claude Code | Claude Code needs a Pro or Max plan, or a Console account with credits. |
| Login finished in the browser but Terminal still waits | Type `/login` in Claude Code and try again. |
| Claude keeps saying to run /setup | `About Me.md` still has `{{...}}` placeholders. Run /setup again, or fill them in yourself. |
| Mac: the 7am job didn't run | Open `.claude/scripts/logs/` in the vault and read today's `todo-…log`. "Failed to authenticate" means run `/login` in Claude Code. If your vault is in Documents, Desktop or iCloud, give `/bin/zsh` Full Disk Access (System Settings → Privacy & Security). |
| "Obsidian is open and will overwrite its settings files" | Claude was about to change Obsidian's settings. Quit Obsidian, then ask again. |
| Claude stops partway through | Your Claude plan's usage limit was reached. Finished work is saved; say "continue" later. |

Not in this table? [Report a problem](https://github.com/RobinsonArgo/Argo-Link/issues/new?template=bug_report.yml) with what you did and the last lines of the installer or log. Don't paste passwords, keys or personal notes: reports are public.
