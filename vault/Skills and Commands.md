---
type: reference
tags:
  - reference
  - setup
---

# Skills and Commands

Everything Claude can do in this vault, and how to start it. Type a slash command (like `/guide`) in Claude Code, or just say the phrase. Claude also picks the right skill on its own when your request fits one.

## Skills (built into this vault)
| Skill | What it does | Start it with | Saves to |
| --- | --- | --- | --- |
| **/setup** | Interviews you, reads your syllabi, and builds your class hubs, Semester Timeline, Remaining Exams and Essays, To Do dates, Grades and each class's AI policy, then your goals, how you like Claude to work, Learn and Do ideas, add-ons and background jobs. Run it again when a class changes | `/setup` | `wiki/Courses`, main folder |
| **/teach** | A lesson: finds what you already know, plans a path, teaches with quizzes and by-hand problems, and ends when you can do it alone | `/teach <topic>`, "teach me…" | `output/Lessons` |
| **/classes** | Syncs Canvas (assignments, grades, announcements, inbox, files) and school email into Bright Classes, through Chrome. Read-only | `/classes`, "sync my classes" | `raw/Canvas` |
| **/career** | Works your Bright Career apply list: tailors your resume and a cover letter, fills each application, and **stops before submit** for you to check. Also finds research programs and updates applications from email | `/career`, "apply to my queued jobs" | `wiki/Career` |
| **/guide** | A step-by-step walkthrough of one problem: what it asks, the plan, every step with why it works (worked math folded so you can try first). **You do the last step.** Graded homework gets a similar practice problem instead, and work your class bans AI for is refused | `/guide`, "walk me through this" | `output/Study Guides/<class>` |

### Obsidian's official skills (added by the installer)
From [obsidianmd/obsidian-skills](https://github.com/obsidianmd/obsidian-skills). Claude uses them by itself when the task needs them.

| Skill | What it does |
| --- | --- |
| obsidian-markdown | Writes proper Obsidian notes: links, embeds, callouts, properties |
| obsidian-bases | Builds `.base` table and card views of your notes |
| json-canvas | Makes and edits Canvas boards (mind maps, flowcharts) |
| obsidian-cli | Works with the vault through Obsidian's command line |
| defuddle | Turns a web page into clean Markdown |

## Commands
| Command | What it does |
| --- | --- |
| **/photo** | Takes the newest photo you AirDropped or saved (a worksheet, a textbook page) and walks through its problems the `/guide` way. Circle the ones you want |
| **/todo** | Checks that today's To Do is complete and gives the day's summary, the same as the first Claude Code session of the day |

## Things to say (workflows)
| Say | What happens |
| --- | --- |
| **update my grades** | Reads your Canvas scores and recomputes where each class stands and what you need |
| **run my AI comparisons** | After you've handed work in: the AI's own attempt, then your grade vs. the AI's, emailed to you |
| **process my lectures** | Moves new recordings in, transcribes them on your computer, and writes notes into the right chapter or class, with numbers checked |
| **sort my brain dump** | Transcribes a voice memo you saved to Downloads, or reads [[Brain Dump]], and sorts every thought: tasks into To Do, ideas and plans into the right notes, questions answered |
| **tidy my tabs and email** | Saves open Chrome tabs to a note by class and closes exact duplicates (Mac), labels new email and archives only newsletters, listing each so you can undo it |
| **make flashcards for…** | Flashcards for the Spaced Repetition plugin |
| **start my assignments** | Saves each new assignment's instructions and PDF into its note and starts the work as far as the class's AI rule allows. Never submits |
| **research my goals** | Researches one or two of your Improvement Goals now and writes a note with ideas |
| **do backlog item N** / **skip item N** | Does, or drops, one idea from the Improvement Backlog |
| **pick my Learn and Do for the week** | Puts 2–3 small things to learn or try into To Do with 🌱 |
| **build my class notes** (or name a class) | Puts a whole class into Obsidian by topic: one detailed note per topic (ideas, examples, common mistakes, self-check) plus a note for each reading, linked to the class hub |
| **notes on <reading>** | An in-depth reading note: summary section by section, key figures and terms, passages worth marking |
| **bring in my chats and documents** | Copies new Claude Code, Codex, Claude.ai and ChatGPT chats and your documents into the vault (only with your OK), then updates your projects, resume and classes from them | `raw/Chats`, `raw/Documents` |
| **update my usage** | Refreshes Claude Usage |
| **continue** | Picks up where Claude stopped (for example after a usage limit) |

## Runs by itself
- **First Claude Code session each day:** checks To Do, refreshes grades (if on), catches up the last session's note and its open items, and sums up the day.
- **7am job** (if installed): rolls To Do forward, carries over unfinished work into a free slot, adds email and Canvas items, and gives each task where to go, what to try and how to check it.
- **Tidy job** (12:30pm and 6pm, if on): saves open Chrome tabs to a note (Mac), labels new email, archives only newsletters.
- **Nightly research** (9:30pm, if on): researches your Improvement Goals and adds ideas to the backlog. It never changes anything itself.
- **Bright Career's search** (Mac, every 30 minutes while its search window is on): finds openings even with Obsidian closed.
- **After every Claude reply:** rebuilds the vault index, and the **self-connect check** sends Claude back to add any missing links, so every new note links both ways. The guard stops edits to your original sources.

## Useful Claude Code commands
| Type | For |
| --- | --- |
| `/usage` | Your plan's live usage limits |
| `/chrome` | Connect Claude to Chrome (needed for Canvas). Choose to turn it on by default |
| `/mcp` | See which tools (Gmail, Calendar, Drive, Playwright…) are connected |
| `/exit` | End the session; its note is already saved |

Every skill follows each class's AI policy from your syllabus (the table in `CLAUDE.md`). Where a class bans AI, Claude only tells you where things are.

## Related
[[Home]] · [[How to Use]] · [[Find Your Way]] · [[Tools]]
