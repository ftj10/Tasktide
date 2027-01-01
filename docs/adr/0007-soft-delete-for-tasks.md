# Soft-delete for task deletion

`DELETE /tasks/:id` sets `deletedAt` instead of removing the document.

## Context

Users occasionally delete tasks by accident. The previous hard-delete gave no recovery window. Three options were considered:

1. **Hard-delete** (status quo) — instant, unrecoverable, minimal storage cost.
2. **Soft-delete on the Task document** — set `deletedAt`, filter from GET responses, hard-delete via retention scheduler after 30 days.
3. **Tombstone collection** — move the document to a separate `DeletedTask` collection on delete.

The offline sync queue sends `DELETE /tasks/:id` regardless of connectivity. Changing the backend handler (option 2) requires zero changes to the queue format or the frontend delete flow. Option 3 would require a separate endpoint or a second collection with its own indexes and query paths.

## Decision

Option 2: soft-delete via `deletedAt` field on the Task document.

- `DELETE /tasks/:id` and `DELETE /tasks/batch/:batchId` set `deletedAt = now` and return 200 with the updated document.
- `GET /tasks` filters with `{ deletedAt: null }`. MongoDB treats a missing field and explicit null as equivalent in equality queries — no document backfill needed.
- The offline sync queue is unchanged. The handler change is transparent to all callers.
- The 30-day hard-delete is handled by the existing Task Retention Scheduler.

## Consequences

- `DELETE /tasks/:id` now returns HTTP 200 with a body instead of 204. Callers that ignore the response body are unaffected.
- A `deletedAt` compound index `{ userId, deletedAt }` is added to the Task collection.
- Recovery from accidental deletion requires direct database access — there is no UI recovery flow.

## Addition (2026-12-25): Undo and later restoring

- Every deletion has a `deletionId`, shared by all tasks removed in one action. The app sends it as `?deletion=`; without one the server makes it. Deleting a deleted task again changes nothing, so the 30 days cannot be extended by accident.
- `POST /tasks` and `POST /tasks/batch` bring a deleted task back as the new version, but only if the new version is newer than the deletion, or if the request names the deletion (`?undo=`, or `undo` in the body of the batch). Otherwise nothing is written and the answer has `stored: false`. `PUT` still never brings a task back.
- This relies on the unique index on `{ userId, id }`: the save looks for a task that is not deleted and tries to insert when there is none. A duplicate key means that a deleted copy exists.
- Undo in the app saves the task again through the normal queue. It needs no request of its own and works offline. The queue format changed: a waiting deletion keeps the change it replaced and sends it first.
- `POST /tasks/restore` brings back tasks deleted less than 60 minutes ago, by `id` or by `deletionId`. `POST /admin/restore` does the same for any user and for 30 days. Both clear `deletedAt` and `deletionId`, set `restoredAt` and `updatedAt` to now and `restoredBy` to the username of the person who restored it. The time limit is part of the database update itself, so nothing can slip in between a check and the write.
- The admin routes read the account from the database on every request. The role in the login token is not used, so an account whose role was changed is refused at once. The long-lived tokens for switching accounts are not accepted as a login.
- Refusals the user can meet in normal use are 410 (too late) and 404 (nothing to restore), because the app treats 401 and 403 as a lost login.
- Both cleanups use one filter: a deleted task is kept for 30 days after deletion whatever its completion date, and a restored one for 30 days after restoring, also when it was deleted and brought back since.
- This replaces two statements above: the deletion answer is now a short message without the task, and there is a recovery flow in the app.

## Addition (2026-12-31) — Automatic cleanup

[ADR 0012](0012-automatic-task-cleanup.md) extends owner recovery to 30 days only for automatic removals. An offline PUT or POST can revive such a task. Manual deletion keeps its existing rules.
