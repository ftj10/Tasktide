# Development Log

## Version 2.19.2: Release
Update Date: 2027-01-02

- Both packages, the README, the public notes and the in-app history name 2.19.2. A patch: only fixes, and one is serious, because an account's tasks stayed readable in the browser after Logout.
- The backend and the frontend can go online in any order: the new `Cache-Control: no-store` header of the server and the sign-out in the browser do not depend on each other. No database migration is required.

## Version 2.19.2: Signing out clears the account's tasks from the browser
Update Date: 2027-01-02

Built in two steps: the tab where Logout is pressed, then the other tabs and the next start. The decision is in `docs/adr/0015-signing-out-clears-the-browser.md`.

- Logout used to remove only the stored profile and show the sign-in page at once, with `POST /logout` sent in the background. The account's task copy, reminders, AI drafts and waiting changes stayed readable in the browser. Now `signOut` in `storage.ts` runs a sequence and removes them, and no data of the account is removed before the server has answered 200 (the push subscription is ended and the request stamp written just before the request). A sign-out that is interrupted did not happen; there is no stored "signing out" state to finish later.
- The sequence (`handleLogout` in `App.tsx` calls it): without a connection nothing starts and a line under the button says so. Then what waits is sent, for at most 5 seconds, with a send that removes only what the server accepted (`protect` in `sendTaskQueue`, `drainTaskQueue`, `sendTaskWrite` and `flushReminders`: a refused change, a 404 that would become a kept edit and a reminder that could not be stored stay waiting; the usual send is unchanged for every other caller). Sending is paused. What exists only on this device is counted from the stored strings themselves: waiting task and reminder changes, reminders held in memory or given up by a send, kept edits, an unfinished syllabus import. If there is any, the person is asked; "Stay signed in" has the focus and changes nothing. After "Sign out anyway" the values are read again, and a different result asks again. Then the page is blocked with "Signing out…", the push subscription is removed (server first, then the browser, 3 seconds for the whole step), and `POST /logout` is sent with a limit of 8 seconds. The yes is the status 200, before the body.
- The clearing is one synchronous step on that yes: task copy and marker, reminder copy, AI drafts and chat; then the four values the person agreed to lose, each only if it is still exactly the string the question was counted from (a list another tab changed meanwhile stays whole); the account's entry in the saved accounts with its switch token; the stored profile. The sign-out mark is written before all of this (see below). Only exact keys of this account are removed, never by a prefix search. Then the page reloads.
- Two small keys. `tasktide_signed_out:<account>` is the sign-out mark: while it exists, the task copy (also `showLegacyCache`), the reminder copy, the AI draft and the unfinished import are not written for that account, and no refusal is reported for them; waiting changes are still written. `setAuth` removes it when the server has accepted a sign-in or a switch, before the profile is stored. `tasktide_signing_out` is the request stamp, with a time and the id of the sign-out that wrote it: fresh for 10 seconds, removed only by its writer. While one is fresh, this tab starts no second sign-out, and `syncPushSubscription` registers nothing and tries once more when the stamp is gone.
- `disablePushNotifications("logout")` is awaitable now. The sign-out waits for it for at most 3 seconds; the removal in the browser may end later and stays in the queue of `pushNotifications.ts`, so a registration after a failed sign-out comes after it. After a failed sign-out the app registers for notifications again with a call of its own (`restorePushSubscription`, which tells Settings > Notifications the result; the registrations the app starts at its start and on a focus change that page only while it shows `checking`, so an error shown there stays); before, only a focus did. A registration that is only postponed answers `checking`, not `off`.
- From the press until its end, a sign-out holds the same lock as an account switch and a password change (`beginAccountChange("logout")`), so none of the three can run beside another. After "Stay signed in" or a failure, a usual send runs as soon as a protected send that is still going has ended; a refused or skipped change is then treated as after a normal edit (message, tasks read again). A sign-out that still waits (before the page is blocked) ends without doing anything when the sign-in page is opened or the page changes to another account (`cancelWaitingSignOut`); from the block on it follows the server's answer.
- Whatever is thrown after the press, the page becomes usable again. A stored list that cannot be read counts as nothing waiting and is removed with the copies; a list with a row the send cannot read is counted as it is and asked about. After the server's yes every part of the clearing runs even if another part throws (`clearSignedOutAccount`). A request stamp with a time in the future is not fresh.
- Server: every answer now carries `Cache-Control: no-store` (the first middleware in `backend/server.js`, before CORS, so preflight answers have it too), so the browser keeps no answer with tasks, reminders or the profile in its network cache, where it could be read after a sign-out. Answers a browser stored before this version stay until it drops them. Decided against: clearing with `Clear-Site-Data`, which would also remove the stored look and settings.
- No yes from the server (an error status, no answer in 8 seconds, a send that is not at rest after 5): the request is stopped, the stamp removed, sending resumed, and the line `settings.account.signOutNeedsConnection` shows. Nothing was removed.
- Kept on purpose: look, language, text size, views, the first-visit marks, the notification choice and everything of other saved accounts. An expired session, a switch to another account and a changed password clear nothing.
- Settings: a note under the Logout button says what signing out removes (`settings.account.signOutNote`). New texts under `signOut.*`, with their Chinese versions stored.
- Tests: `sign-out.behavior.test.tsx` (117 tests), new cases in `account-isolation.behavior.test.tsx` and `login-page.behavior.test.tsx`, and one backend test for the cache header in `session.behavior.test.js`. 23 existing tests that signed out as a way to change the account now wait for the reload, or clear only the test's own profile; what each one protects is unchanged.
- Other tabs and later starts follow the mark (`storage.ts`). `onAccountChangedElsewhere` reloads a tab of that account when the mark appears (the `storage` event), and checks again at every focus and when the tab becomes visible, for tabs that slept; a tab that waits to switch accounts reloads too and the switch is dropped. Before the reload no "signed out" line shows and Settings stores no draft for recovery. `loadSession` removes, at every start, the task copy with its marker, the reminder copy and the AI drafts of each account that has a mark (`clearAccountCopies`; the marks are listed by their own prefix, then only exact keys of each account are removed); waiting changes, kept edits, an unfinished import and the saved-accounts entry are never removed there. A start whose stored profile names a marked account asks the server with a limit of 8 seconds: the same account answers, the mark goes and the planner opens; anything else, also no connection, removes the profile and shows the sign-in page.
- The mark is written before anything is removed (`clearSignedOutAccount`), again after the copies are removed if the storage had no room for it, and at the end as the last try. Written last, as first built, another tab received the removal of the profile about 10 ms before the mark existed (measured in Chrome, 5 of 5), treated it as an expired session and could keep the text of an open import window. A start with a marked profile reads the mark again after its wait, so a sign-in another tab finished meanwhile is not undone; after a late 401 it asks the server again.
- Signing in and switching accounts wait while a fresh request stamp exists (`LoginPage.tsx`, `SettingsPage.tsx`, with `stampRemaining` and `waitForOtherLogout`), at most 10 seconds from its last writing. This replaces `waitForLogout`, which is gone: it only saw a sign-out of the same tab.
- Limits: signing out needs a connection. Other saved accounts stay open on the device with their data, so leaving a shared computer means signing out of each one. A page closed while "Signing out…" shows leaves the person signed in with nothing removed. The session stays valid on the server until it expires, as before; the browser no longer has it.

## Version 2.19.2: Saving and reading with a full browser storage
Update Date: 2027-01-01

- A save writes its waiting changes first. `handleSetTasks` in `App.tsx` works out the created, changed and deleted tasks of one action and gives them to `enqueueTaskChanges` in `storage.ts`, which merges them into the account's waiting changes with a single write and says whether that worked. Then come the page, the offline copy and the send (`sendTaskChanges`). Before, the whole copy was written first, and since 2.19.1 a full storage refused every new or changed task, even with a connection, although the waiting change itself is a few thousand characters and the copy can be megabytes. ADR 0014 records the decision.
- Making room: when a write of the waiting changes or of a kept edit is refused, `writeWithRoom` removes the offline copy of this account (copy and its "partial" marker) and tries once more. Nothing else is ever removed. Only when that fails does the person see `app.storageFull`; the stored waiting changes, the page and the editor's text stay as they were and nothing is sent. The marks in memory (`freshChanges`, the remembered deletions) are set only after the write worked.
- An action is stored whole or not at all: a calendar import on Day, an AI change, or a delete together with a create. A save that only deletes is treated like any other; in 2.19.1 it skipped the check and its waiting change could be lost without a word.
- The offline copy is best effort. `saveCachedTasks` never throws and answers whether it stored the list; when it cannot, it removes the older copy and marker, so a stale list is not shown later. `loadTasks` returns a good answer of the server also when its copy was refused, and confirms the old-task warnings (`/tasks/cleanup-received`, ADR 0012) only when the copy was stored.
- `hasRoomForTaskSave` and its throwaway key `tasktide_save_probe` are gone. The real write is the check.
- `keepMissingEdit` has three answers: kept, no account, or no room. With no room the editors of Plan, Week and Day show the storage message and throw (`reportStorageFull` in `toast.ts`), so the editor stays open with its text instead of saying "This task was deleted." In the send loop such a change stays waiting and the changes after it are still sent.
- Older changes without an account (`claimLegacyChanges`) count as checked only when nothing belonged to this account or what belonged to it was stored; a refused write is tried again at the next send. Until it fits, the send goes on with the account's other waiting changes and holds back only those for a task that still has an older change (`drainTaskQueue` skips these task ids), so the older and the newer change of one task are still merged and the later edit wins. Sending them apart would bring a deleted task back or replace an edit with older text.
- Writes that could stop a start, a load or a send are guarded: the first look at an older copy (`showLegacyCache`), the week marker, the notification history, the release-notes mark, and every rewrite of the waiting changes. A send always ends as "not running" (`sendTaskQueue` clears its state in `finally`). Release notes that were closed stay closed for the visit when their mark cannot be stored.
- Reading is honest about the copy. `readTaskCopy` in `storage.ts` is the one reader: it answers nothing when no copy is stored, and otherwise the copy with the waiting changes over it (`withWaitingChanges`, the same overlay `loadTasks` uses for the server's list) and whether it is complete. `loadCachedTasks`, `hasSavedTaskList` and `isTaskCachePartial` all go through it, so the "partial" marker means something only together with a copy. A failed load falls back to a copy when one is stored, also an empty complete one; without a copy it fails and the page keeps its list. `loadTasks` tells its caller whether the fallback was complete, and `App.tsx` never lets a partial copy replace a list that loaded.
- `deleteSyllabusBatch` gets the ids of the import's tasks from the page (`useTaskDeletion.ts`) instead of from the copy, and changes the copy only when one exists. Before, deleting an import on a device without a copy remembered no deletion, so Undo had nothing to bring back, and an empty list was stored as a complete copy.
- Two lines under the top bar, in `App.tsx`, above the page and on every page, `role="status"`, an icon and words, no button. `app.noOfflineCopy` shows after the storage refused the copy in this tab (`onTaskCacheRefusal`: `saveCachedTasks` reports every refused and every complete write, and `writeWithRoom` reports when it gives up a stored copy to make room for a waiting change or a kept edit; a copy written by another tab hides it too) and goes away at the next complete write. `app.tasksNotLoaded` shows when the first load of the visit ended without a complete list (`tasksIncomplete`); Plan then leaves out its empty-plan text. When both are true only the second shows. Decided against: a button to retry or to close the line, and a toast, which would come back at every save.
- A first load without a copy that fails after the browser reported `online` during the request is started once more, as it already was after a fallback to a copy. Before, the second line stayed although the connection was back, until the window got the focus again.
- Help: the answer to "Can I use TaskTide without a connection?" names the full storage. The Chinese versions of the three new and changed texts are stored.
- With a healthy storage nothing changes: the same keys, contents and requests, and neither line shows.
- Limits: while the storage is full there is no offline copy; opening without a connection then shows the second line and only the tasks added since. A copy written by another tab can be older than this tab's page, as before. Two tabs that write the waiting changes at the very same moment can overwrite each other's entry, as before. Storage that is full of other things still refuses a change, with the message. On a phone the storage message covers the button "This day only" of the repeat question for the three seconds it shows; the same press works afterwards.
- Checked in Chrome with a storage filled to the last character (5.2 million characters, none left), at phone and desktop width, also with older changes that do not fit. Not checked: Safari, a real iPhone, Android.

## Version 2.19.1: Release
Update Date: 2027-01-01

- Both packages, the README, the public notes and the in-app history name 2.19.1. A patch: only fixes, more than three that users notice. The release test no longer expects a new feature in every release; it now checks that every point of the newest release lands in a section, the same in both languages.
- Deploy the backend first: the undo of a failed import is in `server.js`. No database migration is required.

## Version 2.19.1: Fixes after 2.19.0
Update Date: 2027-01-01

- `useKeyboardFit.ts` holds the rule that a full-screen window follows the visible area on a phone. `TaskDialog.tsx` had it alone; `TextChangesDialog.tsx` now uses it too, so the keyboard no longer hides Send or the newest chat message. Measured in the iPhone simulator before the fix: the window kept 714 points while 384 were visible. The chat scrolls to its end when a message arrives or the visible area gets smaller (and then brings the reply field into view), and keeps the reading place when the area grows or only moves. Outside the chat both windows bring the focused field into view. Like the task window, the AI window is now full screen on a phone held sideways (`max-height: 500px`); whether Enter sends still depends on the width alone.
- The reply field of the chat keeps its label small from the start. Safari did not redraw the gap in the border when the label moved up after the field got the focus by code.
- `PlanRow.tsx` shows the deletion warning as "Deleted after Jan 4", with the same short date as the row's own date (`formatPlanDate`), and the date cannot break in the middle. The long form needed two lines on a phone.
- `SettingsPage.tsx` puts the cleanup switch into a card "Old unfinished tasks" with one line about the warning and about Recently deleted; the line is the switch's description for screen readers.
- A typed change is kept when its task went away under the open edit window. Before, Save only showed "This task was deleted." when the page had refreshed its list in between, because the save handlers of Plan, Week and Day (Month shares Day's) found no task and sent nothing; without the refresh the queue already kept the edit. `keepMissingEdit` in `storage.ts` now holds what the queue did and is used by both, so the "Unsynced edit" window opens on every path, together with the message "Some task changes could not be saved." that the queue path already showed. The message matters after "Later": the window stays closed until the app is reopened, so a second kept edit would otherwise give no sign. Not kept, on purpose: an edit of a single day of a repeating task whose series is gone, and ticking, moving or deleting a task that is gone. Deleted stays deleted. Known limit: if the editor was opened on a day of a repeating task that has its own notification time, and the series is then kept as a whole, the copy takes that day's time for every day; the series' own value is gone with the task.
- All 16 Help videos are recorded again from this version (`npm run record-help`), so they show Week without invented end times and Settings with the card for old unfinished tasks. `record-help-server.mjs` now reports the cleanup setting; without it the card stayed hidden in the restore video.
- `POST /tasks/batch` in `server.js` waits for every write of an import and, if one failed, removes the tasks it had just inserted before it answers 500. Before, a failure in the middle left the earlier tasks, against ADR 0005. ADR 0013 says why this is an undo and not a transaction (a single local MongoDB has none). Imports of one account run one after another, so a second try can never lose to the late undo of the first, and the undo leaves a new task alone that was changed in the meantime. Limits: if the undo fails too, or the database stored a write whose answer was lost, trying again completes the import; an existing task that is part of the failed import keeps the values it wrote; the order lives in one server process.
- Corrections in the review of a syllabus import survive a reload. `syllabusUnfinished.ts` stored only the AI's reading (`drafts`); edited rows, removed rows and the chosen parent lived in the window alone, so Resume showed the rows as first read. They are now stored with the unfinished import (`review`) on every change and restored by `applyResume`. Stored data is checked when it is read: review state that does not fit the drafts is ignored, and an unfinished import from the version before resumes as it did.
- Full browser storage, the small fix: before `handleSetTasks` touches the copy, the page or the queue, `hasRoomForTaskSave` in `storage.ts` writes and removes one throwaway key as big as the save can add (the copy's change with its sign, twice each created or changed task, 200 characters per deleted task, 1,024 as margin). Without room the save shows `app.storageFull` and throws, so the editor stays open and no success message appears. Before, a change that did not fit was dropped while the app said "Task updated". A save that only deletes is never checked, because deleting is how a person makes room. The map choice in the task editor and a note saved while a page is left can no longer throw. A note whose save is refused stays open for another try; when the page is left or another note is opened, its text goes to the notice with "Copy my text", which then names the full storage. The check counts both in characters and in bytes (two for a character from U+0100 on), and its throwaway key is made of wide characters, so it is not too small in a browser that counts bytes. Decided against for this release, after two design reviews: keeping unwritten changes in memory (built and rejected, seven findings with one root), and giving up the offline copy to make room (sound, but a rebuild of the save path). Limits: with full storage nothing but a delete can be saved; an Undo whose save is refused closes without undoing; imports saved on the server are not covered. How a browser really counts its storage could not be read from the code; the check is safe for both ways of counting that are known, and was tried with a really filled storage in Chrome only. For a repeating task whose note was refused in the window that asks for this day or the series, a later copy notice can still say "changed on another device"; the text is offered for copying all the same.
- Signing in waits for a sign-out that is still running in the same tab (`waitForLogout`, at most 8 seconds, forgotten afterwards). Before, the late answer of `POST /logout` cleared the cookie of a sign-in made in between. Limits: this tab only; a reload forgets the request; an answer later than 8 seconds can still end the new login.
- Known limit: on a phone held sideways in Safari the keyboard leaves only a strip of the window; the window then scrolls to the field that has the focus. Checked upright in the iPhone simulator; not checked on a real iPhone or on Android.

## Version 2.19.0: Release
Update Date: 2027-01-01

- Both packages, the README, the public notes and the in-app history share one version. The release test compares each English point and the number of Chinese points. The agent guide now names the first window and the current GitHub repository.
- Deploy the backend first for chat and cleanup support. No database migration is required.

## Version 2.19.0: Task chat with a personal key
Update Date: 2027-01-01

- `TextChangesDialog.tsx` keeps one chat in the existing seven-day draft. Questions are plain text. Changes still go through review and the extra deletion check. The next turn includes reviewed choices using the same privacy filters as training. A changed list or day replaces the task codes. Safe selected rows can reopen on the same day. Private corrections stay in the open review and are omitted from follow-ups. No migration is needed.
- `server.js` accepts alternating messages alongside the existing syllabus prompt format. Both share a rolling 40 requests per hour and 100 per day per account. `claude.js` requests ephemeral caching for chats. No server chat history is needed.
- With sharing enabled, `training.ts` includes both speakers after confirmation. Chats over 200,000 characters are skipped and the existing request byte limit also applies. The chat stays local on Stop. Live answers, caching, charges and phone keyboard placement need separate checks.

## Version 2.19.0: Old unfinished tasks and offline recovery
Update Date: 2026-12-31

- `oldTasks.js` prepares warnings for compatible clients. The server waits for a receipt after caching before the retention scheduler can soft-delete anything. Each edit clears the warning and each switch change invalidates earlier receipts. No backfill is needed.
- Plan shows dates and counts. Settings controls cleanup and groups automatic removals for 30-day recovery. Task writes ignore client-supplied cleanup fields. Only automatic removals get the new offline revival rule.
- `storage.ts` saves rejected missing-task edits by account. `MissingEdit` offers a new copy, postponement or confirmed discard. Recreating missing records silently would risk reversing a manual deletion. Saving the copy needs a connection. An insert-only write with a stable ID prevents duplicate retries. Recovered ticks and older appointments get the normal restore grace. A later manual delete supersedes automatic cleanup.
- The receipt proves delivery to a device, not that the user read Plan. Browser checks and new walkthrough recordings are pending.

## Version 2.19.0: Calendar repeat counts and Week times
Update Date: 2026-12-31

- `ics.ts` turns COUNT into the last scheduled date before exclusions, using the existing repeat intervals and skipping nonexistent dates. No stored format changes. Import again to correct older imports.
- `WeekPage.tsx` uses the task start for desktop time-grid labels without an end. FullCalendar still gets a block end for layout.

## Version 2.19.0: Help, videos and pictures for Clean
Update Date: 2026-12-31

- Three Help texts say to tap the field first, because in Clean the dates and "Add or change with AI" appear only then. They are right for Full as well.
- `scripts/record-help.mjs` records in Clean, which new accounts find selected. All eight walkthroughs were recorded again in both languages. The phone picture in `README.md` shows Clean.
- Nothing to do when moving to this version.

## Version 2.19.0: Three choices on the first visit
Update Date: 2026-12-31

- `App.tsx` loads `FirstWindow.tsx` with the app so it works offline and on any page. It replaces the seven tour boxes, their targets and forced navigation. The old completion key still applies across accounts. Logout leaves unfinished setup unfinished. If the browser refuses storage, completion lasts for the running app.
- The first window uses the same task result and `useAutoOpenWhenIdle` as news. Only a complete, empty server answer can suggest Clean, and a saved Plan view wins. The selected card is saved on a tap or when leaving step one. News and then routine review wait for setup.
- `AppearanceCard.tsx` shares the language, look and size controls. `NotificationsCard.tsx` shares the device switch, including the slow check. The window and Settings use one notification settings provider for saves and failures. Settings checks the device again when the window closes.
- `useDeviceNotifications.ts` now lives in Settings and the first window separately. Each check gets its own three-second timer. A completed switch operation notifies other views of the same account even after its view unmounts. In `pushNotifications.ts`, a queued enable uses permission already granted by an earlier prompt.
- `NotificationsCard.tsx` clears unfinished minutes when setup opens. A settings read or an earlier save can finish while someone types. Only the first window needs the stored lead, so it receives that value separately from the displayed default.
- `FirstWindow.tsx` captures pointer presses within the former dialog bounds for 400 ms after closing. This works with reduced motion and leaves focus, keyboard activation and the next dialog free of any overlay. It compares the time of the press, because a busy or hidden page runs the timer that removes the guard late.
- Known limit: if a browser leaves the first permission question open forever when a second one replaces it, the switch stays off until a reload. It was like this before. Not checked in Firefox.
- `SettingsPage.tsx` can reopen the window with current choices. `PlanPage.tsx` gives the first-task hint only when every group is empty, including scheduled tasks. No account data or server changes are needed.

## Version 2.19.0: Updates in Settings, and no old news for new accounts
Update Date: 2026-12-31

- **Why.** On a phone "Updates" took a fifth of the top bar, though it is needed once in a few weeks. And someone who had just registered was told what changed in versions they never used (issue 87).
- **One window.** `App.tsx` renders `ReleaseNotesCenter` once, beside the page. Before, the top bar and the side bar each had their own, with their own window. The buttons call `openHistory` through a ref. So it opens on every page, and turning a tablet doesn't close it. On a phone the button is the last line of Settings, on a computer it stays in the side bar.
- **Who gets the news.** `App.tsx` waits for a complete task list in the current session. It can use a complete saved list with tasks offline. A locally added task or a partial saved list still needs a complete answer from the server. If the server answers completely and there are none, the release counts as seen.
- **When it opens.** `ReleaseNotesCenter` uses `useAutoOpenWhenIdle` to wait for focused fields and open windows on every page. Focus events and DOM changes let it retry as soon as the screen is free. The release stays unseen while it waits, so routine review waits too.
- **Accepted.** Someone who deleted or cleaned up every task also gets no news by itself; it stays in Updates.

## Version 2.19.0: Clean and Full on Plan
Update Date: 2026-12-31

- **Why.** On a phone in Safari only one task stood above the page bar of Plan. The picture, the dates and the AI button came first. Every other page already shows its content at once, so only Plan gets a second view (issue 86).
- **Clean and Full.** `LookContext` keeps the choice beside look and text size, in the browser under `tasktide_plan_view_v1`. Without a value it is Full, so nobody is switched. `App.tsx` reads it too, because on a phone the top bar shows the name and the date in Clean. `Sea.tsx` has `clean` for the low strip; the login page uses the same picture and does not set it.
- **The panel.** In Clean the dates and "Add or change with AI" float under the field, so no row of the list moves under a finger. In a first version they pushed the list down by 106 px. While a step stands alone between field and list, the panel stands in the page and stays open, because it would cover that step or move it.
- **No hidden date.** Leaving the empty field, or Escape, closes the panel and clears the date. With text everything stays. `PlanCapture.tsx` keeps focus on presses in Clean's field padding, the gap above the dates and the panel, with both inputs handling their own presses. The date picker of a phone takes the focus away for a moment, so when the date input loses the focus, the panel stays until something outside is used.
- **Focus.** When the AI window or the syllabus import closes, focus returns to its button if visible, or to Up Next. Clean uses the same fallback if the syllabus import fails to load and focus is on the page body. `PlanPage.tsx` keeps the review waiting while focus returns from the Clean AI menu and while the syllabus import loads. The review also waits in both views while the capture field has focus, including when a window blur leaves it active.
- **Decided against** a clean mode for the whole app, and against a strip without a picture: the progress of the day would be lost.

## Version 2.18.0: Release
Update Date: 2026-12-31

- The version is 2.18.0 in both packages, `README.md`, `RELEASENOTES.md` and the update window. It covers explanations in notes, the AI that asks first, and the fixes for reminders and the page bar on phones. Short slides and the page bar were already online without a version and are named here.
- Nothing has to be done when moving to this version. Old notes with a line that starts with `> ` directly under a text show it closed.

## Version 2.18.0: Closing a reminder with a thumb, and copying without https
Update Date: 2026-12-31

- **Closing a reminder.** On the iPhone a slide back often scrolled the page instead. With `touch-action: pan-y` Safari takes a slide over as scrolling once it goes about 14 px down, so a slide of 30 degrees already failed; 20 degrees worked. `ReminderCard.tsx` now sets `pinch-zoom` while a reminder is open: the page does not scroll from this card, and a slide of 24 px to the left, up or down closes it, as in the mail app of the iPhone. It may start at the right edge, where the open reminder peeks out. Finger and pen follow the same rules.
- **Long reminders.** The buttons are as high as the card, so with a long note their labels could end up below the screen, where nobody can scroll any more. The labels are now `sticky` between the two bars. For this the card and the page wrapper use `overflow: clip` instead of `hidden`, which would catch the sticky labels. While a reminder is closed the buttons are hidden with `visibility`, because Safari otherwise showed one pixel of them under the card.
- **Opening is unchanged**, with the same limit of Safari. A wider angle there would open reminders while someone only scrolls the list.
- **Copying without https.** Browsers offer `navigator.clipboard` only on https and localhost. The older way in `clipboard.ts` failed inside an open window, because the window pulls the focus back at once; Chrome even reported success with nothing copied. The text field now keeps its `focusin` to itself, does not open the keyboard and gives the focus back. The real site uses https and was not affected; the test version on a phone was.

## Version 2.18.0: The AI asks first
Update Date: 2026-12-31

- **Why.** The copied text said "Answer with one JSON object and nothing else", so the AI had to guess. "Delete the meeting" deleted a whole weekly series. In a test with ten requests and two models, the new text made the AI ask first in 9 of 10 unclear cases (before: 2 of 10), and all 20 last answers were usable (before: 18). Only Claude models were tested, not ChatGPT or Gemini (issue 84).
- **Two texts.** `buildPrompt` in `changePrompt.ts` has a mode: `"copy"` for copy and paste, `"claude"` for Ask Claude. Ask Claude keeps the old text letter by letter, because it is one request with one answer and nobody could answer a question there. Three fixtures in `tests/fixtures/` hold the whole texts.
- **Decided against:** a checkbox "Ask me first". The AI asks only when something is open, so clear requests need no extra step.
- **Pasting.** Text without JSON, or with an empty list of changes, now says what to do next (`noChangesYet`). JSON is recognized by a `{` with a colon before the next brace, or by `{}`: names of tasks can contain braces, and a broken answer can have curly quotes. All other messages, and all of Ask Claude, are as before.
- **Training examples** save only the JSON that was used, not the conversation around it. This also holds for Ask Claude.

## Version 2.18.0: Explanations in notes
Update Date: 2026-12-31

- **Decision** in ADR 0011, and the word Explanation in `frontend/CONTEXT.md` (issue 83).
- **Folded lines.** `NoteMarkup.tsx` groups lines that start with `> ` with the line above them. `lastExplanationLine` in `app/noteMarkup.ts` decides what belongs together, also for `removeChecklistLine`, so ticking a box removes exactly what was shown as one. A list stays one `<ul>`. A lone `>` after such a line belongs to it and is shown as an empty line, because mail programs write quoted paragraphs that way.
- **What is open** is kept by the text of the group and its count, not by its position, because ticking off a line moves all lines below it. Two equal groups can therefore swap if the first is removed. Nothing is saved.
- **Touch and mouse.** The line opens on a click only where `(hover: hover) and (pointer: fine)` does not match, the same rule as in `useNoteEditor.ts`. In a test with a mouse, opening by the whole line flickered at every double click. `ReminderCard.tsx` already blocks the click after a slide, so sliding needed no change. The second click of a quick double tap is ignored.
- **Cursor.** Beside the arrow the browser names the line and not a text as the place of a double click. `useNoteEditor.ts` then takes the end of the text before it, not the end of the note.
- **Size for fingers.** The 44 px come from the line. The arrow is as high as its own row (`1lh`) and never reaches outside it: a larger area covered boxes and links in the row above, and a higher button pushed the last row of a longer line down.
- **The review of changes with AI** passes `foldExplanations={false}` and shows such lines as before.
- **Changed test:** the fixture for unsupported Markdown has an empty line before `> quote`. Directly under a text it is an explanation now, which a new test covers.
- **Known limits.** Editing a note in place closes its open explanations. Every arrow has the same name for screen readers, "Explanation". Checked in Chrome and in Safari on the iPhone simulator, not on Android and not with VoiceOver.
- The reminder window shows the line with the signs under its note, like the task window.
- **Rules for agents.** The general coding guidelines are no longer copied into `AGENTS.md`, because Claude Code and Codex both load them from their own global file. `CLAUDE.md` allows commits and pushes to the feature branch of an approved design; merging, releasing and force-pushing still need a yes.

## Version 2.18.0: Short slides in Reminders, and the page bar on iPhones
Update Date: 2026-12-31

- **Reminders.** A slide counted only from 40% of the width of the buttons, about 106 px, so a normal short slide jumped back. `ReminderCard.tsx` now opens and closes from 24 px on, in both directions and for every width. The 10 px before a slide is recognized, the free edges and the rule that scrolling cancels it are the same.
- **Page bar.** The bar added `env(safe-area-inset-bottom)` twice, in `App.tsx` and in the theme. With a space of 34 px, set by hand in Chrome, it grew from 64 to 118 px and the icons moved up. The space is now added once and is 12 px at most, and `main` in `App.tsx` reserves the same. `WeekPage.tsx` watches the bar with its padding (`border-box`), so Week still fills the space above it.
- **Known limit.** In the iPhone simulator (iOS 27.3) the space is 0 in Safari and in the app on the Home Screen, and the bar does not jump there. On the real iPhone from the report, the bar stays at the bottom with this change. The old version was not measured there, so the double space is the likely cause, not a proven one.

## Version 2.17.0: Release
Update Date: 2026-12-31

- The version is 2.17.0 in both packages, `README.md`, `RELEASENOTES.md` and the update window. It covers the new look, the simpler pages, the package updates and the private notes.
- **A fixed rule for versions** in `AGENTS.md`. A merge into `main` puts the app online, but the old rule only said "at a release". Without a new version, users would have got the new pages without a word in the update window. The version is now the last commit on the branch before the merge.
- Nothing has to be done when moving to this version.

## Version 2.17.0: Simpler pages
Update Date: 2026-12-31

Built in steps (issues 73 to 80).

- **One name per page.** `App.tsx` renders the only `h1`: in the bar at the top below 900 px, above the page from 900 px on. The two are never in the document together. Plan keeps its own bar and heading; Login and the page for a new password stand outside the frame and have their own. Pages lose their titles, and the headings below follow without a gap.
- **Five pages in the bottom bar.** Help is a "?" in the bar at the top on a phone, and stands with Updates below a line on a computer. The marked page follows the start of the address, so `/settings/...` marks Settings. Help and unknown addresses mark nothing; they used to mark Plan.
- **Sizes that follow the width.** The names in the bottom bar have 13 px and, like the name of the page, stop growing when the text size of the device no longer fits the window.
- **The rule for 44 px** in `theme.ts` applied to every `ButtonBase`, also to the knob inside a switch, which moved it out of the middle. It now leaves switches out, and the switch itself is 44 px high.
- **Corners.** Cards and windows take their corner from the theme (`shape.borderRadius` and `windowRadius`). Pages no longer write their own.
- **Priority instead of urgency.** `priorityName()` in `priorities.ts` gives Urgent, High, Normal, Low or None for 1 to 5; a missing value is None. The fields are still called `emergency`, in the database, in calendar files and in the AI format `priority`, with the same numbers. "Modify" is "Edit" everywhere.
- **Small text.** `tests/font-sizes.behavior.test.ts` fails on sizes below 12 px in the code. Pages that are still being rebuilt are on its list, which may only get shorter.
- **Changed tests:** tests that looked for a page title inside a page now look in the app, and tests that named "Modify", "Emergency" or "P1" use the new words.
- **Day has the rows of Plan.** `useDayTasks.tsx` holds the list, its groups and all changes; `TodayPage.tsx` keeps the date and the bar. Plan and Day share only the round checkbox (`TaskCheckbox.tsx`), because their rows differ in what they show. The details of one row are open at a time and hold the note, the place and the buttons.
- **Done on Day.** On today it uses the Done list of `buildPlan`, so it is the same as on Plan. A past day shows what was planned for that day and is finished. Undo and a second tick compare the time of the finish, as Plan does. A day whose tasks are all finished no longer says that nothing is planned.
- **Timeline from 1200 px.** `DayTimeline.tsx` loads after the page. Its own error boundary shows the normal list when the file is missing, for example offline. The blocks come from the builder of Week, now in `app/calendarEvents.ts`. A task past midnight is a block until midnight, and on the next day from midnight on, both with its full times. An end before the start on the same date, which only old data can have, counts as past midnight. A time that cannot be read, or an end at the same minute as the start, stays a row below the timeline. It opens one hour before now, on other days at the first task.
- **Order of the blocks.** FullCalendar puts overlapping blocks first in the page, so Tab jumped back and forth. A `MutationObserver` sorts them by time and gives the focus back to a block that was moved, because FullCalendar restores its own order at every redraw, also once a minute. This depends on the class `fc-timegrid-event-harness`; check it after an update of FullCalendar.
- **Calendar bar.** `CalendarBar.tsx` holds date, arrows, menu and Add for Day, Week and Month. The menu has the imports on Day, and the view and the Help topic on Week. FullCalendar's own toolbar is gone; the bar calls its functions.
- **Reminders without open buttons.** `pages/ReminderCard.tsx` shows name, note, flag and an arrow. Below 900 px a slide to the right or the arrow uncovers the buttons, from 900 px the arrow opens them at the right. A slide only opens and closes; nothing but a press on Done finishes a reminder. It uses pointer events for touch and pen, starts after 10 px sideways, leaves the outer 24 px to the back gesture, and blocks the click that follows. Closed buttons are `inert`.
- **No finish by a double tap.** On a phone Done appears where the arrow was, so taps on the buttons are ignored for 400 ms after they open. On a computer an open reminder closes on click and not on press, because the page moves when it closes and the click would miss. Nothing closes it while the edit window is open: choosing from the priority list ends in a click on the page itself, and the focus would have no button to return to.
- **Undo for reminders** sets only `done` back, on the newest version, and keeps the time of the finish. A newer edit from another device therefore still wins, also when this device was offline.
- **Quick entry for reminders** is the field of Plan (`CaptureField` in `PlanCapture.tsx`) with two optional props. With an empty field, + opens the window.
- **Month on a phone** shows dots instead of cut-off names and lists the chosen day below. The list is `useDayTasks` with the live functions of `App.tsx`, so ticking, Undo and editing are the code of Day. The chosen day is `?date=` and replaces the address, so Back leaves Month. A date that does not exist becomes today. Swiping sideways changes the month; up and down scrolls the page, which `touch-action: none` used to block.
- **Week on a phone** fills the space between the bar at the top and the one at the bottom and scrolls inside. `WeekPage.tsx` measures that space, at least 320 px. All 24 hours can be reached. The first position is one hour before now, the first task or 8 a.m., and `scrollTimeReset` is off, so a tick or midnight does not move it.
- **Room in Week on a phone.** At most two all-day tasks per day stand above the hours, because FullCalendar does not scroll that part and more of them pushed the hours away. Missed tasks come first, then by priority, so the limit never hides those. "+n more" opens Day; FullCalendar gives that link its internal date in UTC, so the day is read with `toISOString()`. Half an hour is 48 px high and the minimum of a block 44 px: a higher minimum made FullCalendar treat tasks that follow each other as overlapping. Two tasks of 15 minutes in a row still stand side by side. Blocks show the name and the start only.
- **Finished all-day tasks in Week.** Two or more of one past day become one entry that opens Day. Tasks over several days keep their bar and are not counted.
- **Tests that changed on purpose:** the vertical swipe in Month, the arrows that were hidden on a phone, the toolbar of FullCalendar, and the check mark that now stands beside the name.
- **Task window.** `TaskDialog.tsx` shows name, When, times, Repeat and Priority; everything else is under More. Only the form changed: the functions that build and save a task are the same, and a table test compares the saved tasks with those of the old window.
- **When** is read from the dates, so there is nothing new to store. Only "Pick a date" is remembered, once it is pressed or a date is typed. Without that, the fields vanished while a two-digit day was typed, because its first digit already made a valid date of today.
- **More** is hidden, not removed, so its fields keep what was typed. It opens by itself for an error, for an edited task that uses one of its fields, and when the browser refuses a half-typed deadline. The browser cannot show its own message on a hidden field, and Save would do nothing. The line about the other time zone stays with the times, outside More.
- **Save above the keyboard.** Phones lay the keyboard over the page, so the window follows `visualViewport`, also on a phone held sideways (below 500 px height). While the page is zoomed it stays as it is.
- **Large text in the task window.** The time fields and the priority buttons have widths that grow with the text and move to a new row when they no longer fit.
- **Removed:** two Move to Today buttons of the task window that were never shown. The button now says Save for new tasks too, so many tests press Save instead of Add, open More first, or choose the priority with a button.
- **Settings in topics.** `/settings` is a list, each topic has an address. `SettingsPage.tsx` stays mounted and hides the other topics, so a typed email, password or key is not lost on the way. Hidden topics ask the server nothing. The old links with `#ai-key` and `#notifications` still work.
- **Tasks in Settings** (`TaskSettings.tsx`) is the exception and ends when it is left. Its windows hide the bar at the bottom and can finish an import later, and both only work right when leaving ends them.
- **Back in Settings.** The arrow goes back in the history only when the list itself opened the topic, else it replaces the address. On a wide screen a topic opens the next one, and going back would lead to the wrong place.
- **One check for notifications.** `useDeviceNotifications.ts` holds the state of this device for the line in the list and for the card.
- **Look like the device.** A fourth choice follows `prefers-color-scheme`. The time of day stays the default.
- **Text size** is the font size of the `html` element, stored per device under `tasktide_text_size_v1`. "Same as my device" takes the closest of 100, 115 and 130 percent, on Apple devices from the system text style, because Safari does not report that setting elsewhere. A browser that is set to more than 130 percent keeps its own size. `public/look.js` repeats the rule for the first picture, and a test compares both. Sizes of text are now in rem; icons, lines and the 44 px targets stay in px.
- **Tour.** Its box measures its own height. It assumed 148 px and lay over the button to tap when the text was large.
- **Stats** shows each number once: the streak, three totals, one chart, the best weekday. The chart is built from boxes and takes its width from the screen. It is one `slider` for screen readers and the keyboard, because 30 separate buttons would be too narrow to tap. The buttons beside the chosen day are there for fingers. How tasks are counted did not change.
- **Removed with it:** tasks created, the average, the weakest weekday, the backlog, and the lists by kind and priority, with `taskTypeBreakdown`, `priorityBreakdown`, `createdCount` and their tests. Tests of the old layout now check the new one.
- **One sea.** The picture of Plan moved from `PlanPicture.tsx` to `Sea.tsx`. `AuthFrame.tsx` puts it above signing in, registering, a forgotten password and the page for a new password. It is left out while the keyboard is open, and shortened on low screens, so the fields stay in view.
- **Help follows the new places.** The texts name the topic in Settings, More in the task window and Save. The step about Calendar and Reminders says how to finish a reminder, because its button is hidden until the row is opened. `help-center.behavior.test.ts` compares these names with the app.
- **Help videos and pictures.** All 16 videos and the four pictures in `README.md` are new. The recorder no longer opens the menu of Week, because the time grid is the first view, and it opens More for "Notify me". The invented task for that video lost its travel choice, which opened More by itself and hid the step.

## Version 2.17.0: A look for the day and one for the night
Update Date: 2026-12-30

Built in five steps (issues 67 to 71).

- **Two complete themes.** `src/app/theme.ts` holds every color of the app. `LookProvider.tsx` passes the day or the night theme to MUI. The device's clock decides: day from 7:00 to 18:59. It is checked every minute, on focus and when the page becomes visible. Only the theme changes and nothing below it is mounted again, so an open task window keeps its text.
- **Decided against:** the CSS variable mode of MUI. The app computes colors with `alpha()` in many places and would need all of them rewritten.
- **The choice** (automatic, always day, always night) is in Settings and stays on the device under `tasktide_look_v1`, also after logging out. Other open windows follow. When the storage is blocked, it holds until the page is closed.
- **First picture.** `public/look.js` runs before the app and colors the page, so a night start never flashes white. It is a file of its own because a script inside `index.html` is not allowed by a strict security rule. It repeats the rule of `look.ts`; a test runs both for all hours and choices.
- **Font.** Figtree comes with the app (`@fontsource-variable/figtree`) instead of from Google, so it is there offline and Google no longer sees visitors. Chinese keeps the fonts of the device.
- **Service worker.** Cache version 4 also stores `look.js` and the fonts named in the stylesheet. A font that fails does not stop the installation.
- **Empty page offline.** After the first visit, or the first one after an update, the next start without a connection stayed empty. The update window was loaded separately and outside the error boundary, and its file was not stored yet. It is now part of the app. Version 2.16.0 has this problem.
- **No fixed colors.** `tests/fixed-colors.behavior.test.ts` fails when a file other than `theme.ts` contains one, also written as a name, in a gradient or in a template.
- **Frame.** On a computer the menu stands at the left edge, as high as the window. It is part of the sticky bar at the top, so the notice about being signed out pushes it down. Pages are centered beside it with the width they had before; Plan may use all of it. Settings and the admin email page now have their own padding, because the old frame gave it to them.
- **Urgency.** `priorities.ts` takes the theme. Each level has a `fill` for calendar tasks with dark text (white on orange was about 2:1), a `line` for strips and a `text` for words. The fills are the same in both looks, so a task keeps its color at night. Month, Week, Day, Reminders and Stats share them.
- **Missed tasks** keep their outline. It touches the calendar and a white line inside, never the fill, so its contrast is measured against those two.
- **Notes.** Colored words are written as `color:var(--note-red)`, with six values per look in the theme. Calendar tasks always use the day values, because their ground is light. The saved text is unchanged.
- **Removed:** two color maps in `taskLogic.ts` that no page used.
- **Picture on Plan.** `PlanPicture.tsx` draws it with SVG and theme colors, without image files, and hides it from screen readers. It only gets the numbers from `planProgress.ts`: done are the rows in Done today, open are the rows in Today. Overdue, Anytime and scheduled events do not count. The front wave differs from the first sketch, so that the white words always stand on the darkest water. Only the water level and the boat move, by `transform`, and nothing moves with reduced motion.
- **Add field on Plan.** The round button is always there, and without text it puts the cursor in the field. While a keyboard is still composing a word, which Android does for every word, the button first leaves the field so that the word is finished, then adds once.
- **Rows on Plan** have no frame and no colored strip. Only the two highest levels of urgency show a flag, with a name for screen readers.
- **Folded sections** are stored under `tasktide_plan_open_v2`. The old entry saved all seven sections at every click, so a stored "folded" did not say what someone had chosen. On the Horizon and Long-Term Direction therefore open once for everybody; the other five are taken over. The old entry is only read.
- **Celebration on Plan.** A ticked row keeps its place, shows a small burst (`TickBurst.tsx`) and moves to Done today 900 ms after the last tick, so the next task does not slide under the finger. The finish is saved at the tick, as before. Only the display waits: `heldTicks.ts` takes our own finish out of the list that Plan shows, and nothing else, so changes from another device appear at once.
- **Undo and a second tick** compare the saved time of the finish first. They take back only the finish they belong to, never a newer one from another device.
- **While a row waits,** only its checkbox can be used. The rest is `inert`, which React 18 passes on only as an empty text. The focus goes to the next task at once. After a click the page does not scroll along; with the keyboard it does.
- **With reduced motion** rows move at once and nothing flies. The test setup answers that question with yes by default, so the older Plan tests stay as they were.
- **Decided against** showing the whole task as it was before the tick: a rename from another device would have stayed hidden.
- **Help videos and pictures.** All 16 videos are recorded again. The recorder always chooses the day look, so a recording in the evening looks the same. `README.md` shows Plan by day and by night.
- **Changed tests:** the Plan tests that open a section first now start with the sections folded, because they are open by default. Tests for the frame, the strip and the old Add button describe their replacements. The flag of the boat is now always drawn and only hidden, so that it can rise; its test looks at the opacity.
- **Known limit:** the start screen that Android draws for an installed app is always light, because the manifest has only one color.

## Version 2.17.0: Private notes leave the repository
Update Date: 2026-12-29

- Ideas, designs, plans and token statistics are working notes, not documentation. They are now in `docs/private/`, which Git ignores, together with `skills-lock.json`. Decisions stay in `docs/adr/`, and what changed stays in this file. Links from older entries to the designs are removed.
- A test fails when one of these files is added again.
- These files have no copy on GitHub any more, so a backup of the computer has to include them. `git clean -x` deletes them.

## Version 2.17.0: Package updates, and PDF import on older phones
Update Date: 2026-12-29

- **PDF import.** On browsers without `Uint8Array.prototype.toHex` and other new features, which means iPhones before about iOS 18.2, "Next" never came back after choosing a PDF. `syllabusExtraction.ts` loaded the normal build of `pdfjs-dist`, which expects these features. It now loads the page part and the worker from `pdfjs-dist/legacy/build`, which brings them along. Both must come from the same build. A new test reads a real PDF, because the older one replaces the whole package.
- **Packages.** `npm audit` listed 6 problems in the backend and 32 in the frontend. All packages with a fix in the same major version have it, and `pdfjs-dist` went from 5 to 6. The backend is at 0.
- **Decided against:** `react-router-dom` 7. The 2 entries left in the frontend need it. They concern redirects to addresses from outside, rendering on a server, and very long addresses. The app only opens its own fixed pages, so this can wait for a change of its own.
- **Known limit:** the new PDF reader needs `Promise.withResolvers`, so PDF import still fails before about iOS 17.4, now as before. Pasting the text works there.
- npm 10 stops with `Cannot read properties of null (reading 'edgesOut')` when it updates `vitest`. npm 11 can do it (`npx npm@11 install`). Installing from the finished lock file works with npm 10, which Render uses.

## Version 2.16.0: Release
Update Date: 2026-12-29

- The version is 2.16.0 in both packages, `README.md`, `RELEASENOTES.md` and the update window. The 30 points for users sum up the longer draft in the to-do.
- `ReleaseNotesCenter.tsx`: the update window sorted points by English words only, so in Chinese everything stood under "Improvements". It now knows 新增 and 修复 too, and a test compares both languages.
- The Help videos `add-in-week` and `add-with-ai` were recorded again, because Week and the text for an AI had changed.

**When moving to this version:** set `AI_KEY_SECRET` on the server, use Node.js 22.24 or a later 22.x, and update the server before the app. With the old server, the new app would erase the email address when someone switches only the email messages on or off.

## Version 2.16.0: Five small fixes before the release
Update Date: 2026-12-29

- **Dates in Week.** FullCalendar got no `locale`, so Chinese users saw English dates and "all-day". `WeekPage.tsx` passes `zh-cn` in Chinese. That file calls the arrows "last month" and "next month", so `buttonHints` names them. The labels of the phone pages and the range in Stats use `Intl.DateTimeFormat`.
- **Tasks over several days in Week.** With a start time but no end time, a task was one hour long on its first day. It now reaches 23:59 on its last day. The time printed in the bars is the drawn time, so the last day shows an end the user never entered.
- **Notes while leaving a page.** A note was saved on blur only, and React sees none when the page is taken away. `useNoteEditor.ts` now also saves when the page unmounts, when Day changes its date, and on `pagehide`. The save function is chosen when the editor opens, so the text goes to the day it was written for.
  - Nobody can answer "This day only or Entire series" while leaving. The note is saved for that day only, because that changes the least, and a message says so.
  - The latest edit wins, as everywhere. A first version refused to save when anything in the task had changed since the editor opened. An ordinary sync would then have rejected the note, so this was dropped. The warning with "Copy my text" stays for tasks that were finished or deleted meanwhile.
  - Reminders now get `showSessionToast` like the other pages. Otherwise a draft left open at sign-out could be offered to the next account.
- **Stats.** The comparison with the 30 days before is removed, with its insights and texts. Finished tasks are erased after 30 days, so the earlier period always looked empty. It can only come back with numbers that are stored for longer.
- **What the AI sees.** The note under "Let the AI see my open tasks" now names deadlines and the choices for notifications and ticking.

## Version 2.16.0: Syllabus import saves to the configured server
Update Date: 2026-12-29

- `callBatchImport` in `SyllabusImportDialog.tsx` always posted to `/api/tasks/batch` on the address of the website, without the login cookie. Where the frontend and backend have different addresses, no syllabus import could be saved since the feature was added in May. Sites that use `/api` for both were never affected. It now uses `VITE_API_URL` and `credentials: "include"` like all other requests.
- Nothing had noticed it, because during development and in the tests both share one address. A test now sets another address.

## Version 2.16.0: Documents cleanup
Update Date: 2026-12-29

- Every document has one purpose now. The table in `AGENTS.md` says which file to update for which change.
- `README.md` is short, with screenshots made from invented tasks. Its long feature list and the notes for running the app moved to `docs/FEATURES.md`, sorted by page. The README named the wrong version and settings of the old mail server (`EMAIL_HOST` and others), but emails have used Resend since May.
- `AGENTS.md` holds all shared rules once, and `CLAUDE.md` loads it with `@AGENTS.md`. Only the permissions for Claude stay there. `AGENTS.md` had described a reminder as a notification of a task, which `backend/CONTEXT.md` rules out. The words of the project are now only in the two context files.
- The numbers 2.12.1 to 2.15.0 were used twice, first on 2026-05-09 and again later. The four entries of that day are now part of 2.12.0 in `RELEASENOTES.md` and `releaseNotes.ts`, and carry their old number in this file. People who read the Updates window see every text once.
- A test checks that the README, the app, the packages and the release notes name the same version, and that no version appears twice. The `package.json` in the main folder is left out, because it is never released.
- Designs and plans of releases before 2.16.0 are in `docs/archive/`. The planning notes from September and the README of the Vite template are gone.

## Version 2.16.0: Help videos recorded by a script
Update Date: 2026-12-29

- Last step of the design: eight walkthroughs have a video in English and Chinese, 16 files, 8 to 24 seconds and 0.3 to 1.1 MB each. All together they are 11 MB instead of the 1 MB estimated from the sample, which had only 10 pictures and jerked. Every new recording adds that much to the repository, so record single ones where possible.
- `frontend/scripts/record-help.mjs` builds the app into a temporary folder and clicks through it in an invisible Chrome, with real touches. `record-help-server.mjs` answers the app's requests from memory with invented tasks. A request it does not know, a missing or covered button, or a wrong result at the end stops the recording, and the old videos stay.
- The recording can only reach its own server: every other address is blocked in Chrome, and the build always uses `/api`, whatever an `.env` file of the frontend says. Clock and time zone are fixed. The script controls Chrome through a pipe, not an open port, and the server refuses requests from other pages.
- Chrome counts pixels differently for a moment while it takes a picture, and a touch in that moment lands somewhere else. So pictures and touches take turns.
- Buttons are found by their text keys. A renamed button needs a new recording, but no change to the script.
- `HelpWalkthroughModal.tsx` shows the video beside the steps, on a phone above them. It is loaded when the walkthrough is opened, and only the steps are shown when it can't be loaded. With reduced motion it waits for the play button.
- `push-sw.js` leaves `/help-walkthroughs/` to the browser: a kept video would never be replaced, and Safari asks for videos in parts. The new cache name removes the old GIFs from people's devices.
- Fixed in Week, found by the recording: on a phone, the editor opens when the finger is lifted after press and hold, and the same touch then clicked on what had just appeared under it, for example "No date", which removed the chosen day and time. `WeekPage.tsx` now stops that click.
- Known limits: playing on an iPhone has not been tried yet; it is on the release list. The file names stay the same after a new recording, so the host has to let browsers ask for a new version. The videos use the computer's own font, because the web font is blocked while recording.
- The question about repeating tasks now gives a weekly call as its example instead of a class.
- Codex built it; Claude recorded, and corrected the touches, the pace and Week.

## Version 2.16.0: A shorter Help Center with search
Update Date: 2026-12-29

- Second step of the design: 5 guide steps, 13 walkthroughs and 22 questions instead of 8, 29 and 65. In English about 2,300 words instead of 7,200.
- `helpCenter.ts` only lists ids, and the texts follow from them. A walkthrough has one text, or one for each kind of device with the device in use first. The device comes from the user agent. Only "Add a task in Week" follows the width of the window, because Week does too: on a wide tablet, press and hold does nothing. Nothing is hidden by device any more.
- The search is a plain comparison in the page: every word must occur in the title or the text. Without a result the words move into the question field, unless something is already written there.
- `HelpWalkthroughModal.tsx` shows all steps at once. The eight GIFs (26 MB) and the placeholders are gone; the recordings follow in the next step.
- Tests check the limits, the names of buttons and 16 facts that people can read nowhere else. Chinese is only checked where the translation is up to date, so an English change alone keeps the tests green.
- Shortening made twelve sentences wrong, such as "TaskTide sends nothing" without a key, although training examples are stored. Reviewers compared every sentence with the code. A shorter text needs the same check again.
- While a syllabus is read, its window can only be left with the browser's own back button; "Cancel" stops the request. Help and the release notes no longer promise more.
- Three lines moved from Help into the app: under Location and under the note in the task editor, and under the headline of Stats.
- The top bar jumped away when a menu opened on a scrolled page. `html` and `body` both clipped sideways, so the scroll lock of MUI made `body` the scrolling box. Now only `#root` clips. Measured on every page at 320, 390 and 1280 pixels: no sideways scrolling.
- Old addresses such as `/help?topic=add-task-week-mobile` open Help without a walkthrough.

## Version 2.16.0: One text file per language
Update Date: 2026-12-29

- First step of the design for a shorter Help Center. Nothing visible changes: all texts were compared before and after in both languages.
- `frontend/src/locales/en.json` and `zh.json` hold the texts; `i18n.ts` only loads them. New texts are written in English. A text without a translation shows in English until it is translated.
- `npm run texts` in `frontend` lists missing, outdated and leftover translations, other names than the word list, and lost or added placeholders. `npm run texts -- --save <file>` checks a JSON object of key to Chinese text and stores it. One wrong text refuses the whole file.
- `zh.made-from.json` holds a fingerprint of the English text behind every translation. `names.json` lists text keys, not words: the button text itself is the word list, so renaming a button changes the list.
- Every test run refuses wrong names, wrong placeholders and leftovers, but not missing or outdated texts, otherwise nothing could be built in English only. An outdated text is therefore only listed as outdated, and its names and placeholders are not checked until it is translated again.
- 21 Chinese plural texts got the ending `_other`, and four `_one` forms that Chinese never uses are gone. "Re-add" in Settings had no Chinese text.
- A name inside a longer one does not count (计划 in 近期计划), a key on the word list that is no text is reported, and a new Chinese name is refused until every text that uses it is changed in the same file.
- Codex built it; Claude closed the gaps found while checking and in review.

## Version 2.16.0: Syllabus import with your own key
Update Date: 2026-12-29

- Last step of the design: the automatic syllabus import sends its texts through `askClaude` with the user's own key. The server's shared key is gone: `syllabusAnalysis.js`, its four routes and its three test files are removed, and nothing reads `ANTHROPIC_API_KEY`. An app that is still open in the old version gets 404 and shows its message that the analysis failed.
- `syllabusPrompt.ts` builds three texts from one set of rules: the one to copy, the one for the questions and the one for the tasks. All of them now ask for days without class and for preparation items. The question about the section is asked by the app itself.
- `syllabusJson.ts` is the one check for pasted and asked answers. Text around the list is ignored, fields that are null count as left out, and items that do not fit are named above the review. A repeating item without weekdays does not fit; it used to become one on every day. Dates without class are read like all other dates, because one with a dot made the whole import fail. A range such as `2026-10-12 to 2026-10-16` does not fit either, because only its first day would be used.
- The step before sending shows the exact text of both requests, the key that pays, and that there can be two requests. The second text contains the questions together with the answers; before, the server got the answers alone.
- Nothing is charged twice for the same text: the questions and the found tasks are remembered while the window is open. A review that was paid for also survives closing the window and is offered for 24 hours. Until now closing deleted it, which is still so for pasted answers. If an import of another text then fails, the paid review stays and the other text is not stored.
- `useAiKey.ts` and `jsonEnd.ts` hold what both windows share.
- The window uses `QuestionDialog`, so the second click of a double click can neither skip the step before sending nor cancel the request.
- Codex built it and fixed three of the eight points the reviews found; Claude took over the other five when Codex reached its limit, and fixed five smaller ones from a third review. Tested with a stand-in for Anthropic, a real database and the browser. No real key was used.
- Known limits: corrections made in the review are lost when it is resumed after closing. A list inside another object, such as `{"tasks": [...]}`, is refused.

## Version 2.16.0: Ask Claude with your own key
Update Date: 2026-12-29

- Third step of the design: "Add or change with AI" sends its text with the user's own key and opens the same review as a pasted answer. The syllabus import follows in the last step.
- `POST /ai/ask` is left out of the general body parser: sign-in and account are checked first, then up to 2 MB are read, then the place, the `revision` of the key, the session and the limits (20 an hour, 100 a day per account, in memory). At most 400,000 characters go out and 32,000 tokens come back. The answer has two minutes, and a browser that goes away stops the request.
- The place of the account is taken only after the text has arrived. In a first version it was taken before, and an upload that never ended kept it.
- `TextChangesDialog.tsx` asks the server for the key state each time it opens. "Ask Claude" stands left of "Copy instead", which keeps the place of "Next": the state arrives a moment later, and a tap meant for "Next" must not send a paid request. While waiting only "Cancel" works.
- TaskTide never asks twice by itself. "Try again" is a button.
- `changePrompt.ts` keeps `answer` and `source` in the draft, so the review opens again after a reload on the same day without a new request. This holds for pasted answers too. Changing the words or the choice about the tasks drops the answer.
- A training example gets the source `claude` by itself.
- Codex built it; Claude tested it with a stand-in for Anthropic, a real database and the browser. No real key was used.
- Known limits: ticks and corrections in the review are not kept over a reload. An unreadable answer is not kept, so trying again costs again. The limits start over when the server restarts.

## Version 2.16.0: Your own API key in Settings
Update Date: 2026-12-29

- Second step of the design: store, test, replace and delete one Claude API key per account. Asking Claude with it follows in the next steps. The decision is in [ADR 0010](docs/adr/0010-stored-api-keys.md).
- `backend/aiKeys.js` encrypts and opens (AES-256-GCM, `AI_KEY_SECRET`, user id and company bound in). `backend/models/AiKey.js` is the collection. `backend/claude.js` is the only file that talks to Anthropic; it returns a text or a short reason, never an error. `server.js` has `GET`, `PUT`, `DELETE /user/ai-key` and `POST /user/ai-key/test`.
- Every request names the account of its window in `x-tasktide-account` and the `revision` of the key that the user saw. If either is different by now, the answer is 409 and nothing happens. Saving and deleting run one after the other per user, and a new password during a save stops it.
- A check sends "Reply with OK." with the model and settings of real requests, and at most 16 tokens may come back. It ends after 30 seconds. A key without credit is stored, and the card says so.
- Limits in memory: 10 checks an hour per account and per network address, one request at a time per account, 20 at once on the server.
- `@anthropic-ai/sdk` went from 0.92.0 to 1.25.0. The SDK reads address, credentials, log level, tracing and extra headers from the environment. All of them are set explicitly, and `ANTHROPIC_CUSTOM_HEADERS` is removed, because nothing overrides it.
- Anthropic has no error codes for an empty balance, an own spending limit, a key for several workspaces and missing data retention, so `claude.js` compares the beginning of the message. If Anthropic changes these texts, the app says "Could not check it" instead.
- A request body that cannot be read is now answered with the status alone on every route, because the error repeats a part of the body.
- A training example that contains something like a key is not stored. Backups leave the keys out, and restoring one deletes keys without a user.
- `server.js` finds its settings file by its own folder, so the server can be started from anywhere.
- `components/AiKeyCard.tsx` and `app/aiKey.ts`: the card appears only when the server offers keys. Nothing about the key is kept in the browser.
- Codex built it; Claude tested it with a stand-in for Anthropic, a real database and the browser. No real key was used.
- Known limits: the card shows the result of a check only until Settings is closed. A password manager may offer to save the key, because the field hides its text like a password.

## Version 2.16.0: Safer signing in
Update Date: 2026-12-28

- New account field `sessionKey`, a random value that every sign-in and every switch token carries. `checkToken` in `server.js` compares it with the account on every request and takes the role from the database, not from the token. Accounts without the field and older sign-ins stay valid, so the update signs nobody out.
- A new password, from Settings or from a reset link, writes a new `sessionKey` in one conditional write (`replacePassword`). That ends every other sign-in, unlinks the linked accounts and removes the other devices from notifications. The device that made the change gets a new cookie and stays signed in.
- `PUT /user/email` needs `currentPassword` when the address changes or is removed. Switching only the messages does not, and the app then leaves the address out.
- When the database cannot be reached, the server answers 503 instead of 403, so nobody is signed out by a short outage.
- App: a refused session no longer empties the screen. A bar at the top says that the changes are kept on this device and offers "Sign in again". Waiting tasks, reminders and drafts stay under their owner (`getRecoveryUsername`) and are sent once that account signs in again. Another account neither sees nor sends them. All open tabs follow.
- A refused request that arrives while the own password change is running waits for its result and is then sent again.
- A password change and an account switch share one lock in `storage.ts`, also when Settings is closed in between. "Logout" waits too, because the late answer would set a new cookie. After a successful switch the page sends nothing more and reloads.
- A 403 because a role was taken away does not count as a refused session.
- Codex built it and fixed the findings of two reviews; Claude tested it with a real database and with two browsers and two tabs.
- Known limits: a device that has already switched into a linked account stays signed in there until that account's password changes too. The lock has no time limit, so on a stalled connection "Logout" waits until the browser gives up or the page is reloaded.

## Version 2.16.0: Reminders without a connection
Update Date: 2026-12-28

- A reminder that was added, changed or finished offline used to be lost without a word. `storage.ts` now keeps two entries per account: the last known list and the waiting changes. `saveReminder` stores first and then sends; `loadReminders` sends what waits, reads the list and puts waiting changes on top.
- For each reminder only the last whole state waits, and it is always sent with `POST`. So a finished reminder that the server has already cleaned up comes back when an offline edit arrives. `createReminder`, `updateReminder` and `deleteReminder` are gone from the app; the page never deleted.
- Server: `saveReminder` in `server.js` serves `POST` and `PUT`. The later `updatedAt` wins, and the comparison is in the filter of the write. An older edit gets `stored: false`; the app does not need to read it, because it keeps the later of the sent and the known version until the next read. Edit times in the future or unreadable count as now. Only known fields are stored, and an invalid reminder is answered with 400 instead of 500. `PUT` stays for tabs that still run the old app.
- The app raises the edit time to the one of the version that was changed, so an edit on a device with a slow clock is not lost.
- One run at a time sends for an account. A lost answer is harmless, because the same state is sent again. A 500 for one reminder does not hold up the others. If a reminder changes while the list is being read, here or in another tab, the list is read again.
- A refresh that is asked for during a running one follows after it. The running one can hang on a request from the old connection and fail; the next one sends what was left.
- If the device cannot store a change, it is kept in memory for one attempt. Lost and refused reminders (400, 413) are named once, with Copy. A known list that cannot be stored stays in memory, so a full device does not go back to an older one. Otherwise the stored one counts, because another tab may have saved something newer.
- `ReminderPage` is imported directly, like Plan and Day, and does not wait for the tasks. An edited reminder keeps its place in the list.
- Codex built it; Claude fixed the findings of the review. Two one-time tests, each with 1,500 random sequences of edits, lost connections, lost answers and a second device, one of them with two tabs, always ended with the latest edit everywhere. No tab ever showed something older than the last edit on the device.
- Known limits: on a completely full device the language library cannot read its setting, so the app uses the language of the browser. An offline edit made on a device with a slow clock, without having seen the newer version, can lose.

## Version 2.16.0: Morning and evening messages
Update Date: 2026-12-28

- The fixed texts at 10:00 and 21:00 are gone. `backend/dailyNotices.js` collects one day (`collectDay`) and writes the message (`writeDay`); `frontend/src/app/dailyNotices.ts` does the same with the groups of Plan (`layOut`). Both read `backend/tests/fixtures/daily-notices.json`, whose expected texts are written by hand. A one-time comparison of about 10,000 random days in 8 time zones found no difference.
- Morning: open tasks of today, deadlines ahead, all-day things, and the number overdue. Overdue tasks alone bring no message. Evening: open tasks of today. A repeating task without a checkbox is not counted; one without a time is named as an all-day thing, unless it comes every day.
- New task field `deadlineNotice`: 3, 7 or -1 (never). Missing or null means 1 day before, and choosing 1 stores null. It exists only on one-time tasks with a deadline. "Add or change with AI" can set it.
- New account fields `morningTime` and `eveningTime`: `HH:mm` or `off`, 08:00 and 17:00 when missing or damaged. `GET` and `PUT /user/notifications` carry them. One wrong value in a `PUT` saves nothing.
- The id for "already sent" and the `tag` are `daily:<date>:<kind>`, without the time. Moving the time after the message brings no second one that day. The open page adds the account to its ids and counts only from the moment it was opened, so opening TaskTide at noon does not show the morning message.
- `backend/taskDates.js` holds the date and repeat rules that were in `notificationScheduler.js`. It also reads loosely written old dates such as `2026-6-10`, as the app does.
- A day is read only when a message is due, once per time zone: 60 to 80 ms for 5,000 mixed tasks. The latest repetition decides whether a series is overdue, so the search goes backwards and stops early. The scheduler prepares one device at a time and lets other requests in between.
- A name in a message has at most 60 characters and 120 code units, so a message stays below the size push services accept.
- `App.tsx` shows a changed notification choice at once and saves one change after the other (`chooseSettings`), also when Settings is closed in between. The controls stay usable while saving; locking them lost the click that left the time field. A failed save concerns only its own setting, and only if no newer choice replaced it.
- The deadline reminder was built by Codex until its usage limit; Claude corrected it and built the rest.
- Known limits: a daily message that is due in the minute of the deployment can come twice. Old dates in other styles, such as `5/1/26`, are only read by the app until the task is saved again.

## Version 2.16.0: Every task chooses its notification
Update Date: 2026-12-28

- New field `notifyBefore` in a task, in a changed day and in the account: whole minutes from 0 to 1440, or -1 for no message. Missing or null follows the next level: day, series, account, 15. Nothing is migrated. The field exists only with a start time; every way that removes the time removes it, on the server too.
- `GET` and `PUT /user/notifications` read and save the account's choice. It has its own small request, because the app reads it at the start, on focus and on reconnect, and `/user/me` carries the avatar. `App.tsx` caches it per user in `tasktide_notify:<user>`. A late answer never replaces a newer one, a failed save reads the value again, and an expired login keeps the last one. Until the choice is known, the page holds its messages back and then checks that time again.
- The scheduler and the page (`startNotices.ts`, without React) work with moments for all tasks and look one day ahead. A start at 00:05 now gets its message at 23:50 the evening before; it had none until now. A start more than two minutes ago is left out, so a computer that wakes up does not announce it.
- The id for "already sent" and the `tag` of the message contain day, start and lead. A new choice brings a new message, and two tasks with the same title no longer replace each other's. "Starts tomorrow" is used only if the start is exactly one calendar day later where the device is.
- App and server read the same examples, `backend/tests/fixtures/notify-before.json`.
- In the editor, a day of a series can follow the series. "As in Settings" for one day of a series that has its own choice stores the number the account has now, because an empty value already means "same as the other days".
- "Add or change with AI" has the field `notify` for new tasks, edits and single days. Importing a calendar again keeps the choice of a saved task.
- Built by Codex. The first build also let users edit single-day changes in the AI review. Nobody had asked for it and all five findings of one review were in it, so it was removed.
- Known limit: the ids of messages are new, so a message that is due in the minute of the deployment can come twice.

## Version 2.16.0: Calendar files and AI changes know time zones
Update Date: 2026-12-27

- `ics.ts` reads `TZID`, with the names of the browser, the names Outlook uses (`windowsZones.ts`, 142 entries) and paths such as `/x/America/Vancouver`. An unknown name, or one written as an offset, is read as the clock time here; the message after the import counts such events and is a warning. Offsets count as unknown because the server does not store them.
- The task gets the zone of its event. UTC becomes the zone of here. Without a zone, a one-time event keeps its clock time and a repeating one is "As in Settings". A repeating event from another zone follows. Rules, excluded and changed days and the last day of a UTC series are all moved by the same amount as its first day. Converting each one by itself would miss its repetition once the clocks have changed.
- A monthly UTC event stays in UTC and follows if its days here would fall into another month, or into days that some months do not have, because no day number can say "the last day of the month before". A one-time UTC event in the hour that comes twice in autumn stays in UTC too, because a clock time there has two meanings.
- Importing again keeps the user's choice. An event without a zone, or an unchanged UTC event, keeps the zone it was saved with, so importing after a flight moves nothing. `useCalendarImport` therefore reads the file a second time with the tasks of that moment.
- `UNTIL` with a time before the start leaves out that day, also without a zone, as other calendars do. The year 9999 counts as no end. A changed day no longer takes the end of the series when the file has none.
- Export writes following one-time tasks in UTC and following repeating ones with `TZID`. A series whose zone this browser does not know is written without one instead of stopping the whole export.
- Syllabus import: one-time items get "Keep the same clock time", also without a time, because exams often get their time later. Repeating ones are "As in Settings".
- "Add or change with AI": the new field `travel` sets "When I travel". Days in the list and in an answer are the days shown here; `parseAnswer` turns them into original days at once. The copied text names a time zone only if a repeating task follows another one. If an answer changes a day or a time, everything counts as shown here; only a task whose zone was in the list keeps that zone. The review names the zone and the time here. Zone names are removed from training examples. When a row is corrected in the review and its day and times were not touched, the change keeps its own; otherwise the row remembers the zone that the editor showed (`zone` in `Edit`, never part of an answer).
- Also fixed after a second review of the step before: the cleanup waits two days for changed and skipped days too, the message about a failed setting goes away after a successful read, and a new task in Week starts on the clicked day.
- Known limits: exported files have no `VTIMEZONE` block. A changed day that was moved to another date stays on its old day, `DURATION` is ignored, and a repeating event that ends after midnight has no end time. A task over several days without an end time comes back from a file with one. "Keep the same clock time" on an event that is stored in UTC shows the UTC clock. If one answer removes the time of a series and gives one of its days a time, the result depends on the order of the two changes. Corrections made in the review of an unfinished syllabus import are lost when it is resumed, as before.

## Version 2.16.0: Repeating tasks can follow the time zone
Update Date: 2026-12-27

- A repeating task keeps its clock time unless it is told to follow, by its own `timeMode` or by the account's `repeatTimes`. Its zone is its own `timeZone`, else the account's `repeatTimeZone`, the zone in which following was first turned on. That zone never changes afterwards, so turning the setting off and on gives the same times. `GET` and `PUT /user/time-zone` read and save it; the first zone is set in one database step, so two devices cannot both be first.
- The setting lives beside `here` in `timeZones.ts`, cached per user in `tasktide_repeat:<user>`. It is loaded at the start and on focus. An answer for an earlier account or an older request is ignored. When the login expires, the last choice stays, because otherwise times would jump and a correction would be stored in the wrong zone.
- `shownRepetitions` in `tasks.ts` gives the repetitions shown on a day or in a range, each with `originalDay` and `shownDay`. The rule is always worked out in the task's own zone, with two more days on each side of the range. Ticks, changes and skips stay on the original day; every text names the shown day. Statistics count by the original day. `storedTask` removes the two helper fields.
- The editor shows the times of a repeating task in its own zone, with one line below for the time here. A changed time stays in that zone while the task follows; otherwise it gets the zone of here. The first time of a task that had none always counts here.
- Week draws a repetition past midnight until its real end in the time grid, and once in the list view.
- The scheduler and the page messages treat following repetitions by moment, with the own zone in the mark for "already sent". Both now look back 24 hours at most: after a long sleep, one following daily task would have sent a message for every missed day.
- The notice about another time zone waits for the setting to be read, so a choice made on another device counts.
- A changed day that no longer matches the repeat rule, such as a finished one, is compared with its own values when it is edited, so a change back to the value of the series is kept.
- Codex reached its usage limit shortly before the end. Claude finished the work and fixed what four reviews found.

## Version 2.16.0: One-time tasks follow the time zone
Update Date: 2026-12-27

- A task has two new optional fields: `timeZone` (where its times were written) and `timeMode` (`follow`, `keep` or null for the normal choice). Nothing is migrated: a task without `timeZone` keeps its clock time, as before.
- The list in `App.tsx`, the cache, the offline queue and the server hold only stored values. `timeZones.ts` converts when something is shown: `shownTask` gives the same moment in the zone of the device. The result carries that zone, so a shown task that is saved by mistake is still the right moment. A change of the time zone alone never sends anything.
- `storedTask` decides what is saved. If the schedule is the one that was shown, the stored one stays. If it has changed, it is stored with the zone of the device. The editor, moving, quick add and "Add or change with AI" all use it.
- A deadline is only checked when the stored day or the deadline changes, because a conversion alone can move the shown day past it.
- The app looks for a new time zone when it gets the focus, when it becomes visible, and every minute. Open editors keep what was typed. It says once that times have changed, if at least one has.
- The scheduler sends the message of a following task by its moment, not by the clock of the device. The mark for "already sent" now contains the stored start and whose clock it means. A new time or a change of "When I travel" brings a new message; a flight does not bring a second one.
- App and server convert with `Intl` and read the same examples, `backend/tests/fixtures/time-zones.json`.
- The rules for clocks come from the browser and from Node. British Columbia and Alberta stopped changing their clocks in 2026. Node versions before 22.24 do not know this and send messages there an hour late in winter, for all tasks. `engines` in `backend/package.json` therefore asks for a current Node 22. The browser check found this, not the tests.
- The server stores zone names in one spelling, because every spelling would get its own formatter in memory. It stores an unknown name as null: refusing it would have made the app drop the task.
- The cleanup of old one-time events waits one more day, because two zones can be two calendar days apart. The time grid in Week starts earlier than 6:00 when a task is earlier, and at 0:00 when one runs past midnight.
- Known limits: a window that still has the old version shows times unconverted until it is reloaded. After a flight, the text of a message can show the old time until TaskTide is opened once.

## Version 2.16.0: Turning notifications off lasts
Update Date: 2026-12-26

- Cause: `App.tsx` subscribed at every start as long as the browser allowed notifications, so "off" ended with the next reload. The device now remembers "off" in `tasktide_notifications_off`, for all accounts. Only the switch sets or clears it.
- `pushNotifications.ts` runs all operations of a tab one after another. After every wait, a registration checks that the device is still not off and the same account is signed in. Turning off cancels a registration that is waiting for the server.
- Turning off ends the browser's push subscription first and never waits for the server. The endpoint stays in `tasktide_notification_removal` until the server has confirmed the removal, and is sent again at the next start. The service worker registration is not touched, because it also keeps the app working offline.
- Logging out sends the removal before the logout request, while the session is still valid. If the browser cannot end the subscription, the server is asked anyway. While notifications are not off, a start never tries to end the subscription; it registers it for the signed-in account.
- One device belongs to one account: `POST /notifications/subscriptions` removes the endpoint from all other accounts, and `DELETE` from every account.
- The server and the scheduler change single entries with `$push`, `$pull` and the positional `$`. Before, both wrote back the whole list they had read, so a scan could bring back a removed device or lose a new one.
- The time zone is sent again when the window gets the focus and it has changed.
- `NotificationsCard.tsx` replaces the buttons and the window in the Help Center. It shows "on" only after the server has confirmed it, and checks again when the page comes back to the front. The last tour step points to the link in the Help Center, and following it finishes the tour.
- Browsers without background push show page messages only while someone is signed in and the device is not off.
- Known limits: a device that was turned off before this update is added once more at its next start. The order of requests for one endpoint is kept within one server process. If a device is turned off, on and off again while one removal is still open, the first endpoint is forgotten; the server removes it when a message to it fails. If a browser refuses to end the subscription every time, Settings keeps offering only "off"; the server has stopped the messages by then. Ending a subscription without a connection still has to be tried on a real phone before the release.

## Version 2.16.0: Section question and training examples
Update Date: 2026-12-26

- Syllabus import: two optional fields at the top of the preferences step, for the section and the weekly classes. `syllabusPrefs.ts` puts them first in the preferences, for both ways of importing. With one of them filled in, neither the copied prompt, `detect-ambiguities` (new optional `ownClasses`) nor the fixed server question asks about the section again. Left blank, both prompts are exactly as before.
- Training examples: when a review from "Add or change with AI" is confirmed, `training.ts` sends the words, the shared list, the pasted answer and the confirmed changes to `POST /training-examples`. The changes use the format of the prompt with its short names, never internal ids. Only `TrainingExample.js` stores them, as text, so keys of an answer never become database keys. No route reads them.
- On by default. A missing `shareTraining` means on, and the model has no default, because Mongoose would write it on any `save()` and could undo an opt-out made at the same moment. The server reads the setting when an example arrives, not from the login token.
- Nothing is sent unless the line above the buttons was visible at the moment of confirming: not while the setting is loading, not offline, not after "Turn off", not in another account. Sending starts after the tasks are saved, is never waited for and never retried, and a failure shows nothing.
- Notes, places and times are not in the copied list, so they must not reach an example by another way. When the user corrects an existing task in the review, its note and place are included only if they are what the AI proposed. If the user typed something else there, no example is stored, because the text can hold parts of the old one. Guessing which part was typed leaked twice in review, so there is no guessing. There is also no example when a confirmed link or change cannot be written in the answer format.
- "Delete stored examples" in `TrainingCard.tsx` waits up to 10 seconds for an example that is still on its way, then cancels it.
- Limits: 256 KB per example (only on this path), 50 in 24 hours per account, 100 changes. The count is safe against simultaneous requests within one server process.
- `backup.js` includes `trainingExamples`. Older backups still restore, with an empty collection. Restoring a newer backup also brings back examples that were deleted since, and the setting of that time.
- Before training a model with answers of other companies' AIs, check their terms. The optional choice "Which AI answered?" is stored for this.
- Help Center: every text was compared with the app and about 20 were corrected, among them the map button, email messages, removing a saved account and task notifications, which were partly English in Chinese. Three texts that no page showed are gone. Walkthroughs show their question as the title instead of a file name.
- Known limits: the copied list shows a title without its styling. If the user corrects a title that contains a link, the example holds the address of the link too. Reminders made without a connection are not kept yet; this is planned for the next phase. No migration is required; the new index is built when the server starts.

## Version 2.16.0: Changing and deleting tasks by text
Update Date: 2026-12-25

- `taskEdits.ts` holds the six changes to existing tasks: `edit`, `editDay`, `skipDay`, `finish`, `reopen` and `delete`. It turns one change into the resulting task and the list of differences. The saving helpers in `tasks.ts` still do the work, so the result is the same as a change made by hand.
- `checkRows` applies the ticked rows in the order of the answer, each on the result of the ones before, and the same result is saved. When two rows change the same field, the first ticked one counts. Links are checked against the final result. A change of a single day is checked once, in its place in the answer, but against the series as it will be after all ticked changes of the whole series, so the review shows the times that are really saved.
- Every row remembers the edit time from the copied list. A task that has changed since then starts unticked, shows the current values, and can be ticked on purpose. Another change unticks it again. Confirm checks everything once more on the live list, also after the question about deletions.
- When the code of the list does not match, only additions are read. A wrong short name can therefore never hit another task. `delete` with a `day` is refused, because the AI may have meant `skipDay`.
- The prompt lists open tasks and what was finished in the last seven days. Notes, locations and times are never in it.
- An answer cannot give a task without a checkbox a last day more than 30 days ago, because `taskRetention.js` would remove it for good. The editor still allows it.
- Invisible and direction characters are removed from titles and places of an answer, so a title cannot look like another one.
- All changes of one Confirm go through one `setTasks` call and share one deletion id. "Undo deleting" brings back only the deleted tasks.
- Known limits: rows for a single day, finish, reopen and delete can be unticked but not edited in the review. Only deletions can be undone after confirming. When a whole series gets new times, a day with its own start or end keeps it, even if it then ends before it starts, as in the normal editor. The AI does not see times, so "an hour later" does not work. No migration is required.

## Version 2.16.0: Adding tasks by text
Update Date: 2026-12-25

- `textChanges.ts` reads a pasted answer, checks it and applies it, without any UI. The reader takes the last complete JSON object with a `changes` array and ignores text and code fences around it. Only the action `add` is known so far. Unknown fields and values are reported, never guessed, and never reach the task.
- `checkRows` runs when the answer is read, after every change in the review, and again on the live list at Confirm. If a ticked row can no longer be added, nothing is saved and the review shows why. All rows are added with one `setTasks` call.
- A step counts only while its bigger task exists or is ticked too. `listParents` stays the only rule for what can be a bigger task; two new tasks that support each other are refused. A row that looks like an open task starts unticked, but can be ticked.
- `taskRules.ts` holds the rules of the task editor, which `TaskDialog` now uses too. Two checks are stricter for text only (time format, and a repetition that ends before it starts), so that older tasks stay editable. `TaskDialog` has `unsaved` for tasks that are not in the list yet: it does not ask "This day only / Entire series".
- `changePrompt.ts` writes the prompt and keeps words, step and copied list for seven days per account in local storage. The list holds ids and edit times, and its random code stays the same while the list does. Notes and places are never in the prompt. The open tasks are offered only when `ensureTasksLoaded` says that all are there.
- `TextChangesDialog.tsx` and `TextChangesReview.tsx` are the window. It remembers the account it was opened for and saves nothing into another one. The pasted answer and the review are not kept after closing. Going back and checking the same answer again keeps corrections. Clicks are ignored for half a second after each step (`QuestionDialog` with `step`), so a double tap on "Check the answer" cannot press "Add".
- Limits against freezing and lost saves: an answer has at most 200,000 characters and 1,000 possible starts, a title or place 500 characters, a note 10,000. TaskTide's own prompt pasted by mistake is recognized by the title of its example.
- `App.tsx` removes old words at every start. `handleSetTasks` writes the saved list first, so a full browser storage stops the change before anything on the page has moved, and the window can say so.
- Plan has the button with a menu for the syllabus import and for anything else. The syllabus import is loaded when it is chosen, stays on Plan afterwards (`stayOnPage`), and says so when it cannot be loaded offline. `Add to Plan` on a reminder passes title and text in the navigation state; the reminder stays unchanged.
- `repeatText.ts` is the description of a repetition, taken out of `RoutineReviewDialog`.
- Known limits: editing, finishing and deleting by text follow in the next step. Edits made in the review are lost when the window closes. The walkthrough GIF is pending. No migration is required.

## Version 2.16.0: Recently deleted and restoring by an admin
Update Date: 2026-12-25

- `server.js`: `GET /tasks/deleted` and `POST /tasks/restore` for the user's own tasks (60 minutes), `POST /admin/deleted-tasks` and `POST /admin/restore` for admins (30 days, at most 200 ids in one request, the newest 1000 tasks in the list). The limits are part of the update filter. The username travels in the body, so it does not end up in access logs.
- The admin routes use `requireCurrentAdmin`, which loads the account by id and applies `resolveUserRole`. The older admin routes still use the role from the login token.
- `authenticateToken` and `optionalAuthenticateToken` refuse tokens of type `switch`. Only `/account-switch` accepts them.
- `RecentlyDeletedCard.tsx` and `AdminRestore.tsx` share `DeletedTaskGroups.tsx`. The time left is counted from the server's clock, not the device's. The list reloads after a restore, when the window comes back, and when an entry runs out.
- `deletedTaskRequest` in `storage.ts` sends waiting changes first, so a task deleted offline is listed and restoring cannot overtake an older change. Changes the server refuses are reported as usual.
- `authorizedRequest` ignores a 401 or 403 that belongs to an earlier login, so a late answer cannot sign out the next user. `SettingsPage` follows a change of account made in another window.
- A restore that got no clear answer reloads the tasks, because it may have worked.
- "Ask the admin" opens `/help?ask=restore`, which writes the question but does not send it. TaskTide does not notify the admin.
- Known limits: restoring needs a connection. A task deleted offline gets its hour when the deletion reaches the server. An account that registered while its name was in `ADMIN_USERNAMES` keeps the stored `ADMIN` role after the name is removed; README says how to take the rights away. No migration is required.

## Version 2.16.0: Undo after deleting
Update Date: 2026-12-25

- `useTaskDeletion.ts` is the one place that removes tasks for Plan, Day and Week: a task, a series, one day of a series, a whole syllabus and "Clear all". Each shows a message with Undo for five seconds. Week showed no message before. "This day only" now uses the same Undo and message as "Skip this one".
- Undo puts the copies from just before the deletion back with a new edit time, through the normal saving path. It works offline and after going to another page. Tasks that are in the list again are left alone.
- `storage.ts`: a waiting deletion keeps the change it replaced and sends it first, so the deleted copy on the server has the last edits. A version the server refuses, or answers with 500, does not stop the deletion. A task created and deleted offline is now sent too, so that it can be restored later.
- Every deletion has a shared id. A save of a task that was deleted on this page names those deletions, so Undo does not depend on the clock of the device. The names stay with the waiting save when later edits are merged into it.
- Deleting a syllabus sends waiting changes first and stops when one of its tasks cannot be sent. Its tasks are also taken off the screen and out of the saved list when the reload right afterwards fails. When the reply is lost, the reload shows whether the syllabus is gone, and then Undo is offered as usual.
- `server.js`: `saveNewTask` serves both create routes. It writes to a task that is not deleted or inserts one; a duplicate key means that a deleted copy exists, which is replaced only by a newer or named version. Fields the new version does not have are removed, except when a task was restored, so an event that is imported again does not get old skipped days back. This also fixes the event that was deleted, imported again, and gone after a reload.
- Deleting twice changes neither the time nor the id. `deletedAt`, `deletionId`, `restoredAt` and `restoredBy` in a task payload are ignored, and none of them is sent to the app.
- `getExpiredTaskFilter` is the one cleanup rule for the scheduler and for each request. The one per request now also removes tasks without a checkbox and tasks deleted more than 30 days ago. The scheduler now also removes old records with `done: true` and no `completedAt`.
- The calendar import in Settings names the deletions made on this page as well, and says when an event was left out because it was deleted later.
- When a waiting edit is refused while a syllabus is deleted, the same message says so. A separate message would be replaced at once.
- Day and Week close the editor after deleting a syllabus only if the question is still the same one. A question that was cancelled no longer closes the editor opened after it.
- `App.handleSetTasks` ignores calls from an earlier session, and Plan and Week use the session's message function, so a slow deletion cannot show its Undo to the next account.
- Known limits: only the last message is shown, so deleting two tasks quickly leaves Undo for the second one only. The first one can be brought back under Recently deleted in Settings. The server has to be updated before the app: with an old server, Undo leaves the task deleted. If the clock of a device is slow and the page was reloaded after deleting, importing the same event again can look older than its deletion. It is then not saved: Settings says so, Day shows it until the next reload. If the reply to deleting a syllabus is lost and the reload fails too, the app says that it could not confirm the deletion. Deleting again offers Undo; without that, the tasks may be gone at the next load. No migration is required; the new index is built when the server starts.

## Version 2.16.0: Syllabus window starts fresh
Update Date: 2026-12-25

- `SyllabusImportDialog` is now a thin shell that mounts `SyllabusWizard` with a new key for every opening. All state starts empty, so the long list of resets in `handleClose` is gone and late file text can only reach the closed window.
- The window cannot be closed while tasks are being saved, and Edit and Remove are off during that time. If the user leaves the page anyway, the result is shown as a message, and the app does not jump to Week.
- Leaving the page no longer stops an analysis. Its result is kept as the unfinished import if the same account is still signed in; after signing out, no further request is sent. If the AI has questions, or the analysis fails, the text is kept and offered in the first step, unless the window already has a review of the same import. Closing the window still stops the analysis and discards the import.
- Only one analysis runs at a time. Starting a new one, or pasting an answer by hand, stops one that was left behind.
- `syllabusUnfinished.ts` stores one unfinished import per account. Copies older than 24 hours are deleted for every account when the app starts and when the window opens. The old copy without an account is deleted too, because nobody can tell whose it is. An import that is being saved is not offered again until the save has failed, because resuming it would create every task a second time. A result that arrives while an untouched window is open is offered there; a window in use is not interrupted, and closing it keeps a result it never showed.
- Resuming puts the whole text back into the first step, also when it came from files.
- Known limits: study preferences are not restored, and closing or reloading the browser during an analysis still loses it. After a failed save, Resume starts from the original list, so earlier edits and removals in the review are gone. "Being saved" is only known to the open page: after a reload during a save the import is offered again, and adding it then can create the tasks twice if the first save did succeed.

## Version 2.16.0: Grouped imports
Update Date: 2026-12-25

- `importParent.ts` links the one-time items of an import to one parent: none, an existing item, or a new one. The new parent is undated in On the Horizon and is saved first in the same request or save. An imported item that is the chosen parent, or that the parent is linked below, keeps its own link, so an import cannot close a circle.
- `useCalendarImport.tsx` holds the calendar import for Day and Settings, which had two copies before. It reads the file, asks only when there are one-time events, and merges with the live list when Import is pressed. `ImportParentChoice.tsx` is the question itself and is shared with the review step of the syllabus wizard.
- One calendar file is handled at a time. The button is off from reading to saving, and a file that still arrives is refused with a message that names it, instead of replacing the first one. If the user leaves the page before the question can open, the same message is shown.
- Closing the syllabus wizard aborts its running analysis. A late answer used to be able to reach the next wizard.
- The merge runs before the parent is applied. An event left alone because of its deadline therefore keeps its old parent as well, and "No" keeps the parents of events imported before.
- The account is checked right before saving, without a wait in between, on Day, Settings and in the syllabus wizard. Only the calendar import in Settings did this before.
- The ids of the parent, the items and the syllabus batch are fixed when the question opens. If saving fails, the question stays open and trying again completes the same import. The choice is not written to the saved wizard draft, because that draft is not tied to an account.
- A new parent from a syllabus carries the `syllabusImportBatchId`, so deleting the whole syllabus removes it. An existing parent is never stamped or written. "No" sends `parentId: null` for syllabus items, because the server keeps the stored value of a missing field.
- `server.js`: the batch limit is 201, for 200 items and their parent. `/tasks/batch` accepts 1 MB, because 200 real calendar events with a parent are larger than the 100 kB default. The other routes keep the default.
- Help Center in both languages: workflow text, the walkthroughs "Add a step to a bigger goal" and "Group imported assignments" (GIFs pending), and five questions about steps and deadlines. The glossary gains "Step".
- Known limits: if a syllabus import is saved only in part and the user then switches from a new parent to something else, the first parent stays until the whole syllabus is deleted. Items are created again when the user goes back a step and generates them anew after a failed save, but they share one batch, so one delete removes all of them. After a reload the review starts a new batch. No migration is required.

## Version 2.16.0: Parent items and next steps
Update Date: 2026-12-25

- `plan.ts`: `buildPlan` first places every open task, then `linkRows` resolves the `parentId` links and fills in each row's `parent`, `steps` and `next`. A step is left out of its own section only when its parent is in On the Horizon or Long-Term Direction and the step is in the same or a farther section. Section counts are therefore the rows shown directly.
- A link counts when the parent is in the list, open, one-time and needs ticking. Links that are part of a circle are ignored for every member, so two devices linking two items to each other offline can never hide them. Links that do not count stay stored: reopening a ticked parent brings its steps back, and saving a step's title does not erase them.
- The nearest step is searched through the whole chain below an item, by planned day or deadline, then start time, then creation. Undated steps are used only when no step has a day. The time is shown with `Intl.RelativeTimeFormat`.
- `listParents` offers the parents a task may be given. It follows the stored links, also through finished items, so that reopening one cannot close a circle.
- `PlanPage` tracks the open row by its path (parent, step, and so on), because the same step can be listed under a parent and in its own section. Focus and note editing use the path; every action finds the task by id.
- `PlanCapture` is reused for "Add a step". Its text and date are kept by the page per parent, so they survive a refresh and closing the row, and they are offered on its own when the parent disappears. Unfinished text holds back the repeating-tasks screen.
- `TaskDialog` shows "Supports" when it is given `getTasks` (Plan, Day, Week), for one-time tasks that are not finished, and not in the syllabus review. The chosen parent is checked again when saving; if it is gone, the editor stays open. An untouched field saves the latest stored parent, so a link made on another device while the editor was open is kept.
- After a delete, focus moves on only once the confirmation has closed, because the closing dialog pulls focus back.
- Known limits: the server stores links without checking them against the other tasks, because offline changes can arrive in any order. Ignoring bad links while drawing is what keeps the page safe.

## Version 2.16.0: Deadlines
Update Date: 2026-12-25

- `Task.js` and `types.ts` gain `deadline` and `parentId`, both optional and only for one-time tasks. `parentId` is stored and checked here; its interface is described above. `normalizeTask` returns null for both on a repeating task, so the change reaches the server.
- `server.js`: `findTaskError` refuses a malformed deadline, a deadline before the last planned day of the same request, and a `parentId` that is empty, not text or the task's own id (for PUT the id in the address). `buildTaskUpdate` removes both fields when a task repeats. A request without the fields leaves the stored values, so an older open app does not erase them.
- `plan.ts` places an undated task by its deadline. `date` stays null, so Day, Week, Month, Stats, notifications and the exported calendar file are unchanged. The stored `horizon` is kept and applies again once the deadline is removed.
- `isAfterDeadline` in `tasks.ts` is shared by the editor, Plan, Day and the calendar import. Moving a task past its deadline is refused with a message that opens the editor. Undo of a move is refused if a deadline set meanwhile lies before the old day. "Move to" replaces the three undated choices with "No planned day" for a task with a deadline, because the deadline would put it back at once.
- `ics.ts`: importing a calendar file again keeps the deadline and the parent. An event that would now end after the deadline is left exactly as saved, the rest is imported, and the message names it. The alternative, moving the deadline, would change a value the user typed; saving it anyway would make the server refuse the whole file.
- `PlanRow.tsx` shows the deadline next to the planned day, and only once when both are the same day.
- Known limits: the server compares the deadline only with the days in the same request, because the app always sends the whole task. An app left open from before the update can therefore still save a day after the deadline. `findTaskWriteError` then accepts ticks and notes on that task as long as its days and deadline stay the same. The server must be deployed before or together with the app, otherwise it drops the new fields. No migration is required.

## Version 2.16.0: Choose which repeating tasks need ticking
Update Date: 2026-12-24

- Plan and Settings share `RoutineReviewDialog.tsx`. Each opening snapshots the rows and choices. Rows use plain titles, localized recurrence details (including month-day labels and Chinese list punctuation) and start times. The opening click guard cancels native checkbox activation as well as event propagation. Actions sit below the scrolling content, and the page keeps the phone navigation hidden through the exit transition.
- `tasks.ts` selects undecided repeating tasks through 30 days after their end, inclusive. Settings includes ended and decided tasks. Confirmation reads the live collection, changes only the setting and timestamp, and leaves concurrent decisions alone unless the user touched that switch in Settings. An unchanged collection bypasses the save path. Offline confirmations use the existing per-account task queue.
- `App.tsx` checks the loaded session, cache completeness, tour completion, release acknowledgement and both release centers. Automatic review requires an online server read for the current session. Cached fallback reads and disconnects clear review eligibility until the next successful read. If a reconnect happens during a read, App accepts a successful server response and retries a cached fallback immediately. Settings and an already-open review can still save offline. `PlanPage.tsx` waits for local editing, capture, menus and questions to finish. Dismissal uses the normalized task-cache account suffix and a memory fallback. Leaving Plan unmounts the review without acknowledging it. Settings does not acknowledge the automatic review.
- `OnboardingTooltip.tsx` reports completion on all exit paths and when it mounts with a completed tour, including after another tab finishes onboarding before login. The release announcement can now appear immediately after the tour. English and Chinese Help Center workflows, the review walkthrough, retention answers, README, glossary and release draft cover all four runs. The walkthrough GIF is pending. No migration is required.

## Version 2.16.0: Double clicks in the editors and "This day only" on Plan
Update Date: 2026-12-24

- `TaskDialog.tsx` stays on screen while it fades out, so the second click of a double click on Save, Add, Delete or a scope button ran again after the page had forgotten which task was edited, and the page saved a second copy. `save`, `saveWithScope`, `remove` and `removeWithScope` now do nothing once `open` is false.
- `ReminderDialog.tsx` had the same problem and saved a second reminder; `handleSave` has the same guard.
- `QuestionDialog.tsx` is a new wrapper around the MUI dialog that ignores pointer clicks, also on the backdrop, for 500 ms after it opens. The delete confirmation and both "This day only / Entire series" questions use it. At phone width their buttons lie exactly on those of the window before, so the second click of a double click on Save changed the whole series, and one on "Entire series" confirmed a deletion, without the question being read. On a desktop the second click hit the backdrop and closed the question. Keyboard activation (`event.detail` 0) is accepted at once. Tests that click such a window like a mouse call `readQuestion` first.
- `PlanPage.tsx` keeps the editor mounted while it fades out, as Week and Day do. Before, it vanished at once and the second tap on Save hit the phone navigation, which opened Reminders.
- `SyllabusImportDialog.tsx` keeps its item editor mounted during the fade for the same reason: at phone width the second tap on Save hit "Add N to Planner" and imported the whole list.
- Known limits: a second click later than the fade of a closing editor (about 195 ms) still reaches the page below. The question "Delete N old unfinished items?" and the repeat window are plain dialogs, so a double click opens and closes them.
- `PlanPage.tsx`: when a series became a one-time task on another device while its editor was open, "This day only" turned it back into a series without its tick, or deleted it. Saving, deleting and confirming now look at the live task first, change nothing and show the changed-elsewhere message, as Week and Day do.

## Version 2.16.0: Past tasks in Day, Week and Month
Update Date: 2026-12-24

- `taskLogic.ts` classifies calendar occurrences by their last scheduled day and the local day of rendering. Day and Month share the same daily list. Week carries each look on the FullCalendar event. The reminder timer still uses the active occurrence filter.
- `TodayPage.tsx` keeps past cards in section order across ticking and reopening. Finished cards retain focus, show read-only Note Markup and keep Modify and Map. Active counts open, missed and older unfinished cards.
- `MonthPage.tsx` ranks the past looks before taking three previews and connects each date button to its task list. `WeekPage.tsx` draws the missed outline inside the event bounds and uses normal priority colors for upcoming Schedule-Only events with old ticks. `priorities.ts` supplies the higher-contrast gray palette and `i18n.ts` supplies English and Chinese status text.
- Fixed an older data loss in `WeekPage.tsx`: saving and deleting used the task captured when the dialog opened, so a tick, a skip or a single-day note that arrived meanwhile was erased. Both now look the task up in the live collection first, as Day does. If the task stopped repeating meanwhile, "This day only" changes nothing in Week and Day and shows the changed-elsewhere message. Fields in the dialog itself still replace the live values (latest edit wins).
- The Day and Week editors resolve the selected occurrence from the normalized live series. `App.tsx` supplies Week with the current collection. Week resolves the source again on save and deletion so a pending dialog preserves incoming completion ticks and occurrence overrides. `tasks.ts` preserves the source record, including its timestamp, for unchanged single-day edits. No migration is required.

## Version 2.16.0: Missed repeating tasks and scheduled items on Plan
Update Date: 2026-12-24

- `app/plan.ts`: `recurringRow` gives a repeating task that needs ticking at most one row. It takes the latest scheduled day up to today first and only then looks at its tick or skip, so an older miss never comes back. Today's occurrence goes to Today, a missed one within 30 days to Overdue, and otherwise the next open one within 6 days to Later this week. A task that repeats every single day, including a weekly one on all seven days, never shows its next occurrence.
- A new group `scheduled` holds Schedule-Only tasks that run today, also when they carry an old tick. They are in no other group, so a coming appointment shows only in the calendar until its day. An undated task always counts as one that needs ticking.
- `PlanPage.tsx` shows the group as one line at the top of Today. The next start is the earliest one later than now among tasks that start today, so the second day of a trip never announces its start time again. `useMinute` replaces `useToday` and refreshes the line each minute.
- `readFolds` keeps every valid saved choice. Before, one missing key reset them all, which the new `scheduled` key would have caused for everyone.
- `PlanRow.tsx` and `TodayPage.tsx` draw no checkbox for these tasks. On Plan they offer Skip this one or Delete, but not Move to.
- Known limit until the review screen of Run 4: a class saved before this release still counts as needing ticking and can show once in Overdue.

## Version 2.16.0: Tasks that need ticking, saving and Stats
Update Date: 2026-12-24

- `Task.js` stores the optional Boolean `trackCompletion`. The three task write routes validate it before writing. Omission preserves a saved value on PUT, and null clears a decision. No migration is needed. Deploy the backend before or alongside the frontend.
- `taskRetention.js` expires open Schedule-Only one-time tasks by their last scheduled day. An empty or missing end falls back to the start. Override pruning and scheduled-day expiry use a 31-day UTC boundary to protect the last local day. Timestamp-based completion and soft-delete retention keep their existing cutoff.
- `tasks.ts` normalizes the setting, compares it for sync, saves it on the series for either editor scope, and preserves it on note edits. `TaskDialog.tsx` and `i18n.ts` provide the bilingual checkbox and retention text. Repetition selects the initial setting for a new task. A manual choice lasts for the dialog session.
- `ics.ts` merges a file with the live task collection in Day and Settings. Reimporting replaces calendar content and keeps decisions and ticks for the same task kind. `syllabusSchema.ts` sets the same creation defaults. Recurring imports start Schedule-Only.
- `taskLogic.ts` shares daily counts across Stats and Day. Old ticks count once, open Schedule-Only tasks do not count, and multi-day tasks count on their completion day or final scheduled day. The browser and `notificationScheduler.js` still notify for ticked Schedule-Only occurrences and respect skipped days.
- Old ticks do not lock notes on Schedule-Only cards: `useTaskNotes.ts` and `TodayPage.tsx` refuse a note only for a tick on a task that needs ticking. "Item removed" is shown only after the note was saved.
- "This day only" writes the setting to the series only when the checkbox was changed in that dialog, so an open dialog cannot undo a newer setting. Text that differs only by leading or trailing whitespace writes no day override.
- `moveTask` turns the setting on when the date is removed, and Undo on Plan restores it. The checkbox appears for a finished one-time task once a repeat is chosen.
- `App.tsx` remembers whether a task list has loaded in this session. Before a calendar import, `ensureTasksLoaded` reads the tasks again, so ticks from another device are kept, and stops with a message when no list has loaded or the account changed meanwhile. Merging with an empty or partial list would erase ticks and settings. Offline, the saved copy is used, also when it is empty.
- A saved copy written before any list loaded is marked in `tasktide_tasks_cache_partial_v1:<account>`. It is still shown offline, but an import does not trust it. The next successful read removes the mark.
- An import belongs to the login it started in. `ensureTasksLoaded` refuses it after a logout and `reloadChangedTasks` then loads nothing, and `importTasksFromIcs` calls `canSend` right before sending, so nothing goes out once an account switch has started. Day and Settings get a `showToast` that drops messages from an earlier login.
- `SyllabusImportDialog.tsx` keeps the setting of a draft edited with "This day only". A finished one-time task keeps its setting when a repeat is chosen and removed again.
- `TaskDialog.tsx` shows the stored map provider of an existing task, or Google when none is stored. Before, it showed the last one used on the device, and saving wrote it to the task. New tasks still start with the last one used.
- Backend test scripts preload `tests/helpers/no-env.js` to isolate test credentials and prevent dotenv from reading configuration files.

## Version 2.16.0: Plan as home page, Calendar, Day checkbox
Update Date: 2026-12-23

- `App.tsx`: `/` shows Plan and `/day` shows `TodayPage`. `/plan` and `/?date=` redirect and replace the history entry, so old links and bookmarks still work. Plan and Day are loaded with the app and open offline.
- Navigation has six entries. Calendar opens the last of Day, Week and Month used on the device (`tasktide_calendar_view_v1`), Week when nothing valid is stored or storage is blocked. The view switch is rendered outside `ChunkErrorBoundary`, so Day stays reachable when Week was never downloaded. It passes the current query string on, so Month opens on the month of the day shown.
- `TodayPage.tsx`: a checkbox on each card replaces Done, its question and Mark All Done (`ConfirmDoneDialog`, `ConfirmAllDoneDialog` removed). It ticks the day shown and keeps that day for Undo. Ticking, moving, editing, deleting and importing read the live task collection. Moving reuses `moveTask` from `app/plan.ts` and changes only the schedule.
- `useTaskNotes.ts` returns `noteEvents`, the note handling that Plan had, for both pages: a press on a control keeps the note focused, and the note is saved on mouseup before the click.
- `formatTaskTime` in `app/date.ts` shows a time that cannot be read as written, on Day and Plan. Before, such a time stopped Day from opening. Week shows such a task as an all-day task on each of its days, and uses one hour when only the end cannot be read. The editor compares start and end only when both can be read, so such a task can be saved.
- `MonthPage.tsx` uses the date in the address only as its first month. Before, every month change was reset to it, which the new switch would have made common.
- The tour points at Plan's capture field and the Up Next heading, which exist without tasks, and then at Calendar. The storage key is unchanged, so existing users do not see it again. If another page is opened first, the tour waits for Plan. `OnboardingTooltip.tsx` keeps looking for a target that loads slowly; before, it gave up after about half a second and the tour could not be finished. Its highlight stays inside the screen.
- The Help Center is rewritten around Plan in both languages, with three new walkthroughs and three new questions. Week's help button pointed at a topic that did not exist; it now opens the desktop or phone walkthrough.
- Known limit: the three new walkthroughs have no GIF yet.

## Version 2.16.0: Plan page, adding and moving
Update Date: 2026-12-23

- `PlanCapture.tsx` resolves date choices on submission and ignores IME acceptance and repeated Enter events. `PlanPage.tsx` retains section drafts through reloads. After pointer blur, a zero-delay timer on mouseup closes an empty field once the click has run, unless focus returned inside it. A release outside the window that never reaches the page can leave the field open. Multiline paste updates the tracked input value and caret so deleting the draft survives a redraw.
- `TaskDialog.tsx` normalizes its initial day before calling the one-time task factory shared with Plan. Plan uses compact date pills with 8 px above and between rows, vertically centered section add icons and matching capture and date fields. Its Move menu sits above the snackbar. Move notices share the row date formatter in `app/date.ts`, and Skip names today only when the occurrence is still on the current day.
- `app/plan.ts` moves tasks by calendar days, preserving times and duration. `PlanPage.tsx` and `PlanRow.tsx` provide section capture, a keyboard-accessible move menu and a date picker. The English and Chinese strings live in `i18n.ts`.
- Move Undo restores only changed schedule fields. Skip uses single-occurrence deletion and Undo restores only the selected day’s previous override. Both use the current task collection. Clear all snapshots the listed old tasks and rechecks their dates and completion before deletion.
- All actions go through App’s existing task diff and offline queue. Clear all produces individual soft deletes. No migration. The reconnect test exercises POST, PUT and DELETE with an in-memory server and checks that restoring an occurrence with no previous override sends an empty override map.

## Version 2.16.0: Plan page, reading and ticking
Update Date: 2026-12-23

- `app/plan.ts` groups tasks by calendar day and stored horizon. Multi-day items age from their last day. Done today reads local completion timestamps across every saved occurrence, including days outside the current repeat rule.
- `App.tsx` eagerly loads `PlanPage.tsx` at `/plan`. The page refreshes its local date on focus, visibility changes and a minute timer. Section and group folds are stored on the device under `tasktide_plan_open_v1`.
- `PlanRow.tsx` displays the occurrence's title, note, location and actions. Completion, Undo, editing and deletion use the live task collection and retain the selected occurrence date. A repeating item has no direct Delete, because the question would not say which days it means; Edit asks. Finished items show their note read-only. A multi-day item shows its first and last day, an overdue one its last day, and a start time that cannot be read is shown as written. Ordinary deletes use the existing queue. Syllabus batch deletion requires the server.
- `TodayPage.tsx` and Plan share `useTaskNotes.ts` for inline editing, checkbox lines and repeat scope. Plan offers the draft for copying when its details disappear.
- `TaskDialog.tsx` supports undated one-time tasks and retains the dialog's date and time inputs while switching modes. Undated tasks converted to a repeat start on the current local day. English and Chinese labels are in `i18n.ts`. No migration. A repeat that is tried and set back to none returns the task to its undated section. A one-time task that becomes repeating loses its completion time (`applySeriesEdit`); before, notes could not be saved on it until a reload.
- The second click of a double-click is ignored on a row's checkbox, because the next row has already moved under the pointer. While a note is being edited, pressing any control on the page keeps the focus in the note (`holdNoteFocus`). The note is saved when the button comes up (`saveHeldNote`), before the click arrives, so the rows do not move away under the first click. Saving during the click itself does not work: the redraw resets the checkbox and React drops its change event. A repeating item asks which days first and the click is dropped.
- Logging out removes open notices, including Undo and unsaved note text (`App.tsx`).
- Known limit: leaving the page with the browser's Back button while typing a note loses that text, on Day and on Plan.

## Version 2.16.0: Notification scheduler isolation and task write checks
Update Date: 2026-12-23

- Notification scans process users and their devices concurrently, preserve device order, and save each successful reminder in history. An ordinary delivery error is logged and the next reminder proceeds. A ten-second deadline ends delivery for that device for the scan. Counts reflect successful sends and saved endpoint removals.
- Web Push generates the request details. The HTTPS sender uses the response status, closes the response immediately, and closes the request at the scheduler deadline. HTTP 404 and 410 continue to remove expired subscriptions.
- The scheduler normalizes tasks once per user and shares occurrences by local date across devices. Reminders accept one- or two-digit hours and inherit the task title on changed days with an empty title. Titles use up to 500 characters and retain the English and Chinese defaults. Calendar date parsing uses the first ten characters. Legacy weekday and creation-date fallbacks remain in the scheduler and planner.
- Retention reads recurring tasks one at a time through a lean cursor that projects the task ID and changed days. The existing cutoff and cleanup rules apply.
- Task creation, batch import, and partial updates check field names and accept up to 1,000 changed days per task. A changed-day title may be text, null, or omitted. Subscription registration stores the resolved time zone name and defaults to UTC.

## Version 2.16.0: Tasks without a date, data only
Update Date: 2026-12-23

The editor cannot create an undated task yet, and no screen shows one until the Plan page exists. A syllabus import can create one.

- `Task.js` has an optional `horizon` (`NEXT`, `HORIZON`, `DIRECTION`). `date` may be `null`. No migration.
- `backend/server.js`: `findTaskError` checks every task of a POST, PUT or batch before anything is written or cleaned up. It answers 400 for an unknown `horizon`, a `date`, `endDate` or `beginDate` that is not a real `YYYY-MM-DD` day, and a `RECURRING` task without a start. An empty date counts as `null`. Older `PERMANENT` and `TEMPORARY` tasks may still have no start. A cleared date wins over a leftover `beginDate`. A recurring task that has its start only in `date` keeps it as `beginDate`.
- `normalizeTask`: a one-time task is undated when `date` is `null` or empty, or when it has no start at all. It then has `date: null`, no begin or end date, and empty times. The scheduler and the cleanup needed no change; tests cover `date: null`.
- `normalizeTask` drops the old `done` flag once it is turned into `completedAt`. Before, a reopened old task completed itself again on the next load.
- `completedTasksForDate` counts an undated completed task on the local day of `completedAt`, so Stats and streaks include it. Undated tasks never appear in Day, Week, Month, the overdue list or the calendar export.
- The server used to accept any text as a date, and syllabus imports did not check it. dayjs reads `2026-5-1` or `2026-05-01T23:59`, so such tasks were shown normally. With the new check, ticking one would be refused, and one odd date would refuse a whole import. `toYmd` therefore turns a readable date into `YYYY-MM-DD`: `normalizeTasks` for saved tasks, the cache and the offline queue, `transformDraft` for syllabus items, and `parseIcsDate` for calendar files.
- A date that cannot be read: a one-time task or syllabus item becomes undated (before, a one-time task dated `TBD` was shown on every day), a repeating syllabus item starts today, an unreadable end is dropped, and a calendar event without a readable start, or a changed day of a series without a readable `RECURRENCE-ID`, is skipped and counted. `toYmd` matches a fixed list of formats instead of letting dayjs guess: year first, month first (`5/1/26`), eight digits, and month names. Text without a day, such as `Fall 2026`, or with other words, such as `Week 5, May 2026`, is unreadable. A date with a time keeps the written day, without converting the time zone. The syllabus review does not point out a dropped date.
- `TaskDialog` does not save a date the server would refuse, such as a five-digit year. It no longer checks the hidden end date of a repeating task, so its start can be moved to a later day. The end time is always compared with the start time for a repeating task.
- Known limit: an old app version that is still open cannot save a task with a loosely written date until it is reloaded.
- Known limit: other values the database cannot store, such as an unreadable `completedAt`, still answer 500, and the change then stays in the queue.

## Version 2.16.0: Offline saving
Update Date: 2026-12-23

**Which edit is the latest**
- `backend/server.js` stores the time the user made the edit in `updatedAt` for POST, PUT and batch writes (`keepEditTime`, `timestamps: { updatedAt: false }`). Before, Mongoose replaced it with the time the server received the write, so a device's own earlier save could look newer than its next edit. A missing, invalid or future time falls back to the server time. No migration.
- A queued edit is skipped only if the saved task has a later `updatedAt`. Known limit: a device clock that is wrong can still change the order.
- `backend/taskRetention.js` compares plain values and writes with `timestamps: false`. Before, every recurring task with saved days got a new `updatedAt` on each cleanup.

**Saving (`frontend/src/app/storage.ts`)**
- Every task change is written to the account's stored queue first and sent from there, one at a time. A change therefore survives logout, an account switch, an expired login or closing the page. A change made online is sent at once without reading the task list. After a failure or a restart, the list is read once per flush for the comparison.
- Entries stay in the queue until the server answers. An API 400, a 413 (task over the 100 kB request limit), or the API's 404 "Task not found" on an update, removes the entry and is reported once. A delete answered with that 404 is done. After a 500 the entry stays queued and the entries behind it are still sent, so one bad task cannot block the rest. Any other failure stops the flush and keeps everything queued.
- A task has at most one waiting entry besides the one being sent. A newer change always replaces the waiting one, also after the send failed or was refused. A corrected version of a refused new task is sent as a new task.
- Only a change that can be sent at once skips the comparison with the server. An edit made after the login expired is compared.
- Deleting a task whose creation is still queued sends a delete, because the creation may have reached the server. A delete made while the creation is being sent follows it directly, without the comparison, so the task does not come back.
- Trade-off: a request that hangs holds back later changes until it fails.

**Accounts**
- The cache and queue are stored per account (`<key>:<username>`). Each window remembers the account it loaded (`activeAccount`). If the saved username no longer matches, nothing is sent and changes stay queued for the window's own account. The other window reloads.
- `pauseTaskSync` stops all requests while an account switch is running. After the switch, `saveSwitchedProfile` changes only the saved profile, so an edit made before the page reloads still goes to the old account's queue. `loadSession` asks again if another window changed the saved profile while it waited.
- Known limit: the server does not check which account a request was meant for. If it switched but the reply was lost or has not arrived yet, a page can still send as the old account.
- Data from older versions is stored without an owner. At the first start, its task list is copied for the saved profile, so an offline start still shows tasks. Before anything is sent, `claimLegacyChanges` compares the old list with the server's list. If they share a task, the old unsent changes to tasks in that list, and old deletions, join the account's queue. Anything else stays stored and unused. Imported events (`ics-…`) can have the same id in two accounts, so they also need the same creation time.
- Known limits for this old data: An old deletion names only an id, so in a browser shared by two accounts it can be sent for the wrong one. It then has no effect, except when both accounts imported the same calendar event and the old list does not contain it: that event is deleted. Changes of an account that has no saved task yet cannot be proven. New tasks that the old version could not send and had already dropped from its list are not recovered. If the update arrives during an account switch and the first load fails, the previous account's list can be shown until the next load, as before.
- `loadTasks` answers with the account's cached list when the login has expired, also on the first load.
- Waiting reminder changes are dropped at logout. Reminders have no queue.

**App and pages**
- `frontend/src/App.tsx` loads tasks and reminders independently. Focus, visibility and reconnect share one reload that waits for pending saves. A write, an import, a batch delete or a logout during a read makes it read again or discards the result.
- `saveTaskCollection` returns the same list when the edited task is gone. Today and Week then show `toast.taskAlreadyDeleted`. PUT matches only active tasks, and `deletedAt` in a task write body is ignored.
- `frontend/public/push-sw.js` also caches the scripts and styles named in `index.html` on install, so one online visit is enough to start offline.

## Version 2.16.0: Task cleanup and scheduling fixes
Update Date: 2026-12-22

- `backend/taskRetention.js` deletes only documents with expired completion or deletion timestamps. Occurrence override pruning still runs every six hours. `backend/notificationScheduler.js` adds `deletedAt: null` to the per-user task query, including older documents without that field.
- `backend/server.js` builds disjoint `$set` and `$unset` updates for PUT, POST and batch saves. PUT no longer relies on the ignored overwrite option and still returns 404 for an unknown ID. Stripped schedule fields and legacy `done` are cleared on write. One-time tasks retain an end date later than their start. `backend/migrations/strip-legacy-task-fields.js` preserves one-time end dates. No migration is required. Previously purged tasks and previously lost end dates cannot be reconstructed by this patch.
- `frontend/src/app/tasks.ts` compares the last scheduled day with today. `HelpPage.tsx` exposes the overdue and retention FAQs on mobile and desktop. `i18n.ts` explains both rules in English and Chinese.
- `collectDueNotificationsForSubscription` checks a one-time task’s start date before sending its timed push. `periodStatsForWindow` counts an unfinished one-time task on its normalized end date once that date is past. Recurring tasks still send a push and contribute to the overdue count per eligible occurrence. The scheduler and Stats behavior tests cover three-day tasks and recurring controls, including reporting windows that exclude the last day.
- Behavior tests in `task-retention.behavior.test.js` and `notification-scheduler.behavior.test.js` evaluate the actual queries with sift. `server.behavior.test.js` checks write operators and existing-ID saves. `tasks.behavior.test.ts` covers overdue boundaries and `help-page.behavior.test.tsx` opens the retention FAQ in both languages.

## Maintenance (no version change)
Update Date: 2026-12-22

- `backend/tests/email.behavior.test.js`: the forgot-password test set `EMAIL_HOST`, which the email service no longer reads, so the route returned 503. It now stubs `emailService.isEmailConfigured`, and the unused `EMAIL_HOST` save/restore is gone. No product code changed.
- `backend/tests/agents-doc.behavior.test.js`: removed the test that matched exact phrases in `.claude/skills/tasktide-agent-workflow`. That folder is gitignored, so the test could never pass on a fresh clone, and it failed whenever the wording changed.
- Root `npm test` stops at the first failing package, so these two failures had kept the frontend suite from running through it.

## Version 2.15.0
Update Date: 2026-12-02

- `NoteMarkup.tsx` handles line boundaries, lists and UTF-16 source offsets. `NoteMarkupParser.tsx` contains the Markdown plugins and restricted inline handlers. `loadNoteMarkupParser.ts` shares the dynamic import and clears a failed attempt. Marked segments show literal text until ready. A style must start and end on the same line. Existing strings need no migration. The production main entry is 119.00 kB gzip (113.20 before Note Markup, 171.93 with the eager parser). The on-demand parser is 57.67 kB gzip.
- Today and Reminders use `EditableNote`, `useNoteEditor` and `InlineNoteEditor` for desktop editing, source-position mapping, IME-aware shortcuts and blur handling. Today uses `saveTaskCollection` with the source task and occurrence date. Series edits preserve unrelated overrides. Switching windows keeps the textarea open while it retains document focus. Checklist text participates in source-position editing. The separate native checkbox accepts keyboard activation and ignores repeated clicks within a double-click. Checklist Undo reads the current collection and uses the scope selected for that card.
- `App.tsx` accepts optional toast actions and durations. Action toasts ignore clickaway and include an explicit close button. Undo expires after five seconds. Interrupted drafts have a separate in-memory queue and keep their copy action until copied or dismissed. If the clipboard API and selection fallback both fail, the app shell opens a read-only multiline dialog containing the full draft for manual copying. Task push notification titles and calendar display titles omit markers. Reminder copying and ICS serialization retain the source.
- `syllabusPrompt.ts` and `syllabusAnalysis.js` limit suggested formatting to bullets, links and bold. Both language resources include a complete markup reference. The two user-recorded walkthrough GIFs are pending at `/help-walkthroughs/how to style a note.gif` and `/help-walkthroughs/how to edit a note in place.gif`.

## Version 2.14.0
Update Date: 2026-12-01

- `frontend/src/app/clipboard.ts` extracts the clipboard writer from `frontend/src/pages/SyllabusImportDialog.tsx`. The fallback selects a temporary textarea, rejects if the copy command fails, and removes the textarea on either outcome. Both callers handle rejection.
- Reminder list filtering in `frontend/src/pages/ReminderPage.tsx` is unchanged: only active reminders appear. Each copy button has independent, resettable 1500 ms feedback. Raw copying preserves whitespace and style marks so pasted notes match the stored text. Blank notes copy as title only.
- `frontend/src/app/clipboard.behavior.test.ts` and `frontend/src/pages/ReminderPage.behavior.test.tsx` cover formatting, fallback failures, button placement, and feedback timing. `frontend/tests/help-center.behavior.test.ts` verifies the walkthrough audience and media path.
- `frontend/src/i18n.ts`, `frontend/src/app/helpCenter.ts`, and `frontend/src/pages/HelpPage.tsx` add bilingual guidance, a desktop walkthrough, and a clickable FAQ. **pending asset: walkthrough GIF** at `/help-walkthroughs/how to copy a reminder title and note.gif`.
- `README.md`, `RELEASENOTES.md`, and `frontend/src/app/releaseNotes.ts` describe reminder copying. `frontend/package.json` and `backend/package.json` declare 2.14.0.

## Version 2.13.0
Update Date: 2026-09-06

### Changes

**`backend/models/Task.js`**
- Added `deletedAt: { type: Date, default: null }` field to the Task schema.
- Added compound index `{ userId: 1, deletedAt: 1 }` matching the existing `completedAt` index pattern.

**`backend/server.js`**
- `DELETE /tasks/:id`: changed from `findOneAndDelete` to `findOneAndUpdate({ $set: { deletedAt: now } })`. Returns HTTP 200 with the updated task document instead of 204.
- `DELETE /tasks/batch/:batchId`: changed from `deleteMany` to `updateMany({ $set: { deletedAt: now } })`. Syllabus import batch delete is now a soft-delete.
- `GET /tasks`: added `deletedAt: null` to all user task query filters. MongoDB treats a missing field and explicit null as equivalent in equality queries — no document backfill needed.
- `POST /tasks` and `PUT /tasks/:id`: added type-specific payload stripping before writes. ONCE tasks no longer receive `beginDate`, `endDate`, `weekday`, `recurrence`, `occurrenceOverrides`, or `done`. RECURRING/PERMANENT tasks no longer receive `date`, `weekday`, or `done`.

**`backend/taskRetention.js`**
- `cleanupTaskRetention`: extended the hard-delete query from a single `completedAt` condition to a `$or` covering four cases: completed (`completedAt < cutoff`), soft-deleted (`deletedAt < cutoff`), forgotten with due date (`date < cutoffYmd`, no completion, no deletion), and forgotten undated (`date` absent, `createdAt < cutoff`, no completion, no deletion). `cutoffYmd` is the cutoff date formatted as YYYY-MM-DD for string comparison against the `date` field.
- `pruneExpiredOccurrenceCompletions` renamed to `pruneExpiredOccurrenceOverrides`. Logic changed from stripping only `completedAt` from entries older than 30 days to removing the entire override entry when the date key (YYYY-MM-DD) is older than the cutoff. This covers completed, deleted, and custom-edited occurrences.

**`backend/migrations/strip-legacy-task-fields.js`** (new)
- Standalone migration script run once manually with `node`. Strips legacy fields from existing documents: ONCE tasks lose `beginDate`, `endDate`, `weekday`, `recurrence`, `done`, and `occurrenceOverrides` (only if empty — safety guard). RECURRING/PERMANENT tasks lose `date`, `weekday`, `done`.

**`frontend/src/app/tasks.ts`**
- Added exported pure function `getOverdueTasks(tasks, today)`: returns ONCE tasks where `date < today` and `completedAt` is null.
- Added 30-day lower bound guard to the recurring occurrence generator: occurrences with a date more than 30 days before today are skipped.

**`frontend/src/pages/TodayPage.tsx`**
- Added Overdue section above the normal task list. Consumes `getOverdueTasks`, renders overdue tasks with a distinct badge. Overdue tasks are excluded from the main today list to avoid double-rendering.

**`frontend/src/i18n.ts`**
- Added bilingual overdue section label under `today.overdue`.
- Added FAQ entries q28 (overdue tasks explanation) and q29 (auto-cleanup explanation) in both English and Chinese.

**`frontend/src/types.ts`**
- Marked `done` field as optional on the `Task` type. Other removed fields were already optional.

### Design decisions
- Soft-delete via `deletedAt` on the Task document was chosen over instant hard-delete to give a 30-day manual DB recovery window. A tombstone collection was rejected because it would require a separate endpoint and query path. The offline sync queue sends `DELETE /tasks/:id` unchanged — the backend handler change is transparent (ADR-0007).
- `DELETE /tasks/:id` response changed from 204 to 200 with a body. Callers that ignore the response body are unaffected.
- The occurrence override pruner now removes entire entries rather than just `completedAt` to prevent `deleted: true` and custom-field overrides from accumulating indefinitely.
- Migration runs manually, not on server start, to give the operator control over when existing documents are migrated.

### Known limitations
- The `strip-legacy-task-fields.js` migration requires `MONGODB_URI` to be available in the environment at run time.
- There is no UI recovery flow for soft-deleted tasks — recovery is manual via direct database access only.

## Version 2.12.1
Update Date: 2026-05-16

### Changes

**`frontend/src/app/storage.ts`**
- `loadTasks`: Split into two separate try/catch blocks. The flush block now logs and continues on error rather than falling into the stale-cache return path. Only a failed server fetch falls back to LocalStorage cache. Previously, any exception from `flushPendingTaskSync` (including conflict detection) caused the function to return stale cached data even when the server was reachable.
- `flushPendingTaskSync`: Conflict entries detected by `assertPendingTaskSyncHasNoConflict` are now silently skipped (server version wins) instead of throwing. The conflicting entry is removed from the queue and the loop continues. This prevents the queue from being permanently blocked by a single conflict.

**`frontend/src/App.tsx`**
- `syncOfflineTaskChanges` (online-event handler): Removed the redundant direct `flushPendingTaskSync()` call. The handler now calls `reloadTasksFromServer()` directly, which internally calls `loadTasks()` → `flushPendingTaskSync()`. The old pattern called flush twice and suppressed the reload if the first flush threw.

**`frontend/tests/offline-storage.behavior.test.ts`**
- Updated the conflict-detection test to match new "server wins" behavior: `flushPendingTaskSync` now resolves (not rejects) on conflict, and the queue is cleared rather than preserved.

### Root Cause
HAR comparison (debug har/) showed both devices had identical server data (147 tasks, 19 reminders). The sync divergence was caused by `loadTasks` returning stale LocalStorage cache whenever `flushPendingTaskSync` threw — including on conflict errors — even though the server was fully reachable. Device 2 (fresh load with a pending queue conflict) was stuck on cached data while device 1 served fresh results.

### Note on "message channel closed" error
The "a listener indicated an asynchronous response by returning true, but the msg channel closed before a response was received" error in the HAR device's console is from a browser extension (Chrome Extension runtime messaging API), not TaskTide. `push-sw.js` has no `message` event listener. No code change required.

## Version 2.12.0, later part (called 2.15.0 at the time)
Update Date: 2026-05-09

### Changes

**`frontend/src/pages/TodayPage.tsx`**
- Removed the Today-page export ICS dialog wiring and `FileDownloadRoundedIcon` usage.
- Added `SyllabusImportDialog` and `SchoolRoundedIcon` imports.
- Replaced the Export ICS toolbar button with the Syllabus Import button.
- Added Today-page syllabus dialog state and reload/toast callbacks for successful imports.

**`frontend/src/App.tsx`**
- Replaced an empty catch block with an explicit return so the existing lint gate can pass.

**`frontend/src/i18n.ts`**
- Updated Help Center syllabus walkthrough text to point users to the main task view instead of Settings or the sidebar.

**`package.json`, `frontend/package.json`, `frontend/package-lock.json`, `RELEASENOTES.md`, `frontend/src/app/releaseNotes.ts`, `README.md`, `DEVLOG.md`**
- Bumped frontend version from `2.14.0` to `2.15.0`.
- Added public, in-app, README, Help Center, and maintainer notes for the Today-page syllabus import entry point.

### Design decisions
- Settings keeps ICS export available, while Today prioritizes the higher-frequency course planning action beside daily task controls.
- Successful syllabus imports trigger the existing optional task reload callback, matching the dialog integration pattern used elsewhere.

---

## Version 2.12.0, later part (called 2.14.0 at the time)
Update Date: 2026-05-09

### Changes

**`frontend/src/pages/SyllabusImportDialog.tsx`**
- Imported `serializePreferences` and `StructuredPrefs`.
- Added structured preference state for exam prep days, assignment prep days, skipped source types, and extra preference text.
- Reset structured preference state when the dialog closes.
- Changed the auto path to route from method selection to preferences, then consent.
- Replaced the single preference text area with numeric day inputs, selectable skip chips, and optional free text.
- Serialized structured preferences before building the manual prompt or sending the auto analysis request.

**`frontend/src/pages/SyllabusImportDialog.behavior.test.tsx`**
- Updated the auto ambiguity test to advance through the preferences step before sending to Claude.

**`frontend/src/app/helpCenter.ts`, `frontend/src/i18n.ts`**
- Updated Help Center walkthrough text so automatic syllabus import includes the new preference step.

**`frontend/package.json`, `frontend/package-lock.json`, `RELEASENOTES.md`, `frontend/src/app/releaseNotes.ts`, `README.md`, `DEVLOG.md`**
- Bumped frontend version from `2.13.0` to `2.14.0`.
- Added public, in-app, README, Help Center, and maintainer notes for structured syllabus preferences.

### Design decisions
- Structured inputs still serialize into the existing `studyPreferences` string so the prompt builder and draft generation API contract do not need to change.
- Skip chips store translated labels because the serialized prompt is user-facing natural language.

---

## Version 2.12.0, later part (called 2.13.0 at the time)
Update Date: 2026-05-09

### Changes

**`frontend/src/i18n.ts`**
- Added English and Chinese syllabus preference keys for exam prep days, assignment prep days, skip chips, free-text notes, and days placeholders.

**`frontend/package.json`, `frontend/package-lock.json`, `RELEASENOTES.md`, `frontend/src/app/releaseNotes.ts`, `README.md`, `DEVLOG.md`**
- Bumped frontend version from `2.12.1` to `2.13.0`.
- Added public, in-app, README, and maintainer notes for the structured preference translation keys.

### Design decisions
- Kept the original free-text preference strings in place while adding the structured labels, so existing screens remain valid during the wizard UI transition.

---

## Version 2.12.0, later part (called 2.12.1 at the time)
Update Date: 2026-05-09

### Changes

**`frontend/src/app/syllabusPrefs.ts`**
- Added `StructuredPrefs` and `serializePreferences` for converting structured syllabus preference fields into the existing natural-language prompt format.
- Added positive-integer parsing for exam and assignment prep day fields, singular day wording, skipped source labels, and optional free-text appending.

**`frontend/src/app/syllabusPrefs.test.ts`**
- Added eight focused unit tests covering blank inputs, exam prep, assignment prep, singular wording, skipped types, free text, joined output, and invalid day values.

**`frontend/package.json`, `frontend/package-lock.json`, `RELEASENOTES.md`, `frontend/src/app/releaseNotes.ts`, `README.md`, `DEVLOG.md`**
- Bumped frontend version from `2.12.0` to `2.12.1`.
- Added public, in-app, README, and maintainer notes for the structured syllabus preference serializer.

### Design decisions
- The serializer returns the same free-form string shape used by the current syllabus prompt builder, so downstream prompt and import code can remain unchanged.

---

## Version 2.12.0
Update Date: 2026-05-08

### Changes

**`backend/models/User.js`**
- Added `savedAccounts` to persisted user records with username and switch-token entries.

**`backend/server.js`**
- Added database saved-account upsert and switch-token generation helpers.
- Extended `/account-token` so a signed-in user adding another account creates A to B and B to A saved-account records.
- Added transitive propagation from B's existing saved accounts so A receives those connections and each connected account receives A.
- Added authenticated `GET /account-connections` for restoring database-backed saved-account links into the browser.

**`frontend/src/pages/SettingsPage.tsx`**
- Updated inline add-account handling to store `newConnections` returned by `/account-token`.

**`frontend/src/App.tsx`**
- Added account-connection loading after authenticated task and reminder hydration so server-synced saved accounts merge into local storage.

**`backend/tests/user-password.behavior.test.js`, `frontend/src/pages/SettingsPage.behavior.test.tsx`, `frontend/tests/app.behavior.test.tsx`**
- Added backend coverage for symmetric propagation, transitive propagation, authenticated connection fetch, and unauthenticated rejection.
- Added frontend coverage for storing returned `newConnections` and merging startup account connections into saved accounts.

**`frontend/package.json`, `RELEASENOTES.md`, `frontend/src/app/releaseNotes.ts`, `frontend/src/app/helpCenter.ts`, `README.md`, `DEVLOG.md`**
- Bumped frontend version from `2.11.1` to `2.12.0`.
- Updated user-facing release notes, in-app release notes, Help Center walkthrough guidance, public overview, and maintainer log for automatic saved-account linking.

### Design decisions
- `/account-token` still supports the existing secondary-account credential check, while signed-in requests also use the active session to persist account links.
- Switch tokens are regenerated during propagation so saved connections receive fresh 30-day switch credentials.
- The propagation caps each saved-account list at ten entries to match the frontend switcher limit.

---

## Version 2.11.1
Update Date: 2026-05-08

### Changes

**`frontend/src/pages/SettingsPage.tsx`**
- `handleSwitchAccount`: replaced `setSwitchOpen(false); onLoginSuccess()` with `window.location.reload()`. Root cause: `onLoginSuccess` calls `setIsAuthenticated(true)` which is already `true` after a switch, so the `useEffect([isAuthenticated])` that loads tasks/reminders never re-fires. A full reload reinitializes the app against the new session cookie.

**`frontend/src/pages/SettingsPage.behavior.test.tsx`**
- Updated account-switch test to stub `window.location.reload` via `vi.stubGlobal("location", ...)` and assert `reloadMock` called instead of `onLoginSuccess`.

---

## Version 2.10.1
Update Date: 2026-05-07

### Changes

**`frontend/src/pages/SettingsPage.tsx`**
- Added an account role chip beside the username chip using the existing stored session role helper.
- Added an admin-only Email Broadcast accordion inside the Account card after Change Password.
- Added broadcast subject, HTML body, and send-status state, then posts admin broadcasts to `/admin/email-broadcast` with included credentials.

**`frontend/src/i18n.ts`**
- Added English and Chinese account role labels.
- Added English and Chinese Settings admin email broadcast labels, placeholders, and status messages.

**`frontend/src/pages/SettingsPage.behavior.test.tsx`**
- Added role badge coverage for admin and non-admin sessions.
- Added admin broadcast submission coverage for endpoint, method, credentials, headers, and JSON body.
- Added non-admin coverage confirming the broadcast accordion is hidden.

**`package.json`, `frontend/package.json`, `frontend/package-lock.json`, `RELEASENOTES.md`, `frontend/src/app/releaseNotes.ts`, `DEVLOG.md`**
- Bumped workspace and frontend package versions from `2.10.0` to `2.10.1`.
- Added public and in-app release notes for Settings role visibility and admin broadcasts.

### Design decisions
- The broadcast tool is nested in the existing Account card because it is role-scoped account administration, while regular email preferences remain a separate user settings card.
- The broadcast form clears after successful send and keeps a local success or error state so admins get immediate feedback without changing other Settings workflows.

---

## Version 2.10.0
Update Date: 2026-05-06

### Changes

**`frontend/src/pages/SettingsPage.tsx`**
- Added a new settings page with Account, Language, Install App, Import Tasks, and Export Tasks sections.
- Moved syllabus import, ICS import, ICS export, install prompt handling, language switching, and logout access into the settings workflow.
- Replaced Account placeholders with a password-change accordion and saved-username account switch dialog.

**`frontend/src/App.tsx`**
- Added lazy `/settings` routing and Settings navigation entries for desktop and mobile.
- Removed language, install, syllabus import, and logout controls from the mobile top bar and desktop sidebar actions.
- Kept the browser install prompt capture in the app shell and passed the captured prompt into Settings.

**`frontend/src/app/ics.ts`**
- Added `importTasksFromIcs` to parse ICS files and save imported tasks through the batch task API.

**`frontend/src/i18n.ts`, `frontend/src/app/helpCenter.ts`**
- Added bilingual settings navigation and page strings.
- Updated onboarding targets so language and install guidance points to Settings.
- Added bilingual strings for password changes and account switching.

**`frontend/src/app/storage.ts`, `frontend/src/pages/LoginPage.tsx`**
- Added saved account helpers backed by the `savedAccounts` localStorage key.
- Stores only usernames, deduplicates case-insensitively, and caps the switcher list at five accounts.
- Adds the username to saved accounts after successful login.

**`backend/server.js`**
- Added `GET /user/me` for current account profile data.
- Added `PUT /user/password` with current-password verification and minimum new password validation.
- Added `PUT /user/email`, `POST /auth/forgot-password`, `POST /auth/reset-password`, and `POST /admin/email-broadcast`.

**`backend/emailService.js`, `backend/models/User.js`, `backend/package.json`**
- Added SMTP email service wrapper with graceful no-op behavior when `EMAIL_HOST` is missing.
- Added user fields for email preferences and bcrypt-hashed password reset tokens.
- Added `nodemailer` to backend dependencies; local install was blocked by registry DNS in this sandbox, so `backend/package-lock.json` could not be regenerated here.

**`frontend/src/pages/LoginPage.tsx`, `frontend/src/pages/ResetPasswordPage.tsx`, `frontend/src/pages/AdminEmailPage.tsx`**
- Added forgot-password request form to login mode.
- Added public reset password page at `/reset-password`.
- Added URL-only admin email broadcast page at `/admin/email`.

**`frontend/src/pages/SettingsPage.tsx`**
- Added Email Notifications section that loads current email preferences and saves opt-in changes.

**`frontend/src/app/helpCenter.ts`, `frontend/src/pages/HelpPage.tsx`, `frontend/src/i18n.ts`**
- Added walkthroughs for adding email, switching accounts, changing password, Settings import/export, and forgot-password reset.
- Added Q&A entries for moved language/install controls, password reset, and email notifications.

**`frontend/src/pages/SettingsPage.behavior.test.tsx`**
- Added behavior coverage for settings section rendering, language switching, and logout.

**`frontend/src/app/storage.behavior.test.ts`, `backend/tests/user-password.behavior.test.js`**
- Added storage helper coverage for empty, deduplicated, capped, and removed saved accounts.
- Added backend account route coverage for password change success, wrong current password, short new password, and current user profile.

**`backend/tests/email.behavior.test.js`, `frontend/src/pages/AdminEmailPage.behavior.test.tsx`**
- Added backend coverage for email preference validation, forgot-password privacy behavior, expired reset token handling, and non-admin broadcast rejection.
- Added frontend coverage for admin-only email page rendering.

**`package.json`, `frontend/package.json`, `backend/package.json`, `frontend/package-lock.json`, `backend/package-lock.json`, `RELEASENOTES.md`, `frontend/src/app/releaseNotes.ts`, `README.md`, `DEVLOG.md`**
- Bumped workspace, frontend, and backend versions to `2.10.0`.
- Added public and in-app release notes for the Settings page.

### Design decisions
- Settings owns dialogs and utility workflows so navigation surfaces stay focused on planner pages.
- `App.tsx` still owns `beforeinstallprompt` capture because the browser event is global and can fire before Settings is opened.

---

## Version 2.9.2
Update Date: 2026-05-06

### Changes

**`frontend/src/App.tsx`**
- Added `BeforeInstallPromptEvent` interface and `installPrompt` / `installFallbackOpen` state.
- Added `useEffect` that captures the `beforeinstallprompt` event and stores it (calling `preventDefault` so the browser doesn't auto-show its own mini-bar).
- Added `handleInstallApp` function: calls `installPrompt.prompt()` when available, otherwise opens a fallback dialog.
- Both Install app buttons (mobile `IconButton` and desktop `Button`) now call `handleInstallApp` instead of routing to `/help?topic=open-web-app-pc`.
- Added `Dialog` fallback at bottom of JSX: detects iOS via `navigator.userAgent` and shows platform-appropriate instructions.
- Added `Dialog`, `DialogActions`, `DialogContent`, `DialogTitle` to MUI imports.

**`frontend/src/i18n.ts`**
- Added `nav.installFallback.{title,ios,other}` keys (English + Chinese) for the fallback dialog.
- Replaced "This GIF shows..." text in `addTaskBrowser`, `quickAddWeekBrowser`, `addTaskWeekMobile`, `taskMap`, `openWebAppPc`, `resetNotificationsPc`, `exportIcs` with numbered step-by-step instructions (English + Chinese).
- Updated `guides.step6Desktop` and `guides.step6Mobile` to reflect the direct-install flow.

**`package.json`, `frontend/package.json`, `RELEASENOTES.md`, `frontend/src/app/releaseNotes.ts`, `DEVLOG.md`**
- Bumped version from `2.9.1` to `2.9.2`.
- Added public and in-app release notes.

### Design decisions
- `beforeinstallprompt` is captured eagerly on mount so the button works the instant the browser is ready; the event is cleared after `prompt()` to prevent double-trigger.
- iOS Safari does not support `beforeinstallprompt`; the fallback dialog gives the exact Share → Add to Home Screen steps rather than a generic error.
- The "already installed" case also falls into the fallback dialog with an explanation, keeping the button usable.

---

## Version 2.9.1
Update Date: 2026-05-06

### Changes

**`frontend/tests/confirm-delete-dialog.behavior.test.tsx`**
- Updated the syllabus delete action regression test to query the translated accessible button name instead of the i18n key.
- Updated the hidden-action assertion to look for translated syllabus delete button text.

**`frontend/tests/help-center.behavior.test.ts`, `frontend/tests/reminder-dialog.behavior.test.tsx`**
- Aligned test helper types with the stricter i18next and UUID typings used by the production build.

**`package.json`, `frontend/package.json`, `frontend/package-lock.json`, `RELEASENOTES.md`, `frontend/src/app/releaseNotes.ts`, `README.md`, `DEVLOG.md`**
- Bumped the workspace and frontend package versions from `2.9.0` to `2.9.1`.
- Added public and in-app release notes for the confirmation dialog test fix.

### Debugging observations
- The dialog correctly rendered `Delete all 3 syllabus tasks`, but the failing test searched for `dialog.deleteSyllabusAction`.

## Version 2.9.0
Update Date: 2026-05-06

### Changes

**`frontend/src/App.tsx`**
- Fixed the mobile bottom navigation width and item distribution with full-width layout, equal tab flex, smaller labels, safe-area padding, and a higher fixed layer above page content.
- Replaced `100vh` loading shells with `100dvh` and constrained the app shell against horizontal overflow.

**`frontend/src/main.tsx`**
- Replaced Inter with Plus Jakarta Sans through the global CSS baseline.
- Flattened the body background to `#f4f6fb`.
- Reduced MUI Card, Button, AppBar, BottomNavigation, Dialog, CardContent, input, focus, and touch-target defaults for the new flat design pass.

**`frontend/src/pages/TodayPage.tsx`, `frontend/src/pages/WeekPage.tsx`, `frontend/src/pages/MonthPage.tsx`, `frontend/src/pages/ReminderPage.tsx`, `frontend/src/pages/StatsPage.tsx`, `frontend/src/pages/HelpPage.tsx`**
- Updated page shells to use `100dvh`, `lg` desktop width, mobile zero side gutters where needed, and bottom padding for the fixed mobile navigation.
- Reduced heavy gradients and shadows on page sections and cards.
- Added mobile-safe overflow handling, including the Week mobile horizontal calendar pager.

**`frontend/src/components/TaskDialog.tsx`, `frontend/src/components/ReminderDialog.tsx`, `frontend/src/components/ConfirmDeleteDialog.tsx`, `frontend/src/components/ConfirmDoneDialog.tsx`, `frontend/src/components/ConfirmAllDoneDialog.tsx`, `frontend/src/components/ExportIcsDialog.tsx`, `frontend/src/components/HelpWalkthroughModal.tsx`, `frontend/src/pages/SyllabusImportDialog.tsx`**
- Standardized mobile dialogs to fullscreen behavior below `sm`.
- Updated dialog actions so buttons use 44px+ targets and stack full-width on phones.

**`frontend/src/pages/LoginPage.tsx`**
- Centered the auth card at a 400px maximum width.
- Set login fields to 48px minimum height and kept the submit button full-width at 48px.

**`frontend/src/app/helpCenter.ts`, `frontend/src/i18n.ts`**
- Added a mobile bottom navigation walkthrough.
- Updated the guided website steps and mobile layout Q&A to describe the fixed bottom navigation, safe-area spacing, horizontal Week behavior, and fullscreen mobile forms.

**`package.json`, `frontend/package.json`, `RELEASENOTES.md`, `frontend/src/app/releaseNotes.ts`, `README.md`, `DEVLOG.md`**
- Bumped the workspace and frontend package versions from `2.8.1` to `2.9.0`.
- Added public and in-app release notes for the mobile navigation fix and flat design refresh.

### Design decisions
- Kept the existing MUI component stack and route structure to avoid changing planner behavior, data models, API calls, or synchronization.
- Used theme-level defaults for repeated touch-target, focus, card, dialog, and typography behavior so page-level changes stay narrow.
- Preserved the mobile bottom navigation while adding safe-area spacing instead of replacing the navigation pattern.

### Trade-offs
- Some dense calendar labels and navigation labels remain smaller than normal body copy so the grid and six-tab mobile navigation can fit without horizontal page scroll.

## Version 2.8.1
Update Date: 2026-05-06

### Changes

**`backend/syllabusAnalysis.js`**
- Added deterministic section ambiguity detection before parsing Claude's ambiguity response.
- When syllabus text contains more than one section-like identifier, ambiguity detection now includes `Which section are you enrolled in?`.
- Tightened the Claude ambiguity prompt to explicitly ask which section applies when multiple sections, labs, tutorials, or section-specific schedules are present.
- Merges the deterministic section question with Claude questions, de-duplicates, and keeps the existing five-question cap.

**`backend/tests/syllabusAnalysis.detectAmbiguities.test.js`**
- Added regression coverage for multi-section syllabi where Claude returns `[]`.
- Added prompt coverage that section selection is explicitly prioritized.

**`frontend/src/app/releaseNotes.ts`**
- Added the in-app v2.8.1 update note for the section clarification fix.

**`README.md`, `RELEASENOTES.md`, `package.json`, `backend/package.json`, `backend/package-lock.json`, `frontend/package.json`, `frontend/package-lock.json`**
- Bumped version from `2.8.0` to `2.8.1` and documented the user-facing fix.

### Debugging observations
- The route was working, but ambiguity detection depended on Claude deciding that multiple sections were ambiguous.
- A syllabus with `Section A01` and `Section B02` could return no questions if Claude considered the excerpt clear enough.

### Design decision
- Section selection is now handled as a deterministic pre-check because choosing the wrong section directly changes generated lecture, lab, tutorial, and exam tasks.

## Version 2.8.0
Update Date: 2026-05-06

### Changes

**`backend/syllabusAnalysis.js`**
- Added `detectAmbiguities(text, overrideClient)` using `claude-haiku-4-5-20251001` with `max_tokens: 512`.
- Parses Claude text output as a JSON array of question strings and returns `[]` when parsing fails.
- Changed `generateDrafts()` from `claude-opus-4-7` at `32768` tokens to `claude-sonnet-4-6` at `8192` tokens.
- Replaced the draft-generation prompt with the shorter academic planning item extraction prompt requested for token optimization.
- Left `analyzeSyllabus()` unchanged.

**`backend/server.js`**
- Added authenticated ambiguity detection handlers for `POST /api/syllabus/detect-ambiguities` and the proxy-stripped `POST /syllabus/detect-ambiguities` path.
- Returns `{ questions }`, validates missing `extractedText` as `400`, and maps Claude provider errors to `503`.

**`frontend/src/pages/SyllabusImportDialog.tsx`**
- Added the `clarify` wizard step between consent and review.
- Automatic import now calls ambiguity detection before draft generation.
- If questions are returned, the wizard shows them with an optional clarification answer field and passes the answers into draft generation as `Clarifications: ...`.
- If ambiguity detection returns no questions or fails, automatic import continues directly to draft generation.
- Added the High Quality chip to the Analyze with Claude method option.

**`frontend/src/app/syllabusPrompt.ts`**
- Replaced the manual prompt with a two-step clarify-then-extract workflow.

**`frontend/src/app/syllabusJson.ts`**
- Moved pasted JSON validation out of the dialog module so the dialog file only exports the React component and still shares validation with tests.

**`frontend/src/App.tsx`**
- Added the stable toast setter to the `showToast` callback dependency list to satisfy the React hooks lint rule without changing callback behavior.

**`frontend/src/components/ChunkErrorBoundary.tsx`**
- Replaced the local fallback component function with a `Translation` render prop inside the existing class boundary so fast-refresh linting passes while preserving the offline chunk fallback UI.

**`frontend/eslint.config.js`**
- Allowed the class-based `ChunkErrorBoundary` export name for the fast-refresh rule because error boundaries must remain class components.

**`frontend/tests/syllabus-extraction.behavior.test.ts`**
- Removed an unused mock argument so the frontend lint command exits cleanly.

**Tests**
- Added `backend/tests/syllabusAnalysis.detectAmbiguities.test.js`.
- Added `frontend/src/pages/SyllabusImportDialog.behavior.test.tsx`.
- Updated prompt and auto-import behavior tests for the new clarify-first flow.
- Added direct coverage for `/syllabus/detect-ambiguities` because Vite rewrites frontend `/api/syllabus/detect-ambiguities` requests to that backend path in local development.

**Documentation and release metadata**
- Bumped frontend, backend, and workspace package versions to `2.8.0`.
- Updated release notes, in-app release notes, Help Center walkthrough content, README, and this development log.

### Design decisions
- Registered both `/api/syllabus/detect-ambiguities` and `/syllabus/detect-ambiguities` so direct backend tests and the Vite `/api` proxy path both resolve correctly.
- Kept clarification answers as appended study preferences to avoid expanding the draft-generation API contract.

## Version 2.7.3
Update Date: 2026-05-05

### Changes

**`backend/syllabusAnalysis.js`**
- Increased `max_tokens` from `8192` to `32768` in both `analyzeSyllabus` and `generateDrafts`. Root cause: the Claude API was hitting the token limit mid-way through generating the JSON tool input, returning `stop_reason: 'max_tokens'` with a truncated/empty `input: {}`. The SDK cannot parse the partial JSON, so `toolUse.input.tasks` was always `undefined`, producing `[]` silently.
- Added explicit `stop_reason === 'max_tokens'` guard after the API call in both functions. If truncation still occurs (e.g., for an extreme input), the route now returns 502 with a clear error instead of silently returning `[]`.

**`backend/tests/syllabus-analysis.behavior.test.js`**
- Added test: `analyzeSyllabus - max_tokens truncation throws claudeError`.

**`backend/tests/syllabus-generate.behavior.test.js`**
- Added test: `generateDrafts - max_tokens truncation throws claudeError`.

- Switched both functions from `client.messages.create()` to `client.messages.stream().finalMessage()`. Root cause: the Anthropic SDK v0.92 enforces a pre-request check — `(60min × max_tokens) / 128000 > 10min` — and throws "Streaming is required" before sending any request. With `max_tokens: 32768` the estimated time is ~15 min, triggering the guard. Using `.stream().finalMessage()` satisfies the SDK and returns an identical `Message` object with no parsing changes required.

### Design decision
`max_tokens: 32768` gives comfortable headroom for syllabi with ~100+ entries at ~200 tokens/task. The `.stream().finalMessage()` pattern is the SDK-recommended approach for large outputs; it streams internally and resolves to the same `Message` type so no response-parsing code changes were needed. The `stop_reason === 'max_tokens'` guard remains as a safety net for pathologically large inputs.

## Version 2.7.2
Update Date: 2026-05-05

### Changes

**`frontend/src/pages/SyllabusImportDialog.tsx`**
- Replaced the automatic Claude path request from `POST /api/syllabus/analyze` to `POST /api/syllabus/generate-drafts`.
- Sends `{ extractedText, studyPreferences }` so the automatic path uses the same stronger draft-generation backend flow as the newer syllabus import endpoint.

**`backend/syllabusAnalysis.js`**
- Broadened both AI prompts from "schedule events" to "academic planning items".
- Prompt now explicitly asks for exams, assignments, projects, quizzes, readings, labs, tutorials, lectures, office hours, prep work, and dated or recurring course obligations.

**`frontend/tests/syllabus-import.behavior.test.tsx`**
- Added regression coverage that automatic analysis posts to `/api/syllabus/generate-drafts` with `extractedText` and `studyPreferences`.

**`backend/tests/syllabus-analysis.behavior.test.js`**
- Added regression coverage that the legacy analysis prompt asks for broad academic planning items.

**`backend/tests/syllabus-generate.behavior.test.js`**
- Added regression coverage that draft generation asks for broad academic planning items.

**`frontend/src/i18n.ts`**
- Updated Help Center syllabus import Q&A copy in English and Chinese to explain the broader extraction scope.

**`frontend/src/app/releaseNotes.ts`**
- Added the in-app v2.7.2 update note for better automatic syllabus extraction.

**`README.md`**
- Updated the syllabus feature overview to mention the broader extraction scope.

**`RELEASENOTES.md`**
- Added the v2.7.2 client-facing release note.

**`package.json`, `backend/package.json`, `backend/package-lock.json`, `frontend/package.json`, `frontend/package-lock.json`**
- Bumped version from `2.7.1` to `2.7.2`.

### Design decisions
- Kept `/syllabus/analyze` in place for backward compatibility, but stopped using it from the current wizard automatic path.
- The stronger endpoint is preferred because it already accepts study preferences and was designed for draft generation rather than the earlier minimal analysis flow.

## Version 2.7.1
Update Date: 2026-05-05

### Changes

**`backend/syllabusAnalysis.js`**
- Loads `backend/.env` from the module directory so syllabus analysis sees `ANTHROPIC_API_KEY` even when the module is called outside `server.js`.
- Creates Anthropic clients with an explicit `apiKey` instead of relying on implicit environment discovery.
- Removed `thinking: { type: 'adaptive' }` from forced tool-use syllabus requests because Anthropic rejects thinking when `tool_choice` forces a tool call.
- `analyzeSyllabus()` now wraps Claude request failures with `claudeError` and preserves upstream status for route handling.

**`backend/server.js`**
- `/syllabus/analyze` now returns `502` for Claude provider failures instead of collapsing them into the generic `500` analysis failure response.

**`backend/tests/syllabus-analysis.behavior.test.js`**
- Updated provider failure coverage for `/syllabus/analyze` to expect `502`.
- Added regression coverage that forced tool-use requests do not include `thinking`.

**`backend/tests/syllabus-generate.behavior.test.js`**
- Added regression coverage that `generateDrafts()` forced tool-use requests do not include `thinking`.

**`frontend/src/app/releaseNotes.ts`**
- Added the in-app v2.7.1 update note for the syllabus auto-analysis fix.

**`frontend/src/i18n.ts`**
- Updated Help Center Q&A copy in English and Chinese to point users to the manual prompt path when automatic syllabus analysis is unavailable.

**`README.md`**
- Added `ANTHROPIC_API_KEY` to the backend `.env` setup example.

**`RELEASENOTES.md`**
- Added the v2.7.1 client-facing release note.

**`package.json`, `backend/package.json`, `backend/package-lock.json`, `frontend/package.json`, `frontend/package-lock.json`**
- Bumped version from `2.7.0` to `2.7.1`.

### Debugging observations
- `backend/.env` contained `ANTHROPIC_API_KEY`, and a direct SDK call succeeded after loading dotenv.
- The failing syllabus request returned Anthropic HTTP 400: thinking cannot be enabled when tool use is forced.
- After removing `thinking`, a live minimal syllabus analysis returned one draft with a description.

## Version 2.7.0
Update Date: 2026-05-05

### Changes

**`frontend/src/app/syllabusPrompt.ts`**
- Added an explicit prompt rule requiring every generated syllabus task to include a concise `description`.
- Description guidance asks for one useful sentence drawn from syllabus context, including topics, deliverables, grading weight, preparation, location context, or confident AI-suggested study context.

**`backend/syllabusAnalysis.js`**
- Added `DESCRIPTION_REQUIREMENT` and injected it into both `analyzeSyllabus()` and `generateDrafts()` Claude prompts.
- Keeps manual prompt and backend prompt behavior aligned without changing the `SyllabusTaskDraft` schema or task transformation.

**`frontend/tests/syllabus-prompt.behavior.test.ts`**
- Added regression coverage that the manual prompt requires a concise description for every extracted task.

**`backend/tests/syllabus-analysis.behavior.test.js`**
- Added regression coverage that `/syllabus/analyze` prompt construction requires concise descriptions.

**`backend/tests/syllabus-generate.behavior.test.js`**
- Added regression coverage that `generateDrafts()` prompt construction requires concise descriptions.

**`frontend/src/i18n.ts`**
- Updated Help Center manual syllabus walkthrough and Q&A copy in English and Chinese to explain that AI-generated tasks should include short descriptions and can be edited during review.

**`frontend/src/app/releaseNotes.ts`**
- Added the in-app v2.7.0 update note for clearer syllabus task details.

**`README.md`**
- Updated the feature overview to mention concise AI-generated task descriptions during syllabus import.

**`RELEASENOTES.md`**
- Added the v2.7.0 client-facing release note.

**`package.json`, `backend/package.json`, `backend/package-lock.json`, `frontend/package.json`, `frontend/package-lock.json`**
- Bumped version from `2.6.0` to `2.7.0`.

### Design decisions
- `description` remains schema-optional so older pasted JSON and existing saved drafts still validate.
- The fix is prompt-level because the observed failure is AI output omission, not task transformation loss. Existing transformation already preserves `draft.description` when present.

## Version 2.6.0
Update Date: 2026-05-05

### Changes

**`.claude/skills/tasktide-agent-workflow/SKILL.md`**
- Changed the quick-start workflow so implementation and test work must route to Codex.
- Changed the Claude Code Codex plugin guidance so `/codex:rescue --background` is required for implementation, bug investigation, and tests when the plugin is available.
- Changed the no-plugin fallback so running the generated Codex prompt remains the required next action.

**`.claude/skills/tasktide-agent-workflow/REFERENCE.md`**
- Updated the detailed TDD and Codex handoff rules so Claude must not treat Codex execution as optional for implementation or tests.
- Updated the unavailable-plugin fallback to require manual Codex execution as the next action.

**`backend/tests/agents-doc.behavior.test.js`**
- Added regression coverage for mandatory Codex execution wording in the TaskTide agent workflow skill and reference.

**`frontend/package.json`**
- Added `mammoth` dependency for client-side Word document (.docx) text extraction.

**`frontend/src/app/syllabusExtraction.ts`**
- Added `extractDocx(file)` using `mammoth.extractRawText` with `arrayBuffer` input (browser-compatible path).
- Routed `.docx` extension to `extractDocx` in the `extract` dispatch function.

**`frontend/src/pages/SyllabusImportDialog.tsx`**
- Added `uploadedFiles: File[]` state to track queued files separately from paste text.
- Removed immediate navigation on file select — files now appear as removable `Chip` elements; extraction and navigation happen on Next click.
- `handleFileChange` is now synchronous: validates extensions immediately, adds valid files to `uploadedFiles`, shows `fileTypeError` for unsupported types without calling `extract`.
- `handleContinueUpload` is now async: extracts all queued files in parallel via `Promise.all`, combines results with paste text using `\n---\n` separator, then navigates to method step.
- "Next" button disabled when both `uploadedFiles` is empty and `pasteText` is blank.
- File input updated to `accept=".pdf,.csv,.docx"` and `multiple`.
- `handleClose` resets `uploadedFiles` and `extracting` state.

**`frontend/src/i18n.ts`**
- Updated English and Chinese syllabus import copy so the upload button, walkthrough, and Q&A mention PDF, CSV, and DOCX files.

**`frontend/tests/syllabus-extraction.behavior.test.ts`**
- Added `vi.mock("mammoth", ...)` returning mocked `extractRawText`.
- Replaced the "DOCX throws" test with a "DOCX extracts plain text" test.
- Kept the "xlsx throws" test.

**`frontend/tests/syllabus-import.behavior.test.tsx`**
- Updated "triggers auto analysis when file uploaded" test to click Next after upload (file no longer auto-navigates).
- Updated "shows file type error" test to remove the `extract` mock (error is now thrown from extension check, not from extract).
- Added coverage for the upload button copy listing PDF, CSV, and DOCX support.
- Added: "Next button enabled when a file is queued but paste text is empty".
- Added: "uploaded files appear as removable chips; removing a chip disables Next again".

### Design decisions
- Files are not extracted on select to keep the UI responsive. Extraction runs on Next click, allowing the user to review their queue first.
- Unsupported types are rejected at the extension-check level (in the dialog), not at the extraction level. This gives immediate feedback without an async round-trip.
- `pasteText` state tracks only what the user typed; `extractedText` holds the combined result after Next is clicked. This keeps the two sources independent and makes draft serialization straightforward (File objects can't be serialized to localStorage; combined text can).

## Version 2.5.2
Update Date: 2026-05-05

### Changes

**`frontend/src/pages/ReminderPage.tsx`**
- Split reminder completion away from the create/edit `upsert` helper.
- Root cause: completing a reminder reused `upsert`, which derived the toast from dialog edit state. When no edit dialog was active, completion was classified as create and showed "Reminder created".
- Fix: completion now updates the matching reminder directly and shows a dedicated completion toast.

**`frontend/src/i18n.ts`**
- Added `toast.reminderDone` in English and Chinese.

**`frontend/tests/reminder-page.behavior.test.tsx`**
- Added regression coverage asserting reminder completion shows "Reminder completed" and does not show "Reminder created".

## Version 2.5.1
Update Date: 2026-05-05

### Changes

**`frontend/src/components/TaskDialog.tsx`**
- Added `props.open` to the `base` `useMemo` dependency array.
- Root cause: the `base` memo computed a fresh UUID for create mode once and cached it. When the dialog closed and reopened with no other prop changes, `base` did not recompute, so the same UUID was reused. `saveTaskCollection` then filtered out the existing task with that UUID before appending the "new" task, silently replacing the previously created task.
- Fix: adding `props.open` forces `base` to recompute on every open, guaranteeing a unique id per create session.

**`frontend/tests/task-dialog.behavior.test.tsx`**
- Added regression test: opens the dialog twice in create mode (simulate close → reopen) and asserts that each saved task gets a distinct id.

## Version 2.5.0
Update Date: 2026-05-05

### Changes

**`frontend/src/pages/SyllabusImportDialog.tsx`**
- Refactored step model from `number + consentText` to a named `WizardStep` union type: `upload | method | preferences | prompt | paste | consent | review`.
- Added `method` step: two option buttons let the user pick Manual (copy prompt) or Automatic (send to Claude).
- Added `preferences` step (manual path): optional free-text field appended to the generated prompt.
- Added `prompt` step (manual path): displays the full generated prompt in a scrollable `<pre>`, with a one-click copy button and a privacy disclosure ("Nothing is sent anywhere").
- Added `paste` step (manual path): JSON textarea + `validatePastedJson` (exported pure function) that runs `SyllabusTaskDraftSchema.safeParse` per item and surfaces field-level errors without clearing input.
- Fixed silent swallow of `extract()` errors on file upload — unsupported types (e.g. `.xlsx`) now display the error message from `syllabusExtraction.ts` in an `Alert`.
- `goBack()` tracks `wizardMode` ("manual" | "auto") so Back from review returns to `paste` (manual) or `consent` (auto).
- `SavedDraft` shape extended: `wizardStep: WizardStep`, `extractedText`, `studyPreferences` fields added; `step: number` removed.

**`frontend/src/app/syllabusPrompt.ts`**
- `buildSyllabusPrompt(text, preferences?)` — added optional `preferences` parameter injected as a "User preferences:" block before the syllabus text.

**`frontend/src/i18n.ts`**
- Added 16 new en+zh key pairs under `syllabus.*`: `next`, `fileTypeError`, `methodTitle`, `methodManual`, `methodManualDesc`, `methodAuto`, `methodAutoDesc`, `preferencesTitle`, `preferencesLabel`, `preferencesPlaceholder`, `preferencesHint`, `promptTitle`, `promptPrivacy`, `promptCopy`, `promptCopied`, `promptNext`, `pasteJsonTitle`, `pasteJsonLabel`, `pasteJsonNext`, `pasteJsonError`.
- Updated `q20` answer (en + zh) to describe both manual and auto paths.
- Added `walkthroughs.syllabusManual` (en + zh): step-by-step guide for the manual import flow.

**`frontend/tests/syllabus-wizard.behavior.test.ts`**
- Updated `SavedDraft` type to match new schema (`wizardStep`, `extractedText`, `studyPreferences`).
- Added `validatePastedJson` test suite: covers invalid JSON syntax, non-array top-level, missing required fields, mixed valid/invalid items, fully valid arrays, and empty arrays.

**`frontend/tests/syllabus-import.behavior.test.tsx`**
- Rewrote `analyzeWithConsent` helper to go through the new method-select step.
- Updated all existing auto-path tests to use "Next" → "Analyze with Claude" → "Send to Claude" flow.
- Added test: Back from review (auto) returns to consent; Back from review (manual) returns to paste.
- Added manual path describe block: walks preferences → prompt → paste; tests privacy disclosure, clipboard write, invalid JSON errors (field-level), schema validation errors, valid JSON advancing to review.
- Added test: unsupported file type (`.xlsx`) shows the "export to CSV first" error alert.

## Version 2.4.1
Update Date: 2026-05-05

### Changes

**`AGENTS.md`**
- Added root Codex agent instructions covering comment format, versioning, release notes, Help Center structure, README expectations, development log expectations, and test requirements.

**`package.json`** / **`frontend/package.json`** / **`backend/package.json`**
- Aligned package versions to `2.4.1`.

**`frontend/package-lock.json`** / **`backend/package-lock.json`**
- Aligned root package metadata versions to `2.4.1`.

**`RELEASENOTES.md`**
- Added the `2.4.1` client-facing update entry.

**`frontend/src/app/releaseNotes.ts`**
- Added the in-app `v2.4.1` release history entry.

**`frontend/src/i18n.ts`**
- Improved the Help Center website flow copy to point users back to Updates and Help when workflows change.
- Added a Common Q&A entry explaining where users can see recent updates.

**`frontend/src/pages/HelpPage.tsx`**
- Added the syllabus import and recent updates FAQ entries to the rendered Help Center FAQ list.

**`backend/tests/agents-doc.behavior.test.js`**
- Added behavior coverage that verifies `AGENTS.md` exists and retains the required operating sections.

### Design decisions
- Used `AGENTS.md` as the canonical filename because Codex agents discover that file convention automatically.
- Treated the missing agent instruction file as a patch-level process/documentation fix.
- Kept the Help Center update user-facing by directing users to Updates and Help instead of exposing internal implementation details.

### Known limitations
- `AGENTS.md` documents repository expectations but cannot enforce every required update by itself; tests cover its presence and required sections.

## Version 2.4.0
Update Date: 2026-05-04

### Changes

**`backend/models/Task.js`**
- Added `syllabusImportBatchId: { type: String }` field to task schema.
- Added compound index `{ userId: 1, syllabusImportBatchId: 1 }` for efficient batch-scoped queries.

**`backend/server.js`**
- Added `DELETE /tasks/batch/:batchId` route (JWT required). Calls `Task.deleteMany({ userId, syllabusImportBatchId: batchId })` and returns `{ deleted: N }`. Placed before `DELETE /tasks/:id` so Express route precedence is correct.

**`frontend/src/types.ts`**
- Added `syllabusImportBatchId?: string` to the `Task` type.

**`frontend/src/app/storage.ts`**
- Exported `deleteSyllabusBatch(batchId: string)` — calls `DELETE /api/tasks/batch/:batchId`, throws on non-ok so callers handle errors explicitly (no offline retry queue for batch ops).

**`frontend/src/pages/SyllabusImportDialog.tsx`**
- `handleConfirm()` now generates `crypto.randomUUID()` and stamps each task with `syllabusImportBatchId` before calling `callBatchImport`. UUID is frontend-generated so no backend changes were needed to the import route.

**`frontend/src/components/ConfirmDeleteDialog.tsx`**
- Added optional props `syllabusTaskCount?: number` and `onDeleteSyllabus?: () => void`. When `onDeleteSyllabus` is provided, a "Delete all N syllabus tasks" warning button appears between Cancel and Delete. This does not affect the existing delete flow for non-syllabus tasks.

**`frontend/src/pages/TodayPage.tsx`** / **`frontend/src/pages/WeekPage.tsx`**
- Added `reloadTasks?: () => Promise<void>` prop to both pages (wired from App.tsx's `reloadTasksFromServer`).
- Added `removeSyllabusBatch(batchId)` function: calls `deleteSyllabusBatch`, then `reloadTasks()` to replace local state from server — avoids queue-poisoning that would occur if `setTasks` were used after bulk server-side delete.
- `ConfirmDeleteDialog` now receives `syllabusTaskCount` (count of tasks in same batch) and `onDeleteSyllabus` (calls `removeSyllabusBatch`) when the selected task has `syllabusImportBatchId`.

**`frontend/src/App.tsx`**
- Passes `showToast` and `reloadTasks={reloadTasksFromServer}` to `WeekPage` (previously missing both).
- Passes `reloadTasks={reloadTasksFromServer}` to `TodayPage`.

**`frontend/src/i18n.ts`**
- Added `dialog.deleteSyllabusHint`, `dialog.deleteSyllabusAction` (en + zh).
- Added `toast.syllabusDeleted`, `toast.syllabusDeleteFailed` (en + zh).

### Design decisions
- **Frontend UUID generation**: Avoids changing the batch import API shape and keeps the implementation minimal.
- **`reloadTasks` after batch delete**: If we instead called `setTasks(tasks.filter(...))`, App.tsx would diff and fire `DELETE /tasks/:id` for each removed task. Those tasks are already gone (→ 404), which `deleteTask()` handles by enqueuing a retry — poisoning the offline sync queue. Reload from server sidesteps this entirely.
- **Route ordering**: `DELETE /tasks/batch/:batchId` must be registered before `DELETE /tasks/:id` so Express does not match the literal string `batch` as the `:id` parameter.

## Version 2.3.0
Update Date: 2026-05-04

### Changes

**`backend/server.js`**
- Added `POST /syllabus/generate-drafts` (JWT required). Receives `{ extractedText, studyPreferences }`, calls `syllabusAnalysis.generateDrafts()`, returns validated `SyllabusTaskDraft[]`. Returns 400 on missing body, 422 on schema validation failure, 502 on Claude API error. Distinct from `/syllabus/analyze` (no studyPreferences, generic 500).
- Added `BATCH_IMPORT_MAX = 200` constant and guard to `POST /tasks/batch` — returns 400 with message if exceeded.

**`backend/syllabusAnalysis.js`**
- Added `generateDrafts(extractedText, studyPreferences, overrideClient)` — includes studyPreferences in prompt, generates prep tasks for high-priority items. Throws `{ claudeError: true }` on Anthropic API failure, `{ validationError: true }` when all returned tasks fail schema validation.
- Exported `generateDrafts` alongside existing `analyzeSyllabus`.

**`frontend/src/pages/SyllabusImportDialog.tsx`** (updated)
- Full review screen (step 1): one `Card` per `ReviewItem` showing `sourceText`, `sourceType` chip, `confidence: "low"` chip, title, Edit (opens `TaskDialog`), and Delete/Restore toggle.
- Consent gate: clicking Analyze sets `consentText` state — shows the full text to be sent before any API call fires. Confirmed → `runAnalyze(text)`. Cancelled → returns to step 0, no fetch.
- LocalStorage persistence: `saveDraft()` called after successful analyze (step→1), `clearDraft()` called on confirm success and on close/cancel. `loadDraft()` on open checks 24h TTL — expired drafts silently removed. `pendingResume` state shows Alert with Resume/Start Fresh buttons.
- `handleConfirm()` calls `clearDraft()` before the batch API request succeeds.
- `handleClose()` clears all state including `consentText` and `pendingResume`.

**`backend/tests/batch-import.behavior.test.js`** (updated)
- Added stub for `Task.deleteMany` in tests that call the batch route (needed because `cleanupTasksForUser` runs before `updateOne`).
- Added test: batch exceeding 200 tasks returns 400.

**`backend/tests/syllabus-generate.behavior.test.js`** (new)
- 5 behavior tests: unauthenticated 401, missing extractedText 400, successful response 200, Claude API failure 502, schema validation failure 422.

**`frontend/tests/syllabus-import.behavior.test.tsx`** (updated)
- Added `analyzeWithConsent()` helper — clicks Analyze, waits for consent gate, clicks "Send to Claude".
- Added 2 new tests: consent gate shows text before API call; cancelling consent gate returns to step 1 without calling fetch.
- Updated all existing flow tests to go through the consent gate.
- Added `localStorage.clear()` in `beforeEach` to prevent resume prompt from appearing in unrelated tests.

**`frontend/tests/syllabus-wizard.behavior.test.ts`** (new)
- 6 unit tests for `loadDraft`/`saveDraft`/`clearDraft` logic: null when empty, returns within TTL, discards after 24h, clears on remove, persists step-1 state, handles invalid JSON.

**`frontend/src/i18n.ts`** (updated)
- Added syllabus keys: `reviewHeader`, `confidenceLow`, `editItem`, `deleteItem`, `restoreItem`, `confirmImport_one/other`, `importing`, `importSuccess_one/other`, `confirmError`, `resumePrompt`, `resume`, `startFresh`, `consentTitle`, `consentBody`, `consentConfirm`, `consentCancel` (en + zh).
- Updated `q20` help center answer (en + zh) to describe consent gate, review screen, and 24h session save.

## Version 2.2.0
Update Date: 2026-05-04

### Changes

**`frontend/src/pages/SyllabusImportDialog.tsx`** (new)
- Two-step wizard dialog: step 0 accepts paste text or file upload; step 1 shows the extracted draft count (placeholder for full review in #8).
- `callAnalyze(text)` — `POST /api/syllabus/analyze`, throws on non-ok responses.
- `handleAnalyze(input: string | File)` — calls `extract()` when input is a File, then `callAnalyze()`; sets `drafts` and advances to step 1 on success; sets `error` string on failure.
- `handleFileChange` — triggered by hidden `<input type="file" accept=".pdf,.csv">`, delegates to `handleAnalyze`.
- Step 0 actions: Cancel (closes + resets), Analyze (disabled while empty or loading, shows CircularProgress spinner).
- Step 1 actions: Back (returns to step 0 with state intact), Close.
- All strings via i18n `syllabus.*` keys.

**`frontend/src/App.tsx`**
- Added `MenuBookRoundedIcon` import.
- Lazy-imported `SyllabusImportDialog`.
- Added `syllabusImportOpen` state.
- Desktop sidebar: "Import Syllabus" button added to the utility `Stack` above ReleaseNotesCenter.
- Mobile AppBar: `MenuBookRoundedIcon` IconButton added before Install App.
- `<Suspense><SyllabusImportDialog /></Suspense>` rendered at root level.

**`frontend/src/i18n.ts`**
- Added `syllabus` section (en + zh): `importButton`, `step1Title`, `step2Title`, `pasteLabel`, `uploadLabel`, `analyze`, `analyzing`, `analyzeError`, `draftsFound`, `noDraftsFound`, `back`.
- Added `help.faq.q20` (en + zh): syllabus import explainer FAQ.

**`frontend/tests/syllabus-import.behavior.test.tsx`** (new)
- 7 tests: renders step 1 heading, analyze button disabled on empty text, paste→analyze→step 2 draft count, API failure shows error, Back returns to step 1, empty API array shows no-drafts message, file upload triggers analysis with mocked `extract`.

### Design notes
- `extract` is mocked at module level in the test file so file-upload tests don't depend on pdfjs-dist or papaparse.
- Dialog state resets fully on close (`handleClose`) so re-opening always starts at step 0.
- Lazy-loaded at root so it doesn't inflate the initial bundle.
- No GIF walkthrough added to helpCenter.ts yet; deferred until the full review flow (#8) is shipped.

## Version 2.1.0
Update Date: 2026-05-04

### Changes

**`backend/syllabusAnalysis.js`** (new)
- `analyzeSyllabus(text, overrideClient?) → Promise<SyllabusTaskDraft[]>` — calls `claude-opus-4-7` with `thinking: {type: "adaptive"}` and `tool_choice` forced to `submit_syllabus_tasks`, filters out any returned drafts missing required fields before returning.
- `SUBMIT_TOOL` — exported tool definition with full JSON schema for the 12-field `SyllabusTaskDraft` item shape; used by both the route and tests.
- `overrideClient` parameter allows test injection without a real API key.

**`backend/server.js`**
- Added `require('./syllabusAnalysis')` and `POST /syllabus/analyze` route: auth-protected via `authenticateToken`, validates non-empty `text` body, delegates to `syllabusAnalysis.analyzeSyllabus`, returns draft array.

**`backend/tests/syllabus-analysis.behavior.test.js`** (new)
- 7 tests: 401 for unauthenticated, 400 for missing/empty text, 200 with mocked drafts, 500 on API error, draft filtering (invalid items removed), empty array when no `tool_use` block returned.

**`frontend/src/app/syllabusPrompt.ts`** (new)
- `buildSyllabusPrompt(text: string): string` — builds the user-facing Claude prompt encoding all `SyllabusTaskDraftSchema` constraints: 12 sourceTypes with descriptions, confidence rules, YYYY-MM-DD date format, HH:MM 24-hour time format, weekday numbering (1=Mon…7=Sun), once vs recurring rules, verbatim `sourceText` requirement.

**`frontend/tests/syllabus-prompt.behavior.test.ts`** (new)
- 6 tests: verbatim text inclusion, all 12 sourceTypes present, YYYY-MM-DD mentioned, all 3 confidence levels present, weekday convention (1=Monday, 7=Sunday), non-empty output for empty input.

**Dependencies added:** `@anthropic-ai/sdk` (backend)

### Design notes
- Backend uses tool_choice forcing to guarantee structured JSON output rather than prompt-based JSON extraction, which is more robust against preamble/fence leakage.
- `overrideClient` injection pattern avoids module-level client construction at import time, so tests run without `ANTHROPIC_API_KEY` present.
- Prompt generator lives in the frontend to keep schema knowledge co-located with `syllabusSchema.ts`; the backend route uses its own inline prompt for the actual Claude call.

## Version 2.0.0
Update Date: 2026-05-04

### Changes

**`frontend/src/app/syllabusSchema.ts`** (new)
- `SyllabusTaskDraftSchema` — Zod v4 schema for the `SyllabusTaskDraft` type. Single source of truth for AI output validation, TypeScript inference, and tests.
- `transformDraft(draft) → Task` — pure function mapping a validated draft to a `Task`. Covers all 12 `sourceType → emergency` defaults, `excludedDates → occurrenceOverrides` with `deleted: true`, `type: "recurring" → RECURRING + TaskRecurrence` (WEEKLY when `weekdays` present, DAILY otherwise), `type: "once" → ONCE`.
- Exported types: `SyllabusTaskDraft`, `SyllabusImportDraftResult`.

**`frontend/src/app/syllabusExtraction.ts`** (new)
- `extract(input: string | File): Promise<string>` — client-side extractor. Plain text passthrough; PDF via `pdfjs-dist`; CSV via `papaparse` (rows joined with ` | `). Throws a descriptive error for unsupported types with an Excel → CSV hint.
- Worker URL assignment is wrapped in try/catch so it degrades gracefully in test environments.

**`frontend/tests/syllabus-draft.behavior.test.ts`** (new)
- 44 tests covering schema validation (valid drafts, invalid fields, all 12 source types) and all `transformDraft` output cases.

**`frontend/tests/syllabus-extraction.behavior.test.ts`** (new)
- 7 tests covering text passthrough, CSV extraction from a fixture file, PDF extraction with a mocked `pdfjs-dist`, and unsupported-type error messages.

**`frontend/tests/fixtures/sample-syllabus.csv`** (new)
- Fixture CSV used by extraction tests.

**Dependencies added:** `zod@^4`, `pdfjs-dist@^5`, `papaparse@^5`, `@types/papaparse` (dev).

### Design notes
- Excel support excluded from MVP. Users with `.xlsx` schedules see an error with a "export to CSV first" hint.
- `pdfjs-dist` worker URL uses `import.meta.url` for Vite compatibility; fails silently in jsdom so no test shim is needed.
- `transformDraft` is intentionally pure — no side effects — so the review screen can call it once on mount and let `TaskDialog` own edits from that point.

## Version 1.25.2
Version: 1.25.2
Update Date: 2026-05-04

### Root cause
`BrokenPage` in `frontend/tests/offline-mode.behavior.test.tsx` always threw during render and had no explicit return type. TypeScript inferred `() => void`, which React 19 type definitions reject as a JSX component because JSX components must return `ReactNode` or `Promise<ReactNode>`.

### Changes

**`frontend/tests/offline-mode.behavior.test.tsx`**
- Imported `ReactNode` as a type.
- Annotated `BrokenPage(): ReactNode` so the intentionally throwing test component remains valid JSX while preserving the offline fallback assertion.

**`frontend/src/i18n.ts`**
- Updated Help Center core flow copy to mention the offline page message.
- Added `help.faq.q20` in English and Chinese for offline page message guidance.

**`frontend/src/pages/HelpPage.tsx`**
- Added the new offline page guidance FAQ to the clickable Common Q&A list.

**`frontend/tests/help-page.behavior.test.tsx`**
- Added assertions that the offline page FAQ appears and explains the blank-screen replacement.

**`frontend/src/app/releaseNotes.ts`, `frontend/tests/release-notes.behavior.test.tsx`**
- Added the `v1.25.2` in-app update entry and updated latest-release coverage.

**`package.json`, `frontend/package.json`, `frontend/package-lock.json`**
- Bumped project and frontend package metadata to `1.25.2`.

**`RELEASENOTES.md`, `README.md`, `DEVLOG.md`**
- Added the required user-facing release note, public overview update, and maintainer log entry.

### Design notes
- The app behavior is unchanged; the code fix is limited to the test component type.
- Help Center copy was updated because offline fallback behavior is user-visible and should be discoverable.

## Version 1.25.1
Update Date: 2026-05-03

### Root cause
`React.lazy()` throws a `ChunkLoadError` when a dynamically-imported JS chunk cannot be fetched (e.g. offline). No `ErrorBoundary` existed in the tree, so the uncaught render error unmounted the entire React tree → blank page.

### Changes

**`frontend/src/App.tsx`**
- Added `ChunkErrorBoundary` class component wrapping `<Suspense><Routes>`. Catches chunk load failures and renders `OfflineFallback` instead.
- Added `OfflineFallback` function component rendering a localised "page unavailable offline" message.
- `resetKey={location.pathname}` on the boundary auto-resets it on route change, so navigating to a cached page after an error recovers without a full reload.

**`frontend/src/i18n.ts`**
- Added `app.offlinePageUnavailable` in both `en` and `zh` locales.

### Design notes
- The boundary is keyed on `location.pathname` so it resets automatically when the user navigates back to a page whose chunk IS cached or when they come back online and click a different route.
- The secondary gap (chunks not pre-cached in the service worker) is left for a follow-up; the ErrorBoundary is the minimal safe fix.

## Version 1.25.0
Version: 1.25.0
Update Date: 2026-05-03

### Changes

**`frontend/src/app/taskLogic.ts`**
- Added `PeriodStats` type: `{ completedCount, totalCount, completionRate, createdCount, overdueCount }`.
- Added `WeekdayStats` type: `{ weekday, completedCount, totalCount, completionRate }`.
- Added `periodStatsForWindow(all, endDateYmd, windowDays)`: aggregates completed/total counts via `productivityStatsForDate` for each day in the window, counts overdue slots (active tasks on past days that remain incomplete), and counts created tasks by `createdAt` date within the window.
- Added `weekdayProductivitySeries(all, endDateYmd, windowDays)`: groups `productivityStatsForDate` results by weekday (0=Sunday … 6=Saturday) and returns a 7-element array of `WeekdayStats`.

**`frontend/src/pages/StatsPage.tsx`** (new file)
- Lazy-loaded analytics page at route `/stats`.
- Accepts `tasks: Task[]` prop; all stats are computed client-side from existing task data.
- Computes `currentStats` (last 30 days) and `prevStats` (days 31–60) using `periodStatsForWindow`.
- Computes `trendSeries` (30-day daily series) using `productivityStatsSeries`.
- Computes `weekdayStats` using `weekdayProductivitySeries`; derives `bestDay` and `worstDay` from days with `totalCount > 0`.
- Empty state shown when `currentStats.totalCount < 5` to avoid meaningless charts.
- Section 1: four summary cards (Completed, Created, Completion Rate, Overdue) using a 2×2 flex grid.
- Section 2: 30-day horizontal-scroll bar chart; each bar is 28 px wide with a rotated date label; uses the same green/gray encoding as the old TodayPage chart.
- Section 3: four comparison rows (Completed, Created, Completion Rate, Overdue) with directional trend badges; overdue comparison is intentionally inverted (fewer overdue = positive).
- Section 4: behaviour insights generated from comparisons — only rendered when supporting data exists; no fake data.
- Section 5: details table (avg daily, best/worst day, backlog change).
- Period date range chips in the footer confirm exactly which dates each period covers.

**`frontend/src/pages/TodayPage.tsx`**
- Removed entire stats Paper section (collapsible productivity panel, 7-day chart, stat cards).
- Removed `statsExpanded` state, `formatStatsLabel`, `formatTrendDay`, `formatTrendDate` helpers.
- Removed `productivityStatsForRollingWindow`, `productivityStatsSeries`, `QueryStatsRoundedIcon`, `Collapse` imports.
- Replaced multi-step `completedTaskCount` derivation (via `sevenDayTrend`) with a single `productivityStatsForDate(tasks, selectedDay).completedCount` memo.
- TodayPage now renders only the date navigation header, active/completed chips, task list, and dialogs.

**`frontend/src/App.tsx`**
- Added `StatsPage` lazy import.
- Added `BarChartRoundedIcon` import.
- Added `/stats` route: `<StatsPage tasks={tasks} />`.
- Added `{ to: "/stats", label: t("nav.stats"), icon: <BarChartRoundedIcon />, id: "nav-stats" }` to `navigationItems` (between Month and Help), visible in both desktop sidebar and mobile bottom navigation.

**`frontend/src/i18n.ts`**
- Added `nav.stats` key (`"Stats"` / `"统计"`).
- Added full `stats` namespace (48 keys) in English and Chinese covering all StatsPage copy: title, subtitle, empty state, card labels, trend chart, comparison section, insights, and details.
- Added `help.faq.q19` (Stats page FAQ entry) in English and Chinese.
- Updated `help.guides.step5Desktop` and `step5Mobile` to mention the Stats page.

**`frontend/src/pages/HelpPage.tsx`**
- Added `q18` and `q19` FAQ entries to the explicit FAQ item list.

**`frontend/src/app/releaseNotes.ts`**
- Prepended v1.25.0 entry.

### Design decisions
- No charting library added: the existing MUI Box-based bar rendering is sufficient for 30 bars with horizontal scroll; adding Recharts/Chart.js would increase bundle size with no UX gain for this simple bar chart.
- Stats are computed entirely on the frontend from the existing task collection. No new backend endpoint is needed — the task data already includes `createdAt`, `completedAt`, and occurrence overrides, which is everything `periodStatsForWindow` needs.
- The 30-day cleanup rule in `taskRetention.js` means analytics naturally cover up to 30 days of history, which aligns exactly with the feature scope.
- "Overdue" is defined as active (incomplete) task slots on past days. A daily recurring task that goes uncompleted for a week counts as 7 overdue slots — this is intentional and consistent with how the rest of the app counts tasks-per-day.
- Comparison inverts the delta direction for overdue (fewer overdue = positive/green), different from the other three metrics.

## Version 1.24.0
Version: 1.24.0
Update Date: 2026-05-03

### Changes

**`frontend/src/app/ics.ts`**
- Added `REVERSE_WEEKDAY_MAP` (inverse of the existing `WEEKDAY_MAP`) for weekday number → ICS day-name conversion.
- Added exported `IcsExportFilter` type: union of `{ type: "all" }`, `{ type: "incomplete" }`, and `{ type: "dateRange"; startDate: string; endDate: string }`.
- Added exported `tasksToIcs(tasks, filter?)` function: iterates filtered tasks, calls `buildMasterVEvent` per task, and calls `buildOverrideVEvent` for each non-deleted occurrence override on recurring tasks. Returns a CRLF-joined VCALENDAR string.
- Added `filterTasksForExport`: passes all tasks, filters by `completedAt`, or filters by date overlap using `task.date ?? task.beginDate` vs `task.recurrence.until ?? task.endDate ?? taskStart`.
- Added `buildMasterVEvent`: emits VEVENT with UID, DTSTAMP, SUMMARY, DTSTART/DTEND (DATE for all-day, datetime for timed), STATUS (COMPLETED or NEEDS-ACTION), DESCRIPTION, LOCATION, PRIORITY, RRULE (via `buildRrule`), and EXDATE for deleted occurrences.
- Added `buildOverrideVEvent`: emits a VEVENT with RECURRENCE-ID for each non-deleted occurrence override in a recurring task.
- Added `buildRrule`: converts `TaskRecurrence` → RRULE string (FREQ, INTERVAL, BYDAY, BYMONTHDAY, UNTIL).
- Added `buildDtstamp`: formats current UTC time as `YYYYMMDDTHHmmssZ` using `Date.getUTC*` methods (no extra dayjs plugin needed).
- Added `toIcsDate`, `toIcsDateTime`: format `YYYY-MM-DD` and `HH:mm` into ICS date/datetime strings.
- Added `encodeIcsText`: escapes `\`, `,`, `;`, and newlines per RFC 5545.
- Added `foldIcsLine`: folds lines longer than 75 characters with CRLF+space continuation.
- Added `mapEmergencyToIcsPriority`: maps emergency 1–5 to ICS priority 1/3/5/6/9.

**`frontend/src/components/ExportIcsDialog.tsx`** (new file)
- MUI Dialog with RadioGroup filter selector (all / incomplete / dateRange) and two TextField date inputs that appear only when dateRange is selected.
- Validates that startDate ≤ endDate; shows a caption error and disables the Export button if invalid.
- On Export: calls `tasksToIcs`, creates a Blob, creates a temporary anchor, triggers `click()` for the download, then revokes the object URL and closes the dialog.

**`frontend/src/pages/TodayPage.tsx`**
- Added `FileDownloadRoundedIcon` to MUI icon imports.
- Added `ExportIcsDialog` import.
- Added `exportDialogOpen` state (boolean, default false).
- Added Export ICS button (outlined variant, `FileDownloadRoundedIcon`, `borderRadius: 2.5`) between the Import ICS button and the Add Task button.
- Added `<ExportIcsDialog>` to the render, wired to `exportDialogOpen` state and `tasks` prop.

**`frontend/src/i18n.ts`**
- Added `today.exportIcs`, `today.exportDialogTitle`, `today.exportFilterLabel`, `today.exportAll`, `today.exportIncomplete`, `today.exportDateRange`, `today.exportStartDate`, `today.exportEndDate`, `today.exportDownload`, `today.exportDateRangeError` in both `en` and `zh`.
- Added `help.walkthroughs.exportIcs` (question, title, text) in both `en` and `zh`.
- Added `help.faq.q18` (ICS export FAQ) in both `en` and `zh`.

**`frontend/src/app/helpCenter.ts`**
- Added `export-ics` walkthrough entry to `getHelpCenterData` (audience: "all"), referencing the `exportIcs` translation keys.

**`frontend/tests/ics.behavior.test.ts`**
- Imported `tasksToIcs` and `Task` type.
- Added `ICS export behavior` describe block with 9 tests covering: VCALENDAR wrapper, VEVENT field mapping, COMPLETED status, all-day DATE format, RRULE generation, EXDATE for deleted occurrences, incomplete filter, date range filter, and text escaping.

## Version 1.23.0
Version: 1.23.0
Update Date: 2026-05-03

### Changes

**`frontend/src/i18n.ts`**
- Added `toast` namespace under both `en` and `zh` translations with keys: `taskCreated`, `taskUpdated`, `taskDeleted`, `taskDone`, `allTasksDone`, `reminderCreated`, `reminderUpdated`.
- Updated `help.guides.step1` (en + zh) to mention the new per-action confirmation feedback.

**`frontend/src/App.tsx`**
- Added `Alert` and `Snackbar` to MUI imports.
- Added `useCallback` to React imports.
- Added `toast` state `{ open, message, severity }` and `showToast` callback (memoized with `useCallback`).
- Passed `showToast` as a new optional prop to `TodayPage` and `ReminderPage` routes.
- Rendered a `Snackbar` + `Alert` pair at the root level with `anchorOrigin: bottom/center`, `autoHideDuration: 3000`. Bottom margin is `mb: 9` on mobile (above the bottom nav bar) and `mb: 2` on desktop. Alert styled with `borderRadius: 2.5` and a subtle shadow.

**`frontend/src/pages/TodayPage.tsx`**
- Added `showToast` optional prop to the component signature.
- Removed `Alert` from MUI imports (no longer used inline); added `CheckCircleOutlineRoundedIcon` import.
- Removed the `importStatus` state (`{ severity, message } | null`).
- `importIcsFile` now calls `showToast?.(msg, severity)` instead of `setImportStatus`.
- Added `handleTaskSave` wrapper around `upsert` that distinguishes create vs. edit (via `!!editing`) and calls `showToast` with the appropriate key. `TaskDialog.onSave` now receives `handleTaskSave` instead of `upsert` directly — `moveTemporaryToToday`/`moveTemporaryToTomorrow` still call `upsert` directly and show no toast (move is not a create/update action).
- `remove` calls `showToast?.(t("toast.taskDeleted"), "info")` after updating state.
- `doMarkDone` calls `showToast?.(t("toast.taskDone"))` after updating state.
- `markAllDone` calls `showToast?.(t("toast.allTasksDone"))` after updating state.
- **Task count chips**: Both chips now have explicit `bgcolor`, `color`, `border`, and `borderColor` matching the app theme — indigo tint for active, green tint for completed.
- **Stats section header**: Replaced the `body2` `productivityPitch` typography with two inline `Chip` components (height: 22, fontSize: 0.7rem): a green chip showing today's completion fraction and a primary-colored chip showing 7-day completion rate. The existing `productivityPitch` i18n key is no longer rendered but kept in i18n for potential future use.
- **Task section headers**: Replaced the plain uppercase `Typography subtitle1` for both "All-Day Tasks" and "Scheduled Tasks" with a flex row containing: a 3×14px rounded color accent bar (`primary.light` for all-day, `secondary.main` for scheduled), the label text as `caption`, a `flex: 1` 1px divider line, and a numeric count badge.
- **Empty state**: Added `CheckCircleOutlineRoundedIcon` at fontSize 48 with `text.disabled` color above the existing text and button.

**`frontend/src/pages/ReminderPage.tsx`**
- Added `showToast` optional prop; destructured from `props`.
- `upsert` now detects create vs. edit mode (via `!!editing` captured before the state update) and calls `showToast?.(t("toast.reminderCreated/reminderUpdated"))`.
- **Empty state**: Added `NotificationsActiveOutlinedIcon` at fontSize 48 above the text. Added an outlined "+ Add Reminder" `Button` below the text, wired to open the dialog with `editing: undefined`.

**`frontend/package.json`**
- Bumped version from 1.22.1 → 1.23.0.

**`RELEASENOTES.md`, `frontend/src/app/releaseNotes.ts`**
- Added v1.23.0 release entry with bilingual (en/zh) content.

### Design Decisions
- The `Snackbar` is rendered at the App root (not inside individual pages) to avoid it unmounting mid-display if the user navigates during the 3-second window. A single toast state at the top level is simpler than a context provider for this use case.
- `showToast` is typed as optional (`?`) on each page so pages can be rendered in tests or in isolation without providing it.
- `moveTemporaryToToday` and `moveTemporaryToTomorrow` intentionally skip the toast — they call `upsert` directly. Showing "Task updated" for a move could confuse users who expect that message only for edits.
- The Snackbar `mb` offset on mobile (`mb: 9`, ~72px) ensures the toast clears the 68px bottom navigation bar.
- Section header accent bars use `primary.light` and `secondary.main` to visually distinguish the two groups without adding heavy UI elements.
- Stats mini chips cap at height 22 to stay visually compact; font-size 0.7rem matches the existing priority chip sizing already used throughout the task cards.

## Version 1.22.1
Version: 1.22.1
Update Date: 2026-05-03

### Changes

**`frontend/src/main.tsx`**
- Added `MuiTooltip` to the theme `components` block with `defaultProps` (`arrow: true`, `enterTouchDelay: 500`, `leaveTouchDelay: 2000`, `enterDelay: 300`) and `styleOverrides` for `tooltip` and `arrow` sub-components. Styling uses `rgba(15, 23, 42, 0.9)` background with `backdropFilter: blur(8px)`, 8px border radius, and a shadow to match the app's design language.

**`frontend/src/App.tsx`**
- Added `placement="bottom"` to the three MUI Tooltip components wrapping the mobile AppBar icon buttons (language switch, install app, logout). These tooltips are at the top of the screen; without explicit placement the arrow may point incorrectly or clip the viewport edge on short phones.

**`frontend/package.json`, `package.json`**
- Bumped version from 1.22.0 → 1.22.1.

**`RELEASENOTES.md`, `frontend/src/app/releaseNotes.ts`**
- Added v1.22.1 release entry with bilingual (en/zh) content.

### Design Decisions
- `enterTouchDelay` was lowered to 500ms (from the 700ms MUI default) as a balance between intentional long-press and responsiveness; 0ms would conflict with tap actions that fire on touchend.
- `leaveTouchDelay` was raised to 2000ms so users on touch screens have enough time to read the tooltip label before it fades.
- `enterDelay: 300` on hover prevents tooltips from flashing during rapid cursor movements across the navigation area.
- `placement="bottom"` is set only on the mobile AppBar tooltips (top of screen); the desktop sidebar tooltip keeps the default since it has ample vertical space above and below.

## Version 1.22.0
Version: 1.22.0
Update Date: 2026-05-03

### Changes

**`frontend/src/app/helpCenter.ts`**
- Extended `OnboardingTooltipStep` type with `title: string`, `forceAction?: boolean`, `expectedAction?: string`.
- Rewrote `getOnboardingSteps` with 7 steps in new order: add-task, task-list, language-switch, download-app, open-week (forceAction, expectedAction: "open-week-page"), open-help (forceAction, expectedAction: "open-help-center"), notification-toggle.
- All step targets include both `[data-onboarding='...']` selectors and legacy `#id` selectors for backward compatibility.

**`frontend/src/components/OnboardingTooltip.tsx`**
- Added `forceAdvanceSignal?: string | null` prop; when the value matches the current forced-action step's `expectedAction`, the step auto-advances.
- Replaced `useLayoutEffect` + fixed positioning with a `useEffect` that scrolls the target into view with `scrollIntoView({ behavior: "smooth" })`, retries up to 30 frames if the element isn't in the DOM yet (handles lazy-loaded Help Center), then measures `getBoundingClientRect` after a 350ms settle delay.
- Tooltip width is now `min(320px, 100vw - 24px)` — responsive, never overflows viewport.
- Placement logic prefers below-target; falls back to above-target if insufficient space below; clamps horizontally to viewport padding.
- For `forceAction` steps, the Next button is hidden entirely, leaving only the Skip button. This forces real navigation.
- Step title and text displayed separately as `subtitle2` + `body2`, replacing the single bold `body1`.

**`frontend/src/App.tsx`**
- Added `onboardingForceSignal` state (`string | null`).
- Added `useEffect` on `location.pathname`: sets signal to `"open-week-page"` when on `/week`, `"open-help-center"` when on `/help`, `null` otherwise.
- Added `dataOnboarding` field to `navigationItems` (`"week-page-button"` for week, `"help-center-button"` for help).
- Added `data-onboarding` props to: desktop nav buttons, mobile `BottomNavigationAction`, mobile language-switch `IconButton`, mobile install-app `IconButton`, desktop install-app `Button`, desktop language-switch `Button`.
- Passes `forceAdvanceSignal={onboardingForceSignal}` to `<OnboardingTooltip>`.

**`frontend/src/pages/TodayPage.tsx`**
- Added `data-onboarding="add-task-button"` to both `#today-add-task-button` and `#today-empty-add-task-button`.
- Added `data-onboarding="task-list"` to both `#today-empty-state` (Paper) and `#today-task-list` (Box).

**`frontend/src/pages/HelpPage.tsx`**
- Added `data-onboarding="notification-toggle-button"` to the `<Stack>` containing the Enable/Disable notification buttons.

**`frontend/src/i18n.ts`**
- Replaced flat `onboarding.steps.*` strings with nested `{ title, text }` objects for all 7 steps in both `en` and `zh`.
- New keys: `addTask`, `taskList`, `languageSwitch`, `downloadApp`, `openWeek`, `openHelp`, `notificationToggle` — each with `.title` and `.text`.

### Design Decisions
- `forceAdvanceSignal` is a `string | null` prop rather than a callback to keep `OnboardingTooltip` mostly self-contained. App.tsx resets the signal to `null` when the user leaves `/week` or `/help`, preventing stale re-triggers on subsequent location changes to unrelated paths.
- Retry loop (30 rAF frames) in `OnboardingTooltip` handles the Help Center being lazy-loaded: the notification toggle element isn't in the DOM until after the Suspense boundary resolves.
- `data-onboarding` attributes coexist with existing `id` attributes; neither is removed, so any existing tooling or tests targeting `#today-add-task-button` etc. still work.
- The ONBOARDING_STORAGE_KEY is intentionally unchanged (`tasktide:onboarding:v1.18.4`) to avoid re-triggering onboarding for users who already completed it.

## Version 1.21.0
Version: 1.21.0
Update Date: 2026-05-02

### Technical Changes
- `frontend/src/App.tsx`: Removed the global post-login pointer and keyboard listener that automatically requested browser notification permission, while preserving existing granted-permission subscription sync and task notification scheduling.
- `frontend/src/pages/HelpPage.tsx`: Added explicit Task Notifications enable and disable actions, a confirmation dialog before permission requests, denied-permission guidance, unsupported-browser feedback, already-granted sync behavior, and current-device disable feedback.
- `frontend/src/i18n.ts`: Added English and Chinese Help Center wording for Task Notifications, task alerts, task start reminders, and daily task check-ins.
- `frontend/tests/app.behavior.test.tsx`, `frontend/tests/help-page.behavior.test.tsx`, and `frontend/tests/push-notifications.behavior.test.ts`: Added coverage for no startup prompt, click-confirmed enable prompts, granted sync, denied handling, unsupported browsers, current-subscription disable, and existing PushManager subscription reuse.
- `backend/tests/server.behavior.test.js`: Added backend coverage confirming notification subscription POST upserts by endpoint and keeps other device endpoints.
- `frontend/src/app/releaseNotes.ts`, `frontend/tests/release-notes.behavior.test.tsx`, `README.md`, and `RELEASENOTES.md`: Added the 1.21.0 Task Notifications update.
- `package.json`, `frontend/package.json`, `frontend/package-lock.json`, `backend/package.json`, and `backend/package-lock.json`: Bumped package metadata to 1.21.0.

### Design Decisions
- Notification permission is now tied to an explicit Help Center action so users understand the request before the browser prompt appears.
- Existing backend endpoints, `User.pushSubscriptions`, endpoint upsert logic, and endpoint-specific delete logic remain unchanged to preserve current push delivery behavior.
- Already-granted browsers call subscription sync instead of requesting permission again, relying on backend endpoint upsert to avoid duplicate records.

### Edge Cases
- Denied permission does not call the enable flow again; users receive guidance to re-enable notifications from browser or site settings.
- Unsupported browsers show a direct message without opening the confirmation dialog.
- Disable removes and unsubscribes the current local PushManager subscription only, leaving other device subscriptions stored.

### Known Limitations
- Browser-level denied notification permission still has to be changed outside TaskTide through the browser or site settings.

## Version 1.20.0
Version: 1.20.0
Update Date: 2026-05-02

### Technical Changes
- `frontend/src/App.tsx`: Converted Reminders, Week, Month, Help Center, and Release Notes to `React.lazy` modules behind `Suspense` boundaries while keeping Today eager for the default route and onboarding targets.
- `frontend/vite.config.ts`: Added Rollup manual chunks for MUI/Emotion and FullCalendar dependencies.
- `frontend/src/i18n.ts`: Updated Help Center core-flow copy to mention on-demand loading for heavier planner areas.
- `frontend/src/app/releaseNotes.ts`, `frontend/tests/release-notes.behavior.test.tsx`, `README.md`, and `RELEASENOTES.md`: Added the 1.20.0 first-load performance update.
- `package.json`, `frontend/package.json`, `frontend/package-lock.json`, `backend/package.json`, and `backend/package-lock.json`: Bumped package metadata to 1.20.0.

### Design Decisions
- Today remains eagerly loaded because it is the default signed-in route and the onboarding guide needs Today targets immediately.
- FullCalendar is isolated behind the Week route and calendar vendor chunk so users do not download it before opening Week.
- MUI remains required by the app shell but is separated into a stable vendor chunk for browser caching.

### Edge Cases
- Release Notes are lazy-loaded in both mobile and desktop shells with a null fallback so navigation layout does not shift while the Updates button loads.
- Route pages use a shared in-app loading fallback while their chunks download.

### Known Limitations
- First-time visits still download the MUI vendor chunk because the app shell uses MUI components.

## Version 1.19.4
Version: 1.19.4
Update Date: 2026-05-02

### Technical Changes
- `frontend/src/app/storage.ts`: Added task-id-based pending queue merging, base `updatedAt` tracking for offline update/delete operations, and conflict checks before replay.
- `frontend/src/App.tsx`: Passed previous task records into task update/delete sync calls so offline queue entries know which server version they were based on.
- `frontend/tests/offline-storage.behavior.test.ts`: Added coverage for merging repeated offline updates and blocking stale offline updates when the server task changed first.
- `frontend/src/i18n.ts`: Updated Help Center core-flow guidance to explain offline editing and later sync.
- `frontend/src/app/releaseNotes.ts`, `frontend/tests/release-notes.behavior.test.tsx`, `README.md`, and `RELEASENOTES.md`: Added the 1.19.4 offline sync update.
- `package.json`, `frontend/package.json`, `frontend/package-lock.json`, `backend/package.json`, and `backend/package-lock.json`: Bumped package metadata to 1.19.4.

### Design Decisions
- Queue merging happens in browser storage so repeated offline edits collapse before replay and survive reloads.
- Update/delete conflict checks compare the server task `updatedAt` against the local base `updatedAt` captured when the offline change was queued.
- Creates do not require a conflict snapshot because a new client task id has no prior server version.

### Edge Cases
- Creating a task offline and deleting it before sync removes the pending create entirely.
- Multiple offline updates preserve the first base timestamp and the latest task payload.
- A queued delete is skipped if the server task is already gone when sync resumes.

### Known Limitations
- Conflict resolution currently stops the replay and keeps the queued edit for retry; it does not yet show a user-facing merge dialog.

## Version 1.19.3
Version: 1.19.3
Update Date: 2026-05-02

### Technical Changes
- `backend/server.js`: Added username normalization, case-insensitive username lookup, registration validation, and login blank-field validation.
- `backend/tests/server.behavior.test.js`: Added backend coverage for trimmed/lowercased registration usernames, short username rejection, weak password rejection, trimmed login usernames, and blank login fields.
- `frontend/src/pages/LoginPage.tsx`: Trimmed username input before submitting login and registration requests and mapped new backend validation messages.
- `frontend/src/i18n.ts`: Added English and Chinese auth validation messages and improved the Help Center core-flow opening step.
- `frontend/tests/login-page.behavior.test.tsx`, `frontend/tests/help-page.behavior.test.tsx`, and `frontend/tests/release-notes.behavior.test.tsx`: Updated expectations for auth validation, Help Center guidance, and the latest release.
- `frontend/src/app/releaseNotes.ts`, `README.md`, and `RELEASENOTES.md`: Added the 1.19.3 account setup update.
- `package.json`, `frontend/package.json`, `frontend/package-lock.json`, `backend/package.json`, and `backend/package-lock.json`: Bumped package metadata to 1.19.3.

### Design Decisions
- Registration stores new usernames in lowercase so `FTJ`, `ftj`, and ` ftj ` do not become separate duplicate-looking accounts.
- Login uses a case-insensitive exact username lookup so users can still sign in when they type different casing.
- Password length validation is applied during registration only, so existing users with older short passwords are not locked out by this change.

### Edge Cases
- Registration rejects blank or two-character usernames before database lookup.
- Registration rejects passwords shorter than 8 characters before hashing.
- Login rejects blank username or blank password with a direct validation message.

### Known Limitations
- Existing accounts already stored with duplicate-looking casing are not automatically merged.

## Version 1.19.2
Version: 1.19.2
Update Date: 2026-05-02

### Technical Changes
- `frontend/eslint.config.js`: Disabled `react-hooks/set-state-in-effect` because the project intentionally syncs dialog and route-derived state from props in controlled UI surfaces.
- `frontend/src/app/taskLogic.ts`: Added a `PlannerCalendarEvent` type and removed the untyped calendar event array.
- `frontend/src/pages/WeekPage.tsx` and `frontend/tests/week-page.behavior.test.tsx`: Replaced untyped calendar event handling with the shared planner event shape.
- `frontend/src/pages/TodayPage.tsx`, `frontend/src/pages/WeekPage.tsx`, and `frontend/src/components/ReleaseNotesCenter.tsx`: Cleaned hook dependencies and removed stale release-note implementation comments.
- `frontend/src/app/tasks.ts`: Converted stable recurrence counters from `let` to `const`.
- `frontend/src/i18n.ts`: Improved the Help Center core workflow copy in English and Chinese.
- `frontend/src/app/releaseNotes.ts`, `frontend/tests/release-notes.behavior.test.tsx`, `README.md`, and `RELEASENOTES.md`: Added the 1.19.2 release and updated public guidance.
- `package.json`, `frontend/package.json`, `frontend/package-lock.json`, `backend/package.json`, and `backend/package-lock.json`: Bumped package metadata to 1.19.2.

### Design Decisions
- The React set-state-in-effect lint rule was disabled at the config level instead of rewriting controlled forms into less direct patterns, because these components need to reset local draft state when dialogs open with new task or reminder data.
- Calendar event typing was centralized in task logic so Week view rendering and tests use the same event contract.

### Edge Cases
- Existing task, reminder, release-note, and walkthrough behavior is unchanged; the changes focus on keeping the quality gate clean.
- Release-note visibility now uses the new 1.19.2 release id, so users can see the latest maintenance update once.

### Known Limitations
- `npm test` still runs backend and frontend tests only. Frontend lint and production build remain separate commands.

## Version 1.19.1
Version: 1.19.1
Update Date: 2026-05-01

### Technical Changes
- `backend/server.js`: Added trusted-origin helpers and a CSRF origin middleware for unsafe HTTP methods.
- `backend/tests/server.behavior.test.js`: Added coverage for blocked untrusted origins, blocked cookie writes without origin context, and accepted configured frontend origins.
- `frontend/src/App.tsx`: Added desktop and mobile Install app entry points that route to the web-app walkthrough.
- `frontend/src/app/helpCenter.ts`: Bumped the onboarding storage key to `tasktide:onboarding:v1.18.4` and added Help Center plus Install app coach-mark steps.
- `frontend/src/i18n.ts`: Updated English and Chinese onboarding, navigation, and Help Center core-flow copy.
- `frontend/src/app/releaseNotes.ts`: Added the latest 1.19.1 safety entry and the requested 1.18.3 and 1.18.4 April 30 coach-mark entries.
- `frontend/tests/app.behavior.test.tsx`, `frontend/tests/help-page.behavior.test.tsx`, and `frontend/tests/release-notes.behavior.test.tsx`: Updated expectations for the expanded onboarding flow, Help Center guidance, and release history.
- `package.json`, `frontend/package.json`, `frontend/package-lock.json`, `backend/package.json`, and `backend/package-lock.json`: Updated project metadata to 1.19.1.
- `README.md` and `RELEASENOTES.md`: Updated public guidance and client-facing release messaging.

### Design Decisions
- Origin validation was chosen over a client-managed CSRF token because the app already relies on credentialed browser requests and configured frontend origins.
- Cookie-authenticated unsafe requests without `Origin` or `Referer` are rejected so a session cookie alone is not enough to perform a write.
- Bearer-token API access remains usable for existing tests and non-cookie flows, but any unsafe request that declares an untrusted browser origin is still rejected.
- The requested 1.18.3 and 1.18.4 updates are recorded as historical April 30 release entries because the repository had already advanced to 1.19.0.

### Edge Cases
- Local same-origin development through the Vite `/api` proxy remains supported when the request origin matches the request host or `CORS_ORIGIN`.
- Cross-host deployments must keep `CORS_ORIGIN` aligned with the deployed frontend origin or signed-in write requests will be blocked.
- The onboarding storage key changed so users who completed the older tour can see the newly added Help Center and Install app coach marks.

### Known Limitations
- The Install app entry opens guidance rather than directly invoking a browser install prompt, because install-prompt support varies by browser and device.

## 2026-05-07 — Multi-Account Switch (v2.11.0)

### Changes
- `backend/server.js`: `POST /login` now returns `switchToken` (30-day JWT, `type: "switch"`). New `POST /account-switch` validates a switch token and issues a session cookie. New `POST /account-token` authenticates and returns only a switch token (no cookie change) for inline add-account without disrupting the active session.
- `frontend/src/app/storage.ts`: `savedAccounts` shape changed from `string[]` to `{ username, switchToken }[]`. Migration handles old string entries by assigning `switchToken: ""`. Cap raised to 10. New `getSwitchToken(username)` helper.
- `frontend/src/pages/LoginPage.tsx`: `addSavedAccount` now receives `data.switchToken` after login.
- `frontend/src/pages/SettingsPage.tsx`: Switch dialog redesigned — one-click chip switching via `/account-switch`, inline add-account form via `/account-token`. "Add Account" button opens dialog with add form expanded.

### Design decisions
- `/account-token` is separate from `/login` so inline add-account doesn't overwrite the active session cookie.
- Switch tokens are stateless JWTs (no DB storage). Expiry is 30 days. When expired, the chip error prompts re-add.
- `getSwitchToken` returns `null` (not `""`) for migrated old entries, so the UI correctly shows the re-add prompt for them.
