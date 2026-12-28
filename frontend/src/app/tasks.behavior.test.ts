// INPUT: task helper fixtures
// OUTPUT: behavior coverage for task filtering utilities
// EFFECT: Verifies overdue task detection stays limited to incomplete one-time past tasks
import { describe, expect, it } from "vitest";

import type { Task } from "../types";
import { applySeriesEdit, areTasksEqual, getOverdueTasks, normalizeTask } from "./tasks";

function task(overrides: Partial<Task>): Task {
  return {
    id: "task",
    title: "Task",
    type: "ONCE",
    date: "2026-04-20",
    completedAt: null,
    createdAt: "2026-04-01T00:00:00.000Z",
    updatedAt: "2026-04-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("getOverdueTasks", () => {
  it("returns incomplete one-time tasks before today", () => {
    const overdue = task({ id: "overdue", date: "2026-04-20", completedAt: null });

    expect(getOverdueTasks([overdue], "2026-04-21")).toEqual([overdue]);
  });

  it("counts a three-day task as overdue only after its last day", () => {
    const conference = task({ date: "2026-04-20", endDate: "2026-04-22" });
    expect(getOverdueTasks([conference], "2026-04-21")).toEqual([]);
    expect(getOverdueTasks([conference], "2026-04-22")).toEqual([]);
    expect(getOverdueTasks([conference], "2026-04-23")).toEqual([conference]);
  });

  it("does not return completed tasks before today", () => {
    const completed = task({
      id: "completed",
      date: "2026-04-20",
      completedAt: "2026-04-20T10:00:00.000Z",
    });

    expect(getOverdueTasks([completed], "2026-04-21")).toEqual([]);
  });

  it("does not return tasks due today or later", () => {
    const today = task({ id: "today", date: "2026-04-21" });
    const future = task({ id: "future", date: "2026-04-22" });

    expect(getOverdueTasks([today, future], "2026-04-21")).toEqual([]);
  });

  it("does not return recurring tasks", () => {
    const recurring = task({
      id: "recurring",
      type: "RECURRING",
      date: "2026-04-20",
      recurrence: { frequency: "DAILY", interval: 1, until: null },
    });

    expect(getOverdueTasks([recurring], "2026-04-21")).toEqual([]);
  });
});

it("preserves the travel choice and compares null like an absent value", () => {
  const original = task({});
  const fields = { timeMode: "keep", timeZone: "America/Toronto" } as const;
  expect(areTasksEqual(original, task({ timeZone: null, timeMode: null }))).toBe(true);
  for (const change of [{ timeZone: "UTC" }, { timeMode: "keep" as const }]) {
    expect(areTasksEqual(original, task(change))).toBe(false);
  }
  expect(applySeriesEdit(original, normalizeTask(task(fields)))).toMatchObject(fields);
});
