# AGENTS.md

This file provides repository instructions for Codex agents working in this project.

---

# Project Overview

TaskTide is a task planning and scheduling web application focused on weekly organization, reminders, onboarding guidance, mobile usability, and progressive web app support.

Primary goals:

* Fast task management
* Beginner-friendly experience
* Mobile-first usability
* Reliable cross-device synchronization
* Clear onboarding and help guidance
* Stable offline-capable behavior

---

# Core Development Rules

## Code Comments

Do not add explanation comments.

Do not include meta comments such as:

* "here is the update"
* "updated logic"
* "new implementation"
* "temporary fix"

Only include feature comments using the exact format:

```text
INPUT:
OUTPUT:
EFFECT:
```

No other comment style is allowed unless absolutely required for framework syntax or legal headers.

---

# Versioning Rules

Do not give every change its own version. Collect fixes and features in the repository, then release them together as one new version when a meaningful batch is ready.

Version policy:

* Patch version for a release that contains a batch of bug fixes
* Minor version for a release that contains new features
* A small fix, refactor, or copy or documentation change alone never gets a version
* Until the release, record the work in `DEVLOG.md` under "Unreleased". Add the release notes entries and change the version only at release

---

# Required Update Areas

Every modification must update ALL required areas.

---

# RELEASENOTES.md

## Style

Client-facing user story style.

Write like a product update notification.

Focus on:

* what users can now do
* workflow improvements
* user experience improvements
* usability benefits

Avoid:

* implementation details
* internal architecture
* technical jargon
* filenames
* code explanations

---

## Required Format

```text
Title: Version {version} – Update Released ({date})

What’s New

Added: {user-facing feature explanation}
Added: {user-facing feature explanation}

Improvements

Improved: {user-facing improvement explanation}

Fixes

Fixed: {user-facing bug fix explanation}
```

---

## Release Note Requirements

* Use concise bullet points
* Keep wording simple and direct
* Focus on user benefits
* Write in a professional product announcement tone
* Avoid developer terminology

---

# Help Center Requirements

The Help Center must ALWAYS maintain these three sections, and must stay short. A test checks the limits below. When something new needs room, shorten or replace something old.

Prefer one short line in the app, next to the button it explains, over a new Help text.

Texts are written in English in `frontend/src/locales/en.json` and translated together before a release (`npm run texts` in `frontend`). After a change to a page that a walkthrough video shows, record it again (`npm run record-help` in `frontend`).

---

# 1. How To Use This Website

* The whole product in 5 steps, from adding a task to the settings
* Each step has a title and one to three short sentences
* Beginner-friendly, no feature list, no technical wording
* Change a step when the workflow changes. Do not add a sixth

---

# 2. Quick Walkthroughs

* Only for what people cannot find out by themselves, such as gestures or settings outside the app
* At most 4 steps of one sentence for each kind of device
* The title says what it does, so the steps start with the first action
* Use the names of buttons and pages exactly as the app shows them

---

# 3. Common Q&A

* Only for behavior that confuses people, or that can cost them data or access
* At most 3 sentences. Questions about losing data or access may have 5
* Start with the answer, then the reason if it helps
* Facts that people can read nowhere else in the app are listed in a test and must stay

---

# README.md Rules

README.md is the public developer overview.

---

## Must Include

* project overview
* high-level feature summaries
* setup instructions
* environment configuration
* deployment overview
* architecture notes
* development commands
* testing commands

---

## Must NOT Include

* detailed change history
* debugging notes
* temporary implementation details
* internal TODO tracking
* contributor-only notes

---

# DEVLOG.md Rules

DEVLOG.md is the internal maintainer development log.

---

## Must Include

* exact technical changes
* implementation details
* file-level modifications
* architectural reasoning
* design trade-offs
* debugging observations
* known limitations
* migration considerations

---

## Purpose

This file is intended for:

* maintainers
* contributors
* future debugging
* architecture tracking

NOT for end users.

---

# Testing Requirements

Every modification must include updated tests.

---

## Required Test Coverage

Add or update:

* unit tests
* integration tests
* regression tests

when behavior changes.

Coverage must reflect:

* new behavior
* edge cases
* bug fixes
* UI logic changes
* API behavior changes

---

## Required Validation

Before completion:

```bash
npm test
npm --prefix frontend run build
```

Ensure:

* tests pass
* production build succeeds
* no TypeScript errors
* no broken lint-critical behavior

## No Browser In The Sandbox

When running in a sandbox, never launch Chrome or any other browser, including headless mode, Playwright, or Puppeteer. Chrome crashes at startup there and shows the user a crash window.

* Verify with the automated tests and the production build
* List anything that needs a browser check in the final report as not checked. Claude runs browser checks outside the sandbox

---

# Architecture Constraints

## Authentication

* Cross-site hosted environments must support cookie authentication correctly
* Preserve credentials: "include" behavior
* Do not break mobile Safari authentication behavior

---

## Notifications

* Prefer service-worker-based Web Push
* Avoid tab-only notification scheduling
* Preserve existing fallback behavior

---

## Offline Support

* Offline workflows must remain functional
* Avoid introducing blank-screen offline failures
* Preserve local persistence behavior

---

## Mobile UX

Mobile experience is critical.

Changes must:

* support touch interaction
* avoid hover-only workflows
* maintain responsive layouts
* preserve onboarding usability on small screens

---

## Backups

* Never commit backup datasets
* Preserve gitignored backup directories
* Avoid storing sensitive production data in repository backups

---

# Workflow Expectations

Preferred engineering workflow:

1. Create issue
2. Define behavior
3. Add or update tests
4. Implement feature
5. Verify production build
6. Update required documentation
7. Update release notes

---

# Recommended Agent Behavior

For complex changes:

* analyze existing architecture first
* avoid unnecessary rewrites
* preserve backward compatibility
* minimize regression risk
* prefer incremental improvements

When debugging:

* identify root cause before editing
* avoid speculative fixes
* preserve existing stable behavior

---

# Domain Language

## Task

A scheduled actionable item.

---

## Reminder

A notification associated with a task.

---

## Onboarding

First-time guided learning experience.

---

## Walkthrough

Interactive feature tutorial.

---

## Wizard Session

Temporary multi-step import or setup state.

---

# Update Announcement Format

Generate update announcements using:

```text
Version: {version}
Update Date: {date}
```

Announcements must:

* match release note tone
* remain concise
* be user-facing
* avoid implementation details

---

# Final Output Rules

All outputs must be:

* clear
* deterministic
* structured
* consistent
* executable by Codex without ambiguity

Avoid vague instructions.

Prefer explicit operational rules whenever possible.

Behavioral guidelines to reduce common LLM coding mistakes. Merge with project-specific instructions as needed.

**Tradeoff:** These guidelines bias toward caution over speed. For trivial tasks, use judgment.

## 1. Think Before Coding

**Don't assume. Don't hide confusion. Surface tradeoffs.**

Before implementing:
- State your assumptions explicitly. If uncertain, ask.
- If multiple interpretations exist, present them - don't pick silently.
- If a simpler approach exists, say so. Push back when warranted.
- If something is unclear, stop. Name what's confusing. Ask.

## 2. Simplicity First

**Minimum code that solves the problem. Nothing speculative.**

- No features beyond what was asked.
- No abstractions for single-use code.
- No "flexibility" or "configurability" that wasn't requested.
- No error handling for impossible scenarios.
- If you write 200 lines and it could be 50, rewrite it.

Ask yourself: "Would a senior engineer say this is overcomplicated?" If yes, simplify.

## 3. Surgical Changes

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

## 4. Goal-Driven Execution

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
