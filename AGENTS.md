# AGENTS.md

The rules for every coding agent in this project. Codex reads this file, and `CLAUDE.md` loads it for Claude Code.

# Project Overview

TaskTide is a planner for daily tasks, long-term plans and reminders. It works on phones and computers, offline, and in English and Simplified Chinese. The frontend uses React and TypeScript, the backend Express and MongoDB.

What matters most: adding and ticking tasks quickly, being easy for beginners, working well on a phone, and never losing a change between devices or without a connection.

The words of the project are defined in `frontend/CONTEXT.md` and `backend/CONTEXT.md`. Decisions are in `docs/adr/`.

# Commands

```bash
cd backend && node server.js          # backend, port 2676
cd frontend && npm run dev            # frontend, sends /api to the backend

npm test                              # all tests, from the main folder
npm run test:behavior                 # behavior tests only
npm run test:smoke                    # startup tests only
npm --prefix backend run test         # backend tests, never loads backend/.env
npm --prefix frontend run test:run    # frontend tests, once
npm --prefix frontend run lint
npm --prefix frontend run build       # TypeScript check and production build

npm --prefix frontend run texts       # texts that need translating
npm --prefix frontend run record-help # records the Help videos again
```

# Always

- Never open, print or change `backend/.env`.
- Never commit backups, secrets or anything that looks like a real key. `backend/backups` stays ignored.
- `node server.js` and the backup commands connect to the database named in that file, which may hold real data. Start them only when the task needs it, never for tests. Create, change or delete only in a test account. Never restore a backup unless the user asks: it replaces the whole database.

## Code Comments

Do not add explanation comments, and no notes about the change itself such as "updated logic". Only non-trivial features get a comment, in exactly the format below. The only other comments allowed are those a framework or a license needs.

```
// INPUT: <what goes in>
// OUTPUT: <what comes out>
// EFFECT: <side effects or state changes>
```

# Versioning Rules

A merge into `main` puts the app online. What goes into `main` decides the version:

| What goes into `main` | Version |
|---|---|
| Something new that users can see or do, however many features | **Minor** (`x.Y.0`) |
| Only fixes: at least 3 that users notice, or 1 serious one (lost data, login, security) | **Patch** (`x.y.Z`) |
| Fewer small fixes, or only documents, texts, tests, packages or a refactor | None. It stays under "Unreleased" and is named in the next release |
| A completely new start | **Major** (`X.0.0`), only when the user decides it |

- One version for one merge, never one for each feature or step
- Raise it in the last commit on the branch, after all checks and before the merge. Never merge something new for users without it
- Pushing a branch never changes the version
- If a branch gets more changes after that commit, add them to the same version
- A version number is used once. A test checks this, and that `README.md`, the app and the release notes name the same version

# Required Update Areas

| File | What it is for | When to update |
|---|---|---|
| Tests | Prove the behavior | Every change |
| `DEVLOG.md` | What changed in the code and why, for maintainers | Every change, under "Unreleased" |
| `docs/FEATURES.md` | Everything the app can do now, by page, and notes for running it | A feature is added, changed or removed |
| `README.md` | First look and setup, for developers | The setup, the architecture or a main feature changes |
| Help Center | Help for users | People would be confused without it |
| `frontend/CONTEXT.md`, `backend/CONTEXT.md` | Words of the project | A word is new or changes its meaning |
| `docs/adr/` | Decisions that are hard to undo | Such a decision is made |
| `RELEASENOTES.md`, `frontend/src/app/releaseNotes.ts`, the version | What is new, for users | Only at a release |
| `docs/private/superpowers/` | Designs and plans of the work in progress | Move them to `docs/private/archive/` after the release |
| `docs/private/IDEAS.md` | Ideas nobody has decided on | The user says to save an idea |

Everything in `docs/private/` stays on this computer. Git ignores it, so never commit it, and do not link to it from public files or GitHub issues.

# RELEASENOTES.md

For users: what they can do now, in simple words. No technical terms, file names or explanations of code.

```
## Version {version} – Update Released ({date})

### What's New
- Added: {what users can do now}

### Improvements
- Improved: {what is better for users}

### Fixes
- Fixed: {what works again}
```

Put the same points into `RELEASE_NOTES` in `frontend/src/app/releaseNotes.ts`, newest first, in both languages:

```ts
{
  id: "{YYYY-MM-DD}-{short-slug}",
  version: "v{version}",
  releasedAt: "{YYYY-MM-DD}",
  title: { en: "...", zh: "..." },
  summary: { en: "...", zh: "..." },
  changes: {
    en: ["Added: ...", "Improved: ...", "Fixed: ..."],
    zh: ["新增：...", "改进：...", "修复：..."]
  }
}
```

A `DEVLOG.md` entry starts with its version, or "Unreleased", and the line `Update Date: {YYYY-MM-DD}`.

# Texts

All texts are in `frontend/src/locales/`, one file per language. Write new and changed texts in `en.json` only. Before a release, run `npm run texts` in `frontend`, translate every listed text with the names from the app, and store them with `npm run texts -- --save <file>`. Never edit `zh.json` or `zh.made-from.json` by hand. The list must be empty before a release.

# Help Center Requirements

The Help Center always has exactly these three sections and stays short: at most 2,500 English words. A test checks all limits. When something new needs room, shorten or replace something old. Prefer one short line in the app, next to the button it explains, over a new Help text.

After a change to a page that a walkthrough video shows, record it again with `npm run record-help` in `frontend`.

# 1. How To Use This Website

- The whole product in 5 steps, from adding a task to the settings
- Each step has a title and one to three short sentences
- Easy for beginners, no feature list, no technical wording
- Change a step when the workflow changes. Do not add a sixth

# 2. Quick Walkthroughs

- Only for what people cannot find out by themselves, such as gestures or settings outside the app
- At most 4 steps of one sentence for each kind of device
- The title says what it does, so the steps start with the first action
- Use the names of buttons and pages exactly as the app shows them

# 3. Common Q&A

- Only for behavior that confuses people, or that can cost them data or access
- At most 3 sentences. Questions about losing data or access may have 5
- Start with the answer, then the reason if it helps
- Facts that people can read nowhere else in the app are listed in a test and must stay

# README.md Rules

Short enough to read in a few minutes: what TaskTide is, about 8 main features, screenshots, setup, settings of the server, putting it online, architecture, and commands, also for the tests. The long list of features and the notes for running it belong in `docs/FEATURES.md`. No history, debugging notes, temporary details, to-dos or notes only for contributors.

# DEVLOG.md Rules

For maintainers: what changed in which files, why it was done this way, what was decided against, known limits, and anything to do when moving to the new version.

# Testing Requirements

Every change comes with new or updated tests for the new behavior, its edge cases and the fixed bug. Frontend tests use Vitest (`.behavior.test.ts` for features, `.smoke.test.ts` for startup). Backend tests use Node's own test runner.

Before a change is complete, all tests, lint and the production build must pass. A task may leave this to someone else; then run only what it names.

## No Browser In The Sandbox

When running in a sandbox, never launch Chrome or any other browser, including headless mode, Playwright, or Puppeteer. Chrome crashes at startup there and shows the user a crash window.

- Verify with the automated tests and the production build
- List anything that needs a browser check in the final report as not checked. Claude runs browser checks outside the sandbox

# Working On A Change

1. Read the existing code of that part first, and describe the behavior you want
2. Add or change the tests
3. Build it in small steps that keep what works. Do not rewrite what is not broken
4. Run the checks, then update the documents from the table above

For a bug, find the cause before changing anything. No fixes on suspicion.

# Architecture

**Stack.** React 18, TypeScript, Vite 7, MUI v7, FullCalendar v6, React Router v6 and i18next. Node.js 22, Express 5, MongoDB with Mongoose, login cookies that scripts cannot read, and Web Push.

**Backend.** `backend/server.js` holds all routes: login and linked accounts, tasks, deleted tasks, reminders, help questions, notifications, the user's settings and AI key, training examples and admin tools. Every changing request passes CORS, a check of the page it came from, and the login. Beside it run `notificationScheduler.js` (messages before a start, morning and evening) and `taskRetention.js` (removes what was finished or deleted 30 days ago).

**Pages.** `App.tsx` holds the login state and the routes. Plan (`/`), Day (`/day`) and Reminders (`/reminders`) load at once, so they open offline. Week, Month, Stats, Help, Settings and the Updates window load when needed. The Calendar entry opens the last used of `/day`, `/week` and `/month`. `/plan` and `/?date=` redirect.

| File in `frontend/src` | Purpose |
|---|---|
| `app/tasks.ts`, `app/taskLogic.ts` | Repeating tasks and changes to tasks |
| `app/plan.ts` | The three sections of Plan |
| `app/planProgress.ts`, `app/heldTicks.ts` | The progress in the picture on Plan, and ticked rows that wait before they move |
| `app/theme.ts`, `app/look.ts` | All colors, the text size, and whether the day or the night look applies. `public/look.js` repeats the rule for the first picture |
| `app/calendarEvents.ts` | The blocks in Week and in the timeline of Day |
| `app/storage.ts` | Saving, and the list of changes waiting for a connection |
| `app/timeZones.ts` | Converts times for display. Tasks keep the zone they were written in |
| `app/pushNotifications.ts`, `app/dailyNotices.ts` | Notifications on this device |
| `app/textChanges.ts`, `app/changePrompt.ts` | Add or change with AI |
| `app/syllabusSchema.ts`, `app/syllabusPrompt.ts` | Syllabus import |
| `app/ics.ts` | Import and export of calendar files |
| `app/helpCenter.ts` | Which Help texts and videos exist |
| `locales/`, `i18n.ts` | All texts |
| `types.ts` | `Task`, `Reminder`, `User` |

**Repeating tasks.** A task happens once, or repeats daily, weekly, monthly or yearly. Changes to a single day are stored in the task itself. The rules are in `app/tasks.ts`, `backend/taskDates.js` and `backend/models/Task.js`, so a change usually touches all three.

**Without a connection.** `app/storage.ts` keeps changes in the browser and sends them later. The later edit wins, for the whole task, and deleted stays deleted. The service worker only keeps the app itself.

## Must keep working

- Login when the frontend and backend run on different addresses, also in Safari on a phone (`credentials: "include"`)
- Notifications through the service worker, with the fallback inside the open page. The app never asks for permission by itself
- Starting and working without a connection, without a blank screen
- Touch on small screens, also in the tour for new users. Nothing may need a mouse pointer resting on it
- Tasks saved by older versions stay readable

## Ideas

Undecided ideas live in `docs/private/IDEAS.md`. When the user says to save an idea, add it there and build nothing. Before planning a new phase, show the user the undecided list and ask what to do now, keep or drop.

## Agent skills

### Issue tracker

Issues live in GitHub Issues (`github.com/ftj10/TODO`). See `docs/agents/issue-tracker.md`.

### Triage labels

Default label vocabulary (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`). See `docs/agents/triage-labels.md`.

### Domain docs

Multi-context layout — `CONTEXT-MAP.md` at root points to `frontend/CONTEXT.md` and `backend/CONTEXT.md`. See `docs/agents/domain.md`.

## Coding Guidelines

Source: https://github.com/multica-ai/andrej-karpathy-skills

Behavioral guidelines to reduce common LLM coding mistakes. Merge with project-specific instructions as needed.

**Tradeoff:** These guidelines bias toward caution over speed. For trivial tasks, use judgment.

**In this project:** The project's own rules come first, those in `CLAUDE.md` included. "Ask" below means unclear requirements, not permission to run commands or edit files.

### 1. Think Before Coding

**Don't assume. Don't hide confusion. Surface tradeoffs.**

Before implementing:
- State your assumptions explicitly. If uncertain, ask.
- If multiple interpretations exist, present them - don't pick silently.
- If a simpler approach exists, say so. Push back when warranted.
- If something is unclear, stop. Name what's confusing. Ask.

### 2. Simplicity First

**Minimum code that solves the problem. Nothing speculative.**

- No features beyond what was asked.
- No abstractions for single-use code.
- No "flexibility" or "configurability" that wasn't requested.
- No error handling for impossible scenarios.
- If you write 200 lines and it could be 50, rewrite it.

Ask yourself: "Would a senior engineer say this is overcomplicated?" If yes, simplify.

### 3. Surgical Changes

**Touch only what you must. Clean up only your own mess.**

When editing existing code:
- Don't "improve" adjacent code, comments, or formatting.
- Don't refactor things that aren't broken.
- Match existing style, even if you'd do it differently.
- If you notice unrelated dead code, mention it - don't delete it.

When your changes create orphans:
- Remove imports/variables/functions that YOUR changes made unused.
- Don't remove pre-existing dead code unless asked.

The test: Every changed line should trace directly to the user's request.

### 4. Goal-Driven Execution

**Define success criteria. Loop until verified.**

Transform tasks into verifiable goals:
- "Add validation" → "Write tests for invalid inputs, then make them pass"
- "Fix the bug" → "Write a test that reproduces it, then make it pass"
- "Refactor X" → "Ensure tests pass before and after"

For multi-step tasks, state a brief plan:
```
1. [Step] → verify: [check]
2. [Step] → verify: [check]
3. [Step] → verify: [check]
```

Strong success criteria let you loop independently. Weak criteria ("make it work") require constant clarification.

---

**These guidelines are working if:** fewer unnecessary changes in diffs, fewer rewrites due to overcomplication, and clarifying questions come before implementation rather than after mistakes.
