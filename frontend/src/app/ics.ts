// INPUT: raw ICS calendar text or planner tasks
// OUTPUT: normalized planner tasks or RFC 5545 ICS calendar string
// EFFECT: Converts between ICS VEVENT records and planner task records
import type { TFunction } from "i18next";
import dayjs from "dayjs";

import type { RepeatFrequency, Task, TaskOccurrenceOverride, TaskRecurrence } from "../types";
import { isYmd, toYmd } from "./date";
import { toPlainText } from "./noteMarkup";
import { getUndoneDeletions } from "./storage";
import { isAfterDeadline, MAX_REPEAT_INTERVAL, normalizeTask } from "./tasks";
import { here, isSameZone, local, moment, repeatZone, shownTask, startMoment } from "./timeZones";
import { windowsZones } from "./windowsZones";

const API_URL = import.meta.env.VITE_API_URL || "/api";

type ParsedIcsDate = {
  dateYmd: string;
  time: string;
  isAllDay: boolean;
  zone?: string;
  unknownZone?: boolean;
};

type ParsedIcsEvent = {
  uid: string;
  title: string;
  description: string;
  location: string;
  start?: ParsedIcsDate;
  end?: ParsedIcsDate;
  recurrenceId?: ParsedIcsDate;
  hasUnreadableRecurrenceId?: boolean;
  rule?: string;
  exceptionDates: ParsedIcsDate[];
  emergency?: number;
  status?: string;
};

export type IcsImportResult = {
  unknownZones: number;
  keptTitles: string[];
  tasks: Task[];
  skippedCount: number;
};

const WEEKDAY_MAP: Record<string, number> = {
  MO: 1,
  TU: 2,
  WE: 3,
  TH: 4,
  FR: 5,
  SA: 6,
  SU: 7,
};

const REVERSE_WEEKDAY_MAP: Record<number, string> = {
  1: "MO",
  2: "TU",
  3: "WE",
  4: "TH",
  5: "FR",
  6: "SA",
  7: "SU",
};

export type IcsExportFilter =
  | { type: "all" }
  | { type: "incomplete" }
  | { type: "dateRange"; startDate: string; endDate: string };

// INPUT: planner tasks and optional export filter
// OUTPUT: RFC 5545 ICS calendar string
// EFFECT: Generates a downloadable calendar file from filtered task list
export function tasksToIcs(tasks: Task[], filter: IcsExportFilter = { type: "all" }): string {
  const filtered = filterTasksForExport(tasks, filter);
  const dtstamp = buildDtstamp(new Date());
  const vevents: string[] = [];

  for (const task of filtered) {
    const masterDate = task.date ?? task.beginDate;
    if (!masterDate) continue;
    vevents.push(...buildMasterVEvent(task, dtstamp, masterDate));
    if (
      task.recurrence?.frequency &&
      task.recurrence.frequency !== "NONE" &&
      task.occurrenceOverrides
    ) {
      for (const [dateYmd, override] of Object.entries(task.occurrenceOverrides)) {
        if (override.deleted) continue;
        vevents.push(...buildOverrideVEvent(task, dateYmd, override, dtstamp));
      }
    }
  }

  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//TaskTide//TaskTide Planner//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    ...vevents,
    "END:VCALENDAR",
  ].join("\r\n");
}

function filterTasksForExport(tasks: Task[], filter: IcsExportFilter): Task[] {
  if (filter.type === "all") return tasks;
  if (filter.type === "incomplete") return tasks.filter((t) => !t.completedAt);
  const { startDate, endDate } = filter;
  return tasks.filter((task) => {
    const t = shownTask(task);
    const taskStart = t.date ?? t.beginDate;
    if (!taskStart) return false;
    const taskEnd = t.recurrence?.until ?? t.endDate ?? taskStart;
    return taskStart <= endDate && taskEnd >= startDate;
  });
}

// INPUT: a task
// OUTPUT: how its times are written: the moment, the clock of its own zone, or the clock alone
// EFFECT: none
function exportPlace(task: Task): { utc?: boolean; zone: string | null } {
  if (task.type === "RECURRING") {
    const zone = repeatZone(task);
    return { zone: zone && readZoneName(zone) ? zone : null };
  }
  const converted = startMoment(task) !== null && (!task.endTime || /^(\d?\d:[0-5]\d)$/.test(task.endTime));
  return { utc: converted, zone: converted ? task.timeZone! : null };
}

function icsTime(name: string, date: string, time: string, { utc, zone }: ReturnType<typeof exportPlace>) {
  if (utc) return foldIcsLine(`${name}:${buildDtstamp(new Date(moment(date, time, zone!)))}`);
  const day = time === "24:00" ? dayjs(date).add(1, "day").format("YYYY-MM-DD") : date;
  return foldIcsLine(`${name}${zone ? `;TZID=${zone}` : ""}:${toIcsDateTime(day, time === "24:00" ? "00:00" : time)}`);
}

function endOf(start: string, end?: string) {
  return end && end.padStart(5, "0") > start.padStart(5, "0") ? end : start;
}

function buildMasterVEvent(task: Task, dtstamp: string, masterDate: string): string[] {
  const isAllDay = !task.startTime;
  const place = exportPlace(task);
  const lines = [
    "BEGIN:VEVENT",
    foldIcsLine(`UID:${task.id}`),
    foldIcsLine(`DTSTAMP:${dtstamp}`),
    foldIcsLine(`SUMMARY:${encodeIcsText(task.title)}`),
  ];

  if (isAllDay) {
    lines.push(foldIcsLine(`DTSTART;VALUE=DATE:${toIcsDate(masterDate)}`));
    const exclusiveEnd = task.endDate
      ? dayjs(task.endDate).add(1, "day").format("YYYYMMDD")
      : dayjs(masterDate).add(1, "day").format("YYYYMMDD");
    lines.push(foldIcsLine(`DTEND;VALUE=DATE:${exclusiveEnd}`));
  } else {
    const later = task.type === "ONCE" && task.endDate && task.endDate > masterDate;
    lines.push(icsTime("DTSTART", masterDate, task.startTime!, place));
    const [endDate, endTime] = later ? [task.endDate!, task.endTime || task.startTime!] : [masterDate, endOf(task.startTime!, task.endTime)];
    const skipped = place.utc && moment(endDate, endTime, place.zone!) < moment(masterDate, task.startTime!, place.zone!);
    lines.push(icsTime("DTEND", skipped ? masterDate : endDate, skipped ? task.startTime! : endTime, place));
  }

  lines.push(foldIcsLine(`STATUS:${task.completedAt ? "COMPLETED" : "NEEDS-ACTION"}`));

  if (task.description) {
    lines.push(foldIcsLine(`DESCRIPTION:${encodeIcsText(task.description)}`));
  }
  if (task.location) {
    lines.push(foldIcsLine(`LOCATION:${encodeIcsText(task.location)}`));
  }
  if (task.emergency) {
    lines.push(foldIcsLine(`PRIORITY:${mapEmergencyToIcsPriority(task.emergency)}`));
  }

  if (task.recurrence?.frequency && task.recurrence.frequency !== "NONE") {
    const rrule = buildRrule(task.recurrence, isAllDay ? null : place.zone);
    if (rrule) lines.push(foldIcsLine(`RRULE:${rrule}`));

    if (task.occurrenceOverrides) {
      const deletedDates = Object.entries(task.occurrenceOverrides)
        .filter(([, ov]) => ov.deleted)
        .map(([d]) => d);
      if (deletedDates.length > 0) {
        if (isAllDay) {
          lines.push(foldIcsLine(`EXDATE;VALUE=DATE:${deletedDates.map(toIcsDate).join(",")}`));
        } else {
          lines.push(foldIcsLine(`EXDATE${place.zone ? `;TZID=${place.zone}` : ""}:${deletedDates.map((d) => toIcsDateTime(d, task.startTime!)).join(",")}`));
        }
      }
    }
  }

  lines.push("END:VEVENT");
  return lines;
}

function buildOverrideVEvent(
  task: Task,
  dateYmd: string,
  override: TaskOccurrenceOverride,
  dtstamp: string
): string[] {
  const title = override.title ?? task.title;
  const startTime = override.startTime ?? task.startTime;
  const endTime = override.endTime ?? task.endTime;
  const isAllDay = !startTime;
  const place = exportPlace(task);
  const lines = [
    "BEGIN:VEVENT",
    foldIcsLine(`UID:${task.id}`),
    foldIcsLine(`DTSTAMP:${dtstamp}`),
    foldIcsLine(`SUMMARY:${encodeIcsText(title)}`),
  ];

  lines.push(task.startTime ? icsTime("RECURRENCE-ID", dateYmd, task.startTime, place)
    : foldIcsLine(`RECURRENCE-ID;VALUE=DATE:${toIcsDate(dateYmd)}`));
  if (isAllDay) {
    lines.push(foldIcsLine(`DTSTART;VALUE=DATE:${toIcsDate(dateYmd)}`));
    lines.push(foldIcsLine(`DTEND;VALUE=DATE:${dayjs(dateYmd).add(1, "day").format("YYYYMMDD")}`));
  } else {
    lines.push(icsTime("DTSTART", dateYmd, startTime!, place));
    lines.push(icsTime("DTEND", dateYmd, endOf(startTime!, endTime), place));
  }

  const completedAt =
    override.completedAt !== undefined ? override.completedAt : task.completedAt;
  lines.push(foldIcsLine(`STATUS:${completedAt ? "COMPLETED" : "NEEDS-ACTION"}`));

  const description = override.description ?? task.description;
  if (description) lines.push(foldIcsLine(`DESCRIPTION:${encodeIcsText(description)}`));

  const location = override.location ?? task.location;
  if (location) lines.push(foldIcsLine(`LOCATION:${encodeIcsText(location)}`));

  const emergency = override.emergency ?? task.emergency;
  if (emergency) lines.push(foldIcsLine(`PRIORITY:${mapEmergencyToIcsPriority(emergency)}`));

  lines.push("END:VEVENT");
  return lines;
}

function buildRrule(recurrence: TaskRecurrence, zone: string | null): string | undefined {
  if (!recurrence.frequency || recurrence.frequency === "NONE") return undefined;
  const parts = [`FREQ=${recurrence.frequency}`];
  const interval = recurrence.interval ?? 1;
  if (interval > 1) parts.push(`INTERVAL=${interval}`);
  if (recurrence.frequency === "WEEKLY" && recurrence.weekdays?.length) {
    const byday = recurrence.weekdays
      .map((d) => REVERSE_WEEKDAY_MAP[d])
      .filter(Boolean)
      .join(",");
    if (byday) parts.push(`BYDAY=${byday}`);
  }
  if (recurrence.frequency === "MONTHLY" && recurrence.monthDays?.length) {
    parts.push(`BYMONTHDAY=${recurrence.monthDays.join(",")}`);
  }
  if (recurrence.until) {
    parts.push(`UNTIL=${zone ? buildDtstamp(new Date(moment(recurrence.until, "23:59", zone))) : toIcsDate(recurrence.until)}`);
  }
  return parts.join(";");
}

function buildDtstamp(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}` +
    `T${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`
  );
}

function toIcsDate(dateYmd: string): string {
  return dateYmd.replace(/-/g, "");
}

function toIcsDateTime(dateYmd: string, time: string): string {
  const [h, m] = time.split(":").map((s) => s.padStart(2, "0"));
  return `${dateYmd.replace(/-/g, "")}T${h}${m}00`;
}

function encodeIcsText(text: string): string {
  return text
    .replace(/\\/g, "\\\\")
    .replace(/,/g, "\\,")
    .replace(/;/g, "\\;")
    .replace(/\n/g, "\\n");
}

function foldIcsLine(line: string): string {
  if (line.length <= 75) return line;
  const chunks: string[] = [line.slice(0, 75)];
  let pos = 75;
  while (pos < line.length) {
    chunks.push(` ${line.slice(pos, pos + 74)}`);
    pos += 74;
  }
  return chunks.join("\r\n");
}

function mapEmergencyToIcsPriority(emergency: number): number {
  if (emergency <= 1) return 1;
  if (emergency === 2) return 3;
  if (emergency === 3) return 5;
  if (emergency === 4) return 6;
  return 9;
}

// INPUT: ICS calendar file contents, and the current tasks, whose time zones stay when the file names none
// OUTPUT: normalized planner tasks plus a skipped-event count and the number of events with an unknown time zone
// EFFECT: none
export function parseIcsTasks(source: string, current: Task[] = []): IcsImportResult {
  const existing = new Map(current.map(task => [task.id, task]));
  let unknownZones = 0;
  const events = parseIcsEvents(source);
  const masterEvents = new Map<string, ParsedIcsEvent>();
  const exceptionEvents = new Map<string, ParsedIcsEvent[]>();
  let skippedCount = 0;

  for (const event of events) {
    if (!event.start || event.hasUnreadableRecurrenceId) {
      skippedCount += 1;
      continue;
    }

    if (event.recurrenceId) {
      const current = exceptionEvents.get(event.uid) ?? [];
      current.push(event);
      exceptionEvents.set(event.uid, current);
      continue;
    }

    masterEvents.set(event.uid, event);
  }

  const tasks: Task[] = [];
  const nowIso = new Date().toISOString();

  for (const event of masterEvents.values()) {
    if (!event.start) {
      skippedCount += 1;
      continue;
    }

    const id = buildTaskId(event);
    const exceptions = exceptionEvents.get(event.uid) ?? [];
    const timed = [event, ...exceptions].find(({ start }) => start && !start.isAllDay)?.start;
    const saved = existing.get(id);
    const named = timed?.zone && timed.zone !== "UTC" ? timed.zone : undefined;
    const own = !timed ? null
      : named ? (here && isSameZone(named, here) ? here : named)
      : timed.zone ? utcPlace(event, saved)
      : saved?.startTime ? saved.timeZone ?? null : here;
    const zone = own && readZoneName(own) ? own : here;
    if ([event, ...exceptions].some(({ start }) => start?.unknownZone)) unknownZones += 1;
    const start = inZone(event.start, zone);
    const end = event.end && inZone(event.end, zone);
    const series = parseRecurrenceRule(event.rule, event.start, start, zone);
    const recurrence = series?.recurrence;
    const occurrenceOverrides = buildOccurrenceOverrides(event, exceptions, zone, start, resolveEndTime(start, end));
    for (const date of series?.beforeStart ?? []) occurrenceOverrides[date] = { deleted: true };
    const repeats = !!recurrence;

    tasks.push(
      normalizeTask({
        id,
        title: event.title || "Imported event",
        trackCompletion: !repeats,
        type: repeats ? "RECURRING" : "ONCE",
        timeZone: own,
        timeMode: !timed ? null : repeats ? (timed.zone && own !== here && (named || own === "UTC") ? "follow" : null) : timed.zone ? null : "keep",
        beginDate: series?.beginDate ?? start.dateYmd,
        endDate: repeats ? undefined : resolveEventEndDate(start, end),
        date: repeats ? undefined : start.dateYmd,
        recurrence: recurrence ?? { frequency: "NONE", interval: 1, until: null },
        occurrenceOverrides,
        weekday: recurrence?.frequency === "WEEKLY" && recurrence.weekdays?.length === 1 ? recurrence.weekdays[0] : undefined,
        emergency: event.emergency ?? 5,
        completedAt: null,
        createdAt: nowIso,
        updatedAt: nowIso,
        location: event.location,
        mapProvider: "google",
        startTime: start.time,
        endTime: resolveEndTime(start, end, !repeats),
        description: event.description,
      })
    );
  }

  for (const [uid, exceptions] of exceptionEvents.entries()) {
    if (!masterEvents.has(uid)) skippedCount += exceptions.length;
  }

  return { tasks, skippedCount, unknownZones, keptTitles: [] };
}

export function mergeImportedTasks(parsed: Task[], current: Task[], keptTitles: string[] = []): Task[] {
  const existing = new Map(current.map(task => [task.id, task]));
  const imported = new Map(parsed.map(task => [task.id, task]));
  return Array.from(imported.values()).flatMap((task): Task | Task[] => {
    const previous = existing.get(task.id);
    if (!previous) return task;
    const saved = normalizeTask(previous);
    task = { ...task, notifyBefore: task.startTime ? saved.notifyBefore : null };
    if (saved.type !== task.type) return saved.timeMode === "keep" && (task.type === "ONCE" || (task.timeMode === "follow" && task.timeZone !== "UTC")) ? { ...task, timeMode: "keep" } : task;
    const movedToUtc = task.timeZone === "UTC" && saved.timeZone !== "UTC";
    const merged = { ...task, timeMode: movedToUtc && here !== "UTC" ? "follow" as const : saved.timeZone ? saved.timeMode : saved.timeMode ?? task.timeMode, trackCompletion: saved.trackCompletion };
    if (task.type === "ONCE") {
      const updated = { ...merged, deadline: saved.deadline, deadlineNotice: saved.deadlineNotice, parentId: saved.parentId, completedAt: saved.completedAt };
      if (!isAfterDeadline(updated)) return updated;
      keptTitles.push(toPlainText(previous.title));
      return [];
    }
    const overrides = { ...task.occurrenceOverrides };
    for (const [day, override] of Object.entries(saved.occurrenceOverrides ?? {})) {
      if (!override.completedAt) continue;
      const target = movedToUtc && saved.startTime && saved.timeZone && readZoneName(saved.timeZone)
        ? local(moment(day, saved.startTime, saved.timeZone), "UTC").date : day;
      overrides[target] = { ...overrides[target], completedAt: override.completedAt };
    }
    return { ...merged, occurrenceOverrides: overrides };
  });
}

export function calendarImportMessage(t: TFunction, name: string, count: number, skipped: number, kept: string[], unknownZones = 0) {
  const summary = [t(skipped ? "today.importSuccessWithSkipped" : "today.importSuccess", { name, count, skipped }),
    unknownZones && t("today.importUnknownZones", { count: unknownZones })].filter(Boolean).join(" ");
  if (!kept.length) return summary;
  const details = kept.length > 3 ? t("plan.keptCount", { count: kept.length }) : t("plan.keptNames", { names: kept.join(", ") });
  return summary + " " + details;
}

// INPUT: imported tasks
// OUTPUT: false when an event was left out because it was deleted later
// EFFECT: Saves the tasks in one request and names the deletions made on this page
export async function saveCalendarBatch(tasks: Task[]) {
  const response = await fetch(`${API_URL}/tasks/batch`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ tasks: tasks.map(normalizeTask), undo: getUndoneDeletions(tasks).join(",") }),
  });

  if (!response.ok) {
    throw new Error("ICS import failed");
  }
  return (await response.json()).stored !== false;
}

function buildOccurrenceOverrides(
  masterEvent: ParsedIcsEvent,
  exceptionEvents: ParsedIcsEvent[],
  zone: string | null,
  seriesStart: ParsedIcsDate,
  endTime: string
): Record<string, TaskOccurrenceOverride> {
  const occurrenceOverrides: Record<string, TaskOccurrenceOverride> = {};
  const written = masterEvent.start!;
  const wall = ({ dateYmd, time }: ParsedIcsDate) => Date.parse(`${dateYmd}T${time || "00:00"}Z`);
  const shift = wall(seriesStart) - wall(written);
  const inSeries = (value: ParsedIcsDate): ParsedIcsDate => {
    if (value.isAllDay || (written.isAllDay && value.time === "00:00")) return value;
    const moved = new Date(wall(inZone(value, written.zone ?? zone)) + shift).toISOString();
    return { ...value, dateYmd: moved.slice(0, 10), time: moved.slice(11, 16) };
  };
  const dayOf = (value: ParsedIcsDate) => value.isAllDay
    ? dayjs(value.dateYmd).add(dayjs(seriesStart.dateYmd).diff(written.dateYmd, "day"), "day").format("YYYY-MM-DD") : inSeries(value).dateYmd;

  for (const exceptionDate of masterEvent.exceptionDates) {
    occurrenceOverrides[dayOf(exceptionDate)] = { deleted: true };
  }

  for (const exceptionEvent of exceptionEvents) {
    if (!exceptionEvent.recurrenceId) continue;
    const targetDate = dayOf(exceptionEvent.recurrenceId);
    const start = exceptionEvent.start && inSeries(exceptionEvent.start);
    const end = exceptionEvent.end && inSeries(exceptionEvent.end);

    if (exceptionEvent.status === "CANCELLED") {
      occurrenceOverrides[targetDate] = { deleted: true };
      continue;
    }

    occurrenceOverrides[targetDate] = { ...stripEmptyOccurrenceOverride({
      ...(occurrenceOverrides[targetDate] ?? {}),
      title: exceptionEvent.title || undefined,
      emergency: exceptionEvent.emergency,
      location: exceptionEvent.location || undefined,
      mapProvider: "google",
      description: exceptionEvent.description || undefined,
    }), ...(start && {
      ...((start.time || seriesStart.time) && { startTime: start.time }),
      ...((resolveEndTime(start, end) || endTime) && { endTime: resolveEndTime(start, end) }),
    }) };
  }

  return occurrenceOverrides;
}

function stripEmptyOccurrenceOverride(
  override: TaskOccurrenceOverride
): TaskOccurrenceOverride {
  return Object.fromEntries(
    Object.entries(override).filter(([, value]) => value !== undefined && value !== "")
  ) as TaskOccurrenceOverride;
}

function buildTaskId(event: ParsedIcsEvent) {
  const safeUid = event.uid
    .replace(/[^a-zA-Z0-9_-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");

  return `ics-${safeUid || `event-${event.start?.dateYmd ?? "unknown"}`}`;
}

// INPUT: an event in UTC and the saved task of an earlier import
// OUTPUT: the zone of its task: the saved one when nothing moved, else the one here, or UTC when neither can name its days or moment
// EFFECT: none
function utcPlace(event: ParsedIcsEvent, saved?: Task) {
  const repeats = !!parseRecurrenceRule(event.rule, event.start!, event.start!, null);
  const same = saved?.timeZone && readZoneName(saved.timeZone) && (saved.type === "RECURRING") === repeats && startsAt(saved, inZone(event.start!, saved.timeZone));
  return [...(same ? [saved.timeZone!] : []), here].find(zone => !leavesMonth(event, zone) && (repeats || !isRepeatedHour(event, zone))) ?? (here && "UTC");
}

// INPUT: an event and a time zone
// OUTPUT: whether days of a monthly UTC event fall into another month there, or into none, which no day number can say
// EFFECT: none
function leavesMonth({ rule = "", start }: ParsedIcsEvent, zone: string | null) {
  if (!zone || start?.zone !== "UTC" || !/(^|;)FREQ=MONTHLY(;|$)/i.test(rule)) return false;
  const shift = dayjs(inZone(start, zone).dateYmd).diff(start.dateYmd, "day");
  const days = rule.match(/(?:^|;)BYMONTHDAY=([\d,]+)/i)?.[1].split(",").map(Number) ?? [dayjs(start.dateYmd).date()];
  return shift !== 0 && days.some(day => day + shift < 1 || Math.max(day, day + shift) > 28);
}

function isRepeatedHour({ start, end }: ParsedIcsEvent, zone: string | null) {
  return !!zone && [start, end].some(value => {
    if (value?.zone !== "UTC") return false;
    const { dateYmd, time } = inZone(value, zone);
    return moment(dateYmd, time, zone) !== moment(value.dateYmd, value.time, "UTC");
  });
}

function startsAt(task: Task, start: ParsedIcsDate) {
  return task.beginDate === start.dateYmd && (task.startTime || "") === start.time;
}

function resolveEndTime(start: ParsedIcsDate, end?: ParsedIcsDate, once = false) {
  if (!end || start.isAllDay || end.isAllDay) return "";
  if (once && end.dateYmd > start.dateYmd) return end.time;
  return end.dateYmd === start.dateYmd && end.time > start.time ? end.time : "";
}

function resolveEventEndDate(start: ParsedIcsDate, end?: ParsedIcsDate) {
  if (!end || end.dateYmd < start.dateYmd) return start.dateYmd;
  if (start.isAllDay && end.isAllDay) {
    return dayjs(end.dateYmd).subtract(1, "day").format("YYYY-MM-DD");
  }
  return end.dateYmd;
}

function parseIcsEvents(source: string) {
  const lines = unfoldIcsLines(source);
  const events: ParsedIcsEvent[] = [];
  let currentEvent: ParsedIcsEvent | null = null;

  for (const line of lines) {
    if (line === "BEGIN:VEVENT") {
      currentEvent = {
        uid: "",
        title: "",
        description: "",
        location: "",
        exceptionDates: [],
      };
      continue;
    }

    if (line === "END:VEVENT") {
      if (currentEvent) {
        currentEvent.uid ||= buildFallbackUid(currentEvent);
        events.push(currentEvent);
      }
      currentEvent = null;
      continue;
    }

    if (!currentEvent) continue;
    const property = parseIcsProperty(line);
    if (!property) continue;

    if (property.name === "UID") {
      currentEvent.uid = decodeIcsText(property.value);
      continue;
    }

    if (property.name === "SUMMARY") {
      currentEvent.title = decodeIcsText(property.value);
      continue;
    }

    if (property.name === "DESCRIPTION") {
      currentEvent.description = decodeIcsText(property.value);
      continue;
    }

    if (property.name === "LOCATION") {
      currentEvent.location = decodeIcsText(property.value);
      continue;
    }

    if (property.name === "DTSTART") {
      currentEvent.start = parseIcsDate(property.value, property.params);
      continue;
    }

    if (property.name === "DTEND") {
      currentEvent.end = parseIcsDate(property.value, property.params);
      continue;
    }

    if (property.name === "RECURRENCE-ID") {
      currentEvent.recurrenceId = parseIcsDate(property.value, property.params);
      currentEvent.hasUnreadableRecurrenceId = !currentEvent.recurrenceId;
      continue;
    }

    if (property.name === "EXDATE") {
      currentEvent.exceptionDates.push(...parseIcsDateList(property.value, property.params));
      continue;
    }

    if (property.name === "RRULE") {
      currentEvent.rule = property.value;
      continue;
    }

    if (property.name === "PRIORITY") {
      currentEvent.emergency = mapIcsPriorityToEmergency(property.value);
      continue;
    }

    if (property.name === "STATUS") {
      currentEvent.status = property.value.trim().toUpperCase();
    }
  }

  return events;
}

function unfoldIcsLines(source: string) {
  const normalizedLines = source.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
  const lines: string[] = [];

  for (const rawLine of normalizedLines) {
    if (!rawLine) continue;
    if ((rawLine.startsWith(" ") || rawLine.startsWith("\t")) && lines.length > 0) {
      lines[lines.length - 1] += rawLine.slice(1);
      continue;
    }
    lines.push(rawLine);
  }

  return lines;
}

function parseIcsProperty(line: string) {
  const parts = line.match(/^((?:DTSTART|DTEND|EXDATE|RECURRENCE-ID)\b.*):(.*)$/is)
    ?? line.match(/^((?:"[^"]*"|[^":])*):(.*)$/s) ?? line.match(/^([^:]*):(.*)$/s);
  if (!parts) return null;

  const [, left, value] = parts;
  const [rawName, ...paramParts] = left.match(/(?:"[^"]*"|[^";]|")+/g) ?? [""];
  const params = Object.fromEntries(
    paramParts.map((part) => {
      const [, key, paramValue = ""] = part.match(/^([^=]*)=?(.*)$/s)!;
      return [key.toUpperCase(), paramValue.replace(/"/g, "")];
    })
  );

  return {
    name: rawName.toUpperCase(),
    params,
    value,
  };
}

function parseIcsDateList(value: string, params: Record<string, string>) {
  return value
    .split(",")
    .map((item) => parseIcsDate(item.trim(), params))
    .filter((item): item is ParsedIcsDate => Boolean(item));
}

function parseIcsDate(value: string, params: Record<string, string>): ParsedIcsDate | undefined {
  const trimmedValue = value.trim();
  if (!trimmedValue) return undefined;

  const isAllDay = params.VALUE === "DATE" || /^\d{8}$/.test(trimmedValue);
  if (trimmedValue.startsWith("9999")) return undefined;
  if (isAllDay) {
    const dateYmd = toYmd(trimmedValue.replace(/^(\d{4})(\d{2})(\d{2})/, "$1-$2-$3"));
    if (!dateYmd) return undefined;

    return {
      dateYmd,
      time: "",
      isAllDay: true,
    };
  }

  const match = trimmedValue.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})?(Z)?$/);
  if (!match) return undefined;
  const [, year, month, day, hour, minute, , utc] = match;
  const wall = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute)));
  const dateYmd = Number.isNaN(+wall) ? "" : wall.toISOString().slice(0, 10);
  if (!isYmd(dateYmd)) return undefined;
  const zone = utc ? "UTC" : params.TZID ? readZoneName(params.TZID) : undefined;

  return {
    dateYmd,
    time: wall.toISOString().slice(11, 16),
    isAllDay: false,
    zone,
    unknownZone: !!params.TZID && !zone,
  };
}

// INPUT: the name of a time zone in a calendar file, such as "Pacific Standard Time" or "/x/America/Vancouver"
// OUTPUT: a name that the browser knows, "UTC" for all names of it, or undefined
// EFFECT: none
function readZoneName(name: string) {
  const parts = name.trim().split("/");
  for (const candidate of [name.trim(), windowsZones[name.trim()], parts.slice(-3).join("/"), parts.slice(-2).join("/"), parts.at(-1)]) {
    if (!candidate || /^[+-]/.test(candidate)) continue;
    if (/^(Etc\/)?(UTC|GMT|UCT|Zulu|Universal|Greenwich)$/i.test(candidate)) return "UTC";
    try {
      new Intl.DateTimeFormat("en", { timeZone: candidate });
      return candidate;
    } catch {
      continue;
    }
  }
}

// INPUT: a day and time of a calendar file and the time zone of its task
// OUTPUT: the same moment there; unchanged when it names no time zone
// EFFECT: none
function inZone(value: ParsedIcsDate, zone: string | null): ParsedIcsDate {
  if (!value.zone || value.zone === zone || (!zone && value.zone !== "UTC")) return value;
  const ms = moment(value.dateYmd, value.time, value.zone);
  const { date, time } = zone ? local(ms, zone) : { date: dayjs(ms).format("YYYY-MM-DD"), time: dayjs(ms).format("HH:mm") };
  return { ...value, dateYmd: date, time, zone: zone ?? undefined };
}

// INPUT: a repeat rule, the start as written and in the time zone of the task
// OUTPUT: the rule with days of that time zone
// EFFECT: none
function parseRecurrenceRule(
  value: string | undefined,
  written: ParsedIcsDate,
  start: ParsedIcsDate,
  zone: string | null
) {
  const parts = Object.fromEntries(
    (value ?? "").split(";").map((part) => {
      const [key, rawPartValue = ""] = part.split("=");
      return [key.toUpperCase(), rawPartValue];
    })
  );

  const frequency = mapRruleFrequency(parts.FREQ);
  if (!frequency) return undefined;
  const shift = dayjs(start.dateYmd).diff(written.dateYmd, "day");

  const interval = Number(parts.INTERVAL || "1");
  const recurrence: TaskRecurrence = {
    frequency,
    interval: Number.isInteger(interval) && interval > 0 ? interval : 1,
    until: parseRruleUntil(parts.UNTIL, written, zone, shift),
  };

  if (frequency === "WEEKLY") {
    const weekdays = parts.BYDAY
      ? parts.BYDAY.split(",").map((day) => WEEKDAY_MAP[day]).filter(Boolean)
          .map(day => (day + 6 + shift) % 7 + 1)
      : [weekdayNumberFromDate(start.dateYmd)];
    recurrence.weekdays = weekdays;
  }

  if (frequency === "MONTHLY") {
    const monthDays = parts.BYMONTHDAY
      ? parts.BYMONTHDAY
          .split(",")
          .map((day) => Number(day) === dayjs(written.dateYmd).date() ? dayjs(start.dateYmd).date() : Number(day) + shift)
          .filter((day) => Number.isInteger(day) && day >= 1 && day <= 31)
      : [dayjs(start.dateYmd).date()];
    recurrence.monthDays = monthDays;
  }

  const beforeStart: string[] = [];
  const count = Number(parts.COUNT);
  if (!recurrence.until && Number.isSafeInteger(count) && count > 0) {
    if (frequency === "WEEKLY" && interval > 1) {
      const firstDay = WEEKDAY_MAP[parts.WKST] ?? 1;
      const offset = (weekdayNumberFromDate(written.dateYmd) - firstDay + 7) % 7;
      for (let i = offset; i > 0; i--) {
        const date = dayjs(start.dateYmd).subtract(i, "day").format("YYYY-MM-DD");
        if (recurrence.weekdays?.includes(weekdayNumberFromDate(date))) beforeStart.push(date);
      }
    }
    recurrence.until = countedEnd(beforeStart[0] ?? start.dateYmd, recurrence, count + beforeStart.length);
  }
  return { recurrence, beginDate: beforeStart[0] ?? start.dateYmd, beforeStart };
}

// INPUT: first local date, supported repeat rule and number of occurrences before exclusions
// OUTPUT: last scheduled day within the calendar range
// EFFECT: none
function countedEnd(first: string, rule: TaskRecurrence, count: number) {
  const start = dayjs(first);
  const interval = Math.min(MAX_REPEAT_INTERVAL, rule.interval ?? 1);
  const last = "9999-12-31";
  if (rule.frequency === "DAILY" || rule.frequency === "WEEKLY") {
    const offsets = rule.frequency === "DAILY" ? [0] : Array.from({ length: 7 }, (_, i) => i)
      .filter(i => rule.weekdays?.includes((weekdayNumberFromDate(first) - 1 + i) % 7 + 1));
    if (!offsets.length) return first;
    const cycle = Math.floor((count - 1) / offsets.length);
    const days = cycle * interval * (rule.frequency === "DAILY" ? 1 : 7) + offsets[(count - 1) % offsets.length];
    return days > dayjs(last).diff(start, "day") ? last : start.add(days, "day").format("YYYY-MM-DD");
  }

  const yearly = rule.frequency === "YEARLY";
  const days = yearly ? [start.date()] : [...new Set(rule.monthDays)].sort((a, b) => a - b);
  if (!days.length) return first;
  const step = interval * (yearly ? 12 : 1);
  for (let month = start.startOf("month"); month.year() <= 9999; month = month.add(step, "month")) {
    const end = month.daysInMonth();
    for (const day of days) {
      if (day > end || month.date(day).isBefore(start)) continue;
      if (--count === 0) return month.date(day).format("YYYY-MM-DD");
    }
  }
  return last;
}

function mapRruleFrequency(value: string | undefined): RepeatFrequency | undefined {
  if (value === "DAILY") return "DAILY";
  if (value === "WEEKLY") return "WEEKLY";
  if (value === "MONTHLY") return "MONTHLY";
  if (value === "YEARLY") return "YEARLY";
  return undefined;
}

function parseRruleUntil(value: string | undefined, written: ParsedIcsDate, zone: string | null, shift: number) {
  const parsed = value && parseIcsDate(value, {});
  if (!parsed) return null;
  const { dateYmd, time } = inZone(parsed, written.zone ?? zone);
  const missesLastDay = !parsed.isAllDay && !written.isAllDay && time < written.time;
  return dayjs(dateYmd).add(shift - Number(missesLastDay), "day").format("YYYY-MM-DD");
}

function mapIcsPriorityToEmergency(value: string) {
  const numericPriority = Number(value);
  if (!Number.isFinite(numericPriority) || numericPriority <= 0) return 5;
  if (numericPriority <= 2) return 1;
  if (numericPriority <= 4) return 2;
  if (numericPriority === 5) return 3;
  if (numericPriority <= 7) return 4;
  return 5;
}

function buildFallbackUid(event: ParsedIcsEvent) {
  return `${event.title || "imported-event"}-${event.start?.dateYmd ?? "unknown"}`;
}

function decodeIcsText(value: string) {
  return value
    .replace(/\\n/gi, "\n")
    .replace(/\\,/g, ",")
    .replace(/\\;/g, ";")
    .replace(/\\\\/g, "\\")
    .trim();
}

function weekdayNumberFromDate(dateYmd: string) {
  const weekday = dayjs(dateYmd).day();
  return weekday === 0 ? 7 : weekday;
}
