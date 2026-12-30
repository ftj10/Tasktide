import { afterEach, expect, it, vi } from "vitest";
import type { Task } from "../src/types";
import { buildPlan, listParents, moveTask, type PlanRowData } from "../src/app/plan";

function task(id: string, date: string | null, fields: Partial<Task> = {}): Task {
  return { id, date, type: "ONCE", title: id, createdAt: "2026-01-01", updatedAt: "2026-01-01", ...fields };
}

function at(day: string) {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(day + "T12:00"));
  return day;
}
afterEach(() => { vi.useRealTimers(); });

function shown(source: Task | Task[], day: string) {
  return Object.fromEntries(Object.entries(buildPlan([source].flat(), at(day)))
    .filter(([, rows]) => rows.length).map(([group, rows]) => [group, rows.map(row => row.day)]));
}
const weekly = (weekdays: number[], overrides: Task["occurrenceOverrides"] = {}, fields: Partial<Task> = {}) =>
  task("series", null, { type: "RECURRING", beginDate: "2026-01-05", recurrence: { frequency: "WEEKLY", weekdays }, occurrenceOverrides: overrides, ...fields });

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
  const today = at("2026-02-02");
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
  expect(buildPlan([series], at("2026-02-03")).overdue).toEqual([]);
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
  expect(moveTask(span, "tomorrow", "2026-12-31")).toEqual({ ...span, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone, date: "2027-01-01",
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

it("carries only the latest missed occurrence, never an older one", () => {
  const done = { completedAt: "2026-03-04T10:00" };
  expect(shown(weekly([1, 3, 5], { "2026-03-04": done }), "2026-03-07")).toEqual({ overdue: ["2026-03-06"] });
  expect(shown(weekly([1, 3, 5], { "2026-03-04": done, "2026-03-06": { completedAt: "2026-03-07T11:00" } }), "2026-03-07"))
    .toEqual({ later: ["2026-03-09"], done: ["2026-03-06"] });
  for (const wednesday of [done, { deleted: true }]) {
    expect(shown(weekly([1, 3, 5], { "2026-03-04": wednesday }), "2026-03-05")).toEqual({ later: ["2026-03-06"] });
  }
});

it.each([{ completedAt: "2026-03-01T10:00" }, { deleted: true }])("shows the next occurrence but nothing older when today is %o", override => {
  expect(shown(weekly([1, 3, 5], { "2026-03-04": override }), "2026-03-04")).toEqual({ later: ["2026-03-06"] });
});

it("prefers today's occurrence over a missed one", () => {
  expect(shown(weekly([1, 3]), "2026-03-04")).toEqual({ today: ["2026-03-04"] });
});

it("skips over a next occurrence that is already done or skipped", () => {
  const overrides = { "2026-03-02": { deleted: true }, "2026-03-04": { deleted: true }, "2026-03-06": { completedAt: "2026-03-02T09:00" } };
  expect(shown(weekly([1, 3, 5, 7], overrides), "2026-03-03")).toEqual({ later: ["2026-03-08"] });
});

it("limits a missed occurrence to 30 days and the next one to 6", () => {
  const monthly = task("rent", null, { type: "RECURRING", beginDate: "2026-01-01", recurrence: { frequency: "MONTHLY", monthDays: [1] } });
  expect(shown(monthly, "2026-03-05")).toEqual({ overdue: ["2026-03-01"] });
  expect(shown(monthly, "2026-03-31")).toEqual({ overdue: ["2026-03-01"] });
  const once = { ...monthly, recurrence: { frequency: "MONTHLY" as const, monthDays: [1], until: "2026-03-01" } };
  expect(shown(once, "2026-03-31")).toEqual({ overdue: ["2026-03-01"] });
  expect(shown(once, "2026-04-01")).toEqual({});
  const skipped = { ...monthly, occurrenceOverrides: { "2026-03-01": { deleted: true } } };
  expect(shown(skipped, "2026-03-26")).toEqual({ later: ["2026-04-01"] });
  expect(shown(skipped, "2026-03-25")).toEqual({});
});

it.each([
  { frequency: "DAILY" as const }, { frequency: "WEEKLY" as const, weekdays: [1, 2, 3, 4, 5, 6, 7] },
])("shows one row for a habit missed for a week and no next one: %o", recurrence => {
  const habit = weekly([], {}, { recurrence });
  expect(shown(habit, "2026-03-07")).toEqual({ today: ["2026-03-07"] });
  expect(shown({ ...habit, occurrenceOverrides: { "2026-03-07": { deleted: true } } }, "2026-03-07")).toEqual({});
});

it("treats every second day as non-daily", () => {
  const recurrence = { frequency: "DAILY" as const, interval: 2 };
  expect(shown(weekly([], { "2026-01-07": { deleted: true } }, { recurrence }), "2026-01-07")).toEqual({ later: ["2026-01-09"] });
  const everyOtherWeek = { frequency: "WEEKLY" as const, interval: 2, weekdays: [1, 2, 3, 4, 5, 6, 7] };
  expect(shown(weekly([], { "2026-01-20": { deleted: true } }, { recurrence: everyOtherWeek }), "2026-01-20")).toEqual({ later: ["2026-01-21"] });
});

it("gives a carried-over row its own day's fields", () => {
  const plan = buildPlan([weekly([5], { "2026-03-06": { title: "Lab", startTime: "08:15" } })], at("2026-03-07"));
  expect(plan.overdue[0]).toMatchObject({ occurrenceDate: "2026-03-06", task: { title: "Lab", startTime: "08:15" } });
});

it("gives coming and scheduled rows their own day's fields", () => {
  const moved = { "2026-03-06": { title: "Lab", startTime: "15:00" } };
  expect(buildPlan([weekly([5], { ...moved, "2026-02-27": { deleted: true } })], at("2026-03-05")).later[0])
    .toMatchObject({ occurrenceDate: "2026-03-06", task: { title: "Lab", startTime: "15:00" } });
  expect(buildPlan([weekly([5], moved, { trackCompletion: false })], at("2026-03-06")).scheduled[0])
    .toMatchObject({ occurrenceDate: "2026-03-06", task: { title: "Lab", startTime: "15:00" } });
});

it("lists tasks that need no ticking only under scheduled, and only while they run", () => {
  const off = { trackCompletion: false };
  const ticked = { completedAt: "2026-03-04T10:00" };
  expect(shown(weekly([1, 3, 5], {}, off), "2026-03-04")).toEqual({ scheduled: ["2026-03-04"] });
  expect(shown(weekly([1, 3, 5], { "2026-03-04": ticked }, off), "2026-03-04")).toEqual({ scheduled: ["2026-03-04"] });
  expect(shown(weekly([1, 3, 5], { "2026-03-04": { deleted: true } }, off), "2026-03-04")).toEqual({});
  expect(shown(weekly([1, 3, 5], {}, off), "2026-03-05")).toEqual({});
  const trip = task("trip", "2026-03-03", { endDate: "2026-03-05", ...off });
  for (const day of ["2026-03-03", "2026-03-04", "2026-03-05"]) expect(shown(trip, day)).toEqual({ scheduled: ["2026-03-03"] });
  for (const day of ["2026-03-02", "2026-03-06", "2026-05-01"]) expect(shown(trip, day)).toEqual({});
  expect(shown({ ...trip, ...ticked }, "2026-03-04")).toEqual({ scheduled: ["2026-03-03"] });
  expect(shown(task("undated", null, off), "2026-03-04")).toEqual({ anytime: [null] });
});

it.each([["2026-12-29", "today"], ["2027-01-03", "later"], ["2027-01-04", "later"], ["2027-01-05", "horizon"], ["2027-03-30", "direction"],
  ["2026-12-28", "overdue"], ["2026-11-28", "old"]])("places an undated task due %s in %s, and by its stored place without the deadline", (deadline, group) => {
  const paper = task("paper", null, { horizon: "DIRECTION", deadline });
  expect(shown(paper, "2026-12-29")).toEqual({ [group]: [deadline] });
  expect(shown({ ...paper, deadline: null }, "2026-12-29")).toEqual({ direction: [null] });
});

it("lets the planned day decide the place when a task also has a deadline", () => {
  expect(shown(task("paper", "2026-12-28", { deadline: "2027-01-03" }), "2026-12-29")).toEqual({ overdue: ["2026-12-28"] });
});

const NOW = "2026-12-25";
const goal = task("goal", null, { title: "Master's degree", horizon: "DIRECTION" });
const project = task("project", null, { title: "Applications", horizon: "HORIZON", parentId: "goal" });
const ids = (rows: PlanRowData[] = []) => rows.map(row => row.task.id);
const placed = (tasks: Task[]) => {
  const plan = buildPlan(tasks, at(NOW));
  return Object.fromEntries(Object.entries(plan).filter(([, rows]) => rows.length).map(([group, rows]) => [group, ids(rows)]));
};
const find = (tasks: Task[], id: string) => Object.values(buildPlan(tasks, at(NOW))).flat().find(row => row.task.id === id);

it("gives a step its own row in a nearer section and lists the whole chain under each parent", () => {
  const step = task("step", "2026-12-28", { parentId: "project" });
  const tasks = [goal, project, step];
  expect(placed(tasks)).toEqual({ later: ["step"], horizon: ["project"], direction: ["goal"] });
  expect(find(tasks, "step")?.parent?.title).toBe("Applications");
  expect(find(tasks, "project")?.parent?.title).toBe("Master's degree");
  expect(find(tasks, "goal")?.parent).toBeUndefined();
  expect(ids(find(tasks, "goal")?.steps)).toEqual(["project"]);
  expect(ids(find(tasks, "goal")?.steps?.[0].steps)).toEqual(["step"]);
  expect(find(tasks, "goal")?.next).toMatchObject({ task: { id: "step" }, when: { value: 3, unit: "day" } });
});

it("hides a step only while its parent is in the same or a nearer far section", () => {
  const parent = task("parent", null, { horizon: "HORIZON" });
  const steps = [["same", "2027-01-20"], ["far", "2027-12-01"], ["edge", "2026-12-31"], ["late", "2026-12-20"]].map(([id, date]) => task(id, date, { parentId: "parent" }));
  expect(placed([parent, ...steps])).toEqual({ later: ["edge"], overdue: ["late"], horizon: ["parent"] });
  expect(ids(find([parent, ...steps], "parent")?.steps)).toEqual(["late", "edge", "same", "far"]);
  expect(placed([{ ...parent, horizon: "NEXT" }, ...steps])).toEqual({ anytime: ["parent"], later: ["edge"], overdue: ["late"], horizon: ["same"], direction: ["far"] });
  expect(ids(find([{ ...parent, horizon: "NEXT" }, ...steps], "parent")?.steps)).toHaveLength(4);
});

it("lists undated steps last, oldest first, and ignores finished and repeating ones", () => {
  const more = { parentId: "goal" };
  const tasks = [goal, task("new", null, { ...more, createdAt: "2026-03-01" }), task("old", null, { ...more, createdAt: "2026-02-01" }),
    task("due", null, { ...more, deadline: "2027-02-01" }), task("day", "2027-01-20", more), task("ticked", "2026-12-26", { ...more, completedAt: "2026-12-20" }),
    { ...weekly([1]), ...more }];
  expect(ids(find(tasks, "goal")?.steps)).toEqual(["day", "due", "old", "new"]);
});

it.each([["finished", { completedAt: "2026-12-20" }], ["deleted", undefined], ["schedule-only", { date: "2027-02-01", trackCompletion: false }],
  ["repeating", { type: "RECURRING" as const, beginDate: "2026-01-05", recurrence: { frequency: "WEEKLY" as const, weekdays: [1] } }]])("ignores the link to a %s parent", (_name, change) => {
  const parent = task("parent", null, { horizon: "HORIZON" });
  const step = task("step", "2027-01-20", { parentId: "parent" });
  const tasks = [...(change ? [{ ...parent, ...change }] : []), step];
  const own = find(tasks, "step");
  expect(own).toBeDefined();
  expect(own?.parent).toBeUndefined();
});

it("shows every member of a circle without its link, and keeps items below the circle", () => {
  const a = task("a", "2027-01-20", { parentId: "b" }), b = task("b", "2027-01-21", { parentId: "a" });
  const self = task("self", "2027-01-22", { parentId: "self" }), below = task("below", "2027-01-23", { parentId: "a" });
  expect(placed([a, b, self, below])).toEqual({ horizon: ["a", "b", "self"] });
  expect(placed([below, b, a, self])).toEqual({ horizon: ["a", "b", "self"] });
  expect(find([a, b, self, below], "a")?.parent).toBeUndefined();
  expect(ids(find([a, b, self, below], "a")?.steps)).toEqual(["below"]);
  expect(ids(find([a, b, self, below], "b")?.steps)).toEqual([]);
});

it.each([
  ["2026-12-24", "overdue"], ["2026-12-25", "today"], ["2026-12-26", { value: 1, unit: "day" }], ["2027-01-07", { value: 13, unit: "day" }],
  ["2027-01-08", { value: 2, unit: "week" }], ["2027-02-18", { value: 8, unit: "week" }], ["2027-02-19", { value: 2, unit: "month" }],
  ["2027-11-19", { value: 11, unit: "month" }], ["2027-11-20", { value: 1, unit: "year" }], ["2028-12-25", { value: 2, unit: "year" }],
])("says when the nearest step %s is", (date, when) => {
  expect(find([goal, task("later", "2030-01-01", { parentId: "goal" }), task("step", date, { parentId: "goal" })], "goal")?.next)
    .toMatchObject({ task: { id: "step" }, when });
});

it("finds the nearest step by day, time and creation, and calls a running one today", () => {
  const link = { parentId: "goal" };
  const next = (...steps: Task[]) => find([goal, ...steps], "goal")?.next;
  expect(next(task("a", "2027-01-01", { ...link, startTime: "12:00" }), task("b", "2027-01-01", { ...link, startTime: "08:00" }))?.task.id).toBe("b");
  expect(next(task("newer", "2027-01-01", { ...link, createdAt: "2026-05-01" }), task("older", "2027-01-01", { ...link, createdAt: "2026-04-01" }))?.task.id).toBe("older");
  expect(next(task("trip", "2026-12-20", { ...link, endDate: "2026-12-30" }))).toMatchObject({ when: "today" });
  expect(next(task("trip", "2026-12-10", { ...link, endDate: "2026-12-24" }))).toMatchObject({ when: "overdue" });
  expect(next(task("undated", null, link), task("paper", null, { ...link, deadline: "2026-12-30" }))).toMatchObject({ task: { id: "paper" }, when: { value: 5, unit: "day" } });
  const undated = next(task("new", null, { ...link, createdAt: "2026-05-01" }), task("old", null, { ...link, createdAt: "2026-04-01" }));
  expect(undated).toMatchObject({ task: { id: "old" } });
  expect(undated?.when).toBeUndefined();
});

it("asks for a next step only on an undated long-term item without open steps", () => {
  expect(find([goal], "goal")?.next).toBeNull();
  expect(find([goal, task("ticked", null, { parentId: "goal", completedAt: "2026-12-20" })], "goal")?.next).toBeNull();
  expect(find([project], "project")?.next).toBeUndefined();
  expect(find([task("far", "2027-12-01")], "far")?.next).toBeUndefined();
  expect(find([task("near", null), task("step", null, { parentId: "near" })], "near")?.next).toBeUndefined();
});

it("lists a schedule-only step until its last day has passed, without a row of its own", () => {
  const exam = (date: string) => task("exam", date, { parentId: "goal", trackCompletion: false });
  expect(placed([goal, exam("2027-01-20")])).toEqual({ direction: ["goal"] });
  expect(find([goal, exam("2027-01-20")], "goal")).toMatchObject({ steps: [{ group: "scheduled" }], next: { task: { id: "exam" } } });
  expect(placed([goal, exam("2026-12-25")])).toEqual({ scheduled: ["exam"], direction: ["goal"] });
  expect(find([goal, exam("2026-12-24")], "goal")).toMatchObject({ steps: [], next: null });
});

it("offers open far items as parents, long-term first, without the item itself or anything below it", () => {
  const tasks = [task("b", null, { title: "B", horizon: "HORIZON" }), task("a", "2027-01-20", { title: "A" }), goal, project,
    task("step", "2027-01-20", { title: "Step", parentId: "project" }), task("near", "2026-12-26"), task("ticked", null, { horizon: "HORIZON", completedAt: "2026-12-20" }),
    task("exam", "2027-01-20", { trackCompletion: false }), weekly([1])];
  expect(listParents(tasks, NOW).map(item => item.id)).toEqual(["goal", "a", "project", "b", "step"]);
  expect(listParents(tasks, NOW, "goal").map(item => item.id)).toEqual(["a", "b"]);
  expect(listParents(tasks, NOW, "step").map(item => item.id)).toEqual(["goal", "a", "project", "b"]);
});

it("does not offer a parent that is linked below the item through a finished one", () => {
  const tasks = [goal, { ...project, completedAt: "2026-12-20" }, task("step", "2027-01-20", { parentId: "project" })];
  expect(listParents(tasks, NOW, "goal")).toEqual([]);
});

it("resolves a chain of thousands of items quickly", () => {
  const chain = Array.from({ length: 5000 }, (_, i) => task("t" + i, "2027-01-20", { parentId: i ? "t" + (i - 1) : null }));
  const start = performance.now();
  expect(placed(chain)).toEqual({ horizon: ["t0"] });
  expect(performance.now() - start).toBeLessThan(3000);
});
