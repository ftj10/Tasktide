import { expect, it } from "vitest";
import { isOurs, shownTasks, stillOurs } from "../src/app/heldTicks";
import type { Task } from "../src/types";

const completedAt = "2026-05-04T12:00:00.000Z";
const tick = { id: "A", path: "open:A", completedAt };
const task: Task = { id: "A", title: "Renamed", type: "ONCE", date: "2026-05-04", createdAt: completedAt, updatedAt: completedAt, completedAt };

it("takes back a held one-time finish and leaves the rest of the list untouched", () => {
  const tasks = [task, { ...task, id: "B" }];
  const shown = shownTasks(tasks, [tick]);
  expect(shown[0]).toEqual({ ...task, completedAt: null });
  expect(shown[1]).toBe(tasks[1]);
  expect(task.completedAt).toBe(completedAt);
  expect(shownTasks(tasks, [])).toBe(tasks);
});

it("matches moments and keeps only our live original days, including multiple days of one series", () => {
  const [a, b, c, d] = ["2026-05-01", "2026-05-02", "2026-05-03", "2026-05-04"];
  const ticks = [a, b, c, d].map(occurrenceDate => ({ ...tick, occurrenceDate }));
  const series: Task = { ...task, type: "RECURRING", recurrence: { frequency: "DAILY" }, completedAt: null,
    occurrenceOverrides: {
      [a]: { completedAt: "2026-05-04T06:00:00-06:00", title: "Changed" },
      [b]: { completedAt }, [c]: { completedAt: "2026-05-04T12:00:01Z" }, [d]: { completedAt, deleted: true },
    } };
  expect(isOurs([], tick)).toBe(false);
  expect(isOurs([task], ticks[0])).toBe(false);
  expect(stillOurs([series], ticks)).toEqual(ticks.slice(0, 2));
  expect(shownTasks([series], ticks)[0].occurrenceOverrides).toEqual({
    ...series.occurrenceOverrides, [a]: { completedAt: null, title: "Changed" }, [b]: { completedAt: null },
  });
  expect(shownTasks([task], [{ ...tick, completedAt: "2026-05-04T12:00:01Z" }])[0]).toBe(task);
});
