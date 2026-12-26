# Ideas

Things TaskTide might do one day. Nothing here is decided, and nothing here gets built until Tommy says so.

- **Add:** Tommy says "save this as an idea". One entry, two or three lines.
- **Review:** the list is shown to Tommy before each new phase is planned. For each idea: do it now, keep it, or drop it.
- **Do it now:** move the entry to the to-do list of that phase and delete it here.
- **Drop:** move it to "Dropped" with the date and the reason, so it is not suggested again.

This file is public. Leave out personal details and unfixed security problems.

Already decided work is in the [Plan page to-do list](superpowers/plans/2026-12-22-plan-page-redesign-todo.md).

## Undecided

### Clean up very old unfinished tasks automatically
- **What:** delete unfinished tasks again after a long time, instead of keeping them forever.
- **Why:** the database could fill up. Unfinished tasks are kept since 2026-12-22, and "Old unfinished" on Plan lets you clear them by hand.
- **Look at it again when:** storage becomes a concern. Reviewed before Phase 2, Phase 3 and Phase 4 and kept (2026-12-25).
- **Added:** 2026-12-22

### Celebrate when a task is finished
- **What:** a fun animation when you tick a task, such as a small burst, confetti or "Congrats!".
- **Why:** finishing something should feel good.
- **To decide:** every task or only special moments, such as the last task of the day or a long-term goal; whether it can be turned off. It must not cover Undo or slow down ticking several tasks, and it should stay still for people who turn off motion on their device.
- **Look at it again when:** 2.16.0 is released. Tommy wants it, but not before then (2026-12-24).
- **Added:** 2026-12-24

### A built-in AI for changing tasks by text
- **What:** the text box of Phase 4 with an AI inside TaskTide, so nobody copies a prompt or needs an AI account. The goal is a small model of our own. It only answers with task changes, with a limit on length and on requests per day. Voice input can come with it.
- **Why:** talking is faster than filling in forms, and copying between two apps is slow.
- **Already decided:** the copy and paste version and saving training examples are part of Phase 4 ([design](superpowers/specs/2026-12-25-task-changes-by-text-design.md)).
- **Hosting, checked 2026-12-25:** Render lists no GPU servers, and a processor-only server is slow at reading a long task list. A GPU service that is billed by the second and stops when unused fits better.
- **To decide:** it would reopen "Automatic AI planning on the server" under "Not planned".
- **Look at it again when:** 2.16.0 is released and there are enough training examples.
- **Added:** 2026-12-25

### Use your own API key for AI
- **What:** a page in Settings where a user who has an API key can enter it. With a key, "Add or change with AI" sends the text and gets the answer by itself, so nobody copies and pastes between two apps. Nobody has to have a key: copying and pasting stays.
- **Why:** Tommy wants it (2026-12-26). It is much faster than copying, and it can come before the built-in AI. Today there is no place for a key. Only the syllabus import can ask an AI directly, with one key that belongs to the server.
- **Suggested:** choose the AI company, enter the key, test it, replace or delete it. The key is stored encrypted on the server, so it works on every device, and it is never shown again except for its last four characters. It never goes into logs, backups in readable form or training examples. The review and "Are you sure" stay the same.
- **To decide:** which AI companies come first; whether the syllabus import uses the user's key too; whether it is part of 2.16.0.
- **Added:** 2026-12-26

### Give the whole app a fresh, more exciting look
- **What:** redesign how the app looks: page layout, task rows, buttons, menus, colors, spacing, fonts and small movements. Tommy finds today's look plain and tiring, for the tasks and for the app as a whole (2026-12-25).
- **Why:** opening the app should make you want to start, not feel tired.
- **To decide:** the style, chosen from a few sample pages before anything is changed; before or after the 2.16.0 release; whether to add a dark mode. Text must stay easy to read, in both languages and on a phone. It fits well with the finish animation above.
- **Look at it again when:** 2.16.0 is released, together with the finish animation. Reviewed before Phase 4 (2026-12-25).
- **Added:** 2026-12-25

## Dropped

Nothing yet. Ideas ruled out during the Plan redesign are under "Not planned" in the to-do list.
