# Useful notifications, and reminders that survive a lost connection (Phase 5)

Status: approved by Tommy on 2026-12-26, after two checks against the code. It replaces section 5.8 of the [Plan page redesign](2026-12-22-plan-page-redesign-design.md).

## 1. Why TaskTide sends notifications

So that nobody misses something they planned. TaskTide is for people of any age and job: a shift, a meeting, a doctor, medicine, picking up a child, a class.

**The rule for every message:** it comes only when someone might miss something and can still act on it. Everyone decides what they want to get, and "nothing" is always one of the choices.

## 2. Decisions by Tommy (2026-12-26)

1. A message before something starts is the most important one. It also covers daily routines that need no ticking.
2. Every task has its own choice of how long before the start the message comes, or no message at all.
3. In the morning: what is arranged for today. Deadlines must not be missed.
4. In the evening: what is not finished yet. At 17:00, because 21:00 is too late to act.
5. Everyone can set their own times.
6. Not too many messages.
7. Every task with a deadline has its own choice of how early the deadline is named.

## 3. How it works today

- At 10:00 and 21:00 every device with notifications gets the same sentence, also on a day without tasks.
- 15 minutes before a task with a start time, a message with its title is sent. It cannot be changed or turned off for one task. There is none for a start between 00:00 and 00:14.
- This message is sent once per task and day. If the start is moved after that, the new time gets no message.
- Notifications are turned on and off in the Help Center. Both buttons are always there, and nothing shows whether they are on for this device.
- After turning them off, the next start of TaskTide turns them on again, because the browser still allows them.
- The server and the app each have their own code for which task is on which day. The server's code does not know deadlines, tasks without a planned day, or the rule that a missed repeating task is overdue.
- A browser that cannot receive messages in the background gets them from the open page instead. This only happens if the browser already allows notifications, because the Help Center turns them on only where background messages work.
- A reminder on the Reminders page is only text with a priority. It has no time and never sends a notification.
- If saving a reminder fails, the app says nothing. When the list is loaded again, a new reminder is gone, a changed one has its old text back, and one marked as done is open again. Without a connection the page starts empty, or does not open at all.

## 4. The three messages

| Message | When | Sent only if |
|---|---|---|
| Before a start | The task's own choice, normally 15 minutes before | The task has a start time and is not finished or skipped |
| Morning | 8:00, or the time you chose | There is something for today, or a deadline to name |
| Evening | 17:00, or the time you chose | Something for today is still open |

So there are at most two messages a day besides the starts you asked for. Overdue tasks alone never cause a message.

### 4.1 Before a start

- In the task editor, below the start time: **Notify me** with these choices: "As in Settings (15 minutes before)", "Don't notify me", "At the start", 5, 10, 15 and 30 minutes, 1 hour, 2 hours and 1 day before, and "Other" with a number of minutes up to one day.
- "As in Settings" is the choice of every task until someone picks another one, and you can always go back to it. All existing tasks have it, and the setting starts at 15 minutes, so nothing changes for them.
- The choice is there only with a start time. Removing the start time removes the choice.
- For a repeating task it applies to all days. "This day only" can have its own choice, and starts with "Same as the other days".
- A task over several days gets the message only for its first day, as today.
- The texts stay as they are: "Task Starting Soon: Team meeting" · "Starts at 2:00 PM". If the start is on the next day: "Starts tomorrow at 2:00 PM".
- If the start or the choice changes after the message was sent, there is a new message for the new time. Every message has its own tag, so it is not swallowed by an older one.
- A start shortly after midnight gets its message the evening before.
- "Add or change with AI" can set it too, for a whole task or a single day, for example "remind me an hour before the dentist". Without a start time, the review says that a start time is needed. The review shows it like every other change.
- Imported tasks have "As in Settings". Importing the same calendar again keeps the choice of a task. Choices for a single day are replaced, like all other changes of a single day.

### 4.2 Morning

Example: **5 tasks today**
Essay (due today), Buy milk, Call the bank and 2 more
Due tomorrow: Tax form
All day: Mom's birthday · 1 overdue

- **Tasks today** are the tasks that Plan lists under today, plus any other open task whose deadline is today, for example one that was planned for yesterday. Those that are due today come first and are marked.
- **Deadlines ahead** are open tasks whose deadline is to be named today, wherever they are planned: "Due tomorrow", "Due in 3 days" or "Due in 7 days", the nearest first. One that is also planned for today counts in the number of today, but is named only here.
- **All day** are things for today without a start time that need no ticking, such as a birthday or a day off. Something that repeats every day is left out, and something over several days is named only on its first day.
- **Overdue** is a number only, without "Old unfinished" and without the ones already counted as due today.
- Not repeated here: things without ticking that have a start time, because they have their own message.
- With no task today, the title is the first other line, such as "Due tomorrow: Tax form".

**Deadline reminder.** In the task editor, below the deadline: "1 day before", "3 days before", "1 week before" and "Don't remind me".

- "1 day before" is the choice of every task until someone picks another one, also for existing tasks.
- With 3 days or 1 week, the deadline is named on that morning, again the day before, and on the last day.
- With "Don't remind me", the deadline is not named ahead, and a task is not marked as "due today". It is part of "Tasks today" only if Plan lists it under today.
- The choice is there only with a deadline. Removing the deadline removes the choice. Tasks that repeat have no deadline.
- It never causes a message of its own. If a deadline is the only news of the day, the morning message comes with it.
- Without the morning message there is no early warning. Settings says so next to that switch.
- "Add or change with AI" can set it too. Other numbers of days are shown as a problem in the review.

### 4.3 Evening

Example: **2 tasks still open today**
Essay (due today), Call the bank

- The same tasks as "Tasks today" in the morning, as far as they are still open. Nothing open means no message.
- No deadlines ahead, nothing else overdue: that was in the morning, and it will be there again.

### 4.4 Both daily messages

- At most three names of today, two for deadlines ahead and two for all day, then "and 2 more" / 「还有 2 项」. After the tasks that are due today, the order is the one on Plan.
- Titles are shown without styling, shortened to 60 characters. A title without readable text is "Untitled task" / 「未命名任务」.
- "1 task" and "2 tasks" are both correct English. Chinese has its own sentences and punctuation.
- Each message has its own tag, so the evening one cannot quietly replace the morning one.
- Clicking any message opens Plan.
- "Don't notify me" on a task turns off the message before its start. The task is still part of the daily messages, because they are the list for the day. Whoever does not want these can turn them off.

## 5. Settings

A card **Notifications** in Settings. It replaces the buttons in the Help Center, which keeps the explanation and links to it, so there is one place for everything. The last step of the quick tour and all Help texts point to the new place.

- **On this device:** on or off, or why it is not possible. "On" is shown only after the server has confirmed it.
- **Morning message:** a time, or off. Starts at 8:00.
- **Evening message:** a time, or off. Starts at 17:00.
- **Before a start, for tasks without their own choice:** the same list as in the editor. Starts at 15 minutes.

The last three belong to the account and apply to all its devices, in the time zone of each device. A device tells the server its time zone at the start and whenever TaskTide comes back to the front. Changing them needs a connection. Changing a time to one that has passed today sends nothing until tomorrow. A message that was already sent today is not sent a second time at the new time.

## 6. Off means off

- Turning notifications off is remembered **on this device**, for every account that uses it. It survives logging out, reloading and updates.
- TaskTide only adds a device by itself when notifications were not turned off there. Devices that have notifications on now keep them.
- Turning off always ends the browser's push subscription, also when the server cannot be reached. Without it no message can arrive. The part of TaskTide that works offline is not touched. The same is done when logging out.
- What could not be removed from the server is remembered and removed at the next start with a connection.
- **One device, one account:** messages are for the account that is signed in. When another account registers the same device, the server removes the device from the earlier account.
- An expired session does not stop messages. Someone who does not open TaskTide for a week still gets them.
- The server adds, removes and updates each device entry on its own. No step writes back a whole list it read earlier, so sending, adding and removing cannot undo each other.

## 7. The server and the app follow the same rules

The rules for Today, Overdue, deadlines and all-day things exist twice, for the app and for the server. One file with example tasks and the expected result is read by the tests of both sides. If one side changes, its test fails. It covers: one-time, several days, deadline only, planned day and deadline, every deadline reminder, no day, every kind of repetition, changed, skipped and finished single days, no ticking, exactly 30 and 31 days overdue, the order including tasks created in the same second, old data formats, every choice of "Notify me" including around midnight, and the texts in both languages.

One damaged task is left out and does not stop the message about the others.

Browsers without background messages follow the same rules, settings and texts, only while someone is signed in and the page is open, once per account. If the tasks are still loading at that time, the message follows when they are there. Opening the page later shows nothing, as today. In such a browser, Settings says that messages cannot be turned on there. If the browser already allows them, they can be turned off.

## 8. Reminders without a connection

- Adding, editing, ticking a line and marking as done on the Reminders page are first saved on the device and then sent. What could not be sent waits, and is sent when the connection is back, when the window gets the focus, or at the next start.
- For each reminder only its last state waits. Loading the list from the server never removes or replaces a waiting change.
- The reminders are also kept on the device, so the list is there without a connection once TaskTide has loaded it before. The Reminders page becomes part of the first download, like Plan and Day, so it always opens. It is small (7 KB).
- Two devices: the later edit wins, for the whole reminder, without a message. The server compares the edit times, so an old change that arrives late cannot replace a newer one, and the app then shows the newer one. An edit time in the future counts as now, as with tasks.
- Waiting changes belong to the account that made them, as with tasks. They stay on the device after logging out and are never sent for another account.
- If the device cannot store the change and sending fails too, the app says that the reminder was not saved.

## 9. Errors and special cases

| Case | What happens |
|---|---|
| The server was not running at that minute | No message, as today |
| A task is added after its message would have been sent | No message for that start |
| Tasks changed offline are not sent yet | A message can name a task that is already finished on the device |
| Notifications are blocked in the browser | Settings says so and how to allow them |
| Notifications were turned off before this update | If TaskTide has not been opened since then, the device is added once more. Turning off again lasts |
| The device is in another time zone | The server uses the time zone from the last time TaskTide was open |
| The night when the clocks change | A message before a start in those hours can be up to an hour early or late |
| The clock of a device is slow | An edit made without having seen a newer version can lose wrongly. One made on top of the newer version always wins |
| A reminder was edited offline, and later marked as done on another device | It stays done |
| That reminder has already been cleaned up, 30 days after it was done | The offline edit brings it back as open. Nothing is lost |

## 10. Privacy

- Titles can be read on a locked screen. The Help Center explains that the phone's own settings can hide the text of notifications.
- Notes, places and other fields are never part of a message.

## 11. Not included

- A daily message about overdue tasks only, praise, "come back" messages or news about the app.
- Times for the texts on the Reminders page. A task with a start time does this.
- More than one message before the same start, a separate message before a deadline, snooze, or quiet hours.
- "Notify me" for tasks without a start time. They are in the morning message.

## 12. Building it

Four runs, each with its own check, review, approval and commit:

1. **Off means off:** section 6 and the first line of the card in Settings.
2. **Notify me:** section 4.1 and its setting, in the editor, the server, the page messages and "Add or change with AI".
3. **Morning and evening:** sections 4.2 to 4.4 with their two times, the deadline reminder, and the shared examples.
4. **Reminders without a connection:** section 8.

Every run updates the Help Center in both languages, `README.md`, `DEVLOG.md`, the glossary and the draft of the release notes. The version does not change. No migration: missing values mean the normal choice.

## 13. Done when

- [x] A routine at 14:00 that needs no ticking sends its message at 13:45, and one with "1 hour before" at 13:00
- [x] A task with "Don't notify me" sends nothing before its start
- [x] A task moved to a later time after its message gets a new one
- [x] A task can go back to "As in Settings", and changing only this choice is saved, also offline and for one day
- [ ] A new user can finish the quick tour
- [x] Existing tasks still send their message 15 minutes before
- [x] A task that is due tomorrow is named this morning, also when it has no planned day
- [x] A birthday without a time is named that morning. A routine of every day without a time is not
- [x] A deadline with "1 week before" is named 7 days before, the day before and on the last day, and on no other day. One with "Don't remind me" is never pointed out
- [x] With nothing today and no deadline to name there is no morning message, even with overdue tasks
- [x] A task planned for yesterday and due today is in both daily messages
- [x] With everything done there is no message at 17:00
- [x] The messages name what Plan shows, and the app and the server pass the same example file
- [x] Changed times are used on all devices of the account, and "off" sends nothing
- [ ] After turning notifications off, reloading, logging in again and opening TaskTide the next day, the device gets no message. Turning off without a connection works too, checked on a real phone before the release
- [ ] After switching accounts, the device only gets messages for the account that is signed in
- [x] A reminder added offline is there after a reload, and on another device once the connection is back. A late offline edit does not replace a newer edit
- [ ] Everything works in English and Chinese, at desktop and phone size
