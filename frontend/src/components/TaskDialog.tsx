// INPUT: task editing state, default date, and task callbacks
// OUTPUT: task editor dialog for create and edit flows
// EFFECT: Builds or updates one-time and repeating task records, including recurrence setup and recurring edit scope choices
import CloseIcon from "@mui/icons-material/Close";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import { priorityName } from "../app/priorities";
import dayjs from "dayjs";
import {
  Box,
  Button,
  Checkbox,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  FormControlLabel,
  IconButton,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
  useMediaQuery,
  useTheme,
} from "@mui/material";
import { NotifySelect } from "./NotifySelect";
import { NotificationSettingsContext, notifyChoice, minutesOf, type NotifyChoice } from "../app/notifyBefore";
import { useContext, useEffect, useId, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { QuestionDialog } from "./QuestionDialog";
import { RecurringScopeDialog } from "./RecurringScopeDialog";
import type { RepeatFrequency, TaskHorizon, Task, TaskRecurrence } from "../types";
import { formatPlanDate, weekdayISO } from "../app/date";
import { toPlainText } from "../app/noteMarkup";
import { findPlace, listParents } from "../app/plan";
import { here, nextRepeatStart, repeatSettings, repeatZone, timeHere, zoneName, sameSchedule, shownTask, storedTask } from "../app/timeZones";
import { isTime, listTaskProblems } from "../app/taskRules";
import { shownRepetition, isScheduleOnly, MAX_REPEAT_INTERVAL, newOneTimeTask, getRepeatFrequency, getRepeatLabelKey, normalizeTask, type TaskSaveScope } from "../app/tasks";

type Mode = "create" | "edit";

const INTERVAL_OPTIONS = Array.from({ length: MAX_REPEAT_INTERVAL }, (_, index) => index + 1);
const MONTH_DAY_OPTIONS = Array.from({ length: 31 }, (_, index) => index + 1);

function findParents(tasks: Task[], id: string) {
  const today = dayjs().format("YYYY-MM-DD");
  return { current: findPlace(tasks, today, id)?.link, options: listParents(tasks, today, id) };
}

export function TaskDialog(props: {
  open: boolean;
  mode: Mode;
  defaultDateYmd: string;
  defaultEndDateYmd?: string;
  defaultStartTime?: string;
  defaultEndTime?: string;
  task?: Task;
  unsaved?: boolean;
  getTasks?: () => Task[];
  occurrenceDateYmd?: string;
  onClose: () => void;
  onSave: (task: Task, scope?: TaskSaveScope) => void;
  onDelete?: (id: string, scope?: TaskSaveScope) => void;
}) {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down("sm") + ", (max-height: 500px)");
  const [dialog, setDialog] = useState<HTMLDivElement | null>(null);
  const more = useRef<HTMLDivElement>(null);
  const wasOpen = useRef(false);
  const moreId = useId();
  const [expanded, setExpanded] = useState(false);
  const [picked, setPicked] = useState(false);

  useEffect(() => {
    const viewport = window.visualViewport;
    if (!props.open || !isMobile || !viewport || !dialog) return;
    let height = viewport.height;
    const fit = () => {
      if (viewport.scale !== 1) return;
      dialog.style.setProperty("height", viewport.height + "px");
      dialog.style.setProperty("top", viewport.offsetTop + "px");
      const field = document.activeElement;
      if (height > viewport.height && field instanceof HTMLElement && dialog.contains(field)) {
        field.scrollIntoView?.({ block: "nearest" });
      }
      height = viewport.height;
    };
    fit();
    viewport.addEventListener("resize", fit);
    viewport.addEventListener("scroll", fit);
    return () => {
      viewport.removeEventListener("resize", fit);
      viewport.removeEventListener("scroll", fit);
      dialog.style.removeProperty("height");
      dialog.style.removeProperty("top");
    };
  }, [props.open, isMobile, dialog]);

  const base = useMemo(() => {
    if (props.mode === "edit" && props.task) {
      const normalized = normalizeTask(props.task);
      return {
        ...normalized,
        emergency: normalized.emergency ?? 5,
        ...(props.unsaved && { deadlineNotice: props.task.deadlineNotice, notifyBefore: props.task.notifyBefore, startTime: props.task.startTime, endTime: props.task.endTime,
          timeZone: props.task.timeZone, timeMode: props.task.timeMode }),
      };
    }

    const task = newOneTimeTask(props.open ? dayjs(props.defaultDateYmd || undefined).format("YYYY-MM-DD") : null);
    return { ...task, endDate: props.defaultEndDateYmd || task.endDate,
      startTime: props.defaultStartTime || "", endTime: props.defaultEndTime || "" };
  }, [props.defaultDateYmd, props.defaultEndDateYmd, props.defaultEndTime, props.defaultStartTime, props.mode, props.open, props.task, props.unsaved]);

  const account = useContext(NotificationSettingsContext).notifyBefore;
  const [notification, setNotification] = useState<NotifyChoice>();
  const day = props.occurrenceDateYmd && base.type === "RECURRING" ? props.occurrenceDateYmd : undefined;
  const series = day ? (props.getTasks?.().find(item => item.id === base.id) ?? base).notifyBefore : undefined;
  const initial = day ? base.occurrenceOverrides?.[day]?.notifyBefore : base.notifyBefore;
  const selected = notification ?? (initial != null ? notifyChoice(initial) : series != null ? "series" : "settings");
  const lead = selected === "series" ? series : minutesOf(selected);
  const [choice, setChoice] = useState<Task["timeMode"]>();
  const [scheduleTouched, setScheduleTouched] = useState(false);
  const creating = props.mode === "create" || props.unsaved;
  const zone = here;
  const [undated, setUndated] = useState(base.date === null);
  const [trackCompletion, setTrackCompletion] = useState(base.trackCompletion);
  const scheduleOnly = isScheduleOnly({ trackCompletion });
  const [trackingTouched, setTrackingTouched] = useState(false);
  const [undatedBeforeRepeat, setUndatedBeforeRepeat] = useState(false);
  const [horizon, setHorizon] = useState<TaskHorizon>("NEXT");
  const [chosenParent, setChosenParent] = useState<Task | null>();
  const [parentGone, setParentGone] = useState(false);
  const parentFieldId = useId();
  const [title, setTitle] = useState(base.title);
  const [beginDate, setBeginDate] = useState(base.beginDate ?? props.defaultDateYmd);
  const deadlineId = useId();
  const [deadlineNotice, setDeadlineNotice] = useState(base.deadlineNotice);
  const [deadline, setDeadline] = useState(base.deadline || "");
  const [endDate, setEndDate] = useState(base.endDate ?? base.beginDate ?? props.defaultDateYmd);
  const [emergency, setEmergency] = useState<number>(base.emergency ?? 5);
  const [location, setLocation] = useState(base.location || "");
  const [description, setDescription] = useState(base.description || "");
  const [startTime, setStartTime] = useState(base.startTime || "");
  const [endTime, setEndTime] = useState(base.endTime || "");
  const [mapProvider, setMapProvider] = useState(base.mapProvider || "google");
  const [repeatDialogOpen, setRepeatDialogOpen] = useState(false);
  const [scopeDialogOpen, setScopeDialogOpen] = useState(false);
  const [deleteScopeDialogOpen, setDeleteScopeDialogOpen] = useState(false);
  const [repeatFrequency, setRepeatFrequency] = useState<RepeatFrequency>(getRepeatFrequency(base));
  const finishedOnce = base.type === "ONCE" && !!base.completedAt && repeatFrequency === "NONE";
  const showsParent = !!props.getTasks && repeatFrequency === "NONE" && !finishedOnce;
  const allTasks = props.open && showsParent ? props.getTasks?.() : undefined;
  const parents = useMemo(() => findParents(allTasks ?? [], base.id), [allTasks, base.id]);
  const selectedParent = chosenParent === undefined ? parents.current : chosenParent;
  const parentOptions = [...new Map([parents.current, selectedParent, ...parents.options].flatMap(task => task ? [[task.id, task]] : [])).values()];
  const [repeatInterval, setRepeatInterval] = useState<number>(base.recurrence?.interval ?? 1);
  const [chosenWeekdays, setRepeatWeekdays] = useState(base.recurrence?.weekdays);
  const [chosenMonthDays, setRepeatMonthDays] = useState(base.recurrence?.monthDays);
  const repeatStart = dayjs(beginDate || undefined);
  const repeatWeekdays = chosenWeekdays?.length ? chosenWeekdays : [weekdayISO(repeatStart)];
  const repeatMonthDays = chosenMonthDays?.length ? chosenMonthDays : [repeatStart.date()];
  const [repeatUntilMode, setRepeatUntilMode] = useState<"forever" | "until">(base.recurrence?.until ? "until" : "forever");
  const [repeatUntilDate, setRepeatUntilDate] = useState<string>(base.recurrence?.until ?? "");
  const isRecurringEdit = props.mode === "edit" && !props.unsaved && getRepeatFrequency(base) !== "NONE" && repeatFrequency !== "NONE";

  const weekdayItems = [
    { v: 1, label: t("dialog.weekdays.monday") },
    { v: 2, label: t("dialog.weekdays.tuesday") },
    { v: 3, label: t("dialog.weekdays.wednesday") },
    { v: 4, label: t("dialog.weekdays.thursday") },
    { v: 5, label: t("dialog.weekdays.friday") },
    { v: 6, label: t("dialog.weekdays.saturday") },
    { v: 7, label: t("dialog.weekdays.sunday") },
  ];

  // INPUT: dialog open state plus the selected task context
  // OUTPUT: synchronized local field state
  // EFFECT: Rehydrates the task editor whenever the dialog starts a new create or edit flow
  useEffect(() => {
    if (!props.open) return;
    setPicked(false);
    setExpanded(props.mode === "edit" && !!(base.deadline || base.notifyBefore != null || initial != null ||
      base.timeMode || base.location || base.description || base.parentId || isScheduleOnly(base) !== (base.type === "RECURRING")));
    setChoice(undefined);
    setNotification(undefined);
    setScheduleTouched(false);
    const normalized = normalizeTask(base);
    setTrackCompletion(normalized.trackCompletion);
    setTrackingTouched(false);
    setUndated(normalized.date === null);
    setUndatedBeforeRepeat(false);
    setDeadlineNotice(base.deadlineNotice);
    setDeadline(normalized.deadline || "");
    setHorizon(normalized.horizon ?? "NEXT");
    setChosenParent(undefined);
    setParentGone(false);
    const fallbackDate = normalized.date === null ? dayjs().format("YYYY-MM-DD") : props.defaultDateYmd;
    setTitle(normalized.title);
    setBeginDate(normalized.beginDate ?? fallbackDate);
    setEndDate(normalized.endDate ?? normalized.beginDate ?? fallbackDate);
    setEmergency(normalized.emergency ?? 5);
    setLocation(normalized.location || "");
    setDescription(normalized.description || "");
    setStartTime(base.startTime || "");
    setEndTime(base.endTime || "");
    setMapProvider(normalized.mapProvider || "google");
    setRepeatFrequency(getRepeatFrequency(normalized));
    setRepeatInterval(normalized.recurrence?.interval ?? 1);
    setRepeatWeekdays(normalized.recurrence?.weekdays);
    setRepeatMonthDays(normalized.recurrence?.monthDays);
    setRepeatUntilMode(normalized.recurrence?.until ? "until" : "forever");
    setRepeatUntilDate(normalized.recurrence?.until ?? "");
    setRepeatDialogOpen(false);
    setScopeDialogOpen(false);
    setDeleteScopeDialogOpen(false);
  }, [base, initial, props.defaultDateYmd, props.mode, props.open]);

  const preview = buildPreviewTask();
  const repeating = repeatFrequency !== "NONE";
  const travel = repeating ? preview.timeMode ?? "" : preview.timeMode ?? (creating || base.timeZone || !sameSchedule(preview, base) ? "follow" : "keep");
  const shownDay = props.occurrenceDateYmd && base.type === "RECURRING"
    ? shownRepetition(base, props.occurrenceDateYmd).shownDay : props.occurrenceDateYmd;
  useEffect(() => {
    if (!props.open || repeating || props.unsaved || scheduleTouched || !base.timeZone || base.type !== "ONCE" || !base.date) return;
    const shown = shownTask({ ...base, timeMode: travel || null }, zone);
    setBeginDate(shown.date!);
    setEndDate(shown.endDate || shown.date!);
    setStartTime(shown.startTime || "");
    setEndTime(shown.endTime || "");
  }, [base, props.open, props.unsaved, repeating, scheduleTouched, travel, zone]);

  const saved = props.unsaved ? preview : storedTask(preview, creating ? undefined : base);
  const ownZone = repeating ? repeatZone(saved) : base.type === "RECURRING" && travel === "follow" ? saved.timeZone : null;
  let hint = "";
  if (!props.unsaved && zone && ownZone && zone !== ownZone && isTime(startTime)) {
    const candidate = !repeating ? saved : props.occurrenceDateYmd
      ? { ...saved, type: "ONCE" as const, date: props.occurrenceDateYmd, timeZone: ownZone, timeMode: "follow" as const }
      : nextRepeatStart(saved);
    const shown = timeHere(candidate);
    if (shown) hint = t("dialog.hereTime", { zone: zoneName(ownZone, i18n.language), time: shown.time, shift: shown.shift ? t("dialog." + shown.shift) : "" });
  }
  const problems = listTaskProblems(saved, false, creating ? undefined : base);
  const afterDeadline = problems.includes("afterDeadline");
  const badDeadline = problems.includes("deadline");
  const hasInvalidDateRange = problems.includes("endBeforeBegin");
  const hasInvalidEndTime = problems.includes("endBeforeStart");
  const invalidLead = !undated && !!startTime && Number.isNaN(lead);
  const canSave = !problems.length && !invalidLead;
  const repeatSummary = t(getRepeatLabelKey(preview));
  const moreError = badDeadline || afterDeadline || invalidLead || (showsParent && parentGone);
  const moreOpen = expanded || moreError;
  const now = dayjs();
  const details = [
    preview.deadline && !badDeadline && t("dialog.details.deadline", { date: formatPlanDate(i18n.language, now.format("YYYY-MM-DD"), preview.deadline) }),
    !undated && scheduleOnly !== repeating && t(scheduleOnly ? "dialog.details.noTick" : "dialog.details.tick"),
    preview.notifyBefore != null && t("dialog.details.notification"),
    preview.timeMode && t("dialog.details.travel"),
    preview.location && t("dialog.details.place"),
    preview.description && t("dialog.details.note"),
    preview.parentId && t("dialog.details.parent"),
  ].filter(Boolean).join(", ");

  function revealError(focus = false) {
    const field = more.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
    if (focus) field?.focus();
    field?.scrollIntoView?.({ block: "center" });
  }

  useEffect(() => {
    if (moreError && wasOpen.current) {
      setExpanded(true);
      revealError();
    }
    wasOpen.current = props.open;
  }, [moreError, props.open]);

  function when(at: dayjs.Dayjs) {
    if (undated) return "noDate";
    if (!picked && beginDate === endDate) {
      if (beginDate === at.format("YYYY-MM-DD")) return "today";
      if (beginDate === at.add(1, "day").format("YYYY-MM-DD")) return "tomorrow";
    }
    return "pick";
  }

  const pressed = when(now);

  function chooseWhen(value: ReturnType<typeof when>) {
    const at = dayjs();
    if (value === pressed && value === when(at)) return;
    setScheduleTouched(true);
    setPicked(value === "pick");
    setUndated(value === "noDate");
    if (value === "today" || value === "tomorrow") {
      const date = at.add(value === "today" ? 0 : 1, "day").format("YYYY-MM-DD");
      setBeginDate(date);
      setEndDate(date);
    } else if (value === "pick" && undated && !beginDate) {
      setBeginDate(at.format("YYYY-MM-DD"));
      if (!endDate) setEndDate(at.format("YYYY-MM-DD"));
    }
  }

  // INPUT: current repeat editor state
  // OUTPUT: normalized recurrence payload
  // EFFECT: Converts repeat-form controls into the shared recurrence model used by task saving and rendering
  function buildRecurrence(): TaskRecurrence {
    if (repeatFrequency === "NONE") {
      return {
        frequency: "NONE",
        interval: 1,
        until: null,
      };
    }

    return {
      frequency: repeatFrequency,
      interval: repeatInterval,
      weekdays: repeatFrequency === "WEEKLY" ? repeatWeekdays : undefined,
      monthDays: repeatFrequency === "MONTHLY" ? repeatMonthDays : undefined,
      until: repeatUntilMode === "until" ? repeatUntilDate : null,
    };
  }

  // INPUT: current task editor fields
  // OUTPUT: unsaved task preview
  // EFFECT: Keeps repeat summaries and save payloads aligned to the latest dialog inputs
  function buildPreviewTask(): Task {
    const recurrence = buildRecurrence();
    const isRecurring = recurrence.frequency !== "NONE";
    return {
      ...base,
      timeMode: isRecurring ? (choice === undefined ? base.timeMode : choice)
        : choice === "follow" ? null : choice === undefined ? base.timeMode : choice,
      timeZone: !isRecurring && !props.unsaved && ((scheduleTouched && base.timeZone) || (choice === "follow" && !base.timeZone)) ? zone : base.timeZone,
      trackCompletion: undated ? true : finishedOnce ? base.trackCompletion : trackCompletion,
      title: title.trim(),
      type: isRecurring ? "RECURRING" : "ONCE",
      beginDate: undated ? undefined : beginDate,
      horizon: undated ? horizon : null,
      deadlineNotice: !isRecurring && deadline ? deadlineNotice ?? null : null,
      deadline: isRecurring ? null : deadline || null,
      parentId: isRecurring ? null : chosenParent !== undefined ? chosenParent?.id ?? null : (allTasks?.find(task => task.id === base.id) ?? base).parentId ?? null,
      endDate: undated || isRecurring ? undefined : endDate,
      recurrence,
      date: undated ? null : isRecurring ? undefined : beginDate,
      weekday:
        recurrence.frequency === "WEEKLY" && recurrence.weekdays?.length === 1
          ? recurrence.weekdays[0]
          : undefined,
      emergency,
      completedAt: isRecurring ? null : (base.completedAt ?? null),
      location: location.trim(),
      description: description.trim(),
      notifyBefore: undated || !startTime ? null : lead,
      startTime: undated ? "" : startTime,
      endTime: undated ? "" : endTime,
      mapProvider,
    };
  }

  // INPUT: current task editor fields
  // OUTPUT: persisted task payload
  // EFFECT: Produces the saved task record for task creation and editing flows
  function buildTask(): Task {
    return {
      ...saved,
      updatedAt: new Date().toISOString(),
    };
  }

  // INPUT: current task editor fields
  // OUTPUT: saved task plus persisted map-provider preference
  // EFFECT: Completes the task editor flow and opens recurring scope selection when needed
  function save() {
    if (!props.open) return;
    if (showsParent && chosenParent && props.getTasks) {
      const { current, options } = findParents(props.getTasks(), base.id);
      if (current?.id !== chosenParent.id && !options.some(task => task.id === chosenParent.id)) return setParentGone(true);
    }
    localStorage.setItem("defaultMapProvider", mapProvider);
    if (isRecurringEdit) {
      setScopeDialogOpen(true);
      return;
    }
    props.onSave(buildTask(), "series");
    props.onClose();
  }

  function saveWithScope(scope: TaskSaveScope) {
    if (!props.open) return;
    const task = buildTask();
    if (day && task.startTime) {
      if (scope === "series" && notification === undefined) task.notifyBefore = series ?? null;
      if (scope === "single") task.notifyBefore = notification === undefined ? undefined
        : selected === "settings" && series != null ? account : minutesOf(selected);
    }
    const settingChanged = trackingTouched && trackCompletion !== base.trackCompletion;
    props.onSave(scope === "single" ? { ...task, trackCompletion: settingChanged ? trackCompletion : undefined,
      timeMode: choice === undefined ? undefined : task.timeMode } : task, scope);
    setScopeDialogOpen(false);
    props.onClose();
  }

  function remove() {
    if (!props.open || !props.onDelete) return;
    if (isRecurringEdit) {
      setDeleteScopeDialogOpen(true);
      return;
    }
    props.onDelete(base.id, "series");
    props.onClose();
  }

  function removeWithScope(scope: TaskSaveScope) {
    if (!props.open) return;
    props.onDelete?.(base.id, scope);
    setDeleteScopeDialogOpen(false);
    props.onClose();
  }

  function toggleWeekday(dayValue: number) {
    if (repeatWeekdays.includes(dayValue)) {
      const nextValues = repeatWeekdays.filter((value) => value !== dayValue);
      if (nextValues.length > 0) setRepeatWeekdays(nextValues);
      return;
    }
    setRepeatWeekdays([...repeatWeekdays, dayValue].sort((a, b) => a - b));
  }

  return (
    <>
      <Dialog
        open={props.open}
        onClose={props.onClose}
        fullWidth
        fullScreen={isMobile}
        maxWidth="sm"
        PaperProps={{
          "data-task-dialog": "true",
          ref: setDialog,
          sx: {
            mx: { xs: 0, sm: 2 }, overflow: "hidden",
            ...(isMobile && { position: "absolute", top: 0, height: "100dvh", maxHeight: "none",
              "& input, & textarea, & select": { fontSize: "1rem", minWidth: 0 } }),
          },
        }}
      >
        <Box component="form" sx={{ display: "flex", flexDirection: "column", minHeight: 0, flex: 1 }}
          onKeyDown={event => {
            if (moreError && event.key === "Enter" && event.target instanceof HTMLInputElement && !event.nativeEvent.isComposing && event.nativeEvent.keyCode !== 229) {
              event.preventDefault();
              revealError(true);
            }
          }}
          onInvalidCapture={event => {
            const field = event.target;
            if (moreOpen || !(field instanceof HTMLInputElement) || !more.current?.contains(field)) return;
            event.preventDefault();
            setExpanded(true);
            setTimeout(() => field.reportValidity());
          }}
          onSubmit={event => {
            event.preventDefault();
            if (canSave) save();
            else if (moreError) revealError(true);
          }}
        >
          <DialogContent sx={{ px: { xs: 2, sm: 3 }, pt: 1, display: "grid", gap: 2, alignContent: "start",
            gridTemplateColumns: "minmax(0, 1fr)", gridAutoRows: "max-content" }}>
            <Stack direction="row" alignItems="center" justifyContent="space-between">
              <DialogTitle sx={{ p: 0 }}>{props.mode === "create" ? t("dialog.addTaskTitle") : t("dialog.editTaskTitle")}
                {shownDay && shownDay !== props.occurrenceDateYmd && " · " + shownDay}</DialogTitle>
              <IconButton aria-label={t("common.close")} onClick={props.onClose} sx={{ width: 44, height: 44 }}><CloseIcon/></IconButton>
            </Stack>
            <TextField label={t("dialog.taskName")} value={title} onChange={event => setTitle(event.target.value)}
              autoFocus InputLabelProps={{ shrink: true }}/>

            {!repeating && <Stack spacing={0.75}>
              <Typography variant="body2" fontWeight={700}>{t("dialog.when")}</Typography>
              <Stack role="group" aria-label={t("dialog.when")} direction="row" flexWrap="wrap" useFlexGap spacing={1}>
                {(["today", "tomorrow", "pick", "noDate"] as const).map(value =>
                  <Button key={value} aria-pressed={pressed === value} onClick={() => chooseWhen(value)}
                    variant={pressed === value ? "contained" : "text"}
                    sx={{ borderRadius: 8, px: 1.5, ...(pressed !== value && { bgcolor: "inset", color: "text.primary" }) }}>
                    {t("plan." + value)}
                  </Button>)}
              </Stack>
            </Stack>}
            {undated && deadline && <Typography variant="body2">{t("plan.deadlinePlacement")}</Typography>}
            {undated && !deadline && <ToggleButtonGroup sx={{ "& button": { px: 0.5, fontSize: "0.875rem" } }} exclusive fullWidth color="primary" aria-label={t("plan.placement")} value={horizon} onChange={(_, value) => value && setHorizon(value)}>
              <ToggleButton value="NEXT">{t("plan.anytime")}</ToggleButton>
              <ToggleButton value="HORIZON">{t("plan.horizon")}</ToggleButton>
              <ToggleButton value="DIRECTION">{t("plan.direction")}</ToggleButton>
            </ToggleButtonGroup>}
            {(repeating || pressed === "pick") && <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
              <TextField
                label={t("common.beginDate")}
                type="date"
                value={beginDate}
                onChange={(event) => { setScheduleTouched(true); setPicked(!repeating); setBeginDate(event.target.value); }}
                InputLabelProps={{ shrink: true }}
                fullWidth
              />
              {repeatFrequency === "NONE" ? (
                <TextField
                  label={t("common.endDate")}
                  type="date"
                  value={endDate}
                  onChange={(event) => { setScheduleTouched(true); setPicked(true); setEndDate(event.target.value); }}
                  InputLabelProps={{ shrink: true }}
                  error={hasInvalidDateRange}
                  helperText={hasInvalidDateRange ? t("dialog.endDateError") : undefined}
                  fullWidth
                />
              ) : null}
            </Stack>}

            {!undated && <Stack direction="row" flexWrap="wrap" useFlexGap spacing={1.5} sx={{ "& > *": { flex: "1 1 10rem" } }}>
              <TextField
                label={t("common.startTimeOptional")}
                type="time"
                value={startTime}
                onChange={(event) => { setScheduleTouched(true); setStartTime(event.target.value); }}
                InputLabelProps={{ shrink: true }}
                fullWidth
              />
              <TextField
                label={t("common.endTimeOptional")}
                type="time"
                value={endTime}
                onChange={(event) => { setScheduleTouched(true); setEndTime(event.target.value); }}
                InputLabelProps={{ shrink: true }}
                error={hasInvalidEndTime}
                helperText={hasInvalidEndTime ? t("dialog.endTimeError") : undefined}
                fullWidth
              />
              {hint && <Typography role="status" variant="body2" sx={{ minWidth: "100%", overflowWrap: "anywhere" }}>{hint}</Typography>}
            </Stack>}

            <Stack spacing={0.75}>
              <Typography variant="body2" fontWeight={700}>{t("common.repeat")}</Typography>
              <Button variant="outlined" onClick={() => setRepeatDialogOpen(true)} endIcon={<ExpandMoreIcon/>}
                sx={{ justifyContent: "space-between", minHeight: 48 }}>{repeatSummary}</Button>
            </Stack>

            <Stack spacing={0.75}>
              <Typography variant="body2" fontWeight={700}>{t("common.priority")}</Typography>
              <Box role="group" aria-label={t("common.priority")} sx={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(3rem, 1fr))", gap: 0.5 }}>
                {[1, 2, 3, 4, 5].map(value => {
                  const priority = "urgency." + value;
                  const active = emergency === value;
                  const background = active ? priority + ".fill" : "inset";
                  return <Button key={value} aria-pressed={active} onClick={() => setEmergency(value)}
                    sx={{ minWidth: 44, minHeight: 56, px: 0, flexDirection: "column", gap: 0.5, fontSize: { xs: "0.75rem", sm: "0.875rem" },
                      border: active ? "2px solid" : 0, borderColor: priority + ".line", bgcolor: background, "&:hover": { bgcolor: background },
                      color: active ? "urgencyText" : "text.primary" }}>
                    <Box component="span" sx={{ borderRadius: "50%", width: 12, height: 12, bgcolor: priority + (active ? ".fillLine" : ".fill") }}/>
                    {priorityName(t, value)}
                  </Button>;
                })}
              </Box>
            </Stack>

            <Box sx={{ borderTop: 1, borderBottom: 1, borderColor: "divider", pb: 1 }}>
              <Button fullWidth aria-expanded={moreOpen} aria-controls={moreId} aria-disabled={moreError}
                aria-describedby={moreId + "-summary"} onClick={() => !moreError && setExpanded(!expanded)}
                endIcon={<ExpandMoreIcon sx={{ transform: moreOpen ? "rotate(180deg)" : undefined }}/>}
                sx={{ justifyContent: "space-between", color: "text.primary", px: 0 }}>{t("dialog.more")}</Button>
              <Typography id={moreId + "-summary"} variant="body2" color="text.secondary">{details || t("dialog.moreHint")}</Typography>
            </Box>
            <Box id={moreId} ref={more} hidden={!moreOpen} sx={{ display: moreOpen ? "grid" : "none", gap: 2, gridTemplateColumns: "minmax(0, 1fr)" }}>
              {!repeating && <Stack direction="row" flexWrap="wrap" useFlexGap alignItems="center" spacing={1}>
                <TextField type="date" sx={{ flex: "1 1 160px" }} label={t("plan.deadline")} value={deadline}
                  onChange={event => setDeadline(event.target.value)} InputLabelProps={{ shrink: true }}
                  error={badDeadline || afterDeadline} helperText={badDeadline ? t("plan.badDeadline") : afterDeadline ? t("plan.afterDeadline") : undefined}/>
                {deadline && <Button sx={{ minHeight: 44, flexShrink: 0, px: 1 }} onClick={() => { setDeadline(""); setDeadlineNotice(null); }}>{t("plan.clearDeadline")}</Button>}
              </Stack>}

              {repeatFrequency === "NONE" && deadline && <TextField select id={deadlineId} fullWidth
                label={t("textChanges.field.deadlineNotice")} helperText={t("notifications.deadlineHint")}
                SelectProps={{ native: true }} InputLabelProps={{ shrink: true }}
                sx={{ "& select": { height: 44, boxSizing: "border-box", py: 1 } }}
                value={deadlineNotice ?? 1} onChange={event => {
                  const days = Number(event.target.value);
                  setDeadlineNotice(days === 3 || days === 7 || days === -1 ? days : null);
                }}>
                {[1, 3, 7, -1].map(days => <option key={days} value={days}>{t("notifications.deadlineChoice." + days)}</option>)}
              </TextField>}

              {!undated && !finishedOnce && <Box>
                <FormControlLabel sx={{ minHeight: 44 }} label={t("dialog.trackCompletion")}
                  control={<Checkbox checked={!scheduleOnly} onChange={event => {
                    setTrackingTouched(true);
                    setTrackCompletion(event.target.checked);
                  }} />} />
                {scheduleOnly && <Typography variant="body2" color="text.secondary">
                  {t("dialog.scheduleOnly")} {repeatFrequency === "NONE" && t("dialog.scheduleRetention")}
                </Typography>}
              </Box>}
              {!undated && startTime && <Stack spacing={2}>
                <NotifySelect value={!repeating && selected === "series" && series != null ? notifyChoice(series) : selected}
                  onChange={setNotification} series={repeating ? series : undefined}/>
                {!props.unsaved && <FormControl fullWidth>
                  <InputLabel shrink htmlFor={parentFieldId + "-travel"}>{t("dialog.travel")}</InputLabel>
                  <Select native notched label={t("dialog.travel")} value={travel}
                    inputProps={{ id: parentFieldId + "-travel" }}
                    sx={{ minHeight: 44, "& select": { minHeight: 44, boxSizing: "border-box", py: 1 } }}
                    onChange={event => setChoice(event.target.value === "keep" ? "keep" : event.target.value === "follow" ? "follow" : null)}>
                    {repeating ? <option value="">{t(repeatSettings.repeatTimes === "follow" ? "dialog.repeatFollow" : "dialog.repeatKeep")}</option>
                      : <option value="follow">{t("dialog.followZone")}</option>}
                    <option value="keep">{t("dialog.keepTime")}</option>
                    {repeating && <option value="follow">{t("dialog.followZone")}</option>}
                  </Select>
                </FormControl>}
              </Stack>}

              <TextField
                label={t("common.locationOptional")}
                helperText={t("dialog.locationHint")}
                value={location}
                onChange={(event) => setLocation(event.target.value)}
                InputLabelProps={{ shrink: true }}
              />

              {location.trim() && <FormControl>
                <InputLabel id={moreId + "-map"}>{t("common.mapProvider")}</InputLabel>
                <Select
                  labelId={moreId + "-map"} label={t("common.mapProvider")}
                  value={mapProvider}
                  onChange={(event) => setMapProvider(event.target.value)}
                >
                  <MenuItem sx={{ minHeight: 44 }} value="google">{t("dialog.mapProviders.google")}</MenuItem>
                  <MenuItem sx={{ minHeight: 44 }} value="apple">{t("dialog.mapProviders.apple")}</MenuItem>
                  <MenuItem sx={{ minHeight: 44 }} value="baidu">{t("dialog.mapProviders.baidu")}</MenuItem>
                </Select>
              </FormControl>}

              <TextField
                label={t("common.descriptionOptional")}
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                multiline
                minRows={3}
                InputLabelProps={{ shrink: true }}
              />
              <Box component="small" sx={{ color: "text.secondary" }}>{t("note.hint")}</Box>
              {showsParent && <TextField select id={parentFieldId} label={t("plan.parent")} value={selectedParent?.id ?? ""} error={parentGone}
                helperText={t(parentGone ? "plan.parentGone" : "plan.parentHint")} InputLabelProps={{ shrink: true }}
                SelectProps={{ displayEmpty: true, renderValue: () => selectedParent ? toPlainText(selectedParent.title) : t("plan.noParent") }}
                onChange={event => {
                  setChosenParent(parentOptions.find(task => task.id === event.target.value) ?? null);
                  setParentGone(false);
                }}>
                <MenuItem value="" sx={{ minHeight: 44 }}>{t("plan.noParent")}</MenuItem>
                {parentOptions.map(task => <MenuItem key={task.id} value={task.id} sx={{ minHeight: 44, whiteSpace: "normal", overflowWrap: "anywhere" }}>{toPlainText(task.title)}</MenuItem>)}
              </TextField>}
            </Box>
            {props.mode === "edit" && props.onDelete && <Button color="error" onClick={remove}>{t("common.delete")}</Button>}
          </DialogContent>
          <DialogActions disableSpacing sx={{ gap: 1, px: { xs: 2, sm: 3 }, borderTop: 1, borderColor: "divider",
            pb: "max(8px, env(safe-area-inset-bottom))", "& button": { borderRadius: 8 } }}>
            <Button sx={{ bgcolor: "inset", color: "text.primary" }} onClick={props.onClose}>{t("common.cancel")}</Button>
            <Button sx={{ flex: 1 }} type="submit" variant="contained" disabled={!canSave}>{t("common.save")}</Button>
          </DialogActions>
        </Box>
      </Dialog>

      <Dialog
        open={repeatDialogOpen}
        onClose={() => setRepeatDialogOpen(false)}
        fullWidth
        fullScreen={isMobile}
        maxWidth="sm"
        PaperProps={{
          sx: {
            mx: { xs: 0, sm: 2 },
          },
        }}
      >
        <DialogTitle>{t("dialog.repeatTitle")}</DialogTitle>
        <DialogContent sx={{ display: "grid", gap: 2.5, pt: 2 }}>
          <FormControl sx={{ mt: 1 }}>
            <InputLabel>{t("common.repeat")}</InputLabel>
            <Select
              label={t("common.repeat")}
              value={repeatFrequency}
              onChange={(event) => {
                if (undated && event.target.value !== "NONE") {
                  const today = dayjs();
                  setUndated(false);
                  setUndatedBeforeRepeat(true);
                  setBeginDate(today.format("YYYY-MM-DD"));
                  setEndDate(today.format("YYYY-MM-DD"));
                }
                if (undatedBeforeRepeat && event.target.value === "NONE") {
                  setUndated(true);
                  setUndatedBeforeRepeat(false);
                }
                if (!trackingTouched && (repeatFrequency === "NONE") !== (event.target.value === "NONE")) {
                  setTrackCompletion(event.target.value === "NONE");
                }
                setRepeatFrequency(event.target.value as RepeatFrequency);
              }}
            >
              <MenuItem value="NONE">{t("dialog.repeatOptions.none")}</MenuItem>
              <MenuItem value="DAILY">{t("dialog.repeatOptions.daily")}</MenuItem>
              <MenuItem value="WEEKLY">{t("dialog.repeatOptions.weekly")}</MenuItem>
              <MenuItem value="MONTHLY">{t("dialog.repeatOptions.monthly")}</MenuItem>
              <MenuItem value="YEARLY">{t("dialog.repeatOptions.yearly")}</MenuItem>
            </Select>
          </FormControl>

          {repeatFrequency !== "NONE" ? (
            <>
              <FormControl>
                <InputLabel>{t("dialog.repeatEvery")}</InputLabel>
                <Select
                  label={t("dialog.repeatEvery")}
                  value={repeatInterval}
                  onChange={(event) => setRepeatInterval(Number(event.target.value))}
                >
                  {INTERVAL_OPTIONS.map((value) => (
                    <MenuItem key={value} value={value}>
                      {t("dialog.repeatIntervalValue", { value, unit: t(`dialog.repeatUnits.${repeatFrequency.toLowerCase()}`) })}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>

              {repeatFrequency === "WEEKLY" ? (
                <Box>
                  <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
                    {t("dialog.onDays")}
                  </Typography>
                  <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
                    {weekdayItems.map((item) => (
                      <Chip
                        key={item.v}
                        label={item.label}
                        color={repeatWeekdays.includes(item.v) ? "primary" : "default"}
                        variant={repeatWeekdays.includes(item.v) ? "filled" : "outlined"}
                        onClick={() => toggleWeekday(item.v)}
                      />
                    ))}
                  </Stack>
                </Box>
              ) : null}

              {repeatFrequency === "MONTHLY" ? (
                <FormControl>
                  <InputLabel>{t("dialog.onMonthDays")}</InputLabel>
                  <Select
                    label={t("dialog.onMonthDays")}
                    multiple
                    value={repeatMonthDays}
                    onChange={(event) => setRepeatMonthDays((event.target.value as number[]).sort((a, b) => a - b))}
                    renderValue={(selected) => (selected as number[]).join(", ")}
                  >
                    {MONTH_DAY_OPTIONS.map((value) => (
                      <MenuItem key={value} value={value}>
                        <Checkbox checked={repeatMonthDays.includes(value)} />
                        {value}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
              ) : null}

              <Box>
                <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
                  {t("dialog.until")}
                </Typography>
                <ToggleButtonGroup
                  exclusive
                  value={repeatUntilMode}
                  onChange={(_, nextValue: "forever" | "until" | null) => {
                    if (nextValue) setRepeatUntilMode(nextValue);
                  }}
                  fullWidth
                >
                  <ToggleButton value="forever">{t("dialog.forever")}</ToggleButton>
                  <ToggleButton value="until">{t("dialog.endDate")}</ToggleButton>
                </ToggleButtonGroup>
              </Box>

              {repeatUntilMode === "until" ? (
                <TextField
                  label={t("dialog.endDate")}
                  type="date"
                  value={repeatUntilDate}
                  onChange={(event) => setRepeatUntilDate(event.target.value)}
                  InputLabelProps={{ shrink: true }}
                />
              ) : null}
            </>
          ) : null}
        </DialogContent>
        <DialogActions sx={{ px: { xs: 2, sm: 3 }, pb: { xs: 2, sm: 2 } }}>
          <Button fullWidth={isMobile} onClick={() => setRepeatDialogOpen(false)}>{t("common.done")}</Button>
        </DialogActions>
      </Dialog>

      <RecurringScopeDialog
        open={scopeDialogOpen}
        onChoose={saveWithScope}
        onCancel={() => setScopeDialogOpen(false)}
        occurrenceDateYmd={shownDay}
      />

      <QuestionDialog open={deleteScopeDialogOpen} onClose={() => setDeleteScopeDialogOpen(false)} fullScreen={isMobile} fullWidth maxWidth="sm">
        <DialogTitle>{t("dialog.deleteSeriesTitle")}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <Typography>{t("dialog.deleteSeriesMessage")}</Typography>
            <Typography variant="body2" color="text.secondary">
              {t("dialog.deleteSeriesHint")}
            </Typography>
            <FormControlLabel
              control={<Checkbox checked disabled />}
              label={props.occurrenceDateYmd ? t("dialog.editingOccurrence", { date: shownDay }) : t("dialog.editEntireSeries")}
            />
          </Stack>
        </DialogContent>
        <DialogActions sx={{ flexDirection: { xs: "column", sm: "row" }, gap: 1, px: { xs: 2, sm: 3 }, pb: { xs: 2, sm: 2 } }}>
          <Button fullWidth={isMobile} onClick={() => setDeleteScopeDialogOpen(false)}>{t("common.cancel")}</Button>
          <Button fullWidth={isMobile} color="error" onClick={() => removeWithScope("single")}>{t("dialog.thisDayOnly")}</Button>
          <Button fullWidth={isMobile} color="error" variant="contained" onClick={() => removeWithScope("series")}>{t("dialog.entireSeries")}</Button>
        </DialogActions>
      </QuestionDialog>
    </>
  );
}
