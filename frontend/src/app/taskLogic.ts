// INPUT: task collections, date ranges, and persisted completion timestamps
// OUTPUT: filtered task lists and calendar event records
// EFFECT: Converts raw planner data into the day and week views used across the scheduling features
import { here, repeatZone, shownTask } from "./timeZones";
import dayjs from "dayjs";
import type { Task } from "../types";
import { ymd } from "./date";
import {
  getTaskOccurrenceCompletedAt,
  getTaskOccurrenceFromNormalizedTask,
  getTaskOccurrenceSnapshotFromNormalizedTask,
  shownRepetitions,
  normalizeTask,
  isScheduleOnly,
} from "./tasks";

export type ProductivityStats = {
  completedCount: number;
  totalCount: number;
  completionRate: number;
};

export type DailyProductivityStats = ProductivityStats & {
  dateYmd: string;
};

export type TaskLook = "open" | "missed" | "done" | "scheduled" | "old";

function calendarOccurrence(task: Task, day: string, today: string): (Task & { look: TaskLook; originalDay?: string }) | null {
  const lastDay = task.type === "ONCE" ? task.endDate || task.date : day;
  if (!lastDay || day > lastDay) return null;
  const occurrence = task.type === "ONCE" ? getTaskOccurrenceSnapshotFromNormalizedTask(task, day) : task;
  if (!occurrence) return null;

  const scheduled = isScheduleOnly(task);
  let look: TaskLook = "open";
  if (lastDay < today) {
    const older = dayjs(today).diff(dayjs(lastDay), "day") > 30;
    if (older && task.type !== "ONCE") return null;
    if (scheduled) look = "scheduled";
    else if (occurrence.completedAt) look = "done";
    else look = older ? "old" : "missed";
  } else if (!scheduled && occurrence.completedAt) {
    return null;
  }
  return { ...occurrence, look };
}

export function taskLookForDate(task: Task, day: string, today: string, originalDay?: string): TaskLook | null {
  return calendarTasksForDate([task], day, today).find(item => !originalDay || item.originalDay === originalDay)?.look ?? null;
}

export function calendarTasksForDate(tasks: Task[], day: string, today: string) {
  return tasks.flatMap(raw => {
    const task = shownTask(normalizeTask(raw));
    return (task.type === "RECURRING" ? [...shownRepetitions(task, day)] : [task]).flatMap(item => {
      const occurrence = calendarOccurrence(item, day, today);
      return occurrence ? [occurrence] : [];
    });
  }).sort((a, b) => (a.emergency ?? 5) - (b.emergency ?? 5) || a.title.localeCompare(b.title));
}

export type PlannerCalendarEvent = {
  id: string;
  title: string;
  start: string;
  end?: string;
  allDay: boolean;
  extendedProps: {
    look: TaskLook;
    taskId: string;
    occurrenceDate?: string;
    task?: Task;
    sourceTask?: Task;
  };
  backgroundColor: string;
  borderColor: string;
  textColor: string;
};

// INPUT: all tasks and selected date
// OUTPUT: tasks visible on the selected day
// EFFECT: Resolves which temporary and permanent tasks belong in the Today and Month views
export function tasksForDate(all: Task[], dateYmd: string): Task[] {
  return all
    .map(task => shownTask(normalizeTask(task)))
    .flatMap((task) => {
      if (task.type === "RECURRING") return [...shownRepetitions(task, dateYmd)].filter(item => !item.completedAt || isScheduleOnly(task));
      const occurrence = getTaskOccurrenceFromNormalizedTask(task, dateYmd);
      if (!occurrence) return [];
      return [occurrence];
    })
    .sort((a, b) => {
      const ea = a.emergency ?? 5;
      const eb = b.emergency ?? 5;
      if (ea !== eb) return ea - eb;
      return a.title.localeCompare(b.title);
    });
}

// INPUT: all tasks and selected date
// OUTPUT: tasks completed on the selected day
// EFFECT: Builds the retained completion history used for task undo and recent productivity review
export function completedTasksForDate(all: Task[], dateYmd: string): Task[] {
  return all
    .map(task => shownTask(normalizeTask(task)))
    .flatMap((task) => {
      if (task.type === "RECURRING") return [...shownRepetitions(task, dateYmd)].filter(item => item.completedAt);
      if (task.date === null) {
        return task.completedAt && ymd(dayjs(task.completedAt)) === dateYmd ? [task] : [];
      }
      const occurrence = getTaskOccurrenceSnapshotFromNormalizedTask(task, dateYmd);
      if (!occurrence) return [];
      const completedAt = getTaskOccurrenceCompletedAt(task, dateYmd);
      if (!completedAt) return [];
      return [{ ...occurrence, completedAt }];
    })
    .sort((a, b) => String(b.completedAt ?? "").localeCompare(String(a.completedAt ?? "")));
}

function statsTasksForDate(all: Task[], dateYmd: string) {
  const active: Task[] = [];
  const completed: Task[] = [];
  for (const raw of all) {
    const task = shownTask(normalizeTask(raw));
    if (task.type === "ONCE") {
      const multiDay = task.date && task.endDate && task.endDate > task.date;
      const day = task.completedAt && (!task.date || multiDay)
        ? ymd(dayjs(task.completedAt))
        : task.endDate ?? task.date;
      if (day !== dateYmd) continue;
      if (task.completedAt) completed.push(task);
      else if (!isScheduleOnly(task)) active.push(task);
    } else {
      const occurrence = getTaskOccurrenceSnapshotFromNormalizedTask(task, dateYmd);
      if (!occurrence) continue;
      if (occurrence.completedAt) completed.push(occurrence);
      else if (!isScheduleOnly(task)) active.push(occurrence);
    }
  }
  return { active, completed };
}

// INPUT: all tasks and selected date
// OUTPUT: task completion summary for that day
// EFFECT: Produces one-day productivity statistics from the retained completion source of truth
export function productivityStatsForDate(all: Task[], dateYmd: string): ProductivityStats {
  const { active, completed } = statsTasksForDate(all, dateYmd);
  return buildProductivityStats(completed.length, active.length + completed.length);
}

// INPUT: all tasks, selected date, and rolling day window
// OUTPUT: aggregated task completion summary for that period
// EFFECT: Lets planner surfaces show recent productivity trends backed by persisted completedAt timestamps
export function productivityStatsForRollingWindow(all: Task[], dateYmd: string, windowDays: number): ProductivityStats {
  all = all.map(task => shownTask(task));
  const safeWindowDays = Math.max(1, windowDays);
  let completedCount = 0;
  let totalCount = 0;

  for (let offset = 0; offset < safeWindowDays; offset += 1) {
    const targetDate = dayjs(dateYmd).subtract(offset, "day").format("YYYY-MM-DD");
    const dayStats = productivityStatsForDate(all, targetDate);
    completedCount += dayStats.completedCount;
    totalCount += dayStats.totalCount;
  }

  return buildProductivityStats(completedCount, totalCount);
}

// INPUT: all tasks, selected date, and rolling day window
// OUTPUT: per-day productivity summaries ordered from oldest to newest
// EFFECT: Feeds chart-style planner visualizations from the same retained completion history used by summary statistics
export function productivityStatsSeries(all: Task[], dateYmd: string, windowDays: number): DailyProductivityStats[] {
  all = all.map(task => shownTask(task));
  const safeWindowDays = Math.max(1, windowDays);
  const series: DailyProductivityStats[] = [];

  for (let offset = safeWindowDays - 1; offset >= 0; offset -= 1) {
    const targetDate = dayjs(dateYmd).subtract(offset, "day").format("YYYY-MM-DD");
    const dayStats = productivityStatsForDate(all, targetDate);
    series.push({
      dateYmd: targetDate,
      ...dayStats,
    });
  }

  return series;
}

// INPUT: all tasks and visible calendar range
// OUTPUT: calendar events for FullCalendar
// EFFECT: Expands planner tasks into week-view event records for the scheduling feature
export function toCalendarEventsForRange(
  all: Task[],
  rangeStart: dayjs.Dayjs,
  rangeEnd: dayjs.Dayjs,
  today = ymd(dayjs()),
  timeGrid = false
) {
  const events: PlannerCalendarEvent[] = [];
  const normalizedTasks = all.map(task => shownTask(normalizeTask(task)));

  const permanentColorMap: { [level: number]: { bg: string; border: string; text: string } } = {
    1: { bg: "#0D47A1", border: "#08306B", text: "#FFFFFF" },
    2: { bg: "#1565C0", border: "#0D47A1", text: "#FFFFFF" },
    3: { bg: "#1E88E5", border: "#1565C0", text: "#FFFFFF" },
    4: { bg: "#90CAF9", border: "#42A5F5", text: "#000000" },
    5: { bg: "#E3F2FD", border: "#BBDEFB", text: "#000000" },
  };

  const temporaryColorMap: { [level: number]: { bg: string; border: string; text: string } } = {
    1: { bg: "#F57F17", border: "#E65100", text: "#000000" },
    2: { bg: "#F9A825", border: "#F57F17", text: "#000000" },
    3: { bg: "#FDD835", border: "#FBC02D", text: "#000000" },
    4: { bg: "#FFF59D", border: "#FDD835", text: "#000000" },
    5: { bg: "#FFFDE7", border: "#FFF9C4", text: "#000000" },
  };

  for (const task of normalizedTasks) {
    if (task.recurrence?.frequency !== "NONE") continue;

    const occurrence = calendarOccurrence(task, task.beginDate ?? "", today);
    if (!occurrence?.beginDate) continue;

    const d = dayjs(occurrence.beginDate);
    const endDate = occurrence.endDate || occurrence.beginDate;
    const endDay = dayjs(endDate);
    if (endDay.isBefore(rangeStart, "day")) continue;
    if (d.isAfter(rangeEnd.subtract(1, "day"), "day")) continue;

    const level = occurrence.emergency ?? 5;
    const col = temporaryColorMap[level] ?? temporaryColorMap[5];

    events.push({
      id: task.id,
      title: occurrence.title,
      start: occurrence.beginDate,
      end:
        endDate === occurrence.beginDate
          ? undefined
          : endDay.add(1, "day").format("YYYY-MM-DD"),
      allDay: true,
      extendedProps: { look: occurrence.look, taskId: task.id, task: occurrence },
      backgroundColor: col.bg,
      borderColor: col.border,
      textColor: col.text,
    });
  }

  for (const task of normalizedTasks) {
    if (task.recurrence?.frequency === "NONE") continue;

    const zone = repeatZone(task);
    const first = ymd(rangeStart);
    const start = timeGrid && zone && zone !== here ? ymd(rangeStart.subtract(1, "day")) : first;
    for (const item of shownRepetitions(task, start, ymd(rangeEnd))) {
      if (item.shownDay < first && (!item.endDate || item.endDate < first || !item.endTime || item.endTime === "00:00")) continue;
      const dateStr = item.originalDay;
      const occurrence = calendarOccurrence(item, item.shownDay, today);
      if (!occurrence) continue;

      const level = occurrence.emergency ?? 5;
      const col = permanentColorMap[level] ?? permanentColorMap[5];

      events.push({
        id: `${task.id}::${dateStr}`,
        title: occurrence.title,
        start: item.shownDay,
        allDay: true,
        extendedProps: { look: occurrence.look, taskId: task.id, occurrenceDate: dateStr, task: occurrence },
        backgroundColor: col.bg,
        borderColor: col.border,
        textColor: col.text,
      });
    }
  }

  return events;
}

export type PeriodStats = {
  completedCount: number;
  totalCount: number;
  completionRate: number;
  createdCount: number;
  overdueCount: number;
};

export type WeekdayStats = {
  weekday: number;
  completedCount: number;
  totalCount: number;
  completionRate: number;
};

// INPUT: all tasks, inclusive end date, and number of days in the window
// OUTPUT: aggregated productivity and creation metrics for that period
// EFFECT: Powers the Stats page period summary and comparison cards
export function periodStatsForWindow(all: Task[], endDateYmd: string, windowDays: number): PeriodStats {
  all = all.map(task => shownTask(task));
  const safeWindowDays = Math.max(1, windowDays);
  const today = dayjs().format("YYYY-MM-DD");
  const startDateYmd = dayjs(endDateYmd).subtract(safeWindowDays - 1, "day").format("YYYY-MM-DD");

  let completedCount = 0;
  let totalCount = 0;
  let overdueCount = 0;

  for (let offset = 0; offset < safeWindowDays; offset++) {
    const dateYmd = dayjs(endDateYmd).subtract(offset, "day").format("YYYY-MM-DD");
    const { active, completed } = statsTasksForDate(all, dateYmd);
    completedCount += completed.length;
    totalCount += active.length + completed.length;
    if (dateYmd < today) overdueCount += active.length;
  }

  const createdCount = all.filter((task) => {
    if (isScheduleOnly(normalizeTask(task))) return false;
    const d = task.createdAt.slice(0, 10);
    return d >= startDateYmd && d <= endDateYmd;
  }).length;

  return {
    completedCount,
    totalCount,
    completionRate: totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0,
    createdCount,
    overdueCount,
  };
}

// INPUT: all tasks, inclusive end date, and number of days to look back
// OUTPUT: per-weekday productivity totals (Sunday=0 … Saturday=6)
// EFFECT: Identifies most and least productive days for Stats page insights
export function weekdayProductivitySeries(all: Task[], endDateYmd: string, windowDays: number): WeekdayStats[] {
  all = all.map(task => shownTask(task));
  const safeWindowDays = Math.max(1, windowDays);
  const counts = new Map<number, { completed: number; total: number }>();

  for (let offset = 0; offset < safeWindowDays; offset++) {
    const dateYmd = dayjs(endDateYmd).subtract(offset, "day").format("YYYY-MM-DD");
    const dow = dayjs(dateYmd).day();
    const dayStats = productivityStatsForDate(all, dateYmd);
    const prev = counts.get(dow) ?? { completed: 0, total: 0 };
    counts.set(dow, {
      completed: prev.completed + dayStats.completedCount,
      total: prev.total + dayStats.totalCount,
    });
  }

  return [0, 1, 2, 3, 4, 5, 6].map((weekday) => {
    const { completed = 0, total = 0 } = counts.get(weekday) ?? {};
    return {
      weekday,
      completedCount: completed,
      totalCount: total,
      completionRate: total > 0 ? Math.round((completed / total) * 100) : 0,
    };
  });
}

function buildProductivityStats(completedCount: number, totalCount: number): ProductivityStats {
  return {
    completedCount,
    totalCount,
    completionRate: totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0,
  };
}

export type StreakResult = {
  currentStreak: number;
  longestStreak: number;
};

// INPUT: all tasks and today's date string
// OUTPUT: current consecutive-day streak and all-time longest streak
// EFFECT: Scans up to 365 days of completion history to build streak counters
export function computeStreakStats(all: Task[], todayYmd: string): StreakResult {
  all = all.map(task => shownTask(task));
  const LOOK_BACK = 365;
  const hasCompletion: boolean[] = [];

  for (let offset = 0; offset < LOOK_BACK; offset++) {
    const dateYmd = dayjs(todayYmd).subtract(offset, "day").format("YYYY-MM-DD");
    hasCompletion.push(statsTasksForDate(all, dateYmd).completed.length > 0);
  }

  let currentStreak = 0;
  const startOffset = hasCompletion[0] ? 0 : 1;
  for (let i = startOffset; i < LOOK_BACK; i++) {
    if (hasCompletion[i]) currentStreak++;
    else break;
  }

  let longestStreak = 0;
  let run = 0;
  for (const c of hasCompletion) {
    if (c) { run++; longestStreak = Math.max(longestStreak, run); }
    else run = 0;
  }

  return { currentStreak, longestStreak };
}

export type CategoryBreakdownItem = {
  label: string;
  completedCount: number;
  totalCount: number;
  completionRate: number;
};

// INPUT: all tasks, end date, window in days
// OUTPUT: per-type completion breakdown sorted by total count descending
// EFFECT: Groups scheduled and completed tasks by task type for the Stats category panel
export function taskTypeBreakdown(all: Task[], endDateYmd: string, windowDays: number): CategoryBreakdownItem[] {
  all = all.map(task => shownTask(task));
  const safeWindowDays = Math.max(1, windowDays);
  const byType = new Map<string, { completed: number; total: number }>();

  for (let offset = 0; offset < safeWindowDays; offset++) {
    const dateYmd = dayjs(endDateYmd).subtract(offset, "day").format("YYYY-MM-DD");
    const { active, completed } = statsTasksForDate(all, dateYmd);
    for (const task of active) {
      const k = task.type;
      const p = byType.get(k) ?? { completed: 0, total: 0 };
      byType.set(k, { completed: p.completed, total: p.total + 1 });
    }
    for (const task of completed) {
      const k = task.type;
      const p = byType.get(k) ?? { completed: 0, total: 0 };
      byType.set(k, { completed: p.completed + 1, total: p.total + 1 });
    }
  }

  return Array.from(byType.entries())
    .map(([type, { completed, total }]) => ({
      label: type,
      completedCount: completed,
      totalCount: total,
      completionRate: total > 0 ? Math.round((completed / total) * 100) : 0,
    }))
    .sort((a, b) => b.totalCount - a.totalCount);
}

// INPUT: all tasks, end date, window in days
// OUTPUT: per-priority completion breakdown sorted by priority ascending (1=highest)
// EFFECT: Groups scheduled and completed tasks by emergency level for the Stats priority panel
export function priorityBreakdown(all: Task[], endDateYmd: string, windowDays: number): CategoryBreakdownItem[] {
  all = all.map(task => shownTask(task));
  const safeWindowDays = Math.max(1, windowDays);
  const byPriority = new Map<number, { completed: number; total: number }>();

  for (let offset = 0; offset < safeWindowDays; offset++) {
    const dateYmd = dayjs(endDateYmd).subtract(offset, "day").format("YYYY-MM-DD");
    const { active, completed } = statsTasksForDate(all, dateYmd);
    for (const task of active) {
      const k = task.emergency ?? 5;
      const p = byPriority.get(k) ?? { completed: 0, total: 0 };
      byPriority.set(k, { completed: p.completed, total: p.total + 1 });
    }
    for (const task of completed) {
      const k = task.emergency ?? 5;
      const p = byPriority.get(k) ?? { completed: 0, total: 0 };
      byPriority.set(k, { completed: p.completed + 1, total: p.total + 1 });
    }
  }

  return Array.from(byPriority.entries())
    .sort(([a], [b]) => a - b)
    .map(([priority, { completed, total }]) => ({
      label: String(priority),
      completedCount: completed,
      totalCount: total,
      completionRate: total > 0 ? Math.round((completed / total) * 100) : 0,
    }));
}
