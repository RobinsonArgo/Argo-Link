---
name: career
description: Work the student's Bright Career apply list and job search. Fills internship and job applications from the vault (tailored resume, cover letter, form answers) but never submits, creates accounts or types passwords; searches for research programs the job boards miss (REUs, national labs, NASA); updates application stages from confirmation emails. Use when the student runs /career, says "apply to my queued jobs", "work my apply list", "find research internships", "update my applications", or pastes a request from the Bright Career plugin.
---

# /career

Bright Career is the Obsidian plugin (github.com/RobinsonArgo/Bright-Career). Its settings, including the student's profile, are in `.obsidian/plugins/bright-career/data.json`. Openings it found: `raw/Career/openings.json`. Applications: notes with `type: application` in `wiki/Career/Applications` (`stage:` queued → applying → applied → interview → offer, or rejected / withdrawn). Contacts: `type: contact` in `wiki/Career/Contacts`. Projects: notes with `type: project`. Resume: `wiki/Career/Resume.md`.

## Their career accounts
If `raw/Profile/Sources.json` doesn't list `linkedin` or `handshake` and the student hasn't said no to them before, ask once (with `AskUserQuestion`, multi-select: LinkedIn, Handshake, GitHub, their own site) whether to read them, then do `/setup` step 1c parts 4b for the ones they tick and record the answer in `Sources.json` (a no goes in as `"declined": ["linkedin"]`, so it's never asked again). Handshake is also a place to look in **search**: when it's allowed and signed in, read the openings their school posted there that fit the profile, and add the real ones as application notes with `stage: queued`. On LinkedIn, only ever open their own profile.

## Hard rules
- **Never click the final Submit / Send / Apply button.** Fill everything in, show the student what's filled, and wait for them to say "submit" for that one application, or let them click it.
- Never create an account on a job site, type a password, sign-in code or government ID number, or solve a CAPTCHA. Stop and hand those parts to the student.
- Ask before uploading any file, and before answering demographic, salary, reference or open questions the notes don't cover.
- Only true facts from the vault. Never invent experience, grades, GPA, skills or dates; if something's missing, ask.
- Never send email or messages to recruiters or contacts; draft them into the note.

## apply (the default)
1. List the notes with `stage: queued` or `applying` (plus any paths in the pasted request), earliest deadline first.
2. For each: open the posting in Chrome (a new tab). Check eligibility (class year, degree, citizenship, deadline). If the student doesn't qualify, set `stage: withdrawn`, log why, and move on.
3. Write `## Tailored resume`, `## Cover letter` (short, specific to the role) and `## Application answers` in the note. Set `stage: applying`.
4. Fill in the application form. Stop at submit and ask.
5. Once the student says it's submitted: `stage: applied`, `applied: <today>`, `next: <today + 10 days>`, and a line in the note's Log.

## search (research programs and anything the boards miss)
Use web search for programs that fit the student's major and year: NSF REUs, DOE SULI, NASA and JPL internships, national labs, their own school's summer research. Add each real open program with its deadline to `wiki/Planning/Opportunities.md` (make it if needed, linked to [[Career]]), and, if the student wants to apply, an application note with `stage: queued` and `deadline:`.

## update
Search Gmail (read-only) for application confirmations, interview invitations and rejections since the newest `applied:` date. Update each matching note's `stage` and Log. Never reply, label or delete.
