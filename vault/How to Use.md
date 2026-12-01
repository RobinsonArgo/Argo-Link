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
| **/teach** *topic* | A lesson that finds what I know, plans, teaches and quizzes me, saved as a note |

**Runs by itself:** the 7am To Do job (if installed), the opening routine, and the index rebuilding after each Claude turn.

**Usage limits:** Claude may stop partway through a big task when the plan's limit is reached. Finished work is saved; say **"continue"** later.

**Checks I can run:** `python3 .claude/scripts/vault_links.py` (one-way links on new notes) and `python3 .claude/scripts/vault_index.py --lint` (broken links).

## Related
[[Home]] · [[About Me]] · [[Claude Sessions]] · [[Start here]]
