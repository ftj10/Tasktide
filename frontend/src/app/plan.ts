import { shownTask, storedTask } from "./timeZones";
import dayjs from "dayjs";
import { weekdayISO, ymd } from "./date";
import type { Task, TaskHorizon } from "../types";
import { shownRepetition, shownRepetitions, normalizeTask, getTaskOccurrence, isScheduleOnly } from "./tasks";

export type PlanGroup = "today" | "scheduled" | "overdue" | "anytime" | "later" | "old" | "done" | "horizon" | "direction";
export type NextStep = { task: Task; when?: "overdue" | "today" | { value: number; unit: "day" | "week" | "month" | "year" } };
export type PlanRowData = {
  task: Task; occurrenceDate?: string; day?: string | null; key: string;
  group?: PlanGroup; parent?: Task; steps?: PlanRowData[]; next?: NextStep | null;
};

function row(task: Task, occurrenceDate?: string, day = occurrenceDate ?? task.date): PlanRowData {
  return { task, occurrenceDate, day, key: JSON.stringify([task.id, occurrenceDate]) };
}

export function compareRows(a: PlanRowData, b: PlanRowData) {
  return (a.day ?? "").localeCompare(b.day ?? "")
    || (a.task.startTime || "99").localeCompare(b.task.startTime || "99")
    || (a.task.emergency ?? 5) - (b.task.emergency ?? 5)
    || Date.parse(a.task.createdAt) - Date.parse(b.task.createdAt)
    || a.task.id.localeCompare(b.task.id);
}

export function repeatsDaily(task: Task) {
  const { frequency, interval, weekdays } = task.recurrence ?? {};
  return (interval ?? 1) === 1 && (frequency === "DAILY" || (frequency === "WEEKLY" && weekdays?.length === 7));
}

// INPUT: a normalized recurring task that needs ticking, and today
// OUTPUT: its one open row: today's, else the latest missed one within 30 days, else the next one within 6 days unless it repeats every day
// EFFECT: none; older misses are ignored even when the latest one is done or skipped
function recurringRow(task: Task, todayYmd: string): { group: "today" | "overdue" | "later"; row: PlanRowData } | undefined {
  const today = dayjs(todayYmd);
  const start = ymd(today.subtract(30, "day"));
  const end = ymd(today.add(7, "day"));
  const daily = repeatsDaily(task);
  let latest: ReturnType<typeof shownRepetition> | undefined;
  for (const item of shownRepetitions(task, start, end, undefined, true)) {
    const open = !item.deleted && !item.completedAt;
    if (item.shownDay <= todayYmd) {
      latest = open ? item : undefined;
      if (item.shownDay === todayYmd && open) return { group: "today", row: row(item, item.originalDay, todayYmd) };
    } else {
      if (latest || daily) break;
      if (open) return { group: "later", row: row(item, item.originalDay, item.shownDay) };
    }
  }
  if (latest) return { group: "overdue", row: row(latest, latest.originalDay, latest.shownDay) };
}

const distance = (group?: PlanGroup) => group === "direction" ? 2 : group === "horizon" ? 1 : 0;
const planDateOf = (task: Task) => task.date ?? task.deadline;

export function daysBetween(from: string, to: string) { return (Date.parse(to) - Date.parse(from)) / 86400000; }

function compareSteps(a: Task, b: Task) {
  return (planDateOf(a) ?? "9999-99-99").localeCompare(planDateOf(b) ?? "9999-99-99")
    || (a.startTime || "99").localeCompare(b.startTime || "99")
    || Date.parse(a.createdAt) - Date.parse(b.createdAt)
    || a.id.localeCompare(b.id);
}

function nextStep(task: Task, todayYmd: string): NextStep {
  const start = planDateOf(task);
  if (!start) return { task };
  if ((task.endDate ?? start) < todayYmd) return { task, when: "overdue" };
  const days = daysBetween(todayYmd, start);
  if (days <= 0) return { task, when: "today" };
  const [unit, size] = days < 14 ? ["day", 1] as const : days < 56 ? ["week", 7] as const : days < 330 ? ["month", 30.44] as const : ["year", 365.25] as const;
  return { task, when: { value: Math.round(days / size), unit } };
}

// INPUT: rows of all open one-time tasks by id, and today
// OUTPUT: none
// EFFECT: Fills in each row's parent, steps and next step; links that are part of a circle do not count
function linkRows(rows: Map<string, PlanRowData>, todayYmd: string) {
  const parents = new Map<PlanRowData, PlanRowData>();
  for (const row of rows.values()) {
    const parent = row.task.parentId ? rows.get(row.task.parentId) : undefined;
    if (parent && !isScheduleOnly(parent.task)) parents.set(row, parent);
  }
  const checked = new Set<PlanRowData>();
  for (const start of rows.values()) {
    const path: PlanRowData[] = [];
    const seen = new Set<PlanRowData>();
    let row: PlanRowData | undefined = start;
    while (row && !checked.has(row) && !seen.has(row)) {
      seen.add(row);
      path.push(row);
      row = parents.get(row);
    }
    if (row && seen.has(row)) for (const member of path.slice(path.indexOf(row))) parents.delete(member);
    for (const member of path) checked.add(member);
  }
  for (const row of rows.values()) row.steps = [];
  for (const [row, parent] of parents) {
    row.parent = parent.task;
    parent.steps!.push(row);
  }
  const ordered = [...rows.values()].filter(row => !row.parent);
  for (let i = 0; i < ordered.length; i++) ordered.push(...ordered[i].steps!);
  const nearest = new Map<PlanRowData, Task>();
  for (const row of ordered.reverse()) {
    row.steps!.sort((a, b) => compareSteps(a.task, b.task));
    const below = row.steps!.flatMap(step => [step.task, nearest.get(step) ?? []].flat()).sort(compareSteps)[0];
    if (below) nearest.set(row, below);
    if (below && distance(row.group)) row.next = nextStep(below, todayYmd);
    else if (!below && row.group === "direction" && !planDateOf(row.task)) row.next = null;
  }
}

function hiddenUnderParent(row: PlanRowData, rows: Map<string, PlanRowData>) {
  const parent = row.parent && distance(rows.get(row.parent.id)?.group);
  return !!parent && distance(row.group) >= parent;
}

export function layOut(tasks: Task[], todayYmd: string) {
  const groups: Record<PlanGroup, PlanRowData[]> = {
    today: [], scheduled: [], overdue: [], anytime: [], later: [], old: [], done: [], horizon: [], direction: [],
  };
  const open = new Map<string, PlanRowData>();
  const put = (group: PlanGroup, data: PlanRowData) => { groups[group].push({ ...data, group }); };
  const doneToday = (stamp?: string | null) => stamp && dayjs(stamp).format("YYYY-MM-DD") === todayYmd;
  for (const source of tasks) {
    const task = shownTask(normalizeTask(source));
    const planDate = planDateOf(task);
    const lastDay = task.endDate ?? planDate;
    if (task.type === "RECURRING") {
      if (isScheduleOnly(task)) {
        for (const item of shownRepetitions(task, todayYmd)) put("scheduled", row(item, item.originalDay, todayYmd));
        continue;
      }
      const current = recurringRow(task, todayYmd);
      if (current) put(current.group, current.row);
      for (const [date, override] of Object.entries(task.occurrenceOverrides ?? {})) {
        if (!override.deleted && doneToday(override.completedAt)) {
          const item = shownRepetition(task, date);
          put("done", row(item, date, item.shownDay));
        }
      }
    } else if (isScheduleOnly(task) && task.date) {
      if (lastDay! >= todayYmd) open.set(task.id, { ...row(task), group: "scheduled" });
    } else if (task.completedAt) {
      if (doneToday(task.completedAt)) put("done", row(task));
    } else if (!planDate) {
      open.set(task.id, { ...row(task), group: task.horizon === "HORIZON" ? "horizon" : task.horizon === "DIRECTION" ? "direction" : "anytime" });
    } else {
      const start = daysBetween(todayYmd, planDate);
      const end = daysBetween(todayYmd, lastDay!);
      const group = end < -30 ? "old" : end < 0 ? "overdue" : start <= 0 ? "today" : start <= 6 ? "later" : start <= 90 ? "horizon" : "direction";
      open.set(task.id, { ...row(task, undefined, end < 0 ? lastDay : planDate), group });
    }
  }
  linkRows(open, todayYmd);
  for (const data of open.values()) {
    if (data.group === "scheduled" ? getTaskOccurrence(data.task, todayYmd) : !hiddenUnderParent(data, open)) groups[data.group!].push(data);
  }
  for (const rows of Object.values(groups)) rows.sort(compareRows);
  return { groups, open };
}

export function buildPlan(tasks: Task[], todayYmd: string) {
  return layOut(tasks, todayYmd).groups;
}

// INPUT: all tasks, today, and the id of an open one-time task
// OUTPUT: its group on Plan, its number of steps, the parent it is linked to, and that parent again when it shows only there
// EFFECT: none
export function findPlace(tasks: Task[], todayYmd: string, id: string): { group: PlanGroup; steps: number; link?: Task; parent?: Task } | undefined {
  const { open } = layOut(tasks, todayYmd);
  const found = open.get(id);
  return found?.group && { group: found.group, steps: found.steps!.length, link: found.parent, parent: hiddenUnderParent(found, open) ? found.parent : undefined };
}

// INPUT: all tasks, today, and the id of the item that would become a step
// OUTPUT: the open items in the two farther sections that may be its parent, long-term first
// EFFECT: none; leaves out the item itself and everything linked below it, even through finished items
export function listParents(tasks: Task[], todayYmd: string, childId?: string): Task[] {
  const { open } = layOut(tasks, todayYmd);
  const below = new Set([childId]);
  if (childId) {
    const steps = new Map<string, string[]>();
    for (const { id, parentId } of tasks) {
      if (!parentId) continue;
      const siblings = steps.get(parentId);
      if (siblings) siblings.push(id);
      else steps.set(parentId, [id]);
    }
    for (const id of below) for (const step of steps.get(id!) ?? []) below.add(step);
  }
  return [...open.values()].filter(data => distance(data.group) && !below.has(data.task.id))
    .sort((a, b) => distance(b.group) - distance(a.group) || a.task.title.localeCompare(b.task.title)).map(data => data.task);
}

export const dateChoices = ["today", "tomorrow", "nextWeek", "pick"] as const;

export type PlanTarget = "today" | "tomorrow" | "nextWeek" | { date: string } | TaskHorizon | "noPlannedDay";

export function moveTask(source: Task, target: PlanTarget, todayYmd: string): Task {
  const task = shownTask(source);
  if (target === "noPlannedDay" || target === "NEXT" || target === "HORIZON" || target === "DIRECTION") {
    if (target === "noPlannedDay" && (!task.date || !task.deadline)) return source;
    if (!task.date && (task.horizon ?? "NEXT") === target) return source;
    return storedTask({ ...task, trackCompletion: isScheduleOnly(task) ? true : task.trackCompletion, date: null, beginDate: "", endDate: "", startTime: "", endTime: "", notifyBefore: null, horizon: target === "noPlannedDay" ? task.horizon : target }, source);
  }
  const today = dayjs(todayYmd);
  const date = typeof target === "object" ? target.date : ymd(today.add(
    target === "today" ? 0 : target === "tomorrow" ? 1 : 8 - weekdayISO(today), "day"));
  if (date === task.date) return source;
  const span = task.date && task.endDate && task.endDate > task.date
    ? (Date.parse(task.endDate) - Date.parse(task.date)) / 86400000 : 0;
  return storedTask({ ...task, date, beginDate: date, endDate: ymd(dayjs(date).add(span, "day")), horizon: null }, source);
}

export function moveRestoreFields(source: Task, moved: Task) {
  const scheduleFields = ["date", "beginDate", "endDate", "startTime", "endTime", "notifyBefore", "timeZone", "horizon", "trackCompletion"] as const;
  const restore = Object.fromEntries(scheduleFields.filter(key => source[key] !== moved[key]).map(key => [key, source[key]]));
  if ("timeZone" in restore) restore.timeZone ??= null;
  if ("horizon" in restore) restore.horizon ??= null;
  return restore;
}
