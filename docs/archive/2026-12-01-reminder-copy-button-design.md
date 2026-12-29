# Reminder Copy Button: Design

Date: 2026-12-01
Track: B (Small docs/copy/UI)
Related: `.planning/note-styling-decisions.md` (Track A: note styling + in-place editing)

## Goal

Let users copy a reminder's title and note to the clipboard with one click from the reminder card.

## Scope

- Reminder cards on `ReminderPage` only. Task cards are out of scope.
- No backend changes.

## Behavior

### Button

- A `ContentCopyRounded` icon button in the reminder card's control row, placed **to the left of** the Modify button.
- Visibly smaller than Modify and Done: MUI `IconButton size="small"`, about 28px hit area, icon `fontSize` about 16px.
- Shown on every reminder card the page displays. The page only lists active reminders (completed ones stay filtered out). This feature does not change that.
- Tooltip and `aria-label`: en "Copy title and note", zh "复制标题和备注".
- `data-testid="reminder-copy-button"`.

### Clipboard content

`formatReminderForCopy(reminder)` returns:

| Case | Result |
|---|---|
| `content` has non-space text | `` `${title}\n\n${content}` `` |
| `content` is empty or only spaces | `title` |

- The content is copied exactly as stored. Style markers (for example `**bold**`, `:red[text]` once Track A ships) are kept. The note is not trimmed or changed, apart from the empty-note check.
- Title first, then a blank line, then the note.

### Feedback

- On success, the icon changes to a green `CheckRounded` for about 1500 ms, then changes back. This matches the existing syllabus "copy prompt" button.
- Copying uses `navigator.clipboard.writeText`. If that fails, it falls back to `document.execCommand("copy")` through a temporary textarea. This is the existing helper's behavior.
- If both methods throw, the icon stays as the copy icon, with no success state and no crash.
- Each card tracks its own copied state. Copying one card does not change the others.

## Architecture

| Unit | Location | Responsibility |
|---|---|---|
| `copyToClipboard(text): Promise<void>` | new `frontend/src/app/clipboard.ts` (moved from `SyllabusImportDialog.tsx`) | Write text to the clipboard with the textarea fallback. Throws if both methods fail. |
| `formatReminderForCopy(reminder): string` | `frontend/src/app/clipboard.ts` | Pure function that builds the clipboard text described above |
| Copy button | `frontend/src/pages/ReminderPage.tsx` | Render the button, call the helpers, show the ✓ state |
| Strings | `frontend/src/i18n.ts` | `reminder.copy` and `reminder.copied` in en and zh |

`SyllabusImportDialog.tsx` imports `copyToClipboard` from `app/clipboard.ts`, so the two pages share one helper.

## Testing

- `frontend/src/app/clipboard.behavior.test.ts`:
  - title + note gives `title\n\nnote`
  - an empty note gives just the title
  - a note with only spaces or newlines gives just the title
  - a note with markers (`**a**`, `:red[b]`) is copied exactly
- `frontend/src/pages/ReminderPage.behavior.test.tsx` (new or extended):
  - each displayed reminder card shows the copy button
  - clicking it calls `navigator.clipboard.writeText` with the formatted text
  - the icon switches to the ✓ state after the click
- Existing syllabus import tests still pass after the helper moves.

## Required project updates

Per `CLAUDE.md`:
- Minor version bump.
- `RELEASENOTES.md` and `frontend/src/app/releaseNotes.ts` (en and zh).
- Help Center (`frontend/src/app/helpCenter.ts`): mention it in "How To Use", add a Quick Walkthrough step, and add a Q&A entry "What does the copy button copy?" (answer: the title, a blank line, then the note exactly as written, including any style marks).
- `README.md` feature summary and `DEVLOG.md` technical entry.

## Out of scope

- A copy button on task cards.
- Copying plain text with markers removed (the user chose raw text).
- Snackbar or toast notifications.
