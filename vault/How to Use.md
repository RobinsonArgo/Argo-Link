---
type: reference
tags:
  - setup
  - reference
---

# How to Use

Everything Argo-Link does for you, and what to say to make it happen. You talk to Claude in **Claude Code** (the Argo-Link shortcut on your Desktop) and read and study in **Obsidian**. How to get around in Obsidian: [[Find Your Way]]. Every skill and command: [[Skills and Commands]].

## Your first day
1. Drop your syllabi (PDFs, Word files, screenshots) into `raw/Inbox`. See [[Start here]].
2. Open Claude Code and type **/setup**. It asks a few questions, then builds a hub for each class, your [[Semester Timeline]], your [[Remaining Exams and Essays]], the dates in [[To Do]], your [[Grades]] and each class's AI policy.
3. Connect your tools if `/setup` asks: Gmail, Calendar and Drive at claude.ai, and Claude in Chrome for Canvas (type `/chrome` and turn it on by default).
4. In Obsidian, open 🏠 [[Home]]. Everything starts there.

## What to say to Claude
| Say | What happens | Where it ends up |
| --- | --- | --- |
| *(just open Claude Code)* | First session of the day: checks To Do, refreshes grades (if on), catches up the last session and its open items, sums up the day | [[To Do]] |
| **/setup** | Builds or updates your classes from your syllabi. Run it again when a class changes | `wiki/Courses` |
| **/guide** *problem* (or "walk me through this") | Every step of a problem with the reasoning, the math folded so you can try first. You do the last step | `output/Study Guides` |
| **/photo** | Same as /guide, for the problems in the newest photo you AirDropped or saved | `output/Study Guides` |
| **/teach** *topic* | A lesson that finds what you know, plans, teaches and quizzes you | `output/Lessons` |
| **update my grades** | Reads your Canvas scores and recomputes what you need for your goal | [[Grades]] |
| **process my lectures** | Moves in new recordings, transcribes them on your computer, writes notes into the right chapter with the numbers checked | your class notes |
| **sort my brain dump** | Transcribes a voice memo you AirDropped (on your computer) or reads [[Brain Dump]], then puts each thought where it belongs: tasks into To Do, ideas into the right notes | where each thought went |
| **tidy my tabs and email** | Saves your open Chrome tabs into a note grouped by class (Mac), closes exact duplicates, labels new email and archives newsletters (never deletes) | `output/Tidy` |
| **build my class notes** (or name a class) | Puts a whole class into Obsidian by topic: one detailed note per topic (ideas, examples, common mistakes, self-check) plus a note for each reading, linked to the class hub | `wiki/Courses` |
| **notes on** *a reading* | An in-depth reading note: section by section, key figures and terms, passages worth marking | your class notes |
| **make flashcards for** *topic* | Flashcards you review with Spaced Repetition | a study guide |
| **start my assignments** | For each new assignment note: saves the instructions and PDF, then starts the work as far as that class's AI rule allows. Never submits | [[Assignments]] |
| **research my goals** | Researches one or two of your [[Improvement Goals]] and writes a note with ideas to try | [[Research]] |
| **do backlog item** *N* | Does one idea from the research list (or "skip item N") | [[Improvement Backlog]] |
| **add this to my improvement goals** | Adds a goal for the research to work on. Claude also adds one when you describe a new goal | [[Improvement Goals]] |
| **pick my Learn and Do for the week** | Picks 2–3 small things to learn or try and puts them in To Do with 🌱 | [[Learn and Do Map]] |
| **run my AI comparisons** | After you hand work in: the AI's own attempt, then your grade vs. the AI's, emailed to you | [[AI Comparisons]] |
| **/todo** | Runs the morning check again any time | [[To Do]] |
| **update my usage** | How much Claude you've used, by day and session | [[Claude Usage]] |
| "where are my notes on…?", "what's due Friday?" | Claude searches the vault and answers with links | — |

## What runs by itself
- **7:00am** (if you turned on the daily job): To Do rolls to today, unfinished work carries over into a free slot (and onto your calendar, if you chose study blocks), new email and Canvas deadlines are added, and each task gets where to go, what to try and how to check it.
- **12:30pm and 6:00pm** (if the tidy job is on): your open Chrome tabs are saved to a note (Mac), new email is labeled, and only newsletters are archived.
- **9:30pm** (if nightly research is on): Claude researches one or two of your goals and leaves a note; the next morning's To Do links it.
- **Every 30 minutes** (Mac, if Bright Career's search window is on): new openings are found even with Obsidian closed.
- You choose these in `/setup`; they're listed under Features in [[About Me]]. Change one by telling Claude ("turn off the tidy job").
- **First Claude session each day:** the opening routine above.
- **After every Claude reply:**
  - the vault's index rebuilds;
  - the **self-connect check** makes sure every new note links to related notes and they link back. If something is one-way, Claude fixes it before finishing;
  - a guard stops edits to your original sources and to Obsidian's settings while Obsidian is open.

## Claude learns how you like to work
[[About Me]] has a section called "How I like Claude to work". When you correct Claude or say what you prefer ("always show the steps", "shorter answers"), it adds a line there, and every later session follows it.

## How your notes stay connected
Claude links every new note to its class and the ideas it uses, and links back from those notes, without being asked. Ideas that show up in two classes get their own note in `wiki/Concepts`. Follow links to move around. The **Backlinks** panel shows what links to the note you're on.

## In Obsidian
- **Flashcards:** run *Spaced Repetition: Review flashcards* from the command palette (Cmd/Ctrl+P). It schedules each card for when you're about to forget it.
- **Search everything,** including PDFs: Omnisearch (Cmd/Ctrl+Shift+O). **Open any note:** Cmd/Ctrl+O.
- **Math:** LaTeX Suite turns quick typing into math (`$x^2$`). **Drawings:** *Excalidraw: Create new drawing*. **Tables:** press Tab inside a table to line it up.

## Argo-Link Web
Double-click **Argo-Link Web** on your Desktop (if you added it when installing) to get your notes, your Bright add-ons and Claude Code in one browser window. It works on this same vault folder, so use it and Obsidian side by side: a change in one shows up in the other within a second. **Home**, **To Do**, **How to Use** and **Setup** stay pinned at the top left, with your bookmarks (the same ones Obsidian shows) under them. **Setup** is the checklist of what's done and what's left. Start on the home screen: today's To Do, next deadlines, what's due, grades, your apply list and watch list. The **Claude Code** tab on the right has a button for each everyday job; it shows the exact request before it runs, and Claude asks for your OK in the panel. Open any note with Cmd/Ctrl+O, any command with Cmd/Ctrl+P, and switch between editing and reading with Cmd/Ctrl+E. Flashcards, drawings and Obsidian's other plugins still live in Obsidian. It runs only on this computer. Bookmark its page (`http://127.0.0.1:4848`, Cmd/Ctrl+D) to get back to it: on a Mac, if you said yes to keeping it running when installing, the bookmark always opens; otherwise double-click **Argo-Link Web** first, leave its small window open while you use it, and close it to stop.

## Academic integrity
Every skill follows each class's AI policy from your syllabus (the table in `CLAUDE.md`). Where a class bans AI, Claude only tells you where things are. AI comparisons start only after you've handed your own work in. Following your school's rules is up to you.

## When you hit your usage limit
Claude may stop partway through a big task. Nothing breaks, and finished work is saved. Say **"continue"** later. Type `/usage` in Claude Code to see your plan's live limits.

## If something goes wrong
- "Argo-Link needs an access code": access lasts for the month and 7 days into the next. Ask the person who shared Argo-Link with you for a new code (6 digits, or a long one that starts with ARGO-) and enter it where it asks.
- The Setup Guide in the Argo-Link download has a fixes table.
- Can't reach Canvas: make sure Chrome is open and the Claude extension is signed in, then type `/chrome`.
- Still stuck: report a problem at github.com/RobinsonArgo/Argo-Link (Issues). Never paste passwords or keys.

**Checks you can run:** `python3 .claude/scripts/vault_links.py` (one-way links on new notes) and `python3 .claude/scripts/vault_index.py --lint` (broken links). On Windows, Claude runs these with `uv run --no-project --python 3.12 python`.

## Related
[[Home]] · [[Find Your Way]] · [[Skills and Commands]] · [[Tools]] · [[About Me]] · [[Claude Sessions]] · [[Start here]]
