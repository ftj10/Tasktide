# Shorter Help and easier translation (F3)

Status: approved by Tommy on 2026-12-29, after a check against the code. It fills in section F3 of the [to-do list](../plans/2026-12-22-plan-page-redesign-todo.md), whose main points Tommy approved on 2026-12-27.

## 1. Goal

People find an answer in the Help Center in seconds instead of reading a manual. Whoever builds TaskTide writes each text once, in English, and translates everything that changed in one go before a release.

## 2. Today

| | Today | After |
|---|---|---|
| Words in the Help Center, English | about 7,200 of the app's 11,500 | at most 2,500 |
| Main guide | 8 steps | 5 steps |
| Walkthroughs | 29, most with an empty placeholder | 13, none with a placeholder |
| Questions | 65, no search | 22, with a search box |
| Recordings | 8 GIFs, 26 MB, partly of the old app | 8 videos in each language, about 1 MB together |

- Almost every text is in `frontend/src/i18n.ts`, English and Chinese in one file of 2,579 lines. Exceptions: two Help texts in `helpCenter.ts`, the weekday names in `StatsPage.tsx`, and "Re-add" in Settings, which has no Chinese text at all.
- One test fails when a text exists in only one language. Nothing notices when the English text changes and the Chinese one stays old.
- The names of buttons and pages already agree in both languages almost everywhere (checked with 21 names).

## 3. Texts and translation

**Files**
- `frontend/src/locales/en.json` and `frontend/src/locales/zh.json`, with the same keys as today. `i18n.ts` only loads them. Both stay in the app, so switching the language works offline and nothing is translated while people use it.
- The exceptions above move into these files, and "Re-add" gets its Chinese text.
- `frontend/src/locales/names.json`: the fixed word list, such as Plan and 计划, Up Next and 接下来.
- `frontend/src/locales/zh.made-from.json`: for each Chinese text, a short fingerprint of the English text it was made from. The app does not load it.

**While building:** only `en.json` changes. A text without a translation shows in English in the Chinese app until the release. That is only seen in development, because a release needs all translations.

**Before a release**
1. `npm run texts` in `frontend` lists every text that is missing, outdated or left over, and every translation that uses another name than the word list or lost a placeholder such as `{{count}}`. It ends with an error when the list is not empty.
2. Claude or Codex translates the listed texts with the word list. No key and no translation service is needed, and nothing is sent anywhere by the script.
3. `npm run texts -- --save <file>` checks the new translations in the same way, writes them and stores the fingerprints.

**In every test run:** wrong names, lost placeholders and leftover keys fail. Missing and outdated texts do not, otherwise nothing could be built in English only. The existing test that demands the same keys in both languages is replaced by this one. Tests of new features check English; the check before a release covers Chinese.

`releaseNotes.ts` stays as it is, with both languages in one entry. It is only written at a release.

## 4. Help Center

Order on the page: search, guide, walkthroughs, questions, "Ask a question", your questions. The card "Task Notifications" stays, with one sentence and its button to the settings, because the last step of the tour points to it. The walkthrough "Turn notifications on" explains the devices.

**Search.** One field at the top filters walkthroughs and questions by title and text while typing, in the language shown. Several words must all occur. While searching, the guide is hidden. Without a result it says "Nothing found" and offers "Ask a question" with the words already filled in.

**Main guide, 5 steps**
1. **Add it.** Type a task on Plan and press Enter. A date is optional. If you have a lot in your head, choose Add or change with AI.
2. **Let Plan sort it.** Up Next shows today and the next few days, On the Horizon the next three months, Long-Term Direction what is further away. Tasks with a date move closer by themselves.
3. **Do it.** Tick the box when you are done, and choose Undo if it was a mistake. The arrow on a task opens its note and everything you can do with it.
4. **See your time.** Calendar shows your day, week or month. Reminders keeps notes in view until you finish them.
5. **Make it yours.** In Settings you turn on notifications, install TaskTide and choose the language. Without a connection you can keep working on tasks and reminders; they are saved when you are online again.

**Walkthroughs.** At most 4 steps of one sentence each. "What it does" goes away, because the title says it. Where phone and computer differ, one walkthrough holds both, and the device in use comes first; nothing is hidden by device any more.

| Walkthrough | Shows | Comes from |
|---|---|---|
| Finish a task and undo it | video | tick-undo |
| Move a task to another day | video | move-item |
| Add a step to a bigger goal | video | add-step |
| Add a task in Week | video of the phone, text for the computer | quick-add-week-browser, add-task-week-mobile |
| Add or change tasks with your AI | video | add-with-ai |
| Choose when a task notifies you | video | notify-me, daily-messages |
| Choose which repeating tasks need ticking | video | choose-routines |
| Bring back a deleted task | video | restore-deleted |
| Turn notifications on | text for each kind of device | reset-notifications-pc, q12, the notifications card |
| Install TaskTide | text for each kind of device | open-web-app-pc, q13, q14, q24 |
| Import a calendar or a course outline | text | group-import, syllabus-auto-clarify, settings-import-export, q11, q20 |
| Style a note | text with the markers, and how to edit on a phone | style-note, edit-note-in-place, noteStyles, noteBoldColor, notePhone |
| Use your own Claude key | text | ai-key |

**Questions.** At most three sentences each. Questions marked with * protect people from losing data or access and may have five.

| # | Question | Replaces |
|---|---|---|
| 1 | Where did Today go? | whereDay |
| 2 | Why did a task move by itself? | whyMove |
| 3 | Where are overdue and very old tasks? | oldTasks, q28, q31 |
| 4 | Which tasks does TaskTide delete by itself? * | q29, q33 |
| 5 | I deleted something. How do I get it back? * | q39, q40, q41 |
| 6 | Can I undo what I confirmed with AI? | q45 |
| 7 | Why does my repeating task have no checkbox? | q1, q30 |
| 8 | What is the difference between a date and a deadline? | q36, q37 |
| 9 | How do reminders differ from tasks? | q2 |
| 10 | What do the red outline and the gray tasks mean? | q32 |
| 11 | Which times change when I travel? | timeZone, travel-time |
| 12 | Why did I get no notification? | noNotice, noDaily, sharedDevice |
| 13 | Can I use TaskTide without a connection? | q7, q16, q22 |
| 14 | I changed something on two devices. Which change stays? | reminderDevices |
| 15 | What does the AI see of my tasks? | q42 |
| 16 | Is my API key safe, and what does it cost? * | aiKeySafe, aiKeyCost |
| 17 | Why can't I tick a line of the AI's answer? | q43, q44, q46 |
| 18 | What is saved to train TaskTide's own AI? | q48 |
| 19 | Where did my imported tasks go? * | q34, q35, q47, q49 |
| 20 | Why was I signed out? * | signedOut |
| 21 | What does linking accounts do, and how do I stop it? * | linkedAfterPassword, switch-accounts |
| 22 | What is my email address used for? | q25, q26, add-your-email, forgot-password-flow |

**Facts that must survive in words,** because the app does not say them anywhere else. A list in the building plan names the new place of each one, and a test looks for them.
- Whoever fears that someone knows their password changes the passwords of all linked accounts before linking them again.
- Linking works both ways and brings along the accounts that are already linked. Linked accounts can use each other's API key, and a removed account can come back while the link exists.
- With an own key, the text goes to Anthropic only after "Ask Claude" or "Send to Claude". Saving or testing the key sends one short check message without any tasks.
- After being signed out, unsent changes wait on the device until the same account signs in again.
- One deleted day of a repeating task comes back only with Undo, not from "Recently deleted".
- Confirmed AI changes can't be undone together, except deletions.
- Finished tasks are removed after 30 days, and so are ticks, skips and edits of single days of a repeating task.
- Deleting a whole syllabus also deletes the bigger task made for it. While paid results wait, the text of another import is not kept.
- After logging out, a shared device gets no more notifications for that account.

**Dropped, because the page itself shows it, or because hardly anyone needs it:** quick-capture, add-task-browser, copy-reminder and its question, mobile-bottom-navigation, export-ics, change-password, q3, q4, q5, q6, q8, q9, q10, q17, q18, q19, q21, q23, q27, q38, noteRemoved, task-map.

**One line in the app instead of Help.** New lines only where nothing explains it yet:
- Under Location in the task editor: "Shows a button that opens the map."
- Under the headline of Stats: "Tasks that need no ticking count only if you ticked them."
- Under the note in the task editor: the line about styles that the quick note editor already shows.

Supports, deadline reminders and the AI key already have their own line.

## 5. Recordings

A sample was made on 2026-12-29: "Move a task to another day" in both languages, 9 seconds, about 60 KB each. The old GIFs are 0.8 to 14.6 MB.

- `frontend/scripts/record-help.mjs` starts the built app in an invisible Chrome, clicks through it with a visible dot, and saves one MP4 per walkthrough and language in `public/help-walkthroughs/`. It uses the Chrome that is installed and no new package.
- The script answers the app's requests itself, from a small list of invented tasks. It never connects to a server or database, so it can't touch real data and needs no account.
- `npm run record-help` makes all of them again after a change to the design. It fails when a button it wants to click is gone, so an outdated recording is noticed.
- Phone size, 390 by 640. On a computer the video stands beside the steps, on a phone above them.
- Without sound, repeating, with the browser's own pause button. With "reduce motion" switched on it does not start by itself.
- It is loaded only when the walkthrough is opened. When it can't be loaded, for example offline, only the steps are shown.
- The service worker leaves these files alone. Today it keeps every file it has seen for good, so people would go on seeing an old video, and it can't deliver a video in parts, which Safari asks for.

## 6. Also changes

- The 8 old GIFs and the placeholder are deleted.
- `CLAUDE.md` and `AGENTS.md`: a new feature gets a walkthrough only when people can't find it out by themselves, a question only when it confuses people, and otherwise one line in the app. New limits: guide 5 steps, walkthroughs 4 steps, answers 3 sentences. Texts are written in English and translated before the release. The three Help headings in `AGENTS.md` stay, because a test needs them; its rules about GIFs and "What it does" go. `README.md` no longer describes GIF placeholders.
- A test checks these limits, so Help cannot grow back unnoticed.
- Small bug found while recording: when the page is scrolled down and a menu or window opens, the top bar jumps out of view until it closes. Cause: `html` and `body` clip sideways, so locking the scroll makes `body` the scrolling box. It is fixed along, because it would show in the recordings.

## 7. Not included

- Other languages than English and Chinese. They become easier, but nobody asked for them.
- The steps of the tour for new users, the texts of push notifications on the server, and a new look for the Help Center, which comes with the new look of the whole app.
- Translating what users write.

## 8. How it is built

Three runs, each with its own commit.
1. **Text files and translation check.** Nothing visible changes. Proof: every text is the same before and after, in both languages.
2. **New Help Center.** Texts, search, the two lines in the app, removal of the GIFs, rules, and the top bar.
3. **Recordings.** The script and 16 videos.

## 9. Acceptance checks

- Typing "delete" in the search shows the question about deleted tasks and the walkthrough, in Chinese the same with 删除.
- A search without a result leads to "Ask a question" with the words filled in.
- The help button in Week opens "Add a task in Week" on a phone and on a computer. "Ask the admin" in Recently deleted still starts the question.
- The tour for new users still ends at the button to the notification settings.
- No walkthrough shows an empty box, also offline and at 320 pixels.
- A test run stays green after a new English text without a translation.
- Changing one English text makes `npm run texts` name exactly this text. Translating it makes the list empty.
- Leaving out a placeholder or using another name for Plan is refused.
- Each video plays in Chrome and in Safari on an iPhone, and matches the steps beside it. After a new recording, the new one is shown.
- Every fact in the list of section 4 is found in both languages.
