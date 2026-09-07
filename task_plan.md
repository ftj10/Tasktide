# Task Retention Overhaul — Implementation Plan
**Version target:** 2.13.0 (minor — new feature)
**Design spec:** docs/superpowers/specs/2026-09-06-task-retention-schema-cleanup-design.md
**Parent issue:** #18

## Goal
Implement a 30-day rolling retention window, soft-delete, overdue task indicator, and schema cleanup for the TaskTide task system.

## Phases (dependency order)

| Phase | Issue | Status | Scope |
|---|---|---|---|
| Phase 1A | #19 | complete | Backend: soft-delete foundation (model + endpoints + GET filter) |
| Phase 1B | #20 | complete | Frontend: overdue indicator on TodayPage + recurring 30-day guard |
| Phase 1C | #21 | complete | Backend: schema cleanup — stop writing legacy fields + migration script |
| Phase 2  | #22 | complete | Backend: extended retention rules + full occurrence pruner fix |
| Phase 3  | #23 | pending | Docs, release notes, version bump |

Phases 1A, 1B, 1C are independent and can be implemented in any order.
Phase 2 is blocked by Phase 1A (needs deletedAt on model).
Phase 3 is blocked by all prior phases.

## Phase 1A — Soft-delete foundation (Issue #19)

### Files to change
- `backend/models/Task.js` — add `deletedAt: { type: Date, default: null }` + index `{ userId: 1, deletedAt: 1 }`
- `backend/server.js` — three changes:
  1. `DELETE /tasks/:id` → `findOneAndUpdate({ id, userId }, { $set: { deletedAt: now } })`, return 200 with updated doc
  2. `DELETE /tasks/batch/:batchId` → `updateMany({ syllabusImportBatchId, userId }, { $set: { deletedAt: now } })`
  3. `GET /tasks` query → add `deletedAt: null` to filter
- `backend/tests/server.behavior.test.js` — add tests: DELETE sets deletedAt + returns 200; subsequent GET excludes soft-deleted task; GET returns non-deleted tasks normally

### Key facts
- MongoDB treats missing `deletedAt` field and explicit `null` as equivalent in `{ deletedAt: null }` equality query — no document backfill needed
- DELETE response changes: 204 (no body) → 200 with `{ task: <updated doc> }`. Callers ignoring body are unaffected.
- Offline sync queue unchanged — sends DELETE /tasks/:id; handler change is transparent

## Phase 1B — Overdue indicator + recurring guard (Issue #20)

### Files to change
- `frontend/src/app/tasks.ts` — add exported `getOverdueTasks(tasks: Task[], today: string): Task[]` pure function; add 30-day past-occurrence guard in the occurrence generator
- `frontend/src/pages/TodayPage.tsx` — consume `getOverdueTasks`, render overdue tasks with badge, exclude them from normal today list to avoid double-render
- `frontend/src/i18n.ts` — add `en` + `zh` string for overdue badge label
- `frontend/src/app/tasks.behavior.test.ts` (new or existing) — unit tests for `getOverdueTasks`: overdue, completed past, future, due today

### Key facts
- `getOverdueTasks`: ONCE tasks where `date < today` AND `completedAt === null`
- Overdue tasks must NOT appear on WeekPage/MonthPage under their original past date
- Recurring occurrence guard: skip generating occurrences for dates > 30 days before today
- Pure function = independently testable without rendering

## Phase 1C — Schema cleanup + migration (Issue #21)

### Files to change
- `backend/server.js` — task create (`POST /tasks`) and update (`PUT /tasks/:id`) routes: strip legacy fields before writing
  - ONCE tasks: do not write `beginDate`, `endDate`, `weekday`, `recurrence`, `occurrenceOverrides`, `done`
  - RECURRING tasks: do not write `date`, `weekday`, `done`
- `backend/migrations/strip-legacy-task-fields.js` — new standalone script:
  - ONCE: `$unset { beginDate, endDate, weekday, recurrence, done }`; `$unset occurrenceOverrides` only if map is empty (safety guard)
  - RECURRING: `$unset { date, weekday, done }`
  - Runs with `node backend/migrations/strip-legacy-task-fields.js`
- `frontend/src/types.ts` — mark removed fields as optional (do not delete yet)

### Key facts
- `normalizeRecurrence` guards against missing `recurrence`: `if (task.recurrence) { ... }` then falls back to `{ frequency: "NONE" }` — safe to strip
- Frontend already uses `beginDate ?? date` and similar fallback chains — existing docs load correctly after migration
- Migration does NOT run on server start — manual only

## Phase 2 — Extended retention + pruner fix (Issue #22)

### Files to change
- `backend/taskRetention.js`:
  1. Extend `cleanupTaskRetention` — new `$or` conditions alongside existing `completedAt < cutoff`:
     - `{ deletedAt: { $lt: cutoff } }` — soft-deleted tasks
     - `{ date: { $lt: cutoffYmd }, completedAt: null, deletedAt: null }` — forgotten with due date
     - `{ date: { $exists: false }, createdAt: { $lt: cutoff }, completedAt: null, deletedAt: null }` — forgotten undated
  2. Fix `pruneExpiredOccurrenceCompletions` → rename to `pruneExpiredOccurrenceOverrides` and remove entire entry when date key > 30 days old (currently only strips `completedAt`)
- `backend/tests/task-retention.behavior.test.js` — add test cases:
  - Soft-deleted task hard-deleted after cutoff
  - Forgotten task with due date hard-deleted after cutoff
  - Forgotten undated task hard-deleted after cutoff
  - Non-expired task NOT deleted
  - Occurrence override entry fully removed (not just completedAt) when date key > 30 days

### Key facts
- cutoffYmd for date comparison must be a YYYY-MM-DD string to compare against task `date` field (stored as string)
- Existing `completedAt < cutoff` rule stays — do not remove it, fold into the `$or`
- Function rename: `pruneExpiredOccurrenceCompletions` → `pruneExpiredOccurrenceOverrides` (exported name change — update all callers and tests)

## Phase 3 — Docs + version bump (Issue #23)

### Files to change
- `RELEASENOTES.md` — new v2.13.0 entry
- `frontend/src/app/releaseNotes.ts` — prepend bilingual entry
- `frontend/src/app/helpCenter.ts` — update "How To Use" + add Q&A entry for auto-cleanup and overdue badge
- `DEVLOG.md` — record all technical changes
- `README.md` — update feature summary if needed
- `frontend/package.json` + `backend/package.json` — version bump to 2.13.0

## Errors Encountered
| Error | Attempt | Resolution |
|---|---|---|
| Git commit failed: `.git/index.lock` operation not permitted | Phase 1A commit | Sandbox allows reading `.git` but not writing it; continuing implementation with phase changes uncommitted |
| `cd backend && npm test` fails one AGENTS workflow documentation assertion | Final validation | Retention-related backend tests pass; left workflow documentation unchanged because Phase 3/docs work is reserved for human review |

## Required Every Phase
- All new UI strings via `frontend/src/i18n.ts` with `en` and `zh` entries
- Do not read or modify `backend/.env`
- Run `cd frontend && npm run lint` and `npm run test:run` after frontend changes
- Run `cd backend && node --test tests/**/*.test.js` after backend changes
