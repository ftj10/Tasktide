# Frontend Context

The frontend is a React + TypeScript single-page application. It owns all planner UI, task rendering, offline sync, and the syllabus import wizard.

## Language

**Task**:
A user-created item with a title, optional schedule, recurrence, location, and description. The atomic unit of the planner.
_Avoid_: Todo, item, event

**Recurring Task**:
A Task with `type === "RECURRING"` in the database. Has a `recurrence` object describing its frequency, interval, weekdays, and optional end date. Rendered on every matching date within its `beginDate`–`recurrence.until` window. `recurrence.frequency` is always a non-`NONE` value on these documents.
_Avoid_: Repeating task, series

**One-Time Task**:
A Task with `type === "ONCE"` in the database. Can be undated or scheduled on `date`, with an optional later `endDate` for a multi-day task. Has no `recurrence` field — the normalize layer infers `recurrence.frequency === "NONE"` via fallback when this field is absent.
_Avoid_: Single task, non-recurring task

**Occurrence**:
A single rendered instance of a Recurring Task on a specific date. Not a separate database record — derived at render time from the task's recurrence rule.
_Avoid_: Instance, copy

**Occurrence Override**:
A per-date patch stored in `occurrenceOverrides` that modifies or deletes a single Occurrence without affecting the rest of the series.
_Avoid_: Exception, edit

**Note**:
The free-text body of a Task (`description`) or a Reminder (`content`). Stored as a plain string and may contain Note Markup. A Reminder *has* a Note; it is not one.
_Avoid_: Description (outside code), content, details, memo

**Note Markup**:
The restricted marker syntax allowed inside a Note or a title: `**bold**`, `*italic*`, `~~strike~~`, `:red[color]` (six fixed colors), plus links, bullet lists, `- [ ]` checkbox lists and Explanations in Notes only. Anything else renders exactly as typed.
_Avoid_: Markdown, rich text, formatting

**Explanation**:
One or more lines of a Note that start with `> `, directly under a line with text. Shown folded; the line above carries the arrow that opens it.
_Avoid_: Quote, comment, hint

**Draft**:
A `SyllabusTaskDraft` item produced by AI output during the syllabus import wizard. Lives in localStorage during the wizard session. Becomes a Task only after the user confirms import.
_Avoid_: Preview task, pending task, AI task

**SyllabusTaskDraft**:
The AI-facing schema for a single task proposed by the syllabus import wizard. A simplified, AI-friendly shape validated by the **SyllabusTaskDraft Schema** (Zod) and transformed into a `Task` on import. Distinct from the internal `Task` type.
_Avoid_: Draft task schema, import schema

Key fields: `title`, `sourceType`, `type` (`"recurring"` | `"once"`), `termStart`/`termEnd` (recurring), `date` (once), `weekdays`, `interval`, `startTime`, `endTime`, `location`, `description`, `excludedDates` (dates this recurring event does not occur — converted to `occurrenceOverrides` with `deleted: true` on import), `confidence` (`"high"` | `"medium"` | `"low"`), `sourceText` (the syllabus line the AI used — shown in the review screen for user verification).

`sourceType` enum: `"lecture"` | `"lab"` | `"tutorial"` | `"office_hour"` | `"assignment"` | `"midterm"` | `"final"` | `"quiz"` | `"project"` | `"prep"` | `"reading"` | `"other"`

Default `emergency` mapping during transformation (shown in the app as priority: 1 = Urgent, 2 = High, 3 = Normal, 4 = Low, 5 = None):

| sourceType | emergency |
|---|---|
| `final`, `midterm` | 1 |
| `assignment`, `quiz`, `project` | 2 |
| `prep` | 3 |
| `lecture`, `lab`, `tutorial`, `other` | 4 |
| `office_hour`, `reading` | 5 |

**Wizard Draft**:
The unfinished syllabus import of one account in one browser: either the reviewed `SyllabusTaskDraft` items, or only the syllabus text when the analysis had questions or failed. Expires after 24 hours, on confirm and on closing the window. A review that Claude was paid for stays when the window is closed.
_Avoid_: Import session, draft state

**Study Preferences**:
User-configured options entered during the syllabus import wizard (e.g., "create exam prep tasks 3 days before each test"). Embedded into the AI prompt to drive prep task generation. Scoped to the current wizard session — not persisted to the user profile.
_Avoid_: User preferences, notification preferences

**Import Overview**:
A human-readable summary of the Drafts shown on the wizard's review step. Derived from the `SyllabusTaskDraft` items themselves — not AI-generated and not saved after import.
_Avoid_: Term summary, AI summary, course summary

**SyllabusTaskDraft Schema**:
The Zod schema that is the single source of truth for `SyllabusTaskDraft` validation. Powers the TypeScript type, manual JSON validation, automatic API response validation, and tests. Both generation methods validate through this schema before producing a `SyllabusImportDraftResult`.
_Avoid_: Draft validator, AI schema

**Review Item**:
The paired unit shown on the review screen: `{ draft: SyllabusTaskDraft, task: Task, deleted: boolean }`. The `task` is the editable object (via the existing Task dialog). The `draft` is display-only metadata (sourceText, sourceType, confidence). On confirm, only non-deleted `task` objects are imported.
_Avoid_: Draft pair, preview item

**Prep Task**:
A `SyllabusTaskDraft` generated from a study preference (e.g., a preparation reminder 3 days before a midterm). Appears as a first-class editable Draft in the review screen.
_Avoid_: Preparation task, reminder task

**Generation Method**:
The user's choice at the start of the import wizard: "Automatic" (TaskTide sends the text to Claude with the user's own API key) or "Manual" (TaskTide generates a prompt the user copies into their own AI tool). Both methods produce a `SyllabusImportDraftResult` and share the same review and import pipeline.
_Avoid_: AI mode, import mode

**SyllabusImportDraftResult**:
The shared output of both generation methods: a validated `SyllabusTaskDraft[]`. The downstream wizard steps (review, confirm, batch import) consume this type regardless of how the drafts were generated.
_Avoid_: Generation result, AI output

**Consent Gate**:
The mandatory wizard step shown before any extracted text is sent to an AI provider. Names Anthropic, the key that pays and the up to two requests, says that TaskTide does not store the file, and shows the exact texts. Nothing is sent until the user chooses Send to Claude. Consent is per-import, not account-wide.
_Avoid_: Consent checkbox, privacy notice, terms screen

**Manual Copy-Paste Generation**:
A first-class generation method. TaskTide generates a structured prompt containing the extracted text and required JSON schema. The user copies it into their own AI tool, pastes the JSON result back, and TaskTide validates it. Available as a user choice from the start of the wizard — not only as an error fallback.
_Avoid_: Manual fallback, manual mode

**Plan**:
The home view: one checklist of the user's Tasks in three Horizons. A way of looking at Tasks, not a separate record. In UI text, a Task shown on Plan may be called an "item".
_Avoid_: Plan item (as a record), agenda, backlog

**Horizon**:
One of the three time ranges of Plan: Up Next (up to 6 days away, or past), On the Horizon (7 to 90 days) and Long-Term Direction (more than 90 days). Computed from the Task's date, or from its Deadline when it has no date; stored in `horizon` for a Task without a date and used when it has no Deadline either.
_Avoid_: Section, bucket, priority

**Schedule-Only Task**:
A Task the user does not need to tick, such as a lecture. It appears on the calendar without a checkbox and never becomes overdue. If the user switches an existing Task to schedule-only, earlier ticks still count in Stats.
_Avoid_: Routine, event, no-tick task

**Carried-Over Occurrence**:
The most recent scheduled Occurrence, if missed within the last 30 days, of a Recurring Task that needs ticking, shown once in Overdue under its original date.
_Avoid_: Overdue recurring task, missed task

**Parent Item**:
A Task that other Tasks support, linked by `parentId`. For example, "CPSC 340 assignments" is the Parent Item of "Assignment 1". It is an open One-Time Task that needs ticking. When it is finished or deleted, its Steps stay.
_Avoid_: Goal (as a record), project, course, category

**Step**:
A One-Time Task that supports a Parent Item. It may be undated or Schedule-Only, and may have Steps of its own. Not a checkbox line in a Note, which has no date and is not a record.
_Avoid_: Subtask, child, milestone

**Deadline**:
The last day a One-Time Task may be planned for, set by the user and stored in `deadline`. It is separate from the scheduled date, never changes by itself, and shows on Plan and in the Daily Messages. Its reminder (`deadlineNotice`) says how early the morning message names it. A Recurring Task has none.
_Avoid_: Due date (as the scheduled day), end date

**Daily Messages**:
The morning message and the evening message of an account. The morning message names today's open tasks, Deadlines ahead and all-day things; the evening message names what is still open today. Neither comes when there is nothing to name. Not a Reminder, and not the message before the start of one task.
_Avoid_: Daily reminder, digest

**Overdue Task**:
A Task that needs ticking and has missed its scheduled day, or its Deadline when it has no scheduled day. Plan shows an unfinished One-Time Task after its last scheduled day or a Carried-Over Occurrence under Overdue. After 30 days the One-Time Task moves to Old unfinished. Day shows only overdue One-Time Tasks at the top of today.
_Avoid_: Late task, missed task

**Soft-Deleted Task**:
A Task removed manually or by Automatic Cleanup but which remains in the database with `deletedAt` set. Invisible in all UI views. Permanently removed 30 days after `deletedAt`. Undo in the message after deleting brings it back as a new version, also offline. For one hour after manual deletion or 30 days after Automatic Cleanup it is listed under **Recently Deleted**.
_Avoid_: Trashed task, archived task

**Recently Deleted**:
The section in Settings with the user's own Soft-Deleted Tasks from the last hour and automatic removals from the last 30 days, grouped by deletion. Restoring there needs a connection and brings the tasks back as they were. Older manual deletions can only be restored by an admin, under "Restore for a user".
_Avoid_: Trash, recycle bin

**Task Retention Window**:
The 30 days a Task is kept after completion or deletion. For a Schedule-Only One-Time Task the window starts after its last scheduled day. Automatic Cleanup can remove dated unfinished One-Time Tasks needing ticks after 90 days and 30 days of warning on Plan. Settings allows opting out. An unsynced edit to a missing task can be saved as a new task on the device that made it. Recurring Tasks stay until deleted, while their per-day ticks, skips and edits are kept for 30 days.
_Avoid_: Grace period, cleanup window

**Task Chat**:
One conversation in Add or change with AI, kept in this browser for seven days per account. It uses the user's own Claude key. A reply can be a question, a suggestion or a Change List. Confirm ends the chat. Keep talking sends the reviewed choices with the next message.

**Text Change**:
One entry of an AI's answer: a Task to add, or a change to an existing one (edit, one Occurrence, skip, finish, reopen, delete). It is plain data until the user confirms it in the review, and every rule is checked twice: when the answer is read and again on the current Tasks when it is confirmed.
_Avoid_: AI task, command, Draft

**Change List**:
The Text Changes of one answer, at most 100. It carries the code of the list of Tasks (open, or finished in the last 7 days) that was copied with the prompt. When the code does not match, the short names T1, T2, … are not used and only additions are read.
_Avoid_: Import, batch, Draft

**Training Example**:
What is stored when a Change List is confirmed while sharing is on: the user's words (both sides in a Task Chat), the list they shared, the AI's answer and the confirmed Text Changes. It is used only to train TaskTide's own AI. The review says so before confirming, and sharing can be turned off there or in Settings.
_Avoid_: Log, history, feedback

**Own Classes**:
The section and the weekly lectures, labs and tutorials that the user may enter in the Study Preferences of a syllabus import, so that classes of other sections are left out.
_Avoid_: Schedule, timetable

**Plan View**:
How Plan looks on one device: Clean or Full. Clean has a low picture and shows the dates and AI only while the field is used. Full shows everything all the time and applies without a choice.
_Avoid_: mode, simple view, compact mode

**Look**:
The colors of the whole app, either day or night. By default the clock of the device decides (day from 7:00 to 18:59); it can also follow the light or dark setting of the device, or stay the same all the time. The choice is kept per device, not per account.
_Avoid_: Theme (outside code), dark mode, skin

**Waiting Change**:
A created, changed or deleted Task that is stored on the device and has not reached the server yet. Waiting Changes are stored before anything else in a save, per account, and are sent in order when there is a connection; several for one Task become one.
_Avoid_: Pending sync, queue entry, unsent edit

**Offline Copy**:
The task list of one account as the device last saw it, stored so that the tasks can be seen and changed without a connection. It is best effort: when the browser storage is full the device gives it up to keep the Waiting Changes. It is always read with the Waiting Changes over it, and a copy written while the list was not complete is marked partial and never shown as the whole list.
_Avoid_: Cache, backup, local tasks

**Kept Edit**:
An edit of a Task that the server no longer has, kept on the device so the person can save it as a new task, keep it for later or discard it. The app calls it "Unsynced edit".
_Avoid_: Missing edit, lost edit

**Sign-out Mark**:
A note in the browser that this device signed out of an account. While it is there, no Offline Copy, reminder copy or draft of that account is written; Waiting Changes still are. It goes away when the server accepts a sign-in of that account or a switch to it.
_Avoid_: Logged-out flag, tombstone

**Request Stamp**:
A short-lived note that a sign-out is talking to the server right now, fresh for 10 seconds. It permits nothing; it only keeps a second sign-out, a sign-in, an account switch and a registration for notifications from starting meanwhile.
_Avoid_: Lock, pending sign-out

## Relationships

- A **Wizard Draft** contains the syllabus text, its **Study Preferences**, and the **SyllabusImportDraftResult** if there is one
- A **SyllabusImportDraftResult** is a validated `SyllabusTaskDraft[]` produced by either generation method through the **SyllabusTaskDraft Schema**
- A **SyllabusImportDraftResult** is presented as a list of **Review Items** on the review screen
- A **Review Item** pairs one **SyllabusTaskDraft** (display-only) with one transformed **Task** (editable) and a `deleted` flag
- A **SyllabusTaskDraft** is transformed into a **Task** (including `excludedDates` → `occurrenceOverrides`) when the user confirms import
- A **Prep Task** is a **SyllabusTaskDraft** with `sourceType: "prep"` derived from another Draft + a Study Preference
- A **Consent Gate** is shown before automatic generation only — manual generation uses inline disclosure instead
- A **Recurring Task** has zero or more **Occurrence Overrides**, keyed by date
- A **Task** and a **Reminder** each have exactly one **Note** (possibly empty); editing a Note on a single **Occurrence** is stored as an **Occurrence Override**
- An **Occurrence** is rendered from a **Recurring Task** + a specific date; it is not stored

## Flagged ambiguities

- "Course" was used informally to mean a group of related tasks — resolved: Course is not a domain entity in MVP. Tasks are grouped by a shared title prefix (e.g., `CPSC 110 101 - Lecture`), and One-Time Tasks can be put under a **Parent Item** the user names during an import. That item is an ordinary Task, not a course record.
- "Term summary" was proposed as an AI-generated artifact — resolved: no term summary exists. Course-level info (professor, TA, syllabus link) lives in the `description` of the relevant recurring lecture/lab/tutorial Draft.
- "Study preferences" could mean user profile settings — resolved: Study Preferences are wizard-session scoped only. No backend storage, no User model field.
- "Manual mode" was initially scoped as an API-failure fallback only — resolved: Manual Copy-Paste Generation is a first-class user choice from the start of the wizard. It remains available as a recovery path if automatic generation fails, but is not exclusively a fallback.
- "Note" could be read as a Reminder (sticky note) — resolved: a **Note** is the body text of a Task or Reminder; the Reminder itself is never called a note.
