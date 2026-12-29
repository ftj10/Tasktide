# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

TaskTide is a weekly todo/task manager with a React + TypeScript frontend and an Express + MongoDB backend. It supports recurring tasks, reminders, push notifications, offline sync, ICS import, and a bilingual UI (English/Simplified Chinese).

## Commands

### Development

```bash
# Start frontend dev server (proxies /api to port 2676)
cd frontend && npm run dev

# Start backend
cd backend && node server.js

# Lint frontend
cd frontend && npm run lint
```

### Testing

```bash
# Run all tests (from root)
npm test

# Frontend tests (watch mode)
cd frontend && npm run test

# Frontend tests (single run)
cd frontend && npm run test:run

# Behavior tests only
npm run test:behavior

# Smoke tests only
npm run test:smoke

# Backend tests directly
cd backend && node --test tests/**/*.test.js
```

### Build

```bash
# Production build (TypeScript check + Vite build)
cd frontend && npm run build
```

## Code Comments

Do not add explanation comments. Do not include meta-comments such as "here is the update". Only add comments for non-trivial features using this exact format:

```
// INPUT: <what goes in>
// OUTPUT: <what comes out>
// EFFECT: <side effects or state changes>
```

## Versioning

Do not give every change its own version. Collect fixes and features in the repository, then release them together as one new version when a meaningful batch is ready.

- **Patch** (`x.y.Z`) for a release that contains a batch of bug fixes
- **Minor** (`x.Y.0`) for a release that contains new features
- A small fix, refactor, or copy or docs change alone never gets a version
- Until the release, record the work in `DEVLOG.md` under "Unreleased". Add the entries in `RELEASENOTES.md` and `releaseNotes.ts` and change the version only at release

## Required Updates Per Change

Every bug fix, refactor, or new feature must update all of the following:

### 1. `RELEASENOTES.md` — Client-Facing

Write as a product update notification aimed at users. Focus on what users can now do. No technical jargon.

```
## Version {version} – Update Released ({date})

### What's New
- Added: {user-facing feature explanation}

### Improvements
- Improved: {user-facing improvement explanation}

### Fixes
- Fixed: {user-facing bug fix explanation}
```

### 2. `frontend/src/app/releaseNotes.ts` — In-App Release History

Prepend a new entry to the `RELEASE_NOTES` array. Every entry must include bilingual (`en` and `zh`) title, summary, and changes. Follow the existing entry shape exactly:

```ts
{
  id: "{YYYY-MM-DD}-{short-slug}",
  version: "v{version}",
  releasedAt: "{YYYY-MM-DD}",
  title: { en: "...", zh: "..." },
  summary: { en: "...", zh: "..." },
  changes: {
    en: ["Added: ...", "Improved: ...", "Fixed: ..."],
    zh: ["新增 ...", "改进 ...", "修复 ..."]
  }
}
```

The `changes` strings must mirror the RELEASENOTES.md bullets — same content, same user-facing tone, no technical jargon.

### 3. Help Center (`frontend/src/app/helpCenter.ts`) — User Guidance

The Help Center must always contain and maintain exactly these three sections:

**Section 1 — How To Use This Website**
- Explains the full product workflow from start to finish
- Beginner-friendly; avoids feature-by-feature fragmentation
- Covers: what the app is for, how to get started, the main creation→management→completion flow
- May include short usage scenarios (e.g., "If you want to plan your week…")
- Must be improved with every meaningful feature change

**Section 2 — Quick Walkthroughs**
- Short, task-oriented guides for features that are hard to explain in words
- Step-by-step (click, drag, swipe), kept concise
- Add a new walkthrough for every new interactive feature

**Section 3 — Common Q&A**
- Clickable questions, each revealing a direct answer
- Covers confusion, edge cases, and "why does this happen?" scenarios
- Add entries for any new behavior that is likely to confuse users

### 4. `README.md` — Public Developer Overview

Include:
- Project overview and high-level feature summaries
- Setup instructions and environment configuration
- Architecture notes

Do **not** include detailed change history or internal debugging notes.

### 5. `DEVLOG.md` — Internal Development Log

Include:
- Exact technical changes and file-level modifications
- Design decisions, reasoning, and trade-offs
- Known limitations or edge cases

This is for maintainers only — not user-facing.

### 6. Tests

Add or update unit/integration tests for every change. Coverage must reflect new behavior and bug fixes. Frontend tests use Vitest (`.behavior.test.ts` for features, `.smoke.test.ts` for startup). Backend tests use Node's built-in runner.

## Architecture

### Stack

- **Frontend:** React 18 + TypeScript, Vite 7, MUI v7, FullCalendar v6, React Router v6, i18next
- **Backend:** Node.js, Express v5, MongoDB + Mongoose, JWT (HttpOnly cookies), Web Push API
- **Dev proxy:** Vite proxies `/api` → `http://127.0.0.1:2676` (backend port)

### Backend (`backend/server.js`)

A single-file Express app (~800 lines). Key route groups:
- Auth: `/register`, `/login`, `/logout`, `/session`
- Tasks: `/tasks`, `/tasks/:id`
- Reminders: `/reminders`, `/reminders/:id`
- Help: `/help-questions`, `/help-questions/:id`
- Notifications: `/notifications/public-key`, `/notifications/subscriptions`

Security middleware stack: CORS → CSRF origin check → JWT validation (HttpOnly cookie). All mutating routes require a valid JWT. Sessions are cookie-based with no JS token access.

Background processes run alongside the server: `notificationScheduler.js` (reminder delivery via Web Push) and `taskRetention.js` (cleanup of old completed tasks).

### Frontend Page Architecture

`App.tsx` holds global auth state and sets up React Router. **`PlanPage.tsx`** (default route `/`), **`TodayPage.tsx`** (`/day`) and **`ReminderPage.tsx`** (`/reminders`) are **eager-loaded**, so they open offline; all other pages (`WeekPage`, `MonthPage`, `HelpPage`) and `ReleaseNotesCenter` are **lazy-loaded** via `React.lazy`. The Calendar entry opens the last used of `/day`, `/week` and `/month`; `/plan` and `/?date=` redirect. The Vite build splits MUI/Emotion into `mui-vendor.js` and FullCalendar into `calendar-vendor.js`.

### Key Frontend Modules

| File | Purpose |
|---|---|
| `app/tasks.ts` | Recurrence logic and task transforms |
| `app/storage.ts` | LocalStorage sync and offline operation queue |
| `app/pushNotifications.ts` | Web Push subscription management and service worker registration |
| `app/helpCenter.ts` | Help center state and onboarding flow |
| `app/ics.ts` | ICS calendar file import parsing |
| `locales/en.json`, `locales/zh.json` | All texts, one file per language. `i18n.ts` loads them |
| `types.ts` | Shared TypeScript types: `Task`, `Reminder`, `User` |

### Recurrence Model

Tasks support `once | daily | weekly | monthly | yearly` recurrence. Individual occurrences can have per-instance overrides stored separately in the task document. This lives in `app/tasks.ts` and the Mongoose `Task.js` model — changes to recurrence logic affect both.

### Offline Sync

`app/storage.ts` manages a LocalStorage operation queue. Mutations are queued offline and replayed on reconnection with timestamp validation to detect conflicts. This is separate from the service worker, which only caches the app shell.

### Push Notifications

VAPID keys live in `backend/.env`. Subscriptions are upserted by endpoint to avoid duplicates (`pushNotifications.js`). Users opt in explicitly from the Help Center — there is no automatic permission prompt. `notificationScheduler.js` drives scheduled delivery.

### i18n

All UI strings live in `frontend/src/locales/`. Write new and changed texts in `en.json` only. Before a release, run `npm run texts` in `frontend`, translate every listed text with the names from the app, and store them with `npm run texts -- --save <file>`; never edit `zh.json` or `zh.made-from.json` by hand. The list must be empty before a release. The app detects the browser language on first load and allows manual override.

### Environment Variables (`backend/.env`)

```
PORT=2676
MONGODB_URI=...
JWT_SECRET=...
CORS_ORIGIN=...               # Comma-separated list of allowed origins for cross-host deploys
SESSION_COOKIE_SAME_SITE=...  # Override cookie SameSite
SESSION_COOKIE_SECURE=...     # Override cookie Secure flag
VAPID_PUBLIC_KEY=...
VAPID_PRIVATE_KEY=...
WEB_PUSH_SUBJECT=mailto:...
ADMIN_USERNAMES=user1,user2   # Comma-separated
```

## Permissions & Autonomy

Claude has full permission to:
- Read any file in this project
- Write, edit, and delete any file in this project
- Run any bash/shell commands needed to complete tasks
- Install dependencies (npm, pip, etc.)
- Execute scripts, builds, lints, tests

**Never ask for confirmation before running commands or editing files.
Just do it, then report what was done.**

The only exception: never read or modify `backend/.env`

## When to Ask vs. Act

**Just do it (no confirmation needed):**
- Reading files, grepping, searching
- Editing source files
- Running dev commands (build, lint, test, format)
- Installing packages

**Stop and ask first:**
- Deleting more than one file at a time
- Making changes outside this project directory
- Anything involving git push or deployment

## Ideas

Undecided ideas live in `docs/IDEAS.md`. When the user says to save an idea, add it there and build nothing. Before planning a new phase, show the user the undecided list and ask what to do now, keep or drop.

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

**In this project:** The rules above come first. "Ask" below means unclear requirements, not permission to run commands or edit files.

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
