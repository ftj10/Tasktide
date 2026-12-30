---
status: accepted
---

# Plan items are Tasks with optional fields

The Plan page is a view over the existing Task collection. Everything it needs is stored in optional Task fields (`horizon`, `trackCompletion`, `parentId`, `deadline`), and `date` becomes optional for One-Time Tasks. There is no PlanItem record. We chose this because plan items must reach the calendar, repeat, send notifications and work offline, and Tasks already do all of that.

## Considered Options

- **A separate PlanItem collection:** rejected. The model would be cleaner, but it recreates the split between lists that Plan is meant to remove, and it needs its own sync, retention and calendar code.
- **Building Plan on Reminders:** rejected. Reminders have no date, no recurrence and no offline queue.
- **Collapsible sections inside a Note:** rejected. Text in a Note cannot reach the calendar or come back on a date, and new Note Markup would change how existing Notes render (ADR 0008).

## Consequences

- No database migration. A missing field always means the behavior from before Plan.
- Code that reads Tasks can no longer assume a One-Time Task has a date.
- Clearing a field must send `null`, because `PUT /tasks/:id` merges and an absent field keeps its old value.
- A new Task field must be added to the model, the types, `normalizeTask`, `areTasksEqual` and `pickEditableFields`, or edits lose it silently.
- `horizon` is ignored while a Task has a date, so the date is the only source of truth for where a dated Task appears.
