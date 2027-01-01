# Backend Context

The backend is a single-file Express + MongoDB API. It owns auth, task persistence, reminders, push notifications, and the **Ask Endpoint**, which asks Claude with the User's own key.

## Language

**Task**:
A MongoDB document representing a user's planner item. The authoritative persisted form of what the frontend calls a Task.
_Avoid_: Todo, record, event

**User**:
An authenticated account. Tasks, Reminders, and HelpQuestions all belong to a User via `userId`.
_Avoid_: Account, member, student

**Reminder**:
A standalone sticky-note-style item with urgency. Not date-scheduled, not recurring. Has a title and a **Note** (`content`). Saved as a whole: the version with the later `updatedAt` stays, whichever arrives first, and an edit time in the future counts as now.
_Avoid_: Notification, alert, note (a Reminder *has* a Note; it is not one)

**Note**:
The free-text body of a Task (`description`) or a Reminder (`content`). Stored as a plain string that may contain Note Markup; the backend never renders it, and strips markers wherever it builds user-facing text (push notification payloads).
_Avoid_: Description (outside code), content, details

**Ask Endpoint**:
`POST /ai/ask` — sends a syllabus prompt or alternating user and assistant messages to Claude with the User's own key and returns the answer or a short reason. It serves "Add or change with AI" and the syllabus import, knows nothing about either, and stores neither text nor answer.
_Avoid_: Syllabus endpoint, AI proxy

**Batch Import Endpoint**:
`POST /tasks/batch` — accepts an array of `Task` objects and saves them all, or none when one of them is not valid. A task that was deleted later than its own edit time is left out, and the answer then has `stored: false`. A database failure in the middle can still leave a part saved.
_Avoid_: Bulk insert, multi-create

**Soft-Delete**:
The action of setting `deletedAt` on a Task document rather than removing it. The `DELETE /tasks/:id` endpoint performs a soft-delete. Soft-deleted tasks are excluded from all `GET /tasks` responses. All tasks removed in one action share a `deletionId`. Deleting again changes nothing. For manual deletions, saving the task as new brings it back only when that version is newer than the deletion or names it (Undo). `POST /tasks/restore` brings it back unchanged within an hour, and an admin can do so for 30 days; `restoredAt` and `restoredBy` record when and by whom. Hard-deletion happens automatically after 30 days.
_Avoid_: Logical delete, mark-as-deleted

**Task Completion**:
The user explicitly marking a One-Time Task as done, recorded as `completedAt`. Distinct from deletion — a completed task was intentionally finished; a soft-deleted task was removed manually or by Automatic Cleanup. Each has a 30-day retention countdown before permanent removal; for a completed task that is deleted, only the deletion counts.
_Avoid_: Done, finished, closed

**Task Retention Scheduler**:
A background process that runs every 6 hours. It permanently removes Tasks deleted more than 30 days ago, and Tasks completed more than 30 days ago unless they were restored since, and prunes per-date occurrence records older than 30 days. One-Time Tasks without a checkbox are removed 30 days after their last day. Automatic Cleanup can soft-delete a dated unfinished One-Time Task with no open Steps after 90 days and at least 30 days of acknowledged warning. It is enabled per account by default. Owners can restore automatic removals for 30 days, and a pending edit can revive them.
_Avoid_: Cleanup job, pruner (use "pruner" only for the occurrence override sub-routine)

**Training Example**:
One confirmed set of changes from "Add or change with AI", stored by `POST /training-examples` as text for training TaskTide's own AI. Belongs to one User, who can delete all of their own with `DELETE /training-examples`. No endpoint returns them. Stored only while the User's `shareTraining` is not `false`, and at most 50 in 24 hours.
_Avoid_: Log, telemetry, analytics

**Stored API Key**:
The Claude API key of one User, encrypted in a collection of its own (`AiKey`). Only the server uses it; the app sees the company, the last four characters and the date. Each saved key has a random `revision`, so a window can only act on the key it shows (ADR 0010).
_Avoid_: Token, password, shared key

## Flagged ambiguities

- "Upload" in the syllabus feature does not mean the backend stores files — resolved: raw syllabus files are parsed client-side. The backend has no file storage role in MVP.
