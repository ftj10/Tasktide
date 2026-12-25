// INPUT: recurrence-aware task fixtures and selected planner dates
// OUTPUT: behavior coverage for repeat expansion, legacy-task compatibility, and occurrence overrides
// EFFECT: Verifies the planner keeps rendering old datasets while supporting new repeat options and single-day edits
import dayjs from "dayjs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Task } from "../src/types";
import {
  completedTasksForDate,
  productivityStatsForDate,
  productivityStatsForRollingWindow,
  productivityStatsSeries,
  tasksForDate,
  taskLookForDate,
  calendarTasksForDate,
  toCalendarEventsForRange,
} from "../src/app/taskLogic";
import {
  applySingleOccurrenceEdit,
  completeTaskInCollection,
  listRecurringOccurrenceDatesForNormalizedTask,
  normalizeTask,
  removeTaskFromCollection,
  reopenTaskInCollection,
  saveTaskCollection,
} from "../src/app/tasks";

describe("task logic behavior", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-05-05T12:00:00"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows yesterday's finished assignment as done and its unfinished version as missed", () => {
    const task = normalizeTask({ id: "assignment", type: "ONCE", title: "Assignment", date: "2026-05-04",
      createdAt: "2026-05-01", updatedAt: "2026-05-01" });
    expect(taskLookForDate({ ...task, completedAt: "2026-05-05" }, "2026-05-04", "2026-05-05")).toBe("done");
    expect(taskLookForDate(task, "2026-05-04", "2026-05-05")).toBe("missed");
  });

  it("accepts a stored one-time task without recurrence fields", () => {
    const date = "2026-05-04";
    expect(taskLookForDate({ id: "legacy", title: "Assignment", type: "TEMPORARY",
      date, createdAt: date, updatedAt: date }, date, "2026-05-05")).toBe("missed");
  });

  it("uses the scheduled date when a stored one-time task has a blank end date", () => {
    const day = "2026-05-05";
    const task: Task = { id: "appointment", type: "ONCE", title: "Appointment",
      date: day, endDate: "", createdAt: day, updatedAt: day };
    expect(taskLookForDate(task, day, day)).toBe("open");
    expect(taskLookForDate(task, "2026-05-06", day)).toBeNull();
    expect(toCalendarEventsForRange([task], dayjs(day), dayjs(day).add(1, "day"))[0])
      .toMatchObject({ start: day, end: undefined });
  });

  it.each([-1, 0, 1, 30, 31, 40])("classifies each kind of task by its last day at age %i", age => {
    const today = "2026-05-05";
    const end = dayjs(today).subtract(age, "day");
    const endDate = end.format("YYYY-MM-DD");
    for (const kind of ["once", "multi", "daily"]) {
      const recurring = kind === "daily";
      const start = end.subtract(kind === "multi" ? 2 : 0, "day");
      const date = start.format("YYYY-MM-DD");
      for (const tick of [false, true]) {
        for (const scheduled of [false, true]) {
          const completedAt = tick ? today : null;
          const task = normalizeTask({ id: kind, title: kind, type: recurring ? "RECURRING" : "ONCE",
            date, beginDate: date, endDate, createdAt: date, updatedAt: date, trackCompletion: !scheduled,
            recurrence: { frequency: recurring ? "DAILY" : "NONE", interval: 1, until: endDate },
            completedAt: recurring ? null : completedAt,
            occurrenceOverrides: recurring ? { [date]: { completedAt } } : undefined });
          const expected = age <= 0 ? (tick && !scheduled ? null : "open")
            : recurring && age > 30 ? null : scheduled ? "scheduled" : tick ? "done" : age > 30 ? "old" : "missed";
          for (let day = start; !day.isAfter(end); day = day.add(1, "day")) {
            const key = day.format("YYYY-MM-DD");
            expect(taskLookForDate(task, key, today)).toBe(expected);
            expect(calendarTasksForDate([task], key, today).map(item => item.look)).toEqual(expected ? [expected] : []);
          }
          expect(toCalendarEventsForRange([task], start, end.add(1, "day")).map(event => event.extendedProps.look))
            .toEqual(expected ? [expected] : []);
          if (tick && !scheduled) expect(tasksForDate([task], date)).toEqual([]);
          if (recurring) {
            const skipped = { ...task, occurrenceOverrides: { [date]: { deleted: true } } };
            expect(taskLookForDate(skipped, date, today)).toBeNull();
          }
        }
      }
    }
  });

  it.each([2.5, 0, 9])("uses the creation day for a legacy task with weekday %s", (weekday) => {
    const subtract = vi.spyOn(dayjs.prototype, "subtract").mockImplementation(() => {
      throw new Error("unexpected date adjustment");
    });
    try {
      const task: Task = {
        id: "legacy", title: "Weekly", type: "PERMANENT",
        weekday, createdAt: "2026-04-20", updatedAt: "2026-04-20",
      };
      expect(normalizeTask(task).beginDate).toBe("2026-04-20");
    } finally {
      subtract.mockRestore();
    }
  });

  it("renders a legacy weekly task on its stored weekday", () => {
    const legacyTask: Task = {
      id: "legacy-weekly",
      title: "Legacy weekly",
      type: "PERMANENT",
      weekday: 3,
      createdAt: "2026-04-20T00:00:00.000Z",
      updatedAt: "2026-04-20T00:00:00.000Z",
    };

    const visibleTasks = tasksForDate([legacyTask], "2026-04-22");

    expect(visibleTasks).toHaveLength(1);
    expect(visibleTasks[0].title).toBe("Legacy weekly");
  });

  it("renders daily, monthly, and yearly repeating tasks from the new recurrence model", () => {
    const tasks: Task[] = [
      normalizeTask({
        id: "daily-1",
        title: "Daily task",
        type: "RECURRING",
        beginDate: "2026-04-20",
        createdAt: "2026-04-20T00:00:00.000Z",
        updatedAt: "2026-04-20T00:00:00.000Z",
        recurrence: {
          frequency: "DAILY",
          interval: 2,
          until: null,
        },
      }),
      normalizeTask({
        id: "monthly-1",
        title: "Monthly task",
        type: "RECURRING",
        beginDate: "2026-04-20",
        createdAt: "2026-04-20T00:00:00.000Z",
        updatedAt: "2026-04-20T00:00:00.000Z",
        recurrence: {
          frequency: "MONTHLY",
          interval: 1,
          monthDays: [25],
          until: null,
        },
      }),
      normalizeTask({
        id: "yearly-1",
        title: "Yearly task",
        type: "RECURRING",
        beginDate: "2024-04-25",
        createdAt: "2024-04-25T00:00:00.000Z",
        updatedAt: "2024-04-25T00:00:00.000Z",
        recurrence: {
          frequency: "YEARLY",
          interval: 1,
          until: null,
        },
      }),
    ];

    expect(tasksForDate(tasks, "2026-04-22")).toHaveLength(1);
    expect(tasksForDate(tasks, "2026-04-25")).toHaveLength(2);
  });

  it("keeps a single-day edit as an override without changing the series title", () => {
    const sourceTask = normalizeTask({
      id: "weekly-override",
      title: "Series title",
      type: "RECURRING",
      beginDate: "2026-04-20",
      createdAt: "2026-04-20T00:00:00.000Z",
      updatedAt: "2026-04-20T00:00:00.000Z",
      recurrence: {
        frequency: "WEEKLY",
        interval: 1,
        weekdays: [3],
        until: null,
      },
    });

    const editedTask = {
      ...sourceTask,
      title: "Only this Wednesday",
      updatedAt: "2026-04-22T10:00:00.000Z",
    };

    const updatedSeries = applySingleOccurrenceEdit(sourceTask, "2026-04-22", editedTask);

    expect(tasksForDate([updatedSeries], "2026-04-22")[0].title).toBe("Only this Wednesday");
    expect(tasksForDate([updatedSeries], "2026-04-29")[0].title).toBe("Series title");
  });

  it("saves a recurring single-day edit through the collection helper", () => {
    const sourceTask = normalizeTask({
      id: "weekly-collection-override",
      title: "Series title",
      type: "RECURRING",
      beginDate: "2026-04-20",
      createdAt: "2026-04-20T00:00:00.000Z",
      updatedAt: "2026-04-20T00:00:00.000Z",
      recurrence: {
        frequency: "WEEKLY",
        interval: 1,
        weekdays: [3],
        until: null,
      },
    });

    const savedTask = {
      ...sourceTask,
      title: "Only this Wednesday",
      updatedAt: "2026-04-22T10:00:00.000Z",
    };

    const empty: typeof sourceTask[] = [];
    for (const scope of ["single", "series"] as const) {
      expect(saveTaskCollection(empty, savedTask, { editingSourceTask: sourceTask, scope, occurrenceDateYmd: "2026-04-22" })).toBe(empty);
    }
    const nextTasks = saveTaskCollection([sourceTask], savedTask, {
      editingSourceTask: sourceTask,
      scope: "single",
      occurrenceDateYmd: "2026-04-22",
    });

    expect(tasksForDate(nextTasks, "2026-04-22")[0].title).toBe("Only this Wednesday");
    expect(tasksForDate(nextTasks, "2026-04-29")[0].title).toBe("Series title");
  });

  it("removes only one recurring occurrence through the collection helper", () => {
    const sourceTask = normalizeTask({
      id: "weekly-collection-delete",
      title: "Series title",
      type: "RECURRING",
      beginDate: "2026-04-20",
      createdAt: "2026-04-20T00:00:00.000Z",
      updatedAt: "2026-04-20T00:00:00.000Z",
      recurrence: {
        frequency: "WEEKLY",
        interval: 1,
        weekdays: [3],
        until: null,
      },
    });

    const nextTasks = removeTaskFromCollection([sourceTask], sourceTask.id, {
      editingSourceTask: sourceTask,
      scope: "single",
      occurrenceDateYmd: "2026-04-22",
      updatedAt: "2026-04-22T10:00:00.000Z",
    });

    expect(tasksForDate(nextTasks, "2026-04-22")).toEqual([]);
    expect(tasksForDate(nextTasks, "2026-04-29")[0].title).toBe("Series title");
    expect(nextTasks[0].occurrenceOverrides?.["2026-04-22"]?.deleted).toBe(true);
  });

  it("marks a one-time task complete so it disappears from active views", () => {
    const task: Task = {
      id: "once-complete",
      title: "One-time task",
      type: "ONCE",
      beginDate: "2026-04-22",
      date: "2026-04-22",
      createdAt: "2026-04-22T08:00:00.000Z",
      updatedAt: "2026-04-22T08:00:00.000Z",
    };

    const completedTasks = completeTaskInCollection([task], task.id, {
      completedAt: "2026-04-22T10:00:00.000Z",
      updatedAt: "2026-04-22T10:00:00.000Z",
    });

    expect(tasksForDate(completedTasks, "2026-04-22")).toEqual([]);
    expect(completedTasks[0].completedAt).toBe("2026-04-22T10:00:00.000Z");
  });

  it("renders a one-time multi-day task on every day in its date range", () => {
    const task: Task = {
      id: "multi-day-1",
      title: "Conference",
      type: "ONCE",
      beginDate: "2026-05-01",
      endDate: "2026-05-03",
      date: "2026-05-01",
      createdAt: "2026-05-01T08:00:00.000Z",
      updatedAt: "2026-05-01T08:00:00.000Z",
    };

    expect(tasksForDate([task], "2026-04-30")).toEqual([]);
    expect(tasksForDate([task], "2026-05-01")).toHaveLength(1);
    expect(tasksForDate([task], "2026-05-02")).toHaveLength(1);
    expect(tasksForDate([task], "2026-05-03")).toHaveLength(1);
    expect(tasksForDate([task], "2026-05-04")).toEqual([]);
  });

  it("lists recurring weekly occurrences only inside the requested visible range", () => {
    const recurringTask = normalizeTask({
      id: "weekly-range",
      title: "Weekly range task",
      type: "RECURRING",
      beginDate: "2026-04-22",
      createdAt: "2026-04-22T00:00:00.000Z",
      updatedAt: "2026-04-22T00:00:00.000Z",
      recurrence: {
        frequency: "WEEKLY",
        interval: 1,
        weekdays: [1, 3, 5],
        until: null,
      },
    });

    const visibleDates = listRecurringOccurrenceDatesForNormalizedTask(
      recurringTask,
      dayjs("2026-04-24"),
      dayjs("2026-05-01")
    );

    expect(visibleDates).toEqual(["2026-04-24", "2026-04-27", "2026-04-29"]);
  });

  it("hides completed one-time tasks from active views while keeping them in retained history", () => {
    const completedTask: Task = {
      id: "completed-once",
      title: "Completed once",
      type: "ONCE",
      beginDate: "2026-04-22",
      date: "2026-04-22",
      completedAt: "2026-04-22T09:00:00.000Z",
      createdAt: "2026-04-22T08:00:00.000Z",
      updatedAt: "2026-04-22T09:00:00.000Z",
    };

    expect(tasksForDate([completedTask], "2026-04-22")).toEqual([]);
    expect(completedTasksForDate([completedTask], "2026-04-22")).toHaveLength(1);
  });

  it("stores recurring occurrence completion inside the task record and allows undo", () => {
    const recurringTask = normalizeTask({
      id: "recurring-complete",
      title: "Recurring complete",
      type: "RECURRING",
      beginDate: "2026-04-20",
      createdAt: "2026-04-20T00:00:00.000Z",
      updatedAt: "2026-04-20T00:00:00.000Z",
      recurrence: {
        frequency: "WEEKLY",
        interval: 1,
        weekdays: [3],
        until: null,
      },
    });

    const completedTasks = completeTaskInCollection([recurringTask], recurringTask.id, {
      completedAt: "2026-04-22T10:00:00.000Z",
      occurrenceDateYmd: "2026-04-22",
      updatedAt: "2026-04-22T10:00:00.000Z",
    });

    expect(tasksForDate(completedTasks, "2026-04-22")).toEqual([]);
    expect(completedTasksForDate(completedTasks, "2026-04-22")[0].completedAt).toBe("2026-04-22T10:00:00.000Z");

    const reopenedTasks = reopenTaskInCollection(completedTasks, recurringTask.id, {
      occurrenceDateYmd: "2026-04-22",
      updatedAt: "2026-04-22T11:00:00.000Z",
    });

    expect(tasksForDate(reopenedTasks, "2026-04-22")).toHaveLength(1);
    expect(reopenedTasks[0].occurrenceOverrides?.["2026-04-22"]).toBeUndefined();
  });

  it("builds daily and rolling productivity statistics from active and completed tasks", () => {
    const tasks: Task[] = [
      {
        id: "active-today",
        title: "Active today",
        type: "ONCE",
        beginDate: "2026-04-22",
        date: "2026-04-22",
        createdAt: "2026-04-22T08:00:00.000Z",
        updatedAt: "2026-04-22T08:00:00.000Z",
      },
      {
        id: "completed-today",
        title: "Completed today",
        type: "ONCE",
        beginDate: "2026-04-22",
        date: "2026-04-22",
        completedAt: "2026-04-22T12:00:00.000Z",
        createdAt: "2026-04-22T08:00:00.000Z",
        updatedAt: "2026-04-22T12:00:00.000Z",
      },
      {
        id: "completed-yesterday",
        title: "Completed yesterday",
        type: "ONCE",
        beginDate: "2026-04-21",
        date: "2026-04-21",
        completedAt: "2026-04-21T18:00:00.000Z",
        createdAt: "2026-04-21T08:00:00.000Z",
        updatedAt: "2026-04-21T18:00:00.000Z",
      },
    ];

    expect(productivityStatsForDate(tasks, "2026-04-22")).toEqual({
      completedCount: 1,
      totalCount: 2,
      completionRate: 50,
    });

    expect(productivityStatsForRollingWindow(tasks, "2026-04-22", 7)).toEqual({
      completedCount: 2,
      totalCount: 3,
      completionRate: 67,
    });

    expect(productivityStatsSeries(tasks, "2026-04-22", 3)).toEqual([
      {
        dateYmd: "2026-04-20",
        completedCount: 0,
        totalCount: 0,
        completionRate: 0,
      },
      {
        dateYmd: "2026-04-21",
        completedCount: 1,
        totalCount: 1,
        completionRate: 100,
      },
      {
        dateYmd: "2026-04-22",
        completedCount: 1,
        totalCount: 2,
        completionRate: 50,
      },
    ]);
  });
});
