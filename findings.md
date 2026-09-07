# Findings — Task Retention Overhaul

## normalizeRecurrence safety
`normalizeRecurrence(task, beginDate)` in `frontend/src/app/tasks.ts`:
- Line 398: `if (task.recurrence) { ... }` — explicit guard
- Fallback path (line 424–428): returns `{ frequency: "NONE", interval: 1, until: null }` when `recurrence` absent
- Stripping `recurrence` from ONCE tasks in DB is safe — frontend derives `type === "ONCE"` correctly via fallback

## Task type discrimination
- DB field `type` holds: `"ONCE"`, `"RECURRING"`, `"PERMANENT"` (legacy weekly), `"TEMPORARY"` (legacy once)
- Frontend `normalizeTask` overwrites `type` at line 37: `recurrence.frequency === "NONE" ? "ONCE" : "RECURRING"`
- Backend `server.js` line 426 checks: `task.type === 'RECURRING' || task.type === 'PERMANENT'`
- ONCE tasks can be safely identified by `type === "ONCE"` in migration script

## Offline sync DELETE replay
- `deleteTask` in `storage.ts` enqueues `{ type: "delete", taskId, baseUpdatedAt }`
- `flushPendingTaskSync` sends `DELETE /tasks/:id` when replaying
- Backend handler change (hard-delete → soft-delete) is fully transparent to the queue
- Edge case: if task already hard-deleted on server (30+ days offline), `serverTasksById` won't have it → queue entry skipped → correct behavior

## GET /tasks filter
- MongoDB `{ deletedAt: null }` matches both documents with `deletedAt: null` AND documents missing the field entirely
- No backfill migration needed for existing documents

## Occurrence override pruner current behavior
- `pruneExpiredOccurrenceCompletions` in `taskRetention.js` (line 37–61):
  - Iterates over `occurrenceOverrides` entries
  - For entries older than cutoff: deletes only `completedAt` from the override object
  - Keeps the entry alive if it has other fields (`deleted: true`, custom title, etc.)
- Fix: remove entire entry when date key is older than cutoff, regardless of remaining fields

## Legacy fields in existing DB documents
- Example ONCE task from production DB: has `beginDate`, `date`, `endDate`, `recurrence: Object(3)`, `occurrenceOverrides: Object(empty)`
- `recurrence` on ONCE task likely `{ frequency: "NONE", interval: 1, until: null }`

## Test infrastructure
- Backend tests: `node --test tests/**/*.test.js` — Node built-in runner
- Backend test pattern: dependency injection via `taskModel` parameter — mock model passed in
- `task-retention.behavior.test.js` already uses this pattern (see `cleanupTaskRetention({ taskModel, now })`)
- Frontend tests: Vitest, `*.behavior.test.ts` for features
- Prior art: `frontend/src/app/` functions tested in isolation

## i18n pattern
- All UI strings in `frontend/src/i18n.ts`
- Must add both `en` and `zh` keys for any new UI text
