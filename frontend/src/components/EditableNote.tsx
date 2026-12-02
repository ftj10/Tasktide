import type { useNoteEditor } from "./useNoteEditor";
import { InlineNoteEditor } from "./InlineNoteEditor";
import { NoteMarkup } from "./NoteMarkup";

export function EditableNote({ source, id, editor, onSave, paused, onToggleCheckbox }: {
  onToggleCheckbox?: (offset: number) => void;
  paused?: boolean;
  onSave: (text: string) => void;
  source: string;
  id: string;
  editor: ReturnType<typeof useNoteEditor>;
}) {
  const { edit, setEdit } = editor;
  if (edit?.id !== id) {
    return <div data-note-source>
      <NoteMarkup onToggleCheckbox={onToggleCheckbox} source={source} mode="note" />
    </div>;
  }
  return <InlineNoteEditor
    paused={paused}
    value={edit.text}
    offset={edit.offset}
    onChange={text => setEdit({ ...edit, text })}
    onCancel={() => setEdit(undefined)}
    onSave={() => {
      const text = edit.text.trim() ? edit.text : "";
      if (edit.text === edit.original || text === edit.original) setEdit(undefined);
      else onSave(text);
    }}
  />;
}
