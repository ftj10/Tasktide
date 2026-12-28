# Times that know their time zone

Status: approved by Tommy on 2026-12-27. It is built inside Phase 5, before "Notify me" of the [notifications design](2026-12-26-useful-notifications-design.md), because the messages are built on it.

## 1. Why

A task only stores "14:00". Someone who travels, or works with people elsewhere, sees 14:00 everywhere and misses an online meeting. But moving every time would be wrong too: medicine at 8:00 stays at 8:00.

## 2. Decisions by Tommy (2026-12-27)

1. A task with a time also stores its time zone, by itself.
2. One-time tasks change with the user's time zone.
3. Repeating tasks keep their clock time by default. A setting changes this for all of them, back and forth, at any time.
4. Every single task can have its own choice.

## 3. How it works today

- Date, start time and end time are stored as plain text without a time zone. They look the same everywhere.
- "Today" is the day of the device.
- The server uses the time zone of each device for its messages.
- Calendar import: a time in UTC is converted to the time of the device once. A time with a named time zone is taken as it is written, so 9:00 in Vancouver is imported as 9:00 here. Calendar export writes times without a time zone.

## 4. The rules

"Here" is the time zone of the device.

| Task | Normally | Can be changed |
|---|---|---|
| One-time, with a start time | Follows my time zone | For this task |
| Repeating, with a start time | Keeps the same clock time | In Settings for all, or for this task |
| Without a start time, deadlines | Never changes | No |

- **Keep the same clock time:** 8:00 is 8:00 everywhere. As today.
- **Follow my time zone:** the moment stays the same. 14:00 in Vancouver is shown as 17:00 in Toronto in summer (16:00 in winter).
- Every new task with a start time stores the time zone it was made in. This also happens for tasks that keep their clock time, so the choice can be changed later without losing anything.
- Changing the day or a time of a task stores the time zone of here, also for tasks that keep their clock time. The only exception is a repeating task that follows: it stays in its own time zone (section 5). Other changes, such as a tick or a new title, never touch the time zone.
- Changing the setting never changes a task. It only changes how tasks are shown.
- The choice belongs to the whole repeating task, not to a single day of it. Saving with "This day only" still changes it for the whole task.
- The first time typed for a repeating task that had none counts in the time zone of here.

**Tasks from before this change** have no time zone:

- One-time: they keep their clock time until someone changes their day or time. The editor then shows "Follow my time zone" at once, and another choice is still possible.
- Repeating: when "Follow my time zone" is turned on in Settings for the first time, the account remembers the time zone of here, and these tasks count as made there. The card in Settings names it. Turning the setting off and on again keeps that first time zone.
- If someone chooses "Follow my time zone" for one of them, it gets the time zone of here at that moment.

### 4.1 Another day

A changed time can fall on the next day or the day before: 22:00 in Vancouver is 1:00 the next day in Toronto, and 1:00 in Toronto is 22:00 the day before in Vancouver.

- The task is shown on the day it has here, in Plan, Day, Week, Month and in messages. Today, Overdue and the sections of Plan use that day.
- A repeating task is still ticked, changed or skipped for its original day, so a tick made in Toronto is the same tick in Vancouver. Questions and messages name the day shown here.
- Around a clock change, two days of the same repeating task can fall on one day here, and none on another. Both are shown.
- A one-time task that ends after midnight here is shown on both days, like every task over two days. A repeating one is shown on the day it starts, with its end time; only the time grid in Week draws it until its real end.
- A deadline does not change. If the planned day falls after the deadline only because of travelling, nothing is refused: ticks and other changes still work. The usual check happens when someone changes the day or the deadline.
- If someone removes the start time, the task stays on the day shown here.
- Plan still shows one line for a repeating task. If two of its days fall on today, it is the first one that is not finished.
- Statistics count a repeating task on its original day, so past numbers do not change while travelling.

### 4.2 Clock changes in summer and winter

Every day is calculated on its own with the rules of both places. A weekly meeting at 9:00 in Vancouver can therefore be shown at another hour for some weeks, if the places change their clocks on different dates. A time that does not exist in that night moves forward by the missing hour. One that exists twice means the first.

The rules come from the browser and from the Node version of the server, so both need current data. British Columbia and Alberta stopped changing their clocks in 2026: since November 2026, Vancouver is 2 hours behind Toronto in winter and 3 in summer. Node knows this from 22.24 on. The examples in this design with 3 hours are true in summer.

## 5. What the user sees

- **Task editor**, below the times, only with a start time: **When I travel**.
  - One-time: "Follow my time zone" (normal) or "Keep the same clock time".
  - Repeating: "As in Settings (keep the same clock time)" (normal), "Keep the same clock time" or "Follow my time zone".
  - Changing the choice shows the new time at once, before saving.
- **A one-time task** is shown and changed in the time of here. Saving a new time stores the time zone of here.
- **A repeating task that follows** has its rule in its own time zone, because "every Monday" means Monday there. If that is not the time zone of here, the editor says so below the time: "Pacific Time. Here it is 12:00." A time typed there counts in Vancouver. "This day only" works the same way, and so does turning the task into a one-time one.
- Everywhere else only the time of here is shown, without the name of a time zone.
- Names of time zones come from the browser in the language of the user, for example "Pacific Time" or "北美太平洋时间".
- **Settings**, a small card **Time zone**: "Now: Eastern Time", and for repeating tasks "Keep the same clock time" (normal) or "Follow my time zone". It belongs to the account and applies to all its devices. Changing it needs a connection; the last known choice is used offline.
- When TaskTide notices a new time zone, it says once: "You are in another time zone now: Eastern Time. Tasks that follow you show the time here." Only if at least one shown time has changed.
- "Add or change with AI": times in an answer mean here for new and one-time tasks. For a repeating task that follows another time zone they mean that zone, and the review names it. The choice "When I travel" can be set too.

## 6. Messages before a start

- A task that follows: at the same moment everywhere, whatever the device's time zone.
- A task that keeps its clock time: by the clock of each device, as today. In the night when the clocks change, its message can be up to an hour early or late, as in the notifications design.
- The server knows the time zone of a device from the last time TaskTide was open there. After a flight, the message of a task that follows still comes at the right moment, but its text can show the old time until TaskTide is opened once.
- The time in the message is the time at the device.
- "Today" in the morning and evening messages is the day at the device, with the days of 4.1.
- After a flight, a message for the same start is not sent a second time to the same device. Only a change of the task by the user counts as a new start.
- The message shown while TaskTide is open follows the same rules.

## 7. Calendars

**Import**
- An event with a named time zone keeps it. One-time events follow. A repeating event whose time zone is not the one of here gets "Follow my time zone", because its clock time would be wrong here. With the time zone of here it gets "As in Settings".
- UTC times are converted to here, as today, and store the time zone of here.
- Outlook writes names such as "Pacific Standard Time". They are translated with a list. An unknown name is imported as written, and the message after the import says how many events that affects.
- Events without a time zone: one-time ones get "Keep the same clock time", repeating ones "As in Settings".
- Importing the same calendar again keeps the user's choice. The times and the time zone come from the file.
- Syllabus import: its one-time events get "Keep the same clock time". An exam takes place at the time that is printed, whatever the time zone of the device during the import.

**Export**
- One-time tasks that follow are written in UTC. Repeating ones that follow are written with the name of their time zone. All others are written without one, as today.
- The end of a task that ends after midnight is written on the next day, and a changed day of a repeating task names the original start of that day, so other calendars can match it.

## 8. How it is built

- New optional fields of a task: `timeZone` (name such as `America/Vancouver`) and `timeMode` (`follow`, `keep`, or `null` for the normal choice). The account gets `repeatTimes` (`keep` or `follow`, none means keep) and `repeatTimeZone` (the first time zone from section 4). The server refuses wrong values. A time zone name it does not know is stored as none, so the task is never lost and keeps its clock time. Names are stored in one spelling. No migration.
- **The list of tasks always holds the stored values.** The cache, the queue for changes made offline, the server, imports, Undo and backups use only these. Nothing is ever converted in place, so there is nothing to convert back.
- **One module does all converting.** It gives, for a task and a time zone, what is shown: the first and last day, start and end, and for repeating tasks also the original day. Plan, Day, Week, Month, the editor, sorting and "next at" read only this.
- A shown one-time task carries the time zone of here, so it is a second way to write the same moment. If one is saved by mistake, the moment is still right.
- **Saving:** the editor starts with the shown values. If the day and the times are unchanged, the stored ones stay exactly as they were. If one has changed, all of them are stored together with the time zone of here. "Move to" does the same, and its Undo also brings back the time zone.
- The new fields count when two versions of a task are compared, when a repeating task is edited, and when the review of "Add or change with AI" decides whether something changes.
- The deadline check of the app and the server compares stored days. It only runs when the stored day or the deadline changes.
- Looking for the days of a repeating task also covers the days next to the visible range.
- The server works out the list of a day for each time zone among the devices of an account, not once for all. The mark "already sent" uses the original day and the stored start.
- The cleanup of old one-time events waits one more day, because time zones can be two calendar days apart.
- App and server read the same example file. This step creates it; the notifications design adds its own examples later.

## 9. Special cases

| Case | What happens |
|---|---|
| The time zone changes while TaskTide is open | Noticed when the window gets the focus or a new minute starts |
| Two devices in different time zones | Each shows its own time. Changes on one arrive on the other as the same moment |
| A device whose clock is right but whose time zone is wrong | Times are shown for that time zone |
| An open window with the old version during the update | It shows times without converting. Someone who is in another time zone and changes a time there gets a wrong moment, until the window is reloaded |
| The setting is first turned on during a trip | Older repeating tasks count as made at that place. The card names it; a task is put right by changing its time |
| The device cannot name its time zone | New tasks are saved without one and keep their clock time |
| Undo, restoring and backups | Keep the time zone and the choice |

## 10. Not included

- Choosing another time zone while typing a task ("14:00 Paris time")
- Showing two times next to each other in the calendar
- Times for deadlines
- An own choice for a single day of a repeating task

## 11. Building it

Three runs, each with its own check, review, approval and commit:

1. **One-time tasks:** storing the time zone, showing the time of here, the choice in the editor, the message 15 minutes before for them.
2. **Repeating tasks:** the setting, the choice, other days, the message 15 minutes before for them.
3. **Calendars:** import and export, and "Add or change with AI".

After that, "Notify me" and the other steps of the notifications design follow.

## 12. Done when

- [ ] A meeting made in Vancouver at 14:00 is shown at 17:00 in Toronto in summer (16:00 in winter) and at 14:00 again in Vancouver, also offline, and its message comes at the same moment
- [ ] Daily medicine at 8:00 stays at 8:00, with its message at 7:45 by the clock of the device
- [ ] A weekly meeting with "Follow my time zone" is right in both places, also in the weeks between two clock changes
- [ ] 22:00 in Vancouver is shown on the next day in Toronto, and a tick there counts in Vancouver for the original day
- [ ] The setting changes all repeating tasks without their own choice, and changing it back shows the old times
- [ ] Existing tasks look exactly as before, until the setting is changed
- [ ] In Toronto, ticking a Vancouver meeting or changing its title does not change its moment, also offline and with two devices
- [ ] A task whose shown day is after its deadline can still be ticked and renamed
- [ ] Only changing the time zone of the device sends nothing to the server
- [ ] A calendar with events in Vancouver time imported in Toronto shows the right times. Exporting and importing it again gives the same moments
- [ ] Everything works in English and Chinese, at desktop and phone size
