# Automatic cleanup of unfinished tasks

## Status
Accepted 2026-12-31. Extends ADR 0007.

## Context
An old one-time task used to stay forever. A time limit alone would remove tasks while someone was away, running an old app or working offline.

## Decision
The account can turn cleanup off. The server waits until 60 days after the latest scheduled date, end, deadline or edit. Only open, dated ONCE tasks that require a tick qualify. An open step protects its parent.

A compatible task-list request gets the proposed last safe date and a receipt token. The app acknowledges after caching the list. A failed delivery cannot authorize removal. Edits clear the warning. Changing the preference invalidates the previous set of warnings. The background job checks again and waits until the displayed date has ended everywhere, at least 90 days from the task and 30 days from notice.

Automatic removals use the existing deletion fields and a server-only mark. Owners can restore for 30 days. Offline updates can restore these records, including edits made before removal. After permanent removal a missing update stays on the device for that account until explicitly discarded or saved as a separate task.

## Consequences
No backfill. Older clients cannot start warnings. An acknowledged warning means a device received the list. It does not prove the person opened Plan. The server retains no permanent deletion log.

## Alternatives considered
Immediate deletion would lose edits. Automatically recreating every missing task would reverse intentional deletions. A separate archive would duplicate existing recovery and expiry logic.
