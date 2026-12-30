import dayjs from "dayjs";
import type { Task } from "../types";
import { getTaskOccurrenceFromNormalizedTask, isScheduleOnly, normalizeTask } from "./tasks";
import { here, local, repeatZone, startMoment } from "./timeZones";

export const NO_NOTIFICATION = -1;

export function validNotifyBefore(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= NO_NOTIFICATION && value <= 1440;
}

export function startNotices(tasks: Task[], from: number, now: number, account?: number | null, zone = here) {
  const due: { task: Task; start: number; lead: number; id: string; tomorrow: boolean }[] = [];
  const day = 86400000;
  const fallback = validNotifyBefore(account) ? account : 15;
  from = Math.max(from, now - day);
  const dateAt = (ms: number, place: string | null) => place ? local(ms, place).date : dayjs(ms).format("YYYY-MM-DD");
  const tomorrow = new Date(Date.parse(dateAt(now, zone)) + day).toISOString().slice(0, 10);
  const windows = new Map<string | null, string[]>();
  const starts = new Map<string, number | null>();
  for (const raw of tasks) {
    try {
      if (!raw || ("deletedAt" in raw && raw.deletedAt)) continue;
      const source = normalizeTask(raw);
      const once = source.type === "ONCE";
      const own = zone && (once ? source.timeMode !== "keep" && source.timeZone : repeatZone(source));
      const place = own || zone;
      if (!windows.has(place)) {
        const dates = [];
        const last = dateAt(now + day, place);
        for (let date = dateAt(from, place); date <= last; date = new Date(Date.parse(date) + day).toISOString().slice(0, 10)) dates.push(date);
        windows.set(place, dates);
      }
      for (const date of windows.get(place)!) {
        const task = once ? source.date === date && source : getTaskOccurrenceFromNormalizedTask(source, date);
        if (!task || (task.completedAt && !isScheduleOnly(task)) || typeof task.startTime !== "string" ||
            !/^([01]?\d|2[0-3]):[0-5]\d$/.test(task.startTime)) continue;
        const lead = task.notifyBefore ?? source.notifyBefore ?? fallback;
        if (lead === NO_NOTIFICATION || !validNotifyBefore(lead)) continue;
        const key = `${date}:${task.startTime}:${place}`;
        if (!starts.has(key)) starts.set(key, place
          ? startMoment({ type: "ONCE", date, timeZone: place, startTime: task.startTime })
          : new Date(`${date}T${task.startTime.padStart(5, "0")}:00`).getTime());
        const start = starts.get(key);
        if (start == null || start < now - 2 * 60000 || start - lead * 60000 <= from || start - lead * 60000 > now) continue;
        const clock = own || (once && source.timeZone && "keep");
        const id = `task:${task.id}:${date}:${task.startTime}${clock ? ":" + clock : ""}:${lead}`;
        due.push({ task, start, lead, id, tomorrow: dateAt(start, zone) === tomorrow });
      }
    } catch {
      continue;
    }
  }
  return due;
}
