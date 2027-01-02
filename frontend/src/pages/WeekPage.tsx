// INPUT: task collection plus task-editing actions
// OUTPUT: weekly calendar page with navigation and task editing actions
// EFFECT: Turns planner tasks into week-view events and connects week interactions back to task dialogs and day routing
import { NoteMarkup } from "../components/NoteMarkup";
import {
  Box,
  MenuItem,
  Paper,
  Stack,
  Typography,
  useMediaQuery,
  useTheme,
} from "@mui/material";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import zhCn from "@fullcalendar/core/locales/zh-cn";
import FullCalendar from "@fullcalendar/react";
import timeGridPlugin from "@fullcalendar/timegrid";
import dayGridPlugin from "@fullcalendar/daygrid";
import interactionPlugin from "@fullcalendar/interaction";
import AccessTimeIcon from "@mui/icons-material/AccessTime";
import { CalendarBar } from "../components/CalendarBar";
import { buildCalendarEvents } from "../app/calendarEvents";
import dayjs from "dayjs";
import { useTranslation } from "react-i18next";

import type { Task } from "../types";
import type { PlannerCalendarEvent } from "../app/taskLogic";
import { TaskDialog } from "../components/TaskDialog";
import { ConfirmDeleteDialog } from "../components/ConfirmDeleteDialog";
import { formatTaskTime, weekStartMonday, ymd } from "../app/date";
import {
  getTaskOccurrenceSnapshotFromNormalizedTask,
  normalizeTask,
  isRecurringTask,
  saveTaskCollection,
  type TaskSaveScope,
} from "../app/tasks";
import { findPlace } from "../app/plan";
import { visuallyHidden } from "@mui/utils";
import { getPriority, missedTaskOutline } from "../app/priorities";
import { reportStorageFull, type ShowToast } from "../app/toast";
import { keepMissingEdit } from "../app/storage";
import { useTaskDeletion } from "../components/useTaskDeletion";

export function WeekPage(props: {
  tasks: Task[];
  getTasks?: () => Task[];
  setTasks: (next: Task[]) => void;
  onTaskDialogVisibilityChange?: (open: boolean) => void;
  showToast?: ShowToast;
  reloadTasks?: () => Promise<void>;
}) {
  const { tasks, setTasks, onTaskDialogVisibilityChange, showToast, reloadTasks } = props;
  const getTasks = props.getTasks ?? (() => tasks);
  const { t, i18n } = useTranslation();
  const deletion = useTaskDeletion(getTasks, setTasks, showToast, reloadTasks);
  const navigate = useNavigate();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down("sm"));
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Task | undefined>();
  const [editingSourceTask, setEditingSourceTask] = useState<Task | undefined>();
  const [deleteTask, setDeleteTask] = useState<{
    task: Task;
    scope: TaskSaveScope;
    occurrenceDateYmd?: string;
  } | undefined>();
  const openQuestion = useRef(deleteTask);
  useEffect(() => { openQuestion.current = deleteTask; }, [deleteTask]);
  const [defaultDate, setDefaultDate] = useState<string | undefined>();
  const [editingDay, setEditingDay] = useState<string>();
  const [defaultEndDate, setDefaultEndDate] = useState<string | undefined>();
  const [defaultStartTime, setDefaultStartTime] = useState<string | undefined>();
  const [defaultEndTime, setDefaultEndTime] = useState<string | undefined>();
  const [viewMode, setViewMode] = useState<"dayGrid" | "timeGrid">("timeGrid");
  const [mobileWeekStart, setMobileWeekStart] = useState(() => dayjs(weekStartMonday(dayjs())));
  const [mobilePageKind, setMobilePageKind] = useState<"first" | "second">(() =>
    dayjs().diff(dayjs(weekStartMonday(dayjs())), "day") >= 4 ? "second" : "first"
  );
  const [desktopVisibleRange, setDesktopVisibleRange] = useState(() => {
    const start = dayjs(weekStartMonday(dayjs()));
    return { start, end: start.add(7, "day") };
  });
  const desktopCalendar = useRef<FullCalendar>(null);
  const [desktopTitle, setDesktopTitle] = useState("");
  const [pagerHeight, setPagerHeight] = useState(320);
  const mobilePagerRef = useRef<HTMLDivElement | null>(null);
  const mobileTransitionLockRef = useRef(false);
  const mobileScrollSettleRef = useRef<number | null>(null);

  useLayoutEffect(() => {
    const pager = mobilePagerRef.current;
    if (!isMobile || !pager) return;
    const bar = document.querySelector(".mobile-bottom-navigation");
    const measure = () => {
      const top = pager.getBoundingClientRect().top + window.scrollY;
      const bottom = bar?.getBoundingClientRect().height ?? 0;
      setPagerHeight(Math.max(320, window.innerHeight - top - bottom));
    };
    measure();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    if (bar) observer?.observe(bar, { box: "border-box" });
    for (let node: Element | null = pager; node; node = node.parentElement) {
      for (let sibling = node.previousElementSibling; sibling; sibling = sibling.previousElementSibling) {
        observer?.observe(sibling);
      }
    }
    window.addEventListener("resize", measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [isMobile]);

  useEffect(() => {
    onTaskDialogVisibilityChange?.(dialogOpen);
    return () => {
      onTaskDialogVisibilityChange?.(false);
    };
  }, [dialogOpen, onTaskDialogVisibilityChange]);

  function closeTaskEditor() {
    setDialogOpen(false);
    setEditing(undefined);
    setEditingSourceTask(undefined);
    setDefaultStartTime(undefined);
    setDefaultEndDate(undefined);
    setDefaultEndTime(undefined);
  }

  const today = ymd(dayjs());
  const buildEventsForRange = useCallback((rangeStart: dayjs.Dayjs, rangeEnd: dayjs.Dayjs) => {
    const events = buildCalendarEvents(tasks, rangeStart, rangeEnd, today, viewMode, theme);
    const groups = new Map<string, typeof events>();
    const separate: PlannerCalendarEvent[] = [];
    for (const event of events) {
      if (!event.allDay || event.end || event.extendedProps.look !== "done") {
        separate.push(event);
        continue;
      }
      const group = groups.get(event.start);
      if (group) group.push(event);
      else groups.set(event.start, [event]);
    }
    for (const [date, group] of groups) {
      const first = group[0];
      separate.push(group.length === 1 ? first : {
        ...first, id: "done:" + date, title: t("week.doneCount", { count: group.length }),
        extendedProps: { look: "done", taskId: "", doneDay: date },
      });
    }
    return separate.map(event => ({ ...event, extendedProps: { ...event.extendedProps,
      order: event.extendedProps.look === "missed" ? 0 : event.extendedProps.look === "open" ? event.extendedProps.task?.emergency ?? 5 : 6 } }));
  }, [tasks, today, viewMode, theme, t]);

  const desktopEvents = useMemo(
    () => buildEventsForRange(desktopVisibleRange.start, desktopVisibleRange.end),
    [buildEventsForRange, desktopVisibleRange.end, desktopVisibleRange.start]
  );

  function changedElsewhere() {
    setDeleteTask(undefined);
    closeTaskEditor();
    showToast?.(t("note.changedElsewhere"), "info");
  }

  function upsert(task: Task, scope: TaskSaveScope = "series") {
    const current = getTasks();
    const source = editingSourceTask && (current.find(item => item.id === editingSourceTask.id) ?? editingSourceTask);
    if (source && scope === "single" && !isRecurringTask(source)) {
      changedElsewhere();
      return false;
    }
    const next = saveTaskCollection(current, task, {
        editingSourceTask: source,
        scheduleIsStored: true,
        scope,
        occurrenceDateYmd: editingDay,
      });
    if (next === current) {
      const kept = scope === "single" ? undefined : keepMissingEdit(task);
      if (kept === false) reportStorageFull(t("app.storageFull"), showToast);
      if (!kept) showToast?.(t("toast.taskAlreadyDeleted"), "info");
      else showToast?.(t("app.taskChangesRefused"), "warning");
      closeTaskEditor();
      return false;
    }
    setTasks(next);
    closeTaskEditor();
  }

  function remove(taskId: string, scope: TaskSaveScope = "series", occurrenceDateYmd?: string) {
    const current = getTasks();
    const sourceTask = current.find(item => item.id === taskId);
    if (sourceTask && scope === "single" && !isRecurringTask(sourceTask)) return changedElsewhere();
    setDeleteTask(undefined);
    closeTaskEditor();
    if (!sourceTask) {
      showToast?.(t("toast.taskAlreadyDeleted"), "info");
      return;
    }
    deletion.remove(sourceTask, scope, occurrenceDateYmd);
  }

  async function removeSyllabusBatch(batchId: string) {
    const question = deleteTask;
    if (!(await deletion.removeSyllabus(batchId)) || openQuestion.current !== question) return;
    setDeleteTask(undefined);
    closeTaskEditor();
  }

  const mobilePages = useMemo(() => {
    const dates = new Intl.DateTimeFormat(i18n.resolvedLanguage, { month: "short", day: "numeric" });
    const label = (start: dayjs.Dayjs, end: dayjs.Dayjs) => `${dates.format(start.toDate())} - ${dates.format(end.toDate())}`;
    const prevWeekStart = mobileWeekStart.subtract(1, "week");
    const nextWeekStart = mobileWeekStart.add(1, "week");

    if (mobilePageKind === "first") {
      return [
        {
          key: "prev-second",
          start: prevWeekStart.add(4, "day"),
          end: prevWeekStart.add(7, "day"),
          label: label(prevWeekStart.add(4, "day"), prevWeekStart.add(6, "day")),
        },
        {
          key: "current-first",
          start: mobileWeekStart,
          end: mobileWeekStart.add(4, "day"),
          label: label(mobileWeekStart, mobileWeekStart.add(3, "day")),
        },
        {
          key: "current-second",
          start: mobileWeekStart.add(4, "day"),
          end: mobileWeekStart.add(7, "day"),
          label: label(mobileWeekStart.add(4, "day"), mobileWeekStart.add(6, "day")),
        },
      ];
    }

    return [
      {
        key: "current-first",
        start: mobileWeekStart,
        end: mobileWeekStart.add(4, "day"),
        label: label(mobileWeekStart, mobileWeekStart.add(3, "day")),
      },
      {
        key: "current-second",
        start: mobileWeekStart.add(4, "day"),
        end: mobileWeekStart.add(7, "day"),
        label: label(mobileWeekStart.add(4, "day"), mobileWeekStart.add(6, "day")),
      },
      {
        key: "next-first",
        start: nextWeekStart,
        end: nextWeekStart.add(4, "day"),
        label: label(nextWeekStart, nextWeekStart.add(3, "day")),
      },
    ];
  }, [mobilePageKind, mobileWeekStart, i18n.resolvedLanguage]);

  const mobilePagesWithEvents = useMemo(
    () =>
      mobilePages.map((page) => ({
        ...page,
        events: buildEventsForRange(page.start, page.end),
      })),
    [buildEventsForRange, mobilePages]
  );

  function scrollToMobilePage(pageIndex: number, behavior: ScrollBehavior = "auto") {
    const pager = mobilePagerRef.current;
    if (!pager) return;
    const left = pager.clientWidth * pageIndex;
    if (typeof pager.scrollTo === "function") {
      pager.scrollTo({ left, behavior });
      return;
    }
    pager.scrollLeft = left;
  }

  useEffect(() => {
    if (!isMobile) return;
    requestAnimationFrame(() => {
      scrollToMobilePage(1);
      window.setTimeout(() => {
        mobileTransitionLockRef.current = false;
      }, 80);
    });
  }, [isMobile, mobilePageKind, mobileWeekStart]);

  useEffect(() => {
    return () => {
      if (mobileScrollSettleRef.current !== null) {
        window.clearTimeout(mobileScrollSettleRef.current);
      }
    };
  }, []);

  function moveMobilePage(direction: -1 | 1) {
    if (direction === 1) {
      if (mobilePageKind === "first") {
        setMobilePageKind("second");
        return;
      }
      setMobileWeekStart((current) => current.add(1, "week"));
      setMobilePageKind("first");
      return;
    }

    if (mobilePageKind === "second") {
      setMobilePageKind("first");
      return;
    }
    setMobileWeekStart((current) => current.subtract(1, "week"));
    setMobilePageKind("second");
  }

  function openCreateDialogForRange(startIso: string, endIso: string) {
    const startAt = dayjs(startIso);
    const endAt = dayjs(endIso);

    setEditing(undefined);
    setEditingSourceTask(undefined);
    setDefaultDate(startAt.format("YYYY-MM-DD"));
    setDefaultEndDate(endAt.format("YYYY-MM-DD"));
    setDefaultStartTime(startAt.format("HH:mm"));
    setDefaultEndTime(endAt.format("HH:mm"));
    setDialogOpen(true);
  }

  function renderCalendar(events: PlannerCalendarEvent[], pageStart?: dayjs.Dayjs, pageEnd?: dayjs.Dayjs, pageKey?: string) {
    const isMobileSlice = !!pageStart && !!pageEnd && !!pageKey;
    const allowRangeCreate = isMobileSlice && viewMode === "timeGrid";
    const rangeStart = ymd(pageStart ?? desktopVisibleRange.start);
    const rangeEnd = ymd(pageEnd ?? desktopVisibleRange.end);
    const includesToday = rangeStart <= today && today < rangeEnd;
    const firstTime = events.filter(event => !event.allDay)
      .map(event => event.start.slice(0, 10) < rangeStart ? "00:00:00" : event.start.slice(11)).sort()[0];
    const now = dayjs();
    const scrollTime = includesToday
      ? now.hour() === 0 ? "00:00:00" : now.subtract(1, "hour").format("HH:mm:00")
      : firstTime ?? "08:00:00";
    const firstHour = events.reduce((hour, event) => {
      if (event.allDay) return hour;
      const startDay = event.start.slice(0, 10);
      const endDay = event.end?.slice(0, 10);
      const endTime = event.end?.slice(11);
      if (endDay && endTime && startDay < endDay && endDay >= rangeStart && endDay < rangeEnd &&
          endTime > "00:00:00" && endTime <= "06:00:00") return 0;
      return startDay >= rangeStart && startDay < rangeEnd ? Math.min(hour, Number(event.start.slice(11, 13))) : hour;
    }, 6);

    return (
      <FullCalendar
        ref={isMobileSlice ? undefined : desktopCalendar}
        locale={i18n.resolvedLanguage?.startsWith("zh") ? zhCn : undefined}
        plugins={[timeGridPlugin, dayGridPlugin, interactionPlugin]}
        initialView={
          isMobileSlice
            ? viewMode === "dayGrid"
              ? "mobileDayGrid"
              : "mobileTimeGrid"
            : "timeGridWeek"
        }
        views={
          isMobileSlice
            ? {
                mobileDayGrid: { type: "dayGrid" },
                mobileTimeGrid: { type: "timeGrid" },
              }
            : undefined
        }
        visibleRange={
          isMobileSlice && pageStart && pageEnd
            ? {
                start: ymd(pageStart),
                end: ymd(pageEnd),
              }
            : undefined
        }
        eventDisplay="block"
        headerToolbar={false}
        nowIndicator={isMobileSlice}
        dayHeaderContent={isMobileSlice ? ({ date, isToday }) => (
          <Box component="span" sx={{ display: "grid", justifyItems: "center", lineHeight: 1.2 }}>
            <Box component="span" sx={{ fontSize: "0.75rem", fontWeight: 600, color: "text.secondary" }}>
              {new Intl.DateTimeFormat(i18n.resolvedLanguage, { weekday: "short" }).format(date)}
            </Box>
            <Box component="span" sx={{ width: "min(1.9em, 15vw)", height: "1.9em", borderRadius: "2em", display: "grid", placeItems: "center", fontSize: "0.94rem", fontWeight: 700,
              ...(isToday && { bgcolor: "primary.main", color: "primary.contrastText" }) }}>{date.getDate()}</Box>
          </Box>
        ) : undefined}
        buttonHints={{ prev: t("week.previousWeek"), next: t("week.nextWeek") }}
        navLinks={true}
        selectable={allowRangeCreate}
        selectMirror={allowRangeCreate}
        selectLongPressDelay={350}
        datesSet={(info) => {
          if (isMobileSlice) return;
          setDesktopTitle(info.view.title);
          setViewMode(info.view.type === "dayGridWeek" ? "dayGrid" : "timeGrid");
          setDesktopVisibleRange((current) => {
            const nextStart = dayjs(info.start);
            const nextEnd = dayjs(info.end);

            if (ymd(current.start) === ymd(nextStart) && ymd(current.end) === ymd(nextEnd)) {
              return current;
            }

            return {
              start: nextStart,
              end: nextEnd,
            };
          });
        }}
        navLinkDayClick={(date) => {
          navigate(`/day?date=${dayjs(date).format("YYYY-MM-DD")}`);
        }}
        firstDay={1}
        events={events}
        slotEventOverlap={false}
        eventMaxStack={4}
        eventMinHeight={44}
        displayEventEnd={!isMobileSlice && viewMode === "timeGrid"}
        dayMaxEvents={isMobileSlice && viewMode === "timeGrid" ? 2 : false}
        eventOrder={(isMobileSlice && viewMode === "timeGrid" ? "order," : "") + "start,-duration,allDay,title"}
        moreLinkClick={isMobileSlice ? ({ date }) => {
          navigate("/day?date=" + date.toISOString().slice(0, 10));
          return true as unknown as void;
        } : "popover"}
        expandRows={true}
        eventClassNames={info => info.event.extendedProps.look === "missed" ? ["calendar-missed"] : []}
        eventContent={(eventInfo) => {
          if (eventInfo.event.extendedProps.doneDay) return <Box sx={{ fontSize: "0.75rem", p: 0.5, whiteSpace: "normal" }}><span aria-hidden="true">✓ </span>{eventInfo.event.title}</Box>;
          const look = eventInfo.event.extendedProps.look;
          const isTimed = !eventInfo.event.allDay;
          const item = eventInfo.event.extendedProps.task;
          const timedLine = isTimed && look !== "missed"
            ? look === "open" ? getPriority(theme, item?.emergency).fillLine : theme.palette.pastLine
            : undefined;
          const timeText = !isMobileSlice && viewMode === "timeGrid" && item?.startTime && !item.endTime
            ? formatTaskTime(item.startTime, i18n.resolvedLanguage)
            : viewMode === "dayGrid" && item?.type === "RECURRING" && item.endTime && item.endDate > item.shownDay
            ? formatTaskTime(item.startTime, i18n.resolvedLanguage) + " – " + formatTaskTime(item.endTime, i18n.resolvedLanguage) : eventInfo.timeText;

          return (
            <Box
              sx={{
                display: "flex",
                flexDirection: "column",
                alignItems: "stretch",
                gap: isMobileSlice ? 0 : 0.25,
                pl: timedLine ? `calc(${theme.spacing(0.6)} + 3px)` : 0.6,
                pr: 0.6,
                py: isMobileSlice ? 0.2 : 0.4,
                overflow: "hidden",
                borderRadius: "4px",
                minHeight: "100%", maxHeight: "100%", boxSizing: "border-box",
                boxShadow: timedLine ? `inset 3px 0 ${timedLine}` : undefined,
              }}
            >
              {isTimed ? (
                <Stack direction="row" spacing={0.5} alignItems="center" sx={{ minWidth: 0, order: isMobileSlice ? 1 : 0 }}>
                  {!isMobileSlice && (look === "done" ? <span aria-hidden="true">✓</span> :
                    <AccessTimeIcon sx={{ fontSize: 12, color: "inherit", flexShrink: 0 }} />)}
                  <Typography
                    variant="caption"
                    sx={{ fontSize: "0.75rem", fontWeight: 700, lineHeight: 1.1, whiteSpace: "normal", overflow: "hidden",
                      display: "-webkit-box", WebkitBoxOrient: "vertical", WebkitLineClamp: 2, overflowWrap: "anywhere" }}
                  >
                    {timeText}
                  </Typography>
                </Stack>
              ) : null}
              <Typography
                variant="caption"
                sx={{
                  fontSize: "0.75rem",
                  fontWeight: isTimed ? 600 : 700,
                  whiteSpace: isTimed || isMobileSlice ? "normal" : "nowrap",
                  overflowWrap: "anywhere",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  lineHeight: 1.15,
                  display: "-webkit-box",
                  WebkitBoxOrient: "vertical",
                  WebkitLineClamp: isTimed || isMobileSlice ? 2 : 1,
                }}
              >
                {look === "done" && (!isTimed || isMobileSlice) && <span aria-hidden="true">✓ </span>}
                {(look === "done" || look === "missed") && <Box component="span" sx={visuallyHidden}>{t("today." + look)} </Box>}
                <NoteMarkup source={eventInfo.event.extendedProps.task?.title ?? eventInfo.event.title} mode="title" />
              </Typography>
            </Box>
          );
        }}
        eventClick={(info) => {
          const doneDay = info.event.extendedProps.doneDay;
          if (doneDay) return navigate("/day?date=" + doneDay);
          const task = getTasks().find(item => item.id === info.event.extendedProps.taskId);
          if (!task) return;
          const occurrenceDate =
            (info.event.extendedProps.occurrenceDate as string | undefined) ?? info.event.startStr.slice(0, 10);
          setEditingSourceTask(task);
          setEditing(getTaskOccurrenceSnapshotFromNormalizedTask(normalizeTask(task), occurrenceDate) ?? task);
          setEditingDay(occurrenceDate);
          setDefaultDate(info.event.startStr.slice(0, 10));
          setDefaultStartTime(undefined);
          setDefaultEndTime(undefined);
          setDialogOpen(true);
        }}
        dateClick={(info) => {
          setDefaultDate(info.dateStr.slice(0, 10));
        }}
        selectAllow={(info) => allowRangeCreate && !info.allDay}
        select={(info) => {
          if (!allowRangeCreate || info.allDay) return;
          info.jsEvent?.preventDefault();
          openCreateDialogForRange(info.startStr, info.endStr);
          info.view.calendar.unselect();
        }}
        height={isMobileSlice ? "100%" : "auto"}
        scrollTime={isMobileSlice ? scrollTime : "06:00:00"}
        scrollTimeReset={!isMobileSlice}
        slotMinTime={isMobileSlice ? "00:00:00" : String(firstHour).padStart(2, "0") + ":00:00"}
        allDaySlot={true}
      />
    );
  }

  const middle = mobilePages[1];
  const range = isMobile ? middle : desktopVisibleRange;
  const current = ymd(range.start) <= today && today < ymd(range.end);
  function changeView(mode: typeof viewMode) {
    if (isMobile) setViewMode(mode);
    else desktopCalendar.current?.getApi().changeView(mode + "Week");
  }

  return (
    <Box
      sx={{
        width: "100%",
        "& .fc": {
          "--fc-page-bg-color": theme.palette.background.paper,
          "--fc-border-color": theme.palette.calendarLine,
          "--fc-neutral-bg-color": theme.palette.inset,
          "--fc-neutral-text-color": theme.palette.text.secondary,
          "--fc-today-bg-color": theme.palette.sky,
          "--fc-now-indicator-color": theme.palette.error.main,
          "--fc-more-link-bg-color": theme.palette.inset,
          "--fc-more-link-text-color": theme.palette.text.primary,
          "--fc-button-bg-color": theme.palette.background.paper,
          "--fc-button-text-color": theme.palette.text.primary,
          "--fc-button-border-color": theme.palette.divider,
          "--fc-button-hover-bg-color": theme.palette.inset,
          "--fc-button-hover-border-color": theme.palette.primary.main,
          "--fc-button-active-bg-color": theme.palette.primary.main,
          "--fc-button-active-border-color": theme.palette.primary.main,
        },
        "& .fc .fc-daygrid-body, & .fc .fc-popover": { bgcolor: "background.paper" },
        "& .fc .fc-col-header-cell-cushion, & .fc .fc-daygrid-event, & .fc .fc-daygrid-more-link": {
          minHeight: 44, display: "flex", alignItems: "center",
        },
        "& .fc .fc-col-header-cell-cushion": { justifyContent: "center" },
        "& .fc .fc-daygrid-event .fc-event-main": { width: "100%", minWidth: 0 },
        "& .fc .fc-more-link": { fontSize: "0.75rem", fontWeight: 700, color: "primary.main" },
        "& .fc .fc-timegrid-axis-cushion, & .fc .fc-timegrid-slot-label-cushion": { fontSize: "0.75rem" },
        "& .fc-event.calendar-missed": missedTaskOutline(theme),
        maxWidth: "lg",
        minHeight: { sm: "100dvh" },
        mx: "auto",
        mb: { xs: -2, sm: 0 },
        px: { xs: 2, md: 3 },
        pt: { xs: 1, sm: 2, md: 3 },
        pb: { sm: "calc(64px + env(safe-area-inset-bottom))", md: 3 },
        overflowX: "hidden",
      }}
    >
      <CalendarBar
        previous={{ label: t(isMobile ? "week.previousDays" : "week.previousWeek"), go: () => isMobile ? moveMobilePage(-1) : desktopCalendar.current?.getApi().prev() }}
        next={{ label: t(isMobile ? "week.nextDays" : "week.nextWeek"), go: () => isMobile ? moveMobilePage(1) : desktopCalendar.current?.getApi().next() }}
        current={current}
        goToday={() => {
          if (!isMobile) return desktopCalendar.current?.getApi().today();
          const start = dayjs(weekStartMonday(dayjs()));
          setMobileWeekStart(start);
          setMobilePageKind(dayjs().diff(start, "day") >= 4 ? "second" : "first");
        }}
        addId="week-add-task-button"
        add={() => {
          setEditing(undefined);
          setEditingSourceTask(undefined);
          setEditingDay(undefined);
          if (isMobile) setDefaultDate(current ? today : ymd(middle.start));
          setDefaultEndDate(undefined);
          setDefaultStartTime(undefined);
          setDefaultEndTime(undefined);
          setDialogOpen(true);
        }}
        date={<Typography component="h2" fontWeight={700} sx={{ fontSize: { xs: "0.875rem", sm: "1.1rem" } }}>
          {isMobile ? middle.label : desktopTitle}
        </Typography>}
      >
        <MenuItem role="menuitemradio" aria-checked={viewMode === "dayGrid"} selected={viewMode === "dayGrid"}
          onClick={() => changeView("dayGrid")}>{t("week.listView")}</MenuItem>
        <MenuItem role="menuitemradio" aria-checked={viewMode === "timeGrid"} selected={viewMode === "timeGrid"}
          onClick={() => changeView("timeGrid")}>{t("week.timeGridView")}</MenuItem>
        <MenuItem id="week-help-button" onClick={() => navigate("/help?topic=add-in-week")}>
          {t("help.walkthroughs.add-in-week.title")}
        </MenuItem>
      </CalendarBar>

      {isMobile ? (
        <Box sx={{ width: "100%", overflowX: "hidden" }}>
          <Box
            data-testid="mobile-week-pager"
            ref={mobilePagerRef}
            onScroll={(event) => {
              if (mobileTransitionLockRef.current) return;
              const pager = event.currentTarget;
              if (mobileScrollSettleRef.current !== null) {
                window.clearTimeout(mobileScrollSettleRef.current);
              }
              mobileScrollSettleRef.current = window.setTimeout(() => {
                if (mobileTransitionLockRef.current) return;
                const pageWidth = pager.clientWidth || 1;
                const progress = pager.scrollLeft / pageWidth;

                if (progress <= 0.35) {
                  mobileTransitionLockRef.current = true;
                  moveMobilePage(-1);
                  return;
                }
                if (progress >= 1.65) {
                  mobileTransitionLockRef.current = true;
                  moveMobilePage(1);
                  return;
                }

                mobileTransitionLockRef.current = true;
                scrollToMobilePage(1, "smooth");
                window.setTimeout(() => {
                  mobileTransitionLockRef.current = false;
                }, 120);
              }, 120);
            }}
            sx={{
              display: "flex",
              overflowX: "auto",
              overflowY: "hidden",
              height: pagerHeight,
              scrollSnapType: "x mandatory",
              scrollbarWidth: "none",
              "&::-webkit-scrollbar": { display: "none" },
            }}
          >
            {mobilePagesWithEvents.map((page) => (
              <Box
                key={`${page.key}-${viewMode}-${mobilePageKind}-${ymd(mobileWeekStart)}`}
                sx={{
                  flex: "0 0 100%",
                  width: "100%",
                  scrollSnapAlign: "start",
                }}
              >
                <Paper
                  elevation={0}
                  sx={{
                    bgcolor: "background.paper",
                    border: 0,
                    borderColor: "calendarLine",
                    height: "100%",
                  }}
                >
                  <Box
                    sx={{
                      height: "100%",
                      "& .fc": { fontSize: "0.82rem" },
                      "& .fc-scrollgrid": {
                        borderRadius: 2,
                        overflow: "hidden",
                      },
                      "& .fc-col-header-cell": { bgcolor: "inset", whiteSpace: "normal" },
                      "& .fc-timegrid-slot": { height: "3rem" },
                      "& .fc-event": {
                        borderRadius: "6px !important",
                        border: "none !important",
                      },
                    }}
                  >
                    {renderCalendar(page.events, page.start, page.end, page.key)}
                  </Box>
                </Paper>
              </Box>
            ))}
          </Box>
        </Box>
      ) : (
        <Paper
          elevation={0}
          sx={{
            width: "100%",
            overflowX: "auto",
            bgcolor: "background.paper",
            border: "1px solid",
            borderColor: "calendarLine",
            boxShadow: 1,
            p: 2,
          }}
        >
          <Box
            sx={{
              minWidth: { xs: 560, sm: 700 },
              "& .fc": { fontSize: "0.92rem" },
              "& .fc-col-header-cell": { bgcolor: "inset" },
              "& .fc-scrollgrid": {
                borderRadius: 3,
                overflow: "hidden",
              },
              "& .fc-timegrid-slot": { height: "3rem" },
              "& .fc-event": {
                borderRadius: "8px !important",
                border: "none !important",
                boxShadow: 1,
              },
            }}
          >
            {renderCalendar(desktopEvents)}
          </Box>
        </Paper>
      )}

      <TaskDialog
        open={dialogOpen}
        mode={editing ? "edit" : "create"}
        task={editing}
        getTasks={getTasks}
        occurrenceDateYmd={editing ? editingDay : undefined}
        defaultDateYmd={defaultDate || ""}
        defaultEndDateYmd={defaultEndDate}
        defaultStartTime={defaultStartTime}
        defaultEndTime={defaultEndTime}
        onClose={closeTaskEditor}
        onSave={upsert}
        onDelete={(id, scope = "series") => {
          const task = getTasks().find((item) => item.id === id);
          if (!task) return;
          if (scope === "single" && !isRecurringTask(task)) return changedElsewhere();
          setDeleteTask({
            task,
            scope,
            occurrenceDateYmd: editingDay,
          });
        }}
      />
      <ConfirmDeleteDialog
        open={!!deleteTask}
        title={deleteTask?.task.title || ""}
        stepCount={deleteTask && findPlace(tasks, dayjs().format("YYYY-MM-DD"), deleteTask.task.id)?.steps}
        onCancel={() => setDeleteTask(undefined)}
        onConfirm={() => {
          if (deleteTask) {
            remove(
              deleteTask.task.id,
              deleteTask.scope,
              deleteTask.occurrenceDateYmd
            );
          }
        }}
        syllabusTaskCount={
          deleteTask?.task.syllabusImportBatchId
            ? tasks.filter((t) => t.syllabusImportBatchId === deleteTask.task.syllabusImportBatchId).length
            : undefined
        }
        onDeleteSyllabus={
          deleteTask?.task.syllabusImportBatchId
            ? () => void removeSyllabusBatch(deleteTask.task.syllabusImportBatchId!)
            : undefined
        }
      />
    </Box>
  );
}
