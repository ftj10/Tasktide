# A failed import is undone by removing what it created

## Status
Accepted on 2027-01-01. Replaces the word "atomically" in ADR 0005; the rest of ADR 0005 stays.

## Context
ADR 0005 says that `POST /tasks/batch` creates all tasks "atomically". The route never did: it saved each task by itself, and a failure in the middle left the earlier tasks behind. A real all-or-nothing write needs a MongoDB transaction, and transactions need a replica set. The hosted database has one, but a simple local MongoDB does not, so imports would stop working for anyone who runs TaskTide on a single database.

## Decision
Imports of one account run one after another on the server. Each waits until every write has ended. If one failed, the import removes the tasks that it newly inserted and that nobody has changed since, for this user only, and answers with the same error as before. Tasks that existed before the import are never removed.

## Consequences
- After a failed import its new tasks are gone, on any MongoDB, with the limits below.
- A second try that arrives while the first is still running waits for it, so the first can never remove what the second saved.
- A new task that was ticked or edited from another device before the import failed stays.
- If the database stored a write but its answer was lost, that one task stays, because the server cannot tell it from a task that existed before. Trying again completes the import, since saving the same task twice is harmless. The same holds if the removal itself fails.
- A task that already existed and is part of the failed import keeps the values the import wrote.
- Nothing of a failed import appears in "Recently deleted".
- The order is kept in the memory of one server process. With several server processes it would need a lock in the database.
- While one write of an import hangs, a second try of the same account waits for it instead of running beside it. The number of waiting imports per account has no limit.

## Alternatives considered
A transaction with `session.withTransaction` would be a true all or nothing, but it fails on a database without a replica set. Using a transaction where it works and the removal elsewhere would mean two ways to test and to reason about, for a failure that is rare.
