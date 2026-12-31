---
status: accepted
---

# A `> ` line under a text is a folded explanation

In a Note, one or more lines that start with `> ` directly under a line with text are the Explanation of that line. They are shown folded, with an arrow on the line above. ADR 0008 only allows new markers that cannot change how existing text looks. This one can: a quoted email in an old Note is now folded. We accept that, because `>` is the known sign for quoted text, the arrow shows that there is more, and the stored text does not change.

## Considered Options

- **A new directive such as `:::why`:** rejected. It could not change old Notes, but nobody remembers it or types it on a phone.
- **A new field for explanations:** rejected. It needs a change to the database, and old versions of the app would not show it.
- **Open at first, with a way to fold:** rejected. The Note would stay as long as before.
- **Remembering what is open:** rejected for now. It would need a place to store it for every line.

## Consequences

- The rule is narrow: a sign and a space, directly under a line with text. `>50 people`, a `> ` line at the beginning or after an empty line, and titles look as before. A lone `>` after such a line belongs to the Explanation, as an empty line.
- Text that was not typed in TaskTide can be folded too: calendar files, a syllabus, or an answer of an AI. The review of changes with AI therefore hides nothing.
- Copies and calendar files carry the text as typed.
- Ticking off a checkbox line removes its Explanation with it. Undo brings both back.
- On a touch screen the whole line opens it. With a mouse only the arrow does, because a double click on the text edits the Note.
