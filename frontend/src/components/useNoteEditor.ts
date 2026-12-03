import { useEffect, useState, type MouseEvent } from "react";
import { useTranslation } from "react-i18next";
import { copyToClipboard } from "../app/clipboard";
import type { ShowToast } from "../app/toast";

export function useNoteEditor(unavailable: (id: string) => boolean, showToast?: ShowToast, onLost?: () => void) {
  const { t } = useTranslation();
  const [edit, setEdit] = useState<{ id: string; original: string; text: string; offset: number }>();
  const lost = edit && unavailable(edit.id);
  useEffect(() => {
    if (!edit || !lost) return;
    setEdit(undefined);
    onLost?.();
    showToast?.(t("note.changedElsewhere"), "warning", {
      copyFallbackText: edit.text,
      actionLabel: t("note.copyDraft"), onAction: () => copyToClipboard(edit.text),
    });
  }, [edit, lost, onLost, showToast, t]);

  function open(event: MouseEvent, id: string, source: string) {
    if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    if ((event.target as Element).closest("button, a, input, textarea, label, [role=checkbox], .MuiChip-root")) return;
    let offset = source.length;
    const note = (event.target as Element).closest("[data-note-source]");
    if (note) {
      const position = document.caretPositionFromPoint?.(event.clientX, event.clientY);
      const range = position ? null : document.caretRangeFromPoint?.(event.clientX, event.clientY);
      const node = position?.offsetNode ?? range?.startContainer;
      const start = node?.parentElement?.closest<HTMLElement>("[data-src-start]");
      if (node?.nodeType === Node.TEXT_NODE && start && note.contains(start)) {
        offset = Number(start.dataset.srcStart) + (position?.offset ?? range?.startOffset ?? 0);
      }
    }
    setEdit({ id, original: source, text: source, offset: source.slice(0, offset).replace(/\r\n/g, "\n").length });
  }
  return { edit, setEdit, open };
}

