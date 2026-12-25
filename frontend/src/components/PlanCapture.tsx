import { useEffect, useRef, useState } from "react";
import { alpha } from "@mui/material/styles";
import { Box, Button, InputBase } from "@mui/material";
import { useTranslation } from "react-i18next";
import { isYmd } from "../app/date";
import { dateChoices, type PlanTarget } from "../app/plan";

const fieldStyle = { minHeight: 44, minWidth: 0, maxWidth: "100%", boxSizing: "border-box", bgcolor: "background.paper", color: "text.primary", border: 1, borderColor: "divider", borderRadius: 1, px: 1.5, fontSize: 16 } as const;

export function CaptureField({ label, text, change, add, close, autoFocus, placeholder }: {
  label: string; text: string; change: (text: string) => void; add: (title: string) => boolean;
  close?: (escape: boolean) => void; autoFocus?: boolean; placeholder?: string;
}) {
  const { t } = useTranslation();
  const input = useRef<HTMLInputElement>(null);
  const pressed = useRef(false);
  const pendingClose = useRef<(() => void) | undefined>(undefined);
  const sectionField = Boolean(close);
  useEffect(() => {
    if (!sectionField) return;
    let timer: number;
    function press() { pressed.current = true; }
    function release() {
      pressed.current = false;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        pendingClose.current?.();
        pendingClose.current = undefined;
      }, 0);
    }
    window.addEventListener("mousedown", press, true);
    window.addEventListener("mouseup", release, true);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("mousedown", press, true);
      window.removeEventListener("mouseup", release, true);
    };
  }, [sectionField]);
  function submit() {
    const field = input.current;
    const title = field?.value.trim();
    if (!field || !title || !add(title)) return;
    field.value = "";
    change("");
    field.focus();
  }
  return <Box sx={{ display: "flex", alignItems: "center", gap: 1 }} onBlur={event => {
    if (!close || text.trim() || event.currentTarget.contains(event.relatedTarget)) return;
    if (pressed.current) {
      const container = event.currentTarget;
      pendingClose.current = () => {
        if (!container.contains(document.activeElement)) close(false);
      };
    } else close(false);
  }}>
    <InputBase autoFocus={autoFocus} inputRef={input} value={text} placeholder={placeholder ?? label} inputProps={{ "aria-label": label }}
      sx={{ ...fieldStyle, flex: 1 }}
      onChange={event => change(event.target.value)} onPaste={event => {
        const pasted = event.clipboardData.getData("text");
        if (!/[\r\n]/.test(pasted) || !input.current) return;
        event.preventDefault();
        const field = input.current;
        const insert = pasted.replace(/\r\n|\r|\n/g, " ");
        const start = field.selectionStart ?? 0;
        field.value = field.value.slice(0, start) + insert + field.value.slice(field.selectionEnd ?? start);
        field.setSelectionRange(start + insert.length, start + insert.length);
        change(field.value);
      }} onKeyDown={event => {
        if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
        if (event.key === "Escape") close?.(true);
        if (event.key === "Enter") { event.preventDefault(); if (!event.repeat) submit(); }
      }}/>
    {text.trim() && <Button sx={{ minHeight: 44 }} onMouseDown={e => e.preventDefault()} onClick={submit}>{t("common.add")}</Button>}
  </Box>;
}

export function PlanCapture({ add, onBusyChange }: { onBusyChange?: (busy: boolean) => void; add: (title: string, target: PlanTarget) => void }) {
  const { t } = useTranslation();
  const [text, setText] = useState("");
  const [choice, setChoice] = useState<typeof dateChoices[number]>();
  const [date, setDate] = useState("");
  const busy = !!text || choice === "pick";
  useEffect(() => { onBusyChange?.(busy); }, [busy, onBusyChange]);
  const picker = useRef<HTMLInputElement>(null);
  return <Box id="plan-capture" sx={{ mt: 1.5 }}>
    <CaptureField label={t("plan.capture")} placeholder={t("plan.captureHint")} text={text} change={setText} add={title => {
      if (choice === "pick" && !isYmd(date)) { picker.current?.focus(); return false; }
      add(title, choice === "pick" ? { date } : choice ?? "NEXT");
      return true;
    }}/>
    <Box role="group" aria-label={t("plan.dates")} sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", mt: 1, rowGap: 1, columnGap: 0.5 }}>
      {dateChoices.map(key => <Button key={key} aria-pressed={choice === key} onClick={() => setChoice(choice === key ? undefined : key)}
        variant="outlined" sx={{ minHeight: 44, minWidth: 0, px: 1, py: 0, borderRadius: 6, textTransform: "none", fontSize: "0.85rem",
          color: choice === key ? "primary.main" : "text.primary", borderColor: choice === key ? "primary.main" : "divider",
          bgcolor: theme => choice === key ? alpha(theme.palette.primary.main, 0.08) : theme.palette.background.paper }}>
        {choice === key && <span aria-hidden="true">✓&nbsp;</span>}{t("plan." + key)}</Button>)}
      {choice === "pick" && <InputBase inputRef={picker} inputProps={{ "aria-label": t("plan.pick") }} type="date" value={date} onChange={e => setDate(e.target.value)}
        sx={fieldStyle}/>}
    </Box>
  </Box>;
}
