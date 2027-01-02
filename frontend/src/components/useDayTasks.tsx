import { reportStorageFull, type ShowToast } from "../app/toast";
import { keepMissingEdit } from "../app/storage";
import { useTaskDeletion } from "./useTaskDeletion";
import { useTaskNotes } from "./useTaskNotes";
import { EditableNote } from "./EditableNote";
import { RecurringScopeDialog } from "./RecurringScopeDialog";
import { NoteMarkup } from "./NoteMarkup";
import dayjs from "dayjs";
import { Component, lazy, Suspense, type ReactNode, useEffect, useLayoutEffect, useRef, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Box,
  Button,
  Card,
  IconButton,
  Paper,
  Stack,
  Typography,
  useMediaQuery,
} from "@mui/material";
import { useTheme } from "@mui/material/styles";
import EditIcon from "@mui/icons-material/Edit";
import EventIcon from "@mui/icons-material/Event";
import MapIcon from "@mui/icons-material/Map";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import RepeatIcon from "@mui/icons-material/Repeat";
import FlagIcon from "@mui/icons-material/Flag";
import { TaskCheckbox } from "./TaskCheckbox";
import AddRoundedIcon from "@mui/icons-material/AddRounded";
import LocationOnOutlinedIcon from "@mui/icons-material/LocationOnOutlined";
import CheckCircleOutlineRoundedIcon from "@mui/icons-material/CheckCircleOutlineRounded";

import type { Task } from "../types";
import {
  calendarTasksForDate,
  taskLookForDate,
  type TaskLook,
} from "../app/taskLogic";
import { cardId, type DayTask } from "../app/calendarEvents";
import { finishStamp, isOurs, type HeldTick } from "../app/heldTicks";
import { buildPlan, daysBetween, findPlace, moveTask } from "../app/plan";
import { toPlainText } from "../app/noteMarkup";
import { formatPlanDate, formatTaskTime, ymd } from "../app/date";
import { TaskDialog } from "./TaskDialog";
import { ConfirmDeleteDialog } from "./ConfirmDeleteDialog";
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
import { priorityName } from "../app/priorities";
import { useCalendarImport } from "./useCalendarImport";
import { SyllabusImportDialog } from "../pages/SyllabusImportDialog";

const DayTimeline = lazy(() => import("./DayTimeline"));

class TimelineBoundary extends Component<{ children: ReactNode; fallback: ReactNode }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}

export type DayTaskProps = {
  tasks: Task[];
  getTasks: () => Task[];
  setTasks: (next: Task[]) => void;
  onTaskDialogVisibilityChange?: (open: boolean) => void;
  showToast?: ShowToast;
  reloadTasks?: () => Promise<void>;
  ensureTasksLoaded?: () => Promise<boolean>;
};

export function useDayTasks(selectedDay: string, props: DayTaskProps) {
  const { tasks, getTasks, setTasks, onTaskDialogVisibilityChange, showToast, reloadTasks } = props;
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const currentLanguage = i18n.resolvedLanguage?.startsWith("zh") ? "zh" : "en";

  const todayYmd = ymd(dayjs());
  const isTodayView = selectedDay === todayYmd;
  const overdueTasks = useMemo(
    () => isTodayView
      ? getOverdueTasks(tasks.map(normalizeTask), todayYmd).sort((a, b) => (a.emergency ?? 5) - (b.emergency ?? 5))
      : [],
    [isTodayView, tasks, todayYmd]
  );
  const overdueTaskIds = useMemo(() => new Set(overdueTasks.map((task) => task.id)), [overdueTasks]);

  const { allDayTasks, timedTasks, doneTasks } = useMemo(() => {
    const shown = calendarTasksForDate(tasks, selectedDay, todayYmd).filter((task) => !overdueTaskIds.has(task.id));
    const raw = shown.filter(task => task.look !== "done");
    const doneTasks = isTodayView
      ? buildPlan(tasks, todayYmd).done.map(({ task, occurrenceDate }) => ({ ...task, originalDay: occurrenceDate, look: "done" as const }))
      : shown.filter(task => task.look === "done");
    const allDay = raw
      .filter((t) => !t.startTime)
      .sort((a, b) => (a.emergency ?? 5) - (b.emergency ?? 5));
    const timed = raw
      .filter((t) => !!t.startTime)
      .sort((a, b) => a.startTime!.localeCompare(b.startTime!));

    return { allDayTasks: allDay, timedTasks: timed, doneTasks };
  }, [tasks, selectedDay, overdueTaskIds, todayYmd, isTodayView]);

  const past = selectedDay < todayYmd;
  const [doneOpen, setDoneOpen] = useState(past);
  const [overdueOpen, setOverdueOpen] = useState(true);
  const [detail, setDetail] = useState<string>();
  useEffect(() => {
    setDetail(undefined);
    setOverdueOpen(true);
  }, [selectedDay]);
  useEffect(() => { setDoneOpen(past); }, [selectedDay, past]);

  const deletion = useTaskDeletion(getTasks, setTasks, showToast, reloadTasks);
  const { noteEvents, editor, scopeRequest, setScopeRequest, toggleCheckbox, openNote } = useTaskNotes(getTasks, setTasks, selectedDay, id => {
    const task = [...allDayTasks, ...timedTasks, ...overdueTasks].find(item => cardId(item) === id);
    const override = task?.occurrenceOverrides?.[task && "originalDay" in task && typeof task.originalDay === "string" ? task.originalDay : selectedDay];
    return !task || !!override?.deleted || (!isScheduleOnly(task) && !!(task.completedAt || override?.completedAt));
  }, showToast, selectedDay);

  const editingNote = editor.edit?.id;
  useEffect(() => {
    if (editingNote) setDetail(editingNote);
  }, [editingNote]);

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

  const importButtonRef = useRef<HTMLButtonElement>(null);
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
      const kept = scope === "single" ? undefined : keepMissingEdit(task);
      if (kept === false) reportStorageFull(t("app.storageFull"), showToast);
      if (!kept) missing();
      else showToast?.(t("app.taskChangesRefused"), "warning");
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
      if (target) {
        nextFocus.current = [];
        target.focus();
        return;
      }
    }
  });

  function reopen(finish: HeldTick, follow = false) {
    const current = getTasks();
    const source = current.find(item => item.id === finish.id);
    if (!source) return missing();
    const recurring = isRecurringTask(source);
    if (recurring !== !!finish.occurrenceDate || !isOurs(current, finish)) {
      if (finishStamp(source, recurring ? finish.occurrenceDate : undefined)) showToast?.(t("note.changedElsewhere"), "info");
      return;
    }
    if (isScheduleOnly(source)) return;
    const next = reopenTaskInCollection(current, finish.id, { occurrenceDateYmd: finish.occurrenceDate });
    if (follow) {
      const overdue = isTodayView && getOverdueTasks(next.map(normalizeTask), todayYmd).some(item => item.id === finish.path);
      if (overdue) setOverdueOpen(true);
      nextFocus.current = overdue || calendarTasksForDate(next, selectedDay, todayYmd).some(item => cardId(item) === finish.path)
        ? ["day-check-" + finish.path] : neighbors(doneTasks, finish.path);
    }
    setTasks(next);
  }

  function neighbors(cards: DayTask[], path: string) {
    const index = cards.findIndex(item => cardId(item) === path);
    return [...cards.slice(index + 1), ...cards.slice(0, index).reverse()]
      .map(item => "day-check-" + cardId(item)).concat("today-add-task-button");
  }

  function tick(card: DayTask, look: TaskLook, overdue: boolean) {
    const { id, originalDay: occurrenceDate } = card;
    const path = cardId(card);
    const focused = document.activeElement?.id === "day-check-" + path;
    if (look === "done") {
      const completedAt = finishStamp(card, occurrenceDate);
      if (completedAt) reopen({ id, occurrenceDate, completedAt, path }, focused);
      return;
    }
    const current = getTasks();
    const task = current.find(item => item.id === id);
    if (!task) return missing();
    if (isScheduleOnly(task) || isRecurringTask(task) !== !!occurrenceDate || finishStamp(task, occurrenceDate)) return;
    if (!overdue && taskLookForDate(task, selectedDay, todayYmd, occurrenceDate) !== look) return;
    const completedAt = new Date().toISOString();
    const next = completeTaskInCollection(current, id, { occurrenceDateYmd: occurrenceDate, completedAt });
    if (past) setDoneOpen(true);
    if (focused) nextFocus.current = past && calendarTasksForDate(next, selectedDay, todayYmd).some(item => cardId(item) === path)
      ? ["day-check-" + path] : neighbors([...overdueTasks, ...allDayTasks, ...timedTasks], path);
    setTasks(next);
    showToast?.(t("toast.taskDone"), "success", {
      actionLabel: t("note.undo"), durationMs: 5000, onAction: () => reopen({ id, occurrenceDate, completedAt, path }),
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
    const day = task.originalDay ?? selectedDay;
    const source = normalizeTask(sourceTask);
    setEditing(getTaskOccurrenceSnapshotFromNormalizedTask(source, day) ??
      (isRecurringTask(source) ? { ...source, ...source.occurrenceOverrides?.[day] } : source));
    setDialogDay(day);
  }

  function checkbox(task: DayTask, inset = false) {
    const key = cardId(task);
    const look = task.look ?? "open";
    if (isScheduleOnly(task)) return null;
    return <TaskCheckbox id={"day-check-" + key} title={toPlainText(task.title)} checked={look === "done"}
      inputRef={inset ? input => {
        if (input && nextFocus.current[0] === input.id) {
          nextFocus.current = [];
          input.focus();
        }
      } : undefined}
      inset={inset} description={look === "done" || look === "missed" ? "day-status-" + key : undefined}
      onTick={() => tick(task, look, overdueTaskIds.has(task.id))} />;
  }

  function editNote(event: React.MouseEvent, task: DayTask) {
    if (task.look !== "done" && !scopeRequest) openNote(event, cardId(task), task, task.originalDay);
  }

  function details(task: DayTask) {
    const key = cardId(task);
    const canMove = task.look !== "done" && isOneTimeTask(task);
    return <Stack gap={1} sx={{ pb: 1, overflowWrap: "anywhere" }}>
      {isRecurringTask(task) && <Typography variant="body2">{getTaskTypeLabel(task)}</Typography>}
      {(task.description || editor.edit?.id === key) && <Typography component="div" variant="body2" sx={{ whiteSpace: "pre-wrap" }}>
        {task.look === "done" ? <NoteMarkup mode="note" source={task.description ?? ""} /> : <EditableNote
          id={key} source={task.description ?? ""} editor={editor} paused={!!scopeRequest}
          onToggleCheckbox={offset => toggleCheckbox(task, offset, task.originalDay)} />}
      </Typography>}
      {task.location && <Stack direction="row" alignItems="center" gap={0.5}>
        <LocationOnOutlinedIcon fontSize="small" />
        <Typography variant="body2">{task.location}</Typography>
      </Stack>}
      <Stack direction="row" flexWrap="wrap" gap={1}>
        <Button variant="outlined" startIcon={<EditIcon />} onClick={() => openTaskEditor(task)}>{t("common.edit")}</Button>
        {canMove && !isTodayView && <Button variant="outlined" color="secondary" startIcon={<EventIcon />}
          onClick={() => move(task.id, ymd(dayjs()))}>{t("today.toToday")}</Button>}
        {canMove && selectedDay !== ymd(dayjs().add(1, "day")) && <Button variant="outlined" color="secondary" startIcon={<EventIcon />}
          onClick={() => move(task.id, ymd(dayjs(selectedDay).add(1, "day")))}>{t("today.toTomorrow")}</Button>}
        {task.location && <Button variant="contained" color="secondary" startIcon={<MapIcon />}
          onClick={() => openMap(task)}>{t("today.map")}</Button>}
      </Stack>
    </Stack>;
  }

  function row(task: DayTask) {
    const key = cardId(task);
    const open = (editingNote ?? detail) === key;
    const overdue = overdueTaskIds.has(task.id);
    const look = task.look ?? "open";
    const urgent = task.emergency === 1 || task.emergency === 2;
    const missed = look === "missed" && daysBetween(task.type === "ONCE" ? task.endDate ?? selectedDay : selectedDay, todayYmd) < 30;
    const color = overdue ? "warning.main" : missed ? "missed" : look === "open" ? "text.primary" : "past";
    const metadata = overdue && task.date ? formatPlanDate(currentLanguage, todayYmd, task.date, task.endDate ?? task.date)
      : task.startTime && formatTaskTime(task.startTime, currentLanguage) + (task.endTime ? " – " + formatTaskTime(task.endTime, currentLanguage) : "");
    return <Card key={key} elevation={0} onDoubleClick={event => editNote(event, task)}
      sx={{ bgcolor: "transparent", backgroundImage: "none", borderRadius: 0, border: 0, borderBottom: 1, borderColor: "divider",
        overflow: "visible", boxShadow: "none",
        "&:hover": { transform: "none", boxShadow: "none" } }}>
      <Stack direction="row" alignItems="center" gap={0.5} sx={{ minHeight: 52 }}>
        {checkbox(task) ?? <Box aria-hidden sx={{ width: 44, ml: -1, flexShrink: 0, display: "grid", placeItems: "center", color: "text.secondary" }}>
          {isRecurringTask(task) ? <RepeatIcon /> : <EventIcon />}
        </Box>}
        <Box sx={{ flex: 1, minWidth: 0, py: 0.75, display: "flex", flexWrap: "wrap", alignItems: "center", columnGap: 0.5 }}>
        <Box sx={{ flex: "1 1 6rem", minWidth: 0, overflowWrap: "anywhere" }}>
          <Typography component="h3" sx={{ color, fontSize: "1.0625rem", lineHeight: 1.35, textDecoration: look === "done" ? "line-through" : undefined }}>
            <NoteMarkup source={task.title} mode="title" />
          </Typography>
          {(look === "missed" || look === "done") && <Typography id={"day-status-" + key} variant="body2"
            sx={look === "done" ? visuallyHidden : { color }}>{t("today." + look)}</Typography>}
        </Box>
        {(urgent || metadata) && <Box sx={{ ml: "auto", minWidth: 0, display: "flex", alignItems: "center", gap: 0.5 }}>
          {urgent && <FlagIcon role="img"
            titleAccess={t("priority.label", { value: priorityName(t, task.emergency) })}
            sx={{ flexShrink: 0, fontSize: 18, color: task.emergency === 1 ? theme.palette.flag : theme.palette.urgency[2].line }} />}
          {metadata && <Typography variant="body2" sx={{ color, overflowWrap: "anywhere", textAlign: "right" }}>{metadata}</Typography>}
        </Box>}
        </Box>
        <IconButton aria-label={t("plan.details", { title: toPlainText(task.title) })} aria-expanded={open}
          onClick={() => setDetail(open ? undefined : key)} sx={{ width: 44, height: 44 }}>
          <ExpandMoreIcon sx={{ transform: open ? "rotate(180deg)" : undefined }} />
        </IconButton>
      </Stack>
      {open && details(task)}
    </Card>;
  }

  function group(label: string, items: DayTask[], expanded = true, toggle?: () => void) {
    if (!items.length) return null;
    const title = label + " " + items.length;
    return <Box sx={{ mb: 2 }}>
      <Typography component="h2" variant="subtitle1" fontWeight={700}>
        {toggle ? <Button aria-expanded={expanded} onClick={toggle} color="inherit"
          sx={{ px: 0, minHeight: 44, font: "inherit" }}
          endIcon={<ExpandMoreIcon sx={{ transform: expanded ? "rotate(180deg)" : undefined }} />}>{title}</Button> : title}
      </Typography>
      {expanded && items.map(row)}
    </Box>;
  }

  function add() {
    setEditing(undefined);
    setEditingSourceTask(undefined);
    setDialogDay(selectedDay);
  }

  const wide = useMediaQuery(theme.breakpoints.up("lg"));
  const timedList = group(t("today.scheduled"), timedTasks);
  const list = (
    <Box {...noteEvents}>
      {![overdueTasks, allDayTasks, timedTasks, doneTasks].some(items => items.length) && (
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
            onClick={add}
            sx={{ mt: 1, borderRadius: 2.5 }}
          >
            {t("today.addTask")}
          </Button>
        </Paper>
      )}
      <Box id="today-task-list" sx={{ "&:has(.fc)": {
        display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1.25fr)", columnGap: 3,
        gridTemplateRows: "auto auto auto 1fr", alignItems: "start",
      } }}>
        {group(t("today.overdue"), overdueTasks, overdueOpen, () => setOverdueOpen(!overdueOpen))}
        {group(t("today.allDay"), allDayTasks)}
        {wide && timedTasks.length ? <TimelineBoundary fallback={timedList}>
          <Suspense fallback={timedList}>
            <DayTimeline key={selectedDay} tasks={tasks} day={selectedDay} today={todayYmd} timed={timedTasks}
              row={row} checkbox={checkbox} details={details} editNote={editNote} />
          </Suspense>
        </TimelineBoundary> : timedList}
        {group(t("today.done"), doneTasks, doneOpen, () => setDoneOpen(!doneOpen))}
      </Box>
    </Box>
  );

  const windows = (
    <>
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
    </>
  );
  const openCount = overdueTasks.length + [...allDayTasks, ...timedTasks].filter(task => task.look === "open" || task.look === "missed").length;
  return { list, windows, add, calendar, importButtonRef, setSyllabusDialogOpen, openCount };
}
