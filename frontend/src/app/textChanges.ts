import type { RepeatFrequency, Task, TaskHorizon } from "../types";
import type { ListSnapshot } from "./changePrompt";
import { isYmd } from "./date";
import { toPlainText } from "./noteMarkup";
import { listParents } from "./plan";
import { isTime, listTaskProblems, taskProblemText } from "./taskRules";
import { getTaskOccurrence, isRecurringTask, MAX_REPEAT_INTERVAL, newOneTimeTask, normalizeTask } from "./tasks";

export const MAX_CHANGES = 100;
const MAX_ANSWER = 200_000;
const MAX_STARTS = 1000;
const MAX_LENGTH: Record<string, number> = { title: 500, location: 500, note: 10_000 };
const EXAMPLE_TITLE = "…";

export type Problem = { key: string; field?: string; value?: string };
export type ChangeRow = { key: string; label: string; task?: Task; problems: Problem[]; ticked: boolean };
export type RowCheck = { problems: Problem[]; duplicate: boolean; included: boolean };
export type AnswerError = "notJson" | "cutOff" | "empty" | "tooMany" | "tooLong" | "ownPrompt";
export type ParsedAnswer = { rows: ChangeRow[]; otherList: boolean } | { error: AnswerError };

type Fields = Record<string, unknown>;

const FREQUENCIES: Record<string, RepeatFrequency> = { day: "DAILY", week: "WEEKLY", month: "MONTHLY", year: "YEARLY" };
const SECTIONS: Record<string, TaskHorizon> = { next: "NEXT", horizon: "HORIZON", direction: "DIRECTION" };
const ADD_FIELDS = ["action", "ref", "title", "date", "endDate", "startTime", "endTime", "location", "note", "priority",
  "deadline", "needsTicking", "repeat", "parent", "section"];
const REPEAT_FIELDS = ["every", "interval", "weekdays", "monthDays", "until"];

function isObject(value: unknown): value is Fields {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function isWhole(value: unknown, from: number, to: number): value is number {
  return Number.isInteger(value) && (value as number) >= from && (value as number) <= to;
}
function shorten(value: unknown, length: number) {
  let text = "…";
  try {
    text = typeof value === "string" ? value : JSON.stringify(value);
  } catch {
    return text;
  }
  return text.length > length ? text.slice(0, length) + "…" : text;
}
function problem(key: string, field?: string, value?: unknown): Problem {
  return { key: "textChanges.problem." + key, field, value: value === undefined ? undefined : shorten(value, 60) };
}
function listUnknown(value: Fields, known: string[]) {
  return Object.keys(value).filter(name => !known.includes(name)).slice(0, 3).map(name => problem("unknownField", undefined, name));
}

function findEnd(text: string, start: number) {
  let depth = 0, quoted = false;
  for (let i = start; i < text.length; i++) {
    const sign = text[i];
    if (quoted) {
      if (sign === "\\") i++;
      else if (sign === '"') quoted = false;
    } else if (sign === '"') quoted = true;
    else if (sign === "{") depth++;
    else if (sign === "}" && --depth === 0) return i + 1;
  }
  return -1;
}

// INPUT: the pasted answer of an AI
// OUTPUT: the last complete object with a list of changes, or why there is none
// EFFECT: none; text around the object is ignored
function findAnswer(text: string): { list?: unknown; changes: unknown[] } | "notJson" | "cutOff" {
  let found: { list?: unknown; changes: unknown[] } | undefined;
  let cut = false, starts = 0;
  for (let i = text.indexOf("{"); i >= 0 && starts++ < MAX_STARTS; i = text.indexOf("{", i)) {
    const end = findEnd(text, i);
    if (end < 0) cut ||= /"changes"\s*:/.test(text.slice(i));
    else {
      try {
        const value = JSON.parse(text.slice(i, end));
        if (Array.isArray(value.changes)) {
          found = value;
          cut = false;
          i = end;
          continue;
        }
      } catch { cut ||= false; }
    }
    i++;
  }
  return cut ? "cutOff" : found ?? "notJson";
}

function readRepeat(value: unknown, problems: Problem[]): Task["recurrence"] | undefined {
  if (!isObject(value) || typeof value.every !== "string" || !Object.hasOwn(FREQUENCIES, value.every)) {
    problems.push(problem("value", "repeat", value));
    return;
  }
  const frequency = FREQUENCIES[value.every];
  problems.push(...listUnknown(value, REPEAT_FIELDS));
  const days = (name: "weekdays" | "monthDays", wanted: RepeatFrequency, last: number) => {
    const list = value[name];
    if (list == null) return;
    if (frequency === wanted && Array.isArray(list) && list.length && list.every(day => isWhole(day, 1, last))) return [...new Set(list)].sort((a, b) => a - b);
    problems.push(problem("value", name, list));
  };
  const interval = value.interval ?? 1;
  if (!isWhole(interval, 1, MAX_REPEAT_INTERVAL)) problems.push(problem("value", "interval", interval));
  const until = value.until || null;
  if (until !== null && (typeof until !== "string" || !isYmd(until))) problems.push(problem("value", "until", until));
  return {
    frequency, interval: isWhole(interval, 1, MAX_REPEAT_INTERVAL) ? interval : 1,
    weekdays: days("weekdays", "WEEKLY", 7), monthDays: days("monthDays", "MONTHLY", 31),
    until: typeof until === "string" && isYmd(until) ? until : null,
  };
}

function readAdd(change: Fields): { task: Task; problems: Problem[] } {
  const problems = listUnknown(change, ADD_FIELDS);
  const given = (name: string) => change[name] != null && change[name] !== "";
  const read = (name: string, fits: (value: string) => boolean = () => true) => {
    if (!given(name)) return "";
    const value = change[name];
    const tooLong = typeof value === "string" && value.length > (MAX_LENGTH[name] ?? Infinity);
    if (typeof value === "string" && !tooLong && fits(value.trim())) return value.trim();
    problems.push(tooLong ? problem("tooLong", name) : problem("value", name, value));
    return "";
  };
  const title = read("title").replace(/\s+/g, " ");
  const date = read("date", isYmd);
  const endDate = read("endDate", isYmd);
  const deadline = read("deadline", isYmd);
  const startTime = read("startTime", isTime);
  const endTime = read("endTime", isTime);
  const section = read("section", value => Object.hasOwn(SECTIONS, value));
  const location = read("location");
  const description = read("note");
  if (given("priority") && !isWhole(change.priority, 1, 5)) problems.push(problem("value", "priority", change.priority));
  if (given("needsTicking") && typeof change.needsTicking !== "boolean") problems.push(problem("value", "needsTicking", change.needsTicking));
  const recurrence = given("repeat") ? readRepeat(change.repeat, problems) : undefined;
  if (!given("date")) {
    for (const name of ["startTime", "endTime", "endDate", "repeat"]) if (given(name)) problems.push(problem("needsDay", name));
    if (change.needsTicking === false && !given("repeat")) problems.push(problem("needsDay", "needsTicking"));
  }
  if (given("repeat")) {
    if (endDate && endDate !== date) problems.push(problem("notWithRepeat", "endDate"));
    for (const name of ["deadline", "parent", "section"]) if (given(name)) problems.push(problem("notWithRepeat", name));
  } else if (given("section") && (given("date") || given("deadline"))) problems.push(problem("sectionWithDay"));

  const task: Task = {
    ...newOneTimeTask(date || null, title), location, description, startTime, endTime,
    emergency: isWhole(change.priority, 1, 5) ? change.priority : 5,
  };
  const needsTicking = typeof change.needsTicking === "boolean" ? change.needsTicking : !recurrence;
  if (recurrence) {
    Object.assign(task, { type: "RECURRING", date: undefined, endDate: undefined, horizon: null, trackCompletion: needsTicking, recurrence });
  } else {
    task.deadline = deadline || null;
    task.trackCompletion = !date || needsTicking;
    if (date && endDate) task.endDate = endDate;
    if (!date && section) task.horizon = SECTIONS[section];
  }
  return { task, problems };
}

// INPUT: the pasted answer, what was copied for it, the current tasks and today
// OUTPUT: one row for each change with the reasons why it cannot be used, or why the whole answer is refused
// EFFECT: none; a task is only made for rows that can be corrected in the editor
export function parseAnswer(text: string, snapshot: ListSnapshot | null, tasks: Task[], today: string): ParsedAnswer {
  if (text.length > MAX_ANSWER) return { error: "tooLong" };
  const answer = findAnswer(text);
  if (typeof answer === "string") return { error: answer };
  const { changes, list } = answer;
  if (!changes.length) return { error: "empty" };
  if (changes.length > MAX_CHANGES) return { error: "tooMany" };
  if (changes.every(change => isObject(change) && change.title === EXAMPLE_TITLE)) return { error: "ownPrompt" };
  const sameList = !!snapshot && list === snapshot.code;
  const rows = changes.map((change, index): ChangeRow => {
    const key = String(index);
    if (isObject(change) && change.action === "add") {
      const { task, problems } = readAdd(change);
      return { key, label: task.title, task, problems, ticked: true };
    }
    return { key, label: shorten(change, 120), ticked: false,
      problems: [problem("unknownAction", undefined, isObject(change) ? change.action ?? "–" : "–")] };
  });

  const refs = new Map<string, Task | null>();
  changes.forEach((change, index) => {
    const { task } = rows[index];
    if (!task || !isObject(change) || typeof change.ref !== "string" || !change.ref) return;
    refs.set(change.ref, refs.has(change.ref) ? null : task);
  });
  changes.forEach((change, index) => {
    const { task, problems } = rows[index];
    if (!task || !isObject(change) || change.parent == null || change.parent === "" || isRecurringTask(task)) return;
    const name = typeof change.parent === "string" ? change.parent.trim() : "";
    const listed = /^T(\d+)$/.exec(name);
    if (refs.has(name)) task.parentId = refs.get(name)?.id ?? null;
    else if (listed && sameList) task.parentId = snapshot.tasks[Number(listed[1]) - 1]?.id ?? null;
    if (!task.parentId) problems.push(problem(listed && !sameList && !refs.has(name) ? "parentOtherList" : "parentMissing"));
  });

  const checks = checkRows(rows, tasks, today);
  for (const row of rows) if (checks.get(row.key)!.duplicate) row.ticked = false;
  return { rows, otherList: !sameList && (!!snapshot || list != null) };
}

const plainTitle = (task: Task) => toPlainText(task.title).replace(/\s+/g, " ").trim().toLowerCase();

function looksSame(old: Task, added: Task) {
  if (!isRecurringTask(old)) return !isRecurringTask(added) && (old.date ?? old.deadline ?? "") === (added.date ?? added.deadline ?? "");
  if (!isRecurringTask(added)) return !!added.date && !!getTaskOccurrence(old, added.date);
  const until = old.recurrence?.until;
  return (old.startTime || "") === (added.startTime || "") && (!until || until >= (added.beginDate ?? ""));
}

// INPUT: the rows of an answer, the current tasks and today
// OUTPUT: for each row the reasons why it cannot be used, whether the task may already exist, and whether Confirm adds it
// EFFECT: none; a step only counts while its bigger task exists or is added too
export function checkRows(rows: ChangeRow[], tasks: Task[], today: string): Map<string, RowCheck> {
  const own = new Map(rows.map(row => [row.key, row.problems.length || !row.task ? row.problems :
    listTaskProblems(row.task, true).map((name): Problem => ({ key: taskProblemText[name] }))]));
  const linkProblems = new Map<string, Problem>();
  let chosen = rows.filter(row => row.ticked && row.task && !own.get(row.key)!.length);

  if (rows.some(row => row.task?.parentId)) {
    const rowOf = new Map(rows.flatMap(row => row.task ? [[row.task.id, row] as const] : []));
    const liveById = new Map(tasks.map(task => [task.id, task]));
    for (let settled = false; !settled;) {
      const all = [...tasks, ...chosen.map(row => row.task!)];
      const allowed = new Set(listParents(all, today).map(task => task.id));
      const parentOf = new Map(all.map(task => [task.id, task.parentId]));
      const included = new Set(chosen.map(row => row.key));
      const supportsItself = ({ id, parentId }: Task) => {
        const seen = new Set<string>();
        for (let next = parentId; next && !seen.has(next); next = parentOf.get(next)) {
          if (next === id) return true;
          seen.add(next);
        }
        return false;
      };
      const broken = rows.filter(row => {
        const task = row.task;
        if (!task?.parentId || own.get(row.key)!.length || linkProblems.has(row.key)) return false;
        const parent = rowOf.get(task.parentId);
        const title = toPlainText((parent?.task ?? liveById.get(task.parentId))?.title ?? "");
        const reason = supportsItself(task) ? "circle"
          : !parent && !liveById.has(task.parentId) ? "parentMissing"
          : parent && !included.has(parent.key) ? "parentNotIncluded"
          : !allowed.has(task.parentId) ? "parentCannot" : undefined;
        if (!reason) return false;
        linkProblems.set(row.key, problem(reason, undefined, title || undefined));
        return true;
      });
      settled = !broken.length;
      chosen = chosen.filter(row => !linkProblems.has(row.key));
    }
  }

  const known = new Map<string, Task[]>();
  const remember = (task: Task) => {
    const title = plainTitle(task);
    known.set(title, [...known.get(title) ?? [], task]);
  };
  for (const task of tasks) if (!task.completedAt && !task.done) remember(task);
  const included = new Set(chosen.map(row => row.key));
  return new Map(rows.map(row => {
    const problems = [...own.get(row.key)!, ...(linkProblems.has(row.key) ? [linkProblems.get(row.key)!] : [])];
    const duplicate = !!row.task && !own.get(row.key)!.length && !!known.get(plainTitle(row.task))?.some(old => looksSame(old, row.task!));
    if (row.task && !own.get(row.key)!.length) remember(row.task);
    return [row.key, { problems, duplicate, included: included.has(row.key) }];
  }));
}

// INPUT: the current tasks, the reviewed rows and today
// OUTPUT: the new task list
// EFFECT: none; every row is checked again, and the order of the answer is kept
export function applyChanges(tasks: Task[], rows: ChangeRow[], today: string, now = Date.now()): Task[] {
  const checks = checkRows(rows, tasks, today);
  const added = rows.filter(row => checks.get(row.key)!.included);
  if (!added.length) return tasks;
  return [...tasks, ...added.map((row, index) => normalizeTask({ ...row.task!,
    createdAt: new Date(now - added.length + index).toISOString(), updatedAt: new Date(now).toISOString() }))];
}
