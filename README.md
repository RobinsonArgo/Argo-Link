# Study Vault Kit

Turn Claude Code and Obsidian into a study system that knows your classes: a To Do list that keeps itself current, a timeline of every due date, grades with what you need to hit your goal, lecture transcripts turned into notes, lessons that teach you step by step, and notes that link themselves together. Works for any subject. Mac only for now.

## What you need
- A Mac.
- A paid Claude plan (Pro or Max), for Claude Code.
- About 20 minutes and your syllabi (PDFs are fine).
- Obsidian (free). Obsidian Sync is **not** needed.

## Install
**One line, in Terminal** (installs Claude Code, Obsidian and the vault; press Return to accept each recommended answer):
```
curl -fsSL https://raw.githubusercontent.com/RobinsonArgo/study-vault-kit/main/bootstrap.sh | zsh
```
Then do steps 3–5 below.

**Or from a flash drive or downloaded folder:**
1. Double-click **Install Study Vault.command**. If macOS asks, choose Open.
2. Answer the questions; pressing Return takes the recommended choice each time. It installs Claude Code and Obsidian if they're missing.
3. In Obsidian: **Open folder as vault** → choose your new Study Vault folder.
4. Drop your syllabi into the vault's `raw/Inbox` folder.
5. Double-click **Study Vault** on your Desktop, log in to Claude the first time, and type **/setup**.

Step-by-step help, with fixes for common problems: [docs/Setup Guide.md](docs/Setup%20Guide.md). Phone access without paying for Sync: [docs/Obsidian without Sync.md](docs/Obsidian%20without%20Sync.md).

## What's inside
| Part | What it does |
| --- | --- |
| Template vault | `raw / wiki / output` folders, Home, To Do, Semester Timeline, Grades, About Me, How to Use |
| Rules (`CLAUDE.md`) | How Claude keeps the vault organized, links notes both ways, and follows each class's AI policy |
| `/setup` | Reads your syllabi and builds your classes, timeline, To Do dates and grades |
| `/teach` | Lessons that find what you know, plan a path and quiz you, saved as notes |
| Opening routine | First Claude session each day: To Do, grades, catch-up, a short summary |
| 7am job (optional) | Rolls To Do forward every morning, even before you open anything |
| Lecture transcription (optional) | Recordings or iPhone Voice Memos → on-device transcript → notes |
| AI comparisons (optional) | After you hand work in, the AI's attempt next to your real grade |

Everything installs inside your vault (`.claude/`), so it doesn't change Claude Code anywhere else. To remove it, delete the vault folder, `~/Library/LaunchAgents/com.studyvault.todo.plist` and the Desktop launcher.

## Academic integrity
`/setup` records each class's AI policy word for word, and Claude follows it: no help on work a class bans AI for, and AI comparisons only after you've handed your own work in. You're responsible for following your school's rules.
