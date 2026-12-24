import dayjs from "dayjs";
import type { Task } from "../types";
import { normalizeTask, getTaskOccurrence } from "./tasks";

export type PlanRowData = { task: Task; occurrenceDate?: string; day?: string | null; key: string };
export type PlanGroup = "today" | "overdue" | "anytime" | "later" | "old" | "done" | "horizon" | "direction";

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

export function buildPlan(tasks: Task[], todayYmd: string) {
  const groups: Record<PlanGroup, PlanRowData[]> = {
    today: [], overdue: [], anytime: [], later: [], old: [], done: [], horizon: [], direction: [],
  };
  const daysAway = (date: string) => (Date.parse(date) - Date.parse(todayYmd)) / 86400000;
  const doneToday = (stamp?: string | null) => stamp && dayjs(stamp).format("YYYY-MM-DD") === todayYmd;
  for (const source of tasks) {
    const task = normalizeTask(source);
    if (task.type === "RECURRING") {
      const occurrence = getTaskOccurrence(task, todayYmd);
      if (occurrence) groups.today.push(row(occurrence, todayYmd));
      for (const [date, override] of Object.entries(task.occurrenceOverrides ?? {})) {
        if (!override.deleted && doneToday(override.completedAt)) groups.done.push(row({ ...task, ...override }, date));
      }
    } else if (task.completedAt) {
      if (doneToday(task.completedAt)) groups.done.push(row(task));
    } else if (!task.date) {
      const group = task.horizon === "HORIZON" ? "horizon" : task.horizon === "DIRECTION" ? "direction" : "anytime";
      groups[group].push(row(task));
    } else {
      const start = daysAway(task.date);
      const end = daysAway(task.endDate ?? task.date);
      const group = end < -30 ? "old" : end < 0 ? "overdue" : start <= 0 ? "today" : start <= 6 ? "later" : start <= 90 ? "horizon" : "direction";
      groups[group].push(row(task, undefined, end < 0 ? task.endDate : task.date));
    }
  }
  for (const rows of Object.values(groups)) rows.sort(compareRows);
  return groups;
}
