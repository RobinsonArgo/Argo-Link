---
type: reference
tags:
  - reference
  - setup
---

# Tools

Every tool Argo-Link uses, what it is for, and whether you need it. For what to *say* to Claude, see [[How to Use]]; for every skill and command, see [[Skills and Commands]].

## What you need
| Tool | What it is | Cost | Needed? |
| --- | --- | --- | --- |
| **Claude Code** | Anthropic's assistant that works inside your vault folder: it reads and writes your notes and runs the skills. Open it with **Argo-Link** on your Desktop | A paid Claude plan (Pro or Max) | Yes |
| **Obsidian** | The app you read and write your notes in. Your vault is a plain folder of Markdown files, so the notes stay yours | Free (Obsidian Sync is not needed) | Yes; the installer adds it |
| **Access code** | A 6-digit or long code from the person who shared Argo-Link with you, entered about once a month. Checked on your computer; kept in your user folder, not your vault | Free | Yes |
| **A Mac or Windows PC** | macOS 13 or later, or Windows 10/11 | | Yes |

Everything below is optional. Argo-Link works without it, and `/setup` helps you turn each one on.

## Where you work
| Tool | Use it for |
| --- | --- |
| **Obsidian** | Reading and writing notes, flashcards, drawings, the graph views |
| **Argo-Link** (Desktop) | Opens Claude Code in your vault. Until setup is done it starts `/setup` by itself |
| **Argo-Link Web** (Desktop, if you added it) | Your notes, the Bright add-ons and Claude Code in one browser window, with a button for each everyday job. Runs only on this computer. Use it side by side with Obsidian |
| **The Claude app** | Claude Code in Anthropic's desktop app, if you chose it when installing |

## What Claude can reach
Claude only reads these to do what you asked. It never types a password, buys anything, or submits work for you.

| Tool | What it gives Claude | Turn it on |
| --- | --- | --- |
| **Claude in Chrome** | Sites you are signed in to in Chrome: Canvas, school email and portals, library databases | Install the Claude extension in Chrome, then type `/chrome` in Claude Code |
| **Gmail, Google Calendar, Google Drive** | Class emails, events and deadlines, files shared with you | Connect them at claude.ai (Settings → Connectors) |
| **Playwright** | Public web pages in Claude's own browser, for research with no login | Already set up; needs Node.js, which the installer offers |
| **Context7** | Current documentation for programming libraries, for coding classes | Already set up |

Type `/mcp` in Claude Code to see which of these are connected.

## Bright add-ons (in Obsidian and Argo-Link Web)
| Add-on | What it does | Filled by |
| --- | --- | --- |
| **Bright Classes** | Your Canvas classes, schedule, grades and a study plan | `/classes`, "sync my classes" |
| **Bright Career** | Internships and jobs that fit you, and an apply list. Claude fills applications and stops before submit | `/career` |
| **Bright Markets** | Market data, a watch list and a finance calculator | You, in the add-on |
| **Bright Anatomy** | A map of your vault by area, showing how your notes connect | Your notes |

Setup tailors each one to you ("set up my add-ons" does it again).

## Obsidian plugins in this vault
| Plugin | Use it for |
| --- | --- |
| **Homepage** | Opens [[Home]] when Obsidian starts, then To Do and Bright Classes in their own tabs |
| **Tasks** | Reads the 📅 dates on To Do lines, so you can list what's due |
| **BRAT** | Keeps the Bright add-ons and Nebula up to date each time Obsidian starts |
| **Spaced Repetition** | Flashcards. Say "make flashcards for…" |
| **LaTeX Suite** | Typing math quickly as `$...$` |
| **Excalidraw** | Drawings and diagrams by hand |
| **Calendar** | A month view in the sidebar |
| **Omnisearch** | Search that also looks inside PDFs and images |
| **Advanced Tables** | Easier table editing |
| **Rho Network, Nebula** | Your vault as a galaxy and a 3D constellation |
| **Web Clipper** (browser extension) | Saves a web page into `raw/Clippings`; say "file my clippings" |

## Runs on your computer
| Tool | What it does |
| --- | --- |
| **Lecture transcription** | Turns recordings into text on your computer; nothing is uploaded. Say "process my lectures" |
| **7am job** (if you chose it) | Rolls [[To Do]] forward every morning before you open anything |
| **Tidy job** (off until you turn it on in `/setup`) | At 12:30pm and 6pm: saves open Chrome tabs to a note (Mac), labels email, archives only newsletters |
| **Nightly research** (off until you turn it on in `/setup`) | At 9:30pm: researches your goals on the web and writes a note with ideas. It only proposes |
| **Bright Career's background search** (Mac) | Looks for openings every 30 minutes while the add-on's search window is on, even with Obsidian closed |
| **Opening routine** | The first Claude Code session each day checks To Do and sums up the day |
| **Self-connect check** | After every reply, makes sure each new note links both ways to the notes it relates to |
| **Source guard** | Stops edits to your original sources in `raw/Sources` |
| **Past chats and documents** (only with your OK) | Copies your earlier AI chats and your documents into the vault so Claude knows your work |

## Good to know
- Nothing here needs a paid API key, an account with Argo-Link, or a server. Your notes stay on your computer.
- Each class's AI policy comes first: where a class bans AI, Claude only tells you where things are.
- Long answers are saved as notes: a lesson, walkthrough or other long piece of work goes into its own note, filed and linked, and Claude gives you the link.

## Related
[[Home]] · [[How to Use]] · [[Skills and Commands]] · [[Find Your Way]]
