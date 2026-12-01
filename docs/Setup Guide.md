# Setup Guide

Every step, with a check after each one. If a check doesn't match, use the table at the end.

## 1. Run the installer (5 min)
Double-click **Install Study Vault.command** in the kit folder.
- **If macOS says it can't be opened:** right-click it → Open → Open.
- It finds or installs **Claude Code** (Anthropic's official installer) and **Obsidian** (the official release from Obsidian's GitHub, about 230 MB). If the Obsidian download fails, it opens obsidian.md/download instead.
- **Where should your vault go?** Press Return for `~/Study Vault`. Choose iCloud only if you want the vault on your iPhone too (see [Obsidian without Sync](Obsidian%20without%20Sync.md)).
- **7am job?** Press Return for yes.
- **Check:** it ends with "All set" and a Study Vault icon appears on your Desktop.

## 2. Open the vault in Obsidian (1 min)
Obsidian → **Open folder as vault** → choose the Study Vault folder.
- **Check:** the left sidebar shows Home, To Do, Grades and How to Use, and the bookmarks show the same four.

## 3. Add your syllabi (2 min)
Drag your syllabi (PDF, Word or screenshots) into the vault's `raw/Inbox` folder, in Finder or in Obsidian's sidebar.

## 4. Run /setup (10 min)
Double-click **Study Vault** on your Desktop. The first time, a browser window asks you to log in to Claude; then say yes to trusting the folder. Type **/setup** and answer its questions.
- **Check:** each class has a note in `wiki/Courses`, the Semester Timeline lists your due dates, and To Do shows the next two weeks.

## 5. Every day after that
Open Study Vault from your Desktop or Dock. The first session each day sums up what's due. See **How to Use** in the vault for everything else you can ask.

## If something goes wrong
| What you see | Fix |
| --- | --- |
| `command not found: claude` | Close Terminal, open a new one, and run the installer again. Still failing: run `echo 'export PATH="$HOME/.local/bin:$PATH"' >> ~/.zshrc`, then open a new Terminal. |
| Claude says your plan doesn't include Claude Code | Claude Code needs a Pro or Max plan, or a Console account with credits. |
| Login finished in the browser but Terminal still waits | Type `/login` in Claude Code and try again. |
| Claude keeps saying to run /setup | `About Me.md` still has `{{...}}` placeholders. Run /setup again, or fill them in yourself. |
| The 7am job didn't run | Open `.claude/scripts/logs/` in the vault and read today's `todo-…log`. "Failed to authenticate" means run `/login` in Claude Code. If your vault is in Documents, Desktop or iCloud, give `/bin/zsh` Full Disk Access (System Settings → Privacy & Security). |
| "Obsidian is open and will overwrite its settings files" | Claude was about to change Obsidian's settings. Quit Obsidian, then ask again. |
| Claude stops partway through | Your Claude plan's usage limit was reached. Finished work is saved; say "continue" later. |
