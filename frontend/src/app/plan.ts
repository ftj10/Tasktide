import dayjs from "dayjs";
import { weekdayISO, ymd } from "./date";
import type { Task, TaskHorizon } from "../types";
import { normalizeTask, getTaskOccurrence, isScheduleOnly, listRecurringOccurrenceDatesForNormalizedTask } from "./tasks";

export type PlanRowData = { task: Task; occurrenceDate?: string; day?: string | null; key: string };
export type PlanGroup = "today" | "scheduled" | "overdue" | "anytime" | "later" | "old" | "done" | "horizon" | "direction";

function row(task: Task, occurrenceDate?: string, day = occurrenceDate ?? task.date): PlanRowData {
  return { task, occurrenceDate, day, key: JSON.stringify([task.id, occurrenceDate]) };
}

function compareRows(a: PlanRowData, b: PlanRowData) {
  return (a.day ?? "").localeCompare(b.day ?? "")
    || (a.task.startTime || "99").localeCompare(b.task.startTime || "99")
    || (a.task.emergency ?? 5) - (b.task.emergency ?? 5)
    || Date.parse(a.task.createdAt) - Date.parse(b.task.createdAt)
    || a.task.id.localeCompare(b.task.id);
}

// INPUT: a normalized recurring task that needs ticking, and today
// OUTPUT: its one open row: today's, else the latest missed one within 30 days, else the next one within 6 days unless it repeats every day
// EFFECT: none; older misses are ignored even when the latest one is done or skipped
function recurringRow(task: Task, todayYmd: string): { group: "today" | "overdue" | "later"; row: PlanRowData } | undefined {
  const today = dayjs(todayYmd);
  const dates = listRecurringOccurrenceDatesForNormalizedTask(task, today.subtract(30, "day"), today.add(7, "day"));
  const latest = dates.filter(date => date <= todayYmd).at(-1);
  const current = latest && getTaskOccurrence(task, latest);
  if (current) return { group: latest === todayYmd ? "today" : "overdue", row: row(current, latest) };
  const { frequency, interval, weekdays } = task.recurrence ?? {};
  if ((interval ?? 1) === 1 && (frequency === "DAILY" || (frequency === "WEEKLY" && weekdays?.length === 7))) return;
  for (const date of dates) {
    const next = date > todayYmd && getTaskOccurrence(task, date);
    if (next) return { group: "later", row: row(next, date) };
  }
}

export function buildPlan(tasks: Task[], todayYmd: string) {
  const groups: Record<PlanGroup, PlanRowData[]> = {
    today: [], scheduled: [], overdue: [], anytime: [], later: [], old: [], done: [], horizon: [], direction: [],
  };
  const daysAway = (date: string) => (Date.parse(date) - Date.parse(todayYmd)) / 86400000;
  const doneToday = (stamp?: string | null) => stamp && dayjs(stamp).format("YYYY-MM-DD") === todayYmd;
  for (const source of tasks) {
    const task = normalizeTask(source);
    const planDate = task.date ?? task.deadline;
    const recurring = task.type === "RECURRING";
    if (isScheduleOnly(task) && (recurring || task.date)) {
      const occurrence = getTaskOccurrence(task, todayYmd);
      if (occurrence) groups.scheduled.push(row(occurrence, recurring ? todayYmd : undefined));
    } else if (recurring) {
      const open = recurringRow(task, todayYmd);
      if (open) groups[open.group].push(open.row);
      for (const [date, override] of Object.entries(task.occurrenceOverrides ?? {})) {
        if (!override.deleted && doneToday(override.completedAt)) groups.done.push(row({ ...task, ...override }, date));
      }
    } else if (task.completedAt) {
      if (doneToday(task.completedAt)) groups.done.push(row(task));
    } else if (!planDate) {
      const group = task.horizon === "HORIZON" ? "horizon" : task.horizon === "DIRECTION" ? "direction" : "anytime";
      groups[group].push(row(task));
    } else {
      const start = daysAway(planDate);
      const end = daysAway(task.endDate ?? planDate);
      const group = end < -30 ? "old" : end < 0 ? "overdue" : start <= 0 ? "today" : start <= 6 ? "later" : start <= 90 ? "horizon" : "direction";
      groups[group].push(row(task, undefined, end < 0 ? task.endDate ?? planDate : planDate));
    }
  }
  for (const rows of Object.values(groups)) rows.sort(compareRows);
  return groups;
}

export const dateChoices = ["today", "tomorrow", "nextWeek", "pick"] as const;

export type PlanTarget = "today" | "tomorrow" | "nextWeek" | { date: string } | TaskHorizon | "noPlannedDay";

export function moveTask(task: Task, target: PlanTarget, todayYmd: string): Task {
  if (target === "noPlannedDay" || target === "NEXT" || target === "HORIZON" || target === "DIRECTION") {
    if (target === "noPlannedDay" && (!task.date || !task.deadline)) return task;
    if (!task.date && (task.horizon ?? "NEXT") === target) return task;
    return { ...task, trackCompletion: isScheduleOnly(task) ? true : task.trackCompletion, date: null, beginDate: "", endDate: "", startTime: "", endTime: "", horizon: target === "noPlannedDay" ? task.horizon : target };
  }
  const today = dayjs(todayYmd);
  const date = typeof target === "object" ? target.date : ymd(today.add(
    target === "today" ? 0 : target === "tomorrow" ? 1 : 8 - weekdayISO(today), "day"));
  if (date === task.date) return task;
  const span = task.date && task.endDate && task.endDate > task.date
    ? (Date.parse(task.endDate) - Date.parse(task.date)) / 86400000 : 0;
  return { ...task, date, beginDate: date, endDate: ymd(dayjs(date).add(span, "day")), horizon: null };
}
