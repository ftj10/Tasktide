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

export let here = deviceTimeZone();

export function refreshTimeZone() {
  here = deviceTimeZone();
  return here;
}

type Schedule = Pick<Task, "type" | "date" | "beginDate" | "endDate" | "startTime" | "endTime" | "timeZone" | "timeMode">;

const formatters = new Map<string, Intl.DateTimeFormat>();
const day = 86400000;
const clock = /^([01]?\d|2[0-3]):[0-5]\d$/;

function local(ms: number, zone: string) {
  let formatter = formatters.get(zone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit",
      day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
    formatters.set(zone, formatter);
  }
  const parts = Object.fromEntries(formatter.formatToParts(ms).map(part => [part.type, part.value]));
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
}

function moment(date: string, time: string, zone: string) {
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

export function storedTask(next: Task, source?: Task): Task {
  if (source && (sameSchedule(next, shownTask({ ...source, timeMode: next.timeMode })) ||
      (next.timeZone === source.timeZone && sameSchedule(next, source)))) {
    const { date, beginDate, endDate, startTime, endTime, timeZone } = source;
    return { ...next, date, beginDate, endDate, startTime, endTime,
      timeZone: !timeZone && next.timeZone === here && startTime ? here : timeZone };
  }
  return { ...next, timeZone: next.startTime ? here : null };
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
  if (!previous || !tasks.some(task => !task.completedAt && !task.done && task.type === "ONCE" &&
    !sameSchedule(shownTask(task, previous), shownTask(task, zone)))) return;
  const fallback = zone.split("/").at(-1);
  try {
    const label = new Intl.DateTimeFormat(language, { timeZone: zone, timeZoneName: "longGeneric" })
      .formatToParts().find(part => part.type === "timeZoneName");
    return label?.value || fallback;
  } catch {
    return fallback;
  }
}
