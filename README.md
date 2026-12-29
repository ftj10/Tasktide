# TaskTide Application

Current version: `v2.13.0`

TaskTide is a full-stack planner for daily tasks, weekly routines, reminders, shared help questions, calendar-based scheduling, and mobile-first weekly organization.

Contributor guidance is maintained in `AGENTS.md` so automated and human-assisted changes follow the same versioning, documentation, Help Center, development log, and testing expectations.

Contributor guidance is maintained in `AGENTS.md` so automated and human-assisted changes follow the same versioning, documentation, Help Center, development log, and testing expectations.

Deployed Web: TaskTide

## Features

- A Settings page (`/settings`) centralizes account actions, password changes, saved username account switching, language switching, install guidance, ICS import, and ICS export.
- A Syllabus Import wizard in Day and in Settings lets you paste a course syllabus or upload one or more files — PDF, CSV, and Word (.docx) are all supported. You can mix file types and paste text together; all sources are combined before analysis. Structured preferences let you enter your section and weekly classes, so that other sections are left out, and choose study timing, assignment prep timing, skipped course item types, and optional extra notes before prompt generation or Claude analysis. The AI prompt asks for concise task descriptions and looks for exams, assignments, readings, prep work, recurring course obligations, and other academic planning items. Automatic import uses your own Claude API key from Settings: a consent step shows exactly what is sent and which key pays, Claude may first ask about unclear details, then it creates the task drafts. Without a key you copy the prompt into any AI and paste its answer back; both ways go through the same check, and items that could not be read are named. Extracted task drafts appear on a review screen where you can edit, remove, or restore each item before confirming. A finished analysis is kept for 24 hours per account in the browser, also when you open another page while it runs. Closing the wizard discards it, unless it was paid for with your key. Batch imports are capped at 200 tasks.
- Task and reminder CRUD actions — create, update, complete, delete — each confirm with a brief toast notification at the bottom of the screen, including a correct completion message when reminders are marked done. ICS import results also appear as toasts instead of inline banners.
- Secure registration and login with HttpOnly cookie sessions and persisted `USER` / `ADMIN` roles.
- Signed-in users can change their password from Settings and use saved username shortcuts to switch accounts without storing passwords. A changed password signs out every other device and unlinks linked accounts. A signed-out device keeps unsent changes and drafts until the same account signs in again. Changing the email address needs the current password.
- Multi-account switching — save up to 10 accounts and switch between them with one click using 30-day switch tokens; add accounts inline without logging out; related saved accounts sync both ways automatically
- Optional email notification preferences, forgot-password reset links, and an admin-only email broadcast route support email workflows when SMTP is configured.
- Registration now trims usernames, prevents duplicate-looking username casing, and requires stronger passwords before an account is created.
- Cookie-backed write requests are checked against trusted TaskTide origins so signed-in planner changes stay protected from cross-site request attempts.
- Hosted frontend and backend deployments now keep users signed in after login by automatically using cross-site session cookie settings when the browser request comes from a different hostname.
- Installed TaskTide sessions can reopen cached tasks offline after a successful online load, then add, edit, complete, and delete tasks while changes wait for the API to return.
- Reminders are kept on the device too: the list opens offline, and added, changed or finished reminders are sent when the connection is back. The later edit of two devices wins.
- Offline task sync now merges repeated edits for the same task and checks server update timestamps before replaying queued changes.
- Project, web-app, install, notification, storage, and backup identifiers now use the TaskTide name.
- Login and registration screens support an `EN` / `中文` switch before authentication.
- Plan, the home page, for everything from today's errands to long-term goals. Its three sections are Up Next, On the Horizon (7 to 90 days away) and Long-Term Direction. A task needs only a title. Tasks can be ticked with a 5-second Undo, moved to another day or section, and added from the top of the page or inside a section. Tasks more than 30 days overdue are listed under Old unfinished.
- One-time tasks can have a deadline and can support a bigger task. A bigger task lists its steps and shows the nearest one with the time left. Finishing or deleting it keeps the steps.
- Calendar with Day, Week, and Month views for one-time and recurring tasks, with a flatter visual system, larger touch targets, and safer mobile spacing.
- Plan, Day, and Reminders are part of the first download, so they open offline. Week, Month, Help Center, and Updates are loaded only when needed so the first app screen downloads less JavaScript.
- If a page has not loaded on the current device before and the browser is offline, the app shows a clear offline message instead of a blank screen.
- The reschedule shortcuts in Day follow the selected day in the header, so moving a one-time task to `Today` or `Tomorrow` works correctly even while you are browsing future dates.
- Day and Settings can import `.ics` calendar files into planner tasks, including multi-day all-day events, timed events, and supported daily, weekly, monthly, and yearly repeats. Calendar and syllabus imports can put all their one-time tasks under one bigger task, existing or new.
- Settings can export tasks as a `.ics` calendar file compatible with Apple Calendar, Google Calendar, Outlook, and any standard calendar app. Export options include all tasks, incomplete tasks only, or tasks within a specified date range. The file is generated entirely in the browser with no backend request.
- New repeating tasks and imported classes appear on the calendar without a checkbox. Plan summarizes today's scheduled tasks in one line. Use **Tasks I need to tick** in Settings to choose which repeats need a checkbox. Plan shows at most one open row per repeating task, including its latest missed day within 30 days.
- Past calendar dates outline recent missed tasks in red. Finished tasks are gray with a check, and past appointments are gray without one.
- Task completion uses retained `completedAt` timestamps: completed tasks disappear from active planner views immediately, stay retained for 30 days, and continue feeding shared completion analytics and cleanup rules.
- A dedicated Stats page (`/stats`) shows 30-day task analytics: completed, created, overdue, and completion rate summary cards; a 30-day daily trend bar chart; period-over-period comparison against the previous 30 days; behaviour insights; and a Details section with best/worst day and daily averages.
- First-time users get a seven-step in-app onboarding tour: add a task on Plan, see the Up Next list, switch language, download the app, open Calendar (forced navigation), open Help Center (forced navigation), and find the notification settings.
- Single-day edits for repeating tasks now save through the shared planner collection flow more reliably.
- Deleting a task, a series, one day of it, a whole syllabus or all old tasks shows Undo for five seconds. Undo also works offline and brings back edits that were not sent yet. Deleting a whole syllabus needs a connection.
- `Recently deleted` in Settings lists what was deleted in the last hour and restores one task or everything deleted together. After that hour, it opens a question to the admin with the text prepared. Admins can restore any user's tasks for 30 days with `Restore for a user`, which shows titles, dates and deletion times only. Both need a connection.
- Repeating tasks now use the same shared delete logic in Plan, Day and Week, including a `This day only` versus `Entire series` choice from the shared task editor.
- Task forms now use a `Begin date` field plus a repeat-options window that supports once, daily, weekly, monthly, and yearly schedules.
- One-time tasks now support an `End date`, so the same task can span multiple days in Plan, Day, Week, Month, and ICS imports.
- Mobile Week drag-to-create now preserves the selected `End date` when your range crosses into the next day.
- The shared task editor now uses `Save` for edit submission so task completion stays distinct from task editing.
- The Day header includes an `Import ICS` action that converts supported calendar exports into tasks and reports skipped unsupported entries after import.
- The repeat-options window now matches the main task editor size on desktop and opens full-screen on mobile.
- The repeat-options selector now sits slightly lower in its dialog so the `Repeat` label stays fully visible below the header.
- Repeating task edits can target either one occurrence or the full series without destroying older task data.
- Mobile Week view opens in Time Grid by default, keeps a horizontal swipe flow that shows 4 days first and then the remaining 3 days, and creates tasks from a press-held time range instead of a global add button.
- Month view now uses the refreshed card-based calendar UI, keeps desktop previous and next arrow controls, keeps mobile vertical swipe navigation between months, and includes a `Jump to Current Month` button.
- Month view now opens on the month that matches the selected `?date=` route, so clicking a visible day always follows the active planner date context.
- Task and reminder cards display single-line Note Markup for emphasis and color. Notes also support safe links, bullet lists and removable checklist items with Undo. Desktop users can double-click a card to edit its note, including individual recurring task occurrences.
- The note parser loads on demand. Plain notes render immediately, and marked text stays readable if the parser is unavailable offline.
- `Add or change with AI` on Plan turns free text into changes with any AI chat: add, edit, finish, reopen and delete tasks, and change or skip single days of a series. TaskTide writes a prompt to copy, reads the pasted JSON answer, and shows every change as old → new for review before saving. Deletions need a second confirmation. The user can let the AI see the open tasks and what was finished in the last 7 days (titles, days, repetition and links, never notes, locations or times). With an own Claude API key stored in Settings, `Ask Claude` sends the same text and opens the same review without copying; the window says before what is sent and with which key. Without a key TaskTide sends nothing to an AI here. Confirmed changes are stored on the TaskTide server to train its own AI: what the user wrote, the list they shared, the AI's answer and the confirmed changes. This is on by default, is announced above the confirm button, and can be turned off there or in Settings, where stored examples can also be deleted. Backups contain these examples too. The same menu opens the syllabus import, and `Add to Plan` on a reminder starts with its text.
- Reminder tracking with priority ordering, completion flow, and one-click copying of the title and note.
- Role-based help center with FAQ content, append-only user questions, admin-wide review access, and admin-only question deletion.
- Help Center with a search field, a guide of 5 steps, 13 walkthroughs of at most 4 steps and 22 questions. Walkthroughs that differ between iPhone, Android and computer show the device in use first.
- The app shell includes a Settings entry point for installing TaskTide, switching language, calendar import and export, and logging out.
- Help-question posting now keeps the draft visible if the request fails instead of showing a false success state.
- Week view now respects one-day recurring-task time overrides when placing events on the calendar.
- Week view now generates recurring events only for the visible range and reuses cached occurrence windows for repeated range renders.
- Responsive application shell with a desktop sidebar, full-width mobile bottom navigation, and full-screen mobile task and reminder forms.
- The mobile bottom navigation fits all tabs evenly across small screens, respects the device safe area, hides automatically while add-task and edit-task dialogs are open, then returns after the task dialog closes.
- Idempotent save routes and client-side recovery that reload persisted planner data after a failed task or reminder sync.
- Map links for task locations plus explicit Task Notifications for task alerts, task start reminders, and a morning and an evening message.
- Desktop browsers can receive Task Notifications through a service worker after the user turns on `On this device` under Notifications in Settings and grants browser permission.
- Supported mobile installs can receive the same Task Notifications after you add TaskTide to the home screen, open the installed app, and turn them on in Settings.
- Tasks store the time zone in which their times were written. One-time tasks follow the user to another time zone and repeating tasks keep their clock time. `When I travel` in the task editor changes this for one task, and the Time zone card in Settings for all repeating tasks. Conversion happens only when tasks are shown (`frontend/src/app/timeZones.ts`) and when the server sends the message before a start. Calendar import reads the time zones of events, including the names Outlook uses, and export writes them.
- Every task with a start time chooses how long before it the notification comes, or that none comes (`Notify me` in the task editor). Tasks without their own choice use the one under Notifications in Settings, 15 minutes at first.
- A morning message names today's tasks, all-day events and deadlines ahead, and an evening message names what is still open today. They come only when there is something to say, at 08:00 and 17:00 unless the user picks other times or switches them off. Each deadline is named 1 day before, and also 3 days or 1 week before if chosen (`Deadline reminder` in the task editor). The rules are in `backend/dailyNotices.js` and `frontend/src/app/dailyNotices.ts`; both pass the same examples.
- The shared service worker caches the TaskTide app shell so installed web-app sessions can start from cached files while offline.
- Browsers without Web Push support still fall back to in-page notification timers while the planner tab stays open.
- Consistent `INPUT` / `OUTPUT` / `EFFECT` code comments across source and test files for faster feature scanning during maintenance.
- Frontend linting now runs cleanly with typed calendar-event data and stable hook dependency checks.

## Stack

- Frontend: React 18, TypeScript, Vite, MUI, FullCalendar, Day.js, React Router.
- Frontend routing uses lazy-loaded page chunks plus separate MUI and FullCalendar vendor chunks to keep the app shell smaller.
- Backend: Node.js, Express, MongoDB with Mongoose, JWT, bcryptjs.

## Setup

Node.js 22.24 or a later 22.x is needed for the backend. Older versions have outdated time zone rules, so notifications can come an hour early or late in some places.

Backend:

```bash
cd backend
npm install
node server.js
```

Backend `.env`:

```env
PORT=2676
MONGODB_URI=your_mongodb_connection_string_here
JWT_SECRET=your_secure_random_secret_string
AI_KEY_SECRET=32_random_bytes_as_base64_or_hex
ADMIN_USERNAMES=comma_separated_admin_usernames
CORS_ORIGIN=http://127.0.0.1:5173,https://your-other-origin.com
SESSION_COOKIE_SAME_SITE=optional_lax_strict_or_none
SESSION_COOKIE_SECURE=optional_true_or_false
WEB_PUSH_SUBJECT=mailto:you@example.com
VAPID_PUBLIC_KEY=optional_existing_public_key
VAPID_PRIVATE_KEY=optional_existing_private_key
EMAIL_HOST=your_smtp_host
EMAIL_PORT=587
EMAIL_USER=your_smtp_username
EMAIL_PASS=your_smtp_password
EMAIL_FROM=optional_from_address
```

Frontend:

```bash
cd frontend
npm install
npm run dev
```

Frontend `.env`:

```env
VITE_API_URL=/api
```

Workspace tests:

```bash
npm test
```

Frontend quality checks:

```bash
npm --prefix frontend run lint
npm --prefix frontend run build
```

## Notes

- Review [RELEASENOTES.md](RELEASENOTES.md) for repository-level changes.
- The installable web app, browser tab title, service worker notifications, package metadata, session cookie, and local browser profile keys use the TaskTide brand.
- The login session now lives in an HttpOnly cookie. JavaScript no longer reads the JWT directly, and frontend API calls rely on browser credentials instead of `Authorization` headers.
- Local frontend development now defaults to the Vite `/api` proxy so cookie-based auth stays same-origin during `npm run dev`.
- If you deploy the frontend and backend on different HTTPS hostnames, set `CORS_ORIGIN` to the frontend origin. Multiple origins are supported as a comma-separated list (e.g. `https://app.example.com,https://staging.example.com`). The backend uses this value for credentialed CORS and CSRF origin checks. Cross-host login responses default to `SameSite=None; Secure`; use `SESSION_COOKIE_SAME_SITE` and `SESSION_COOKIE_SECURE` only when you need to override that behavior.
- Local development can skip manual VAPID setup because the backend generates `backend/.push-vapid.json` on first use. Production should provide `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, and `WEB_PUSH_SUBJECT`.
- Task Notifications are turned on and off for each device in Settings, which shows whether this device gets them. Off lasts until the user turns them on again, for every account on the device. TaskTide does not request notification permission automatically after login, page load, app startup, or session restore.
- Users can store their own Claude API key in Settings. The server encrypts it with `AI_KEY_SECRET`; make one with `openssl rand -base64 32`. Without it the server runs and the card is hidden. Keep it: if it changes, every stored key has to be entered again. `POST /ai/ask` sends one text with that key and allows 20 requests an hour and 100 a day per account. An answer can take two minutes, so a proxy in front of the server must allow a silent response of that length. See [ADR 0010](docs/adr/0010-stored-api-keys.md).
- Email notifications are opt-in from Settings and require SMTP environment variables. If `EMAIL_HOST` is not set, email sending degrades without crashing and password reset requests report that email is not configured.
- Turning on creates or reuses the browser subscription and saves it through `POST /notifications/subscriptions`. A device belongs to one account: the server removes the endpoint from all others, so messages are for the account that is signed in.
- `GET` and `PUT /user/notifications` read and save `notifyBefore`, the account's usual time before a start: 0 to 1440 minutes, or -1 for none. Tasks and changed days of a series have a field of the same name. The same routes hold `morningTime` and `eveningTime`: `HH:mm`, or `off`. A `PUT` may name only some of them.
- Turning off or logging out ends the browser subscription first, also without a connection, and then deletes the endpoint through `DELETE /notifications/subscriptions`. A removal that could not be sent is repeated at the next start. Other devices stay connected.
- Use `Import ICS` in Day or Settings when you want to bring calendar events into the planner from a `.ics` export. Use `Import Syllabus` in Day or Settings when you want AI help turning a course outline into planner tasks. The ICS importer keeps titles, notes, locations, multi-day all-day ranges, timed events, and supported daily, weekly, monthly, and yearly recurrence rules.
- The in-app Updates center mirrors the latest shipped release metadata from `frontend/src/app/releaseNotes.ts` and groups each release under `New Features`, `Improvements`, and `Bug Fixes`.
- The frontend lint check is separate from `npm test`; run it before shipping UI changes so type, hook, and style issues are caught early.
- Production builds split heavy planner views and vendor libraries into cacheable chunks; watch the Vite output if a future feature grows the entry bundle again.
- Offline task access uses browser local storage for the latest task cache and a queued task mutation list. The queue merges repeated operations for the same task, replays task create, update, and delete operations when the browser fires `online` or the app next loads tasks successfully, and uses task `updatedAt` values to avoid overwriting newer server changes. Reminders have their own list and queue per account, with only the last state of each reminder; the server compares the edit times while it writes.
- During `npm run dev`, the frontend unregisters the TaskTide app-shell service worker and background push service-worker registration stays disabled unless `VITE_ENABLE_DEV_SERVICE_WORKER=true` is set. This keeps Vite HMR and React Fast Refresh on a single fresh module graph.
- The length of the Help Center is limited by tests in `frontend/tests/help-center.behavior.test.ts`. All texts are in `frontend/src/locales/`: write English only, then run `npm run texts` in `frontend` before a release to list what needs translating.
- Eight walkthroughs have a short video in both languages in `frontend/public/help-walkthroughs/`. After a change to a page they show, run `npm run record-help` in `frontend` (about three minutes, needs Google Chrome). It clicks through the app with invented tasks and its own small stand-in for the backend, so it needs no database and no account. `npm run record-help -- move-item zh` records a single one.
- First-run onboarding is stored per browser in local storage and disappears after completion or skip. Two steps (Calendar and Help Center) require the user to tap the real navigation button rather than clicking Next, ensuring they discover the page. The last step highlights the link to the notification settings inside Help Center and waits for the lazy-loaded page to render before measuring position.
- Shared help questions are stored as new posts on the server, so another signed-in user cannot overwrite an older question by reusing its client-side id.
- Standard users can only read their own submitted help questions, while `ADMIN` accounts can review all questions.
- The `My Questions` section is the normal non-admin view; it means the account is a `USER`, not an `ADMIN`.
- Admin accounts can delete help questions directly from the Help Center.
- `ADMIN_USERNAMES` lets you promote accounts to admin by username, including older accounts that still show `role: USER` in the dataset. An account that registers while its name is listed is stored as `ADMIN`. To take admin rights away, remove the name from the list and also set the account's `role` to `USER`.
- Older user records that do not yet have a `role` field are backfilled on the next successful login.
- Older datasets that still use `TEMPORARY` and `PERMANENT` task records remain readable; the frontend normalizes them into the new recurrence model when it loads.
- Completed and deleted tasks are permanently removed 30 days after completion or deletion. A deleted task is kept for those 30 days even when it was finished long before. Unfinished tasks that need ticking stay regardless of age or due date. One-time tasks without a checkbox are removed 30 days after their last scheduled day. Recurring tasks stay until deleted, while individual occurrence records older than 30 days are pruned. An unfinished one-time task that needs ticking is overdue starting the day after its last scheduled day. Plan lists it under Overdue, and Day shows it at the top of today.
- Web Push requires `https` in production or `http://127.0.0.1` / `http://localhost` during local development.
- On iPhone and iPad, Task Notifications require installing the web app to the home screen before turning on notifications in Settings.
- On smaller screens, the app uses bottom navigation, a swipe-through Week view with single-step settled paging and default Time Grid focus, press-held time-range task creation in Week, a refreshed Month task grid with direct vertical swipe navigation plus a quick jump-to-current-month action, and full-screen editing dialogs to keep controls touch-friendly. When a task dialog opens, the mobile bottom navigation hides until that task window closes.
- The login page language switch uses the same bilingual copy system as the signed-in app, so authentication flows can be changed before sign-in.
- Keep backend running before opening the frontend locally.
- New account names are normalized by the backend so extra spaces and mixed casing do not create duplicate-looking accounts.
