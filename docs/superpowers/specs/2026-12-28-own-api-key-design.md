# Your own API key (Phase 6)

Status: approved by Tommy on 2026-12-28, after a check against the code and a security review. It fills in section 7 of [Change tasks by text](2026-12-25-task-changes-by-text-design.md) for people who bring their own key.

## 1. Goal

Whoever has an API key of an AI company can store it once in Settings. "Add or change with AI" then sends the words and gets the answer by itself, without copying and pasting. Nobody has to have a key: copying and pasting stays as it is.

## 2. Decisions

**By Tommy (2026-12-26 and 2026-12-28)**

1. A page in Settings to enter, test, replace and delete the key.
2. The key is stored encrypted on the server, so it works on every device.
3. Only its last four characters are ever shown again. It never goes into logs, readable backups or training examples.
4. The review and "Are you sure" stay the same.
5. The three choices below.

| Question | Decision | Why |
|---|---|---|
| Which AI company first | Claude. ChatGPT comes next, once OpenAI confirms in writing that an app may store its user's key | OpenAI's agreement forbids to "transfer API keys" with third parties and does not say whether this case counts. No such rule was found in Anthropic's terms, although it advises not to share keys |
| Syllabus import | Its automatic way uses the person's own key, and the shared key of the server is removed. Without an own key, copying stays | One way to talk to an AI instead of two, and nobody uses AI at the cost of whoever runs TaskTide |
| Model | `claude-opus-5-6`, $4 / $20 per million tokens. A usual request costs an estimated 3 to 8 cents. `claude-sonnet-5-6` costs half | Best results first; it is one line to change |

## 3. How it works today

- "Add or change with AI" builds the prompt in the browser, the user copies it into any AI and pastes the answer. The app checks the answer and shows the review. The words go to the server only as part of a training example after Confirm.
- The answer may have text or code fences around the JSON. The words, the step and the prompt are kept on the device for seven days. The answer, the review and its ticks are not. A reload closes the window.
- The prompt lists open tasks, tasks finished in the last seven days and, for some repeating tasks, time zones.
- The syllabus import has two ways. "Copy prompt to my AI" sends nothing. "Analyze with Claude" sends the extracted text to the server, which calls Claude with one key from the server settings, `ANTHROPIC_API_KEY`, for all users. A consent step shows the text first. It asks Claude for up to five questions, then for the tasks.
- The two ways differ. The automatic one also returns days without class, always suggests preparation for important items, adds a question about the section when the text names several, and leaves out incomplete items. The copied prompt does none of the first three, and one invalid item refuses the whole answer.
- The server route `/syllabus/analyze` is not used by the app.
- The server accepts about 100 KB per request, except for two routes, and reads the request before it checks who is signed in.
- Backups are readable JSON files with a fixed list of collections.

## 4. Settings: "Your AI key"

A card in Settings, for signed-in users, only when the server can store keys (section 7).

**Without a key**
- One sentence: "With your own Claude API key, TaskTide asks the AI for you. Without one, copying and pasting works as before."
- A field for the key and a link to the page where Anthropic creates keys.
- Hints: a Claude subscription is not an API key, and Anthropic charges for the use. Best is a key only for TaskTide, with a spending limit at Anthropic.
- "Save" checks the key first. It is stored only if Anthropic accepts it.

**With a key**
- "Claude · key ending in 7f3a · saved on 28 December".
- "Test", "Replace" and "Delete". Delete asks first and says that the key itself still exists at Anthropic, with the link to delete it there.

**One key per account.** Every TaskTide account has its own key, also when accounts are switched on one device. Linked accounts can open each other, so they can also use each other's key; the card says so when there are linked accounts.

**The check** sends one very short message with the model that TaskTide uses. It costs far less than a cent, ends after 30 seconds, and is the only way to find out whether key, model and credit all work.

| Result of the check | Save | Card |
|---|---|---|
| Works | Stored | "Works" |
| Right key, but no credit or spending limit reached | Stored | Says so |
| Wrong key, a key for several workspaces, or it may not use the model | Not stored, an existing key stays | Says so |
| Anthropic is busy or cannot be reached | Not stored, an existing key stays | "Could not check it. Try again." |

The field hides what is typed, never shows a stored key, and is not kept on the device. Browser suggestions and spell checking are off. Saving, testing and deleting need a connection.

## 5. "Add or change with AI" with a key

1. The first step stays: words, and whether the AI may see the tasks.
2. The main button is "Ask Claude". "Copy instead" next to it leads to today's way. Without a key, everything looks as it does today, plus one line that links to the card in Settings.
3. Above the button, instead of today's "Nothing is sent now": "Your words go to Anthropic with your key ending in 7f3a. Anthropic charges you for it." With tasks, it also names the open tasks, the ones finished in the last seven days, and that notes are not sent. "Show what is sent" opens the exact text.
4. While waiting: a progress line, "Cancel", and the words cannot be changed. Cancelling stops the request, although Anthropic may still charge for what it already did.
5. The answer goes through the same check as a pasted one and opens the review. Nothing is changed before Confirm.

- An answer that was asked for or pasted is kept on the device together with the words until it is confirmed or started over. After a reload, opening the window again shows the review from that answer, without a second request. Going back to the words keeps it too, until the words or the choice about the tasks change. Ticks and corrections made in the review are not kept, as today. On the next day the window starts with the words again, as today.
- TaskTide never sends a request again by itself. "Try again" is a button, because every try can cost money.
- If the window is closed or the phone cuts the connection, the words stay and the user can ask again.
- Without a connection the window shows the way by copying, as without a key.
- A training example records "claude" as its source by itself, and the question where the answer came from is not shown. Everything else about training examples stays. An example that contains something that looks like an API key anywhere is not stored; the server checks this too.

**When it does not work**, the message says what to do, and "Copy instead" is always there:

| What happened | Message |
|---|---|
| The key is refused | "Claude does not accept your key any more." Link to Settings. The key stays until it is replaced or deleted |
| No credit, or a spending limit is reached | "Your Anthropic account has no credit left or has reached its limit." |
| Too many requests at Anthropic, or it is overloaded | "Claude is busy. Try again in a minute." |
| A limit of TaskTide (section 7) | "You have asked very often today. Copying still works." Or: "Another request is still running." |
| The key may not use the model | "Your key may not use the model that TaskTide needs." |
| Claude declined to answer | "Claude did not want to answer this." |
| The text is too long, or the answer was cut off | "That was too much at once. Leave out your tasks or ask for fewer changes." |
| The answer cannot be read | The same messages as for a pasted answer, and "Try again" |
| The key was replaced on another device, or another account is signed in | "Your key or account has changed. Check it and ask again." Nothing was sent |
| No answer after two minutes, or no connection | "No answer. Your words are still here." |

## 6. Syllabus import with a key

- "Analyze with Claude" becomes "Analyze with your Claude key". Without a key it is shown as not available and names Settings, without a link that would lose the chosen files. "Copy prompt to my AI" stays the first choice.
- The consent step stays for every import and now says everything ADR 0006 asks for: that Anthropic receives it, that only the shown text is sent, which includes the user's own classes, preferences and answers, that TaskTide does not store the file, and that the user's key pays for up to two requests.
- Two requests, as today: one for up to five questions, one for the tasks. The app builds both texts. They share their rules with the copied prompt, and the copied prompt gains what only the automatic way has today: days without class and preparation for important items. The question about the section moves into the app.
- Both ways use one check for the answer. Text and code fences around the JSON are ignored. Incomplete items are left out and named: "Could not be read: Lab, Quiz 3". A repeating item without weekdays counts as incomplete; today it becomes one on every day. Only when nothing can be read is the answer refused.
- If the request for the questions fails, the message appears with "Go on without questions" and "Copy instead", because going on can cost money again. If the request for the tasks fails, the messages of section 5 appear, with "Copy instead", and nothing entered is lost.
- Added while building: found tasks that were paid for also stay when the window is closed, for 24 hours, until they are added, dropped with "Start Fresh" or replaced by a new result. Until then the text of another import is not kept.
- The server no longer needs `ANTHROPIC_API_KEY`. The syllabus routes for analysis, `syllabusAnalysis.js` and its tests are removed. That file is also the only one that finds the settings file when the server is started from another folder, so `server.js` takes this over. An app that is still open in the old version shows its existing message that the analysis failed, and copying works.

## 7. Server

**Storing**
- A new collection with one entry per user: user id, company, number, encrypted key, last four characters, date. It is separate from the users, so no existing code that loads or exports a user can include it by accident.
- Encrypted with AES-256-GCM, a new random IV every time, and a secret of its own in the server settings, `AI_KEY_SECRET` (32 random bytes). User id and company are bound into the encryption, so an entry copied to another user cannot be opened.
- Without a valid `AI_KEY_SECRET` the server runs as before and says that keys are not available; the card is hidden. If the secret is changed or lost, stored keys cannot be opened any more, and the card asks to enter the key again.
- Backups do not contain the collection. Restoring a backup leaves the stored keys, and removes those whose user no longer exists. MongoDB's own snapshots contain only the encrypted form.

**Routes**, all signed in and behind the existing origin check:

| Route | Does |
|---|---|
| `GET /user/ai-key` | Whether keys are available; company, last four characters and date, or nothing |
| `PUT /user/ai-key` | Checks the key at Anthropic, then stores it |
| `POST /user/ai-key/test` | Tests the stored key |
| `DELETE /user/ai-key` | Removes it |
| `POST /ai/ask` | Sends one prompt with the stored key and returns the text of the answer |

- Every request names the account that the window belongs to. If another account is signed in by then, the server refuses, so nobody stores, deletes or pays for someone else.
- Every saved key gets a random number of its own. Asking, testing, replacing and deleting name the number of the key that the user saw. If the stored key is another one by then, nothing happens, even if both end in the same four characters.
- Saving and deleting run one after the other per user, so a slow save cannot bring back a deleted key. A key is stored only for a user who exists.

**Asking**
- Only one fixed address is called, `api.anthropic.com`, without following redirects. Neither the address nor the model comes from the browser.
- The prompt comes from the browser, as it does today when it is copied. It is not stored and not logged.
- The server checks who is signed in before it reads the prompt.
- Limits: 400,000 characters and 2 MB per prompt; 32,000 tokens per answer; two minutes for the whole answer; one request at a time per account; 20 requests an hour and 100 a day per account; 10 key checks an hour per account and per network address; 20 requests at the same time on the whole server. The place is taken before anything is looked up or sent, so a double click sends one request, but only after the text has arrived, so a slow upload holds none. The server forgets the counts when it restarts.
- No automatic second try. If the browser goes away, the request to Anthropic is stopped.
- The official SDK that TaskTide already has, updated to a current version. Address, key, retries, time limit and logging are set explicitly, because the SDK otherwise takes them from the server settings. If Claude's safety check declines, Anthropic's own fallback to another Claude model is used where there is one; it is charged to the same key.

**Keeping the key secret**
- Accepted are 20 to 300 plain ASCII characters without spaces that begin with `sk-ant-`. Keys that manage a whole company account (`sk-ant-admin…`) are refused with a hint. A key that works in several workspaces is refused by Anthropic without one; the hint says to create a key for one workspace.
- No route ever returns the key. Error messages of Anthropic, of the SDK and of reading a request can contain parts of it, so none of them is passed on or logged. The app gets only one of the reasons of section 5.
- Someone who has taken over a signed-in session can use the key through TaskTide within the limits, but cannot read it. The spending limit at Anthropic covers the rest.

**Signing in and linked accounts** are improved first, because a stored key can cost money. The details are in the private notes until that step is released.

## 8. Order

1. Signing in and linked accounts (section 7, last part)
2. Store, test, replace and delete a key: server and Settings card
3. "Add or change with AI" with a key
4. Syllabus import with a key, and removing the shared key

Each step updates Help, README, the context files and DEVLOG. A new decision record covers the stored key. ADR 0004 and 0006 are updated with step 4.

Before the release Tommy adds `AI_KEY_SECRET` on Render. After step 4 is released, `ANTHROPIC_API_KEY` can be deleted there. A request that stays silent for two minutes, and cancelling one, are tried on Render, because its network could behave differently.

## 9. Looked at and not chosen

- **ChatGPT now.** See section 2. The entry already names its company, so a second one can be added without changing what is stored.
- **Google Gemini.** It has a free use, but then Google may use the texts for its products and people may read them. Its terms also ask for users of 18 or older, and for paid use when an app serves people in the EU, Switzerland or the United Kingdom.
- **DeepSeek.** Cheap and easy to add. First its data rules need a look.
- **Keeping the key only in the browser.** It would have to be entered on every device, any script in the page could read it, and it goes against decision 2.
- **Paying through a linked Claude account instead of a key.** Anthropic offers this as a beta. It needs a Claude organization with its own paid use on TaskTide's side, and customers with an administrator or billing role.
- **Several keys, choosing the model, showing the cost.** Can come when someone needs it.

## 10. Done when

- The checks for signing in and linked accounts in the private notes pass.
- Save a key on one device, open TaskTide on another: "Ask Claude" is there, and only the last four characters are visible anywhere.
- With a key and the example from Phase 4, the review shows the same as with a pasted answer. Cancelling changes nothing.
- The key appears in no response, no log, no backup file, no training example and nowhere in the browser's storage. Tested with a made-up key, with errors that repeat it, and with a damaged request.
- An entry copied to another user, or changed by one character, cannot be used.
- Every row of the table in section 4 and of the one in section 5 is tested with a stand-in for Anthropic. A double click sends one request.
- With another account signed in in a second tab, no key route does anything for the wrong account. After replacing the key on a second device, the first one sends nothing until the user has seen the new key.
- 400,000 Chinese characters arrive; without signing in, a large request is refused before it is read.
- Without `AI_KEY_SECRET` the server starts, the card is hidden, and copying works.
- After a reload, opening the window shows the review again without a new request.
- A syllabus with days without class, several sections and one incomplete item gives the same review with a key as with copying. The server starts without `ANTHROPIC_API_KEY`, also from another folder.
- English and Chinese, desktop and 390 px.
- One real request before the release. This needs a real key, which Tommy enters.

## 11. Not included

A built-in AI without a key, voice inside the app, an AI that works without being asked, and sharing a key between accounts.
