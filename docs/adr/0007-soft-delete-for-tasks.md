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
