// INPUT: task collection, retained completion history, and selected date route state
// OUTPUT: Today view with grouped tasks and task action dialogs
// EFFECT: Drives the daily planning feature, including completion, rescheduling, map launch, and task CRUD flows
import type { ShowToast } from "../app/toast";
import { useTaskDeletion } from "../components/useTaskDeletion";
import { useTaskNotes } from "../components/useTaskNotes";
import { EditableNote } from "../components/EditableNote";
import { RecurringScopeDialog } from "../components/RecurringScopeDialog";
import { NoteMarkup } from "../components/NoteMarkup";
import dayjs from "dayjs";
import { useEffect, useLayoutEffect, useRef, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  Box,
  Button,
  Card,
  CardContent,
  Checkbox,
  Chip,
  IconButton,
  Paper,
  Stack,
  Typography,
} from "@mui/material";
import { useTheme } from "@mui/material/styles";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import ArrowForwardIcon from "@mui/icons-material/ArrowForward";
import EditIcon from "@mui/icons-material/Edit";
import EventIcon from "@mui/icons-material/Event";
import MapIcon from "@mui/icons-material/Map";
import AccessTimeIcon from "@mui/icons-material/AccessTime";
import AddRoundedIcon from "@mui/icons-material/AddRounded";
import UploadFileRoundedIcon from "@mui/icons-material/UploadFileRounded";
import SchoolRoundedIcon from "@mui/icons-material/SchoolRounded";
import TodayRoundedIcon from "@mui/icons-material/TodayRounded";
import LocationOnOutlinedIcon from "@mui/icons-material/LocationOnOutlined";
import CheckCircleOutlineRoundedIcon from "@mui/icons-material/CheckCircleOutlineRounded";

import type { Task } from "../types";
import {
  productivityStatsForDate,
  calendarTasksForDate,
  taskLookForDate,
  type TaskLook,
} from "../app/taskLogic";
import { findPlace, moveTask } from "../app/plan";
import { toPlainText } from "../app/noteMarkup";
import { formatPlanDate, formatTaskTime, toYmd, ymd } from "../app/date";
import { TaskDialog } from "../components/TaskDialog";
import { ConfirmDeleteDialog } from "../components/ConfirmDeleteDialog";
import {
  completeTaskInCollection,
  reopenTaskInCollection,
  getOverdueTasks,
  getRepeatFrequency,
  getTaskOccurrenceSnapshotFromNormalizedTask,
  isOneTimeTask,
  isRecurringTask,
  isScheduleOnly,
  isAfterDeadline,
  normalizeTask,
  saveTaskCollection,
  type TaskSaveScope,
} from "../app/tasks";
import { visuallyHidden } from "@mui/utils";
import { priorityName, getPriority, getPriorityColors } from "../app/priorities";
import { useCalendarImport } from "../components/useCalendarImport";
import { SyllabusImportDialog } from "./SyllabusImportDialog";

function cardId(task: Task & { originalDay?: string }) {
  return task.originalDay ? task.id + "::" + task.originalDay : task.id;
}

export function TodayPage(props: {
  tasks: Task[];
  getTasks?: () => Task[];
  setTasks: (next: Task[]) => void;
  onTaskDialogVisibilityChange?: (open: boolean) => void;
  showToast?: ShowToast;
  reloadTasks?: () => Promise<void>;
  ensureTasksLoaded?: () => Promise<boolean>;
}) {
  const { tasks, setTasks, onTaskDialogVisibilityChange, showToast, reloadTasks } = props;
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const [searchParams, setSearchParams] = useSearchParams();
  const urlDate = searchParams.get("date");
  const currentLanguage = i18n.resolvedLanguage?.startsWith("zh") ? "zh" : "en";

  const todayYmd = ymd(dayjs());
  const selectedDay = toYmd(urlDate) || todayYmd;

  function updateSelectedDay(nextDay: string) {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set("date", nextDay);
      return next;
    });
  }

  const title = useMemo(() => {
    return new Intl.DateTimeFormat(currentLanguage, {
      weekday: "long",
      month: "short",
      day: "numeric",
    }).format(dayjs(selectedDay).toDate());
  }, [currentLanguage, selectedDay]);

  const isTodayView = selectedDay === todayYmd;
  const overdueTasks = useMemo(
    () => isTodayView
      ? getOverdueTasks(tasks.map(normalizeTask), todayYmd).sort((a, b) => (a.emergency ?? 5) - (b.emergency ?? 5))
      : [],
    [isTodayView, tasks, todayYmd]
  );
  const overdueTaskIds = useMemo(() => new Set(overdueTasks.map((task) => task.id)), [overdueTasks]);

  const { allDayTasks, timedTasks } = useMemo(() => {
    const raw = calendarTasksForDate(tasks, selectedDay, todayYmd).filter((task) => !overdueTaskIds.has(task.id));
    const allDay = raw
      .filter((t) => !t.startTime)
      .sort((a, b) => (a.emergency ?? 5) - (b.emergency ?? 5));
    const timed = raw
      .filter((t) => !!t.startTime)
      .sort((a, b) => a.startTime!.localeCompare(b.startTime!));

    return { allDayTasks: allDay, timedTasks: timed };
  }, [tasks, selectedDay, overdueTaskIds, todayYmd]);

  const completedTaskCount = useMemo(
    () => productivityStatsForDate(tasks, selectedDay).completedCount,
    [tasks, selectedDay]
  );

  const latestTasks = useRef(props.tasks);
  useLayoutEffect(() => { latestTasks.current = props.tasks; }, [props.tasks]);
  const getTasks = props.getTasks ?? (() => latestTasks.current);
  const deletion = useTaskDeletion(getTasks, setTasks, showToast, reloadTasks);
  const { noteEvents, editor, scopeRequest, setScopeRequest, toggleCheckbox, openNote } = useTaskNotes(getTasks, setTasks, selectedDay, id => {
    const task = [...allDayTasks, ...timedTasks, ...overdueTasks].find(item => cardId(item) === id);
    const override = task?.occurrenceOverrides?.[task && "originalDay" in task && typeof task.originalDay === "string" ? task.originalDay : selectedDay];
    return !task || !!override?.deleted || (!isScheduleOnly(task) && !!(task.completedAt || override?.completedAt));
  }, showToast, selectedDay);

  const activeCount = overdueTasks.length + [...allDayTasks, ...timedTasks]
    .filter(task => task.look === "open" || task.look === "missed" || task.look === "old").length;
  const [dialogDay, setDialogDay] = useState<string>();
  const dialogOpen = !!dialogDay;
  const [editing, setEditing] = useState<Task | undefined>();
  const [editingSourceTask, setEditingSourceTask] = useState<Task | undefined>();
  const [deleteTask, setDeleteTask] = useState<{
    task: Task;
    scope: TaskSaveScope;
    occurrenceDateYmd?: string;
  } | undefined>();
  const openQuestion = useRef(deleteTask);
  useEffect(() => { openQuestion.current = deleteTask; }, [deleteTask]);
  const [syllabusDialogOpen, setSyllabusDialogOpen] = useState(false);

  const importButtonRef = useRef<HTMLLabelElement>(null);
  const calendar = useCalendarImport({ importButtonRef, getTasks, ensureTasksLoaded: props.ensureTasksLoaded, showToast,
    save(items, current) {
      const ids = new Set(items.map(item => item.id));
      setTasks([...current.filter(item => !ids.has(item.id)), ...items]);
    },
  });

  useEffect(() => {
    onTaskDialogVisibilityChange?.(dialogOpen || calendar.open);
    return () => {
      onTaskDialogVisibilityChange?.(false);
    };
  }, [dialogOpen, calendar.open, onTaskDialogVisibilityChange]);

  function closeTaskEditor() {
    setDialogDay(undefined);
    setEditing(undefined);
    setEditingSourceTask(undefined);
  }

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
        occurrenceDateYmd: dialogDay,
      });
    if (next === current) {
      showToast?.(t("toast.taskAlreadyDeleted"), "info");
      closeTaskEditor();
      return false;
    }
    setTasks(next);
    closeTaskEditor();
  }

  function handleTaskSave(task: Task, scope: TaskSaveScope = "series") {
    const isEditing = !!editing;
    if (upsert(task, scope) === false) return;
    showToast?.(isEditing ? t("toast.taskUpdated") : t("toast.taskCreated"));
  }

  function remove(taskId: string, scope: TaskSaveScope, occurrenceDateYmd?: string) {
    const current = getTasks();
    setDeleteTask(undefined);
    closeTaskEditor();
    const source = current.find(task => task.id === taskId);
    if (!source) return missing();
    if (scope === "single" && !isRecurringTask(source)) return changedElsewhere();
    deletion.remove(source, scope, occurrenceDateYmd);
  }

  async function removeSyllabusBatch(batchId: string) {
    const question = deleteTask;
    if (!(await deletion.removeSyllabus(batchId)) || openQuestion.current !== question) return;
    setDeleteTask(undefined);
    closeTaskEditor();
  }

  function missing() {
    showToast?.(t("toast.taskAlreadyDeleted"), "info");
  }

  const nextFocus = useRef<string[]>([]);
  useLayoutEffect(() => {
    for (const id of nextFocus.current) {
      const target = document.getElementById(id);
      if (target) { target.focus(); break; }
    }
    nextFocus.current = [];
  });

  function tick(card: Task & { originalDay?: string }, look: TaskLook, overdue: boolean) {
    const id = card.id;
    const current = getTasks();
    const task = current.find(item => item.id === id);
    if (!task) return missing();
    const occurrenceDateYmd = isRecurringTask(task) ? card.originalDay ?? selectedDay : undefined;
    if (isScheduleOnly(task)) return;
    if (!overdue && taskLookForDate(task, selectedDay, todayYmd, card.originalDay) !== look) return;
    if (look === "done") {
      setTasks(reopenTaskInCollection(current, id, { occurrenceDateYmd }));
      return;
    }
    if (look === "open" && document.activeElement?.id === "day-check-" + cardId(card)) {
      const cards = [...overdueTasks, ...allDayTasks, ...timedTasks];
      const index = cards.findIndex(item => cardId(item) === cardId(card));
      nextFocus.current = [...cards.slice(index + 1), ...cards.slice(0, index).reverse()]
        .map(item => "day-check-" + cardId(item)).concat("today-add-task-button");
    }
    setTasks(completeTaskInCollection(current, id, { occurrenceDateYmd }));
    showToast?.(t("toast.taskDone"), "success", {
      actionLabel: t("note.undo"), durationMs: 5000, onAction: () => {
        const latest = getTasks();
        if (!latest.some(item => item.id === id)) return missing();
        setTasks(reopenTaskInCollection(latest, id, { occurrenceDateYmd }));
      },
    });
  }

  function move(id: string, date: string) {
    const current = getTasks();
    const task = current.find(item => item.id === id);
    if (!task) return missing();
    if (!isOneTimeTask(task)) return;
    const source = normalizeTask(task);
    const moved = moveTask(source, { date }, ymd(dayjs()));
    if (moved === source) return;
    if (isAfterDeadline(moved, source)) {
      showToast?.(t("plan.moveRefused", { date: formatPlanDate(currentLanguage, ymd(dayjs()), moved.deadline!) }), "warning", {
        durationMs: 5000, actionLabel: t("common.edit"), onAction: () => openTaskEditor(task),
      });
      return;
    }
    setTasks(current.map(item => item.id === id ? { ...moved, updatedAt: new Date().toISOString() } : item));
  }

  function getTaskTypeLabel(task: Task) {
    const frequency = getRepeatFrequency(task);
    if (frequency === "DAILY") return t("today.taskTypes.daily");
    if (frequency === "WEEKLY") return t("today.taskTypes.weekly");
    if (frequency === "MONTHLY") return t("today.taskTypes.monthly");
    if (frequency === "YEARLY") return t("today.taskTypes.yearly");
    return t("today.taskTypes.once");
  }

  const openMap = (task: Task) => {
    if (!task.location) return;
    const query = encodeURIComponent(task.location);
    let url = "";

    if (task.mapProvider === "apple") {
      url = `https://maps.apple.com/?q=${query}`;
    } else if (task.mapProvider === "baidu") {
      url = `https://api.map.baidu.com/geocoder?address=${query}&output=html`;
    } else {
      url = `https://maps.google.com/?q=${query}`;
    }

    window.open(url, "_blank");
  };

  function openTaskEditor(task: Task & { originalDay?: string }) {
    const sourceTask = getTasks().find((item) => item.id === task.id);
    if (!sourceTask) return missing();
    setEditingSourceTask(sourceTask);
    setEditing(getTaskOccurrenceSnapshotFromNormalizedTask(normalizeTask(sourceTask), task.originalDay ?? selectedDay) ?? normalizeTask(sourceTask));
    setDialogDay(task.originalDay ?? selectedDay);
  }

  const renderTaskCard = (task: Task & { look?: TaskLook; originalDay?: string }, options: { overdue?: boolean } = {}) => {
    const key = cardId(task);
    const look = task.look ?? "open";
    const muted = look !== "open" && look !== "missed";
    const level = getPriority(theme, task.emergency);
    const color = muted ? theme.palette.past : level.line;
    const chip = muted
      ? { bg: theme.palette.pastChip, text: theme.palette.pastInk }
      : getPriorityColors(theme, { emergency: task.emergency });
    const isTomorrow = selectedDay === ymd(dayjs().add(1, "day"));

    return (
      <Card
        key={key}
        onDoubleClick={event => { if (look !== "done" && !scopeRequest) openNote(event, key, task, task.originalDay); }}
        sx={{
          mb: 1.25,
          position: "relative",
          overflow: "hidden",
          transition: "transform 180ms ease, box-shadow 180ms ease",
          "&:hover": {
            transform: editor.edit?.id === key ? "none" : "translateY(-2px)",
            boxShadow: 1,
          },
          "&::before": {
            content: '""',
            position: "absolute",
            left: 0,
            top: 0,
            bottom: 0,
            width: 6,
            bgcolor: color,
          },
          border: look === "missed" ? `2px solid ${theme.palette.missed}` : undefined,
          bgcolor: muted ? "pastCard" : "background.paper",
          color: muted ? "past" : "text.primary",
        }}
      >
        <CardContent sx={{ p: "16px !important", pl: "22px !important" }}>
          <Stack
            direction={{ xs: "column", sm: "row" }}
            justifyContent="space-between"
            alignItems={{ xs: "flex-start", sm: "center" }}
            spacing={2}
          >
            <Box sx={{ position: "relative", pl: isScheduleOnly(task) ? 0 : "36px", maxWidth: "100%", minWidth: 0, flexGrow: 1, overflowWrap: "anywhere" }}>
              {!isScheduleOnly(task) && <Checkbox checked={look === "done"} inputProps={{ id: "day-check-" + key, "aria-label": toPlainText(task.title),
                  "aria-describedby": look === "done" || look === "missed" ? "day-status-" + key : undefined }}
                onChange={event => { if ((event.nativeEvent as UIEvent).detail <= 1) tick(task, look, !!options.overdue); }}
                sx={{ position: "absolute", left: -12, top: -8, width: 44, height: 44 }} />}
              <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                <Typography
                  component="h3" variant="h6"
                  sx={{
                    wordBreak: "break-word",
                    fontSize: { xs: "1rem", sm: "1.1rem" },
                    fontWeight: 700,
                  }}
                >
                  <NoteMarkup source={task.title} mode="title" />
                </Typography>
                <Chip
                  label={getTaskTypeLabel(task)}
                  size="small"
                  sx={{
                    height: 22,
                    bgcolor: muted ? "background.paper" : "inset",
                    color: muted ? "past" : level.text,
                    fontWeight: 700,
                    fontSize: "0.75rem",
                  }}
                />
                {look === "missed" && <Chip size="small" id={"day-status-" + key} label={t("today.missed")} />}
                {look === "done" && <Box component="span" id={"day-status-" + key} sx={visuallyHidden}>{t("today.done")}</Box>}
                {options.overdue && (
                  <Chip
                    label={t("today.overdue")}
                    size="small"
                    color="warning"
                    sx={{
                      height: 22,
                      fontWeight: 800,
                      fontSize: "0.75rem",
                    }}
                  />
                )}
                <Chip
                  label={priorityName(t, task.emergency)}
                  size="small"
                  sx={{
                    height: 22,
                    bgcolor: chip.bg,
                    color: chip.text,
                    fontWeight: 700,
                    fontSize: "0.75rem",
                  }}
                />
              </Stack>

              {task.startTime && (
                <Stack direction="row" alignItems="center" spacing={0.75} sx={{ mt: 0.75 }}>
                  <AccessTimeIcon sx={{ fontSize: 16, color }} />
                  <Typography
                    variant="body2"
                    fontWeight={700}
                    sx={{ fontSize: { xs: "0.85rem", sm: "0.9rem" }, color: "text.primary" }}
                  >
                    {formatTaskTime(task.startTime, currentLanguage)}
                    {task.endTime && ` – ${formatTaskTime(task.endTime, currentLanguage)}`}
                  </Typography>
                </Stack>
              )}

              {(task.description || editor.edit?.id === key) && (
                <Typography component="div"
                  variant="body2"
                  color="text.secondary"
                  sx={{
                    mt: 0.75,
                    whiteSpace: "pre-wrap",
                    fontSize: { xs: "0.82rem", sm: "0.88rem" },
                  }}
                >
                  {look === "done" ? <NoteMarkup mode="note" source={task.description ?? ""} /> : <EditableNote
                    id={key}
                    source={task.description ?? ""}
                    editor={editor}
                    paused={!!scopeRequest}
                    onToggleCheckbox={offset => toggleCheckbox(task, offset, task.originalDay)}
                  />}
                </Typography>
              )}

              {task.location && (
                <Stack direction="row" alignItems="center" spacing={0.5} sx={{ mt: 0.75 }}>
                  <LocationOnOutlinedIcon sx={{ fontSize: 16, color: "text.secondary" }} />
                  <Typography
                    variant="body2"
                    color="text.secondary"
                    sx={{ fontSize: { xs: "0.82rem", sm: "0.88rem" } }}
                  >
                    {task.location}
                  </Typography>
                </Stack>
              )}
            </Box>

            <Stack
              direction="row"
              spacing={1}
              flexWrap="wrap"
              useFlexGap
              sx={{ mt: { xs: 1, sm: 0 }, flexShrink: 0, maxWidth: "100%" }}
            >
              <Button
                size="small"
                variant="outlined"
                startIcon={<EditIcon />}
                onClick={() => openTaskEditor(task)}
                sx={{ borderRadius: 2 }}
              >
                {t("common.edit")}
              </Button>
              {look !== "done" && isOneTimeTask(task) && !isTodayView && (
                <Button
                  size="small"
                  variant="outlined"
                  color="secondary"
                  startIcon={<EventIcon />}
                  onClick={() => move(task.id, ymd(dayjs()))}
                  sx={{ borderRadius: 2 }}
                >
                  {t("today.toToday")}
                </Button>
              )}
              {look !== "done" && isOneTimeTask(task) && !isTomorrow && (
                <Button
                  size="small"
                  variant="outlined"
                  color="secondary"
                  startIcon={<EventIcon />}
                  onClick={() => move(task.id, ymd(dayjs(selectedDay).add(1, "day")))}
                  sx={{ borderRadius: 2 }}
                >
                  {t("today.toTomorrow")}
                </Button>
              )}
              {task.location && (
                <Button
                  size="small"
                  variant="contained"
                  color="secondary"
                  startIcon={<MapIcon />}
                  onClick={() => openMap(task)}
                  sx={{ borderRadius: 2 }}
                >
                  {t("today.map")}
                </Button>
              )}
            </Stack>
          </Stack>
        </CardContent>
      </Card>
    );
  };

  return (
    <Box {...noteEvents}
      sx={{
        width: "100%",
        maxWidth: "lg",
        minHeight: "100dvh",
        mx: "auto",
        px: { xs: 2, md: 3 },
        pt: { xs: 1, sm: 2, md: 3 },
        pb: { xs: "calc(64px + env(safe-area-inset-bottom))", md: 3 },
        overflowX: "hidden",
      }}
    >
      <Paper
        elevation={0}
        sx={{
          mb: 2.5,
          p: { xs: 2, sm: 2.5 },
          border: "1px solid",
          borderColor: "divider",
          bgcolor: "background.paper",
        }}
      >
        <Stack
          direction={{ xs: "column", md: "row" }}
          justifyContent="space-between"
          alignItems={{ xs: "stretch", md: "center" }}
          gap={{ xs: 2, sm: 3 }}
          flexWrap="wrap"
        >
          <Stack direction="row" alignItems="center" spacing={1.25} sx={{ width: "max-content", maxWidth: "100%" }}>
            <IconButton
              aria-label={t("today.previousDay")}
              onClick={() => updateSelectedDay(ymd(dayjs(selectedDay).subtract(1, "day")))}
              sx={{
                bgcolor: "background.paper",
                border: "1px solid",
                borderColor: "divider",
                "&:hover": { bgcolor: "inset" },
              }}
            >
              <ArrowBackIcon />
            </IconButton>
            <Box sx={{ minWidth: { xs: 0, sm: 180 }, textAlign: "center" }}>
              <Typography
                variant="caption"
                color="text.secondary"
                sx={{ display: "block", textTransform: "uppercase", letterSpacing: 1, fontWeight: 700 }}
              >
                {isTodayView ? t("nav.today") : ""}
              </Typography>
              <Typography
                component="h2" variant="h6"
                fontWeight={800}
                sx={{ fontSize: { xs: "1.05rem", sm: "1.35rem" }, lineHeight: 1.15, overflowWrap: "anywhere" }}
              >
                {title}
              </Typography>
            </Box>
            <IconButton
              aria-label={t("today.nextDay")}
              onClick={() => updateSelectedDay(ymd(dayjs(selectedDay).add(1, "day")))}
              sx={{
                bgcolor: "background.paper",
                border: "1px solid",
                borderColor: "divider",
                "&:hover": { bgcolor: "inset" },
              }}
            >
              <ArrowForwardIcon />
            </IconButton>
          </Stack>

          <Stack direction="row" spacing={1} flexWrap="wrap" justifyContent="center" useFlexGap
            sx={{ width: "max-content", maxWidth: "100%", "& .MuiButton-root": { maxWidth: "100%", overflowWrap: "anywhere" } }}>
            <Button
              variant="outlined"
              startIcon={<TodayRoundedIcon />}
              onClick={() => updateSelectedDay(ymd(dayjs()))}
              sx={{ borderRadius: 2.5 }}
            >
              {t("today.goToToday")}
            </Button>
            <Button
              component="label"
              ref={importButtonRef}
              disabled={calendar.busy}
              variant="outlined"
              startIcon={<UploadFileRoundedIcon />}
              sx={{ borderRadius: 2.5 }}
            >
              {t("today.importIcs")}
              <input
                hidden
                disabled={calendar.busy}
                type="file"
                accept=".ics,text/calendar"
                aria-label={t("today.importIcsInput")}
                onChange={(event) => {
                  void calendar.read(event.currentTarget.files?.[0] ?? null);
                  event.currentTarget.value = "";
                }}
              />
            </Button>
            <Button
              variant="outlined"
              startIcon={<SchoolRoundedIcon />}
              onClick={() => setSyllabusDialogOpen(true)}
              sx={{ borderRadius: 2.5 }}
            >
              {t("syllabus.importButton")}
            </Button>
            <Button
              id="today-add-task-button"
              variant="contained"
              startIcon={<AddRoundedIcon />}
              onClick={() => {
                setEditing(undefined);
                setEditingSourceTask(undefined);
                setDialogDay(selectedDay);
              }}
              sx={{ borderRadius: 2.5 }}
            >
              {t("today.addTask")}
            </Button>
          </Stack>
        </Stack>
      </Paper>

      <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap" sx={{ mb: 2 }}>
        <Chip
          label={t("today.activeCount", { count: activeCount })}
          sx={{
            fontWeight: 700,
            bgcolor: "panel",
            color: "primary.main",
            border: "1px solid",
            borderColor: "primary.main",
          }}
        />
        <Chip
          label={t("today.completedCount", { count: completedTaskCount })}
          variant="outlined"
          sx={{
            fontWeight: 700,
            color: "success.main",
            borderColor: "success.main",
            bgcolor: "panel",
          }}
        />
      </Stack>

      {overdueTasks.length === 0 && allDayTasks.length === 0 && timedTasks.length === 0 ? (
        <Paper
          id="today-empty-state"
          elevation={0}
          sx={{
            mt: 4,
            textAlign: "center",
            py: 8,
            border: "1px dashed",
            borderColor: "divider",
            bgcolor: "background.paper",
          }}
        >
          <Box sx={{ color: "text.disabled", mb: 1.5, display: "flex", justifyContent: "center" }}>
            <CheckCircleOutlineRoundedIcon sx={{ fontSize: 48 }} />
          </Box>
          <Typography component="h2" variant="h6" color="text.secondary" sx={{ fontWeight: 600, mb: 1 }}>
            {t("today.noTasks")}
          </Typography>
          <Button
            id="today-empty-add-task-button"
            variant="contained"
            startIcon={<AddRoundedIcon />}
            onClick={() => {
              setEditing(undefined);
              setEditingSourceTask(undefined);
              setDialogDay(selectedDay);
            }}
            sx={{ mt: 1, borderRadius: 2.5 }}
          >
            {t("today.addTask")}
          </Button>
        </Paper>
      ) : (
        <Box id="today-task-list">
          {overdueTasks.length > 0 && (
            <Box sx={{ mb: 3 }}>
              <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 1.5 }}>
                <Box sx={{ width: 3, height: 14, borderRadius: 1.5, bgcolor: "warning.main", flexShrink: 0 }} />
                <Typography
                  variant="caption"
                  sx={{
                    fontWeight: 800,
                    textTransform: "uppercase",
                    letterSpacing: 1.2,
                    color: "text.secondary",
                    flexShrink: 0,
                    fontSize: { xs: "0.75rem", sm: "0.8rem" },
                  }}
                >
                  {t("today.overdue")}
                </Typography>
                <Box sx={{ flex: 1, height: "1px", bgcolor: "divider" }} />
                <Typography variant="caption" sx={{ color: "text.secondary", fontWeight: 700 }}>
                  {overdueTasks.length}
                </Typography>
              </Box>
              {overdueTasks.map((task) => renderTaskCard(task, { overdue: true }))}
            </Box>
          )}

          {allDayTasks.length > 0 && (
            <Box sx={{ mb: 3 }}>
              <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 1.5 }}>
                <Box sx={{ width: 3, height: 14, borderRadius: 1.5, bgcolor: "primary.light", flexShrink: 0 }} />
                <Typography
                  variant="caption"
                  sx={{
                    fontWeight: 800,
                    textTransform: "uppercase",
                    letterSpacing: 1.2,
                    color: "text.secondary",
                    flexShrink: 0,
                    fontSize: { xs: "0.75rem", sm: "0.8rem" },
                  }}
                >
                  {t("today.allDay")}
                </Typography>
                <Box sx={{ flex: 1, height: "1px", bgcolor: "divider" }} />
                <Typography variant="caption" sx={{ color: "text.secondary", fontWeight: 700 }}>
                  {allDayTasks.length}
                </Typography>
              </Box>
              {allDayTasks.map((task) => renderTaskCard(task))}
            </Box>
          )}

          {timedTasks.length > 0 && (
            <Box>
              <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 1.5 }}>
                <Box sx={{ width: 3, height: 14, borderRadius: 1.5, bgcolor: "secondary.main", flexShrink: 0 }} />
                <Typography
                  variant="caption"
                  sx={{
                    fontWeight: 800,
                    textTransform: "uppercase",
                    letterSpacing: 1.2,
                    color: "text.secondary",
                    flexShrink: 0,
                    fontSize: { xs: "0.75rem", sm: "0.8rem" },
                  }}
                >
                  {t("today.scheduled")}
                </Typography>
                <Box sx={{ flex: 1, height: "1px", bgcolor: "divider" }} />
                <Typography variant="caption" sx={{ color: "text.secondary", fontWeight: 700 }}>
                  {timedTasks.length}
                </Typography>
              </Box>
              {timedTasks.map((task) => renderTaskCard(task))}
            </Box>
          )}
        </Box>
      )}

      <RecurringScopeDialog open={!!scopeRequest} occurrenceDateYmd={selectedDay}
        onCancel={() => setScopeRequest(undefined)} onChoose={scope => {
          scopeRequest?.choose(scope);
          setScopeRequest(undefined);
        }} />
      <TaskDialog
        open={dialogOpen}
        mode={editing ? "edit" : "create"}
        task={editing}
        getTasks={getTasks}
        occurrenceDateYmd={editing ? dialogDay : undefined}
        defaultDateYmd={dialogDay ?? selectedDay}
        onClose={() => {
          closeTaskEditor();
        }}
        onSave={handleTaskSave}
        onDelete={(id, scope = "series") => {
          const task = getTasks().find((item) => item.id === id);
          if (!task) return missing();
          if (scope === "single" && !isRecurringTask(task)) return changedElsewhere();
          setDeleteTask({
            task,
            scope,
            occurrenceDateYmd: dialogDay,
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
      {calendar.dialog}
      <SyllabusImportDialog
        getTasks={getTasks}
        open={syllabusDialogOpen}
        onClose={() => setSyllabusDialogOpen(false)}
        onImportSuccess={() => void reloadTasks?.()}
        showToast={(msg, sev) => showToast?.(msg, sev)}
      />
    </Box>
  );
}
