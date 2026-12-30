# Plan Page Redesign: To-Do List

Updated: 2026-12-26
Design: [2026-12-22-plan-page-redesign-design.md](../specs/2026-12-22-plan-page-redesign-design.md). Section numbers below refer to it.

## Where we are

- [x] Overall design approved
- [x] Phase 0 built, tested and committed locally (2026-12-23)
- [x] Phase 1, step 1 (offline saving) built, tested and committed locally (2026-12-23)
- [x] Phase 1 finished and committed locally (2026-12-24)
- [x] Phase 2 finished and pushed to the feature branch (2026-12-24)
- [x] Phase 3 finished on the feature branch (2026-12-25)
- [x] Phase 4 finished on the feature branch (2026-12-26)
- [ ] Phase 0 deployed: the live site keeps deleting unfinished tasks until this happens

## A. Prepare the redesign

- [x] Compare the spec with the current code and correct anything wrong or out of date (2026-12-22)
- [x] Go through the unclear rules with Tommy (2026-12-23)
- [x] Add the new terms to the glossary (2026-12-23)
- [x] Write the decision record: ADR 0009, plan items are Tasks with optional fields (2026-12-23)
- [x] **Tommy approves the final design** (2026-12-23)
- [x] Draft the requirements and issue list: [2026-12-23-plan-page-redesign-prd-and-issues.md](2026-12-23-plan-page-redesign-prd-and-issues.md)
- [x] Write the build plan for Phase 1 and have Codex look for gaps in it (2026-12-23)
- [x] **Tommy approves the build plan** (2026-12-23)

## B. Phase 1: Plan page

- [x] First: keep offline changes, show saved tasks when the app starts offline, and keep deleted tasks deleted
- [x] Allow tasks without a date, make clearing a date reach the server, and stop the editor from filling one in (7)
- [x] Add `horizon`, including saving, offline sync and server checks (7)
- [x] Three sections: Up Next, On the Horizon, Long-Term Direction, with the 7 and 90 day limits (5.1)
- [x] Up Next groups: Today, Overdue (foldable), Anytime, Later this week (5.1)
- [x] Title-only rows, with an arrow that opens the details (5.2)
- [x] One-click tick with a 5-second Undo, and a "Done today" line (5.2)
- [x] Move to, and Skip this one for recurring tasks (5.2)
- [x] Quick capture at the top and a + on each section, working offline (5.5)
- [x] "Old unfinished" line with Clear all (5.7)
- [x] Plan becomes the home page; Day, Week and Month move under Calendar; old links redirect (6)
- [x] Calendar opens the last view used, Week the first time (6)
- [x] Update the first-use tour for Plan and Calendar (6)
- [x] Day gets a one-click checkbox and loses the "All done" button (6)

## C. Phase 2: Routines and past tasks

- [x] "I need to tick this off" setting; off by default for new recurring tasks (5.3)
- [x] Imported recurring classes start as Schedule-Only (5.3)
- [x] One-time screen to choose which existing recurring tasks need ticking (5.3)
- [x] One collapsed "scheduled today" line in Plan (5.3)
- [x] Count a multi-day task once in Stats, not once per day (5.3)
- [x] Leave routines out of completion rate, overdue count and streaks (5.3)
- [x] Show the next occurrence of non-daily recurring tasks in Later this week (5.1)
- [x] Carry over a missed recurring task as one row (5.4)
- [x] Remove one-time routine items 30 days after their last day (5.7)
- [x] Past tasks: missed in red outline, done in gray with a check, routines in gray (5.9)
- [x] Remove the check mark Month puts on every past day (5.9)
- [x] Stop showing recurring tasks ticked over 30 days ago as unfinished (5.9)

## D. Phase 3: Parent items and deadlines

- [x] Link an item to a parent, from the parent or from the item, and refuse circular links (5.6)
- [x] Show supporting items under their parent, and a parent label on items in a nearer section (5.6)
- [x] Ask for a parent once during syllabus and ICS import, with new, existing or skip (5.6)
- [x] Nearest step and its time on long-term items, or "No next step yet", with an Add button (5.6)
- [x] Deadlines (5.1, 7)

## E. Phase 4: Restore deleted tasks, and change tasks by text

Design: [2026-12-25-task-changes-by-text-design.md](../specs/2026-12-25-task-changes-by-text-design.md), approved 2026-12-25. Numbers in brackets are its sections.

- [x] The syllabus window starts fresh each time it opens, which solves the three problems found in review (8)
- [x] Undo after deleting on Plan, Day and Week, also offline, and one rule for both cleanups (4), issue 47
- [x] "Recently deleted" for 1 hour, and restoring by an admin for 30 days (4), issue 47
- [x] Add tasks by text: prompt to copy, paste the answer, review, confirm (5)
- [x] "Add to Plan" on reminders (5)
- [x] Edit, finish, delete, repeat, link and change single days by text, with a second question before deleting (5)
- [x] One new syllabus question about the section and the weekly classes (5)
- [x] Training examples, on by default, with the notice and "Turn off" in the review (6)

## F. Phase 5: Useful notifications

Design: [2026-12-26-useful-notifications-design.md](../specs/2026-12-26-useful-notifications-design.md), approved 2026-12-26.

- [x] Run 1: turning notifications off on a device lasts, one device belongs to one account, and the switch moves to Settings (6)
- [x] Time zones, before Run 2 ([design](../specs/2026-12-27-time-zones-design.md)):
  - [x] One-time tasks: the time zone is stored, times are shown in the time of here, "When I travel" in the editor, the message 15 minutes before
  - [x] Repeating tasks: the setting, "When I travel", days that change, the message 15 minutes before
  - [x] Calendars: import and export, and "Add or change with AI"
- [x] Run 2: every task chooses how long before its start the message comes, or none. "Add or change with AI" can set it too (4.1)
- [x] Run 3: a morning message at 8:00 with today's tasks and what is due tomorrow, an evening message at 17:00 with what is still open, both only when there is something to say, with your own times. Every task with a deadline chooses how early it is named: 1 day, 3 days or 1 week before, or not at all. Shared test data for the app and the server (4.2 to 4.4, 7)
- [x] Run 4: a reminder added or changed without a connection is kept and sent later (8)

## F2. Phase 6: Your own API key, after Phase 5 and still in 2.16.0

Tommy decided this on 2026-12-26, from the ideas list. The [design](../specs/2026-12-28-own-api-key-design.md) was approved on 2026-12-28.

- [x] Run 1: signing in and linked accounts. A new password signs out the other devices, and a new email address needs the password
- [x] Run 2: a card in Settings where a user can enter, test, replace and delete an API key. Nobody has to have one: copying and pasting stays
- [x] Run 3: with a key, "Add or change with AI" sends the text and gets the answer by itself. The review and "Are you sure" stay the same
- [x] The key is stored encrypted on the server, so it works on every device. Only its last four characters are ever shown again. It never goes into logs, readable backups or training examples
- [x] Run 4: the automatic syllabus import uses the user's key, and the shared key of the server is removed
- [ ] Claude comes first. ChatGPT follows once OpenAI confirms in writing that an app may store its user's key

## F3. Shorter help and easier translation, after Phase 6 and before the documents cleanup

Design: [2026-12-29-shorter-help-and-translation-design.md](../specs/2026-12-29-shorter-help-and-translation-design.md), approved 2026-12-29. In numbers it goes slightly beyond the points below: 22 questions, because safety facts need room.

Tommy approved the plan on 2026-12-27. Today the Help Center holds about 6,000 of the app's 9,300 English words, 58 questions and 26 walkthroughs, and 18 walkthroughs show an empty placeholder.

- [x] Texts: one file per language. New texts are written in English; AI translates only what changed, before the release. The translations are stored in the app, so nothing is translated while people use it
- [x] A fixed word list for names such as Plan and 「计划」, and a test that names missing and outdated translations
- [x] Main guide: 5 short steps instead of 8
- [x] Questions: about 20 instead of 58, with a search box, at most two or three sentences each
- [x] Walkthroughs: at most 4 steps, and only for what people cannot find out by themselves
- [x] One short line in the app next to buttons that are hard to understand
- [x] Recordings: make one sample with a script that clicks through the real app, and show it to Tommy. If it is good, about 8 short videos in both languages, which the script can record again after a change. If not, short text with small pictures of the buttons
- [x] In both cases, remove the 8 old GIFs (26 MB) and all empty placeholders
- [x] Change the rule in `CLAUDE.md` that asks for a walkthrough for every new interactive feature

## G. Documents cleanup, after Phase 6 and before the 2.16.0 release

Tommy asked for this on 2026-12-24: every update keeps the documents in sync, files with the same purpose are merged, and each file has a clear reason to exist.

- [x] Show Tommy the list of files to delete, merge or archive, and wait for a yes
- [x] README: visual and easy to understand, with screenshots, about 8 main features, a simple architecture diagram and setup steps. Take the screenshots in a test account
- [x] Keep the README's long feature list. Suggestion: `docs/FEATURES.md` with the current features grouped by page, while small past fixes that `DEVLOG.md` does not have yet move there, so nothing is lost
- [x] README shows the right version, and an automatic test fails when README, the app and the release notes disagree
- [x] One place for the rules shared by `AGENTS.md` and `CLAUDE.md`, including which file to update for which kind of change. `backend/tests/agents-doc.behavior.test.js` checks headings in `AGENTS.md` and may need an update
- [x] `DEVLOG.md` and `RELEASENOTES.md`: sort out versions listed twice, such as 2.13.0 to 2.15.0
- [x] Archive the designs and plans of finished features. Remove the local folder path in `2026-05-08-account-switch-reload.md`
- [x] Stay public on GitHub (suggestion): `AGENTS.md`, `CLAUDE.md`, the context files, decision records, `docs/agents`, designs, plans and `docs/IDEAS.md`
- [x] Check, then remove locally and from GitHub: `task_plan.md`, `findings.md` and `progress.md` from September, and `frontend/README.md`

## Every phase also needs

- [ ] Automated tests, plus a check in the app at desktop and phone size
- [ ] Independent review; security review when user data or notifications change
- [ ] Help Center in English and Chinese, README, DEVLOG, and new lines in the release notes draft below
- [ ] Tommy's approval before a commit, and separately before a push or deploy

## After the refactor: separate bugs found while testing Phase 0

Tommy's order (2026-12-22): refactor first, except offline saving. Plan: [2026-12-22-offline-saving-fixes.md](2026-12-22-offline-saving-fixes.md)

- [x] Server stability fix: built, tested and merged locally before step 3 (2026-12-23)
- [x] **Lost offline edits on one device (fixed in Phase 1, step 1):** add or edit a task online, lose the connection without reloading, then edit it again. That second edit is dropped on reconnect, because the server saves its own `updatedAt` and the sync check reads the difference as a change from another device. Reproduced 2026-12-22.
- [x] **Deleted tasks can come back (fixed in Phase 1, step 1):** editing an old copy of a task that was deleted on another device restores it. Reproduced 2026-12-22. Included in the offline fix plan
- [x] **Syllabus import:** an excluded date written with dots fails its item while the others are saved, so importing again creates duplicates. Fixed with run 4 of Phase 6
- [x] **Calendar import:** an imported event that was deleted, then imported again, disappears after a reload. Fixed with Undo (2026-12-25)

## Decisions made after the spec was approved

- [x] Small fixes do not get a version each. They are collected and released together (Tommy, 2026-12-23). One version covers many features, so there is no 2.15.1 and no version per phase: everything here ships as 2.16.0
- [x] Requirements and issues are published on GitHub as a public record: ftj10/Tasktide#29 to #46 (Tommy, 2026-12-23)
- [x] The offline-saving fix is built before the Plan page; the server stability fix was moved ahead of step 3 (Tommy, 2026-12-23)
- [x] Long-term items show their nearest step and when it is (Tommy, 2026-12-23)
- [x] Parent items are built before pasting a plan (Claude's recommendation, accepted 2026-12-23)
- [x] Day, Week and Month stay inside Calendar, with one menu entry (Tommy, 2026-12-23)
- [x] Calendar opens the last view used; "Old unfinished" has Clear all but no Mark all done (Claude's choice, 2026-12-23)
- [x] Imported assignments and exams go under a parent chosen during import, such as "CPSC 340 assignments" (Tommy, 2026-12-23)
- [x] Plan: today's items first, overdue items in their own foldable group below (Tommy, 2026-12-22)
- [x] Stats: a finished multi-day task counts as 1 completed task, not one per day (Tommy, 2026-12-22)
- [x] Same task changed on two devices: the latest edit wins, for the whole task. No merging and no message. A deleted task stays deleted (Claude's choice at Tommy's request, 2026-12-22)

## To check

- [ ] Open GitHub issues 18 and 22 describe deleting forgotten tasks, which Phase 0 reversed. Close or update them once Phase 0 is committed
- [x] The result message of deleting a whole syllabus on Plan or Week can still appear after logging out and signing in as someone else. Fixed with Undo (2026-12-25)
- [ ] Corrections made in the review of a syllabus import are lost when the unfinished import is resumed after a reload. The tasks start again as first read. Reported in review (2026-12-28)
- [x] Week view may draw a multi-day task that has a start time but no end time as one hour on the first day only. Reported in review, not tested. Fixed: it reaches the end of its last day (2026-12-29)
- [x] Day page: a start time that cannot be read, such as "9:00 AM" from an import, stops the page from opening. Fixed with the Day changes in step 5 (2026-12-23)
- [ ] On a very slow connection, the answer to signing out can arrive after the next sign-in and end that new login. The person has to sign in again. Seen in a test with a delay of 4 seconds (2026-12-25)
- [x] Stats compares the last 30 days with the 30 days before. Finished tasks are erased after 30 days, so the earlier period always looks like nothing was done (confirmed 2026-12-24). The comparison is removed (Tommy, 2026-12-29)
- [x] Syllabus window, found in review and fixed together (2026-12-25):
  - Leaving the page with the browser's Back button while a syllabus is analyzed drops the result without a message. Before the grouped imports it was offered again as an unfinished import
  - Closing the window while a large file is still being read: the late text can reach the next window
  - Closing the window while the items are being saved: a failed save shows no message, and a slow one can close the next window
- [x] Leaving Day or Plan with the browser's Back button while typing a note loses that text. Fixed, also for Reminders, a reload and closing the tab (2026-12-29)
- [x] 18 Help Center walkthroughs have no GIF. Solved by the recordings or their removal in F3
- [ ] When the browser's storage is full, a task edit stops half-way: the page shows it, but it is not saved. Pressing Confirm a second time on the repeating-tasks screen then says it was saved. Found in review (2026-12-24)
- [ ] A syllabus or calendar import can be saved only in part when the database fails in the middle. ADR 0005 promises all or nothing. Phase 3 makes trying again complete the import; full all-or-nothing saving is still open (found 2026-12-24)
- [ ] Unstable connection, when the browser reports "online" while a task read is still running. Rare, no data is lost. Found in review (2026-12-24):
  - Saved tasks stay behind the loading screen until the repeated read ends. Show the saved copy first, then read again. New with the repeating-tasks screen
  - A change made offline can stay unsent until the next focus or edit, when the running read had started to send it. Older
  - On a device without saved tasks, a failed first read is not repeated. Plan stays empty until the next focus. Older
- [x] **Bug, before the release:** a syllabus import can't be saved when the frontend and backend have different addresses. `callBatchImport` in `SyllabusImportDialog.tsx` always uses `/api` and sends no login cookie to another address. Found on 2026-12-29 while checking the documents
- [x] The note under "Let the AI see my open tasks" does not mention that the list also holds the settings for notifications and ticking. Fixed (2026-12-29)
- [x] Week in Chinese still shows English dates and labels, such as "Mon 7/13", "Jul 13 – Jul 16" and "all-day". Seen in the Help videos on 2026-12-29. Fixed (2026-12-29)

## At the release of 2.16.0

- [ ] Before the merge into `main`: show Tommy the tokens that Codex and Claude used for the whole version (`node .planning/usage-total.mjs`)
- [ ] `npm run texts` in `frontend` must end with "All texts are translated."
- [ ] Tommy opens one Help video on an iPhone, for example "Move a task to another day", also with the installed app. Then check that the server sends no long `max-age` for `/help-walkthroughs/`, or a new recording is not shown
- [ ] Record the Help videos again if a page in them has changed (`npm run record-help` in `frontend`)
- [ ] Add `AI_KEY_SECRET` to the server settings on Render (`openssl rand -base64 32`) and keep a copy in a safe place. If it is lost, everybody has to enter their key again
- [ ] On Render, with a real key that Tommy enters: ask Claude once, cancel one request, and try an answer that takes long. The network there could cut a connection that stays silent for up to two minutes
- [ ] After the release, delete `ANTHROPIC_API_KEY` on Render. Nothing uses it any more
- [ ] On Render, check that the server sees each visitor's own network address. The limit of 10 key checks an hour also counts per address. If it sees only the address of a proxy, all users share those 10. Try it with two accounts on two networks
- [ ] Update the server first and the app after it. With the old server, the new app would erase the email address when someone switches only the email messages on or off

## Release notes draft for 2.16.0

Add lines here as steps finish. Copy them to `RELEASENOTES.md` and `frontend/src/app/releaseNotes.ts` at release.

- Added: Plan is the new home page. It sorts your tasks into Up Next, On the Horizon and Long-Term Direction, so today and your long-term goals are in one place.
- Added: Type a task on Plan and press Enter to add it. A task no longer needs a date.
- Added: Move a task to another day or section from Plan, or skip one day of a repeating task.
- Added: Old unfinished lists tasks that are more than 30 days overdue. You can clear them one by one or all together.
- Improved: Finish a task with one click on Plan and in Day, and undo it for five seconds. The confirmation question and Mark All Done are gone.
- Improved: Day, Week and Month are now together under Calendar, which opens the view you used last. The old Today page is now Day.
- Improved: The quick tour and the Help Center now start with Plan.
- Improved: Changing your password signs out your other devices and unlinks linked accounts.
- Improved: Changing your email address asks for your current password.
- Improved: If you are signed out, your tasks stay on the screen, and changes that were not sent yet are kept until you sign in again.
- Added: Store your own Claude API key in Settings. It works on all your devices, and only its last four characters are ever shown again.
- Added: With your own key, Add or change with AI asks Claude for you. No copying and pasting, and you still check everything before it is saved.
- Improved: The syllabus import can use your own Claude key. You see exactly what is sent, days without class are left out, and anything that could not be read is named. Without a key, copying works as before.
- Fixed: Unfinished tasks that need ticking now stay in your planner, even after 30 days. This includes overdue tasks, tasks without a date and recurring tasks.
- Fixed: Deleting a task stops its upcoming start notifications.
- Fixed: Multi-day tasks keep their end date and send a start notification only on the first day. If unfinished after the last day, they count once in Stats as overdue.
- Fixed: When you change a recurring task to a one-time task, it stays one-time after you reload.
- Fixed: Task changes you make offline are kept and saved when you reconnect, even if you log out or your login expires first.
- Fixed: If you change the same task on two devices, the latest change is kept. A task you deleted stays deleted.
- Fixed: Your saved tasks still show when you open the app offline.
- Fixed: A task with a time that cannot be read no longer stops the day from opening.

- Added: Keep classes and appointments on your calendar without a checkbox. New repeating tasks and imported classes start this way. Review older repeating tasks on Plan or change your choices in Settings.
- Added: See today’s scheduled tasks in one line on Plan, with the next start time. Open the line for the full list.
- Improved: Plan shows a repeating task once. See today’s task, the latest missed day within 30 days, or the next non-daily repeat later this week.
- Improved: Past calendar days outline missed work in red and show finished tasks in gray with a check. Past appointments are gray without a check. Month shows missed work first.
- Improved: Stats counts multi-day work once and leaves out tasks that need no ticking. Your earlier ticks still count.
- Improved: One-time appointments without a checkbox are cleared 30 days after their last day. Calendar dates for repeating tasks older than 30 days stay hidden.
- Fixed: Importing the same calendar again keeps your ticks. If your tasks cannot be loaded, nothing is imported and you can try again later.
- Fixed: If you switch accounts or sign out during a calendar import, the import and its messages never appear in the other account.
- Fixed: Editing a task keeps the map service you chose for it.
- Fixed: Changes arriving from another device while you edit in Week keep their ticks, skips and notes for individual days.
- Fixed: If a repeating task becomes one-time on another device, choosing This day only leaves it alone.
- Fixed: Double-clicking Save or Add saves a task or reminder only once.
- Fixed: A second tap cannot answer a newly opened edit or delete question, or finish a syllabus import while you close its editor.
- Added: Break a big goal into steps. The goal shows your next step and how long you have, and finishing or deleting the goal keeps its steps.
- Added: Give a task a deadline. Plan shows when it is due and stops you from planning it later than that.
- Added: Put imported assignments and exams under one bigger task, so a whole course takes one line on Plan until something is close.
- Improved: Importing the same calendar again keeps your deadlines and the bigger tasks you chose.
- Improved: The tasks found in your syllabus wait for 24 hours. Open the import again and choose Resume to continue.
- Fixed: The syllabus import window always starts empty, and it stays open until your tasks are saved, so you never miss an error.
- Added: Recently deleted in Settings brings back anything you deleted in the last hour, one task or everything deleted together. After that, ask the admin, who can bring it back for 30 days.
- Added: Deleted something by mistake? Choose Undo in the message. It works for a task, a whole series, a single day, a syllabus and Clear all, even without a connection.
- Fixed: An event you deleted and then imported again now stays on your calendar.
- Added: Say everything on your mind once and turn it into tasks with any AI you already use. Choose Add or change with AI on Plan, and check the list before anything is added.
- Added: Let your AI change your plan too: move, edit, finish, reopen or delete tasks, or change a single day of a repeating task. You see the old and the new values first, and deleting needs a second confirmation.
- Added: Choose Add to Plan on a reminder to turn it into tasks.
- Improved: You can import a course syllabus from Plan too, and you stay there afterwards.
- Added: Help train TaskTide's own AI. What you write to change your plan with AI, the task list you share, the AI's answer and the changes you confirm are saved for it. The window tells you before you confirm, and you can turn it off there or in Settings and delete what is stored.
- Improved: Enter your section and weekly classes when you import a syllabus, so classes of other sections stay out of your plan.
- Improved: The Help Center is much shorter and has a search field. Type a word such as “delete” to find the answer.
- Added: Eight short videos in the Help Center show how to do something, for example how to move a task or bring back a deleted one.
- Fixed: In Week on a phone, press and hold keeps the day and time you chose.
- Fixed: Week shows dates in Chinese when you use the app in Chinese.
- Fixed: Week shows a task that lasts several days until its last day, also without an end time.
- Fixed: A note you are typing is saved when you leave the page, for example with the Back button of the browser. For a repeating task it is saved for that day only.
- Improved: Stats no longer compares with the 30 days before, because finished tasks are removed after 30 days and the comparison was wrong.
- Fixed: The bar at the top no longer jumps away when you open a menu or a window on a page you have scrolled.
- Improved: Notifications have their own place in Settings, which shows whether this device gets them.
- Fixed: Notifications you turned off stay off, and a device only gets messages for the account that is signed in.
- Added: One-time tasks follow you to another time zone. A 2 PM meeting shows the right local time where you are, and its notification comes at the right moment. Choose When I travel in the task to keep the clock time instead.
- Added: Repeating tasks keep their clock time when you travel. If a weekly call should show the local time instead, choose Follow my time zone in that task, or in Settings for all of them.
- Improved: Calendar files keep their time zones. An event from another place shows the right time where you are, and exported tasks are right in other calendars too.
- Added: Your own AI can also choose what happens to a task when you travel.
- Fixed: If you move a task to a later time after its notification, you get a new one.
- Added: Choose for every task when it notifies you: at the start, minutes, hours or a day before, or not at all. Set the usual time for all other tasks in Settings.
- Added: Your own AI can set notifications too, if you ask it to.
- Fixed: Tasks that start just after midnight now notify you as well.
- Added: Reminders work without a connection. Add, change or finish them offline, and they are saved when you are online again.
- Added: A morning message names today's tasks and the deadlines ahead, and an evening message names what is still open. Nothing to say means no message. Choose the times in Settings or switch them off.
- Added: Choose for every deadline how early it is named: 1 day, 3 days or 1 week before, or not at all.

- 新增：「计划」成为新的首页，把任务分为「接下来」「近期计划」和「长期方向」，今天的事和长期目标都在一处。
- 新增：在「计划」中输入任务并按回车即可添加。任务不再必须有日期。
- 新增：可以在「计划」中把任务移到别的日期或部分，也可以跳过重复任务的某一天。
- 新增：「很久前未完成」列出逾期超过 30 天的任务，可以逐项处理，也可以全部清除。
- 改进：在「计划」和日视图中点一下即可完成任务，五秒内可以撤销。确认提示和「全部完成」按钮已移除。
- 改进：日、周、月视图现在都在「日历」中，并会打开您上次使用的视图。原来的今天页面现在叫日视图。
- 改进：快速引导和帮助中心现在从「计划」开始介绍。
- 改进：帮助中心现已说明任务何时逾期，以及哪些任务会在 30 天后被移除。
- 修复：需要勾选但未完成的任务即使超过 30 天也会保留，包括逾期任务、没有日期的任务和重复任务。
- 修复：删除任务后，您不会再收到该任务即将开始的通知。
- 修复：跨日任务保存后会保留结束日期，仅在首日发送开始提醒。最后一天过后仍未完成的任务，在统计中只计为一项逾期任务。
- 修复：将重复任务改为一次性任务后，重新加载页面也会保留这一设置。
- 修复：离线时对任务的更改会保留，并在重新联网后保存，即使您先退出登录或登录已过期。
- 修复：在两台设备上修改同一任务时，会保留最后一次修改。已删除的任务不会再出现。
- 修复：离线打开应用时，仍会显示已保存的任务。
- 修复：任务时间无法识别时，不再导致当天页面无法打开。

- 新增：课程和预约可以只显示在日历上，不用勾选。新建的重复任务和导入的课程默认如此。可在「计划」中检查旧任务，也可随时在「设置」中更改。
- 新增：「计划」用一行汇总今天的安排，并显示下一个开始时间。展开即可查看全部安排。
- 改进：每项重复任务只列一次。优先显示今天要做的事，其次显示过去 30 天内最近错过的一次，或未来几天内下一次非每日安排。
- 改进：日历用红框标出近期错过的任务。已完成的任务为灰色带勾，过去的预约为灰色不带勾。月视图优先显示错过的任务。
- 改进：统计中，跨日任务只算一次，不用勾选的任务不计入。以前的勾选记录仍然计入。
- 改进：不用勾选的一次性预约在最后一天过后保留 30 天。日历不再显示重复任务超过 30 天的旧日期。
- 修复：再次导入同一日历会保留勾选记录。如果无法读取您的任务，则不会导入，可以稍后再试。
- 修复：导入日历时退出或切换账号，导入内容和提示不会出现在另一个账号。
- 修复：编辑任务时会保留为该任务选择的地图服务。
- 修复：在周视图编辑时，会保留其他设备刚保存的单日勾选、跳过和备注。
- 修复：如果另一台设备已将任务改为一次性任务，选择「仅这一天」会保留该任务。
- 修复：双击「保存」或「添加」只会保存一份任务或提醒。
- 修复：连续点击时，第二下不会误答刚打开的编辑或删除提示，也不会在关闭课程编辑窗口时误导入整个大纲。
- 新增：可以把大目标拆成步骤。目标会显示下一步是什么、还有多久。完成或删除目标后，步骤会保留。
- 新增：可以为任务设置截止日期。「计划」会显示何时截止，并避免把任务安排到截止日期之后。
- 新增：导入的作业和考试可以放到一个大任务下。整门课在「计划」中只占一行，临近的任务会单独显示。
- 改进：再次导入同一日历会保留您设置的截止日期和选择的大任务。
- 改进：读取课程大纲时可以打开其他页面，24 小时内回来就能继续。
- 修复：课程大纲导入窗口每次打开都是空的，并且在任务保存完之前不会关闭，您不会错过错误提示。
- 新增：「设置」中的「最近删除」可以找回一小时内删除的内容，单个恢复或一起恢复都可以。超过一小时后可以联系管理员，30 天内都能恢复。
- 新增：不小心删错了？点提示中的「撤销」即可恢复。单个任务、整个重复任务、某一天、整个课程大纲和「全部清除」都支持，没有网络时也可以。
- 修复：删除后又重新导入的日历事件，现在会一直保留在日历上。
- 新增：把想到的事一次说完，用任意一个常用的 AI 变成任务。在「计划」中点「用 AI 添加或修改」，检查列表后才会添加。
- 新增：也可以让 AI 调整计划：移动、编辑、完成、重新打开或删除任务，或只改重复任务的某一天。保存前会显示新旧内容，删除还需要再次确认。
- 新增：点提醒上的「添加到计划」，可以把它变成任务。
- 改进：现在也可以在「计划」中导入课程大纲，完成后会留在「计划」。
- 新增：帮助训练 TaskTide 自己的 AI。用 AI 修改计划时，会保存您写的内容、提供的任务列表、AI 的回答和确认的更改。确认之前窗口会提示，可以在那里或「设置」中关闭，也可以删除已保存的内容。
- 改进：导入课程大纲时可以填写班号和每周的课，其他班的课就不会加入计划。
- 修复：帮助中心的说明现在与应用一致，任务通知的中文说明也已补全。
- 改进：通知在「设置」中有了自己的位置，并会显示这台设备是否会收到通知。
- 修复：关闭通知后会一直保持关闭，设备只会收到当前登录账号的通知。
- 新增：一次性任务会跟随您到其他时区。下午 2 点的会议会显示为您所在地的正确时间，通知也会准时发送。如需保持原来的钟点，可在任务的「旅行时」中选择。
- 新增：旅行时，重复任务保持原来的钟点。如果每周的通话应显示当地时间，可在该任务中选择「跟随我的时区」，或在「设置」中为所有重复任务选择。
- 修复：收到通知后把任务改到更晚的时间，会再收到一次新的通知。
- 新增：每个任务都可以选择何时通知：开始时、提前几分钟、几小时或一天，也可以不通知。其他任务的默认时间可以在「设置」中修改。
- 新增：也可以让你自己的 AI 设置通知时间。
- 修复：午夜刚过就开始的任务，现在也会通知你。
- 新增：没有网络时也可以使用提醒。离线添加、修改或完成的提醒，会在重新联网后保存。
- 新增：早上的消息会列出今天的任务和临近的截止日期，傍晚的消息会列出还没完成的任务。没有内容就不会发送。可以在「设置」中选择时间或关闭。
- 新增：每个截止日期都可以选择提前 1 天、3 天或 1 周提醒，也可以不提醒。
- 改进：日历文件会保留时区。来自其他地方的事件会显示您所在地的正确时间，导出的任务在其他日历中也会显示正确的时间。
- 新增：您自己的 AI 也可以选择旅行时任务的时间是否改变。

## Not planned

Automatic AI planning on the server, reading dates from titles, manual ordering, projects, tags and shared plans (10).
