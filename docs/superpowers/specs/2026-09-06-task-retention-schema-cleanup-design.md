# Task Retention & Schema Cleanup — Design Spec
**Date:** 2026-09-06
**Status:** Approved

---

## Problem

1. **Forgotten tasks never leave the DB.** Uncompleted one-time tasks with a past due date, and tasks created without a due date, accumulate in the database forever. Only explicitly completed tasks are pruned.
2. **Delete is instant and unrecoverable.** There is no recovery window — if a user accidentally deletes a task, it is gone immediately.
3. **Recurring occurrence overrides accumulate.** The pruner strips only `completedAt` from old entries, leaving `deleted: true` and other field overrides in the map indefinitely.
4. **ONCE and RECURRING task documents carry fields that don't apply to them.** This wastes storage and creates confusion (e.g. a ONCE task with a `recurrence` object, a RECURRING task with a `date` field).

---

## Goals

- Only tasks from the last 30 days stay in the database.
- Deleted tasks have a 30-day recovery window via manual DB inspection before hard-delete.
- Recurring occurrence overrides are fully pruned for dates older than 30 days.
- Task documents only carry fields relevant to their type.

---

## Non-Goals

- UI recovery flow (undo delete button, trash bin page). Recovery is manual via DB only.
- Changing the 30-day retention window to be configurable per user.

---

## Data Model

### New field: `deletedAt`

```js
deletedAt: { type: Date, default: null }
```

Added to `backend/models/Task.js`. Indexed together with `userId`:

```js
taskSchema.index({ userId: 1, deletedAt: 1 });
```

No other schema field additions. The schema cleanup (Part B) removes fields by stopping writes and running a migration — no Mongoose `required` changes needed since the fields are already optional.

---

## Backend — Retention Rules

All rules run in `taskRetention.js` on the existing 6-hour schedule. Cutoff = `now - 30 days`.

### Hard-delete conditions (any one triggers deletion)

| Rule | MongoDB condition |
|---|---|
| Completed | `completedAt: { $lt: cutoff }` |
| Soft-deleted | `deletedAt: { $lt: cutoff }` |
| Forgotten with due date | `date: { $lt: cutoffYmd }`, `completedAt: null`, `deletedAt: null` |
| Forgotten without due date | `date` missing, `createdAt: { $lt: cutoff }`, `completedAt: null`, `deletedAt: null` |

The four conditions can be expressed as a single `$or` query for efficiency.

### Recurring occurrence override pruner fix

**Current behaviour:** strips only `completedAt` from override entries older than 30 days, leaving the entry if other fields remain.

**New behaviour:** remove the **entire override entry** when its date key (YYYY-MM-DD) represents a date older than 30 days, regardless of which fields it contains.

This covers: completed occurrences, deleted occurrences (`deleted: true`), and occurrences with custom edits (title, time, location overrides).

---

## Backend — Endpoints

### `DELETE /tasks/:id`
**Before:** `Task.findOneAndDelete({ id, userId })`
**After:** `Task.findOneAndUpdate({ id, userId }, { $set: { deletedAt: now } })`
Returns 200 with the updated task document.

### `DELETE /tasks/batch/:batchId`
**Before:** `Task.deleteMany({ syllabusImportBatchId, userId })`
**After:** `Task.updateMany({ syllabusImportBatchId, userId }, { $set: { deletedAt: now } })`

### `GET /tasks`
Add `deletedAt: null` to all query filters. Soft-deleted tasks are invisible to the frontend.

### Offline sync — no changes needed
The offline queue stores `{ type: "delete", taskId }` and replays as `DELETE /tasks/:id`. The backend handler change is transparent — the queue format is unchanged.

---

## Frontend

### Soft-deleted tasks
The backend excludes them from GET responses. No frontend filter required.

### Overdue indicator (TodayPage)
ONCE tasks where `date < today` and `completedAt = null` are pinned to the current day's list with a visible "overdue" badge. They do **not** appear on WeekPage or MonthPage for their original past dates.

### Recurring occurrences > 30 days old
Do not generate virtual occurrences for date keys older than 30 days. The server-side pruner will have already removed those override entries; this guard prevents the frontend from rendering stale virtual occurrences from old recurrence patterns.

---

## Schema Cleanup — Migration

### Fields to stop writing

| Task type | Fields to stop writing |
|---|---|
| ONCE | `beginDate`, `endDate`, `weekday`, `recurrence`, `occurrenceOverrides`, `done` |
| RECURRING | `date`, `weekday`, `done` |

Backend create/update routes are updated to not write these fields going forward.

### Migration script: `backend/migrations/strip-legacy-task-fields.js`

Run once manually (not on server start). Operations:

**ONCE tasks:**
```js
// $unset legacy fields unconditionally
$unset: { beginDate, endDate, weekday, recurrence, done }

// $unset occurrenceOverrides only if empty (data-integrity guard)
// Check: occurrenceOverrides is null, undefined, or an empty object/Map
```

**RECURRING tasks:**
```js
$unset: { date, weekday, done }
```

### Frontend transition
`tasks.ts` already reads with fallbacks (`beginDate ?? date`, etc.). No frontend changes required for schema cleanup — existing fallbacks handle old documents during and after migration.

`types.ts` marks removed fields as optional (they already are in practice). No field deletions yet — remove in a future cleanup pass once confirmed the migration is complete.

---

## Testing

- `taskRetention.test.js`: add cases for forgotten-with-date, forgotten-without-date, soft-deleted, and the full-entry override pruner.
- `server.test.js` (or equivalent): verify DELETE endpoint returns 200 and sets `deletedAt`; verify GET does not return soft-deleted tasks.
- Frontend: unit tests for the overdue-pinning logic in TodayPage and the 30-day occurrence guard.

---

## Implementation Subtasks

| # | Scope | Description |
|---|---|---|
| 1 | Backend | Add `deletedAt` to Task model + index. Update GET filter. Change DELETE endpoints to soft-delete. |
| 2 | Backend | Extend retention cleanup: forgotten tasks + soft-deleted. Fix occurrence override pruner. |
| 3 | Backend | Migration script `strip-legacy-task-fields.js`. Update create/update routes to not write legacy fields. |
| 4 | Frontend | Overdue indicator on TodayPage. Recurring 30-day occurrence guard. |
| 5 | Frontend | `types.ts` marks legacy fields optional. Verify no unguarded reads. |
| 6 | All | Tests, RELEASENOTES.md, releaseNotes.ts, helpCenter.ts, DEVLOG.md, README.md, version bump. |
