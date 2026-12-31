import { useCallback, useEffect, useRef, useState, type MouseEvent } from "react";
import { useTranslation } from "react-i18next";
import { copyToClipboard } from "../app/clipboard";
import type { ShowToast } from "../app/toast";

type Draft = {
  id: string;
  original: string;
  text: string;
  offset: number;
  save: (text: string, leaving: boolean) => void;
};

export function useNoteEditor(unavailable: (id: string) => boolean, showToast?: ShowToast, onClose?: () => void, pageKey?: string) {
  const { t } = useTranslation();
  const [edit, renderEdit] = useState<Draft>();
  const active = useRef<Draft | undefined>(undefined);

  function setEdit(next: Draft | undefined) {
    active.current = next;
    renderEdit(next);
    if (!next) onClose?.();
  }

  function lost() {
    const draft = active.current;
    if (!draft) return;
    setEdit(undefined);
    showToast?.(t("note.changedElsewhere"), "warning", {
      copyFallbackText: draft.text,
      actionLabel: t("note.copyDraft"), onAction: () => copyToClipboard(draft.text),
    });
  }

  const save = useCallback((leaving: boolean) => {
    const draft = active.current;
    if (!draft) return;
    const text = draft.text.trim() ? draft.text : "";
    if (draft.text !== draft.original && text !== draft.original) draft.save(text, leaving);
    else {
      active.current = undefined;
      renderEdit(undefined);
    }
  }, []);

  useEffect(() => {
    const leave = () => save(true);
    window.addEventListener("pagehide", leave);
    return () => {
      window.removeEventListener("pagehide", leave);
      leave();
    };
  }, [pageKey, save]);

  useEffect(() => {
    if (edit && unavailable(edit.id)) lost();
  });

  function open(event: MouseEvent, id: string, source: string, save: Draft["save"]) {
    if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    if ((event.target as Element).closest("button, a, input, textarea, label, [role=checkbox], .MuiChip-root")) return;
    let offset = source.length;
    const note = (event.target as Element).closest("[data-note-source]");
    if (note) {
      const position = document.caretPositionFromPoint?.(event.clientX, event.clientY);
      const range = position ? null : document.caretRangeFromPoint?.(event.clientX, event.clientY);
      const node = position?.offsetNode ?? range?.startContainer;
      const caretOffset = position?.offset ?? range?.startOffset ?? 0;
      const start = node?.parentElement?.closest<HTMLElement>("[data-src-start]");
      if (node?.nodeType === Node.TEXT_NODE && start && note.contains(start)) {
        offset = Number(start.dataset.srcStart) + caretOffset;
      } else if (node instanceof Element) {
        const line = node.closest(".note-explained-line");
        if (line && note.contains(line)) {
          const before = document.createRange();
          before.selectNodeContents(line);
          before.setEnd(node, caretOffset);
          for (const piece of line.querySelectorAll<HTMLElement>("[data-src-start]")) {
            if (before.comparePoint(piece, piece.childNodes.length) > 0) break;
            offset = Number(piece.dataset.srcStart) + (piece.textContent?.length ?? 0);
          }
        }
      }
    }
    setEdit({ id, save, original: source, text: source, offset: source.slice(0, offset).replace(/\r\n/g, "\n").length });
  }
  return { edit, setEdit, open, lost, save };
}
