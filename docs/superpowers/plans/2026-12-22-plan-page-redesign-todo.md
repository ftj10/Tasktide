# Plan Page Redesign: To-Do List

Updated: 2026-12-23
Design: [2026-12-22-plan-page-redesign-design.md](../specs/2026-12-22-plan-page-redesign-design.md). Section numbers below refer to it.

## Where we are

- [x] Overall design approved
- [x] Phase 0 built, tested and committed locally (2026-12-23)
- [x] Phase 1, step 1 (offline saving) built, tested and committed locally (2026-12-23)
- [x] Phase 1 finished and committed locally (2026-12-24)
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

- [ ] "I need to tick this off" setting; off by default for new recurring tasks (5.3)
- [ ] Imported recurring classes start as Schedule-Only (5.3)
- [ ] One-time screen to choose which existing recurring tasks need ticking (5.3)
- [ ] One collapsed "scheduled today" line in Plan (5.3)
- [ ] Count a multi-day task once in Stats, not once per day (5.3)
- [ ] Leave routines out of completion rate, overdue count and streaks (5.3)
- [ ] Show the next occurrence of non-daily recurring tasks in Later this week (5.1)
- [ ] Carry over a missed recurring task as one row (5.4)
- [ ] Remove one-time routine items 30 days after their last day (5.7)
- [ ] Past tasks: missed in red outline, done in gray with a check, routines in gray (5.9)
- [ ] Remove the check mark Month puts on every past day (5.9)
- [ ] Stop showing recurring tasks ticked over 30 days ago as unfinished (5.9)

## D. Phase 3: Parent items and deadlines

- [ ] Link an item to a parent, from the parent or from the item, and refuse circular links (5.6)
- [ ] Show supporting items under their parent, and a parent label on items in a nearer section (5.6)
- [ ] Ask for a parent once during syllabus and ICS import, with new, existing or skip (5.6)
- [ ] Nearest step and its time on long-term items, or "No next step yet", with an Add button (5.6)
- [ ] Deadlines (5.1, 7)

## E. Phase 4: Paste a plan

- [ ] Read the pasted format: sections, items, details, steps, dates, deadlines and parents (8)
- [ ] Review screen: edit, untick, possible duplicates, unrecognized lines (8)
- [ ] Copy button for the AI prompt, with today's date filled in (8)
- [ ] "Add to Plan" on reminders (8)

## F. Phase 5: Useful notifications

- [ ] 10:00 message names real items; nothing is sent when Today is empty (5.8)
- [ ] 21:00 message only when items in Today are still open (5.8)
- [ ] Same rules for browsers without push (5.8)
- [ ] Shared test data so the app and the server agree on what is in Today (7)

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
- [ ] **Syllabus import:** an excluded date written with dots fails its item while the others are saved, so importing again creates duplicates
- [ ] **Calendar import:** an imported event that was deleted, then imported again, disappears after a reload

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
- [ ] The result message of deleting a whole syllabus on Plan or Week can still appear after logging out and signing in as someone else. Day and Settings already drop it
- [ ] Week view may draw a multi-day task that has a start time but no end time as one hour on the first day only. Reported in review, not tested
- [x] Day page: a start time that cannot be read, such as "9:00 AM" from an import, stops the page from opening. Fixed with the Day changes in step 5 (2026-12-23)
- [ ] Stats compares the last 30 days with the 30 days before. Finished tasks are erased after 30 days, so the earlier period always looks like nothing was done (confirmed 2026-12-24)
- [ ] Leaving Day or Plan with the browser's Back button while typing a note loses that text
- [ ] Record 12 missing Help Center walkthrough GIFs (from earlier versions): style a note, edit a note in place, copy a reminder, mobile bottom navigation, add your email, switch accounts, change password, settings import and export, forgot password, and from Phase 1: add a task on Plan, finish a task and undo it, move a task

## Release notes draft for 2.16.0

Add lines here as steps finish. Copy them to `RELEASENOTES.md` and `frontend/src/app/releaseNotes.ts` at release.

- Added: Plan is the new home page. It sorts your tasks into Up Next, On the Horizon and Long-Term Direction, so today and your long-term goals are in one place.
- Added: Type a task on Plan and press Enter to add it. A task no longer needs a date.
- Added: Move a task to another day or section from Plan, or skip one day of a repeating task.
- Added: Old unfinished lists tasks that are more than 30 days overdue. You can clear them one by one or all together.
- Improved: Finish a task with one click on Plan and in Day, and undo it for five seconds. The confirmation question and Mark All Done are gone.
- Improved: Day, Week and Month are now together under Calendar, which opens the view you used last. The old Today page is now Day.
- Improved: The quick tour and the Help Center now start with Plan.
- Improved: The Help Center explains when a task becomes overdue and which tasks are removed after 30 days.
- Fixed: Unfinished tasks now stay in your planner, even after 30 days. This includes overdue tasks, tasks without a date and recurring tasks.
- Fixed: Deleting a task stops its upcoming start notifications.
- Fixed: Multi-day tasks keep their end date and send a start notification only on the first day. If unfinished after the last day, they count once in Stats as overdue.
- Fixed: When you change a recurring task to a one-time task, it stays one-time after you reload.
- Fixed: Task changes you make offline are kept and saved when you reconnect, even if you log out or your login expires first.
- Fixed: If you change the same task on two devices, the latest change is kept. A task you deleted stays deleted.
- Fixed: Your saved tasks still show when you open the app offline.
- Fixed: A task with a time that cannot be read no longer stops the day from opening.

- 新增：「计划」成为新的首页，把任务分为「接下来」「近期计划」和「长期方向」，今天的事和长期目标都在一处。
- 新增：在「计划」中输入任务并按回车即可添加。任务不再必须有日期。
- 新增：可以在「计划」中把任务移到别的日期或部分，也可以跳过重复任务的某一天。
- 新增：「很久前未完成」列出逾期超过 30 天的任务，可以逐项处理，也可以全部清除。
- 改进：在「计划」和日视图中点一下即可完成任务，五秒内可以撤销。确认提示和「全部完成」按钮已移除。
- 改进：日、周、月视图现在都在「日历」中，并会打开您上次使用的视图。原来的今天页面现在叫日视图。
- 改进：快速引导和帮助中心现在从「计划」开始介绍。
- 改进：帮助中心现已说明任务何时逾期，以及哪些任务会在 30 天后被移除。
- 修复：未完成的任务即使超过 30 天也会保留，包括逾期任务、没有日期的任务和重复任务。
- 修复：删除任务后，您不会再收到该任务即将开始的通知。
- 修复：跨日任务保存后会保留结束日期，仅在首日发送开始提醒。最后一天过后仍未完成的任务，在统计中只计为一项逾期任务。
- 修复：将重复任务改为一次性任务后，重新加载页面也会保留这一设置。
- 修复：离线时对任务的更改会保留，并在重新联网后保存，即使您先退出登录或登录已过期。
- 修复：在两台设备上修改同一任务时，会保留最后一次修改。已删除的任务不会再出现。
- 修复：离线打开应用时，仍会显示已保存的任务。
- 修复：任务时间无法识别时，不再导致当天页面无法打开。

## Not planned

Automatic AI planning on the server, reading dates from titles, manual ordering, projects, tags and shared plans (10).
