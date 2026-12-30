import { expect, it } from "vitest";
import examples from "../../backend/tests/fixtures/notify-before.json";
import { startNotices } from "../src/app/startNotices";
import type { Task } from "../src/types";

for (const example of examples) {
  it(example.name, () => {
    const tasks = example.tasks.map(task => ({ createdAt: "", updatedAt: "", ...task } as Task));
    const due = startNotices(tasks, Date.parse(example.previous), Date.parse(example.now), example.account, example.zone);
    expect(due.map(({ task, start, lead, tomorrow }) => ({
      task: task.id, moment: new Date(start - lead * 60000).toISOString().replace(":00.000Z", "Z"),
      day: tomorrow ? "tomorrow" : "today",
    }))).toEqual(example.expected);
    expect(new Set(due.map(item => item.id)).size).toBe(due.length);
  });
}

it("uses the device clock without a reported zone and skips damaged tasks", () => {
  const now = new Date(2026, 0, 10, 13, 45).getTime();
  const task = { id: "x", date: "2026-01-10", type: "ONCE", startTime: "14:00" } as Task;
  const tasks = [null, { ...task, notifyBefore: 1441 }, task] as Task[];
  expect(startNotices(tasks, now - 1, now, 15, null).map(item => item.id)).toEqual(["task:x:2026-01-10:14:00:15"]);
  expect(startNotices(tasks, now, now + 900000, 0, null).map(item => item.id)).toEqual(["task:x:2026-01-10:14:00:0"]);
});
