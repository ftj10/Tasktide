// INPUT: task collections with various completion and creation dates
// OUTPUT: behavior coverage for period stats, comparison logic, weekday productivity, and empty-state threshold
// EFFECT: Verifies Stats page data functions produce correct aggregates and edge-case results
import dayjs from "dayjs";
import { describe, expect, it, vi } from "vitest";

import type { Task } from "../src/types";
import {
  periodStatsForWindow,
  productivityStatsForDate,
  weekdayProductivitySeries,
} from "../src/app/taskLogic";

function makeTask(overrides: Partial<Task> & Pick<Task, "id">): Task {
  return {
    type: "ONCE",
    title: overrides.id,
    createdAt: "2026-04-01T08:00:00.000Z",
    updatedAt: "2026-04-01T08:00:00.000Z",
    ...overrides,
  };
}

describe("periodStatsForWindow", () => {
  it.each([
    ["2026-12-22", "2026-12-22", 7, 0],
    ["2026-12-23", "2026-12-23", 7, 0],
    ["2026-12-24", "2026-12-24", 7, 1],
    ["2026-12-24", "2026-12-22", 1, 0],
    ["2026-12-24", "2026-12-23", 1, 1],
  ] as const)("on %s counts a multi-day task in the window ending %s (%i days)", (today, end, days, count) => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date(today + "T12:00:00"));
      const task = makeTask({ id: "conference", date: "2026-12-21", endDate: "2026-12-23" });
      expect(periodStatsForWindow([task], end, days).overdueCount).toBe(count);
    } finally {
      vi.useRealTimers();
    }
  });

  it("counts a single-day task once and a recurring task on each overdue date", () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date("2026-12-24T12:00:00"));
      const single = makeTask({ id: "single", date: "2026-12-21" });
      const daily = makeTask({
        id: "daily", type: "RECURRING", beginDate: "2026-12-21",
        recurrence: { frequency: "DAILY", interval: 1, until: null },
      });
      expect(periodStatsForWindow([single], "2026-12-24", 4).overdueCount).toBe(1);
      expect(periodStatsForWindow([daily], "2026-12-24", 4).overdueCount).toBe(3);
    } finally {
      vi.useRealTimers();
    }
  });

  it("returns zeros for an empty task list", () => {
    const stats = periodStatsForWindow([], "2026-04-30", 30);
    expect(stats.completedCount).toBe(0);
    expect(stats.totalCount).toBe(0);
    expect(stats.completionRate).toBe(0);
    expect(stats.createdCount).toBe(0);
    expect(stats.overdueCount).toBe(0);
  });

  it("counts tasks completed within the window", () => {
    const tasks: Task[] = [
      makeTask({
        id: "t1",
        beginDate: "2026-04-28",
        date: "2026-04-28",
        completedAt: "2026-04-28T10:00:00.000Z",
        updatedAt: "2026-04-28T10:00:00.000Z",
        createdAt: "2026-04-28T08:00:00.000Z",
      }),
      makeTask({
        id: "t2",
        beginDate: "2026-04-29",
        date: "2026-04-29",
        completedAt: "2026-04-29T10:00:00.000Z",
        updatedAt: "2026-04-29T10:00:00.000Z",
        createdAt: "2026-04-29T08:00:00.000Z",
      }),
    ];

    const stats = periodStatsForWindow(tasks, "2026-04-30", 7);
    expect(stats.completedCount).toBe(2);
  });

  it("does not count tasks completed outside the window", () => {
    const tasks: Task[] = [
      makeTask({
        id: "t1",
        beginDate: "2026-04-01",
        date: "2026-04-01",
        completedAt: "2026-04-01T10:00:00.000Z",
        updatedAt: "2026-04-01T10:00:00.000Z",
        createdAt: "2026-04-01T08:00:00.000Z",
      }),
    ];

    const stats = periodStatsForWindow(tasks, "2026-04-30", 7);
    expect(stats.completedCount).toBe(0);
    expect(stats.totalCount).toBe(0);
  });

  it("computes completion rate correctly", () => {
    const tasks: Task[] = [
      makeTask({
        id: "completed",
        beginDate: "2026-04-28",
        date: "2026-04-28",
        completedAt: "2026-04-28T10:00:00.000Z",
        updatedAt: "2026-04-28T10:00:00.000Z",
        createdAt: "2026-04-28T08:00:00.000Z",
      }),
      makeTask({
        id: "active",
        beginDate: "2026-04-28",
        date: "2026-04-28",
        createdAt: "2026-04-28T08:00:00.000Z",
        updatedAt: "2026-04-28T08:00:00.000Z",
      }),
    ];

    const stats = periodStatsForWindow(tasks, "2026-04-28", 3);
    expect(stats.completedCount).toBe(1);
    expect(stats.totalCount).toBe(2);
    expect(stats.completionRate).toBe(50);
  });

  it("counts tasks created within the window by createdAt date", () => {
    const tasks: Task[] = [
      makeTask({ id: "t1", createdAt: "2026-04-25T08:00:00.000Z", updatedAt: "2026-04-25T08:00:00.000Z" }),
      makeTask({ id: "t2", createdAt: "2026-04-20T08:00:00.000Z", updatedAt: "2026-04-20T08:00:00.000Z" }),
      makeTask({ id: "t3", createdAt: "2026-04-01T08:00:00.000Z", updatedAt: "2026-04-01T08:00:00.000Z" }),
    ];

    const stats = periodStatsForWindow(tasks, "2026-04-30", 30);
    expect(stats.createdCount).toBe(3);

    const narrowStats = periodStatsForWindow(tasks, "2026-04-30", 7);
    expect(narrowStats.createdCount).toBe(1);
  });

  it("handles window of 1 day without crashing", () => {
    const tasks: Task[] = [
      makeTask({
        id: "t1",
        beginDate: "2026-04-30",
        date: "2026-04-30",
        createdAt: "2026-04-30T08:00:00.000Z",
        updatedAt: "2026-04-30T08:00:00.000Z",
      }),
    ];

    const stats = periodStatsForWindow(tasks, "2026-04-30", 1);
    expect(stats.totalCount).toBeGreaterThanOrEqual(0);
  });

  it("returns 100% completion rate when all tasks are completed", () => {
    const tasks: Task[] = [
      makeTask({
        id: "t1",
        beginDate: "2026-04-28",
        date: "2026-04-28",
        completedAt: "2026-04-28T10:00:00.000Z",
        updatedAt: "2026-04-28T10:00:00.000Z",
        createdAt: "2026-04-28T08:00:00.000Z",
      }),
      makeTask({
        id: "t2",
        beginDate: "2026-04-29",
        date: "2026-04-29",
        completedAt: "2026-04-29T11:00:00.000Z",
        updatedAt: "2026-04-29T11:00:00.000Z",
        createdAt: "2026-04-29T08:00:00.000Z",
      }),
    ];

    const stats = periodStatsForWindow(tasks, "2026-04-30", 7);
    expect(stats.completedCount).toBe(stats.totalCount);
    expect(stats.completionRate).toBe(100);
  });

  it("previous 30-day window starts 30 days before current window end", () => {
    const tasks: Task[] = [
      makeTask({
        id: "old",
        beginDate: "2026-03-20",
        date: "2026-03-20",
        completedAt: "2026-03-20T10:00:00.000Z",
        updatedAt: "2026-03-20T10:00:00.000Z",
        createdAt: "2026-03-20T08:00:00.000Z",
      }),
    ];

    const currentEnd = "2026-04-30";
    const prevEnd = dayjs(currentEnd).subtract(30, "day").format("YYYY-MM-DD");

    const currentStats = periodStatsForWindow(tasks, currentEnd, 30);
    const prevStats = periodStatsForWindow(tasks, prevEnd, 30);

    expect(currentStats.completedCount).toBe(0);
    expect(prevStats.completedCount).toBe(1);
  });
});

describe("weekdayProductivitySeries", () => {
  it("returns exactly 7 entries (Sunday through Saturday)", () => {
    const series = weekdayProductivitySeries([], "2026-04-30", 7);
    expect(series).toHaveLength(7);
    expect(series.map((d) => d.weekday)).toEqual([0, 1, 2, 3, 4, 5, 6]);
  });

  it("returns zero totals for an empty task list", () => {
    const series = weekdayProductivitySeries([], "2026-04-30", 30);
    for (const day of series) {
      expect(day.completedCount).toBe(0);
      expect(day.totalCount).toBe(0);
      expect(day.completionRate).toBe(0);
    }
  });

  it("accumulates tasks on the correct weekday", () => {
    const tasks: Task[] = [
      makeTask({
        id: "monday-task",
        beginDate: "2026-04-27",
        date: "2026-04-27",
        completedAt: "2026-04-27T10:00:00.000Z",
        updatedAt: "2026-04-27T10:00:00.000Z",
        createdAt: "2026-04-27T08:00:00.000Z",
      }),
    ];

    const dayOfWeek = dayjs("2026-04-27").day();
    const series = weekdayProductivitySeries(tasks, "2026-04-30", 7);
    const mondayEntry = series.find((d) => d.weekday === dayOfWeek);

    expect(mondayEntry).toBeDefined();
    expect(mondayEntry!.completedCount).toBe(1);
  });

  it("computes 100% completion rate for a weekday where all tasks are done", () => {
    const tasks: Task[] = [
      makeTask({
        id: "t1",
        beginDate: "2026-04-28",
        date: "2026-04-28",
        completedAt: "2026-04-28T10:00:00.000Z",
        updatedAt: "2026-04-28T10:00:00.000Z",
        createdAt: "2026-04-28T08:00:00.000Z",
      }),
    ];

    const dayOfWeek = dayjs("2026-04-28").day();
    const series = weekdayProductivitySeries(tasks, "2026-04-30", 7);
    const entry = series.find((d) => d.weekday === dayOfWeek);

    expect(entry!.completionRate).toBe(100);
  });
});

it("excludes an unticked Schedule-Only lecture from the completion rate", () => {
  const day = "2026-04-01";
  const done = makeTask({ id: "assignment", date: day, completedAt: day + "T12:00:00" });
  const lecture = makeTask({ id: "lecture", type: "RECURRING", beginDate: day, trackCompletion: false,
    recurrence: { frequency: "DAILY", interval: 1 } });
  expect(productivityStatsForDate([done, lecture], day).totalCount).toBe(1);
});

it.each(["2026-04-01", "2026-04-05"])("counts a finished three-day task only on its local tick day %s", day => {
  const task = makeTask({ id: "project", date: "2026-04-02", endDate: "2026-04-04" });
  expect(periodStatsForWindow([task], "2026-04-05", 5).totalCount).toBe(1);
  const finished = { ...task, completedAt: day + "T23:30:00" };
  for (const date of ["2026-04-01", "2026-04-02", "2026-04-03", "2026-04-04", "2026-04-05"]) {
    expect(productivityStatsForDate([finished], date)).toMatchObject({
      completedCount: Number(date === day), totalCount: Number(date === day),
    });
  }
});

it("keeps a perfect day and its streak when a lecture is added and when its previous tick is retained", async () => {
  const { computeStreakStats, taskTypeBreakdown, priorityBreakdown } = await import("../src/app/taskLogic");
  const day = "2026-04-02";
  const tracked = makeTask({ id: "reading", date: day, completedAt: day + "T10:00:00" });
  const lecture = makeTask({ id: "lecture", type: "RECURRING", beginDate: "2026-04-01",
    recurrence: { frequency: "DAILY" }, trackCompletion: false });
  const ticked = { ...lecture, occurrenceOverrides: { "2026-04-01": { completedAt: "2026-04-01T09:00:00" } } };
  for (const [tasks, count] of [[[tracked], 1], [[tracked, lecture], 1], [[tracked, ticked], 2]] as const) {
    const collection = [...tasks];
    expect(productivityStatsForDate(collection, day)).toEqual({ completedCount: 1, totalCount: 1, completionRate: 100 });
    expect(periodStatsForWindow(collection, day, 2)).toEqual({
      completedCount: count, totalCount: count, completionRate: 100, createdCount: 1, overdueCount: 0,
    });
    expect(computeStreakStats(collection, day)).toEqual({ currentStreak: count, longestStreak: count });
    for (const breakdown of [taskTypeBreakdown, priorityBreakdown, weekdayProductivitySeries]) {
      const rows = breakdown(collection, day, 2);
      expect(rows.reduce((sum, row) => sum + row.totalCount, 0)).toBe(count);
      expect(rows.reduce((sum, row) => sum + row.completedCount, 0)).toBe(count);
    }
  }
});
