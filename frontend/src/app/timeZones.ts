import dayjs from "dayjs";
import { listRecurringOccurrenceDatesForNormalizedTask, normalizeTask } from "./tasks";
import type { Task } from "../types";

function deviceTimeZone() {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  if (!zone || zone === "Etc/Unknown") return null;
  try {
    new Intl.DateTimeFormat("en", { timeZone: zone });
    return zone;
  } catch {
    return null;
  }
}

export function isSameZone(first: string, second: string) {
  const name = (timeZone: string) => new Intl.DateTimeFormat("en", { timeZone }).resolvedOptions().timeZone;
  try {
    return first === second || name(first) === name(second);
  } catch {
    return false;
  }
}

export let here = deviceTimeZone();

export type RepeatSettings = { repeatTimes: "keep" | "follow"; repeatTimeZone: string | null };
export let repeatSettings: RepeatSettings = { repeatTimes: "keep", repeatTimeZone: null };

export function setRepeatSettings(value?: { repeatTimes?: string; repeatTimeZone?: string | null } | null) {
  const repeatTimes = value?.repeatTimes === "follow" ? "follow" : "keep";
  const repeatTimeZone = value?.repeatTimeZone ?? null;
  if (repeatTimes !== repeatSettings.repeatTimes || repeatTimeZone !== repeatSettings.repeatTimeZone) {
    repeatSettings = { repeatTimes, repeatTimeZone };
  }
  return repeatSettings;
}

export function repeatZone(task: Schedule) {
  return (task.timeMode ?? repeatSettings.repeatTimes) === "follow"
    ? task.timeZone ?? repeatSettings.repeatTimeZone : null;
}

export function refreshTimeZone() {
  here = deviceTimeZone();
  return here;
}

type Schedule = Pick<Task, "type" | "date" | "beginDate" | "endDate" | "startTime" | "endTime" | "timeZone" | "timeMode">;

const formatters = new Map<string, Intl.DateTimeFormat>();
const day = 86400000;
const clock = /^([01]?\d|2[0-3]):[0-5]\d$/;

export function local(ms: number, zone: string) {
  let formatter = formatters.get(zone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit",
      day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
    formatters.set(zone, formatter);
  }
  const parts = Object.fromEntries(formatter.formatToParts(ms).map(part => [part.type, part.value]));
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
}

export function moment(date: string, time: string, zone: string) {
  const wall = Date.parse(`${date}T${time.padStart(5, "0")}:00Z`);
  const at = (ms: number) => {
    const value = local(ms, zone);
    return Date.parse(`${value.date}T${value.time}:00Z`);
  };
  const offset = (ms: number) => at(ms) - ms;
  const first = wall - offset(wall - day);
  if (at(first) === wall) return first;
  const second = wall - offset(wall + day);
  return at(second) === wall ? second : first;
}

export function startMoment(task: Schedule) {
  const date = task.date ?? task.beginDate;
  if (task.type !== "ONCE" || task.date === null || !date || !task.timeZone || task.timeMode === "keep" ||
      !task.startTime || !clock.test(task.startTime)) return null;
  try {
    return moment(date, task.startTime, task.timeZone);
  } catch {
    return null;
  }
}

const shownSchedules = new Map<string, Partial<Schedule> | null>();

function convertSchedule(task: Schedule, zone: string, sourceZone: string, date: string, last: string) {
  const start = startMoment(task);
  if (start === null) return null;
  try {
    const first = local(start, zone);
    const end = task.endTime ? local(moment(last, task.endTime, sourceZone), zone) : null;
    const endDate = end?.date ?? new Date(Date.parse(last) + Date.parse(first.date) - Date.parse(date)).toISOString().slice(0, 10);
    return { timeZone: zone, beginDate: first.date, date: first.date, startTime: first.time,
      endDate, endTime: end?.time ?? task.endTime };
  } catch {
    return null;
  }
}

export function shownTask<T extends Schedule>(task: T, zone = here): T {
  const sourceZone = task.timeZone;
  const date = task.date === null ? null : task.date ?? task.beginDate;
  if (!zone || !sourceZone || sourceZone === zone || !date || task.type !== "ONCE" || task.timeMode === "keep" ||
    !task.startTime || (task.endTime && task.endTime !== "24:00" && !clock.test(task.endTime))) return task;
  const last = task.endDate || date;
  const key = JSON.stringify([sourceZone, zone, date, task.startTime, last, task.endTime]);
  let schedule = shownSchedules.get(key);
  if (schedule === undefined) {
    schedule = convertSchedule(task, zone, sourceZone, date, last);
    if (shownSchedules.size >= 4096) shownSchedules.delete(shownSchedules.keys().next().value!);
    shownSchedules.set(key, schedule);
  }
  return schedule ? { ...task, ...schedule } : task;
}

export function sameSchedule(a: Task, b: Task) {
  const first = (task: Task) => task.date ?? task.beginDate ?? "";
  return a.type === b.type && first(a) === first(b) && (a.endDate || first(a)) === (b.endDate || first(b))
    && (a.startTime || "") === (b.startTime || "") && (a.endTime || "") === (b.endTime || "");
}

export function hasTime(task: Task) {
  return !!task.startTime || Object.values(task.occurrenceOverrides ?? {}).some(override => override.startTime != null);
}

// INPUT: a repeating task before a change, and the mode it gets
// OUTPUT: the zone in which its times count, or null when it has none of its own yet
// EFFECT: none
function ownZone(source: Task, timeMode = source.timeMode) {
  return hasTime(source) ? repeatZone({ ...source, timeMode }) : null;
}

// INPUT: a repeating task and the time typed for one of its days
// OUTPUT: its zone; the zone of here when this is its first time
// EFFECT: none
export function zoneForDay(source: Task, startTime?: string) {
  return startTime && !hasTime(source) ? here : source.timeZone;
}

export function storedTask(input: Task & { originalDay?: string; shownDay?: string }, source?: Task): Task {
  const { originalDay, shownDay, ...next } = input;
  if (originalDay && shownDay && source?.type === "RECURRING") {
    next.startTime = source.startTime;
    next.endTime = source.endTime;
    next.endDate = source.endDate;
  }
  if (source?.type === "RECURRING") {
    if (next.type === "ONCE") {
      return { ...next, timeZone: next.startTime ? ownZone(source) ?? here : null };
    }
    const explicit = !source.timeZone && next.timeMode === "follow" && source.timeMode !== "follow";
    if (explicit) return { ...next, timeZone: ownZone(source) ?? here };
    if (sameSchedule(next, source)) return { ...next, timeZone: source.timeZone };
    return { ...next, timeZone: hasTime(next) ? ownZone(source, next.timeMode) ?? here : null };
  }
  if (source && (sameSchedule(next, shownTask({ ...source, timeMode: next.timeMode })) ||
      (next.timeZone === source.timeZone && sameSchedule(next, source)))) {
    const { date, beginDate, endDate, startTime, endTime, timeZone } = source;
    return { ...next, date, beginDate, endDate, startTime, endTime,
      timeZone: !timeZone && next.timeZone === here && startTime ? here : timeZone };
  }
  return { ...next, timeZone: next.startTime ? here : null };
}

export function nextRepeatStart(task: Task) {
  const zone = repeatZone(task);
  if (!zone || !task.beginDate || !task.recurrence) return;
  const now = Date.now();
  let date: string;
  try {
    date = local(now, zone).date;
  } catch {
    return;
  }
  const { frequency, interval = 1, until } = task.recurrence;
  const span = { NONE: 0, DAILY: 2, WEEKLY: 14, MONTHLY: 366, YEARLY: 366 * 8 }[frequency] * interval;
  if (!span) return;
  let start = dayjs(date < task.beginDate ? task.beginDate : date);
  for (let i = 0; i <= Object.keys(task.occurrenceOverrides ?? {}).length + 1; i++) {
    if (until && start.format("YYYY-MM-DD") > until) return;
    const end = start.add(span, "day");
    for (const day of listRecurringOccurrenceDatesForNormalizedTask(task, start, end)) {
      const override = task.occurrenceOverrides?.[day];
      if (override?.deleted || (override?.completedAt && task.trackCompletion !== false)) continue;
      const candidate = { ...task, ...override, type: "ONCE" as const, date: day, timeZone: zone, timeMode: "follow" as const };
      const ms = startMoment(candidate);
      if (ms !== null && ms >= now) return candidate;
    }
    start = end;
  }
}

// INPUT: one start of a task in its own zone
// OUTPUT: the time here and on which side of its day it is, or undefined when both are the same
// EFFECT: none
export function timeHere(task?: Task) {
  if (!task) return;
  const { date, startTime } = shownTask(task);
  if (date === task.date && startTime === task.startTime) return;
  return { time: startTime!, shift: date === task.date ? undefined : date! > task.date! ? "nextDayShift" as const : "previousDayShift" as const };
}

export function travelNotice(tasks: Task[], zone: string | null, language: string) {
  if (!zone) return;
  const key = "tasktide_last_time_zone";
  let previous: string | null;
  try {
    previous = localStorage.getItem(key);
    if (previous === zone) return;
    localStorage.setItem(key, zone);
  } catch {
    return;
  }
  if (!previous || !tasks.some(task => {
    if (task.completedAt || task.done) return false;
    if (task.type === "ONCE") return !sameSchedule(shownTask(task, previous), shownTask(task, zone));
    if (!repeatZone(task) || (!task.startTime && !task.occurrenceOverrides)) return false;
    const next = nextRepeatStart(normalizeTask(task));
    if (!next) return false;
    const before = shownTask(next, previous);
    const after = shownTask(next, zone);
    return before.date !== after.date || before.startTime !== after.startTime;
  })) return;
  return zoneName(zone, language);
}

export function zoneName(zone: string, language: string) {
  const fallback = zone.split("/").at(-1);
  try {
    const label = new Intl.DateTimeFormat(language, { timeZone: zone, timeZoneName: "longGeneric" })
      .formatToParts().find(part => part.type === "timeZoneName");
    return label?.value || fallback;
  } catch {
    return fallback;
  }
}
