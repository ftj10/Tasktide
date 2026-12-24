import { expect, it } from "vitest";
import type { Task } from "../src/types";
import { buildPlan, moveTask } from "../src/app/plan";

function task(id: string, date: string | null, fields: Partial<Task> = {}): Task {
  return { id, date, type: "ONCE", title: id, createdAt: "2026-01-01", updatedAt: "2026-01-01", ...fields };
}

it("places tasks at the 0, 6, 7, 90 and 91 calendar-day boundaries", () => {
  const dates = ["2026-03-06", "2026-03-12", "2026-03-13", "2026-06-04", "2026-06-05"];
  const plan = buildPlan(dates.map(date => task(date, date)), dates[0]);
  expect([plan.today, plan.later, plan.horizon, plan.direction].map(rows => rows.map(row => row.task.id)))
    .toEqual([[dates[0]], [dates[1]], [dates[2], dates[3]], [dates[4]]]);
});

it("groups spans by both endpoints and ages overdue rows by their last day", () => {
  const span = task("span", "2026-01-01", { endDate: "2026-02-10" });
  for (const day of ["2026-01-01", "2026-02-01", "2026-02-10"]) expect(buildPlan([span], day).today).toHaveLength(1);
  for (const day of ["2026-02-11", "2026-03-12"]) expect(buildPlan([span], day).overdue).toHaveLength(1);
  expect(buildPlan([span], "2026-03-13").old).toHaveLength(1);
});

it("places undated tasks by stored horizon and ignores yesterday's completions", () => {
  const rows = [task("a", null), task("b", null, { horizon: "NEXT" }), task("c", null, { horizon: "HORIZON" }),
    task("d", null, { horizon: "DIRECTION" }), task("e", null, { completedAt: "2026-02-01T10:00" })];
  const plan = buildPlan(rows, "2026-02-02");
  expect([plan.anytime, plan.horizon, plan.direction, plan.done].map(group => group.map(row => row.task.id)))
    .toEqual([["a", "b"], ["c"], ["d"], []]);
});

it("uses today's occurrence fields and keeps each nondeleted completion on its own date", () => {
  const today = "2026-02-02";
  const fields = { title: "Lab", description: "Room change", location: "Science", startTime: "08:15", emergency: 1 };
  const series = task("series", null, { type: "RECURRING", beginDate: today, recurrence: { frequency: "WEEKLY", weekdays: [1] },
    occurrenceOverrides: { [today]: fields } });
  expect(buildPlan([series], today).today[0].task).toMatchObject(fields);
  const completedAt = today + "T10:00";
  series.occurrenceOverrides = { [today]: { ...fields, completedAt }, "2026-02-01": { completedAt },
    "2026-01-31": { completedAt, deleted: true } };
  const plan = buildPlan([series], today);
  expect(plan.today).toEqual([]);
  expect(plan.done.map(row => row.occurrenceDate)).toEqual(["2026-02-01", today]);
  expect(new Set(plan.done.map(row => row.key)).size).toBe(2);
  series.occurrenceOverrides[today] = { deleted: true };
  expect(buildPlan([series], today).today).toEqual([]);
  expect(buildPlan([series], "2026-02-03").later).toEqual([]);
});

it("sorts by date, time, priority, creation and id", () => {
  const rows = [task("e", "2026-04-02"), task("f", "2026-04-03", { startTime: "06:00" }),
    ...["d", "c", "b", "a"].map(id => task(id, "2026-04-02", { startTime: "08:00", emergency: id === "d" ? undefined : 1,
      createdAt: id === "a" ? "2026-02-02" : "2026-02-01" }))];
  expect(buildPlan(rows, "2026-04-01").later.map(row => row.task.id)).toEqual(["b","c","a","d","e","f"]);
});

it("orders overdue rows by the day they show, their last one", () => {
  const plan = buildPlan([task("long", "2026-04-01", { endDate: "2026-05-01" }), task("short", "2026-04-20")], "2026-05-04");
  expect(plan.overdue.map(row => [row.task.id, row.day])).toEqual([["short", "2026-04-20"], ["long", "2026-05-01"]]);
});

it("moves three calendar days to tomorrow with the same times", () => {
  const span = task("span", "2026-03-07", { endDate: "2026-03-09", startTime: "09:00", endTime: "17:00" });
  expect(moveTask(span, "tomorrow", "2026-12-31")).toEqual({ ...span, date: "2027-01-01",
    beginDate: "2027-01-01", endDate: "2027-01-03", horizon: null });
});

it.each(["04","05","06","07","08","09","10"])("moves May %s to the next Monday", day => {
  expect(moveTask(task("a", null), "nextWeek", "2026-05-" + day).date).toBe("2026-05-11");
});

it.each(["NEXT","HORIZON","DIRECTION"] as const)("clears scheduling fields for %s and ignores repeat moves", horizon => {
  const moved = moveTask(task("a", "2026-05-07", { startTime: "12:30", completedAt: "saved" }), horizon, "2026-05-04");
  expect(moved).toMatchObject({ date: null, horizon, startTime: "", endTime: "", completedAt: "saved" });
  expect(moved.beginDate).toBeFalsy();
  expect(moved.endDate).toBeFalsy();
  expect(moveTask(moved, horizon, "2026-05-04")).toBe(moved);
});

it.each([undefined, "2026-05-01"])("treats end %s as a single day", endDate => {
  const original = task("a", "2026-05-04", { endDate });
  expect(moveTask(original, "today", "2026-05-04")).toBe(original);
  expect(moveTask(original, { date: "2026-03-08" }, "2026-05-04").endDate).toBe("2026-03-08");
});
