# Plan Page Redesign: Design

Date: 2026-12-22
Status: Direction approved by Tommy on 2026-12-22. Checked against the code and corrected the same day; the remaining rules were settled on 2026-12-23. **Final design approved by Tommy on 2026-12-23.** Phase 0 is built and tested, not committed or deployed.
Input: Tommy's spoken feedback on the current plan note, plus a redesign proposal from ChatGPT.

## 1. Goal

Open TaskTide and immediately see what to do next, tick it off in one click, and zoom out to the coming months and years only when wanted. 95% present, 5% future.

### Requirements, taken from the feedback

| # | Requirement |
|---|---|
| R1 | The plan is a checklist. Ticking an item removes it, and everything below moves up. |
| R2 | Only titles show. A control beside the title opens the details. |
| R3 | Three time ranges: the next week, one week to a few months, a few months to 3–5 years. |
| R4 | Near items may support farther ones. The link is optional, never forced. |
| R5 | Fixed routines, such as classes, never need ticking. |
| R6 | A passing idea ("swim next week") is captured in seconds and comes back at the right time. |
| R7 | Today, Week and Month are for looking. Working through the list happens in one place. |
| R8 | Free-form reminder cards stay, for quick writing. |
| R9 | A plan written with an AI assistant can still be pasted in. |

## 2. Current behavior that shapes the design

| Fact | Where | Consequence |
|---|---|---|
| Tasks and Reminders are separate collections. Reminders have no date, no recurrence and no offline queue. | `backend/models/`, `frontend/src/app/storage.ts` | Plan items must be Tasks. Building them on Reminders would lose the calendar and offline support. |
| Until Phase 0, an open task with no `date` was permanently deleted 30 days after it was created. | `backend/taskRetention.js` | Fixed in Phase 0. The live site still does this until Phase 0 is deployed. |
| The task editor always fills in a date. | `frontend/src/components/TaskDialog.tsx` | Editing an undated item would silently give it a date. |
| Completing a task takes a click plus a confirmation, with no Undo. | `TodayPage.tsx`, `ConfirmDoneDialog.tsx` | Replace with one click plus Undo. |
| Missed one-time tasks stay on Today. Missed recurring occurrences disappear. | `getOverdueTasks` in `frontend/src/app/tasks.ts` | Missed rent is never shown again. Needs a carry-over rule. |
| Every recurring occurrence counts toward the completion rate. | `frontend/src/app/taskLogic.ts` | Routines must be excluded, or stats collapse when ticking stops. |
| `- [ ]` lines inside a Note already tick away with Undo. | `removeChecklistLine` in `noteMarkup.ts` | Subtasks already exist. No new syntax needed. |
| Editing a series copies only the fields listed in `pickEditableFields`. `areTasksEqual` also compares `updatedAt`, so most edits sync even if a field is missing there. | `frontend/src/app/tasks.ts` | A new field missing from `pickEditableFields` is silently lost. Tests must check the saved value, not only that a save happened. |
| `PUT /tasks/:id` merges fields, and `normalizeTask` turns an empty date into a missing one. | `backend/server.js`, `frontend/src/app/tasks.ts` | Saving a task without its date keeps the old date. Clearing a field must send `null` all the way to the server. |
| Editing an old copy of a deleted task brings the task back. | `backend/server.js` | Fixed with offline saving, after the refactor. |
| Week and Month draw past tasks in the same colors as future ones. Finished tasks disappear. | `WeekPage.tsx`, `MonthPage.tsx` | Nothing shows what was missed. See 5.9. |
| Month puts a gray check mark on every past day, even one with unfinished tasks. | `isPastDay` in `MonthPage.tsx` | Misleading. Remove it. |
| Ticks and skips on recurring tasks are erased after 30 days. Week hides older occurrences, but Month and Day do not. | `backend/taskRetention.js`, `tasksForDate` | Older finished occurrences look unfinished. They must not be highlighted as missed. |
| New Note Markup must not change how existing notes look. | ADR 0008 | Rules out `> details`, `@goal[...]` and `@due[...]` inside notes. |

## 3. Review of the ChatGPT proposal

The direction is right: one shared task system, a Plan page as home, calendar views for looking, and routines that need no ticking. It is not detailed enough to build from.

| Proposal | Decision | Reason |
|---|---|---|
| Plan is home; calendar views visualize | Keep | Matches R7. |
| Completion setting separate from repetition | Keep, defined in 5.3 | The proposal has no rule for missed occurrences, existing tasks or stats. |
| "Exact boundaries should remain flexible" | Replace with exact rules (5.1) | Code cannot place an item with a flexible boundary. |
| Three dates: Show on, Scheduled for, Deadline | Reduce to two: `date` and optional `deadline` | Open tasks already stay visible from `date` onward, so "Show on" and "Scheduled for" do the same job. |
| New note syntax: `>`, nested checkboxes, `@goal`, `@show`, `@due` | Reject | Conflicts with ADR 0008. Details, subtasks and dates already have a home on the Task. |
| Goal links by title | Use ids | Renaming a goal would break every link. |
| Rename Reminders to Notes | Reject | "Note" already means the body text of a Task or Reminder in the glossary. |
| Move elapsed routines into a history | Drop | Nothing to store. A past routine is simply past. |
| A "Needs Attention" section | Replace with a small hint on the goal itself | Another list to maintain works against R1 and R2. |
| AI planning last (P3) | Move paste-in earlier | It is how the plan is written today (R9). Without it, about 20 items must be typed by hand. |
| Expandable checklist first, shared data later | Reverse | The checklist rows are Tasks, so the data rules come first. |

Missing from the proposal entirely: retention, offline sync, the move of `/`, stats, notification content, old data, and acceptance criteria.

## 4. Approaches considered

- **A. Extend Task (chosen).** Plan is a new view over Tasks, with a few optional fields. Reuses sync, soft-delete, recurrence and calendar. Cost: every place that assumes a date must be checked.
- **B. A new PlanItem collection.** Clean model, but it recreates the split between lists that this redesign is meant to remove.
- **C. Collapsible sections inside a reminder note.** Smallest change, covers R1 and R2. Fails R5, R6 and R7, because text in a note cannot reach the calendar or come back by date.

## 5. Behavior rules

"Today" is the user's local date.

### 5.1 Which section an item is in

`planDate = date ?? deadline` (`deadline` arrives in Phase 3; until then `planDate = date`).

| Condition | Section |
|---|---|
| `planDate` is up to 6 days from today, or in the past | **Up Next** |
| `planDate` is 7–90 days away | **On the Horizon** |
| `planDate` is more than 90 days away | **Long-Term Direction** |
| No `planDate` | The stored `horizon`; Up Next if none is stored |

Dated items move closer by themselves as time passes. Undated items move only when the user moves them.

Up Next has four groups, in this order; empty groups are hidden:

1. **Today:** items planned for today, multi-day tasks from their first to their last day, and recurring occurrences due today.
2. **Overdue (n):** one-time items whose last day has passed, up to 30 days ago (older ones: 5.7), and missed recurring tasks (5.4). It can be folded, and the state is remembered per device. It starts open.
3. **Anytime:** undated items.
4. **Later this week:** `planDate` in the next 1–6 days, plus the next occurrence of each non-daily recurring task in that range.

Order inside a group: earlier date, then start time (untimed last), then priority, then creation time. No manual ordering in this version.

Up Next is open by default. The other two sections are collapsed, showing their name and item count. The open or closed state is remembered per device.

### 5.2 Rows

- A row shows a checkbox, the title, a short date or time when set, and an arrow when there are details. Priority is a thin color edge.
- The arrow shows the Note, location, parent, supporting items and actions: Edit, Move to, Delete.
- **Ticking** completes the item immediately. The row and its details disappear, rows below move up, and a 5-second Undo appears. There is no confirmation dialog.
- A collapsed "Done today (n)" line at the bottom of Up Next can reopen items after the Undo is gone.
- Undated items in Long-Term Direction show a dot, not a checkbox. "Mark as achieved" is inside the details, so a life goal is not ticked by accident.
- **Move to** offers Today, Tomorrow, Next week (next Monday), Pick a date, Anytime, On the Horizon and Long-Term Direction. The last three clear the date, end date and times, and set `horizon`. Undo restores everything. Moving to a day keeps the length of a multi-day task and its times.
- For a recurring task, Move to is replaced by "Skip this one", which uses the existing single-occurrence delete.

### 5.3 Tasks that need ticking, and tasks that don't

A new setting, **"I need to tick this off"** (`trackCompletion`), independent of repetition.

| | On | Off (Schedule-Only) |
|---|---|---|
| One-time | Submit an application | Attend an appointment |
| Recurring | Pay rent | Attend a lecture |

- New one-time tasks start with it on. New recurring tasks start with it off.
- Schedule-Only tasks appear in the calendar views with no checkbox, are never overdue, never carry over, and still send their 15-minute start notification.
- In Plan they appear only as one collapsed line in Today, for example "3 scheduled today · next 10:00 CPSC 340".
- They are excluded from completion rate, overdue count and streaks. Ticks made before switching a task to Schedule-Only stay counted until they are erased at 30 days, like all recurring ticks.
- Recurring tasks from ICS or syllabus import start with it off, like other new recurring tasks.
- The setting belongs to the whole series, not a single occurrence.
- Stats counts a multi-day task once, not once per day: on the day it was ticked if done, otherwise on its last day.

**Existing recurring tasks** keep needing a tick until the user decides. The first time Plan opens, a one-time screen lists them with "just show it on my calendar" preselected. One button confirms the list. Closing the screen changes nothing, and it stays available in Settings.

### 5.4 Missed recurring tasks

For a recurring task that needs ticking, Plan shows at most one row:

1. An occurrence today: show it in Today. If it is already done or skipped, show nothing.
2. Otherwise, the most recent past occurrence within 30 days: if it is neither done nor skipped, show it in Overdue with its original date.

Older misses are ignored, so a neglected daily habit never becomes a pile. Ticking a carried-over row completes its original date.

### 5.5 Quick capture

- An input is always visible at the top of Plan. Typing a title and pressing Enter adds an undated item to Anytime.
- Optional chips set the date first: Today, Tomorrow, Next week, Pick a date.
- Each section header has a + that adds directly to that section.
- If the chosen date puts the item in another section, a message says where it went.
- Pressing Enter to confirm Chinese input does not add the item.
- Dates are never guessed from the text.
- Works offline through the existing task queue.

### 5.6 Parent items and missing steps

**Linking**

- An item can have one parent, the item it supports. When the link is made, the parent must be an open, non-recurring item in Long-Term Direction or On the Horizon. The link stays if the parent later moves to Up Next. Stored as the parent's id.
- A link is always optional. It can be made from the parent (Add creates an item already linked to it) or from the item (a "Supports" field when creating or editing).
- Links can form a chain, such as this week's step → a project → a long-term goal. An item cannot support itself or anything that already supports it, directly or through a chain. If two devices still create such a circle, every link in it is ignored and all items stay visible.
- A step can be a one-time Schedule-Only Task. A parent must need ticking.
- "Supports" is not shown for a finished item. A recurring item has no parent; when an item becomes recurring its link is removed.
- Deleting a parent says how many steps are kept.
- If the parent is completed or deleted, the link is ignored. The supporting items stay. A parent is never completed automatically.
- Items with their own date are full Tasks with a parent. Checkbox lines in a Note have no date and stay part of that Note.

**Showing them**

- Opening a parent lists all its open supporting items, earliest date first.
- When the parent is in On the Horizon or Long-Term Direction, an item in the same section as its parent, or a farther one, appears only under the parent. An item in a nearer section has its own row there, with the parent's title as a small label. When the parent is in Up Next, every item keeps its own row. "Assignment 1" is therefore under "CPSC 340 assignments" until it is 6 days away, then has its own row in Up Next.
- Section counts include only rows shown directly in the section.

**Imports**

- Before saving a syllabus or ICS import that contains one-time items, the app asks once for their parent: choose an existing one, type a new title, or skip.
- A new parent is an undated item in On the Horizon. It is saved together with the items and always created, even when the title exists already. Reusing an item is done by choosing it. For a syllabus it carries the same `syllabusImportBatchId`, so undoing the import removes it too.
- The title is not filled in, because imports do not store a course name.
- Recurring items, such as lectures, get no parent.
- If the question is skipped, the items are listed individually.
- Importing the same calendar file again keeps the parent each item already has, unless a parent is chosen that time. It also keeps the deadline. An event that would now end after the deadline is left exactly as it was, and the message names it.
- If saving fails, trying again completes the same import without a second parent. This holds until the import window is closed or the page is reloaded.

**Missing steps**

- A closed item in On the Horizon or Long-Term Direction that has open supporting items shows its nearest step and when it is, such as "Next: Finish my applications · in 3 months".
- The nearest step is the one with the earliest `planDate` anywhere in the chain below the item. If it is in the past, the line says "overdue". If no step has a date, the oldest undated one is shown without a time.
- An undated Long-Term Direction item with no open supporting item shows a quiet "No next step yet".
- Both lines have an Add button that creates an item already linked. There are no warnings, no notifications and no separate section.

### 5.7 Retention

| Item | Rule |
|---|---|
| Completed or soft-deleted | Permanently removed after 30 days (unchanged) |
| Schedule-Only, one-time (from Phase 2) | Permanently removed 30 days after its last day |
| Open one-time task that needs ticking, dated or undated | **Never removed automatically** |
| Recurring | **Never removed automatically.** Old occurrence overrides are still pruned |

This replaces the "Forgotten Task" rule from the 2026-09-06 retention spec.

**Storage.** The rule was there to protect the 512 MB MongoDB free plan. Measured with the current schema, a one-time task takes about 0.4 KB, 0.9 KB with a 500-character English note, and 1.9 KB with a 500-character Chinese note. Allowing 3 KB each to cover indexes, 512 MB holds roughly 170,000 tasks. Finished and deleted tasks are still removed after 30 days, so only unfinished ones build up: at 20 a day, that is about 21 MB a year. If usage ever becomes a concern, the rule can come back for unfinished tasks more than a year overdue.

**Old unfinished items.** Automatic deletion also hid tasks that were done but never ticked. Instead, one-time items more than 30 days overdue leave the Overdue group and collect in one collapsed line at the bottom of Up Next: "Old unfinished (n)". Opened, it lists the items, which can still be ticked one by one, and offers "Clear all", which asks for confirmation and then deletes them like any other task. There is no "Mark all done", because it would add completions to Stats that may not be true. There is no restore screen; for 30 days they can only be recovered from the database.

### 5.8 Notifications

> Replaced on 2026-12-26 by [Useful notifications](2026-12-26-useful-notifications-design.md).

The 10:00 and 21:00 messages are the same generic text every day. Replace them:

- **10:00:** the number of items in Today and the first three titles, plus the number overdue, if any. Not sent when Today is empty, so forgotten ticks do not cause a daily message.
- **21:00:** sent only if items in Today are still open.
- Browsers without push show the same two messages from `App.tsx`. They follow the same rules.
- Times, opt-in and the 15-minute start notification are unchanged.

### 5.9 Past tasks in Day, Week and Month

| Past task | Display |
|---|---|
| Needs ticking, not done | **Highlighted:** normal color with a red outline and a "missed" label for screen readers |
| Needs ticking, done | Gray, with a check mark |
| Schedule-Only | Gray, no check mark |

- Schedule-Only tasks get no check mark because TaskTide does not know whether the user attended. A check mark always means "I ticked this".
- "Past" means the task's last day is before today. Tasks earlier today keep their normal look.
- Month shows three tasks per day, so missed tasks come first, then done, then Schedule-Only. Today and future days keep the current order.
- The check mark Month puts on every past day is removed.
- These rules change the calendar views only, not the counts in Stats.
- Only the last 30 days are highlighted. For older days, recurring occurrences are hidden in all three views, as Week already does, and unfinished one-time tasks are plain gray.
- Finished tasks disappear from the calendar after 30 days, when they are permanently removed.

## 6. Pages

| Navigation | Route | Content |
|---|---|---|
| Plan | `/` | New home |
| Calendar | `/day`, `/week`, `/month` | Existing pages with a Day / Week / Month switch |
| Reminders | `/reminders` | Unchanged cards, plus "Add to Plan" in Phase 4 |
| Stats, Help, Settings | Unchanged | |

- Calendar opens the view last used on that device, and Week the first time.
- Navigation goes from seven entries to six, which also helps on mobile.
- `/?date=YYYY-MM-DD` redirects to `/day?date=YYYY-MM-DD`, so old links keep working.
- Week and Month already have no completion control. Day replaces its Done button and confirmation with a one-click checkbox for tasks that need ticking, and drops the "All done" button.
- File, syllabus and ICS import stay on Day.
- The first-use tour points at the current Today and Week pages. It is updated to Plan and Calendar.

## 7. Data model

New optional fields on Task. No database migration.

| Field | Type | When missing | Phase |
|---|---|---|---|
| `horizon` | `"NEXT" \| "HORIZON" \| "DIRECTION" \| null` | `NEXT`, used only when undated | 1 |
| `trackCompletion` | boolean | `true` | 2 |
| `parentId` | string or null | No parent | 3 |
| `deadline` | `YYYY-MM-DD` or null | No deadline | 3 |

- `date` becomes optional for one-time tasks. Recurring tasks still require a start date.
- Clearing any of these fields, including `date`, sends `null`. Retention and queries treat `null` and missing the same way.
- If both are set, the last planned day must not be after `deadline`. The app refuses the change and never moves the deadline by itself.
- An undated item with a deadline is placed on Plan by the deadline. Its stored `horizon` applies again when the deadline is removed.
- The server rejects unknown `horizon` values and malformed dates with a 400. The app checks the same rules before saving, and a refused change must not block later ones in the offline queue.
- `normalizeTask` must keep a cleared `date` as `null` for undated tasks.
- Pruning of recurring ticks waits one extra day, so a tick on the 30-day edge is not shown as missed in any time zone.
- Each field must be added to `Task.js`, `types.ts`, `normalizeTask`, `areTasksEqual` and `pickEditableFields`. None belong in occurrence overrides.
- An undated completed task counts in stats on the local day it was completed.
- An undated task has no end date, start time or end time.
- A change the server refuses with a 400 is dropped, the app reloads the saved tasks and tells the user. Other failures stay in the queue as today.

### New units

| Unit | Responsibility | Depends on |
|---|---|---|
| `frontend/src/app/plan.ts` | Pure functions: tasks + today → ordered Plan rows; section, carry-over and move rules | `tasks.ts` |
| `frontend/src/app/planImport.ts` | Pure function: pasted text → items + unrecognized lines | `noteMarkup.ts` |
| `frontend/src/pages/PlanPage.tsx` | Page layout and actions | `plan.ts` |
| `frontend/src/components/PlanRow.tsx` | One row, collapsed or expanded | `NoteMarkup`, `EditableNote` |
| `frontend/src/components/PlanImportDialog.tsx` | Paste, review, confirm | `planImport.ts` |

The backend has its own copy of the recurrence rules. The Today rules needed for notifications are tested on both sides against one shared JSON fixture file, so the copies cannot drift apart unnoticed.

## 8. Pasting a plan

Replaced on 2026-12-25 by [Change tasks by text, and restore deleted tasks](2026-12-25-task-changes-by-text-design.md). The text below is kept for reference.

### Format

```text
# Up Next
- [ ] Back up my Mac
  date: 2026-12-23
  Do this before switching Apple accounts.
  - [ ] Time Machine backup
  - [ ] Separate manual copy

# On the Horizon
- [ ] Finish most of my master's applications
  supports: Earn a master's degree

# Long-Term Direction
- Earn a master's degree
```

- **Section:** a line starting with `#` and a section name, in English or Chinese. The older `**:blue[UP NEXT]**` headings also work.
- **Item:** `- [ ] ` or `- ` at the start of a line.
- **Details:** lines indented by two or more spaces belong to the item above and become its Note. Indented `- [ ]` lines become tickable steps; the indent is removed, because notes only recognize a checkbox at the start of a line.
- **`date:`, `deadline:`, `supports:`:** optional indented lines. `supports:` matches a title in the same paste first, then an existing goal.
- Anything else is listed as "not recognized" in the review. Nothing is dropped silently.

### Flow

Paste → review → confirm. The review allows editing the title, section and date, and unticking items. An item whose title matches an open item is marked as a possible duplicate and starts unticked. Nothing is saved before confirming. A failed save keeps the review open. Retrying is safe because the batch endpoint matches items by id.

"Add to Plan" on a reminder opens the same review with its note filled in. The reminder is not changed.

### Prompt, with a Copy button in the paste dialog

The app fills in today's date.

```text
Turn my thoughts into a TaskTide plan. Today is {date}.

Use these three headings, in this order. Skip a heading with no items.
# Up Next  (today to 6 days from now: specific actions)
# On the Horizon  (1 week to about 3 months: projects and milestones)
# Long-Term Direction  (beyond 3 months, up to 5 years: goals)

Format:
- [ ] Short title starting with a verb
  date: YYYY-MM-DD
  supports: exact title of a goal in this plan
  One or two short lines of detail.
  - [ ] A smaller step

Rules:
- Indent everything under an item by two spaces.
- Under Long-Term Direction, use "- Goal" with no checkbox.
- Add date: only if I gave a day. Never invent dates, tasks or commitments.
- Add supports: only when the connection is clear. Many items have none.
- Keep titles under 60 characters. Put conditions and reasons in the details.
- Leave out routines such as classes unless I ask for them.
- Keep my uncertainty: "considering CPSC 426" is not "take CPSC 426".
- Follow my latest correction and remove repeats.
- Return only the plan, in one code block.

My thoughts:
```

## 9. Phases

Each phase ships on its own and includes the tests, release notes, Help Center, README and DEVLOG updates required by `CLAUDE.md`.

### Phase 0: Stop losing data (bug fixes, before anything else)

These come from commit `bc4724b` (2026-09-06).

1. Recurring tasks are permanently deleted 30 days after creation. They have no `date`, so they match the "undated" cleanup rule. Remove both rules that delete open tasks (5.7).
2. Deleted tasks still send start notifications, because the scheduler query does not exclude `deletedAt`.
3. One-time tasks lose their end date when saved, so a three-day event becomes one day after a reload. With the end date restored, a task counts as overdue only after its last day.

4. Fields the server strips on save stay in the database, because `PUT /tasks/:id` only merges. A repeating task changed to one-time becomes repeating again after a reload. Remove the stripped fields explicitly.

**Done when:** a repeating task changed to one-time stays one-time after a reload; a 60-day-old recurring task, a 60-day-old undated task and a 60-day-overdue task all survive cleanup; finished and deleted tasks are still removed after 30 days; a deleted task sends nothing; a three-day event is still three days after a reload and is not overdue on day two.

### Phase 1: Plan page

Sections 5.1, 5.2, 5.5, 5.7 and 6, with `horizon` and undated tasks. Recurring tasks appear only on the day they occur; their next occurrence is added to Later this week in Phase 2, together with Schedule-Only, so classes do not fill the list.

**Done when:**
- An item ticks off in one click, its details go with it, and Undo restores both.
- An item dated 7 days ahead is in On the Horizon, and is in Up Next the next day without any action.
- Opening and saving an undated item leaves it undated.
- A one-time item 31 days overdue is under "Old unfinished", not in Overdue.
- With 12 overdue items, today's items are still at the top of the page.
- An item added offline appears on the server after reconnecting.
- `/?date=2026-12-25` opens that day in the calendar.

### Phase 2: Routines

Sections 5.3, 5.4 and 5.9, including the one-time review screen and stats changes.

**Done when:**
- A lecture set to Schedule-Only shows no checkbox anywhere and does not change the completion rate.
- Rent missed on the 1st is in Overdue on the 5th, dated the 1st.
- A daily task missed for a week shows one row.
- Closing the review screen changes no tasks.
- In Week and Month, yesterday's unfinished assignment is outlined in red, yesterday's finished one is gray with a check mark, and yesterday's lecture is gray without one.
- A recurring task ticked 40 days ago is not shown as missed.

### Phase 3: Parent items and deadlines

Section 5.6 and `deadline`.

**Done when:**
- Renaming a parent keeps its links, and a circular link is refused.
- Importing 20 dated assignments under a new parent adds one row to On the Horizon. An assignment 6 days away has its own row in Up Next, labeled with the parent.
- An item in On the Horizon that supports a long-term goal still has its own row in On the Horizon.
- A long-term goal whose nearest step is three months away shows that step and "in 3 months". One with nothing linked shows "No next step yet".
- Skipping the parent question imports the items without links.
- An undated item due in 5 days appears in Up Next.

### Phase 4: Paste a plan

Section 8. **Done when:** the example above imports as three items with the right sections, date, steps and parent, and an unrecognized line is shown in the review.

### Phase 5: Useful notifications

Section 5.8. **Done when:** the 10:00 message names real items, and an empty Today sends nothing.

## 10. Not included

- Automatic AI planning on the server. Copy and paste covers it for now.
- Understanding dates typed in the title.
- Manual ordering, projects, tags and shared plans.
- Merging changes from two devices. The rule is that the latest edit wins, for the whole task, with no message, and a deleted task stays deleted. The app does not do this yet; see the offline fix plan, scheduled after the refactor.

## 11. Documentation on approval

- Glossary: **Plan**, **Horizon**, **Schedule-Only Task**, **Carried-Over Occurrence** and **Parent Item** added to `frontend/CONTEXT.md` on 2026-12-23. **Forgotten Task** was removed in Phase 0.
- ADR 0009: plan items are Tasks with optional fields (section 4).

## 12. Decisions

1. Open tasks are never deleted automatically (5.7). **Confirmed 2026-12-22.** It can be revisited if storage becomes a concern.
2. Section limits are 7 and 90 days (5.1). **Confirmed 2026-12-22.**
3. New recurring tasks do not need ticking unless switched on (5.3). **Confirmed 2026-12-22.**
4. Past Schedule-Only tasks are gray with no check mark (5.9). **Confirmed 2026-12-22.**
5. A finished multi-day task counts as one completed task in Stats (5.3). **Confirmed 2026-12-22.**
6. When two devices change the same task, the latest edit wins (10). **Decided 2026-12-22.**
7. Today's items come first on Plan; overdue items have their own foldable group below (5.1). **Confirmed 2026-12-22.**
8. Imported one-time items go under a parent chosen during import. On the Horizon and Long-Term Direction show the parent as one row (5.6). **Confirmed 2026-12-23.**
9. Long-term items show their nearest step and when it is (5.6). **Confirmed 2026-12-23.**
10. Parent items are built before pasting a plan, because pasted `supports:` lines need them (9). **Claude's recommendation, accepted 2026-12-23.**
11. Calendar opens the last view used, Week the first time (6). **Claude's choice, 2026-12-23.**
12. "Old unfinished" offers Clear all but not Mark all done (5.7). **Claude's choice, 2026-12-23.**
