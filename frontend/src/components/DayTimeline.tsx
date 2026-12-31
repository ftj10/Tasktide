import { useEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { Box, ButtonBase, Popover, Typography, useTheme } from "@mui/material";
import { useTranslation } from "react-i18next";
import dayjs from "dayjs";
import FullCalendar from "@fullcalendar/react";
import timeGridPlugin from "@fullcalendar/timegrid";
import zhCn from "@fullcalendar/core/locales/zh-cn";
import { buildCalendarEvents, cardId, type DayTask } from "../app/calendarEvents";
import { formatTaskTime, ymd } from "../app/date";
import { missedTaskOutline } from "../app/priorities";
import type { Task } from "../types";

const plugins = [timeGridPlugin];
const clock = /^([01]?\d|2[0-3]):[0-5]\d$/;

function orderByTime(box: HTMLElement) {
  const blocks = [...box.querySelectorAll<HTMLElement>("[data-start]")];
  const sorted = [...blocks].sort((a, b) => a.dataset.start!.localeCompare(b.dataset.start!));
  if (sorted.every((block, index) => block === blocks[index])) return;
  const focused = document.activeElement;
  for (const block of sorted) {
    const harness = block.closest(".fc-timegrid-event-harness");
    harness?.parentElement?.append(harness);
  }
  if (focused instanceof HTMLElement && box.contains(focused)) focused.focus({ preventScroll: true });
}

export default function DayTimeline({ day, today, tasks, timed, checkbox, row, details, editNote }: {
  day: string; today: string; tasks: Task[]; timed: DayTask[];
  checkbox: (task: DayTask, inset: boolean) => ReactNode;
  row: (task: DayTask) => ReactNode;
  details: (task: DayTask) => ReactNode;
  editNote: (event: MouseEvent, task: DayTask) => void;
}) {
  const theme = useTheme();
  const { palette } = theme;
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage;
  const [popup, setPopup] = useState<{ key: string; anchor: HTMLElement }>();
  const { events, remaining, byKey } = useMemo(() => {
    const start = dayjs(day);
    const end = start.add(1, "day");
    const midnight = day + "T00:00:00";
    const tomorrow = ymd(end) + "T00:00:00";
    const byKey = new Map(timed.map(task => [cardId(task), task]));
    const remaining = new Map(byKey);
    const events = buildCalendarEvents(tasks, start, end, today, "timeGrid", theme).flatMap(event => {
      const key = event.id;
      const task = remaining.get(key);
      if (!task || event.allDay || !event.end || !clock.test(task.startTime ?? "") ||
          (task.endTime && !clock.test(task.endTime))) return [];
      const from = event.start < midnight ? midnight : event.start;
      const until = event.end < event.start || event.end > tomorrow ? tomorrow : event.end;
      if (until <= from) return [];
      remaining.delete(key);
      return [{ ...event, start: from, end: until }];
    }).sort((a, b) => a.start.localeCompare(b.start));
    return { events, remaining: [...remaining.values()], byKey };
  }, [day, today, tasks, timed, theme]);
  const firstHour = events.reduce((hour, event) => Math.min(hour, Number(event.start.slice(11, 13))), 6);
  if (popup && !events.some(event => event.id === popup.key)) setPopup(undefined);
  const selected = popup && byKey.get(popup.key);
  const box = useRef<HTMLDivElement>(null);
  const shown = !!events.length;
  const [startAt] = useState(() => {
    const hour = today === day ? dayjs().hour() - 1 : Number(events[0]?.start.slice(11, 13) ?? firstHour);
    return (hour - firstHour) / (24 - firstHour);
  });
  useEffect(() => {
    const element = box.current;
    if (!shown || !element) return;
    element.scrollTop = element.scrollHeight * startAt;
    orderByTime(element);
    let last: HTMLElement | undefined;
    const entered = (event: FocusEvent) => { last = event.target as HTMLElement; };
    const left = () => { setTimeout(() => { if (document.activeElement !== last) last = undefined; }); };
    const observer = new MutationObserver(changes => {
      orderByTime(element);
      const moved = last && element.contains(last) && changes.some(change => [...change.removedNodes].some(node => node.contains(last!)));
      if (moved && document.activeElement === document.body) last!.focus({ preventScroll: true });
    });
    observer.observe(element, { childList: true, subtree: true });
    element.addEventListener("focusin", entered);
    element.addEventListener("focusout", left);
    return () => {
      observer.disconnect();
      element.removeEventListener("focusin", entered);
      element.removeEventListener("focusout", left);
    };
  }, [shown, startAt]);
  const closed = useRef<HTMLElement>(undefined);
  useEffect(() => {
    if (!popup) closed.current?.focus({ preventScroll: true });
    closed.current = undefined;
  }, [popup]);
  return <Box sx={events.length ? { gridColumn: 2, gridRow: "1 / 5", minWidth: 0 } : undefined}>
    <Typography component="h2" variant="subtitle1" fontWeight={700}>{t("today.scheduled")} {timed.length}</Typography>
    {shown && <Box ref={box} sx={{
      maxHeight: "75dvh", overflowY: "auto",
      "--fc-border-color": palette.calendarLine, "--fc-today-bg-color": "transparent",
      "--fc-now-indicator-color": palette.error.main, "--fc-page-bg-color": palette.background.paper,
      "& .fc-timegrid-slot-label-cushion": { fontSize: "0.875rem" },
      "& .fc-timegrid-slot": { height: 48 },
      "& .fc-event": { border: 0, fontSize: "0.8125rem" },
      "& .fc-event-main": { padding: 0 },
      "& .calendar-missed": missedTaskOutline(theme),
      "& .fc-timegrid-event-harness": { minHeight: 46 },
    }}>
      <FullCalendar plugins={plugins} initialView="timeGridDay" initialDate={day}
        locale={locale?.startsWith("zh") ? zhCn : undefined}
        headerToolbar={false} dayHeaders={false} allDaySlot={false} height="auto"
        slotMinTime={String(firstHour).padStart(2, "0") + ":00:00"} slotMaxTime="24:00:00"
        nowIndicator={today === day} scrollTimeReset={false} events={events} slotEventOverlap={false}
        eventMinHeight={46} eventInteractive={false} eventOrder="start" eventOrderStrict
        eventClassNames={({ event }) => event.extendedProps.look === "missed" ? ["calendar-missed"] : []}
        eventContent={({ event }) => {
          const task = byKey.get(event.id);
          if (!task) return null;
          const missed = task.look === "missed";
          const time = formatTaskTime(task.startTime!, locale) + (task.endTime ? " – " + formatTaskTime(task.endTime, locale) : "");
          return <Box data-start={event.startStr} sx={{ display: "flex", height: "100%", alignItems: "flex-start" }}>
            {checkbox(task, true)}
            <ButtonBase aria-label={t("plan.details", { title: event.title })} aria-expanded={popup?.key === event.id}
              onClick={e => {
                e.currentTarget.focus();
                setPopup({ key: event.id, anchor: e.currentTarget });
              }}
              sx={{ flex: 1, minWidth: 44, minHeight: 44, height: "100%", px: 0.5, pt: "5px", flexDirection: "column", alignItems: "stretch", justifyContent: "flex-start",
                textAlign: "left", fontFamily: "inherit", fontSize: "0.8125rem", lineHeight: 1.3,
                "&:focus-visible": { outline: "2px solid", outlineOffset: -2 } }}>
              <Typography component="span" variant="inherit" fontWeight={700} noWrap>{event.title}</Typography>
              <Typography component="span" variant="inherit" noWrap>{time}
                {missed && <span id={"day-status-" + event.id}> {t("today.missed")}</span>}
              </Typography>
            </ButtonBase>
          </Box>;
        }}
      />
    </Box>}
    {remaining.map(row)}
    {popup && selected && <Popover open anchorEl={popup.anchor} onClose={(event, reason) => {
      if (reason === "backdropClick" && (event as MouseEvent).detail === 2) editNote(event as MouseEvent, selected);
      else {
        closed.current = popup.anchor;
        setPopup(undefined);
      }
    }} disableRestoreFocus
      anchorOrigin={{ vertical: "bottom", horizontal: "left" }}>
      <Box onDoubleClick={event => editNote(event, selected)} sx={{ p: 2, maxWidth: 420 }}
        onKeyDown={event => { if (event.key === "Escape" && event.target instanceof HTMLTextAreaElement) event.stopPropagation(); }}>
        {details(selected)}
      </Box>
    </Popover>}
  </Box>;
}
