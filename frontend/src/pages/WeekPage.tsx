// INPUT: task collection plus task-editing actions
// OUTPUT: weekly calendar page with navigation and task editing actions
// EFFECT: Turns planner tasks into week-view events and connects week interactions back to task dialogs and day routing
import { NoteMarkup } from "../components/NoteMarkup";
import {
  Box,
  Button,
  Paper,
  Stack,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
  useMediaQuery,
  useTheme,
} from "@mui/material";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import zhCn from "@fullcalendar/core/locales/zh-cn";
import FullCalendar from "@fullcalendar/react";
import timeGridPlugin from "@fullcalendar/timegrid";
import dayGridPlugin from "@fullcalendar/daygrid";
import interactionPlugin from "@fullcalendar/interaction";
import AccessTimeIcon from "@mui/icons-material/AccessTime";
import AddRoundedIcon from "@mui/icons-material/AddRounded";
import HelpOutlineIcon from "@mui/icons-material/HelpOutline";
import { toPlainText } from "../app/noteMarkup";
import dayjs from "dayjs";
import { useTranslation } from "react-i18next";

import type { Task } from "../types";
import { toCalendarEventsForRange, type PlannerCalendarEvent } from "../app/taskLogic";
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
import { getPriority, getPriorityColors, missedTaskOutline, pastTaskColors } from "../app/priorities";
import type { ShowToast } from "../app/toast";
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
  const mobilePagerRef = useRef<HTMLDivElement | null>(null);
  const mobileTransitionLockRef = useRef(false);
  const mobileScrollSettleRef = useRef<number | null>(null);

  useEffect(() => {
    onTaskDialogVisibilityChange?.(dialogOpen);
    return () => {
      onTaskDialogVisibilityChange?.(false);
    };
  }, [dialogOpen, onTaskDialogVisibilityChange]);

  const taskById = useMemo(() => new Map(tasks.map((task) => [task.id, task])), [tasks]);

  function closeTaskEditor() {
    setDialogOpen(false);
    setEditing(undefined);
    setEditingSourceTask(undefined);
    setDefaultStartTime(undefined);
    setDefaultEndDate(undefined);
    setDefaultEndTime(undefined);
  }

  const today = ymd(dayjs());
  const buildEventsForRange = useCallback((rangeStart: dayjs.Dayjs, rangeEnd: dayjs.Dayjs): PlannerCalendarEvent[] => {
    const baseEvents = toCalendarEventsForRange(
      tasks,
      rangeStart,
      rangeEnd,
      today,
      viewMode === "timeGrid"
    );

    return baseEvents.map((ev) => {
      const sourceTask =
        taskById.get(ev.extendedProps.taskId) ?? ev.extendedProps.sourceTask;
      const occurrenceTask = ev.extendedProps.task;
      const displayTask = occurrenceTask ?? sourceTask;
      const look = ev.extendedProps.look;
      const colors = look === "open" || look === "missed"
        ? getPriorityColors(theme, { emergency: displayTask?.emergency }) : pastTaskColors(theme);

      const dateYmd =
        typeof ev.start === "string"
          ? ev.start.substring(0, 10)
          : dayjs(ev.start).format("YYYY-MM-DD");

      const startAt = dayjs(`${dateYmd}T${displayTask?.startTime}:00`);
      if (displayTask?.startTime && startAt.isValid()) {
        const implicitEndAt = startAt.add(1, "hour");
        const endDateYmd = displayTask.endDate || dateYmd;
        const overnightList = displayTask.type === "RECURRING" && viewMode === "dayGrid" && endDateYmd > dateYmd;
        const dayEndAt = dayjs(`${endDateYmd}T23:59:00`);
        const givenEndAt = dayjs(`${endDateYmd}T${displayTask.endTime}:00`);
        const endAt = displayTask.endTime && givenEndAt.isValid()
          ? givenEndAt
          : endDateYmd > dateYmd || implicitEndAt.isAfter(dayEndAt)
          ? dayEndAt
          : implicitEndAt;

        return {
          ...ev,
          title: toPlainText(displayTask?.title ?? ev.title),
          start: startAt.format("YYYY-MM-DDTHH:mm:ss"),
          end: overnightList ? dateYmd + "T23:59:59" : endAt.format("YYYY-MM-DDTHH:mm:ss"),
          allDay: false,
          backgroundColor: colors.bg,
          borderColor: colors.border,
          textColor: colors.text,
          extendedProps: { ...ev.extendedProps, sourceTask, task: displayTask },
        };
      }

      return {
        ...ev,
        title: toPlainText(displayTask?.title ?? ev.title),
        allDay: true,
        backgroundColor: colors.bg,
        borderColor: colors.border,
        textColor: colors.text,
        extendedProps: { ...ev.extendedProps, sourceTask, task: displayTask },
      };
    });
  }, [taskById, tasks, today, viewMode, theme]);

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
      showToast?.(t("toast.taskAlreadyDeleted"), "info");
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
        headerToolbar={
          isMobileSlice
            ? false
            : {
                left: "prev,next today",
                center: "title",
                right: "dayGridWeek,timeGridWeek",
              }
        }
        buttonHints={{ prev: t("week.previousWeek"), next: t("week.nextWeek") }}
        buttonText={{
          today: t("week.todayButton"),
          dayGridWeek: t("week.listView"),
          timeGridWeek: t("week.timeGridView"),
        }}
        navLinks={true}
        selectable={allowRangeCreate}
        selectMirror={allowRangeCreate}
        selectLongPressDelay={350}
        datesSet={(info) => {
          if (isMobileSlice) return;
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
        eventMinHeight={28}
        expandRows={true}
        eventClassNames={info => info.event.extendedProps.look === "missed" ? ["calendar-missed"] : []}
        eventContent={(eventInfo) => {
          const look = eventInfo.event.extendedProps.look;
          const isTimed = !eventInfo.event.allDay;
          const item = eventInfo.event.extendedProps.task;
          const timedLine = isTimed && look !== "missed"
            ? look === "open" ? getPriority(theme, item?.emergency).fillLine : theme.palette.pastLine
            : undefined;
          const timeText = viewMode === "dayGrid" && item?.type === "RECURRING" && item.endTime && item.endDate > item.shownDay
            ? formatTaskTime(item.startTime, i18n.resolvedLanguage) + " – " + formatTaskTime(item.endTime, i18n.resolvedLanguage) : eventInfo.timeText;

          return (
            <Box
              sx={{
                display: "flex",
                flexDirection: "column",
                alignItems: "stretch",
                gap: 0.25,
                pl: timedLine ? `calc(${theme.spacing(0.6)} + 3px)` : 0.6,
                pr: 0.6,
                py: 0.4,
                overflow: "hidden",
                borderRadius: "4px",
                minHeight: "100%",
                boxShadow: timedLine ? `inset 3px 0 ${timedLine}` : undefined,
              }}
            >
              {isTimed ? (
                <Stack direction="row" spacing={0.5} alignItems="center" sx={{ minWidth: 0 }}>
                  {look === "done" ? <span aria-hidden="true">✓</span> :
                    <AccessTimeIcon sx={{ fontSize: 12, color: "inherit", flexShrink: 0 }} />}
                  <Typography
                    variant="caption"
                    sx={{ fontSize: 10, fontWeight: 700, lineHeight: 1.1, whiteSpace: "nowrap" }}
                  >
                    {timeText}
                  </Typography>
                </Stack>
              ) : null}
              <Typography
                variant="caption"
                sx={{
                  fontSize: 11,
                  fontWeight: isTimed ? 600 : 700,
                  whiteSpace: isTimed ? "normal" : "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  lineHeight: 1.15,
                  display: "-webkit-box",
                  WebkitBoxOrient: "vertical",
                  WebkitLineClamp: isTimed ? 2 : 1,
                }}
              >
                {look === "done" && !isTimed && <span aria-hidden="true">✓ </span>}
                {(look === "done" || look === "missed") && <Box component="span" sx={visuallyHidden}>{t("today." + look)} </Box>}
                <NoteMarkup source={eventInfo.event.extendedProps.task?.title ?? eventInfo.event.title} mode="title" />
              </Typography>
            </Box>
          );
        }}
        eventClick={(info) => {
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
        height="auto"
        contentHeight="auto"
        slotMinTime={String(firstHour).padStart(2, "0") + ":00:00"}
        allDaySlot={true}
      />
    );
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
        "& .fc-event.calendar-missed": missedTaskOutline(theme),
        maxWidth: "lg",
        minHeight: "100dvh",
        mx: "auto",
        px: { xs: 0, sm: 2, md: 3 },
        pt: { xs: 1, sm: 2, md: 3 },
        pb: { xs: "calc(64px + env(safe-area-inset-bottom))", md: 3 },
        overflowX: "hidden",
      }}
    >
      <Paper
        elevation={0}
        sx={{
          mb: 2,
          p: { xs: 2, sm: 2.5 },
          borderRadius: { xs: 0, sm: 2 },
          border: "1px solid",
          borderColor: "divider",
          bgcolor: "background.paper",
          boxShadow: 1,
        }}
      >
        <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1.5}>
          <Stack spacing={0.25}>
            <Stack direction="row" spacing={1} alignItems="center">
              <Typography variant="h6" fontWeight={800} sx={{ fontSize: { xs: "1.05rem", sm: "1.4rem" } }}>
                {t("week.title")}
              </Typography>
              <Button
                id="week-help-button"
                variant="text"
                size="small"
                startIcon={<HelpOutlineIcon />}
                onClick={() => navigate("/help?topic=add-in-week")}
                sx={{ minWidth: "auto", borderRadius: 2 }}
              >
                {t("help.title")}
              </Button>
            </Stack>
          </Stack>
          {!isMobile ? (
            <Button
              variant="contained"
              startIcon={<AddRoundedIcon />}
              onClick={() => {
                setEditing(undefined);
                setEditingSourceTask(undefined);
                setDefaultStartTime(undefined);
                setDefaultEndTime(undefined);
                setDialogOpen(true);
              }}
              sx={{ borderRadius: 2.5 }}
            >
              {t("today.addTask")}
            </Button>
          ) : null}
        </Stack>
      </Paper>

      {isMobile ? (
        <Box sx={{ width: "100%", overflowX: "hidden" }}>
          <Stack
            direction="row"
            justifyContent="space-between"
            alignItems="center"
            sx={{
              mb: 1.25,
              px: 1.5,
              py: 1,
              borderRadius: 2,
              bgcolor: "background.paper",
              border: "1px solid",
              borderColor: "divider",
              boxShadow: 1,
            }}
          >
            <Typography variant="subtitle2" fontWeight={800}>
              {mobilePages[1]?.label}
            </Typography>
            <Button
              variant="text"
              size="small"
              onClick={() => {
                const today = dayjs();
                setMobileWeekStart(dayjs(weekStartMonday(today)));
                setMobilePageKind(
                  today.diff(dayjs(weekStartMonday(today)), "day") >= 4 ? "second" : "first"
                );
              }}
            >
              {t("week.todayButton")}
            </Button>
          </Stack>

          <ToggleButtonGroup
            exclusive
            value={viewMode}
            onChange={(_, nextView: "dayGrid" | "timeGrid" | null) => {
              if (nextView) setViewMode(nextView);
            }}
            fullWidth
            sx={{
              mb: 1.25,
              bgcolor: "background.paper",
              borderRadius: 2,
              p: 0.5,
              boxShadow: 1,
              "& .MuiToggleButton-root": {
                border: "none !important",
                borderRadius: "10px !important",
                "&.Mui-selected": {
                  bgcolor: "primary.main",
                  color: "primary.contrastText",
                  "&:hover": {
                    bgcolor: "primary.dark",
                  },
                },
              },
            }}
          >
            <ToggleButton value="dayGrid">{t("week.listView")}</ToggleButton>
            <ToggleButton value="timeGrid">{t("week.timeGridView")}</ToggleButton>
          </ToggleButtonGroup>

          <Typography
            variant="body2"
            color="text.secondary"
            sx={{ mb: 1.5, textAlign: "center", px: 1 }}
          >
            {t("week.mobileCreateHint")}
          </Typography>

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
                    borderRadius: 2,
                    bgcolor: "background.paper",
                    border: "1px solid",
                    borderColor: "calendarLine",
                    boxShadow: 1,
                    p: 1,
                  }}
                >
                  <Typography
                    variant="subtitle2"
                    sx={{ mb: 1, textAlign: "center", fontWeight: 800 }}
                  >
                    {page.label}
                  </Typography>
                  <Box
                    sx={{
                      "& .fc": { fontSize: "0.82rem" },
                      "& .fc-scrollgrid": {
                        borderRadius: 2,
                        overflow: "hidden",
                      },
                      "& .fc-col-header-cell": { bgcolor: "inset" },
                      "& .fc-timegrid-slot": { height: "2.6rem" },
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
            borderRadius: 2,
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
              "& .fc-toolbar-title": { fontSize: "1.15rem", fontWeight: 800 },
              "& .fc-button": {
                borderRadius: "10px !important",
                textTransform: "none",
                fontWeight: 600,
                boxShadow: "none !important",
              },
              "& .fc-button-primary.fc-button-active, & .fc-button-primary:not(:disabled):active": {
                background: `${theme.palette.primary.main} !important`,
                color: `${theme.palette.primary.contrastText} !important`,
                border: "none !important",
              },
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
