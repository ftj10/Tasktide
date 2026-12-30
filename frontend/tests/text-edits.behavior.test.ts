import { expect, it } from "vitest";
import { applyChanges, checkRows, parseAnswer } from "../src/app/textChanges";
import { newOneTimeTask } from "../src/app/tasks";
import type { Task } from "../src/types";

const today = "2027-01-04";
const tomorrow = "2027-01-05";
const shop = { ...newOneTimeTask(today, "Shop"), endDate: tomorrow, description: "Milk", location: "Mall", emergency: 2 };
const edit = (set: object, extra = {}) => ({ action: "edit", task: "T1", set, ...extra });
function read(changes: unknown[], tasks: Task[] = [shop], current = tasks) {
  const parsed = parseAnswer(JSON.stringify({ list: "abcd", changes }), { code: "abcd", tasks }, current, today);
  if ("error" in parsed) throw Error(parsed.error);
  return parsed.rows;
}

it("moves a two-day task intact and appends a line", () => {
  const rows = read([edit({ date: tomorrow }, { addNote: "The closest shop is closed" })]);
  expect(rows[0].problems).toEqual([]);
  expect(applyChanges([shop], rows, today)[0]).toMatchObject({ ...shop, updatedAt: expect.any(String),
    date: tomorrow, beginDate: tomorrow, endDate: "2027-01-06", description: "Milk\nThe closest shop is closed" });
});

function checks(changes: unknown[], tasks: Task[] = [shop]) {
  const rows = read(changes, tasks);
  const result = checkRows(rows, tasks, today);
  return rows.map(row => result.get(row.key)!);
}
function apply(changes: unknown[], tasks: Task[] = [shop]) {
  return applyChanges(tasks, read(changes, tasks), today);
}
it("clears fields, keeps the day span unless reset and appends after a replacement", () => {
  const source = { ...shop, parentId: "p", deadline: tomorrow, startTime: "14:00", endTime: "15:00" };
  expect(apply([edit({ endDate: null, priority: "", deadline: null, parent: "", startTime: "", endTime: null, note: "Tea", location: null },
    { addNote: "Bread" })], [source])[0]).toMatchObject({ endDate: today, emergency: 5, deadline: null, parentId: null,
    startTime: "", endTime: "", description: "Tea\nBread", location: "" });
  expect(apply([edit({ date: null, note: null })], [source])[0]).toMatchObject({ date: null, startTime: "", endTime: "", description: "" });
  expect(apply([edit({ section: null })], [{ ...shop, date: null, beginDate: undefined, endDate: undefined, horizon: "HORIZON" }])[0].horizon).toBe("NEXT");
});

const repeat = { every: "week", weekdays: [1], until: "2027-02-01" };
const series: Task = { ...shop, id: "series", date: undefined, endDate: undefined, type: "RECURRING",
  recurrence: { frequency: "WEEKLY", weekdays: [1], interval: 1, until: repeat.until } };
it("starts and ends repetition with editor defaults, keeping an explicit checkbox choice", () => {
  expect(apply([edit({ repeat })], [{ ...shop, parentId: "p", deadline: tomorrow }])[0])
    .toMatchObject({ type: "RECURRING", beginDate: today, trackCompletion: false, parentId: null, deadline: null });
  expect(apply([edit({ repeat, needsTicking: true })])[0].trackCompletion).toBe(true);
  expect(apply([edit({ repeat: null, date: tomorrow })], [{ ...series, trackCompletion: false }])[0])
    .toMatchObject({ type: "ONCE", date: tomorrow, endDate: tomorrow, trackCompletion: true });
  expect(apply([edit({ date: tomorrow })], [series])[0].beginDate).toBe(tomorrow);
});
it.each([
  [edit({ title: null }), "textChanges.problem.title"],
  [edit({ needsTicking: "" }), "textChanges.problem.value"],
  [edit({ priority: 6 }), "textChanges.problem.value"],
  [edit({ ref: "x" }), "textChanges.problem.unknownField"],
  [edit({ unknown: true }), "textChanges.problem.unknownField"],
  [edit({ title: "X" }, { extra: 1 }), "textChanges.problem.unknownField"],
  [edit({ location: "x".repeat(501) }), "textChanges.problem.tooLong"],
  [edit({ title: "x".repeat(501) }), "textChanges.problem.tooLong"],
  [edit({}, { addNote: "x".repeat(9999) }), "textChanges.problem.tooLong"],
  [edit({}, { addNote: 4 }), "textChanges.problem.value"],
  [edit({ note: "x".repeat(10001) }), "textChanges.problem.tooLong"],
  [edit({ date: "", startTime: "09:00" }), "textChanges.problem.needsDay"],
  [edit({ date: null, needsTicking: false }), "textChanges.problem.needsDay"],
  [edit({ endDate: "2027-01-01" }), "dialog.endDateError"],
  [edit({ date: null, endDate: tomorrow }), "textChanges.problem.needsDay"],
  [edit({ section: "next" }), "textChanges.problem.sectionWithDay"],
  [edit({ deadline: today }), "plan.afterDeadline"],
  [edit({ repeat, deadline: tomorrow }), "textChanges.problem.notWithRepeat"],
  [edit({ repeat, endDate: today }), "textChanges.problem.notWithRepeat"],
  [edit({ repeat, section: "next" }), "textChanges.problem.notWithRepeat"],
  [edit({ repeat, parent: "T1" }), "textChanges.problem.notWithRepeat"],
  [edit({ repeat: { ...repeat, interval: 11 } }), "textChanges.problem.value"],
  [edit({ repeat: { ...repeat, until: "2026-01-01" } }), "textChanges.problem.until"],
  [edit({ title: "Shop" }), "textChanges.problem.unchanged"],
  [edit({}), "textChanges.problem.unchanged"],
  [edit({ date: "2027-02-29" }), "textChanges.problem.value"],
  [edit({ startTime: "25:00" }), "textChanges.problem.value"],
] as const)("blocks an invalid or ineffective edit %#", (change, key) => {
  expect(checks([change])[0].problems.map(issue => issue.key)).toContain(key);
  expect(apply([change])[0]).toEqual(shop);
});
it("rejects missing dates and finished conversions but allows old strict violations", () => {
  expect(checks([edit({ date: null })], [series])[0].problems).toContainEqual(expect.objectContaining({ key: "textChanges.problem.needsDay" }));
  expect(checks([edit({ repeat: null })], [series])[0].problems).toContainEqual(expect.objectContaining({ key: "textChanges.problem.endSeries" }));
  expect(checks([edit({ repeat })], [newOneTimeTask(null, "Old")])[0].problems[0].key).toBe("textChanges.problem.needsDay");
  expect(checks([edit({ repeat })], [{ ...shop, completedAt: today }])[0].problems[0].key).toBe("textChanges.problem.finishedRepeat");
  expect(checks([edit({ title: "New" })], [{ ...series, startTime: "09:00:00", recurrence: { frequency: "DAILY", until: "2026-01-01" } }])[0].included).toBe(true);
});

const action = (action: string, extra = {}) => ({ action, task: "T1", ...extra });
const dayEdit = (set: object, day = today) => action("editDay", { day, set });
const skip = action("skipDay", { day: today });
const finish = action("finish");
const reopen = action("reopen");
const remove = action("delete");
it("resets overrides, including the last one, so later series edits reach the day", () => {
  const timed = { ...series, startTime: "08:00", occurrenceOverrides: { [today]: { startTime: "09:00" } } };
  const reset = apply([dayEdit({ startTime: null })], [timed]);
  expect(reset[0].occurrenceOverrides).toEqual({});
  expect(apply([edit({ startTime: "10:00" })], reset)[0]).toMatchObject({ startTime: "10:00", occurrenceOverrides: {} });
  const [result] = apply([{ ...dayEdit({ title: "Run", priority: 1, endTime: "11:00", note: "A", location: "Park" }), addNote: "B" }], [timed]);
  expect(result.occurrenceOverrides?.[today]).toMatchObject({ title: "Run", emergency: 1, startTime: "09:00", endTime: "11:00", description: "A\nB", location: "Park" });
  expect(result.title).toBe(shop.title);
});
it("skips one day, refuses skipped and unscheduled days and enforces day fields and times", () => {
  const skipped = apply([skip], [series]);
  expect(skipped[0].occurrenceOverrides?.[today]?.deleted).toBe(true);
  for (const change of [skip, dayEdit({ title: "X" })]) {
    expect(checks([change], skipped)[0].included).toBe(false);
    expect(checks([change])[0].included).toBe(false);
  }
  for (const change of [dayEdit({ title: "X" }, tomorrow), dayEdit({ deadline: tomorrow }), dayEdit({ priority: 2 }),
    dayEdit({ startTime: "19:00", endTime: "18:00" }), action("skipDay"), action("skipDay", { day: tomorrow })])
    expect(checks([change], [series])[0].included).toBe(false);
});
it.each([shop, series])("finishes and reopens only valid days with a checkbox %#", task => {
  const done = { ...finish, day: today };
  const undo = { ...reopen, day: today };
  const finished = apply([done], [task]);
  const stamp = (value: Task) => value.type === "ONCE" ? value.completedAt : value.occurrenceOverrides?.[today]?.completedAt;
  expect(stamp(finished[0])).toBeTruthy();
  expect(stamp(apply([undo], finished)[0])).toBeFalsy();
  expect(checks([done], finished)[0].problems[0].key).toBe("textChanges.problem.finished");
  expect(checks([undo], [task])[0].problems[0].key).toBe("textChanges.problem.open");
  expect(checks([done], [{ ...task, trackCompletion: false }])[0].problems[0].key).toBe("textChanges.problem.noCheckbox");
  expect(checks([{ ...done, day: "2027-01-06" }], [task])[0].problems[0].key).toBe("textChanges.problem.invalidDay");
  expect(checks([finish], [task])[0].included).toBe(task === shop);
  expect(checks([reopen], finished)[0].included).toBe(task === shop);
});
it("deletes only a whole task, refusing a day or any extra field", () => {
  expect(apply([remove], [series, shop])).toEqual([shop]);
  expect(apply([{ ...remove, day: today }])).toEqual([shop]);
  expect(apply([{ ...finish, set: {} }])).toEqual([shop]);
});

it("evaluates only included rows in order, freeing a field when unticked", () => {
  const rows = read([edit({ priority: 1 }), edit({ priority: 3 }), action("edit", { addNote: "A" }), action("edit", { addNote: "B" }), edit({ note: "C" })]);
  expect([...checkRows(rows, [shop], today).values()].map(row => row.included)).toEqual([true, false, true, true, false]);
  rows[0].ticked = false;
  expect(applyChanges([shop], rows, today)[0]).toMatchObject({ emergency: 3, description: "Milk\nA\nB" });
  expect(checks([edit({ note: "C" }), action("edit", { addNote: "A" })])[1].included).toBe(false);
  expect(checks([finish, reopen])[1].problems[0].key).toBe("textChanges.problem.conflict");
});
it("reserves just that day except when a series moves or is deleted", () => {
  const day = dayEdit({ title: "Run" });
  const done = { ...finish, day: today };
  for (const pair of [[day, skip], [done, skip], [day, edit({ date: "2026-12-28" })], [done, edit({ repeat: { every: "day" } })]]) {
    for (const order of [pair, [...pair].reverse()]) expect(checks(order, [series]).map(row => row.included)).toEqual([true, false]);
  }
  expect(checks([day, dayEdit({ title: "B" }), dayEdit({ title: "X" }, "2027-01-11"), done, { ...reopen, day: today }], [series])
    .map(row => row.included)).toEqual([true, false, true, true, false]);
  const rows = read([day, remove, done], [series]);
  expect([...checkRows(rows, [series], today).values()].map(row => row.included)).toEqual([false, true, false]);
  expect(checkRows(rows, [series], today).get("0")?.problems[0].key).toBe("textChanges.problem.deleting");
  rows[1].ticked = false;
  expect([...checkRows(rows, [series], today).values()].map(row => row.included)).toEqual([true, false, true]);
});

it("checks links and duplicates against the final selection", () => {
  const goal = newOneTimeTask(null, "Goal");
  const link = edit({ parent: "T2" });
  const promote = edit({ section: "direction" }, { task: "T2" });
  expect(apply([link, promote], [shop, goal])[0].parentId).toBe(goal.id);
  const parent = { ...goal, horizon: "DIRECTION" as const };
  for (const change of [finish, remove, edit({ date: today })]) {
    const result = checks([link, { ...change, task: "T2" }], [shop, parent]);
    expect(result.map(row => row.included)).toEqual([false, true]);
  }
  const added = { action: "add", title: "Goal", section: "horizon", ref: "N" };
  const next = apply([edit({ parent: "N" }), added]);
  expect(next[0].parentId).toBe(next[1].id);
  expect(checks([edit({ parent: "T1" })], [parent])[0].problems[0].key).toBe("textChanges.problem.circle");
  expect(checks([link, edit({ parent: "T1" }, { task: "T2" })], [parent, { ...parent, id: "b" }]).some(row => row.included)).toBe(false);
  expect(checks([added, remove], [parent])[0].duplicate).toBe(false);
});

it("requires explicit acceptance of exactly the live version and distinguishes missing tasks", () => {
  const current = { ...shop, title: "Updated", updatedAt: "second" };
  const rows = read([edit({ title: "New" })], [shop], [current]);
  expect(rows[0].ticked).toBe(false);
  expect(checkRows(rows, [current], today).get("0")).toMatchObject({ changed: true, included: false, problems: [], before: { title: "Updated" } });
  rows[0] = { ...rows[0], ticked: true, accepted: current.updatedAt };
  expect(applyChanges([current], rows, today)[0].title).toBe("New");
  expect(checkRows(rows, [{ ...current, updatedAt: "third" }], today).get("0")?.included).toBe(false);
  expect(checkRows(rows, [], today).get("0")?.problems[0].key).toContain("gone");
  expect(checkRows(rows, [], today, false).get("0")?.problems[0].key).toContain("notLoaded");
});
it("skips existing actions without the copied list but retains unknown actions", () => {
  for (const snapshot of [null, { code: "other", tasks: [shop] }]) {
    const parsed = parseAnswer(JSON.stringify({ changes: [remove, action("rename"), { action: "add", title: "A" }] }), snapshot, [shop], today);
    if ("error" in parsed) throw Error(parsed.error);
    expect(parsed.rows).toHaveLength(2);
    expect(parsed.rows[0].problems[0].key).toContain("unknownAction");
    expect(parsed.noList).toBe(true);
  }
});

it("reads and checks 100 edits against 2,000 tasks under 200 ms per pass", () => {
  const tasks = Array.from({ length: 2000 }, (_, index) => ({ ...shop, id: String(index), title: "Task " + index }));
  const changes = Array.from({ length: 100 }, (_, index) => edit({ date: tomorrow }, { task: "T" + (index + 1) }));
  const start = performance.now();
  const rows = read(changes, tasks);
  const middle = performance.now();
  const result = checkRows(rows, tasks, today);
  const end = performance.now();
  expect([...result.values()].filter(row => row.included)).toHaveLength(100);
  expect(middle - start).toBeLessThan(200);
  expect(end - middle).toBeLessThan(200);
});

it("allows a deletion to be selected again after earlier edits become active", () => {
  const rows = read([edit({ priority: 1 }), remove]);
  rows[1].ticked = false;
  expect(checkRows(rows, [shop], today).get("1")!.problems).toEqual([]);
});

it("replaces the previous weekly pattern and drops inherited times when stopping without a day", () => {
  const timed = { ...series, weekday: 1, startTime: "12:00" };
  expect(apply([edit({ date: tomorrow, repeat: { every: "week" } })], [timed])[0].recurrence?.weekdays).toEqual([2]);
  expect(apply([edit({ date: null, repeat: null })], [timed])[0]).toMatchObject({ type: "ONCE", date: null, startTime: "" });
});

it("handles 100 separate occurrences in a single series within the check budget", () => {
  const tasks = [{ ...series, recurrence: { frequency: "DAILY" as const } }, ...Array.from({ length: 1999 }, (_, i) => ({ ...shop, id: String(i) }))];
  const changes = Array.from({ length: 100 }, (_, i) => dayEdit({ title: "Day " + i }, new Date(Date.UTC(2027, 0, i + 4)).toISOString().slice(0, 10)));
  const rows = read(changes, tasks);
  const start = performance.now();
  const checked = checkRows(rows, tasks, today);
  expect(performance.now() - start).toBeLessThan(200);
  expect([...checked.values()].every(row => row.included)).toBe(true);
});

it("refuses unknown targets, malformed edits, invalid day values and extra fields on existing actions", () => {
  for (const [row, reason] of [
    [action("delete", { task: "T2" }), "unknownTask"], [action("finish", { task: "1" }), "unknownTask"],
    [action("edit", { set: 2 }), "badSet"], [edit({ parent: 2 }), "parentMissing"], [edit({ parent: "T404" }), "parentMissing"],
    [edit({ repeat: { ...repeat, other: true } }), "unknownField"], [action("reopen", { day: "" }), "invalidDay"],
    [action("finish", { day: "2027-02-29" }), "invalidDay"], [action("delete", { day: null }), "unknownField"],
    [action("skipDay", { day: today, title: "Skip" }), "unknownField"],
    [action("editDay", { day: today, set: { parent: null } }), "unknownField"],
  ] as const) {
    const [result] = checks([row], [series]);
    expect(result.included).toBe(false);
    expect(result.problems.map(p => p.key)).toContain("textChanges.problem." + reason);
  }
});

it("finishes from the second day, reopens without a day and checks checkbox eligibility on reopen", () => {
  const finished = apply([{ ...finish, day: tomorrow }]);
  expect(finished[0].completedAt).toBeTruthy();
  expect(apply([reopen], finished)[0].completedAt).toBeNull();
  expect(checks([reopen], [{ ...finished[0], trackCompletion: false }])[0].included).toBe(false);
});

it("keeps a day's completion and other overrides when returning individual fields to the series", () => {
  const before = { ...series, occurrenceOverrides: { [today]: { title: "Changed", emergency: 3, description: "Changed",
    location: "Elsewhere", startTime: "10:00", endTime: "11:00", completedAt: today } } };
  const [result] = apply([dayEdit({ title: null, priority: null, location: null, note: null, endTime: null })], [before]);
  expect(result.occurrenceOverrides?.[today]).toEqual({ startTime: "10:00", completedAt: today });
  expect(checks([dayEdit({ title: "Shop" })], [series])[0].included).toBe(false);
});

it("applies independent fields to the preceding result and leaves the input untouched", () => {
  const [next] = apply([edit({ title: "New title" }), edit({ date: tomorrow }), edit({ startTime: "12:00", location: "New place" }), finish]);
  expect(next).toMatchObject({ title: "New title", location: "New place", date: tomorrow, startTime: "12:00", completedAt: expect.any(String) });
  expect(shop).toMatchObject({ title: "Shop", date: today, location: "Mall", completedAt: null });
});

it("refuses a move to an event ending 60 days ago", () => {
  const old = "2026-11-05";
  const event = { ...shop, endDate: today, trackCompletion: false };
  const expired = { ...event, date: old, beginDate: old, endDate: old };
  for (const [result] of [checks([edit({ date: old })], [event]), checks([{ action: "add", title: "Event", date: old, needsTicking: false }]),
    checks([edit({ needsTicking: false })], [{ ...expired, trackCompletion: true }])])
    expect(result.problems.map(p => p.key)).toEqual(["textChanges.problem.expiredEvent"]);
  expect(checks([edit({ priority: 1 })], [expired])[0].included).toBe(true);
  expect(checks([edit({ date: "2026-12-05" })], [event])[0].included).toBe(true);
});

it("pins an explicit day value when an included series row changes that field", () => {
  const timed = { ...series, startTime: "18:00" };
  const day = dayEdit({ startTime: "18:00" });
  const whole = edit({ startTime: "20:00" });
  for (const order of [[day, whole], [whole, day]]) {
    expect(checks(order, [timed]).map(row => row.included)).toEqual([true, true]);
    expect(apply(order, [timed])[0].occurrenceOverrides?.[today]?.startTime).toBe("18:00");
  }
  expect(checks([day, edit({ startTime: "20:00", section: "next" })], [timed])[0].included).toBe(false);
});

it("ignores a cleared date on an undated task", () => {
  for (const task of [{ ...newOneTimeTask(null, "A"), horizon: "HORIZON" as const }, { ...newOneTimeTask(null, "A"), deadline: tomorrow }]) {
    expect(checks([edit({ date: null })], [task])[0].problems.map(p => p.key)).toEqual(["textChanges.problem.unchanged"]);
    expect(apply([edit({ date: null, priority: 1 })], [task])[0]).toMatchObject({ horizon: task.deadline ? null : task.horizon, deadline: task.deadline ?? null });
  }
});

it("blocks checkbox edits after a one-time task finishes", () => {
  for (const result of [checks([edit({ needsTicking: false })], [{ ...shop, completedAt: today }])[0],
    checks([finish, edit({ needsTicking: true })])[1]])
    expect(result.problems.map(p => p.key)).toEqual(["textChanges.problem.finishedCheckbox"]);
});

it("collapses location whitespace on adds, whole tasks and single days", () => {
  const set = { location: "  Big\n\t Park  " };
  expect(apply([{ action: "add", title: "Out", ...set }])[1].location).toBe("Big Park");
  expect(apply([edit(set)])[0].location).toBe("Big Park");
  expect(apply([dayEdit(set)], [series])[0].occurrenceOverrides?.[today]?.location).toBe("Big Park");
});

it("cleans invisible characters before title, location and duplicate checks", () => {
  const marks = "\u0001\u007f\u0081\u200b\u200e\u200f\u202a\u202b\u202c\u202d\u202e\u2060\u2066\u2067\u2068\u2069\ufeff";
  for (const title of [marks, "\u200c\u200d"]) {
    expect(checks([{ action: "add", title }])[0].problems.map(p => p.key)).toEqual(["textChanges.problem.title"]);
    expect(checks([edit({ title })])[0].problems.map(p => p.key)).toEqual(["textChanges.problem.title"]);
  }
  const joiners = "\u200c\u200d";
  const [row] = read([{ action: "add", title: "Buy" + marks + joiners + " milk", location: "A" + marks + "B" }], [newOneTimeTask(null, "Buy milk")]);
  expect(row.task).toMatchObject({ title: "Buy" + joiners + " milk", location: "AB" });
  expect(row.ticked).toBe(false);
});

it("checks 100 dependent links against 2,000 tasks within the review budget", () => {
  const tasks = Array.from({ length: 2000 }, (_, i) => ({ ...newOneTimeTask(null, "Task " + i), id: String(i) }));
  const changes = Array.from({ length: 100 }, (_, i) => edit({ parent: "T" + (i+2), section: "direction" }, { task: "T" + (i+1) }));
  const rows = read(changes, tasks);
  const start = performance.now();
  const result = checkRows(rows, tasks, today);
  expect(performance.now() - start).toBeLessThan(200);
  for (const row of result.values()) expect(row.problems.map(p => p.key)).toEqual(["textChanges.problem.parentCannot"]);
});

it("ignores a refused demotion when checking its dependent link", () => {
  const parent = { ...newOneTimeTask(null, "Goal"), horizon: "DIRECTION" as const };
  const tasks = [shop, parent, newOneTimeTask(null, "Small")];
  for (const reverse of [false, true]) {
    const changes = [edit({ parent: "T2" }), edit({ section: "next", parent: "T3" }, { task: "T2" })];
    if (reverse) changes.reverse();
    const result = checks(changes, tasks);
    expect(result[reverse ? 1 : 0].included).toBe(true);
    expect(result[reverse ? 0 : 1].problems.map(p => p.key)).toEqual(["textChanges.problem.parentCannot"]);
  }
});

it("leaves unreadable values out of the preview and explains each fault once", () => {
  const source = { ...shop, startTime: "08:00", endTime: "09:00" };
  const [dated] = checks([edit({ date: "2027-02-30", priority: 1 })], [source]);
  expect(dated.after).toMatchObject({ date: today, endDate: tomorrow, startTime: "08:00", endTime: "09:00", emergency: 1 });
  expect(dated.problems.map(p => [p.key, p.field])).toEqual([["textChanges.problem.value", "date"]]);
  const [bad] = checks([edit({ title: 2, startTime: "25:00", priority: 99 })], [source]);
  expect(bad.after).toMatchObject({ title: "Shop", startTime: "08:00", emergency: 2 });
  expect(bad.problems.map(p => p.key)).toEqual(Array(3).fill("textChanges.problem.value"));
  const [timed] = checks([edit({ date: null, startTime: "08:00" })]);
  expect(timed.problems.map(p => p.key)).toEqual(["textChanges.problem.needsDay"]);
  expect(checks([edit({ repeat: { every: "day", interval: 0 } })], [series])[0].after?.recurrence).toMatchObject(series.recurrence!);
});

it("treats empty optional edit parts and null one-time days as absent", () => {
  for (const addNote of ["", null]) expect(checks([edit({ priority: 1 }, { addNote })])[0].problems).toEqual([]);
  for (const set of [null, {}]) {
    expect(apply([action("edit", { set, addNote: "Bread" })])[0].description).toBe("Milk\nBread");
    expect(checks([action("edit", { set, addNote: "" })])[0].problems.map(p => p.key)).toEqual(["textChanges.problem.unchanged"]);
  }
  expect(checks([{ ...finish, day: null }])[0].included).toBe(true);
});

it("distinguishes another list code from an absent code for existing actions and additions", () => {
  for (const snapshot of [null, { code: "current", tasks: [shop] }]) {
    for (const changes of [[finish], [{ action: "add", title: "New" }]]) {
      const parse = (list?: string) => parseAnswer(JSON.stringify({ list, changes }), snapshot, [shop], today);
      expect(parse("other")).toMatchObject({ otherList: true, noList: false });
      expect(parse()).toMatchObject({ otherList: false, noList: changes[0] === finish });
    }
  }
});

it("explains a missing listed bigger task on a partial load", () => {
  const tasks = [shop, newOneTimeTask(null, "Goal")];
  const rows = read([edit({ parent: "T2" }), { action: "add", title: "Step", parent: "T2" }], tasks);
  for (const row of checkRows(rows, [shop], today, false).values())
    expect(row.problems.map(p => p.key)).toEqual(["textChanges.problem.parentNotLoaded"]);
});

it("explains an unreadable occurrence day once", () => {
  expect(checks([action("skipDay", { day: "bad" })], [series])[0].problems.map(p => p.key)).toEqual(["textChanges.problem.invalidDay"]);
});

it("keeps a valid link after a parent's proposed circular link is refused", () => {
  const parent = { ...newOneTimeTask(null, "Parent"), horizon: "DIRECTION" as const };
  const child = { ...newOneTimeTask(null, "Child"), horizon: "HORIZON" as const, parentId: parent.id };
  const result = checks([edit({ parent: "T2" }), edit({ parent: "T3", section: "next" }, { task: "T2" })], [shop, parent, child]);
  expect(result[0].included).toBe(true);
  expect(result[1].problems[0].key).toBe("textChanges.problem.circle");
});

it("keeps the existing repetition when its end date cannot be read", () => {
  for (const until of [false, 0, "2027-02-30"]) {
    const [row] = checks([edit({ repeat: { every: "day", until }, priority: 1 })], [series]);
    expect(row.problems.map(issue => [issue.key, issue.field])).toEqual([["textChanges.problem.value", "until"]]);
    expect(row.after).toMatchObject({ recurrence: series.recurrence, emergency: 1 });
  }
});

it("checks and keeps one day's times against the changed series in either order", () => {
  const timed = { ...series, startTime: "18:00", endTime: "19:00" };
  const day = dayEdit({ startTime: "18:00" });
  for (const reverse of [false, true]) {
    const order = (whole: object) => reverse ? [edit(whole), day] : [day, edit(whole)];
    const later = order({ startTime: "20:00", endTime: "21:00" });
    const result = checks(later, [timed])[reverse ? 1 : 0];
    expect(result.before).toMatchObject({ startTime: "20:00", endTime: "21:00" });
    expect(result.after).toMatchObject({ startTime: "18:00", endTime: "21:00" });
    expect(apply(later, [timed])[0]).toMatchObject({ startTime: "20:00", occurrenceOverrides: { [today]: { startTime: "18:00" } } });
    const earlier = checks(order({ startTime: "14:00", endTime: "15:00" }), [timed]);
    expect(earlier[reverse ? 1 : 0].problems.map(p => p.key)).toEqual(["dialog.endTimeError"]);
    expect(earlier[reverse ? 0 : 1].included).toBe(true);
    expect(checks(order({ startTime: "18:00", endTime: "21:00" }), [timed])[reverse ? 1 : 0].problems.map(p => p.key))
      .toEqual(["textChanges.problem.unchanged"]);
  }
});

it("refuses a day change that has no visible effect", () => {
  const own = { ...series, startTime: "18:00", occurrenceOverrides: { [today]: { startTime: "18:00" } } };
  expect(checks([dayEdit({ startTime: null })], [own])[0].problems.map(p => p.key)).toEqual(["textChanges.problem.unchanged"]);
});

it("keeps the valid link of a circle whose other link is refused anyway", () => {
  const goal = { ...newOneTimeTask(null, "Goal"), horizon: "DIRECTION" as const };
  for (const reverse of [false, true]) {
    const changes = [edit({ parent: "T2" }), edit({ parent: "T1" }, { task: "T2" })];
    if (reverse) changes.reverse();
    const result = checks(changes, [shop, goal]);
    expect(result[reverse ? 1 : 0].included).toBe(true);
    expect(result[reverse ? 0 : 1].problems.map(p => p.key)).toEqual(["textChanges.problem.parentCannot"]);
  }
  expect(checks([edit({ parent: "T1" })])[0].problems.map(p => p.key)).toEqual(["textChanges.problem.parentCannot"]);
});

it("adds no second reason after an unreadable date", () => {
  const only = [["textChanges.problem.value", "date"]];
  const reasons = (changes: object[], task: Task) => checks(changes, [task])[0].problems.map(p => [p.key, p.field]);
  expect(reasons([edit({ repeat: null, date: "2027-02-30" })], series)).toEqual(only);
  expect(reasons([edit({ date: "2027-02-30", startTime: "09:00", endTime: "10:00" })], newOneTimeTask(null, "A"))).toEqual(only);
  expect(reasons([edit({ date: "2027-02-30", endDate: tomorrow, needsTicking: false })], newOneTimeTask(null, "A"))).toEqual(only);
});

it("ignores an unticked or refused day row when ordering the other changes", () => {
  const timed = { ...series, startTime: "18:00", endTime: "19:00" };
  const included = (rows: ReturnType<typeof read>, tasks: Task[]) => {
    const result = checkRows(rows, tasks, today);
    return rows.map(row => result.get(row.key)!.included);
  };
  const rows = read([dayEdit({ title: "X" }), edit({ date: "2027-01-11", startTime: "17:00" }), edit({ startTime: "16:00" })], [timed]);
  rows[0].ticked = false;
  expect(included(rows, [timed])).toEqual([false, true, false]);
  const refused = [dayEdit({ title: "X" }, tomorrow), edit({ repeat: null, date: "2027-01-10" }), edit({ deadline: "2027-01-12" })];
  expect(included(read(refused, [timed]), [timed])).toEqual([false, true, true]);
  const undated = newOneTimeTask(null, "A");
  expect(included(read([dayEdit({ title: "X" }), edit({ date: tomorrow }), edit({ startTime: "09:00" })], [undated]), [undated])).toEqual([false, true, true]);
});

it("keeps a finished day before a later change of the checkbox", () => {
  const timed = { ...series, trackCompletion: true };
  const changes = [dayEdit({ title: "X" }, "2027-01-11"), action("finish", { day: today }), edit({ needsTicking: false })];
  expect(checks(changes, [timed]).map(row => row.included)).toEqual([true, true, true]);
  const [saved] = apply(changes, [timed]);
  expect(saved.trackCompletion).toBe(false);
  expect(saved.occurrenceOverrides?.["2027-01-11"]?.title).toBe("X");
  expect(saved.occurrenceOverrides?.[today]?.completedAt).toBeTruthy();
});

it("lets the first of a day change and a new repetition count", () => {
  const every = edit({ repeat: { every: "day" } });
  const day = dayEdit({ title: "Run" });
  expect(checks([day, every], [series]).map(row => row.included)).toEqual([true, false]);
  expect(checks([every, day], [series]).map(row => row.included)).toEqual([true, false]);
});

it("changes only the title of a day whose own time no longer fits the series", () => {
  const own = { ...series, startTime: "18:00", endTime: "19:00", occurrenceOverrides: { [today]: { startTime: "18:30" } } };
  const whole = edit({ startTime: "14:00", endTime: "15:00" });
  for (const changes of [[dayEdit({ title: "Run" }), whole], [whole, dayEdit({ title: "Run" })]]) {
    expect(checks(changes, [own]).map(row => row.included)).toEqual([true, true]);
    expect(apply(changes, [own])[0].occurrenceOverrides?.[today]).toMatchObject({ title: "Run", startTime: "18:30" });
  }
  const [bad] = checks([dayEdit({ startTime: "20:00" })], [own]);
  expect(bad.problems.map(p => p.key)).toEqual(["dialog.endTimeError"]);
});

it("works out several changes of one day on the final series", () => {
  const timed = { ...series, trackCompletion: true, startTime: "18:00", endTime: "19:00" };
  const changes = [dayEdit({ startTime: "19:30" }), dayEdit({ location: "Pool" }), action("finish", { day: today }),
    { ...dayEdit({}), addNote: "Towel" }, edit({ startTime: "20:00", endTime: "21:00", note: "Bring water" })];
  expect(checks(changes, [timed]).map(row => row.included)).toEqual(Array(5).fill(true));
  const [saved] = apply(changes, [timed]);
  expect(saved).toMatchObject({ startTime: "20:00", endTime: "21:00", description: "Bring water" });
  expect(saved.occurrenceOverrides?.[today]).toMatchObject({ startTime: "19:30", location: "Pool", description: "Bring water\nTowel" });
  expect(saved.occurrenceOverrides?.[today]?.completedAt).toBeTruthy();
});

it("refuses only the impossible link of a circle that also moves its task", () => {
  const goal = { ...newOneTimeTask(null, "Goal"), horizon: "DIRECTION" as const };
  for (const small of [shop, newOneTimeTask(null, "Shop")]) for (const reverse of [false, true]) {
    const changes = [edit({ parent: "T2" }), edit({ parent: "T1", section: "next" }, { task: "T2" })];
    if (reverse) changes.reverse();
    const result = checks(changes, [small, goal]);
    expect(result[reverse ? 1 : 0].included).toBe(true);
    expect(result[reverse ? 0 : 1].problems).toEqual([{ key: "textChanges.problem.parentCannot", field: undefined, value: "Shop" }]);
  }
  const goals = [goal, { ...goal, id: "other", title: "Other" }];
  const both = checks([edit({ parent: "T2", section: "next" }), edit({ parent: "T1", section: "next" }, { task: "T2" })], goals);
  expect(both.map(row => row.included)).toEqual([true, false]);
});

it("does not count an unticked link of a circle as refused", () => {
  const first = { ...newOneTimeTask(null, "First"), horizon: "HORIZON" as const };
  const second = { ...newOneTimeTask(null, "Second"), horizon: "DIRECTION" as const, parentId: first.id };
  const tasks = [first, second, shop];
  const rows = read([edit({ parent: "T2" }), edit({ parent: "T3" }, { task: "T2" })], tasks);
  rows[1].ticked = false;
  const result = checkRows(rows, tasks, today).get(rows[0].key)!;
  expect(result.included).toBe(false);
  expect(result.problems.map(p => p.key)).toEqual(["textChanges.problem.circle"]);
});

it("gives only the unreadable date as the reason, whatever else depends on it", () => {
  const reasons = (set: object, task: Task) => checks([edit({ date: "2027-02-30", ...set })], [task])[0].problems.map(p => [p.key, p.field]);
  const only = [["textChanges.problem.value", "date"]];
  const undated = newOneTimeTask(null, "A");
  const old = { ...series, beginDate: "2026-10-05", recurrence: { ...series.recurrence!, until: null } };
  expect(reasons({ repeat: { every: "day" } }, undated)).toEqual(only);
  expect(reasons({ endDate: "2027-01-02" }, shop)).toEqual(only);
  expect(reasons({ deadline: "2027-01-02" }, shop)).toEqual(only);
  expect(reasons({ repeat: null, needsTicking: false }, old)).toEqual(only);
});

it("leaves no trace of a day change that the final series rules out", () => {
  const timed = { ...series, startTime: "18:00", endTime: "19:00" };
  const changes = [dayEdit({ startTime: "18:30" }), edit({ startTime: "14:00", endTime: "15:00" })];
  expect(checks(changes, [timed]).map(row => row.included)).toEqual([false, true]);
  expect(apply(changes, [timed])[0].occurrenceOverrides ?? {}).toEqual({});
});

const evening = { ...series, trackCompletion: true, startTime: "18:00", endTime: "19:00" };
const monthly = edit({ repeat: { every: "week", weekdays: [1], until: "2027-03-01" } });
const outcome = (changes: unknown[]) => checks(changes, [evening]).map(row => [row.included, row.problems[0]?.key.split(".").pop()]);

it("frees other changes from a day change that the final series rules out", () => {
  const earlier = edit({ startTime: "14:00", endTime: "15:00" });
  const late = dayEdit({ startTime: "18:30" });
  const refused = [false, "endTimeError"], fine = [true, undefined];
  expect(outcome([late, earlier, monthly])).toEqual([refused, fine, fine]);
  expect(outcome([late, dayEdit({ startTime: "14:30" }), earlier])).toEqual([refused, fine, fine]);
  expect(outcome([late, skip, earlier])).toEqual([refused, fine, fine]);
});

it("counts a day change that only the final series makes possible", () => {
  const later = edit({ startTime: "20:00", endTime: "21:00" });
  const fine = [true, undefined], conflict = [false, "conflict"];
  const changes = [dayEdit({ startTime: "20:30" }), later, monthly];
  expect(outcome(changes)).toEqual([fine, fine, conflict]);
  expect(checks(changes, [evening])[0].before).toMatchObject({ startTime: "20:00", endTime: "21:00" });
  expect(outcome([dayEdit({ startTime: "18:00" }), dayEdit({ startTime: "19:00" }), later])).toEqual([fine, conflict, fine]);
  expect(outcome([dayEdit({ startTime: "20:30" }), dayEdit({ startTime: "20:15" }), later])).toEqual([fine, conflict, fine]);
});

it("judges a day only by the changes of the series that count", () => {
  const day = dayEdit({ startTime: "18:30" });
  const earlier = edit({ startTime: "14:00", endTime: "15:00" });
  const rows = read([day, earlier], [evening]);
  rows[1].ticked = false;
  expect(checkRows(rows, [evening], today).get(rows[0].key)!.included).toBe(true);
  const first = edit({ startTime: "17:00" });
  expect(outcome([day, first, edit({ startTime: "14:00", endTime: "15:00" })])).toEqual([[true, undefined], [true, undefined], [false, "conflict"]]);
  expect(outcome([day, edit({ startTime: "14:00", endTime: "15:00", section: "next" })])).toEqual([[true, undefined], [false, "notWithRepeat"]]);
});

it("saves no unticked day change and none of a task that changed after copying", () => {
  const rows = read([dayEdit({ title: "X" }), edit({ location: "Pool" })], [evening]);
  rows[0].ticked = false;
  expect(applyChanges([evening], rows, today)[0].occurrenceOverrides ?? {}).toEqual({});
  const newer = { ...evening, updatedAt: "2027-01-04T10:00:00.000Z" };
  const stale = read([dayEdit({ title: "X" })], [evening], [newer]);
  stale[0].ticked = true;
  expect(checkRows(stale, [newer], today).get(stale[0].key)).toMatchObject({ changed: true, included: false });
});

it("gives no reason about the end of a repetition after an unreadable date", () => {
  const [row] = checks([edit({ date: "2027-02-30", repeat: { every: "week", until: "2027-01-01" } })]);
  expect(row.problems.map(p => p.field)).toEqual(["date"]);
});

it("judges a day without the series changes that are refused, conflict or are out of date", () => {
  const fine = [true, undefined], conflict = [false, "conflict"];
  const run = dayEdit({ title: "Run" });
  expect(outcome([run, edit({ date: "2027-01-11" })])).toEqual([fine, conflict]);
  expect(outcome([run, edit({ repeat: { every: "week", weekdays: [2] } })])).toEqual([fine, conflict]);
  const late = dayEdit({ startTime: "18:30" });
  const earlier = { startTime: "14:00", endTime: "15:00" };
  expect(outcome([late, edit({ ...earlier, color: "red" })])).toEqual([fine, [false, "unknownField"]]);
  expect(outcome([dayEdit({ startTime: "20:30" }), edit({ endTime: "21:00" }), edit({ title: "Run" })])).toEqual([fine, fine, fine]);
  const newer = { ...evening, updatedAt: "2027-01-04T10:00:00.000Z" };
  const rows = read([late, edit(earlier)], [evening], [newer]);
  Object.assign(rows[0], { accepted: newer.updatedAt, ticked: true });
  rows[1].ticked = true;
  const result = checkRows(rows, [newer], today);
  expect(rows.map(row => result.get(row.key)!.included)).toEqual([true, false]);
});

it("counts the first time of a repeating task in the zone of here, also for a single day", async () => {
  const { here, setRepeatSettings } = await import("../src/app/timeZones");
  setRepeatSettings({ repeatTimes: "follow", repeatTimeZone: "Pacific/Auckland" });
  try {
    const timeless = { ...series, startTime: "", timeZone: null };
    expect(apply([dayEdit({ startTime: "09:00" })], [timeless])[0]).toMatchObject({ timeZone: here, occurrenceOverrides: { [today]: { startTime: "09:00" } } });
    expect(apply([dayEdit({ title: "New" })], [timeless])[0].timeZone).toBeNull();
    expect(apply([dayEdit({ startTime: "09:00" })], [{ ...timeless, startTime: "08:00" }])[0].timeZone).toBeNull();
  } finally { setRepeatSettings(); }
});
