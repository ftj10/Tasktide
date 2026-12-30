// INPUT: raw task records, planner dates, and edited occurrence payloads
// OUTPUT: normalized task helpers plus recurrence-aware task transforms
// EFFECT: Keeps one-time, repeating, legacy, and per-occurrence override flows consistent across the planner
import { here, repeatZone, shownTask, storedTask, zoneForDay } from "./timeZones";
import dayjs from "dayjs";

import type { RepeatFrequency, Task, TaskOccurrenceOverride, TaskRecurrence } from "../types";
import { toYmd, weekdayISO, ymd } from "./date";

export function isAfterDeadline(task: Pick<Task, "deadline" | "date" | "beginDate" | "endDate">, stored?: Task) {
  const undated = task.date === null || task.date === "";
  const start = task.date ?? task.beginDate ?? "";
  const previous = stored?.date ?? stored?.beginDate;
  if (stored && stored.deadline === task.deadline && previous === start && (stored.endDate || previous) === (task.endDate || start)) return false;
  return !!task.deadline && !undated && (start > task.deadline || (task.endDate || "") > task.deadline);
}

export function isScheduleOnly(task: Pick<Task, "trackCompletion">) {
  return task.trackCompletion === false;
}

export function newOneTimeTask(date: string | null, title = ""): Task {
  const now = new Date().toISOString();
  return {
    id: globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`, title, type: "ONCE",
    trackCompletion: true,
    date, beginDate: date ?? undefined, endDate: date ?? undefined, horizon: date ? null : "NEXT",
    createdAt: now, updatedAt: now, completedAt: null, emergency: 5,
    location: "", description: "", startTime: "", endTime: "",
    mapProvider: localStorage.getItem("defaultMapProvider") || "google",
    recurrence: { frequency: "NONE", interval: 1, until: null }, occurrenceOverrides: {},
  };
}

export type TaskSaveScope = "series" | "single";

export const MAX_REPEAT_INTERVAL = 10;
const OCCURRENCE_RANGE_CACHE_LIMIT = 500;
const occurrenceRangeCache = new Map<string, string[]>();
type LegacyTask = Task & { done?: boolean };

function normalizeLegacyCompletedAt(task: Task) {
  if (task.completedAt) return task.completedAt;
  if ((task as LegacyTask).done) return task.updatedAt ?? task.createdAt ?? new Date().toISOString();
  return null;
}

function normalizeOccurrenceOverrides(startTime?: string, overrides?: Record<string, TaskOccurrenceOverride>) {
  return Object.fromEntries(
    Object.entries(overrides ?? {}).map(([dateYmd, override]) => {
      const next = { ...override, completedAt: override?.completedAt ?? null, deleted: override?.deleted ? true : undefined };
      if (next.notifyBefore == null || !(next.startTime ?? startTime)) delete next.notifyBefore;
      return [dateYmd, next] as const;
    })
  );
}

export function normalizeTask(task: Task): Task {
  const startDate = task.beginDate ?? task.date ?? normalizeLegacyPermanentBeginDate(task);
  const recurrence = normalizeRecurrence(task, startDate);
  const type = recurrence.frequency === "NONE" ? "ONCE" : "RECURRING";
  const undated = type === "ONCE" && (task.date === null || task.date === "" || !startDate);
  const beginDate = undated ? undefined : startDate;
  const endDate = type === "ONCE" && !undated ? normalizeTaskEndDate(task, beginDate) : undefined;

  return {
    ...task,
    timeZone: task.timeZone ?? null,
    timeMode: task.timeMode ?? null,
    notifyBefore: !undated && task.startTime ? task.notifyBefore ?? null : null,
    deadline: type === "ONCE" ? task.deadline || null : null,
    deadlineNotice: type === "ONCE" && task.deadline && [3, 7, -1].includes(task.deadlineNotice!) ? task.deadlineNotice : null,
    parentId: type === "ONCE" ? task.parentId || null : null,
    trackCompletion: undated && isScheduleOnly(task) ? true : task.trackCompletion ?? undefined,
    ...(undated ? { startTime: "", endTime: "" } : {}),
    done: undefined,
    type,
    beginDate,
    endDate,
    recurrence,
    date: undated ? null : type === "ONCE" ? beginDate : undefined,
    weekday:
      recurrence.frequency === "WEEKLY" && recurrence.weekdays && recurrence.weekdays.length === 1
        ? recurrence.weekdays[0]
        : undefined,
    occurrenceOverrides: normalizeOccurrenceOverrides(task.startTime, task.occurrenceOverrides),
    completedAt: type === "ONCE" ? normalizeLegacyCompletedAt(task) : null,
  };
}

export function normalizeTasks(tasks: Task[]): Task[] {
  return tasks.map(task => normalizeTask(repairTaskDates(task)));
}

function repairTaskDates(task: Task): Task {
  return {
    ...task,
    deadline: task.deadline ? toYmd(task.deadline) : task.deadline,
    date: task.date ? toYmd(task.date) ?? undefined : task.date,
    beginDate: task.beginDate ? toYmd(task.beginDate) ?? undefined : task.beginDate,
    endDate: task.endDate ? toYmd(task.endDate) ?? undefined : task.endDate,
  };
}

export function getOverdueTasks(tasks: Task[], today: string): Task[] {
  return tasks.map(task => shownTask(task)).filter(
    (t) => !isScheduleOnly(t) && t.type === "ONCE" && t.date != null && (t.endDate ?? t.date) < today && t.completedAt == null
  );
}

export function isRecurringTask(task: Task) {
  return normalizeTask(task).recurrence?.frequency !== "NONE";
}

export function isOneTimeTask(task: Task) {
  return !isRecurringTask(task);
}

export function getRepeatFrequency(task: Task): RepeatFrequency {
  return normalizeTask(task).recurrence?.frequency ?? "NONE";
}

export function getRepeatLabelKey(task: Task) {
  const frequency = getRepeatFrequency(task);
  if (frequency === "DAILY") return "dialog.repeatOptions.daily";
  if (frequency === "WEEKLY") return "dialog.repeatOptions.weekly";
  if (frequency === "MONTHLY") return "dialog.repeatOptions.monthly";
  if (frequency === "YEARLY") return "dialog.repeatOptions.yearly";
  return "dialog.repeatOptions.none";
}

export function getTaskOccurrence(task: Task, dateYmd: string): Task | null {
  const normalized = normalizeTask(task);
  return getTaskOccurrenceFromNormalizedTask(normalized, dateYmd);
}

export function getTaskOccurrenceCompletedAt(task: Task, dateYmd: string) {
  const normalized = normalizeTask(task);
  if (normalized.recurrence?.frequency === "NONE") {
    return isOneTimeTaskVisibleOnDate(normalized, dateYmd) ? normalized.completedAt ?? null : null;
  }

  if (normalized.occurrenceOverrides?.[dateYmd]?.deleted) {
    return null;
  }

  return normalized.occurrenceOverrides?.[dateYmd]?.completedAt ?? null;
}

export function isTaskOccurrenceCompleted(task: Task, dateYmd: string) {
  return Boolean(getTaskOccurrenceCompletedAt(task, dateYmd));
}

export function getTaskOccurrenceSnapshotFromNormalizedTask(task: Task, dateYmd: string): Task | null {
  if (task.recurrence?.frequency === "NONE") {
    return isOneTimeTaskVisibleOnDate(task, dateYmd) ? task : null;
  }

  if (!matchesRecurrence(task, dateYmd)) return null;

  const override = task.occurrenceOverrides?.[dateYmd];
  if (override?.deleted) return null;
  return override ? { ...task, ...override } : task;
}

export function getTaskOccurrenceFromNormalizedTask(task: Task, dateYmd: string): Task | null {
  const occurrence = getTaskOccurrenceSnapshotFromNormalizedTask(task, dateYmd);
  if (!occurrence) return null;
  if (!isScheduleOnly(task) && isTaskOccurrenceCompleted(task, dateYmd)) return null;
  return occurrence;
}

export function shownRepetition(task: Task, originalDay: string, zone = here): Task & { originalDay: string; shownDay: string; deleted?: boolean } {
  const override = task.occurrenceOverrides?.[originalDay];
  const occurrence = override ? { ...task, ...override } : task;
  const timeZone = repeatZone(task);
  if (zone && timeZone && timeZone !== zone && occurrence.startTime) {
    const shown = shownTask({ ...occurrence, type: "ONCE", date: originalDay, endDate: originalDay,
      timeZone, timeMode: "follow" }, zone);
    return { ...occurrence, originalDay, shownDay: shown.date!, startTime: shown.startTime,
      endTime: shown.endTime, endDate: shown.endDate };
  }
  return { ...occurrence, originalDay, shownDay: originalDay };
}

export function* shownRepetitions(task: Task, first: string, end?: string, zone = here, includeDeleted = false) {
  const source = repeatZone(task);
  const pad = zone && source && source !== zone && (task.startTime || task.occurrenceOverrides) ? 2 : 0;
  const dates = end
    ? listRecurringOccurrenceDatesForNormalizedTask(task, dayjs(first).subtract(pad, "day"), dayjs(end).add(pad, "day"), pad)
    : (pad ? [-2,-1,0,1,2].map(offset => ymd(dayjs(first).add(offset, "day"))) : [first])
      .filter(date => matchesRecurrence(task, date));
  for (const date of dates) {
    if (!includeDeleted && task.occurrenceOverrides?.[date]?.deleted) continue;
    const item = shownRepetition(task, date, zone);
    if (!pad || (end ? item.shownDay >= first && item.shownDay < end : item.shownDay === first)) yield item;
  }
}

export function listRecurringOccurrenceDatesForNormalizedTask(
  task: Task,
  rangeStart: dayjs.Dayjs,
  rangeEnd: dayjs.Dayjs,
  padding = 0
) {
  const recurrence = task.recurrence;
  const beginDate = task.beginDate;
  if (!recurrence || recurrence.frequency === "NONE" || !beginDate) return [];

  const safeRangeStart = rangeStart.startOf("day");
  const safeRangeEnd = rangeEnd.startOf("day");
  const todayYmd = ymd(dayjs());
  if (!safeRangeStart.isBefore(safeRangeEnd, "day")) return [];

  const cacheKey = [
    task.id,
    beginDate,
    recurrence.frequency,
    recurrence.interval ?? 1,
    recurrence.until ?? "",
    (recurrence.weekdays ?? []).join(","),
    (recurrence.monthDays ?? []).join(","),
    todayYmd,
    padding,
    ymd(safeRangeStart),
    ymd(safeRangeEnd),
  ].join("|");
  const cached = occurrenceRangeCache.get(cacheKey);
  if (cached) return cached;

  const dates = listRecurringOccurrenceDates(task, safeRangeStart, safeRangeEnd, padding);
  if (occurrenceRangeCache.size >= OCCURRENCE_RANGE_CACHE_LIMIT) {
    occurrenceRangeCache.clear();
  }
  occurrenceRangeCache.set(cacheKey, dates);
  return dates;
}

export function applySeriesEdit(sourceTask: Task, editedTask: Task): Task {
  const source = normalizeTask(sourceTask);
  const edited = normalizeTask(editedTask);

  return {
    ...source,
    ...pickEditableFields(edited),
    occurrenceOverrides: normalizeOccurrenceOverrides(edited.startTime, source.occurrenceOverrides),
    type: edited.type,
    timeZone: edited.timeZone,
    timeMode: edited.timeMode,
    beginDate: edited.beginDate,
    endDate: edited.endDate,
    recurrence: edited.recurrence,
    date: edited.date,
    weekday: edited.weekday,
    completedAt: edited.type === "RECURRING" ? null : edited.completedAt ?? source.completedAt ?? null,
    updatedAt: edited.updatedAt,
  };
}

export function applySingleOccurrenceEdit(sourceTask: Task, dateYmd: string, editedTask: Task): Task {
  const source = normalizeTask(sourceTask);
  const edited = normalizeTask(editedTask);
  const current = getTaskOccurrenceSnapshotFromNormalizedTask(source, dateYmd) ?? { ...source, ...source.occurrenceOverrides?.[dateYmd] };
  const previous = pickOccurrenceOverrideFields(current);
  const changed = Object.entries(pickOccurrenceOverrideFields(edited))
    .filter(([key, value]) => {
      if (key === "notifyBefore") return editedTask.notifyBefore !== undefined && value !== source.occurrenceOverrides?.[dateYmd]?.notifyBefore;
      const before = previous[key as keyof TaskOccurrenceOverride];
      return before !== value && (typeof before !== "string" || before.trim() !== value);
    });
  if ((!edited.startTime || editedTask.notifyBefore === null) && source.occurrenceOverrides?.[dateYmd]?.notifyBefore != null) {
    changed.push(["notifyBefore", null]);
  }
  const { timeMode, ...travel } = editedTask.timeMode === undefined || edited.timeMode === source.timeMode
    ? source : storedTask({ ...source, timeMode: edited.timeMode }, source);
  if (!changed.length && timeMode === source.timeMode &&
      (edited.trackCompletion ?? source.trackCompletion) === source.trackCompletion) return sourceTask;
  const nextOverride = stripEmptyOverride({
    ...source.occurrenceOverrides?.[dateYmd],
    ...Object.fromEntries(changed),
  });

  const occurrenceOverrides = { ...source.occurrenceOverrides };
  if (nextOverride) occurrenceOverrides[dateYmd] = nextOverride;
  else delete occurrenceOverrides[dateYmd];
  return {
    ...source,
    trackCompletion: edited.trackCompletion ?? source.trackCompletion,
    timeMode,
    timeZone: zoneForDay({ ...source, timeZone: travel.timeZone }, edited.startTime),
    occurrenceOverrides,
    updatedAt: edited.updatedAt,
  };
}

export function saveTaskCollection(
  allTasks: Task[],
  savedTask: Task,
  options: {
    editingSourceTask?: Task;
    scheduleIsStored?: boolean;
    scope?: TaskSaveScope;
    noteEdit?: { occurrenceDescription: string | undefined };
    occurrenceDateYmd?: string;
  } = {}
) {
  const editingSourceTaskId = options.editingSourceTask?.id;
  if (editingSourceTaskId && !allTasks.some(task => task.id === editingSourceTaskId)) return allTasks;
  const occurrenceDateYmd = options.occurrenceDateYmd;

  if (options.noteEdit && editingSourceTaskId) {
    const source = allTasks.find(task => task.id === editingSourceTaskId)!;
    if (!occurrenceDateYmd || !isRecurringTask(source)) {
      return allTasks.map(task => task.id === source.id
        ? { ...task, description: savedTask.description, updatedAt: savedTask.updatedAt } : task);
    }
    const series = options.scope === "single" ? source : { ...source, description: savedTask.description };
    const overrides = { ...series.occurrenceOverrides };
    const override = stripEmptyOverride({
      ...overrides[occurrenceDateYmd],
      description: options.noteEdit.occurrenceDescription,
    });
    if (override) overrides[occurrenceDateYmd] = override;
    else delete overrides[occurrenceDateYmd];
    return allTasks.map(task => task.id === source.id
      ? { ...series, occurrenceOverrides: overrides, updatedAt: savedTask.updatedAt } : task);
  }

  if (
    options.editingSourceTask &&
    editingSourceTaskId &&
    isRecurringTask(options.editingSourceTask) &&
    options.scope === "single" &&
    occurrenceDateYmd
  ) {
    return allTasks.map((item) =>
      item.id === editingSourceTaskId
        ? applySingleOccurrenceEdit(item, occurrenceDateYmd, savedTask)
        : item
    );
  }

  const sourceId = options.editingSourceTask?.id ?? savedTask.id;
  const source = editingSourceTaskId ? allTasks.find(task => task.id === sourceId) : undefined;
  const next = source ? applySeriesEdit(source, savedTask) : normalizeTask(savedTask);
  const nextTask = options.scheduleIsStored ? next : storedTask(next, source);

  return [...allTasks.filter((item) => item.id !== sourceId), nextTask];
}

export function removeTaskFromCollection(
  allTasks: Task[],
  taskId: string,
  options: {
    editingSourceTask?: Task;
    scope?: TaskSaveScope;
    occurrenceDateYmd?: string;
    updatedAt?: string;
  } = {}
) {
  const editingSourceTaskId = options.editingSourceTask?.id;
  const occurrenceDateYmd = options.occurrenceDateYmd;

  if (
    options.editingSourceTask &&
    editingSourceTaskId &&
    isRecurringTask(options.editingSourceTask) &&
    options.scope === "single" &&
    occurrenceDateYmd
  ) {
    const updatedAt = options.updatedAt ?? new Date().toISOString();

    return allTasks.map((task) =>
      task.id === editingSourceTaskId
        ? removeSingleOccurrenceFromSeries(task, occurrenceDateYmd, updatedAt)
        : task
    );
  }

  return allTasks.filter((task) => task.id !== taskId);
}

// INPUT: current tasks and the copies of tasks that were removed
// OUTPUT: task list with the removed tasks as new versions
// EFFECT: Leaves out copies whose task is already in the list again
export function putTasksBack(allTasks: Task[], removed: Task[], updatedAt = new Date().toISOString()) {
  const present = new Set(allTasks.map(task => task.id));
  return [...allTasks, ...removed.filter(task => !present.has(task.id)).map(task => ({ ...task, updatedAt }))];
}

// INPUT: current tasks, a series, one of its days, and what was changed on that day before
// OUTPUT: task list in which the series has that day again
// EFFECT: none
export function restoreOccurrence(allTasks: Task[], taskId: string, dateYmd: string, original?: TaskOccurrenceOverride,
  updatedAt = new Date().toISOString()) {
  return allTasks.map(task => {
    if (task.id !== taskId) return task;
    const occurrenceOverrides = { ...task.occurrenceOverrides };
    if (original) occurrenceOverrides[dateYmd] = original;
    else delete occurrenceOverrides[dateYmd];
    return { ...task, occurrenceOverrides, updatedAt };
  });
}

export function completeTaskInCollection(
  allTasks: Task[],
  taskId: string,
  options: {
    completedAt?: string;
    occurrenceDateYmd?: string;
    updatedAt?: string;
  } = {}
) {
  const completionAt = options.completedAt ?? new Date().toISOString();
  const updatedAt = options.updatedAt ?? completionAt;

  return allTasks.map((task) => {
    if (task.id !== taskId) return task;
    const normalized = normalizeTask(task);

    if (normalized.recurrence?.frequency === "NONE") {
      return {
        ...normalized,
        completedAt: completionAt,
        updatedAt,
      };
    }

    if (!options.occurrenceDateYmd) {
      return normalized;
    }

    const currentOverride = normalized.occurrenceOverrides?.[options.occurrenceDateYmd] ?? {};
    const nextOverride = stripEmptyOverride({
      ...currentOverride,
      completedAt: completionAt,
    });

    return {
      ...normalized,
      occurrenceOverrides: {
        ...(normalized.occurrenceOverrides ?? {}),
        ...(nextOverride ? { [options.occurrenceDateYmd]: nextOverride } : {}),
      },
      updatedAt,
    };
  });
}

export function reopenTaskInCollection(
  allTasks: Task[],
  taskId: string,
  options: {
    occurrenceDateYmd?: string;
    updatedAt?: string;
  } = {}
) {
  const updatedAt = options.updatedAt ?? new Date().toISOString();

  return allTasks.map((task) => {
    if (task.id !== taskId) return task;
    const normalized = normalizeTask(task);

    if (normalized.recurrence?.frequency === "NONE") {
      return {
        ...normalized,
        completedAt: null,
        updatedAt,
      };
    }

    if (!options.occurrenceDateYmd) {
      return normalized;
    }

    const currentOverride = {
      ...(normalized.occurrenceOverrides?.[options.occurrenceDateYmd] ?? {}),
    };
    delete currentOverride.completedAt;

    const nextOccurrenceOverrides = {
      ...(normalized.occurrenceOverrides ?? {}),
    };
    const nextOverride = stripEmptyOverride(currentOverride);

    if (nextOverride) {
      nextOccurrenceOverrides[options.occurrenceDateYmd] = nextOverride;
    } else {
      delete nextOccurrenceOverrides[options.occurrenceDateYmd];
    }

    return {
      ...normalized,
      occurrenceOverrides: nextOccurrenceOverrides,
      updatedAt,
    };
  });
}

export function areTasksEqual(sourceTask: Task, targetTask: Task) {
  const source = normalizeTask(sourceTask);
  const target = normalizeTask(targetTask);

  return (
    source.id === target.id &&
    source.title === target.title &&
    source.type === target.type &&
    source.trackCompletion === target.trackCompletion &&
    (source.deadlineNotice ?? null) === (target.deadlineNotice ?? null) &&
    source.deadline === target.deadline &&
    source.parentId === target.parentId &&
    source.weekday === target.weekday &&
    source.date === target.date &&
    source.beginDate === target.beginDate &&
    (source.horizon ?? null) === (target.horizon ?? null) &&
    (source.endDate ?? source.beginDate ?? "") === (target.endDate ?? target.beginDate ?? "") &&
    source.emergency === target.emergency &&
    (source.completedAt ?? null) === (target.completedAt ?? null) &&
    source.createdAt === target.createdAt &&
    source.updatedAt === target.updatedAt &&
    (source.location ?? "") === (target.location ?? "") &&
    (source.mapProvider ?? "google") === (target.mapProvider ?? "google") &&
    (source.timeZone ?? null) === (target.timeZone ?? null) &&
    source.notifyBefore === target.notifyBefore &&
    (source.timeMode ?? null) === (target.timeMode ?? null) &&
    (source.startTime ?? "") === (target.startTime ?? "") &&
    (source.endTime ?? "") === (target.endTime ?? "") &&
    (source.description ?? "") === (target.description ?? "") &&
    areRecurrencesEqual(source.recurrence, target.recurrence) &&
    areOccurrenceOverridesEqual(source.occurrenceOverrides, target.occurrenceOverrides)
  );
}

function normalizeLegacyPermanentBeginDate(task: Task) {
  if (task.type !== "PERMANENT") return task.beginDate;
  const created = dayjs(task.createdAt);
  const base = created.isValid() ? created : dayjs();
  if (task.weekday == null || !Number.isInteger(task.weekday) || task.weekday < 1 || task.weekday > 7) {
    return ymd(base.startOf("day"));
  }
  let cursor = base.startOf("day");
  while (weekdayISO(cursor) !== task.weekday) {
    cursor = cursor.subtract(1, "day");
  }
  return ymd(cursor);
}

function normalizeTaskEndDate(task: Task, beginDate?: string) {
  if (!beginDate) return task.endDate;
  const candidate = task.endDate ?? task.beginDate ?? task.date ?? beginDate;
  return dayjs(candidate).isBefore(dayjs(beginDate), "day") ? beginDate : candidate;
}

function normalizeRecurrence(task: Task, beginDate?: string): TaskRecurrence {
  if (task.recurrence) {
    const frequency = task.recurrence.frequency ?? "NONE";
    return {
      frequency,
      interval: clampInterval(task.recurrence.interval),
      weekdays:
        frequency === "WEEKLY"
          ? uniqueSortedNumbers(task.recurrence.weekdays?.length ? task.recurrence.weekdays : inferWeeklyDays(task, beginDate))
          : undefined,
      monthDays:
        frequency === "MONTHLY"
          ? uniqueSortedNumbers(task.recurrence.monthDays?.length ? task.recurrence.monthDays : inferMonthlyDays(beginDate))
          : undefined,
      until: task.recurrence.until ?? null,
    };
  }

  if (task.type === "PERMANENT") {
    return {
      frequency: "WEEKLY",
      interval: 1,
      weekdays: uniqueSortedNumbers(inferWeeklyDays(task, beginDate)),
      until: null,
    };
  }

  return {
    frequency: "NONE",
    interval: 1,
    until: null,
  };
}

function inferWeeklyDays(task: Task, beginDate?: string) {
  if (typeof task.weekday === "number") return [task.weekday];
  if (beginDate) return [weekdayISO(dayjs(beginDate))];
  return [weekdayISO(dayjs())];
}

function inferMonthlyDays(beginDate?: string) {
  const safeDate = beginDate ? dayjs(beginDate) : dayjs();
  return [safeDate.date()];
}

function clampInterval(interval?: number) {
  const value = Number(interval ?? 1);
  if (Number.isNaN(value)) return 1;
  return Math.min(MAX_REPEAT_INTERVAL, Math.max(1, value));
}

function uniqueSortedNumbers(values?: number[]) {
  return [...new Set((values ?? []).filter((value) => Number.isFinite(value)))].sort((a, b) => a - b);
}

function areRecurrencesEqual(source?: TaskRecurrence, target?: TaskRecurrence) {
  if (!source && !target) return true;
  if (!source || !target) return false;

  return (
    source.frequency === target.frequency &&
    (source.interval ?? 1) === (target.interval ?? 1) &&
    (source.until ?? null) === (target.until ?? null) &&
    areNumberArraysEqual(source.weekdays, target.weekdays) &&
    areNumberArraysEqual(source.monthDays, target.monthDays)
  );
}

function areNumberArraysEqual(source?: number[], target?: number[]) {
  const left = source ?? [];
  const right = target ?? [];
  if (left.length !== right.length) return false;

  return left.every((value, index) => value === right[index]);
}

function areOccurrenceOverridesEqual(
  source?: Record<string, TaskOccurrenceOverride>,
  target?: Record<string, TaskOccurrenceOverride>
) {
  const sourceEntries = Object.entries(source ?? {}).sort(([leftKey], [rightKey]) => leftKey.localeCompare(rightKey));
  const targetEntries = Object.entries(target ?? {}).sort(([leftKey], [rightKey]) => leftKey.localeCompare(rightKey));

  if (sourceEntries.length !== targetEntries.length) return false;

  return sourceEntries.every(([sourceDate, sourceOverride], index) => {
    const [targetDate, targetOverride] = targetEntries[index] ?? [];

    return sourceDate === targetDate && areOccurrenceOverrideFieldsEqual(sourceOverride, targetOverride);
  });
}

function areOccurrenceOverrideFieldsEqual(source?: TaskOccurrenceOverride, target?: TaskOccurrenceOverride) {
  return (
    (source?.title ?? "") === (target?.title ?? "") &&
    source?.emergency === target?.emergency &&
    (source?.location ?? "") === (target?.location ?? "") &&
    (source?.mapProvider ?? "google") === (target?.mapProvider ?? "google") &&
    (source?.notifyBefore ?? null) === (target?.notifyBefore ?? null) &&
    (source?.startTime ?? "") === (target?.startTime ?? "") &&
    (source?.endTime ?? "") === (target?.endTime ?? "") &&
    (source?.description ?? "") === (target?.description ?? "") &&
    (source?.completedAt ?? null) === (target?.completedAt ?? null) &&
    Boolean(source?.deleted) === Boolean(target?.deleted)
  );
}

function matchesRecurrence(task: Task, dateYmd: string) {
  const recurrence = task.recurrence;
  const beginDate = task.beginDate;
  if (!recurrence || !beginDate) return false;

  const target = dayjs(dateYmd);
  const start = dayjs(beginDate);

  if (target.isBefore(start, "day")) return false;
  if (recurrence.until && target.isAfter(dayjs(recurrence.until), "day")) return false;

  if (recurrence.frequency === "DAILY") {
    return target.diff(start, "day") % (recurrence.interval ?? 1) === 0;
  }

  if (recurrence.frequency === "WEEKLY") {
    const weekDiff = target.startOf("day").diff(start.startOf("day"), "week");
    return weekDiff % (recurrence.interval ?? 1) === 0 && (recurrence.weekdays ?? []).includes(weekdayISO(target));
  }

  if (recurrence.frequency === "MONTHLY") {
    const monthDiff =
      target.year() * 12 +
      target.month() -
      (start.year() * 12 + start.month());
    return monthDiff % (recurrence.interval ?? 1) === 0 && (recurrence.monthDays ?? []).includes(target.date());
  }

  if (recurrence.frequency === "YEARLY") {
    return (
      target.diff(start, "year") % (recurrence.interval ?? 1) === 0 &&
      target.month() === start.month() &&
      target.date() === start.date()
    );
  }

  return false;
}

function listRecurringOccurrenceDates(task: Task, rangeStart: dayjs.Dayjs, rangeEnd: dayjs.Dayjs, padding: number) {
  const recurrence = task.recurrence;
  const beginDate = task.beginDate;
  if (!recurrence || recurrence.frequency === "NONE" || !beginDate) return [];

  const start = dayjs(beginDate).startOf("day");
  const until = recurrence.until ? dayjs(recurrence.until).startOf("day") : null;
  const retentionStart = dayjs().startOf("day").subtract(30 + padding, "day");
  const results: string[] = [];

  const addCandidate = (candidate: dayjs.Dayjs) => {
    if (candidate.isBefore(retentionStart, "day")) return;
    results.push(ymd(candidate));
  };

  if (recurrence.frequency === "DAILY") {
    const interval = recurrence.interval ?? 1;
    const firstCandidateBase = rangeStart.isAfter(start, "day") ? rangeStart : start;
    const dayDiff = firstCandidateBase.diff(start, "day");
    const remainder = dayDiff % interval;
    let cursor = remainder === 0 ? firstCandidateBase : firstCandidateBase.add(interval - remainder, "day");

    while (cursor.isBefore(rangeEnd, "day")) {
      if (until && cursor.isAfter(until, "day")) break;
      addCandidate(cursor);
      cursor = cursor.add(interval, "day");
    }

    return results;
  }

  if (recurrence.frequency === "WEEKLY") {
    const interval = recurrence.interval ?? 1;
    const weekdays = new Set(recurrence.weekdays ?? []);
    const firstCandidateBase = rangeStart.isAfter(start, "day") ? rangeStart : start;
    const initialCycle = Math.floor(firstCandidateBase.diff(start, "day") / 7);
    const cycleRemainder = initialCycle % interval;
    const cycleIndex = cycleRemainder === 0 ? initialCycle : initialCycle + (interval - cycleRemainder);

    for (
      let cycleStart = start.add(cycleIndex * 7, "day");
      cycleStart.isBefore(rangeEnd, "day");
      cycleStart = cycleStart.add(interval * 7, "day")
    ) {
      for (let offset = 0; offset < 7; offset += 1) {
        const candidate = cycleStart.add(offset, "day");
        if (candidate.isBefore(firstCandidateBase, "day")) continue;
        if (!candidate.isBefore(rangeEnd, "day")) break;
        if (until && candidate.isAfter(until, "day")) return results;
        if (weekdays.has(weekdayISO(candidate))) {
          addCandidate(candidate);
        }
      }
    }

    return results;
  }

  if (recurrence.frequency === "MONTHLY") {
    const interval = recurrence.interval ?? 1;
    const monthDays = recurrence.monthDays ?? [];
    const startMonthIndex = start.year() * 12 + start.month();
    const rangeMonthIndex = rangeStart.year() * 12 + rangeStart.month();
    const initialMonthDiff = Math.max(0, rangeMonthIndex - startMonthIndex);
    const monthRemainder = initialMonthDiff % interval;
    const monthDiff = monthRemainder === 0 ? initialMonthDiff : initialMonthDiff + (interval - monthRemainder);

    for (
      let currentMonth = start.startOf("month").add(monthDiff, "month");
      currentMonth.isBefore(rangeEnd, "day");
      currentMonth = currentMonth.add(interval, "month")
    ) {
      for (const monthDay of monthDays) {
        const candidate = createCalendarDate(currentMonth.year(), currentMonth.month(), monthDay);
        if (!candidate) continue;
        if (candidate.isBefore(start, "day")) continue;
        if (candidate.isBefore(rangeStart, "day")) continue;
        if (!candidate.isBefore(rangeEnd, "day")) continue;
        if (until && candidate.isAfter(until, "day")) return results;
        addCandidate(candidate);
      }
    }

    return results;
  }

  if (recurrence.frequency === "YEARLY") {
    const interval = recurrence.interval ?? 1;
    const initialYearDiff = Math.max(0, rangeStart.year() - start.year());
    const yearRemainder = initialYearDiff % interval;
    let yearDiff = yearRemainder === 0 ? initialYearDiff : initialYearDiff + (interval - yearRemainder);

    while (start.year() + yearDiff <= rangeEnd.year()) {
      const candidateYear = start.year() + yearDiff;
      const candidate = createCalendarDate(candidateYear, start.month(), start.date());
      if (candidate && !candidate.isBefore(rangeEnd, "day")) break;
      if (candidate && until && candidate.isAfter(until, "day")) break;
      if (candidate && !candidate.isBefore(rangeStart, "day") && !candidate.isBefore(start, "day")) {
        addCandidate(candidate);
      }
      yearDiff += interval;
    }
  }

  return results;
}

function createCalendarDate(year: number, monthIndex: number, dayOfMonth: number) {
  const candidate = dayjs(new Date(year, monthIndex, dayOfMonth)).startOf("day");
  if (candidate.year() !== year || candidate.month() !== monthIndex || candidate.date() !== dayOfMonth) {
    return null;
  }
  return candidate;
}

function pickEditableFields(task: Task) {
  return {
    title: task.title,
    emergency: task.emergency,
    trackCompletion: task.trackCompletion,
    deadline: task.deadline,
    deadlineNotice: task.deadlineNotice,
    parentId: task.parentId,
    horizon: task.horizon ?? null,
    endDate: task.endDate ?? task.beginDate,
    location: task.location ?? "",
    mapProvider: task.mapProvider ?? "google",
    notifyBefore: task.notifyBefore,
    startTime: task.startTime ?? "",
    endTime: task.endTime ?? "",
    description: task.description ?? "",
  };
}

function isOneTimeTaskVisibleOnDate(task: Task, dateYmd: string) {
  const beginDate = task.beginDate;
  if (!beginDate) return false;

  const endDate = task.endDate ?? beginDate;
  return !dayjs(dateYmd).isBefore(dayjs(beginDate), "day") && !dayjs(dateYmd).isAfter(dayjs(endDate), "day");
}

function pickOccurrenceOverrideFields(task: Task): TaskOccurrenceOverride {
  return stripEmptyOverride({
    title: task.title,
    emergency: task.emergency ?? 5,
    location: task.location ?? "",
    mapProvider: task.mapProvider ?? "google",
    notifyBefore: task.notifyBefore,
    startTime: task.startTime ?? "",
    endTime: task.endTime ?? "",
    description: task.description ?? "",
  }) ?? {};
}

function stripEmptyOverride(override: TaskOccurrenceOverride) {
  const nextEntries = Object.entries(override).filter(([key, value]) => {
    if (value === undefined || value === null) return false;
    if (key === "deleted" && value !== true) return false;
    return true;
  });
  if (nextEntries.length === 0) return undefined;
  return Object.fromEntries(nextEntries) as TaskOccurrenceOverride;
}

function removeSingleOccurrenceFromSeries(sourceTask: Task, dateYmd: string, updatedAt: string): Task {
  const source = normalizeTask(sourceTask);
  const currentOverride = {
    ...(source.occurrenceOverrides?.[dateYmd] ?? {}),
  };

  delete currentOverride.completedAt;

  const nextOverride = stripEmptyOverride({
    ...currentOverride,
    deleted: true,
  });

  return {
    ...source,
    occurrenceOverrides: {
      ...(source.occurrenceOverrides ?? {}),
      ...(nextOverride ? { [dateYmd]: nextOverride } : {}),
    },
    updatedAt,
  };
}

export type ReviewMode = "undecided" | "all";

export function listReviewTasks(tasks: Task[], today: string, mode: ReviewMode) {
  const cutoff = dayjs(today).subtract(30, "day").format("YYYY-MM-DD");
  return tasks.filter(task => isRecurringTask(task) && (mode === "all" ||
    (task.trackCompletion == null && (!task.recurrence?.until || task.recurrence.until >= cutoff))));
}

export function applyReviewChoices(tasks: Task[], choices: ReadonlyMap<string, { value: boolean; touched: boolean }>, mode: ReviewMode, updatedAt: string) {
  let changed = false;
  const next = tasks.map(task => {
    const choice = choices.get(task.id);
    if (!choice || choice.value === task.trackCompletion || !isRecurringTask(task)) return task;
    if (task.trackCompletion != null && (mode === "undecided" || !choice.touched)) return task;
    changed = true;
    return { ...task, trackCompletion: choice.value, updatedAt };
  });
  return changed ? next : tasks;
}
