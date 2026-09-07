# Progress — Task Retention Overhaul

## 2026-09-06

### Planning complete
- Brainstorming session completed — design approved
- PRD posted as GitHub issue #18
- 5 implementation issues created: #19, #20, #21, #22, #23
- Issues #19, #20, #21 triaged to ready-for-agent with agent briefs
- Issues #22, #23 triaged as enhancement + needs-triage (blocked)
- Grill-with-docs: CONTEXT.md updated (frontend + backend), ADR-0007 written
- Planning files written: task_plan.md, findings.md, progress.md

### Phases remaining
- Phase 1A (#19): soft-delete foundation — pending Codex
- Phase 1B (#20): overdue indicator — pending Codex
- Phase 1C (#21): schema cleanup — pending Codex
- Phase 2  (#22): extended retention — pending Codex (blocked by 1A)
- Phase 3  (#23): docs + version bump — pending Codex (blocked by all)

## 2026-09-07

### Phase 1A complete
- Added `deletedAt` storage and user/deletedAt index to the task model.
- Changed task and syllabus-batch deletes to soft-delete by setting `deletedAt`.
- Filtered user task fetches to `deletedAt: null`.
- Added backend behavior coverage for soft-delete response and hidden deleted tasks.
- Verified with `cd backend && node --test tests/server.behavior.test.js`.

### Phase 1B complete
- Added overdue task detection for incomplete one-time tasks before today.
- Added a 30-day lower bound guard to recurring occurrence generation.
- Added an Overdue section and badge to Today for the current day.
- Added bilingual overdue labels.
- Added frontend behavior coverage for overdue task detection and pinned date-sensitive fixtures affected by the new recurrence guard.
- Verified with `cd frontend && npm run test:run && npm run lint`; lint reports one existing warning in `src/components/TaskDialog.tsx`.

### Phase 1C complete
- Added type-specific task payload stripping before create, batch create, and update writes.
- Added behavior coverage for stripped ONCE and RECURRING legacy fields.
- Added `backend/migrations/strip-legacy-task-fields.js` with a `--help` path.
- Marked `Task.done` optional in frontend types; other requested fields were already optional.
- Verified with `cd backend && node --test tests/server.behavior.test.js`.
- Verified migration smoke check with `cd backend && node migrations/strip-legacy-task-fields.js --help`.

### Phase 2 complete
- Extended task retention cleanup to hard-delete expired completed, soft-deleted, forgotten dated, and forgotten undated tasks.
- Renamed the occurrence override pruner to `pruneExpiredOccurrenceOverrides`.
- Changed occurrence override pruning to remove whole expired override entries.
- Added behavior coverage for all Phase 2 retention cases and override pruning rules.
- Verified with `cd backend && node --test tests/task-retention.behavior.test.js`.

### Final validation
- `cd backend && node --test tests/server.behavior.test.js` passed.
- `cd backend && node --test tests/batch-delete.behavior.test.js` passed.
- `cd backend && node --test tests/task-retention.behavior.test.js` passed.
- `cd backend && npm test` passed 129 of 130 tests; remaining failure is `backend/tests/agents-doc.behavior.test.js`, which asserts missing/changed `.claude/skills/tasktide-agent-workflow` documentation outside this implementation scope.
- `cd frontend && npm run test:run && npm run lint && npm run build` passed; lint reports one existing warning in `src/components/TaskDialog.tsx`, and build reports existing large chunk warnings.
- Git commit remains blocked because the sandbox cannot write `.git/index.lock`.
