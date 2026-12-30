import type { useNoteEditor } from "./useNoteEditor";
import { InlineNoteEditor } from "./InlineNoteEditor";
import { NoteMarkup } from "./NoteMarkup";

export function EditableNote({ source, id, editor, paused, onToggleCheckbox }: {
  onToggleCheckbox?: (offset: number) => void;
  paused?: boolean;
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
    onSave={() => editor.save(false)}
  />;
}
