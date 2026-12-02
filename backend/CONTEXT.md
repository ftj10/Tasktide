# Backend Context

The backend is a single-file Express + MongoDB API. It owns auth, task persistence, reminders, push notifications, and the syllabus AI endpoint — which receives extracted text from the browser, calls the configured AI provider, and returns SyllabusTaskDraft items.

## Language

**Task**:
A MongoDB document representing a user's planner item. The authoritative persisted form of what the frontend calls a Task.
_Avoid_: Todo, record, event

**User**:
An authenticated account. Tasks, Reminders, and HelpQuestions all belong to a User via `userId`.
_Avoid_: Account, member, student

**Reminder**:
A standalone sticky-note-style item with urgency. Not date-scheduled, not recurring. Has a title and a **Note** (`content`).
_Avoid_: Notification, alert, note (a Reminder *has* a Note; it is not one)

**Note**:
The free-text body of a Task (`description`) or a Reminder (`content`). Stored as a plain string that may contain Note Markup; the backend never renders it, and strips markers wherever it builds user-facing text (push notification payloads).
_Avoid_: Description (outside code), content, details

**Syllabus AI Endpoint**:
`POST /syllabus/generate-drafts` — receives extracted syllabus text and study preferences, calls the configured AI provider, and returns a `SyllabusTaskDraft[]`. The raw file never reaches this endpoint.
_Avoid_: Upload endpoint, parse endpoint

**Batch Import Endpoint**:
`POST /tasks/batch` — accepts a validated array of `Task` objects and creates all atomically. If any task fails validation or the write fails, no tasks are saved.
_Avoid_: Bulk insert, multi-create

**Soft-Delete**:
The action of setting `deletedAt` on a Task document rather than removing it. The `DELETE /tasks/:id` endpoint performs a soft-delete. Soft-deleted tasks are excluded from all `GET /tasks` responses. Hard-deletion happens automatically via the retention scheduler after 30 days.
_Avoid_: Logical delete, mark-as-deleted

**Task Completion**:
The user explicitly marking a One-Time Task as done, recorded as `completedAt`. Distinct from deletion — a completed task was intentionally finished; a soft-deleted task was intentionally removed. Both trigger the same 30-day retention countdown before permanent removal.
_Avoid_: Done, finished, closed

**Forgotten Task**:
A One-Time Task with no `completedAt` and no `deletedAt` whose `date` (or `createdAt` if undated) is more than 30 days in the past. Hard-deleted by the retention scheduler. These tasks were never explicitly resolved by the user.
_Avoid_: Abandoned task, stale task

**Task Retention Scheduler**:
A background process running every 6 hours that permanently hard-deletes tasks past the 30-day retention window. Covers four cases: completed tasks (`completedAt < cutoff`), soft-deleted tasks (`deletedAt < cutoff`), forgotten tasks with a due date (`date < cutoff`, no completion, no deletion), and forgotten undated tasks (`createdAt < cutoff`, no completion, no deletion).
_Avoid_: Cleanup job, pruner (use "pruner" only for the occurrence override sub-routine)

## Flagged ambiguities

- "Upload" in the syllabus feature does not mean the backend stores files — resolved: raw syllabus files are parsed client-side. The backend has no file storage role in MVP.
