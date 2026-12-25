# Change tasks by text, and restore deleted tasks (Phase 4)

Status: approved by Tommy on 2026-12-25, after a check against the app as it was at the end of Phase 3. It replaces section 8 of the [Plan page redesign](2026-12-22-plan-page-redesign-design.md).

## 1. Goal

Say what you want in your own words, and TaskTide shows the resulting changes. You check and confirm them. This phase uses any AI assistant through copy and paste. The screen is built so that a built-in AI can replace the copying later without changing the rest.

## 2. Decisions by Tommy (2026-12-25)

1. The pasted answer can do everything that concerns tasks: add, edit, finish, delete, repeat and link. Login, passwords and settings are not included.
2. The syllabus import stays, with its fixed questions.
3. Tasks that would be deleted are listed, with "Are you sure?", before anything happens.
4. A normal user can restore deleted tasks for 1 hour. After that they contact the admin.
5. An admin can restore their own and other people's deleted tasks as long as they are still in the database (30 days).
6. The review must stay calm: not many things at once in one window.
7. Save examples for training a model later. This is on by default and can be turned off.

## 3. How it works today

- Deleting sets `deletedAt` and hides the task. The cleanup removes it 30 days later (ADR 0007). There is no way to restore it in the app.
- Finished tasks are removed 30 days after they were finished, even when they were deleted later. A task finished 25 days ago and deleted today is gone in 5 days.
- Deleting the same task or syllabus batch again sets a new deletion time.
- The delete dialog asks first, but there is no Undo.
- Nothing records which tasks were deleted together. Saving a deleted task again does not bring it back.
- Offline, a deletion replaces a waiting change of the same task, so that change never reaches the server. Deleting a whole syllabus needs a connection.
- There are two cleanups: one every six hours, and one each time a user's tasks are loaded or saved. The first also removes one-time tasks without a checkbox 30 days after their last day.
- Saving a new task or an import over a deleted one with the same id changes the deleted copy, and the task stays deleted. That is why an event that was deleted and imported again disappears after a reload.
- Removing one day of a repeating task is a change of that task, not a deletion. "Skip this one" on Plan has Undo, "This day only" in the editor has not. Reminders are deleted for good.
- The server checks dates, deadlines, the start of a repetition and weekdays. Times, an end before the start and the tick setting of new repeating tasks are handled only in the app, partly by rewriting the value without a word.
- The syllabus import asks for days of preparation before exams and before assignments, types to skip, and other wishes. Both ways may add up to five questions from the AI, which can include the section.

## 4. Restore deleted tasks

This is built first, because it protects every deletion of whole tasks, not only pasted ones: single tasks, a syllabus, "Clear all" and pasted lists. Reminders are not part of it. Single days of a repeating task get Undo, but are not listed under "Recently deleted".

- After deleting on Plan, Day or Week, the message says "Deleted · Undo". Week shows no message today. "This day only" gets the same Undo as "Skip this one".
- A waiting deletion remembers the change it replaced. Undo before it was sent puts that change back, also for a task created offline. Otherwise the change is sent first and then the deletion, so a later restore includes it. A task created and deleted offline is never sent.
- Undo after the deletion was sent, and every other restore, uses a new restore request and needs a connection; without one the message says so. Deleting a whole syllabus still needs a connection. Waiting changes are sent first; if that fails, nothing is deleted.
- Settings has "Recently deleted". Tasks deleted in the last hour are listed with the time left and a Restore button, grouped by deletion, with "Restore all". The app sends one shared id with every deletion for this, also when it removes many tasks. A deletion without an id, from an app left open, is its own group. Below it: "3 older tasks. Ask the admin to bring them back within 30 days", with a button that opens the question form in Help with the request already written. The admin sees questions in Help; TaskTide does not notify the admin.
- The server decides. It uses its own clock and the stored deletion time, and refuses a normal user after 60 minutes, whatever the app shows. Deleting offline starts the hour when the deletion reaches the server.
- Deleting a task that is already deleted no longer changes its time, so the hour and the 30 days cannot be extended by accident. This includes deleting a syllabus again.
- Saving a new task or an import over a deleted one brings it back as the new version only when it is newer than the deletion. Otherwise the deleted copy stays untouched. Editing a deleted task still does not bring it back. This also fixes the event that disappears after being imported again.
- Restoring counts as an edit, so an older waiting change from another device does not undo it.
- Deleted tasks are kept for 30 days after deletion, also when they were finished long before. After restoring, the 30 days count from the day of restoring, for finished tasks and for tasks without a checkbox, otherwise an old one would disappear again at once. Both cleanups use the same rule.
- A restored task comes back as it was: ticks, notes, parent, deadline and single-day changes of the last 30 days.
- Admins have "Restore for a user" in Settings: enter a username, see that person's deleted tasks (title, date, deletion time; no notes), choose, restore. The server checks the current admin rights of the account on every request, including admins named in the server settings, and records on the task who restored it and when.

## 5. Say what you want

### Entrances
"Add or change with AI" on Plan offers two choices:
- **Course syllabus:** the existing import. Started from Plan it returns to Plan. Otherwise unchanged except one new fixed question: your section, and which lectures, labs and tutorials you have each week. The answer is passed on to the check for unclear points and into the copied prompt, so the section is not asked again.
- **Anything else:** the flow below.

### Flow
1. Write or dictate your words in one box.
2. Choose whether the AI may see your open tasks. Without them it can only add. With them the prompt lists title, day, repetition and parent, never notes, and also what was finished in the last 7 days, so it can be reopened. This needs the complete task list; when it cannot be loaded, the AI can only add. A line says that the text goes to the AI you choose.
3. Copy the prompt and paste the answer. The words and the step are kept on this device for this account, because on a phone you leave the app in between.
4. Review, then confirm.

### Review
- The top line sums up: "Add 3 · Change 2 · Delete 1". Below it one short row per task, in these groups. A group with more than five rows shows five and "Show all".
- A changed row shows only what changes, old → new. A tap opens the details, one row at a time, where they can be edited. Every row can be unticked.
- Rows that need attention come first: a possible duplicate starts unticked; a task that was changed or removed since copying, an invalid value and an unknown line are marked with the reason and are never applied silently.
- If deletions are ticked, Confirm opens a second small window that lists only those tasks: "Delete these 2 tasks? You can restore them for 1 hour." Without deletions there is no second window.
- After confirming, one message sums up what was done.

### What the answer can contain
JSON, because it is never read by a person, a program can check it exactly, and the text format of the old section 8 cannot describe edits.

```json
{
  "list": "a7f3",
  "changes": [
    { "action": "add", "ref": "N1", "title": "Finish my applications", "section": "horizon", "priority": 2 },
    { "action": "add", "title": "Ask for a reference letter", "date": "2027-01-05", "parent": "N1" },
    { "action": "add", "title": "Gym", "date": "2027-01-04", "startTime": "18:00", "endTime": "19:00",
      "repeat": { "every": "week", "weekdays": [1, 3], "until": "2027-04-30" } },
    { "action": "edit", "task": "T4", "set": { "date": "2027-01-05" }, "addNote": "The closest shop is closed" },
    { "action": "editDay", "task": "T7", "day": "2027-01-11", "set": { "startTime": "19:00" } },
    { "action": "skipDay", "task": "T7", "day": "2027-01-18" },
    { "action": "finish", "task": "T9" },
    { "action": "delete", "task": "T12" }
  ]
}
```

- Fields: title, date, endDate, startTime, endTime, location, note, priority (1 most urgent to 5), deadline, needsTicking, repeat, parent, section. `null` in `set` clears a field; in `editDay` it returns the field to the value of the series. A note may contain checkbox lines. A bigger task gets its steps through `parent`. A new repeating task does not need ticking unless `needsTicking` says so, as in the editor. `reopen` undoes `finish`; for repeating tasks both need a `day`. `editDay` can only change title, times, location, note and priority.
- Tasks are named T1, T2, … only for this prompt. The code in `list` must match the last copied prompt of this account; otherwise only additions are accepted.
- Everything else is refused: unknown actions, unknown fields, unknown tasks, finishing a task without a checkbox, more than 100 changes. All rules of the editor apply, for example that a plan may not be after its deadline. For this the rules that only the app has move into one shared check, used by the editor and the review. A combination the app would quietly rewrite, such as a time without a day, is shown as invalid instead.
- The AI is told to suggest a priority, to keep reasons as notes, never to invent dates and never to delete unless asked. The app does not rely on it.
- Text around the JSON and code fences are ignored. An answer that was cut off is refused as a whole, with a hint to ask the AI for a shorter one.

### Saving
Confirm reads the current tasks again and goes through the same path as changes made by hand, so it works offline and the latest edit wins. Tasks are sent one after another; what is not sent yet stays on the device and is sent later. A change the server refuses is reported as today.

### Reminders
"Add to Plan" on a reminder opens step 1 with its title and text in the box. The reminder is not changed.

## 6. Training examples

- A switch in Settings, "Help train TaskTide's own AI", on by default (Tommy, 2026-12-25) and explained in one sentence. When it is off, nothing is stored on the server.
- Because it is on by default, the review always says so before anything is stored: one line above Confirm, "Your words and these changes help train TaskTide's own AI", with "Turn off" right there. Cancelling stores nothing.
- When on, a confirmed review stores the words, the task list in the prompt, the AI's answer, what was confirmed, the language and the date.
- Turning it off offers to delete what was stored. Examples are never public and never shown to other users. They are part of the backup, and sending one has its own size limit.
- Before training on answers of an AI company, its terms are checked. Examples record where an answer came from if the user says so.

## 7. Built-in AI, later

Not in this phase. It would replace steps 2 and 3 with one button. The server would check the answer with the rules of section 5, and limit length and requests per day.

## 8. Order

0. The syllabus window starts fresh each time it opens. This solves the three problems left open in Phase 3
1. Restore deleted tasks
2. Add by text, with the review, and "Add to Plan" on reminders
3. Edit, finish, delete and single days by text
4. Syllabus question, training examples, Help Center and docs. The Help answers about "Clear all" and about automatic deletion, README, the glossary, the server glossary and ADR 0007 describe deletion as it is today; they are corrected with order 1

## 9. Done when

- A normal user restores a deleted task after 59 minutes and is refused after 61, also with a direct request. An admin restores another user's task on day 29. A normal user cannot see or restore anyone else's tasks.
- Deleting twice does not extend the hour.
- A task finished 25 days ago, deleted and restored 10 days later is still there the next day.
- Offline: edit a task, delete it, Undo: the edit is still there and reaches the server. The same with a task created offline.
- Edit offline, delete, go online, restore: the edit is there.
- A restored old task without a checkbox is still there after both cleanups.
- An event deleted and imported again stays after a reload.
- An admin named only in the server settings can restore; an account that lost its admin rights cannot.
- The example above gives "Add 3 · Change 4 · Delete 1", the parent and its step are linked, and the second window names exactly one task.
- Cancelling at any point changes nothing.
- An answer from an older prompt or another account cannot change a task.
- 40 changes at 390 px, in Chinese, stay readable.

## 10. Not included

Voice recognition inside the app (the phone keyboard has it), undoing a whole confirmed list, restoring old versions of edited tasks, restoring reminders, reminders by text, moving a single day of a repeating task to another date, and anything outside tasks.
