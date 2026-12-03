---
status: accepted
---

# Note Markup is stored as restricted Markdown + directives inside plain-string Notes

Notes (`Task.description`, `Reminder.content`) and titles stay plain strings. Styling is written as visible markers inside the string and rendered on the client with `react-markdown` + `remark-gfm` + `remark-directive`, one line at a time. Only a fixed subset is enabled: `**bold**`, `*italic*`, `~~strike~~`, `:red[text]` with six named colors, plus links, `- ` bullets and `- [ ]` checkboxes in Notes. Everything else, raw HTML included, renders exactly as typed. We chose this because it needs no schema migration, leaves existing notes visually unchanged, keeps the source human-readable for Jupyter-style in-place editing (markers visible while editing), and can't inject markup.

## Considered Options

- **Sanitized HTML in the string:** rejected. It is painful to type by hand, a sanitizer bug becomes an XSS, and it is unreadable in the raw editor.
- **WYSIWYG editor (Tiptap or Lexical) storing JSON or HTML:** rejected. It hides the markers, which contradicts the required edit-the-source behavior, needs a migration, and adds a heavy editor.
- **Full Markdown:** rejected. Headings, numbered lists and single-newline merging would silently change how existing plain notes look.
- **A custom marker syntax:** rejected in favor of an existing, documented syntax and maintained parsers.

## Consequences

- No database migration. Old clients and the backend see an ordinary string.
- The raw markers travel wherever the string goes unchanged: the copy button and ICS export intentionally carry them. The backend strips markers only where it builds user-facing text (task push notifications).
- Checkboxes have no "checked" state. Ticking one deletes the line, with a client-side Undo.
- Changing the syntax later means migrating every stored Note and title, so new constructs should only be enabled when they can't change how existing text renders.
