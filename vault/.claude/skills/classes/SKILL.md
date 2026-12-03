---
name: classes
description: Sync the student's Canvas and school email into the Bright Classes plugin. Reads courses, assignments, grade categories, announcements, the Canvas inbox, recent files and calendar events from Canvas in Chrome (raw/Canvas/canvas.json), and schoolwork email through the Gmail connector (raw/Canvas/email.json). Use when the student runs /classes, says "sync my classes", "update Bright Classes" or "pull Canvas", or pastes "Sync my classes" from the plugin.
---

# Sync my classes

Bright Classes (the Obsidian plugin, from github.com/RobinsonArgo/Bright-Classes) shows a data file. It syncs itself from Canvas while Obsidian is open; this skill is the backup, through Chrome, using Canvas's own API with the student's signed-in session. No token, no password.

## Steps
1. **Where things are.** The data file is the plugin's `dataPath` setting (default `raw/Canvas/canvas.json`; settings are in the vault's `.obsidian/plugins/bright-classes/data.json`). The school's Canvas address is its `school` setting, or `About Me.md`. Keep the current file's text to compare in step 6.
2. **The reader.** Download the plugin's Canvas reader, one async JavaScript function: `curl -fsSL https://raw.githubusercontent.com/RobinsonArgo/Bright-Classes/main/canvas/pull.txt`. It only reads.
3. **Open Canvas.** Load the Chrome tools in one ToolSearch call (`tabs_context_mcp`, `tabs_create_mcp`, `navigate`, `javascript_tool`, `get_page_text`, `tabs_close_mcp`). Open a new tab on the school's Canvas. If it lands on a sign-in page, stop and ask the student to sign in; never type a password.
4. **Pull.** Run the reader with `javascript_tool`, wrapped so it shows its result on the page:
   `await (async () => { const d = await (<the reader's text>)(); const j = JSON.stringify(d); document.title = "Bright Classes data"; document.body.innerHTML = ""; const pre = document.createElement("pre"); pre.textContent = j; document.body.append(pre); return `ok ${d.courses.length} courses, ${d.assignments.length} assignments, ${j.length} chars`; })()`
   Anything other than `ok …` is an error: report it. `javascript_tool` returns only about 1,000 characters, so read the JSON with `get_page_text` (`max_chars` 200000), check it parses, and write it to the data file. Close the tab.
5. **School email.** With the Gmail connector, search the last 21 days, not sent mail, for class email: instructors, TAs, Canvas notifications and grade notices, registrar and advising. Write the plugin's `emailPath` (default `raw/Canvas/email.json`): `{"synced": <now ISO>, "emails": [{"id", "from", "subject", "date" (ISO), "snippet" (1–2 plain sentences), "course" (short name or null), "action" (one short line if the student needs to do something, else null), "url"}]}`, newest first, at most 25.
   - **Schoolwork only.** Leave out counseling, health, conduct, housing, money, packages, events and ads, even from the school's domain.
   - Never list another student's homework as an action for this student.
6. **Report** in 3–6 lines, compared with the old file: new assignments (course, name, due), newly graded work, anything missing, new announcements (titles), and when it synced. If an email or announcement changes a deadline that To Do has differently, say so.

## Rules
- Read only: never submit, upload, change or mark anything on Canvas, and never send, label, archive or mark email.
- Follow the AI policy table in `CLAUDE.md` before offering help with any new assignment.
- The data stays in the vault.
