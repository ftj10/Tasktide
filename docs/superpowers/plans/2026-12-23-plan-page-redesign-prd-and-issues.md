# Plan Page Redesign: PRD and Issue List

Date: 2026-12-23
Status: Design approved 2026-12-23. Published to GitHub on 2026-12-23 as a public record: PRD ftj10/Tasktide#29, issues #30 to #46 (issue n below is #n+29).
Design: [2026-12-22-plan-page-redesign-design.md](../specs/2026-12-22-plan-page-redesign-design.md). Section numbers refer to it.

---

# Part 1: PRD

## Problem Statement

Users open TaskTide to see what to do next, but the app shows one day at a time. Plans for the coming months and years live in long text notes that never reach the calendar and never come back at the right time. Finishing a task takes a confirmation dialog, routines such as classes must be ticked like real work, and missed recurring tasks vanish without a trace.

## Solution

A Plan page becomes the home of TaskTide. It is one checklist in three time ranges: Up Next, On the Horizon and Long-Term Direction. Items show only their title, open for details, and disappear with one click. Dated items move closer by themselves. Smaller items can support bigger ones, so a gap between today and a long-term goal is visible. Day, Week and Month stay as calendar views for looking.

## User Stories

### Plan page
1. As a user, I want to land on my plan when I open the app, so that I see what to do next right away.
2. As a user, I want today's items first, so that overdue ones never push them down the page.
3. As a user, I want overdue items in their own foldable group, so that I can deal with them when I choose.
4. As a user, I want the farther sections collapsed with a count, so that the present gets most of my attention.
5. As a user, I want only titles by default, so that the list is easy to scan.
6. As a user, I want to open an item to read its note, location and actions, so that details are there when I need them.
7. As a user, I want to tick an item in one click with an Undo, so that finishing is fast and mistakes are cheap.
8. As a user, I want to see and reopen what I finished today, so that a late correction is possible.
9. As a user, I want items without a date, so that I can keep ideas that have no day yet.
10. As a user, I want to add an item by typing a title and pressing Enter, so that a passing idea is captured in seconds.
11. As a user, I want to add and tick items offline, so that a lost connection does not stop me.
12. As a user, I want dated items to move closer on their own, so that I do not have to reorganize the list.
13. As a user, I want to move an item to another day or section, so that the plan can change.
14. As a user, I want very old unfinished items in one line that I can clear, so that forgotten ticks do not pile up.
15. As a user, I want my old links to keep working, so that bookmarks do not break.
16. As a user, I want Calendar to open the view I used last, so that I do not switch every time.

### Routines and past tasks
17. As a user, I want to mark a task as "just show it", so that classes never need ticking.
18. As a user, I want to choose this for my existing recurring tasks in one screen, so that I do not edit each one.
19. As a user, I want routines left out of my completion rate, overdue count and streaks, so that Stats stay meaningful.
20. As a user, I want a missed recurring task that matters to stay visible, so that I do not forget a payment.
21. As a user, I want a neglected daily habit to show one row at most, so that it never becomes a pile.
22. As a user, I want missed, finished and routine past tasks to look different in the calendar, so that I can see what happened.
23. As a user, I want a finished multi-day task to count once, so that my numbers are honest.

### Parent items and deadlines
24. As a user, I want to link an item to a bigger one, so that I know what it is for.
25. As a user, I want to add a step directly from a goal, so that filling a gap takes one action.
26. As a user, I want each long-term item to show its nearest step and when it is, so that I can see gaps.
27. As a student, I want imported assignments grouped under one parent, so that they do not bury my own plans.
28. As a student, I want each assignment to appear on its own once it is near, so that I do not miss it.
29. As a user, I want a deadline separate from the day I plan to do something, so that I can start early.

### Pasting a plan
30. As a user, I want to paste a plan written with an AI assistant, so that I do not type it by hand.
31. As a user, I want to review and correct the items before saving, so that nothing wrong is added.
32. As a user, I want lines that were not understood to be listed, so that nothing is lost silently.
33. As a user, I want a ready-made prompt to copy, so that the assistant answers in the right format.
34. As a user, I want to turn a reminder into plan items, so that quick notes can become actions.

### Notifications
35. As a user, I want the morning message to name today's items, so that it is worth reading.
36. As a user, I want no message when there is nothing to do, so that I do not learn to ignore them.

## Implementation Decisions

- Plan items are Tasks. There is no new collection and no database migration.
- New optional Task fields: `horizon`, `trackCompletion`, `parentId`, `deadline`. `date` becomes optional for one-time tasks. Clearing a field sends `null` to the server.
- The section of an item is computed from its date, or its deadline if it has no date: up to 6 days away, 7 to 90 days, more than 90 days. `horizon` is used only when there is neither.
- Section, group, carry-over, nesting and nearest-step rules live in one pure module that takes tasks and today's date and returns rows. The page only draws them.
- Reading a pasted plan is a second pure module: text in, items and unrecognized lines out.
- Links use ids, are optional, can form a chain and cannot be circular. Links to finished or deleted items are ignored.
- An item is shown only under its parent when it is in the same section or a farther one. In a nearer section it has its own row with the parent's title as a label.
- The server validates new values and rejects invalid ones. A rejected change must not block later offline changes.
- Plan takes over the home route. Day, Week and Month are grouped under Calendar, and old date links redirect.
- The app and the server decide what counts as Today from one shared set of test data.

## Testing Decisions

- Tests check what a user can observe: rows, sections, saved values and messages. They do not check internal calls.
- The two pure modules get the most tests, including date limits, time zones and the 30-day edge.
- Each new field is tested through save, reload and offline sync, because fields have been lost there before.
- Page tests cover ticking, Undo, quick capture, moving and importing. Server tests cover validation, clearing fields, retention and notification content.
- Prior art: the existing task, stats and Help Center behavior tests, and the server behavior tests with an in-memory model.
- Every phase is also checked in the running app at desktop and phone size.

## Out of Scope

- AI planning on the server
- Reading dates from titles
- Manual ordering, projects, tags and shared plans
- Merging changes made on two devices

## Further Notes

Phases ship one at a time, in this order: Plan page, routines, parent items and deadlines, pasting a plan, notifications.

---

# Part 2: Issues

17 issues. All can be built without a further product decision. Each includes tests, release notes, Help Center text in both languages, README, DEVLOG and the version number.

| # | Title | Blocked by | Stories |
|---|---|---|---|
| **Phase 1** | | | |
| 1 | Save and edit tasks without a date | none | 9 |
| 2 | Plan page with three sections and expandable rows | 1 | 2–6, 12 |
| 3 | One-click tick with Undo and "Done today" | 2 | 7, 8 |
| 4 | Quick capture and Move to | 2 | 10, 11, 13 |
| 5 | "Old unfinished" line with Clear all | 2 | 14 |
| 6 | Make Plan the home page and group the calendar views | 3, 4 | 1, 15, 16 |
| **Phase 2** | | | |
| 7 | "I need to tick this off" setting and Schedule-Only tasks | 6 | 17 |
| 8 | Leave routines out of Stats and count multi-day tasks once | 7 | 19, 23 |
| 9 | Carry over a missed recurring task as one row | 7 | 20, 21 |
| 10 | Show missed, finished and routine past tasks in the calendar | 7 | 22 |
| 11 | One-time screen for existing recurring tasks | 7 | 18 |
| **Phase 3** | | | |
| 12 | Link items to a parent and show the nearest step | 6 | 24–26 |
| 13 | Choose a parent when importing a syllabus or calendar file | 12 | 27, 28 |
| 14 | Deadlines | 6 | 29 |
| **Phase 4** | | | |
| 15 | Paste a plan, with review and a copyable prompt | 12, 14 | 30–33 |
| 16 | "Add to Plan" on reminders | 15 | 34 |
| **Phase 5** | | | |
| 17 | Notifications that name today's items | 7, 9, 14 | 35, 36 |

## Acceptance criteria

**1. Save and edit tasks without a date** (7)
- [ ] A one-time task can be saved without a date and is still undated after a reload and after offline sync
- [ ] Opening and saving an undated task does not add a date
- [ ] Clearing a date reaches the server
- [ ] An invalid date or section value is refused, and later offline changes still sync

**2. Plan page with three sections and expandable rows** (5.1, 5.2)
- [ ] An item 6 days away is in Up Next, 7 and 90 days in On the Horizon, 91 days in Long-Term Direction
- [ ] An item 7 days away moves to Up Next the next day without any action
- [ ] Up Next shows Today, Overdue, Anytime and Later this week in that order, and hides empty groups
- [ ] With 12 overdue items, today's items are still at the top
- [ ] Open and folded states are remembered on the device

**3. One-click tick with Undo and "Done today"** (5.2)
- [ ] One click removes the row and its details, and Undo restores both
- [ ] A finished item can be reopened from "Done today"
- [ ] An undated Long-Term Direction item is completed only through "Mark as achieved"

**4. Quick capture and Move to** (5.2, 5.5)
- [ ] Typing a title and pressing Enter adds an undated item to Anytime
- [ ] An item added offline is on the server after reconnecting
- [ ] Moving an item changes its date or section, and Undo restores both
- [ ] A recurring task offers "Skip this one" instead of Move to

**5. "Old unfinished" line with Clear all** (5.7)
- [ ] A one-time item 31 days overdue is under "Old unfinished", not in Overdue
- [ ] Clear all asks for confirmation first
- [ ] An item in the list can still be ticked on its own

**6. Make Plan the home page and group the calendar views** (6)
- [ ] Opening the app shows Plan
- [ ] An old link with a date opens that day in the calendar
- [ ] Calendar opens the last view used, and Week the first time
- [ ] Day has a one-click checkbox, with no confirmation and no "All done" button
- [ ] The first-use tour covers Plan and Calendar

**7. "I need to tick this off" setting and Schedule-Only tasks** (5.3, 5.7)
- [ ] New one-time tasks start with it on; new and imported recurring tasks start with it off
- [ ] A Schedule-Only task has no checkbox anywhere, is never overdue and still sends its start notification
- [ ] Plan shows Schedule-Only tasks today as one collapsed line
- [ ] A one-time Schedule-Only task is removed 30 days after its last day

**8. Leave routines out of Stats and count multi-day tasks once** (5.3)
- [ ] A Schedule-Only task does not change the completion rate, overdue count or streaks
- [ ] A finished three-day task counts as 1, on the day it was ticked

**9. Carry over a missed recurring task as one row** (5.4)
- [ ] A monthly task missed on the 1st is in Overdue on the 5th, dated the 1st
- [ ] A daily task missed for a week shows one row
- [ ] Ticking the row completes its original date

**10. Show missed, finished and routine past tasks in the calendar** (5.9)
- [ ] Missed is outlined in red, finished is gray with a check mark, Schedule-Only is gray without one
- [ ] Month no longer puts a check mark on every past day
- [ ] A recurring task ticked 40 days ago is not shown as missed

**11. One-time screen for existing recurring tasks** (5.3)
- [ ] It opens the first time Plan is opened, with "just show it on my calendar" preselected
- [ ] Closing it changes nothing, and it stays available in Settings

**12. Link items to a parent and show the nearest step** (5.6)
- [ ] An item can be linked from the parent and from its own editor
- [ ] Renaming a parent keeps its links, and a circular link is refused
- [ ] An item in a nearer section than its parent has its own row with the parent's title
- [ ] A long-term item shows its nearest step and when it is, or "No next step yet"

**13. Choose a parent when importing a syllabus or calendar file** (5.6)
- [ ] Importing 20 assignments under a new parent adds one row to On the Horizon
- [ ] Skipping the question imports the items without links
- [ ] Undoing a syllabus import also removes the parent it created
- [ ] Importing the same calendar file again keeps existing parents

**14. Deadlines** (5.1, 7)
- [ ] An undated item due in 5 days is in Up Next
- [ ] A planned date after the deadline is refused

**15. Paste a plan, with review and a copyable prompt** (8)
- [ ] The example in the design imports as three items with the right sections, date, steps and parent
- [ ] Unrecognized lines are listed, and possible duplicates start unticked
- [ ] Nothing is saved before confirming, and a failed save can be retried safely

**16. "Add to Plan" on reminders** (8)
- [ ] It opens the same review with the reminder's text, and the reminder does not change

**17. Notifications that name today's items** (5.8)
- [ ] The 10:00 message has the number of items in Today, the first three titles and the number overdue
- [ ] Nothing is sent at 10:00 when Today is empty, or at 21:00 when nothing in Today is open
- [ ] Browsers without push follow the same rules
