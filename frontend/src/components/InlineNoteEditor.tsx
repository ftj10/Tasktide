import { useTheme } from "@mui/material/styles";
import { useEffect, useLayoutEffect, useRef } from "react";
import { wrapSelection } from "../app/noteMarkup";
import { useTranslation } from "react-i18next";

export function InlineNoteEditor({ value, offset, onChange, onSave, onCancel, paused }: {
  value: string;
  offset: number;
  paused?: boolean;
  onChange: (text: string) => void;
  onSave: () => void;
  onCancel: () => void;
}) {
  const { palette } = useTheme();
  const input = useRef<HTMLTextAreaElement>(null);
  const selection = useRef<{ selectionStart: number; selectionEnd: number } | undefined>(undefined);
  const ended = useRef(false);
  useEffect(() => {
    if (paused) ended.current = true;
    else if (ended.current) {
      ended.current = false;
      input.current?.focus({ preventScroll: true });
    }
  }, [paused]);
  function save() {
    if (ended.current) return;
    ended.current = true;
    try {
      onSave();
    } catch (error) {
      ended.current = false;
      if (!(error instanceof DOMException && error.name === "QuotaExceededError")) throw error;
    }
  }
  const { t } = useTranslation();
  useLayoutEffect(() => {
    const field = input.current!;
    if (selection.current) {
      field.setSelectionRange(selection.current.selectionStart, selection.current.selectionEnd);
      selection.current = undefined;
    }
    function fit() {
      field.style.height = "auto";
      field.style.height = field.scrollHeight + "px";
    }
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [value]);
  useLayoutEffect(() => {
    const field = input.current!;
    field.focus({ preventScroll: true });
    field.setSelectionRange(offset, offset);
  }, [offset]);
  return <>
    <textarea ref={input} aria-label={t("note.label")} rows={1}
      style={{ display: "block", width: "100%", boxSizing: "border-box", border: 0, color: palette.text.primary, backgroundColor: palette.field, font: "inherit", resize: "none", overflow: "hidden" }}
      onBlur={event => {
        if (document.activeElement !== event.currentTarget) save();
      }} onKeyDown={event => {
        if (paused || event.nativeEvent.isComposing) return;
        if (event.key === "Escape") {
          event.preventDefault();
          ended.current = true;
          onCancel();
        }
        const key = event.key.toLowerCase();
        if ((event.ctrlKey || event.metaKey) && (key === "b" || key === "i")) {
          event.preventDefault();
          const field = event.currentTarget;
          const wrapped = wrapSelection(field.value, field.selectionStart, field.selectionEnd, key === "b" ? "**" : "*");
          selection.current = wrapped;
          onChange(wrapped.text);
        }
        if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
          event.preventDefault();
          save();
        }
      }}
      value={value} onChange={event => onChange(event.target.value)} />
    <small style={{ fontSize: "0.75rem", color: palette.text.secondary }}>{t("note.hint")}</small>
  </>;
}
