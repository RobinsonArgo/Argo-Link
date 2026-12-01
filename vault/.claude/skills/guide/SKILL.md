---
name: guide
description: Walk the student through a problem step by step (math, physics, chemistry, coding, any worked problem), showing each step and why it works but leaving the last step for the student to finish. Use when the student runs /guide, says "walk me through", "step by step" or "how do I do this one", or shows a problem (text, screenshot, PDF, Canvas page) and wants more than hints. Not for work that bans AI, and not for full lessons (use /teach).
---

# Guide

Lay out the full path through a problem: what it asks, the plan, and every step with its reasoning, except the last one, which the student does. The goal is that they could solve the next problem like it alone.

## 1. Integrity check first
Read the class's AI policy in the vault's `CLAUDE.md` (Academic integrity table) and the assignment's own instructions.
- **AI is banned** for this class or assignment: don't guide it, not even a similar problem. Say so in one line and stop.
- **Graded homework where AI is allowed:** walk through a *parallel* problem: same method and difficulty, different numbers or setup. Say that's what you did. Never work the assigned problem itself.
- **Policy not recorded:** ask before starting, and check the syllabus.
- **Ungraded work** (textbook practice, review sheets, practice exams, problems the student picked to study): guide the actual problem.
- A quiz or exam in progress: never.

## 2. Read the problem and the class's method
- The problem can come as pasted text, a screenshot, a PDF in `raw/Attachments` or `raw/Inbox`, a Canvas page (Claude in Chrome) or a textbook section. Read all of it, including figures and units.
- Match the instructor's method and notation: read the class hub in `wiki/Courses/` and any matching study guide or handouts in `raw/Sources`. Use the method taught in class even if another is shorter, and mention the shortcut at the end if there is one.

## 3. Solve it fully yourself, and check it
Work the whole problem, last step included, before writing anything. Check every number and algebra step by computing it (`uv run --no-project --with sympy python`, or `python3` for plain arithmetic), and check units and whether the answer is reasonable (sign, size, limiting cases). Never show a step you haven't checked.

## 4. Write the guide
Use this shape. Math in `$...$` and `$$...$$`.

```markdown
## What it's asking
The unknown, the givens (with units), and anything the wording hides (e.g. "starts from rest" means v₀ = 0).

## The plan
Which principle or method, and why it fits this problem, in 1–3 sentences.

## Step 1 · <what this step does>
What to do and why it works (name the principle, theorem or rule).
> [!example]- Step 1 worked
> The work, line by line, ending with this step's result.

## Step 2 · ...
(one section per step, all but the last)

## Your turn · <the last step>
Say exactly what the last step is, but don't do it.
> [!tip]- Hint
> One nudge, not the work.
> [!check]- Check your answer
> The final answer only (value, units), so the student can check theirs. No work shown.

## Common mistakes
1–3 traps on this kind of problem.
```

- Steps are small: one idea each. 4–8 steps is typical.
- The reasoning is always visible; only the worked math is folded, so the student can try each step before opening it.
- If the problem has parts (a), (b), (c), guide each part, leaving the last step of each.

## 5. Save it and link it
- Save to `output/Study Guides/<class>/<short name> - Walkthrough.md`, with frontmatter `type: guide`, `class`, `tags: [walkthrough]`, a link to the class hub, and `## Related` at the end.
- Link it both ways with the class hub and any concept notes it uses, then run `python3 .claude/scripts/vault_links.py` and fix any one-way links.
- In chat, give the plan and the step titles plus the note's name. Don't paste the folded work or the final answer into chat.

## 6. When the student sends the last step
Check it against your answer. If it's wrong, point to the first line that goes wrong and why. Don't just give the right answer.
