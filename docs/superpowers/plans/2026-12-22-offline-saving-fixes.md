# Offline Saving: Fix Plan

Date: 2026-12-22
Status: Approved (Tommy, 2026-12-23) and built as the first step of Phase 1.
Type: Bug fixes. No version of their own; they ship with the Plan page as 2.16.0.

## Offline edits are lost

**Cause (reproduced).** The app stores its own `updatedAt` for a task, but the server saves a slightly later one (`timestamps: true` in `Task.js`). On reconnect, `assertPendingTaskSyncHasNoConflict` in `frontend/src/app/storage.ts` treats any difference as a change from another device and drops the edit. This happens with a single device if the page was not reloaded after the previous save.

**Rule.** The latest edit wins, for the whole task. No merging, no message. A deleted task stays deleted.

**Changes**
1. `storage.ts`: skip a queued edit only if the server's `updatedAt` is later than the time of that edit.
2. `storage.ts`: record the time on queued deletes, so they follow the same rule. Entries queued by an older version have no time and are sent.
3. `App.tsx`: reload tasks when the user returns to the app, after waiting for saves in progress so they are not overwritten.
4. `frontend/tests/offline-storage.behavior.test.ts:98` tests the old rule ("server wins") with an offline edit that is later than the server's. Under the new rule that edit must be sent, so this expectation changes on purpose. Add the opposite case: a later server change is kept.
5. `server.js`: `PUT /tasks/:id` must not match a deleted task. Today an edit from an old copy sends `deletedAt: null` and brings the task back (reproduced). It should answer 404.
6. `storage.ts`: a queued change the server refuses (400 or 404) is removed, so it cannot block the ones behind it.

**Known limits**
- Two devices online with one showing an old copy: the last save still replaces the whole task.
- The rule compares device time with server time, so a device whose clock runs behind can still lose an edit made shortly after another save.

**Acceptance checks**

| # | Action | Expected |
|---|---|---|
| 1 | Add a task online, go offline without reloading, edit it, reconnect | The edit is kept |
| 2 | Edit offline, then edit the same task later on another device, reconnect | The other device's version is kept |
| 3 | Edit on another device, then edit offline later, reconnect | The offline edit is kept |
| 4 | Delete offline after an earlier edit elsewhere, reconnect | The task is deleted |
| 5 | Edit a task that was deleted elsewhere, online and offline | The task stays deleted and the rest of the queue still syncs |
| 6 | Change a task on device A, return to the app on device B | B shows the change without a reload |
| 7 | Return to the app while a save is in progress | The save is not lost |

### Added on 2026-12-23, after review

- Saved tasks and queued changes belong to the account that made them. They are never sent, shown or dropped under another account. They wait until that account signs in again on the same browser.
- Changes still waiting to be sent when the user logs out, or made after the login expired, are kept the same way.
- A task load that started before logging out never reaches the next account's screen or saved copy.
- Saving an open edit dialog for a task that was deleted on another device keeps it deleted and tells the user. A task write can neither restore nor delete a task.
- The server's cleanup does not count as an edit.
- This device's own earlier save never makes its later edit look outdated.
- The server keeps the time the user made the edit, so all comparisons use the time of the edit and not the time it arrived.
- All of this also applies when switching accounts in Settings, and when another window signs in to a different account.
- Data left by an older version after a logout is used only if it provably belongs to the account that signs in.
- An expired login never shows an empty list, also when the app is just starting.
- One change that the server cannot save never blocks the others.
- Tasks imported during a reload appear without another reload.
- A queued delete for a task that is already gone counts as done and does not block the queue.

## Build and review

- Codex wrote the first version, tests first. Claude wrote the fix rounds and separate agents reviewed them.
- Claude: all tests, lint, build, the checks above, and the app in Chrome.
- Reviews: `diff-reviewer`, plus a security review.
- Docs: release notes and Help Center (en and zh), README, DEVLOG.
