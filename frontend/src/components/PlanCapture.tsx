import { type ReactNode, useContext, useEffect, useRef, useState } from "react";
import AddIcon from "@mui/icons-material/Add";
import { Box, Button, IconButton, InputBase, darken, useTheme } from "@mui/material";
import { useTranslation } from "react-i18next";
import { LookContext } from "../app/lookContext";
import { isYmd } from "../app/date";
import { dateChoices, type PlanTarget } from "../app/plan";

const fieldStyle = { minHeight: 44, minWidth: 0, maxWidth: "100%", boxSizing: "border-box", bgcolor: "field", color: "text.primary", border: 1, borderColor: "ring", borderRadius: 1, px: 1.5, fontSize: "1rem" } as const;

export function CaptureField({ label, text, change, add, close, autoFocus, placeholder, inputId, permanent, buttonLabel, onEmpty }: {
  buttonLabel?: string; onEmpty?: () => void;
  permanent?: boolean;
  inputId?: string; label: string; text: string; change: (text: string) => void; add: (title: string) => boolean;
  close?: (escape: boolean) => void; autoFocus?: boolean; placeholder?: string;
}) {
  const { t } = useTranslation();
  const { palette } = useTheme();
  const input = useRef<HTMLInputElement>(null);
  const composing = useRef(false);
  const submittedComposition = useRef<Set<string> | undefined>(undefined);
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
    if (!field) return;
    const uncommitted = permanent && composing.current ? field.value : undefined;
    let late = false;
    if (uncommitted !== undefined) {
      field.blur();
      late = composing.current;
      composing.current = false;
    }
    const title = field.value.trim();
    if (!title) { if (permanent) field.focus(); return; }
    if (!add(title)) return;
    if (uncommitted !== undefined && late) {
      const submitted = submittedComposition.current = new Set([uncommitted, field.value]);
      window.setTimeout(() => {
        if (submittedComposition.current === submitted) submittedComposition.current = undefined;
      }, 500);
    }
    field.value = "";
    change("");
    field.focus();
  }
  return <Box sx={{ display: "flex", alignItems: "center", gap: 1, ...(permanent && {
    bgcolor: "field", borderRadius: "20px", minHeight: 60, p: "6px 6px 6px 18px", boxShadow: palette.picture.shadow,
    "&:focus-within": { outline: "3px solid", outlineColor: "primary.main", outlineOffset: -3 },
  }) }} onMouseDown={permanent ? event => {
    if (event.target === event.currentTarget) event.preventDefault();
  } : undefined} onClick={permanent ? event => {
    if (event.target === event.currentTarget) input.current?.focus();
  } : undefined} onBlur={event => {
    if (!close || text.trim() || event.currentTarget.contains(event.relatedTarget)) return;
    if (pressed.current) {
      const container = event.currentTarget;
      pendingClose.current = () => {
        if (!container.contains(document.activeElement)) close(false);
      };
    } else close(false);
  }}>
    <InputBase autoFocus={autoFocus} inputRef={input} value={text} placeholder={placeholder ?? label} inputProps={{ "aria-label": label, id: inputId }}
      sx={{ ...fieldStyle, flex: 1, ...(permanent && { border: 0, px: 0, minHeight: 48, fontSize: "1.125rem",
        "& input": { fontSize: "inherit" }, "& input::placeholder": { color: "text.secondary", opacity: 1 } }) }}
      onCompositionStart={() => {
        submittedComposition.current = undefined;
        composing.current = true;
      }} onCompositionEnd={event => {
        composing.current = false;
        submittedComposition.current?.add(event.data);
        if (submittedComposition.current && input.current) {
          submittedComposition.current.add(input.current.value);
          input.current.value = "";
        }
      }} onChange={event => {
        const { value } = event.target;
        const native = event.nativeEvent as InputEvent;
        if (submittedComposition.current && (submittedComposition.current.has(value) ||
          native.isComposing || native.inputType?.includes("Composition"))) {
          event.target.value = "";
          return;
        }
        submittedComposition.current = undefined;
        change(value);
      }} onPaste={event => {
        submittedComposition.current = undefined;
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
        if ((permanent && composing.current) || event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
        if (event.key.length === 1) submittedComposition.current = undefined;
        if (event.key === "Escape") close?.(true);
        if (event.key === "Enter") { event.preventDefault(); if (!event.repeat) submit(); }
      }}/>
    {permanent ? <IconButton aria-label={buttonLabel ?? t("plan.captureHint")} onMouseDown={e => e.preventDefault()}
      onClick={() => onEmpty && !input.current?.value.trim() ? onEmpty() : submit()}
      sx={{ width: 48, height: 48, bgcolor: "add.main", color: "add.contrastText", "&:hover": { bgcolor: "add.main" } }}><AddIcon/></IconButton> :
      text.trim() && <Button sx={{ minHeight: 44 }} onMouseDown={e => e.preventDefault()} onClick={submit}>{t("common.add")}</Button>}
  </Box>;
}

export type CaptureDraft = { text: string; choice?: typeof dateChoices[number]; date: string };

export function PlanCapture({ add, onBusyChange, id = "plan-capture", label, placeholder, draft, permanent, menuOpen, inline, children }: {
  menuOpen?: boolean; inline?: boolean;
  permanent?: boolean; children?: ReactNode;
  onBusyChange?: (busy: boolean) => void; add: (title: string, target: PlanTarget) => boolean;
  id?: string; label?: string; placeholder?: string; draft?: { value: CaptureDraft; change: (value: CaptureDraft) => void };
}) {
  const { t } = useTranslation();
  const { palette } = useTheme();
  const chipHover = palette.mode === "dark" ? palette.inset : darken(palette.panel, 0.08);
  const [own, setOwn] = useState<CaptureDraft>({ text: "", date: "" });
  const { value, change } = draft ?? { value: own, change: setOwn };
  const { text, choice, date } = value;
  const { planView } = useContext(LookContext);
  const clean = permanent && planView === "clean";
  const [focused, setFocused] = useState(false);
  const panelOpen = !clean || focused || !!text || menuOpen || inline;
  const container = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!panelOpen && (choice || date)) change({ text: "", date: "" });
  }, [panelOpen, choice, date, change]);
  useEffect(() => {
    if (!clean || !focused || choice !== "pick" || menuOpen) return;
    function leave(event: Event) {
      if (!container.current?.contains(event.target as Node) && !container.current?.contains(document.activeElement)) setFocused(false);
    }
    document.addEventListener("click", leave, true);
    document.addEventListener("focusin", leave, true);
    return () => {
      document.removeEventListener("click", leave, true);
      document.removeEventListener("focusin", leave, true);
    };
  }, [clean, focused, choice, menuOpen]);
  const busy = focused || !!text || choice === "pick";
  useEffect(() => { onBusyChange?.(busy); }, [busy, onBusyChange]);
  const picker = useRef<HTMLInputElement>(null);
  const floating = clean && panelOpen && !inline;
  return <Box id={id} ref={container} sx={{ mt: permanent ? 0 : 1.5, ...(clean && { position: "relative" }),
    ...(floating && { "&::after": { content: '""', position: "absolute", insetInline: 0, top: "100%", height: "6px", zIndex: 1 } }) }}
    onMouseDown={clean ? event => {
      if (!(event.target instanceof HTMLInputElement)) event.preventDefault();
    } : undefined}
    onFocus={permanent ? () => setFocused(true) : undefined}
    onBlur={permanent ? event => {
      if (event.currentTarget.contains(event.relatedTarget)) return;
      if (event.target === document.activeElement) return;
      if (clean && event.target === picker.current && !event.relatedTarget) return;
      setFocused(false);
    } : undefined}
    onKeyDown={clean ? event => {
      if (event.key !== "Escape" || text || event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
      event.preventDefault();
      if (event.target instanceof HTMLElement) event.target.blur();
      setFocused(false);
    } : undefined}>
    <CaptureField permanent={permanent} inputId={id + "-input"} label={label ?? t("plan.capture")} placeholder={placeholder ?? t("plan.captureHint")} text={text} change={text => change({ ...value, text })} add={title => {
      if (choice === "pick" && !isYmd(date)) { picker.current?.focus(); return false; }
      return add(title, choice === "pick" ? { date } : choice ?? "NEXT");
    }}/>
    {panelOpen && <Box role="group" aria-label={t("plan.dates")} sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", mt: permanent ? 1.5 : 1, gap: "6px",
      ...(floating && { position: "absolute", insetInline: 0, top: "100%", zIndex: 1, mt: "6px", p: 1.5,
        bgcolor: "field", borderRadius: "20px", boxShadow: palette.picture.shadow }) }}>
      {dateChoices.map(key => <Button key={key} aria-pressed={choice === key}
        onClick={() => {
          if (clean) document.getElementById(id + "-input")?.focus();
          change({ ...value, choice: choice === key ? undefined : key });
        }}
        variant={permanent ? "text" : "outlined"} sx={{ minHeight: 44, minWidth: 44, px: permanent ? { xs: "10px", md: 2 } : 1, py: 0,
          borderRadius: permanent ? "16px" : 6, textTransform: "none", fontSize: { xs: "0.875rem", md: "0.9375rem" }, fontWeight: 600,
          color: choice === key ? "primary.contrastText" : "text.primary", borderColor: "ring",
          bgcolor: choice === key ? "primary.main" : permanent ? "panel" : "field",
          "@media (hover: hover)": { "&:hover": { bgcolor: choice === key ? "primary.dark" : chipHover } } }}>
        {!permanent && choice === key && <span aria-hidden="true">✓&nbsp;</span>}{t("plan." + key)}</Button>)}
      {choice === "pick" && <InputBase inputRef={picker} inputProps={{ "aria-label": t("plan.pick") }} type="date" value={date} onChange={e => change({ ...value, date: e.target.value })}
        sx={fieldStyle}/>}
      {children}
    </Box>}
  </Box>;
}
