# Release Notes

## Version 2.19.2 – Update Released (2027-01-02)

### Fixes
- Fixed: Logout in Settings now removes your tasks, reminders and AI drafts from this browser, so nobody else at this device can read them. Your look, language and other settings stay.
- Fixed: Before you are signed out, TaskTide sends what is not saved yet and asks first if something would be lost. Signing out needs a connection.
- Fixed: When you sign out in one tab, the other tabs of that account go to the sign-in page too.
- Fixed: With a full device storage, new and changed tasks are saved again. TaskTide makes room by giving up its offline copy of your tasks, and a line at the top tells you.
- Fixed: When not all of your tasks could be loaded, a line at the top says so.
- Fixed: Undo works after you delete an import on a device that has no offline copy of your tasks.

## Version 2.19.1 – Update Released (2027-01-01)

### Improvements
- Improved: The warning on Plan for old tasks is shorter, and the switch for old unfinished tasks has its own card in Settings with a short explanation.

### Fixes
- Fixed: On a phone, the window for adding or changing tasks with AI stays above the keyboard, so the text field and Send remain visible.
- Fixed: If a task is removed while you are editing it, what you typed is kept and you can save it as a new task.
- Fixed: If an import fails halfway, none of its tasks are left behind, so you can simply try again.
- Fixed: Corrections you make while reviewing a syllabus import are still there after you reload the page.
- Fixed: When the storage of your device is full, TaskTide tells you that a change could not be saved instead of saying it was saved. Your text stays in the editor, and deleting still works to make room.
- Fixed: Signing in right after signing out on a slow connection no longer signs you out again.

## Version 2.19.0 – Update Released (2027-01-01)

### What's New
- Added: Choose Clean or Full for Plan in Settings under Look and language. Clean leaves more room for tasks and shows dates and AI options when you tap the task field.
- Added: With your own Claude key, you can discuss a plan, review the changes and choose Keep talking to adjust them before you confirm.
- Added: TaskTide can remove unfinished one-time tasks with a date after at least 90 days. Plan shows a warning at least 30 days ahead. You can turn this off in Settings under Tasks or restore removed tasks from Recently deleted for 30 days.

### Improvements
- Improved: One window on your first visit lets you choose how Plan looks, set the language and text size, and decide whether to receive notifications.
- Improved: On phones, find Updates in Settings. New accounts no longer see old announcements when they sign in.
- Improved: If you edit a task offline and it is permanently gone when you reconnect, you can save your edit as a new task.

### Fixes
- Fixed: Imported calendar events that repeat a set number of times now stop after the last occurrence.
- Fixed: On a computer, Week shows only the start time when you did not set an end time.

## Version 2.18.0 – Update Released (2026-12-31)

### What's New
- Added: Notes can hold explanations that open with a tap. Write a line, then start the next line with > and a space. Only a small arrow shows until you open it.
- Added: In Add or change with AI, the AI asks you first when something is not clear, for example which of two dinners you mean. Answer it there and paste its last answer into TaskTide.

### Improvements
- Improved: If you paste an answer without changes, TaskTide tells you what to do next.
- Improved: The buttons of a very long reminder stay in view while it is open on a phone.

### Fixes
- Fixed: On a phone, a short slide is enough to open a reminder. To close it, slide back in any natural way, also when your thumb moves down a little.
- Fixed: The bar with the pages stays at the bottom of the screen on iPhones when you scroll.

## Version 2.17.0 – Update Released (2026-12-31)

### What's New
- Added: TaskTide has a new look: light by day and dark at night. It changes at 7:00 and 19:00, or you choose always day, always night or the same as your device in Settings.
- Added: A picture on Plan shows how much of today is done. The boat moves on with every task, stars light up at night, and each finished task gets a small celebration.
- Added: Choose a larger text size in Settings, or let TaskTide use the size of your device.
- Added: Reminders have a quick field at the top, and you can undo a finished reminder for five seconds.
- Added: On a wide screen, Day shows a timeline of the tasks with a time.

### Improvements
- Improved: The task window shows the name, the day, the time, repeating and the priority first. Everything else is under More, and Save stays above the keyboard.
- Improved: Reminders are calmer. Slide one to the right, or press its arrow, to see Copy, Edit, Add to Plan and Done, so nothing is finished by accident.
- Improved: Settings is a short list of topics, and each line shows your current choice.
- Improved: Month on a phone shows dots for tasks and the list of the chosen day below. Week on a phone fills the screen and shows all 24 hours.
- Improved: Day groups your tasks like Plan, and finished tasks stay there under Done, where you can take the tick back.
- Improved: Priorities have names: Urgent, High, Normal, Low and None.
- Improved: Stats shows your streak, three totals, one chart you can tap and your best weekday.
- Improved: The bar at the bottom has five pages. Help is the ? at the top on a phone.
- Improved: Help describes the new pages, and its videos are recorded again.

### Fixes
- Fixed: TaskTide no longer opens as an empty page without a connection after your first visit or after an update.
- Fixed: Importing a course outline as a PDF works on more iPhones that have not been updated for a while.

## Version 2.16.0 – Update Released (2026-12-29)

### What's New
- Added: Plan is the new home page. It sorts your tasks into Up Next, On the Horizon and Long-Term Direction, so today and your long-term goals are in one place.
- Added: Type a task on Plan and press Enter to add it. A task no longer needs a date, and you can move it to another day or section at any time.
- Added: Break a big goal into steps and give tasks a deadline. Plan shows the next step and how long you have.
- Added: Say everything on your mind once and turn it into tasks with any AI you already use, or let it change your plan. Choose Add or change with AI on Plan. You check everything before it is saved.
- Added: Store your own Claude API key in Settings, and TaskTide asks Claude for you, without copying and pasting. Only the last four characters of the key are ever shown again.
- Added: Help train TaskTide's own AI. What you write to change your plan with AI, the task list you share, the AI's answer and the changes you confirm are saved for it. The window tells you before you confirm, and you can turn it off there or in Settings and delete what is stored.
- Added: Deleted something by mistake? Choose Undo in the message, or bring it back from Recently deleted in Settings within an hour. After that, the admin can bring it back for 30 days.
- Added: Choose for every task when it notifies you: at the start, minutes, hours or a day before, or not at all. Set the usual time for all other tasks in Settings.
- Added: A morning message names today's tasks and the deadlines ahead, and an evening message names what is still open. Nothing to say means no message. Choose the times in Settings or switch them off.
- Added: Tasks understand time zones. A one-time task shows the right local time when you travel, and a repeating task keeps its clock time. You can choose the other way for each task.
- Added: Keep appointments and routines on your calendar without a checkbox. New repeating tasks start this way, and you can change it in Settings.
- Added: Reminders work without a connection. Add, change or finish them offline, and they are saved when you are online again.

### Improvements
- Improved: Finish a task with one click and undo it for five seconds. The confirmation question and Mark All Done are gone.
- Improved: Day, Week and Month are now together under Calendar, which opens the view you used last. The old Today page is now Day.
- Improved: Past calendar days show missed work outlined in red and finished tasks in gray with a check.
- Improved: Import a course syllabus from Plan, enter your section and weekly classes, and put all its tasks under one bigger task. If you stop halfway, you can continue within 24 hours.
- Improved: Importing the same calendar again keeps your ticks and deadlines, and events keep their time zones.
- Improved: The Help Center is much shorter, has a search field, and shows eight things in short videos.
- Improved: Stats counts a task that lasts several days once and leaves out tasks without a checkbox. The comparison with the 30 days before was wrong and is gone.
- Improved: Appointments without a checkbox are removed 30 days after their last day.
- Improved: Changing your password signs out your other devices and unlinks linked accounts. Changing your email address asks for your current password.

### Fixes
- Fixed: Unfinished tasks that need ticking stay in your planner, even after 30 days. Old unfinished on Plan lists them, and you can clear them one by one or all together.
- Fixed: Changes you make offline are kept and saved when you reconnect, even if you sign out first. If you change the same task on two devices, the latest change is kept, and a deleted task stays deleted.
- Fixed: Your saved tasks still show when you open the app offline.
- Fixed: A deleted task no longer notifies you, a task moved to a later time notifies you again, and notifications you turned off stay off.
- Fixed: A device only gets messages for the account that is signed in.
- Fixed: Week shows a task that lasts several days until its last day, uses Chinese dates in Chinese, and on a phone keeps the day and time you press.
- Fixed: A note you are typing is saved when you leave the page. For a repeating task it is saved for that day only.
- Fixed: Double-clicking Save or Add saves a task or reminder only once.
- Fixed: A repeating task that you change to a one-time task stays one-time after you reload.

## Version 2.15.0 – Update Released (2026-12-02)

### What’s New

- Added: Highlight key details in titles and notes, and add links, bullets or checkboxes to notes.
- Added: Double-click a Today or Reminders card on desktop to edit its note. Tick a checklist item on any device and choose Undo to bring it back.

### Improvements

- Improved: Imported syllabus notes can highlight exam weights, list preparation steps and link to course materials.

## Version 2.14.0 – Update Released (2026-12-01)

### What's New

- Added: Copy a reminder’s title and note in one click.

## Version 2.13.0 – Update Released (2026-09-06)

### What's New
- Added: Overdue tasks now appear at the top of your Today view with an "Overdue" label, so you always see unfinished items without digging through past weeks.
- Added: Deleted tasks are held for 30 days before being permanently removed, giving you a window to recover anything deleted by mistake through database access.

### Improvements
- Improved: The app now automatically cleans up old tasks to keep your data tidy. Tasks that were completed, deleted, or simply forgotten more than 30 days ago are removed from the system.
- Improved: Old recurring task history from more than 30 days ago no longer appears in your planner, keeping past views clean.

### Fixes
- Fixed: Recurring task overrides (edited titles, deleted occurrences) from more than 30 days ago were never cleaned up — they now expire along with everything else.

## Version 2.12.1 – Update Released (2026-05-16)

### Fixes
- Fixed: Tasks and reminders now always load the latest data from the server, even when a background sync had a conflict with a change made on another device.

## Version 2.12.0 – Update Released (2026-05-08)

### What's New
- Added: Saved accounts now connect both ways automatically when you add another account.
- Added: If an account already has saved account connections, those connected accounts can now appear for you too.
- Added: Import Syllabus (AI) is now available from the main Today task view.
- Added: Syllabus Import now asks clear optional questions for exam study timing, assignment prep timing, skipped course items, and extra AI notes.
- Added: Syllabus Import now has bilingual wording ready for study timing, prep timing, skipped item, and extra instruction preferences.

### Improvements
- Improved: Switching between related accounts is easier because account connections sync after you add an account.
- Improved: Course planning is easier to start because syllabus import now lives beside daily task actions.
- Improved: Analyze with Claude now includes the same preference step before review and consent, so automatic imports can better match how you study.
- Improved: Syllabus preferences are now prepared for clearer study timing, prep timing, skipped item, and extra instruction choices in the import flow.

## Version 2.11.1 – Update Released (2026-05-08)

### Fixes
- Fixed: After switching to a saved account, the app now fully reloads so your tasks, reminders, and avatar load correctly for the new account.

## Version 2.11.0 – Update Released (2026-05-07)

### What's New
- Added: Save multiple accounts (up to 10) and switch between them with one click — no password needed after the first login.
- Added: Add a new account from the Switch Account dialog without logging out of your current session.

### Improvements
- Improved: Saved account slots increased from 5 to 10.
- Improved: The Switch Account dialog now shows all saved accounts as one-click chips — no intermediate selection step.

## Version 2.10.1 – Update Released (2026-05-07)

### What’s New

- Added: Settings now shows whether your account is an Admin or User beside your username.
- Added: Admins can now send an email broadcast to subscribed users directly from Settings.

### Improvements

- Improved: Admin account tools are easier to find because they now live inside the account settings area.

### Fixes

## Version 2.10.0 – Update Released (2026-05-06)

### What’s New

- Added: Settings now gives you one place to manage account actions, language, app installation, task imports, and calendar exports.
- Added: Task import and export tools are now available from Settings, making them easier to find on desktop and mobile.
- Added: You can now change your password from Settings after confirming your current password.
- Added: Settings can remember up to five account usernames so switching accounts is faster without saving passwords.
- Added: You can add an email address in Settings and opt in to occasional task-related email notifications.
- Added: Forgot password now supports emailed reset links when email is configured for the server.

### Improvements

- Improved: The main toolbar and sidebar are cleaner, with daily navigation separated from account and setup tools.
- Improved: Mobile users can now find install and language options in Settings instead of crowded top-bar icons.
- Improved: Account switching now asks for the selected account password each time, keeping saved account shortcuts safer.
- Improved: Help now explains where to find language, install, account, email, import, export, and password reset workflows.

### Fixes

## Version 2.9.2 – Update Released (2026-05-06)

### What's New
- Improved: The Install app button now installs TaskTide directly — no extra steps needed on supported browsers.

### Improvements
- Improved: Quick Walkthrough guides now show clear step-by-step instructions instead of describing what a video shows.

### Fixes

---

## Version 2.9.1 – Update Released (2026-05-06)

### What’s New

### Improvements

- Improved: Syllabus delete confirmation checks now better match the button text users see on screen.

### Fixes

- Fixed: The syllabus batch delete confirmation test now uses the translated action label, keeping release validation reliable.

## Version 2.9.0 – Update Released (2026-05-06)

### What’s New

- Added: TaskTide now has a refreshed flat visual design with cleaner cards, clearer buttons, and easier-to-read mobile screens.
- Added: Mobile help now includes a walkthrough for using the bottom navigation.

### Improvements

- Improved: The mobile bottom navigation now fits across the screen, keeps every tab visible, and stays above the phone safe area.
- Improved: Pages and dialogs now feel better on phones, with full-screen forms, larger touch targets, and safer spacing near the bottom navigation.

### Fixes

- Fixed: Bottom navigation tabs are no longer cut off on small mobile screens.

## Version 2.8.1 – Update Released (2026-05-06)

### What’s New

### Improvements

### Fixes

- Fixed: Automatic syllabus import now asks which course section applies when a syllabus includes multiple sections with different schedules.

## Version 2.8.0 – Update Released (2026-05-06)

### What’s New

- Added: Automatic syllabus import can now ask up to five clarification questions before creating tasks, helping you resolve unclear dates, sections, or repeating patterns.
- Added: The Analyze with Claude option now shows a High Quality label so the recommended automatic path is easier to recognize.

### Improvements

- Improved: Syllabus task generation now uses a shorter, more focused request so large imports can finish with less unnecessary AI output.
- Improved: The manual AI prompt now guides students through a clarify-first workflow before extracting tasks.

### Fixes

## Version 2.7.3 – Update Released (2026-05-05)

### What's New

### Improvements

### Fixes
- Fixed: Automatic syllabus analysis now reliably extracts all your course events, even for large syllabi with many assignments, lectures, and recurring obligations.

## Version 2.7.2 – Update Released (2026-05-05)

### What’s New

### Improvements
- Improved: Automatic syllabus import now looks for a wider range of academic planning items, including assignments, readings, prep work, and recurring course obligations.

### Fixes
- Fixed: Analyze with Claude now uses the stronger draft-generation flow, making empty imports less likely when the syllabus contains usable coursework details.

## Version 2.7.1 – Update Released (2026-05-05)

### What’s New

### Improvements

### Fixes
- Fixed: Automatic syllabus analysis now connects to Claude correctly when an API key is configured, so task generation no longer fails from an invalid AI request.

## Version 2.7.0 – Update Released (2026-05-05)

### What’s New

### Improvements
- Improved: Syllabus Import now asks AI tools to include a short useful description for every generated task, making imported tasks easier to understand after they are added to your planner.

### Fixes

## Version 2.6.0 – Update Released (2026-05-05)

### What's New
- Added: The Syllabus Import wizard now accepts Word documents (.docx) alongside PDFs and CSVs.
- Added: You can now upload multiple files at once — mix and match .docx, .pdf, and .csv files in a single import. Each file appears as a removable chip so you can review before proceeding.
- Added: Paste your own text and attach files at the same time. All sources are combined automatically when you click Next.

## Version 2.5.2 – Update Released (2026-05-05)

### What’s New

### Improvements

### Fixes
- Fixed: Completing a reminder no longer shows a mistaken "Reminder created" message.

## Version 2.5.1 – Update Released (2026-05-05)

### Fixes
- Fixed: Adding a task after a previous task was just created no longer silently replaces the first task.

## Version 2.5.0 – Update Released (2026-05-05)

### What's New
- Added: The Syllabus Import wizard now supports a fully manual path — generate a ready-made AI prompt, copy it into any AI of your choice (ChatGPT, Claude, etc.), then paste the JSON response back. Nothing is sent anywhere when using this path.
- Added: A new Study Preferences step lets you add hints for the AI before the prompt is generated (e.g. "remind me 3 days before exams").
- Added: When pasting AI output, the wizard validates every item against the task schema and shows specific field-level errors so you know exactly what to fix — without losing your pasted content.
- Added: Uploading an unsupported file type (e.g. Excel) now shows a clear error with a tip to export to CSV first.

## Version 2.4.1 – Update Released (2026-05-05)

### Improvements
- Improved: TaskTide now has clearer contributor guidance, helping future updates stay consistent across release notes, Help Center guidance, README documentation, development logs, and tests.

## Version 2.4.0 – Update Released (2026-05-04)

### What's New
- Added: When you delete a task that came from a syllabus import, you now have the option to delete all tasks from that same import in one step — no need to remove them one by one.

## Version 2.3.0 – Update Released (2026-05-04)

### What's New
- Added: The Syllabus Import wizard now shows a review screen where you can inspect every extracted task before it is added to your planner — edit, remove, or restore any item before confirming.
- Added: Before your syllabus text is sent to AI for analysis, a consent screen shows you exactly what will be sent and asks you to confirm. Nothing is sent until you say so.
- Added: Your unfinished import is automatically saved for 24 hours. If you close the browser mid-import, you can pick up exactly where you left off when you reopen.
- Added: Importing a batch of tasks now has a 200-task safety limit to keep imports fast and reliable.

## Version 2.2.0 – Update Released (2026-05-04)

### What's New
- Added: A new "Import Syllabus" button now appears in the sidebar on desktop and in the top bar on mobile. Paste your course syllabus or upload a PDF or CSV file, click Analyze, and TaskTide will extract your schedule events as task drafts ready for your review.

## Version 2.1.0 – Update Released (2026-05-04)

### What's New
- Added: The app can now send your syllabus text to an AI for analysis. This is the engine behind the upcoming Syllabus Import feature — once the full import flow is complete, you will be able to drop in a course outline and have your tasks created automatically.

## Version 2.0.0 – Update Released (2026-05-04)

### What's New
- Added: Course Syllabus Import is on its way. Behind the scenes, support has been added for reading PDF and CSV syllabus files directly in your browser, so your course documents never leave your device.

## Version 1.25.2 – Update Released (2026-05-04)

### What’s New
- Added: Help Center now explains why an offline page message may appear and what to do next.

### Improvements
- Improved: Offline guidance is clearer for users who open a page that has not loaded on their device before.

### Fixes
- Fixed: The frontend can be built and released normally again after the offline page fallback update.

## Version 1.25.1 – Update Released (2026-05-03)

### Fixes
- Fixed: Switching to a page you hadn't visited before while offline no longer shows a blank screen. A clear message now appears instead, letting you know the page will be available once you reconnect.

## Version 1.25.0 – Update Released (2026-05-03)

### What's New
- Added: A dedicated Stats page shows your task activity for the past 30 days, including how many tasks you completed, created, and left overdue, plus your overall completion rate.
- Added: A 30-day daily trend chart lets you see at a glance how your completed task count changed day by day.
- Added: The Stats page compares your current 30 days against the previous 30 days so you can see whether you are improving.
- Added: Behaviour insights appear automatically when the data supports them — for example, your most productive day, whether your backlog is growing or shrinking, and how much your completion rate changed versus last period.
- Added: A Details section shows your average daily completions, your best and worst day of the week, and your backlog change for the period.

### Improvements
- Improved: Today page is now focused only on your daily tasks. The statistics and graphs section has moved to the new Stats page.

## Version 1.24.0 – Update Released (2026-05-03)

### What's New
- Added: You can now export your tasks as a calendar file (.ics) and open them in any calendar app such as Apple Calendar, Google Calendar, or Outlook.
- Added: When exporting, choose whether to include all tasks, only incomplete tasks, or tasks within a specific date range.

## Version 1.23.0 – Update Released (2026-05-03)

### What's New
- Added: Every task action — creating, updating, completing, and deleting — now shows a brief confirmation message at the bottom of the screen so you always know what happened.
- Added: Reminders also confirm when you create or update one.
- Added: ICS calendar import now shows its result the same way, instead of leaving a message banner on the page.

### Improvements
- Improved: The Reminders page now shows an Add Reminder button right inside the empty state, so it is easier to get started.
- Improved: The Today page section headers for All-Day Tasks and Scheduled Tasks are now cleaner, with a color accent bar, a task count, and a visual separator.
- Improved: The Productivity Stats header now shows your today and 7-day completion as compact color-coded chips instead of a line of text.
- Improved: The Active and Completed task count pills on Today now use color to reinforce what each number means.
- Improved: The empty state on Today now shows an icon above the message to make the screen feel more welcoming.

## Version 1.22.1 – Update Released (2026-05-03)

### Improvements
- Improved: Tooltips throughout the app now have a polished dark design with a directional arrow and subtle blur, making them easier to read on any background.
- Improved: Tooltips on mobile now appear more quickly when you long-press an icon and stay visible long enough to read comfortably.
- Improved: Tooltips in the top navigation bar now always open downward so they are never cut off at the top of the screen on phones.

## Version 1.22.0 – Update Released (2026-05-03)

### What's New
- Added: The app tour now walks you through each part of TaskTide in the order you actually use it, starting with adding a task on Today.
- Added: The tour now asks you to tap Week to open the weekly view and tap Help to open the Help Center, so you learn by doing.
- Added: After opening Help Center, the tour points you to the notification toggle so you know exactly where to turn task alerts on or off.

### Improvements
- Improved: Each tour step now shows a clear title and a short explanation, making it easier to follow on any screen size.
- Improved: Tour tooltips now fit small mobile screens without overflowing, and reposition above or below the target based on available space.
- Improved: Tour targets scroll into view automatically before each step, so you always see what is being highlighted.

### Fixes
- Fixed: Tour no longer skips the notification step when the Help Center page loads after a delay.

## Version 1.21.0 – Update Released (2026-05-02)

### What’s New
- Added: A visible Help Center action lets users turn Task Notifications on for the current browser or device.
- Added: A matching Disable Task Notifications action lets users turn off only the current browser or device.

### Improvements
- Improved: TaskTide now asks for notification permission only after users choose to enable Task Notifications.
- Improved: Users now see a short explanation before enabling task alerts, task start reminders, and daily task check-ins.

### Fixes
- Fixed: TaskTide no longer asks for notification permission during login, page load, app startup, or session restore.
- Fixed: Disabling Task Notifications keeps other signed-in devices connected.

## Version 1.20.0 – Update Released (2026-05-02)

### What’s New
- Added: Faster first app loading by opening heavier planner areas only when users visit them.
- Added: Separate loading for Week, Month, Help Center, Reminders, and Updates.

### Improvements
- Improved: The first screen now downloads much less app code before users can start planning.
- Improved: Calendar and interface libraries are split into cacheable downloads for smoother repeat visits.

### Fixes
- Fixed: The production build no longer reports an oversized main app bundle.

## Version 1.19.4 – Update Released (2026-05-02)

### What’s New
- Added: Smarter offline task syncing for users who edit tasks while disconnected.

### Improvements
- Improved: Repeated offline edits to the same task now sync as the latest task update instead of replaying every older step.
- Improved: TaskTide now checks whether a task changed online before replaying an offline edit.
- Improved: Help Center now explains that offline edits can continue and sync later.

### Fixes
- Fixed: Older offline task changes are less likely to overwrite newer task updates from another device.

## Version 1.19.3 – Update Released (2026-05-02)

### What’s New
- Added: Clearer account setup guidance when username or password input needs attention.

### Improvements
- Improved: Usernames now ignore extra spaces during sign-in and account creation.
- Improved: Account creation now helps prevent duplicate-looking usernames with different letter casing.
- Improved: Help Center now starts the website flow with creating a clean account before planning tasks.

### Fixes
- Fixed: Very short passwords and blank account fields are now blocked before an account is created.

## Version 1.19.2 – Update Released (2026-05-02)

### What’s New
- Added: A cleaner update-readiness check so TaskTide can be verified more confidently before new planner improvements are released.

### Improvements
- Improved: Help Center now gives beginners a clearer start-to-finish path for planning today, organizing the week, scanning the month, and finishing work.
- Improved: Maintenance checks are now easier to run without unrelated warnings getting in the way.

### Fixes
- Fixed: Frontend lint warnings and errors that could make future quality issues harder to spot.

## Version 1.19.1 – Update Released (2026-05-01)

### What’s New
- Added: A clearer Install app entry point so users can find the web-app download guidance from the main planner.
- Added: New first-time coach marks that point users to Help Center and the Install app guide.

### Improvements
- Improved: Help Center now gives a fuller start-to-finish workflow for planning, managing, completing, and getting support in TaskTide.
- Improved: Signed-in sessions now check that browser requests come from a trusted TaskTide page before accepting changes.

### Fixes
- Fixed: Planner changes are now protected from untrusted web pages trying to use an active TaskTide session.

## Version 1.19.0
Version: 1.19.0
Update Date: 2026-04-30

### New Features
- Added offline task access for signed-in browsers and installed TaskTide web apps after tasks have been cached online.
- Added queued offline task creation, editing, completion, and deletion that sync when the API is reachable again.

### Improvements
- Improved installed web-app startup by caching the TaskTide app shell through the service worker.
- Updated Help Center guidance so users understand how offline task access works and when sync happens.
- Updated README setup notes with the local-storage cache and service-worker sync behavior for offline task edits.

### Bug Fixes
- Fixed failed task API saves so offline task edits are no longer immediately discarded from the planner view.

## Version 1.18.4 – Update Released (2026-04-30)

### What’s New
- Added: A first-time coach mark that points users to the Install app guide.
- Added: A visible Install app entry point for users who want to add TaskTide to their device.

### Improvements
- Improved: Users can now find web-app download guidance without searching through Help Center first.

### Fixes
- Fixed: New users are less likely to miss the installed web-app option during setup.

## Version 1.18.3 – Update Released (2026-04-30)

### What’s New
- Added: A first-time coach mark that points users to Help Center.

### Improvements
- Improved: New users can find walkthroughs, common answers, and support earlier in the onboarding flow.

### Fixes
- Fixed: Users are less likely to miss where most TaskTide features are introduced.

## Version 1.18.1
Version: 1.18.1
Update Date: 2026-04-30

### New Features
- Added automatic cross-site session cookie handling for hosted frontend and backend deployments on different hostnames.

### Improvements
- Updated deployment guidance so teams can rely on the backend default for secure cross-host login cookies and only override it when needed.
- Improved Help Center sign-in guidance to explain that hosted web sessions should remain active after login.

### Bug Fixes
- Fixed hosted web login sessions so users are no longer immediately returned to the login page after signing in from a separate frontend origin.

## Version 1.18.0
Version: 1.18.0
Update Date: 2026-04-30

### New Features
- Added a first-time coach mark that points users to the TaskTide language switch before the rest of the onboarding tour.

### Improvements
- Improved onboarding target detection so coach marks attach to the visible desktop or mobile control.
- Updated Help Center guidance to explain that users can switch language from the login page or inside TaskTide.
- Updated README onboarding documentation to describe the new four-step first-run tour.

### Bug Fixes
- Fixed the first-run tour so responsive duplicate targets do not attach to hidden controls.

## Version 1.17.0
Version: 1.17.0
Update Date: 2026-04-30

### New Features
- Added TaskTide as the project and web-app name across the application shell, login screen, install metadata, notifications, and package metadata.

### Improvements
- Updated Help Center install and notification guidance so users see TaskTide as the app name in setup instructions.
- Updated README setup notes and project metadata to reflect the TaskTide brand and identifier changes.
- Updated backup, session cookie, local browser profile, onboarding, and notification identifiers to use TaskTide naming.

### Bug Fixes
- Fixed remaining legacy brand labels in user-facing and developer-facing surfaces.

## Version 1.16.0
Version: 1.16.0
Update Date: 2026-04-30

### New Features
- Added HttpOnly cookie-based login sessions so the browser now keeps the JWT out of JavaScript-managed local storage.
- Added a session restore endpoint so returning users can reopen the planner in the same browser without re-reading auth state from frontend storage.

### Improvements
- Improved frontend authentication requests by switching protected API calls to browser credential mode.
- Updated local development setup to use the Vite `/api` proxy so cookie-backed auth works during frontend development.
- Updated Help Center and repository setup guidance so sign-in behavior and deployment requirements are easier to follow.

### Bug Fixes
- Fixed the auth bootstrap path so protected planner data no longer depends on a readable browser token.

## Version 1.15.1
Update Date: 2026-04-29

### Bug Fixes
- Fixed Month navigation so the page now opens on the month that matches the selected `?date=` route.
- Fixed Month day-cell routing so clicking a visible day number no longer jumps to the same number from the previous month grid.

## Version 1.15.0
Update Date: 2026-04-29

### New Features
- Added a first-run onboarding tooltip flow that highlights task creation, the Today task area, and the Week planner.
- Added `Quick Walkthroughs` in the Help Center with short modal guides for adding tasks, finding saved tasks, opening Week, and using drag-to-add.

### Improvements
- Improved feature discovery with direct `Help Center` entry points from the Week page into the drag-to-add walkthrough.
- Updated in-app help content and repository documentation so activation guidance now matches the shipped onboarding flow.

## Version 1.14.3
Update Date: 2026-04-29

### Improvements
- Updated all release notes to use a consistent product-announcement structure with categorized sections.
- Improved the in-app Updates center so each release now appears under clear `New Features`, `Improvements`, and `Bug Fixes` headings.
- Updated repository documentation so the public release history and in-app release notes stay aligned.

## Version 1.14.2
Update Date: 2026-04-29

### New Features
- Added a Help Center recovery message for notification failures caused by VAPID key changes or stale subscriptions.

### Improvements
- Updated the recovery guidance so users know to clear old subscriptions before resubscribing.
- Updated the instructions so each browser and installed mobile web app is re-enabled with a fresh notification subscription.

## Version 1.14.1
Update Date: 2026-04-29

### Improvements
- Updated Today reschedule messaging so the selected-day behavior is easier to understand in the app.

### Bug Fixes
- Fixed Today so moving a one-time task to `Tomorrow` from a viewed future date no longer skips an extra day.
- Fixed one-time task date ranges so they stay aligned when rescheduled from the Today page.

## Version 1.14.0
Update Date: 2026-04-28

### New Features
- Added background Web Push notifications for daily prompts and upcoming timed tasks on supported desktop browsers.
- Added installable mobile web-app notification support through the service worker subscription flow.

### Improvements
- Improved notification coverage by keeping an in-page fallback for browsers without background Web Push support.

## Version 1.13.1
Update Date: 2026-04-28

### Improvements
- Updated older public ICS release wording so it no longer conflicts with current multi-day support.

### Bug Fixes
- Fixed mobile Week drag-to-create so cross-day selections now preserve the selected task end date.

## Version 1.13.0
Update Date: 2026-04-28

### New Features
- Added multi-day task support across Today, Week, Month, and ICS import flows.
- Added one-time task end-date support so a single task can span multiple planner days.
- Added ICS import handling for multi-day all-day events instead of skipping them.

## Version 1.12.1
Update Date: 2026-04-28

### Improvements
- Improved ICS import feedback so skipped unsupported calendar entries are reported more clearly.
- Updated public release messaging around early ICS import behavior.

## Version 1.12.0
Update Date: 2026-04-28

### New Features
- Added `.ics` calendar import to Today so exported events can become planner tasks in one step.

### Improvements
- Improved imported task fidelity by keeping titles, notes, locations, all-day dates, same-day times, and supported repeat rules.
- Updated import results so skipped unsupported entries are reported after each file.

## Version 1.11.2
Update Date: 2026-04-27

### New Features
- Added a recurring-task delete choice so Today and Week can remove one occurrence or an entire series from the shared task editor.

### Improvements
- Updated task editor wording so edit submissions use `Save` instead of looking like task completion.

### Bug Fixes
- Fixed one-time task completion handling so completed tasks leave active planner views consistently.

## Version 1.11.1
Update Date: 2026-04-27

### Improvements
- Improved recurring-task edit stability for single-day changes in the planner.
- Improved the Week calendar event renderer for a more reliable production build.

## Version 1.11.0
Update Date: 2026-04-27

### New Features
- Added a compact Today productivity summary with a one-click `View Stats and Visualization` action.

### Improvements
- Improved Today page focus by folding the full productivity section by default.
- Updated insights access so selected-day, 7-day, 30-day, and 7-day chart views remain available on demand.

## Version 1.10.1
Update Date: 2026-04-27

### Improvements
- Improved Today analytics by replacing the old completed-history block with a clearer 7-day productivity chart.
- Improved scanability while keeping selected-day, 7-day, and 30-day completion summaries visible.
- Updated the Week header to remove extra hint labels for a cleaner calendar view.
- Updated the Updates center so release notes focus on product changes instead of internal implementation details.

## Version 1.10.0
Update Date: 2026-04-27

### New Features
- Added admin review mode in the Help Center so admins can review and remove submitted questions.
- Added Today productivity summaries for the selected day, the last 7 days, and the last 30 days.

### Improvements
- Improved Week performance by generating repeating events only for the visible date range.
- Updated completion retention so finished task data stays available for 30 days before automatic cleanup.

### Bug Fixes
- Fixed completed-task handling so finished tasks leave active Today, Week, Month, and reminder flows immediately.

## Version 1.9.2
Update Date: 2026-04-27

### Improvements
- Improved help-question persistence so each submission saves as its own post instead of overwriting older content.

### Bug Fixes
- Fixed failed help-question submissions so the draft remains visible and an error message is shown.
- Fixed Week calendar timing for one-day repeating-task overrides.

## Version 1.9.1
Update Date: 2026-04-27

### Improvements
- Improved mobile task editing focus by hiding the bottom navigation while add-task and edit-task dialogs are open.
- Updated dialog-close behavior so mobile navigation returns automatically after the task window closes.

## Version 1.9.0
Update Date: 2026-04-26

### New Features
- Added press-hold time-range task creation to the mobile Week page.
- Added a refreshed Month card grid with `Jump to Current Month`.

### Improvements
- Updated Week to open in Time Grid by default.
- Updated the mobile Week layout by replacing the global `Add Task` button with direct calendar range creation.
- Improved mobile navigation layering so bottom-nav taps stay reliable above planner content.

## Version 1.8.0
Update Date: 2026-04-26

### Improvements
- Improved browser notification permissions so prompts appear only after user interaction.
- Improved reminder scheduling reliability by tolerating timer drift more consistently.
- Updated notification retention so older history clears automatically after three days.

## Version 1.7.2
Update Date: 2026-04-25

### Bug Fixes
- Fixed repeat selector spacing so the `Repeat` label no longer clips below the dialog header.

## Version 1.7.1
Update Date: 2026-04-25

### Improvements
- Improved the repeat-options dialog size so it matches the main task editor on desktop.
- Updated the repeat-options dialog to open full-screen on phones.

## Version 1.7.0
Update Date: 2026-04-25

### New Features
- Added daily, weekly, monthly, and yearly repeat rules.
- Added repeating-task edit choices for one occurrence or the full series.

### Improvements
- Updated the task creation flow to use a begin-date and repeat-options model.
- Improved backward compatibility so older task data continues to work with the new recurrence system.

## Version 1.6.1
Update Date: 2026-04-25

### Bug Fixes
- Fixed mobile Week swipe handling so a single swipe moves only one page at a time.

## Version 1.6.0
Update Date: 2026-04-25

### New Features
- Added a horizontal mobile Week layout that shows four days first and then the remaining three days.
- Added an `EN` / `中文` language switch to the login and registration screen.

## Version 1.5.1
Update Date: 2026-04-24

### Improvements
- Improved save idempotency so repeated task, reminder, and help-question submissions no longer create duplicates.

### Bug Fixes
- Fixed failed task and reminder saves so persisted data reloads instead of leaving unsynced local state on screen.

## Version 1.5.0
Update Date: 2026-04-22

### New Features
- Added a responsive app shell with a desktop sidebar and mobile bottom navigation.

### Improvements
- Updated task and reminder dialogs to open full-screen on phones and as centered modals on larger screens.

## Version 1.4.0
Update Date: 2026-04-20

### New Features
- Added the Help Center with usage steps, FAQ content, and a shared question board.
- Added Week-to-Today date jumps and blank-slot date prefilling for new tasks.

## Version 1.3.1
Update Date: 2026-04-20

### Improvements
- Updated the Month view past-day marker to use a red check mark.

## Version 1.3.0
Update Date: 2026-04-20

### New Features
- Added end-time validation for task editing.
- Added the in-app Updates popup and release history drawer.

### Improvements
- Improved translations across Today, Week, Month, and Reminder flows.
- Improved overlapping task layout in the Week time grid.

### Bug Fixes
- Fixed timed tasks without an end time so they no longer spill into the next day.
