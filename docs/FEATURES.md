# Features

Everything TaskTide can do now, by page, and what to know when running it. What changed when is in [DEVLOG.md](../DEVLOG.md), and what users were told in [RELEASENOTES.md](../RELEASENOTES.md).

## First visit

- On any page, one window offers three choices before the first task. Choose Clean or Full on Plan, colors and text size, and notifications. Switch language on any step. Changes take effect right away. Notifications need a connection and only the switch asks for permission.
- Clean starts selected only when the server confirms there are no tasks and the browser has no saved choice. Skip keeps the choices and stays on the page. Start planning opens Plan.
- The window waits for open windows and typing, then comes before news and the review of repeating tasks. Finishing or skipping it once applies to all accounts in this browser. Finishing the old tour counts too.

## Plan (`/`)

- The home page, for everything from today's errands to long-term goals. Its three sections are Up Next, On the Horizon (7 to 90 days away) and Long-Term Direction.
- The picture at the top shows the progress of the day. It counts today's tasks and what was finished today, but not overdue tasks, tasks without a day or scheduled events. The water rises with every finished task, by night a star lights up for each one (up to eight), and the boat gets a flag when all are done. Nothing moves when the device asks for less motion.
- **Clean and Full:** Full shows the large picture, the dates and Add or change with AI all the time. Clean has a low picture without sun, moon and stars, and the dates and AI appear over the list when the field is used. On a phone the first tasks then stand much higher. Choose it in Settings under Look and language, for this device only. Without a choice it is Full.
- Ticking a task shows a small burst, drops by day and light by night. The task stays in its place for about a second after the last tick, then moves to Done today. A second tick in that time takes it back.
- From 1200 px on, Up Next stands on the left and the two farther sections on the right. All sections can be folded, and the device remembers it.
- Tasks with the priority Urgent or High have a flag. Other levels show no mark here.
- A task needs only a title. An empty Plan shows how to add the first one. Tasks are added at the top of the page or inside a section, ticked with a 5-second Undo, and moved to another day or section.
- One-time tasks can have a deadline and can support a bigger task. A bigger task lists its steps and shows the nearest one with the time left. Finishing or deleting it keeps the steps.
- Unfinished one-time tasks that need ticking are overdue from the day after their last day. Those more than 30 days overdue are listed under Old unfinished. Plan shows cleanup dates and counts tasks due for cleanup within 14 days.
- Today's tasks without a checkbox are summed up in one line. Every repeating task has at most one open row, including its latest missed day within 30 days.

### Add or change with AI

- Turns free text into changes: add, edit, finish, reopen and delete tasks, and change or skip single days of a series.
- TaskTide writes a prompt to copy into any AI chat. If something is not clear, the AI asks up to three short questions first and sums up its plan. TaskTide reads the pasted last answer, or a whole pasted conversation, and shows every change as old → new before saving. Deleting needs a second confirmation.
- With your own Claude API key, choose Send to get changes or a question. You can discuss a plan, choose Show the changes and go back with Keep talking. Your selections and corrections go with the next message. Each message uses your key. Stop keeps your text. The chat stays in this browser for seven days per account, until you confirm or start over. Without a key TaskTide sends nothing to an AI here.
- The user can let the AI see the open tasks and what was finished in the last 7 days: titles, days, repetition, links, and the settings for notifications, ticking and time zone. It never sees notes, places or times of day.
- Confirmed changes are stored on the server to train TaskTide's own AI: what the user wrote (both sides of an in-app chat), the list they shared, the changes that the AI proposed and the confirmed ones. This is on by default and announced above the confirm button. It can be turned off there or in Settings, where stored examples can also be deleted.
- The same menu opens the syllabus import.

## Tasks everywhere

- A task happens once, or repeats daily, weekly, monthly or yearly. A one-time task can last several days.
- Changing or deleting a repeating task asks for `This day only` or `Entire series`, in Plan, Day and Week alike. Changing one day keeps the others, also in tasks from older versions.
- New repeating tasks and imported classes appear without a checkbox. `Tasks I need to tick` in Settings decides which repeating tasks need one.
- Deleting a task, a series, one day of it, a whole syllabus or all old tasks shows Undo for five seconds. Undo also works offline and brings back edits that were not sent yet. Deleting a whole syllabus needs a connection.
- Every task has a priority: Urgent, High, Normal, Low or None.
- The window for a task shows the name, the day (`Today`, `Tomorrow`, `Pick a date` or `No date`), the times, `Repeat` and the priority. `More` holds the deadline, ticking, notifications, travel, place, note and the bigger item it supports, and its line names what is set. Cancel and Save always stay visible, also above the keyboard of a phone.
- Titles and notes can have bold, italic, crossed out and coloured text. Notes also support safe links, lists, and checklists with Undo. Lines that start with `> ` directly under a text are its explanation: they are folded, and a tap on the line, or with a mouse on its arrow, opens them. Ticking off a line removes its explanation too. On a computer, a double click on a card edits its note, also for a single day of a repeating task. If the part that reads the marks can't load, the text stays readable. Leaving the page saves the text. For a repeating task it is then saved for that day only.
- A place opens in a map app.
- Most changes are confirmed by a short message at the bottom, unless the result is already in view.
- `Notify me` sets how long before its start a task sends a notification, or that it sends none. `Deadline reminder` names a deadline also 3 days or 1 week before, or not at all.
- `When I travel` decides for one task whether it follows the user to another time zone. One-time tasks do, repeating tasks keep their clock time.

## Calendar

The Calendar entry opens the last used of Day, Week and Month. Recent missed tasks are outlined in red, finished ones are gray with a check, and past appointments are gray without one.

- **Day (`/day`)** shows one day in groups: Overdue (only today), Any time, With a time, and Done. Each task is one row; its arrow opens the note, the place and the buttons, also to move a one-time task to today or to the day after the one that is shown. A tick in Done takes the finish back. From 1200 px the tasks with a time stand in a timeline with a line for now. The menu imports calendar files and syllabuses.
- **Week (`/week`)** has Add, arrows and a menu with `List View`, `Time Grid` and Help. On a phone it shows four days, and a swipe or an arrow shows the other three. The hours scroll inside the page and open one hour before now. Press and hold over a time range creates a task there, also across midnight. At most two tasks without a time stand above the hours; `+n more` opens the day. Two or more finished tasks of a past day are one entry, such as `3 done`. Times changed for a single day are shown at the right place. A task with only a start time shows only that time.
- **Month (`/month`)** shows names on a computer, and a click on a day opens it. On a phone it shows dots in the color of the priority, a red ring for a missed task, a check for a day with everything done and a gray dot for a day with only past appointments. A tap lists the tasks of that day below, with everything a row can do on Day. Arrows or a swipe to the side change the month.

## Reminders (`/reminders`)

- Type into `Add a reminder` and press Enter or +. With an empty field, + opens the window with note and priority.
- A reminder shows its name, its note and a flag for the two highest priorities, sorted by priority. Boxes in the note can be ticked, and a double-click edits the note on a computer.
- `Done`, `Add to Plan`, `Copy` and `Edit` appear after a short slide to the right on a phone, or with its arrow on every device. Sliding alone never finishes a reminder. After `Done`, `Undo` stays for 5 seconds.
- `Add to Plan` starts `Add or change with AI` with the text of the reminder.
- Reminders are kept on the device: the list opens offline, and changes are sent when the connection is back. The later edit of two devices wins.

## Stats (`/stats`)

- How many days in a row something was finished, and the longest time.
- The last 30 days: tasks done, the share of what was planned, and overdue tasks.
- A bar for each day with what was done and what was left over. A tap, the buttons or the arrow keys choose a day and show its numbers. Below it stands the best weekday.
- With fewer than 5 tasks in 30 days, only the days in a row appear.

## Settings (`/settings`)

A list of topics: Account, Notifications, Look and language, Time zone, Tasks, AI, Install TaskTide, and Admin for admins. The line below a name tells the current choice, for example whether notifications are on. On a phone each topic opens as its own page with an arrow back, on a computer it opens beside the list. Every topic has an address, such as `/settings/notifications`. What was typed stays when the topic changes.

- **Account.** Set a profile photo, change the password or email address, and add up to 10 accounts to switch with one click. Accounts that belong together stay linked. TaskTide does not store their passwords, so after 30 days it can ask for one again. A changed password signs out every other device and unlinks the accounts. Changing the email address needs the password.
- **Notifications.** On or off for this device, for every account on it, until the user changes it. The usual time before a start is 15 minutes at first, and the morning and evening messages come at 08:00 and 17:00.
- **Email Notifications.** Whether to get emails, off at first.
- **Time zone.** Whether repeating tasks keep their clock time or follow the user.
- **Your AI key.** Stores an own Claude API key, encrypted on the server. It is never shown again.
- **Recently deleted.** Brings back automatic removals for 30 days and manual deletions for one hour, one task or everything deleted together. After that it opens a question to the admin with the text prepared. It needs a connection.
- **Calendar files.** Imports `.ics` files and exports all tasks, open ones, or a range of days.
- **Plan:** Clean or Full, see Plan above. For this device only.
- **Choose everything again** at the end of Look and language opens the first window with the current choices and clears any unfinished custom minutes in Notifications.
- **Appearance:** light from 7:00 to 19:00 and dark at night, by the clock of the device, or like the device, or always light or always dark. For this device only.
- **Text size:** like the device, normal, large (115 %) or extra large (130 %), on all pages. For this device only.
- **Training examples** on or off, the language, help with installing the app, and logging out.

## Imports

- **Calendar files (`.ics`).** Titles, notes, places, events with a time or lasting several days, and daily, weekly, monthly and yearly repetition. Entries that can't be read are reported. A repeat count sets the last day before skipped dates are removed. A rule such as "every second Monday of the month" uses the date instead. Time zones are understood, including the names Outlook uses, and written when exporting. The export is made in the browser.
- **Syllabus.** From pasted text, PDF, CSV and Word files, also mixed. The user enters their section and weekly classes, and chooses when to study and prepare, what to skip, and extra wishes. With an own Claude key TaskTide asks Claude, after showing what is sent and which key pays, and Claude may first ask about unclear details. Without a key the user copies the prompt into any AI and pastes its answer. Both ways end in the same review, where every item can be changed, removed or brought back. Items that can't be read are named.
- A finished analysis is kept for 24 hours for each account in the browser, also when another page is opened meanwhile. Closing the window discards it, unless it was paid for with the user's key.
- One import holds at most 200 tasks. A larger one fails as a whole. One-time tasks of an import can go under one bigger task, new or existing.

## Notifications

- A message before a task starts, a morning message with today's tasks, all-day events and deadlines ahead, and an evening message with what is still open. The last two come only when there is something to say.
- The two daily messages name every deadline 1 day before, and also 3 days or 1 week before if chosen, unless its task says `Don't remind me`.
- They work in browsers on a computer and in the app installed on a phone. Where a browser has no Web Push, messages come while the page is open.
- TaskTide asks for permission only when the user turns notifications on.

## Help (`/help`)

- A search field, a guide in 5 steps, 13 short walkthroughs, eight of them with a video, and 22 questions. The device in use comes first where steps differ.
- Users can ask questions and see their own. Admins see all of them and can delete them. If sending fails, the text stays in the field.
- Updates lists what's new in every version. Find it on the last line of Settings on a phone or in the side bar on a computer. After a new version, the news opens once on any page when the app has a complete task list with at least one task. It waits while a window is open or a text field has focus.

## Login and accounts

- Names ignore extra spaces and upper or lower case, so no two look the same. New passwords need at least 8 characters.
- The app starts in the language of the browser. It can be changed in Settings, on the login page and on the page for a new password.
- Forgotten passwords are reset by a link in an email, if the server can send emails.
- Logout in Settings removes this account's tasks, reminders and AI drafts from the browser, and the account from the list for switching. It needs a connection, sends what still waits first, and asks before it removes a change that could not be sent or an unfinished import. The look, the language and the other settings of the device stay, and so do other saved accounts: on a shared computer, sign out of each one.
- After a sign-out, other open tabs of that account reload to the sign-in page, and a later start removes copies of that account a tab may have written meanwhile. The next start of that account without a connection shows the sign-in page, not its tasks. Signing in and switching accounts wait up to 10 seconds for a sign-out that is still talking to the server.
- The server sends every answer with `Cache-Control: no-store`, so the browser keeps no answer with account data in its network cache.
- When a login expires, nothing is removed: the device keeps unsent changes until the same account signs in again. Drafts last as long as usual: 7 days for changes with AI, 24 hours for a syllabus.

## Without a connection

- Plan, Day and Reminders open offline after they were loaded once. Other pages say so if they have not been loaded on the device before.
- Tasks and reminders can be added, changed, finished and deleted. The changes are sent later. An offline edit brings back an automatically removed task during recovery. If the task is gone, the device offers Save as new task, Later or Discard. Several edits of the same task become one, and a newer version on the server is not overwritten.
- When the storage of the browser is full, a change to a task is still saved and sent: the device gives up its offline copy of the tasks to make room, and a line under the top bar says that it can't keep the tasks for offline use right now. The line goes away by itself when there is room again. Only when even the change itself does not fit is it not saved; the app says so and the editor stays open with what was typed. A note that cannot be saved is offered for copying.
- Opened without a connection on a device that has no complete copy of the tasks, the app says in a line under the top bar that not all tasks could be loaded, and Plan does not claim that nothing is coming up. Tasks added then are kept and shown, and sent when there is a connection.

## For admins

- Read and delete help questions, send an email to all users who want emails, and bring back deleted tasks of any user for 30 days with `Restore for a user`, which shows only titles, days and the time of deletion.

## Layout

- Five pages: Plan, Calendar, Reminders, Stats and Settings, in a bar at the side on a computer and at the bottom on a phone, where it hides while a task is being edited. Help opens with "?" at the top on a phone, and stands below the pages on a computer. On a phone, forms fill the screen.

# Running TaskTide

The settings of the server are listed in the [README](../README.md#settings).

## Login and different addresses

- The login is a cookie that scripts cannot read. During `npm run dev` the frontend sends `/api` to the backend, so both share one address.
- If frontend and backend have different HTTPS addresses, put the address of the frontend into `CORS_ORIGIN`, several separated by commas. It is used for CORS and for checking where changing requests come from. The cookie is then sent with `SameSite=None; Secure` by itself. `SESSION_COOKIE_SAME_SITE` and `SESSION_COOKIE_SECURE` are only for overriding that.
- `ADMIN_USERNAMES` makes accounts admins, also older ones stored as `USER` and those that register later. To take the rights away, remove the name from the list and set the account's `role` to `USER`.
- Accounts without a `role` get one at their next login.

## Notifications

- Web Push needs `https`, or `localhost` and `127.0.0.1` during development. On iPhone and iPad the app has to be added to the home screen first.
- For development the backend makes its own keys in `backend/.push-vapid.json`. In production set `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` and `WEB_PUSH_SUBJECT`.
- A device belongs to one account: `POST /notifications/subscriptions` removes it from all others.
- Turning off ends the subscription in the browser, also offline, and on the server. Logging out does the same, but needs a connection: without one nobody is signed out and the notifications stay. A removal that could not be sent is repeated at the next start. Other devices stay connected.
- `GET` and `PUT /user/notifications` hold `notifyBefore` (0 to 1440 minutes, -1 for none), `morningTime` and `eveningTime` (`HH:mm` or `off`). A `PUT` may name only some of them. Tasks and changed days of a series have their own `notifyBefore`.
- The rules for the morning and evening messages are in `backend/dailyNotices.js` and `frontend/src/app/dailyNotices.ts`. Both must pass the same examples.
- During `npm run dev` there is no service worker, unless `VITE_ENABLE_DEV_SERVICE_WORKER=true` is set.

## AI key

- `AI_KEY_SECRET` encrypts the keys of the users. Make one with `openssl rand -base64 32` and keep it: if it changes, every stored key has to be entered again. Without it the server runs and the card in Settings is hidden.
- `POST /ai/ask` sends a chat or a syllabus prompt with the user's key, together at most 40 times an hour and 100 times a day for each account. An answer can take two minutes, so a proxy in front of the server must allow that much silence. See [ADR 0010](adr/0010-stored-api-keys.md).

## Emails

- Emails are sent with Resend and need `RESEND_API_KEY` and `EMAIL_FROM`. The link for a new password starts with the first address in `CORS_ORIGIN`, so that must be set too. Without them everything else works, and resetting a password says that email is not set up.

## Stored data

- Finished and deleted tasks are removed for good 30 days later, restored ones 30 days after restoring at the earliest. A deleted task stays those 30 days even if it was finished long before.
- Automatic cleanup is on by default in Settings under Tasks. It applies to dated, unfinished one-time tasks needing a tick without open steps. It waits at least 90 days from the latest date, deadline or edit and 30 days after a compatible device receives the warning. Turning it off cancels warnings. One-time tasks without a checkbox go about 30 days after their last day. Repeating tasks stay until they are deleted, but changes to single days are removed after 30 days.
- Times are stored with the time zone they were written in. They are converted only for display (`frontend/src/app/timeZones.ts`) and for the message before a start.
- Older tasks of the types `TEMPORARY` and `PERMANENT` stay readable.
- `npm run backup:dataset` saves users, tasks, reminders, help questions and training examples into `backend/backups`, or into the folder in `DATASET_BACKUP_DIR`. AI keys and links between accounts are left out. `backup:dataset:auto` does it every day.
- **`npm run restore:dataset -- <file>` replaces everything.** It deletes all current data without asking, puts in what the file holds, and signs everyone out. Give the full path of the file.

## Help videos and texts

- The videos are in `frontend/public/help-walkthroughs/`, one for each language. The length of the Help Center is limited by `frontend/tests/help-center.behavior.test.ts`.
- After a change to a page that a video shows, run `npm run record-help` in `frontend`. It takes about three minutes, needs Google Chrome, and clicks through the app in Clean, with invented tasks and its own small stand-in for the backend. `npm run record-help -- move-item zh` records a single one.
- `npm run texts` in `frontend` lists what needs translating.
