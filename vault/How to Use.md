---
type: reference
tags:
  - setup
  - reference
---

# How to Use

| Say to Claude | What happens |
| --- | --- |
| *(open Claude Code)* | First open of the day: checks To Do, refreshes grades (if on), catches up the last session's note, sums up the day |
| **/setup** | Interviews me and builds my classes, timeline and grades from my syllabi. Run it again any time a class changes |
| **update my grades** | Pulls Canvas scores and recomputes what I need for my goal |
| **run my AI comparisons** | AI attempts at work I've already handed in, then grades and comparisons, each emailed to me |
| **process my lectures** | Transcribes new recordings and turns them into notes |
| **update my usage** | Refreshes Claude Usage: how much Claude I've used, by day and session (type /usage in Claude Code for my plan's live limits) |
| **/guide** *problem* (or "walk me through this") | Every step of a problem with the reasoning, the math folded so I can try first; I do the last step. Saved in `output/Study Guides/` |
| **/photo** | Walks through the problems in the newest photo I AirDropped, step by step |
| **/teach** *topic* | A lesson that finds what I know, plans, teaches and quizzes me, saved as a note |

**In Obsidian:**
- **Flashcards:** ask Claude to "make flashcards" for a topic, then run *Spaced Repetition: Review flashcards* from the command palette (Cmd/Ctrl+P). It schedules each card for when you're about to forget it.
- **Search everything,** including PDFs: *Omnisearch* (Cmd/Ctrl+Shift+O).
- **Math:** LaTeX Suite turns quick typing into math (`$x^2$`). **Drawings:** *Excalidraw: Create new drawing*. **Tables:** press Tab inside a table to line it up.

**Runs by itself:** the 7am To Do job (if installed), the opening routine, and the index rebuilding after each Claude turn.

**Usage limits:** Claude may stop partway through a big task when the plan's limit is reached. Finished work is saved; say **"continue"** later.

**Checks I can run:** `python3 .claude/scripts/vault_links.py` (one-way links on new notes) and `python3 .claude/scripts/vault_index.py --lint` (broken links). On Windows, Claude runs these with `uv run --no-project --python 3.12 python`.

## Related
[[Home]] · [[Find Your Way]] · [[Skills and Commands]] · [[About Me]] · [[Claude Sessions]] · [[Start here]]
