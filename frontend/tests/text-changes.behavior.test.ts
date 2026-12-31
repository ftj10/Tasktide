import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { buildPrompt, buildSnapshot, clearDraft, clearExpiredDrafts, loadDraft, saveDraft, type TextDraft } from "../src/app/changePrompt";
import { listTaskProblems } from "../src/app/taskRules";
import { applyChanges, checkRows, parseAnswer, type ChangeRow } from "../src/app/textChanges";
import { newOneTimeTask } from "../src/app/tasks";
import type { Task } from "../src/types";

const today = "2027-01-04";
const snapshot = { code: "a7f3", tasks: [{ id: "goal", updatedAt: "x" }] };
const live = (id: string, fields: Partial<Task> = {}): Task => ({ ...newOneTimeTask(null, id), id, ...fields });
const answer = (changes: unknown[], list?: string) => JSON.stringify({ ...(list && { list }), changes });
const add = (fields: Record<string, unknown> = {}) => ({ action: "add", title: "Task", ...fields });

function read(changes: unknown[], list?: string, saved: typeof snapshot | null = null, tasks: Task[] = []) {
  const parsed = parseAnswer(answer(changes, list), saved, tasks, today);
  if ("error" in parsed) throw new Error(parsed.error);
  return parsed;
}
function check(rows: ChangeRow[], tasks: Task[] = []) {
  const checks = checkRows(rows, tasks, today);
  return rows.map(row => checks.get(row.key)!);
}
const keys = (changes: unknown[], list?: string, saved: typeof snapshot | null = null, tasks: Task[] = []) =>
  check(read(changes, list, saved, tasks).rows, tasks).map(({ problems }) => problems.map(problem => problem.key.split(".").at(-1)));

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(today + "T12:00"));
});
afterEach(() => { vi.useRealTimers(); });

const example = [
  { action: "add", ref: "N1", title: "Finish my applications", section: "horizon", priority: 2 },
  { action: "add", title: "Ask for a reference letter", date: "2027-01-05", parent: "N1" },
  { action: "add", title: "Gym", date: "2027-01-04", startTime: "18:00", endTime: "19:00",
    repeat: { every: "week", weekdays: [1, 3], until: "2027-04-30" } },
];

it("adds the three tasks of the example and links the step", () => {
  const { rows } = read(example);
  expect(check(rows).map(row => row.included)).toEqual([true, true, true]);
  const [parent, step, gym] = applyChanges([], rows, today);
  expect(parent).toMatchObject({ title: "Finish my applications", date: null, horizon: "HORIZON", emergency: 2, trackCompletion: true });
  expect(step).toMatchObject({ date: "2027-01-05", beginDate: "2027-01-05", endDate: "2027-01-05", parentId: parent.id, emergency: 5 });
  expect(gym).toMatchObject({ type: "RECURRING", beginDate: "2027-01-04", startTime: "18:00", endTime: "19:00", trackCompletion: false,
    recurrence: { frequency: "WEEKLY", interval: 1, weekdays: [1, 3], until: "2027-04-30" } });
});

it("keeps the tasks that were there and the order of the answer", () => {
  const before = [live("old")];
  const next = applyChanges(before, read([add({ title: "One" }), add({ title: "Two" }), add({ title: "Three" })]).rows, today);
  expect(next[0]).toBe(before[0]);
  expect(next.slice(1).map(task => task.title)).toEqual(["One", "Two", "Three"]);
  expect(next[1].createdAt < next[2].createdAt && next[2].createdAt < next[3].createdAt).toBe(true);
});

it.each([
  ["a code fence", (json: string) => "Here you go {really}:\n```json\n" + json + "\n```\nAnything else?"],
  ["braces inside a title", (json: string) => json.replace("Gym", "Gym } { \\\" ]")],
  ["an earlier answer above it", (json: string) => answer([add({ title: "Draft" })]) + "\nBetter:\n" + json],
])("reads the answer with %s", (_, wrap) => {
  const parsed = parseAnswer(wrap(answer(example)), null, [], today);
  expect("rows" in parsed && parsed.rows.length).toBe(3);
});

it.each([
  ["notJson", "Sure, I added it."],
  ["notJson", ""],
  ["notJson", '{"changes":[{"action":"add","title":"A",}]}'],
  ["notJson", JSON.stringify([add()])],
  ["cutOff", answer(example).slice(0, -40)],
  ["cutOff", answer([add()]) + "\nSecond part:\n" + answer(example).slice(0, -5)],
  ["empty", answer([])],
  ["tooMany", answer(Array.from({ length: 101 }, () => add()))],
])("refuses the whole answer: %s", (error, text) => {
  expect(parseAnswer(text, null, [], today)).toMatchObject({ error });
});

it("accepts 100 changes", () => {
  expect(read(Array.from({ length: 100 }, (_, index) => add({ title: "Task " + index }))).rows).toHaveLength(100);
});

it.each([
  [{ title: " " }, "title"],
  [{ title: 5 }, "value"],
  [{ date: "2027-02-30" }, "value"],
  [{ date: "tomorrow" }, "value"],
  [{ startTime: "18:00" }, "needsDay"],
  [{ endDate: "2027-01-06" }, "needsDay"],
  [{ needsTicking: false }, "needsDay"],
  [{ repeat: { every: "day" } }, "needsDay"],
  [{ date: today, startTime: "6pm" }, "value"],
  [{ date: today, startTime: "24:00" }, "value"],
  [{ date: today, startTime: "10:00", endTime: "09:00" }, "endTimeError"],
  [{ date: "2027-01-06", endDate: "2027-01-05" }, "endDateError"],
  [{ date: "2027-01-06", deadline: "2027-01-05" }, "afterDeadline"],
  [{ deadline: "soon" }, "value"],
  [{ priority: 6 }, "value"],
  [{ priority: "high" }, "value"],
  [{ section: "later" }, "value"],
  [{ section: "horizon", date: today }, "sectionWithDay"],
  [{ section: "horizon", deadline: "2027-05-01" }, "sectionWithDay"],
  [{ needsTicking: "yes", date: today }, "value"],
  [{ note: ["a"] }, "value"],
  [{ color: "red" }, "unknownField"],
  [{ date: today, repeat: "weekly" }, "value"],
  [{ date: today, repeat: { every: "fortnight" } }, "value"],
  [{ date: today, repeat: { every: "day", interval: 0 } }, "value"],
  [{ date: today, repeat: { every: "day", interval: 11 } }, "value"],
  [{ date: today, repeat: { every: "week", weekdays: [0] } }, "value"],
  [{ date: today, repeat: { every: "week", weekdays: [] } }, "value"],
  [{ date: today, repeat: { every: "day", weekdays: [1] } }, "value"],
  [{ date: today, repeat: { every: "month", monthDays: [32] } }, "value"],
  [{ date: today, repeat: { every: "day", until: "2027-01-03" } }, "until"],
  [{ date: today, repeat: { every: "day", until: "May" } }, "value"],
  [{ date: today, repeat: { every: "day", count: 3 } }, "unknownField"],
  [{ date: today, endDate: "2027-01-06", repeat: { every: "day" } }, "notWithRepeat"],
  [{ date: today, deadline: "2027-01-06", repeat: { every: "day" } }, "notWithRepeat"],
  [{ date: today, section: "next", repeat: { every: "day" } }, "notWithRepeat"],
])("marks %j with %s and does not add it", (fields, problem) => {
  const { rows } = read([add(fields), add({ title: "Fine" })]);
  const [bad, fine] = check(rows);
  expect(bad.problems.map(item => item.key.split(".").at(-1))).toEqual([problem]);
  expect(bad.included).toBe(false);
  expect(fine.included).toBe(true);
  expect(applyChanges([], rows, today).map(task => task.title)).toEqual(["Fine"]);
});

it("treats null and empty text as not given", () => {
  expect(keys([add({ date: null, endDate: "", startTime: null, repeat: null, parent: null, note: null, priority: null, section: null, needsTicking: null })])).toEqual([[]]);
});

it.each([[{ action: "rename", task: "T1" }], [{ title: "No action" }], ["text"], [null], [["add"]]])("refuses %j without offering to edit it", change => {
  const [row] = read([change]).rows;
  expect(row.task).toBeUndefined();
  expect(check([row])[0]).toMatchObject({ included: false, problems: [{ key: "textChanges.problem.unknownAction" }] });
});

it("marks two tasks that support each other, and a longer circle", () => {
  expect(keys([add({ ref: "N1", parent: "N2", section: "horizon" }), add({ title: "B", ref: "N2", parent: "N1", section: "horizon" })]))
    .toEqual([["circle"], ["circle"]]);
  expect(keys([add({ ref: "N1", parent: "N1", section: "horizon" })])).toEqual([["circle"]]);
});

it("marks a step whose bigger task is missing, unclear, not included or cannot take steps", () => {
  const step = add({ title: "Step", parent: "N1" });
  expect(keys([step])).toEqual([["parentMissing"]]);
  expect(keys([step, add({ title: "A", ref: "N1", section: "horizon" }), add({ title: "B", ref: "N1", section: "horizon" })])[0]).toEqual(["parentMissing"]);
  expect(keys([step, add({ title: "A", ref: "N1" })])[0]).toEqual(["parentCannot"]);
  expect(keys([step, add({ title: "A", ref: "N1", section: "horizon", priority: 9 })])[0]).toEqual(["parentNotIncluded"]);
  const { rows } = read([step, add({ title: "A", ref: "N1", section: "horizon" })]);
  expect(check(rows).map(row => row.included)).toEqual([true, true]);
  rows[1].ticked = false;
  expect(check(rows)[0].problems[0].key).toContain("parentNotIncluded");
  expect(applyChanges([], rows, today)).toEqual([]);
});

it("links to a task of the copied list only when the code matches", () => {
  const goal = live("goal", { title: "Get a job", horizon: "DIRECTION" });
  const step = add({ title: "Step", parent: "T1" });
  const { rows, otherList } = read([step], "a7f3", snapshot, [goal]);
  expect(otherList).toBe(false);
  expect(applyChanges([goal], rows, today)[1].parentId).toBe("goal");
  const old = read([step, add({ title: "Own" })], "b000", snapshot, [goal]);
  expect(old.otherList).toBe(true);
  expect(check(old.rows, [goal]).map(row => [row.included, row.problems[0]?.key.split(".").at(-1)])).toEqual([[false, "parentOtherList"], [true, undefined]]);
  expect(old.rows[0].task?.parentId).toBeFalsy();
  expect(keys([step], undefined, null, [goal])).toEqual([["parentOtherList"]]);
  expect(keys([add({ parent: "T2" })], "a7f3", snapshot, [goal])).toEqual([["parentMissing"]]);
  expect(keys([step], "a7f3", snapshot, [])).toEqual([["parentMissing"]]);
  expect(keys([step], "a7f3", snapshot, [{ ...goal, completedAt: today }])).toEqual([["parentCannot"]]);
  expect(keys([step, add({ title: "Own", ref: "N1", section: "horizon" }), add({ title: "Sub", parent: "N1" })], "b000", snapshot, [goal]).slice(1)).toEqual([[], []]);
});

it("unticks possible duplicates but lets them be ticked", () => {
  const tasks = [live("a", { title: "**Buy** milk" }), live("b", { title: "Gym", date: today, beginDate: today, endDate: today }),
    live("c", { title: "Done", completedAt: today }), live("d", { title: "Class", type: "RECURRING", date: undefined, beginDate: "2026-12-07",
      startTime: "10:00", recurrence: { frequency: "WEEKLY", interval: 1, weekdays: [1], until: null } })];
  const { rows } = read([add({ title: "buy  Milk" }), add({ title: "Buy milk", date: today }), add({ title: "Gym", date: today }), add({ title: "Gym", date: "2027-01-05" }),
    add({ title: "Done" }), add({ title: "Class", date: "2027-01-11" }), add({ title: "Class", date: "2027-01-12" }),
    add({ title: "Class", date: today, startTime: "10:00", repeat: { every: "week" } }), add({ title: "Class", date: today, startTime: "14:00", repeat: { every: "week" } }),
    add({ title: "New" }), add({ title: "new" })], undefined, null, tasks);
  expect(rows.map(row => row.ticked)).toEqual([false, true, false, true, true, false, true, false, true, true, false]);
  expect(check(rows, tasks).map(row => row.duplicate)).toEqual([true, false, true, false, false, true, false, true, false, false, true]);
  rows[0].ticked = true;
  expect(check(rows, tasks)[0].included).toBe(true);
});

it("lists open tasks with day, repetition and parent, never notes", () => {
  const tasks = [
    live("later", { title: "Later", date: "2027-02-01", beginDate: "2027-02-01", endDate: "2027-02-01", description: "SECRET", location: "HOME", parentId: "goal" }),
    live("goal", { title: "Get a **job**\nsoon", horizon: "DIRECTION" }),
    live("done", { title: "Finished", completedAt: today }),
    live("past", { title: "Past class", trackCompletion: false, date: "2026-12-20", beginDate: "2026-12-20", endDate: "2026-12-20" }),
    live("late", { title: "Late", date: "2026-12-20", beginDate: "2026-12-20", endDate: "2026-12-20" }),
    live("ended", { title: "Ended", type: "RECURRING", date: undefined, beginDate: "2026-09-01", recurrence: { frequency: "DAILY", interval: 1, until: "2026-12-01" } }),
    live("gym", { title: "Gym", type: "RECURRING", date: undefined, beginDate: "2026-12-07", recurrence: { frequency: "WEEKLY", interval: 2, weekdays: [1, 3], until: null } }),
  ];
  const saved = buildSnapshot(tasks, today);
  expect(saved.tasks.map(task => task.id)).toEqual(["gym", "late", "later", "goal", "done"]);
  expect(saved.code).toMatch(/^[0-9a-f]{4}$/);
  const prompt = buildPrompt("Plan my week", today, { snapshot: saved, tasks });
  expect(prompt).toContain('"list": "' + saved.code + '"');
  expect(prompt).toContain("Monday, 2027-01-04");
  expect(prompt).toContain("Plan my week");
  expect(prompt).toContain('{"task":"T3","title":"Later","date":"2027-02-01","parent":"T4","canHaveSteps":true}');
  expect(prompt).toContain('{"task":"T4","title":"Get a job soon","canHaveSteps":true}');
  expect(prompt).toContain('{"task":"T1","title":"Gym","date":"2026-12-07","repeat":{"every":"week","interval":2,"weekdays":[1,3]}}');
  for (const hidden of ["SECRET", "HOME", "Past class", "Ended"]) expect(prompt).not.toContain(hidden);
  const plain = buildPrompt("Plan my week", today);
  expect(plain).not.toContain('"list"');
  expect(plain).not.toContain("T1");
});

it("keeps the code while the list stays the same", () => {
  const tasks = [live("goal")];
  const first = buildSnapshot(tasks, today);
  expect(buildSnapshot(tasks, today, first)).toEqual(first);
  const codes = new Set(Array.from({ length: 6 }, () => buildSnapshot([{ ...tasks[0], updatedAt: "later" }], today, first).code));
  expect([...codes].some(code => code !== first.code)).toBe(true);
});

const draft: TextDraft = { words: "Call Ann", withTasks: true, step: "paste", prompt: "P", day: today, snapshot };

it("keeps the words and the step for seven days and only for that account", () => {
  saveDraft("Ann", draft);
  expect(loadDraft("ann")).toEqual(draft);
  expect(loadDraft("bob")).toBeNull();
  vi.setSystemTime(new Date("2027-01-11T11:59"));
  expect(loadDraft("ann")).toEqual(draft);
  vi.setSystemTime(new Date("2027-01-11T12:01"));
  expect(loadDraft("bob")).toBeNull();
  expect(Object.keys(localStorage)).toEqual([]);
  saveDraft("ann", draft);
  clearDraft("ann");
  expect(loadDraft("ann")).toBeNull();
});

it.each(["{", "null", "5", '{"words":5,"savedAt":9999999999999}', '{"words":"a","step":"x","savedAt":1798999999999}'])("ignores a broken saved text %s", text => {
  saveDraft("ann", draft);
  localStorage.setItem(Object.keys(localStorage)[0], text);
  expect(loadDraft("ann")).toBeNull();
});

it("does not fail when the browser storage is full", () => {
  const full = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("full"); });
  expect(() => saveDraft("ann", draft)).not.toThrow();
  full.mockRestore();
});

it("checks an edited task as strictly as a new one, and the editor less strictly", () => {
  const series = live("a", { type: "RECURRING", date: undefined, beginDate: today, startTime: "18:00:00", recurrence: { frequency: "DAILY", interval: 1, until: "2026-01-01" } });
  expect(listTaskProblems(series)).toEqual([]);
  expect(listTaskProblems(series, true)).toEqual(["time", "until"]);
  expect(listTaskProblems(live("a", { startTime: "18:00" }), true)).toEqual(["timeWithoutDay"]);
  expect(listTaskProblems(live(" "))).toEqual(["title"]);
  expect(listTaskProblems({ ...newOneTimeTask("", "A"), beginDate: "", endDate: "" })).toEqual(["beginDate", "endDate"]);
});

it("stops at answers and texts that are far too long, quickly", () => {
  const started = performance.now();
  const parse = (text: string) => parseAnswer(text, null, [], "2027-01-04");
  expect(parse("{".repeat(300_000))).toEqual({ error: "tooLong" });
  expect(parse("{".repeat(200_000))).toHaveProperty("error");
  expect(performance.now() - started).toBeLessThan(3000);
  const parsed = parse(JSON.stringify({ changes: [{ action: "add", title: "A", note: "字".repeat(10_001) },
    { action: "add", title: "B".repeat(501) }, { action: "add", title: "C", location: "x".repeat(501) }, { action: "add", title: "D", note: "字".repeat(10_000) },
    Object.fromEntries([["action", "add"], ["title", "E"], ...Array.from({ length: 50 }, (_, index) => ["x" + index, 1])])] }));
  if ("error" in parsed) throw new Error(parsed.error);
  expect(parsed.rows.map(row => row.problems.map(problem => problem.key.split(".").pop() + ":" + (problem.field ?? "")))).toEqual(
    [["tooLong:note"], ["tooLong:title"], ["tooLong:location"], [], ["unknownField:", "unknownField:", "unknownField:"]]);
});

it("survives values that are nested thousands of levels deep", () => {
  const deep = "[".repeat(95_000) + "]".repeat(95_000);
  const parsed = parseAnswer('{"changes":[' + deep + "]}", null, [], "2027-01-04");
  if (!("error" in parsed)) expect(parsed.rows.every(row => row.problems.length)).toBe(true);
});

it("needs a day when a repetition is set to end", () => {
  const task = { ...newOneTimeTask("2027-01-04", "Gym"), type: "RECURRING" as const, date: undefined, recurrence: { frequency: "DAILY" as const, interval: 1, until: "" } };
  expect(listTaskProblems(task, true)).toEqual(["until"]);
  expect(listTaskProblems(task)).toEqual([]);
});

it("removes old words of every account without opening the window", () => {
  const draft = { words: "x", withTasks: false, step: "write" as const, prompt: "", day: "2027-01-04", snapshot: null };
  saveDraft("ann", draft);
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(Date.now() + 8 * 864e5);
  saveDraft("bob", draft);
  clearExpiredDrafts();
  vi.useRealTimers();
  expect(Object.keys(localStorage).filter(key => key.includes("text_changes"))).toHaveLength(1);
});

it("reads braces and quotes inside texts", () => {
  expect(read([add({ title: 'Fix "}" and {', note: "a \\\\ } b" })]).rows[0].task).toMatchObject({ title: 'Fix "}" and {', description: "a \\\\ } b" });
});

it("prefers a name from the same answer to one from the list", () => {
  const { rows } = read([add({ ref: "T1", title: "New", section: "horizon" }), add({ title: "Step", parent: "T1" })], "a7f3", snapshot, [live("goal", { horizon: "DIRECTION" })]);
  expect(rows[1].task!.parentId).toBe(rows[0].task!.id);
});

it("blocks a whole chain below a task that is not added", () => {
  const { rows } = read([add({ title: "Last", parent: "B", section: "horizon" }), add({ ref: "B", title: "Middle", parent: "A", section: "horizon" }), add({ ref: "A", title: "First", section: "horizon" })]);
  rows[2].ticked = false;
  expect([...checkRows(rows, [], today).values()].map(row => row.included)).toEqual([false, false, false]);
});

it("names recent completions by local tick date, including ended series, without private details", () => {
  const gym = live("Gym", { type: "RECURRING", date: undefined, beginDate: "2026-12-01", recurrence: { frequency: "DAILY" },
    location: "Secret", description: "Secret", startTime: "03:21", occurrenceOverrides: {
      "2026-12-05": { completedAt: "2026-12-29T01:02" }, "2026-12-06": { completedAt: "2026-12-28T23:59" } } });
  const tasks = [gym, { ...gym, id: "Ended", title: "Ended", recurrence: { ...gym.recurrence!, until: "2026-12-20" } },
    live("Recent", { completedAt: today }), live("Old", { completedAt: "2026-12-28" }), { ...newOneTimeTask(today, "Class"), trackCompletion: false }];
  const snapshot = buildSnapshot(tasks, today);
  expect(snapshot.tasks.map(task => task.id)).toEqual(["Gym", tasks[4].id, "Ended", "Recent"]);
  const prompt = buildPrompt("Change", today, { snapshot, tasks });
  const records = prompt.split("\n").filter(line => line.startsWith('{"task"')).map(line => JSON.parse(line));
  expect(records).toMatchObject([{ task: "T1", finishedDays: ["2026-12-05"] }, { needsTicking: false },
    { task: "T3", finishedDays: ["2026-12-05"] }, { task: "T4", finishedOn: today }]);
  for (const word of ["Secret", "03:21", "2026-12-06", "Old"]) expect(prompt).not.toContain(word);
  for (const action of ["editDay", "skipDay", "finish", "reopen", "delete", "addNote"]) {
    expect(prompt).toContain(action);
    expect(buildPrompt("Change", today)).not.toContain('"' + action + '"');
  }
});

it("keeps the answer and source independently and ignores malformed optional draft fields", () => {
  for (const answer of ["result", 7]) for (const source of ["claude", "other"]) {
    saveDraft("ann", { ...draft, answer, source } as TextDraft);
    expect(loadDraft("ann")).toEqual({ ...draft, answer: answer === 7 ? undefined : answer, source: source === "claude" ? source : undefined });
  }
});

it.each([false, true])("keeps the complete Ask Claude prompt unchanged (tasks %s)", async withTasks => {
  const list = withTasks ? { snapshot, tasks: [live("goal", { title: "Book" })] } : undefined;
  await expect(buildPrompt("Study", today, list)).toMatchFileSnapshot(
    withTasks ? "./fixtures/ask-claude-with-tasks.txt" : "./fixtures/ask-claude.txt");
});

it("keeps the complete prompt to copy", async () => {
  await expect(buildPrompt("Study", today, undefined, "copy")).toMatchFileSnapshot("./fixtures/copy-prompt.txt");
});
