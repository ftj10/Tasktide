import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent, type PointerEvent, type ReactNode } from "react";
import { Box, Button, Card, IconButton, Typography, useMediaQuery, useTheme } from "@mui/material";
import CheckRounded from "@mui/icons-material/CheckRounded";
import ChevronRight from "@mui/icons-material/ChevronRight";
import ContentCopyRounded from "@mui/icons-material/ContentCopyRounded";
import Edit from "@mui/icons-material/Edit";
import EventIcon from "@mui/icons-material/Event";
import Flag from "@mui/icons-material/Flag";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { copyToClipboard, formatReminderForCopy } from "../app/clipboard";
import { toPlainText } from "../app/noteMarkup";
import { priorityName } from "../app/priorities";
import { NoteMarkup } from "../components/NoteMarkup";
import type { Reminder } from "../types";

const trayWidth = "min(264px, 100% - 52px)";

export function ReminderCard({ reminder, open, onOpen, onEdit, onDone, onNote, children }: {
  reminder: Reminder;
  open: boolean;
  onOpen: (open: boolean) => void;
  onEdit: () => void;
  onDone: () => void;
  onNote: (event: MouseEvent) => void;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const theme = useTheme();
  const desktop = useMediaQuery(theme.breakpoints.up("md"));
  const reduced = useMediaQuery("(prefers-reduced-motion: reduce)");
  const card = useRef<HTMLDivElement>(null);
  const arrow = useRef<HTMLButtonElement>(null);
  const tray = useRef<HTMLDivElement>(null);
  const [copies, setCopies] = useState(0);
  const [drag, setDrag] = useState<number>();
  const gesture = useRef<{ id: number; x: number; y: number; width: number; sliding: boolean }>(undefined);
  const suppress = useRef(false);
  const openedAt = useRef(0);

  useEffect(() => {
    if (!copies) return;
    const timer = window.setTimeout(() => setCopies(0), 1500);
    return () => window.clearTimeout(timer);
  }, [copies]);

  async function copy() {
    try {
      await copyToClipboard(formatReminderForCopy(reminder));
      setCopies(count => count + 1);
    } catch {
      setCopies(0);
    }
  }

  function cancel() {
    gesture.current = undefined;
    setDrag(undefined);
  }

  useEffect(() => {
    if (desktop) return;
    function secondFinger(event: globalThis.PointerEvent) {
      if (gesture.current && event.pointerId !== gesture.current.id) cancel();
    }
    document.addEventListener("pointerdown", secondFinger, true);
    return () => document.removeEventListener("pointerdown", secondFinger, true);
  }, [desktop]);

  useEffect(() => {
    if (!open) return;
    const press = desktop ? "click" : "pointerdown";
    function outside(event: Event) {
      if (!card.current?.contains(event.target as Node)) onOpen(false);
    }
    document.addEventListener(press, outside, true);
    return () => document.removeEventListener(press, outside, true);
  }, [desktop, open, onOpen]);

  useLayoutEffect(() => {
    if (open) openedAt.current = performance.now();
  }, [open]);

  function start(event: PointerEvent) {
    if (event.isPrimary === false) return;
    suppress.current = false;
    if (desktop || !["touch", "pen"].includes(event.pointerType) ||
      event.clientX < 24 || (!open && event.clientX > window.innerWidth - 24) ||
      (event.target as Element).closest("textarea")) return;
    gesture.current = { id: event.pointerId, x: event.clientX, y: event.clientY,
      width: tray.current!.offsetWidth, sliding: false };
  }

  function move(event: PointerEvent) {
    const g = gesture.current;
    if (!g || g.id !== event.pointerId) return;
    const dx = event.clientX - g.x;
    if (!g.sliding) {
      const dy = event.clientY - g.y;
      if (open) {
        if (Math.hypot(dx, dy) < 10) return;
      } else {
        if (Math.max(Math.abs(dx), Math.abs(dy)) < 10) return;
        if (Math.abs(dy) > Math.abs(dx)) return cancel();
      }
      g.sliding = suppress.current = true;
      event.currentTarget.setPointerCapture?.(g.id);
    }
    setDrag(Math.max(0, Math.min(g.width, (open ? g.width : 0) + dx)));
  }

  function finish(event: PointerEvent) {
    const g = gesture.current;
    if (!g || g.id !== event.pointerId) return;
    const dx = event.clientX - g.x;
    if (g.sliding) {
      if (open) {
        const vertical = Math.abs(event.clientY - g.y);
        if (dx < vertical && (dx <= -24 || vertical >= 24)) onOpen(false);
      } else {
        onOpen(dx >= 24);
      }
    }
    cancel();
  }

  function blockSlideClick(event: MouseEvent) {
    if (!suppress.current) return;
    event.preventDefault();
    event.stopPropagation();
  }

  function blockSecondTap(event: MouseEvent) {
    if (desktop || performance.now() - openedAt.current > 400) return;
    event.preventDefault();
    event.stopPropagation();
  }

  const actionContent = (icon: ReactNode, label: ReactNode) => desktop ? <>{icon}{label}</> : (
    <Box component="span" sx={{ position: "sticky", top: "64px", bottom: "calc(64px + min(env(safe-area-inset-bottom), 12px))",
      display: "flex", flexDirection: "column", alignItems: "center", gap: 0.5, maxWidth: "100%" }}>
      {icon}{label}
    </Box>
  );
  const quiet = { bgcolor: "sky", color: "text.primary", "&:hover": { bgcolor: "sky" } };
  const actions = [
    <Button key="done" variant="contained" disableElevation color="success" sx={{ ml: desktop ? 1 : 0 }} onClick={onDone}>{actionContent(<CheckRounded />, t("common.done"))}</Button>,
    <Button key="plan" sx={quiet} onClick={() => navigate("/", { state: { textChanges: formatReminderForCopy(reminder) } })}>
      {actionContent(<EventIcon />, t("textChanges.addToPlan"))}
    </Button>,
    <Button key="copy" sx={quiet} aria-label={t("reminder.copy")} data-testid="reminder-copy-button" onClick={copy}>
      {actionContent(copies ? <CheckRounded color="success" /> : <ContentCopyRounded />,
        <span aria-live="polite">{t(copies ? "reminder.copied" : "reminder.copyLabel")}</span>)}
    </Button>,
    <Button key="edit" sx={quiet} onClick={onEdit}>{actionContent(<Edit />, t("common.edit"))}</Button>,
  ];
  const offset = drag !== undefined && !reduced ? drag + "px" : open ? trayWidth : "0px";
  const showTray = open || drag !== undefined;

  return (
    <Card ref={card}
      onPointerDown={start} onPointerMove={move} onPointerUp={finish}
      onPointerCancel={cancel} onLostPointerCapture={event => {
        if (event.target === event.currentTarget || !event.currentTarget.hasPointerCapture?.(event.pointerId)) cancel();
      }}
      onClickCapture={blockSlideClick} onDoubleClickCapture={blockSlideClick}
      onKeyDownCapture={() => { suppress.current = false; }}
      onKeyDown={event => {
        if (open && event.key === "Escape") {
          onOpen(false);
          arrow.current?.focus();
        }
      }}
      sx={{ mb: 1.5, display: "grid", alignItems: "center", minHeight: 60,
        touchAction: desktop ? "auto" : open ? "pinch-zoom" : "pan-y pinch-zoom", overflow: desktop ? "hidden" : "clip", bgcolor: "background.paper",
        gridTemplateColumns: desktop ? "minmax(0, 1fr) fit-content(65%) 52px" : "minmax(0, 1fr)" }}>
      <Box style={{ transform: desktop ? "none" : `translateX(${offset})` }}
        sx={{ display: desktop ? "contents" : "flex", alignItems: children ? "flex-start" : "center", boxShadow: open || drag ? 3 : 0,
          gridArea: "1 / 1", alignSelf: "stretch", flex: 1, minWidth: 0, zIndex: 1, bgcolor: "background.paper",
          transition: desktop || reduced || drag !== undefined ? "none" : "transform 200ms ease-out" }}>
        <IconButton ref={arrow} id={`reminder-actions-${reminder.id}`} aria-label={t("reminder.actions", { title: toPlainText(reminder.title) })} aria-expanded={open}
          onClick={event => { event.currentTarget.focus(); onOpen(!open); }}
          sx={{ gridArea: "1 / 3", flexShrink: 0, width: 44, height: 44, m: 0.5, transform: open !== desktop ? "rotate(180deg)" : "none" }}>
          <ChevronRight />
        </IconButton>
        <Box onDoubleClick={onNote} sx={{ gridArea: "1 / 1", flex: 1, minWidth: 0, py: 1.5, pr: 1.5, pl: desktop ? 1.5 : 0.5, overflowWrap: "anywhere" }}>
          <Box sx={{ display: "flex", alignItems: "flex-start", gap: 1 }}>
            <Typography component="h2" variant="h6" fontWeight={700} sx={{ minWidth: 0, fontSize: { xs: "1rem", sm: "1.2rem" } }}>
              <NoteMarkup source={reminder.title} mode="title" />
            </Typography>
            {(reminder.emergency === 1 || reminder.emergency === 2) &&
              <Flag role="img" onDoubleClick={event => event.stopPropagation()} titleAccess={t("priority.label", { value: priorityName(t, reminder.emergency) })}
                sx={{ flexShrink: 0, mt: 0.5, fontSize: 20, color: reminder.emergency === 1 ? theme.palette.flag : theme.palette.urgency[2].line }} />}
          </Box>
          {children}
        </Box>
      </Box>
      <Box ref={tray} onClickCapture={blockSecondTap} aria-hidden={!open} {...(!open && { inert: "" as unknown as boolean })}
        sx={{ gridArea: desktop ? "1 / 2" : "1 / 1", display: desktop && !open ? "none" : "flex",
          visibility: desktop ? undefined : showTray ? "visible" : "hidden",
          transition: desktop ? undefined : reduced || showTray ? "none" : "visibility 0ms linear 200ms",
          flexWrap: "wrap", minWidth: 0, width: desktop ? "auto" : trayWidth, alignSelf: desktop ? "center" : "stretch", gap: desktop ? { xs: 0.5, lg: 1 } : 0, justifyContent: "flex-end",
          "& button": { flexDirection: desktop ? "row" : "column", gap: 0.5, flex: desktop ? "0 1 auto" : "1 1 3.4rem",
            minWidth: 44, minHeight: 44, borderRadius: desktop ? 6 : 0, px: desktop ? { xs: 1, lg: 2 } : 0.25, fontSize: "0.8125rem", lineHeight: 1.25,
            overflowWrap: "anywhere", whiteSpace: "normal" } }}>
        {desktop ? actions.reverse() : actions}
      </Box>
    </Card>
  );
}
