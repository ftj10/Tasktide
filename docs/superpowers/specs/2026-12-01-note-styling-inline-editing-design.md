# Note Styling and In-Place Note Editing: Design

Date: 2026-12-01
Track: A (Medium feature). Features 1 (text styling) and 3 (double-click in-place editing), designed together.
Related: `.planning/note-styling-decisions.md`, `docs/superpowers/specs/2026-12-01-reminder-copy-button-design.md` (Track B; its copy button copies raw source including markers)

## Goal

Let users style task and reminder notes and titles with lightweight markers, and edit a note directly on its card by double-clicking, like a Jupyter Markdown cell. The rendered view changes to the raw source with the markers visible, the cursor lands where the user clicked, and the editor grows to fit the whole note.

## Terms

- **Note:** `Task.description` or `Reminder.content`. Stored as a plain string. The storage format does not change. Markers live inside the string.
- **Title:** `Task.title` or `Reminder.title`.
- **Source:** the raw stored string, markers included.
- **Card:** a task card on Today (`frontend/src/pages/TodayPage.tsx`) or a reminder card (`frontend/src/pages/ReminderPage.tsx`).

## 1. Supported syntax

| Feature | Syntax | Notes | Titles |
|---|---|---|---|
| Bold | `**text**` | ✅ | ✅ |
| Italic | `*text*` | ✅ | ✅ |
| Strikethrough | `~~text~~` | ✅ | ✅ |
| Color | `:red[text]` | ✅ | ✅ |
| Links | `[label](https://…)` and bare `https://…` URLs | ✅ | ❌ (plain text) |
| Bullet list | lines starting with `- ` or `* ` | ✅ | ❌ |
| Checkbox list | `- [ ] item` | ✅ | ❌ |

- **Color names:** `red`, `orange`, `green`, `blue`, `purple`, `gray`. Each maps to one fixed color that is readable on the white card background. Any other directive name (for example `:pink[x]`), and anything that only looks like a directive (`Note:abc`, `10:30`, `a:b`), renders **exactly as typed**.
- **Everything else renders as plain text, exactly as typed**: headings (`# x`), numbered lists (`1. x`), block quotes, code blocks, inline code, tables, images, horizontal rules and raw HTML. Line breaks are kept as they display today (`white-space: pre-wrap` behavior, single newlines kept).
- **Must not change:** an existing note with no markers looks the same as it does today.
- **Links:** only the `http:`, `https:` and `mailto:` schemes. They open with `target="_blank" rel="noopener noreferrer"`, and any other scheme renders as plain text. Raw HTML is never interpreted.

## 2. Where it applies

| Surface | Title | Note |
|---|---|---|
| Today task cards | styled | styled + in-place edit + checkboxes |
| Reminder cards | styled | styled + in-place edit + checkboxes |
| Week calendar blocks (`WeekPage.tsx` event content) | styled (title mode) | not shown |
| Month calendar blocks (`MonthPage.tsx`) | styled (title mode) | not shown |
| Confirm dialogs (done/delete), ICS export, push notifications, emails, document `title`/tooltips | plain text (markers removed) | plain text where shown |

- Titles are still edited only in the Modify window. Double-click editing is for notes only.
- The Track B copy button keeps copying the **raw source**.

## 3. In-place editing

### Entering
- **Desktop only:** active when `(hover: hover) and (pointer: fine)` matches. On other devices, cards are read-only and the Modify window is the editing path.
- A double-click **anywhere on a card** enters edit mode, except on interactive controls: buttons, links, checkboxes and chips.
  - On rendered note text, the cursor is placed at the **matching source position**. The offset inside the clicked text node is mapped through the parser's source positions, so it lands correctly past markers like `**` or `:red[`.
  - Anywhere else on the card (title, time, blank space), the cursor goes to the **end** of the note.
  - An empty note gets an empty editor with the cursor in it.
- Only one card is in edit mode at a time. Double-clicking another card first ends the current edit with the "click away" rule.

### Editor
- A multiline text box that **grows to fit the full note** with no internal scrollbar and no max height, so the page scrolls, not the box. The card stays in place, and the editor takes the space where the rendered note was.
- Shows the raw source with all markers visible.
- **Ctrl/Cmd+B** wraps the selection in `**…**` (or inserts `****` with the cursor between when nothing is selected). **Ctrl/Cmd+I** does the same with `*…*`.
- A one-line grey hint below the editor, en and zh: `**bold**  *italic*  ~~strike~~  :red[color]  - list  - [ ] checkbox`, plus the six color names.

### Exiting
| Action | Result |
|---|---|
| Click outside the editor (blur) | Save |
| Ctrl/Cmd+Enter | Save |
| Esc | Cancel: throw away changes, show the rendered note |
- Saving with unchanged text does nothing (no network call, no scope dialog).
- If the card's item disappears or changes underneath during an edit (sync from another device, marked done), the edit is dropped without saving.

### Saving
- Saves go through the **same code paths as the Modify window**:
  - tasks: `TodayPage` `handleTaskSave`/`upsert` with the right scope and occurrence date
  - reminders: `ReminderPage` `upsert`

  Offline queueing and conflict handling therefore work unchanged.
- **Recurring tasks:** before saving, show the existing "This occurrence / Whole series" choice. Move that dialog out of `components/TaskDialog.tsx` into a reusable component (for example `components/RecurringScopeDialog.tsx`) used by both `TaskDialog` and the card. Canceling the dialog keeps the editor open with the text still in it.
- One-time tasks and reminders save directly.

## 4. Checkbox lists

- `- [ ] item` renders as a clickable checkbox with the item text (styled inline). This works on **all devices**, because it is a single tap and not editing.
- Ticking a checkbox **removes that whole line from the note source** (including its line break) and saves immediately.
- **Undo:** a toast "Item removed · Undo" (zh "已移除 · 撤销") shows for about 5 s, reusing the app's existing Snackbar. Undo restores the exact previous source and saves again.
- **Recurring tasks:** the first tick on a card asks "This occurrence / Whole series". The answer is reused for further ticks on **that card until the page is left or reloaded**. Undo uses the same scope.
- `- [x] item` (already checked, for example from pasted text) renders as plain text, exactly as typed.

## 5. Architecture

| Unit | Location | Responsibility |
|---|---|---|
| `noteMarkup.ts` | `frontend/src/app/noteMarkup.ts` | Pure helpers: `toPlainText(src)`, `removeChecklistLine(src, sourceOffset)`, `wrapSelection(src, start, end, marker)`, `NOTE_COLORS` map |
| `NoteMarkup` | `frontend/src/components/NoteMarkup.tsx` | Renders source in `mode="note"` or `mode="title"`. Uses `react-markdown` + `remark-gfm` + `remark-directive` + `remark-breaks`, with all unsupported constructs disabled so they render as plain text. Exposes source positions on rendered text for cursor mapping. |
| `InlineNoteEditor` | `frontend/src/components/InlineNoteEditor.tsx` | Grow-to-fit textarea, initial cursor offset, keyboard shortcuts, hint line, save/cancel callbacks |
| `EditableNote` | `frontend/src/components/EditableNote.tsx` | Switches between render and edit on a card. Handles double-click → offset, checkbox tick → remove + undo, desktop-only check |
| `RecurringScopeDialog` | `frontend/src/components/RecurringScopeDialog.tsx` | Extracted from `TaskDialog`. Reused by the card editor and checkbox ticks. |
| Backend strip | `backend/` (helper used by `notificationScheduler.js` and the email sender) | Strips markers from titles and notes before building push or email text |

New frontend dependencies: `react-markdown`, `remark-gfm`, `remark-directive`, `remark-breaks`. Expect roughly 40–50 KB gzipped added to the eagerly loaded Today page. It may go into its own Vite chunk if that's easy, but this is not required.

## 6. Error handling and edge cases

- An unknown color name, or text that merely contains a colon, renders exactly as typed.
- An unsafe link scheme (`javascript:`, `data:`) renders as plain text.
- An empty or whitespace-only note in edit mode saves as an empty string. The rendered card then shows no note area, as today.
- Ctrl/Cmd+Enter while the recurring dialog is open does nothing extra.
- A failed save follows the existing upsert/offline-queue behavior. No new error UI.

## 7. Testing

- `app/noteMarkup.behavior.test.ts`:
  - `toPlainText` for every marker type, nested markers, unknown directives and colons
  - `removeChecklistLine` (first, middle and last line, CRLF, no trailing newline)
  - `wrapSelection` with and without a selection
- `components/NoteMarkup.behavior.test.tsx`:
  - **plain existing notes render unchanged**: `- a`, `# a`, `1. a`, single newlines, `10:30`, `Note:abc`
  - each supported style renders
  - title mode ignores links and lists
  - `javascript:` links are not clickable
  - no raw HTML
- `components/EditableNote.behavior.test.tsx`:
  - double-click on text gives the right cursor offset past markers
  - double-click elsewhere puts the cursor at the end
  - empty note opens the editor
  - blur and Ctrl+Enter save, Esc cancels, no change means no save
  - Ctrl+B and Ctrl+I work
  - controls don't trigger edit mode
  - non-desktop shows no editor
  - checkbox tick removes the line, and Undo restores it
- `RecurringScopeDialog`:
  - `TaskDialog` still behaves the same (existing tests pass)
  - the card editor asks the scope for recurring tasks, and for the first checkbox tick only
- Backend: a strip helper test, plus a notification payload built from a styled title contains no markers.

## 8. Required project updates (per CLAUDE.md)

- Minor version bump (frontend and backend `package.json`; root `package.json` untouched).
- `RELEASENOTES.md` and `frontend/src/app/releaseNotes.ts` (en and zh).
- Help Center:
  - "How To Use": mention styling and double-click editing.
  - Quick Walkthroughs: "Style a note" and "Edit a note in place" (GIFs recorded later by the user).
  - Q&A: "How do I make text bold or colored?", "Why can't I double-click to edit on my phone?", "Where did my checklist item go?"
- `README.md` feature summary, `DEVLOG.md` technical entry.
- Proposed ADR `docs/adr/0008-note-markup-format.md`: markers stored inside plain-string notes, restricted Markdown + directives, no raw HTML.

## Out of scope

- Editing titles in place.
- In-place editing on phones and tablets.
- Headings, numbered lists, code, tables and images in notes.
- Week and Month note display or editing.
- Checked items being kept (crossed out) instead of removed.
