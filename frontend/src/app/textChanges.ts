import { NO_NOTIFICATION } from "./startNotices";
import { hasTime, nextRepeatStart, shownTask, storedTask, timeHere } from "./timeZones";
import dayjs from "dayjs";
import type { RepeatFrequency, Task, TaskHorizon } from "../types";
import type { ListSnapshot } from "./changePrompt";
import { isYmd } from "./date";
import { toPlainText } from "./noteMarkup";
import { conflicts, dayFields, preview, type Action, type Edit } from "./taskEdits";
import { listParents } from "./plan";
import { isTime, listTaskProblems, taskProblemText } from "./taskRules";
import { isRecurringTask, isScheduleOnly, MAX_REPEAT_INTERVAL, newOneTimeTask, normalizeTask, shownRepetitions } from "./tasks";

export const MAX_CHANGES = 100;
const MAX_ANSWER = 200_000;
const MAX_STARTS = 1000;
const MAX_LENGTH: Record<string, number> = { title: 500, location: 500, note: 10_000 };
const EXAMPLE_TITLE = "…";

export type Problem = { key: string; field?: string; value?: string };
export type ChangeRow = { accepted?: string; change?: Edit; key: string; label: string; task?: Task; problems: Problem[]; ticked: boolean;
  correction?: { note?: string; location?: string; proposal: Edit } };
export type RowCheck = { changed?: boolean; version?: string; result?: Task; before?: Task; after?: Task; problems: Problem[]; duplicate: boolean; included: boolean };
export type AnswerError = "notJson" | "cutOff" | "empty" | "tooMany" | "tooLong" | "ownPrompt";
export type ParsedAnswer = { rows: ChangeRow[]; noList: boolean; otherList: boolean } | { error: AnswerError };

type Fields = Record<string, unknown>;

const FREQUENCIES: Record<string, RepeatFrequency> = { day: "DAILY", week: "WEEKLY", month: "MONTHLY", year: "YEARLY" };
const SECTIONS: Record<string, TaskHorizon> = { next: "NEXT", horizon: "HORIZON", direction: "DIRECTION" };
const ADD_FIELDS = ["action", "ref", "title", "date", "endDate", "startTime", "endTime", "location", "note", "priority",
  "deadline", "deadlineNotice", "needsTicking", "repeat", "parent", "section", "travel", "notify"];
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
  const until = value.until === "" ? null : value.until ?? null;
  if (until !== null && (typeof until !== "string" || !isYmd(until))) problems.push(problem("value", "until", until));
  return {
    frequency, interval: isWhole(interval, 1, MAX_REPEAT_INTERVAL) ? interval : 1,
    weekdays: days("weekdays", "WEEKLY", 7), monthDays: days("monthDays", "MONTHLY", 31),
    until: typeof until === "string" && isYmd(until) ? until : null,
  };
}

function singleLine(text: string) {
  return text.replace(/[\u200B\u200E\u200F\u202A-\u202E\u2060\u2066-\u2069\uFEFF]/gu, "")
    .replace(/\s/g, " ").replace(/\p{Cc}/gu, "").replace(/ +/g, " ").trim();
}
function readFields(change: Fields, problems: Problem[]) {
  const given = (name: string) => change[name] != null && change[name] !== "";
  const read = (name: string, fits: (value: string) => boolean = () => true) => {
    if (!given(name)) return "";
    const raw = change[name];
    const value = typeof raw === "string" && (name === "title" || name === "location") ? singleLine(raw) : raw;
    const tooLong = typeof value === "string" && value.length > (MAX_LENGTH[name] ?? Infinity);
    if (typeof value === "string" && !tooLong && fits(value.trim())) return value.trim();
    problems.push(tooLong ? problem("tooLong", name) : problem("value", name, value));
    return "";
  };
  const name = read("title");
  const title = name.replace(/[\u200C\u200D]/gu, "").trim() ? name : "";
  const date = read("date", isYmd);
  const endDate = read("endDate", isYmd);
  const deadline = read("deadline", isYmd);
  const startTime = read("startTime", isTime);
  const endTime = read("endTime", isTime);
  const section = read("section", value => Object.hasOwn(SECTIONS, value));
  const choice = change.deadlineNotice;
  const deadlineNotice: Task["deadlineNotice"] = choice === "none" ? -1 : choice === 3 || choice === 7 ? choice : null;
  if (choice != null && choice !== 1 && deadlineNotice === null) problems.push(problem("value", "deadlineNotice", choice));
  const notify = change.notify === "none" ? NO_NOTIFICATION : isWhole(change.notify, 0, 1440) ? change.notify : null;
  if (change.notify != null && notify === null) problems.push(problem("value", "notify", change.notify));
  const travel = read("travel", value => value === "follow" || value === "keep") as "" | "follow" | "keep";
  const location = read("location");
  const description = read("note");
  if (given("priority") && !isWhole(change.priority, 1, 5)) problems.push(problem("value", "priority", change.priority));
  if (given("needsTicking") && typeof change.needsTicking !== "boolean") problems.push(problem("value", "needsTicking", change.needsTicking));
  const beforeRepeat = problems.length;
  const recurrence = given("repeat") ? readRepeat(change.repeat, problems) : undefined;
  return { validRepeat: problems.length === beforeRepeat, given, title, date, endDate, deadline, deadlineNotice, startTime, endTime, section, travel, notify, location, description, recurrence };
}

function readAdd(change: Fields): { task: Task; problems: Problem[] } {
  const problems = listUnknown(change, ADD_FIELDS);
  const { given, title, date, endDate, deadline, deadlineNotice, startTime, endTime, section, travel, notify, location, description, recurrence } = readFields(change, problems);
  if (!given("date")) {
    for (const name of ["startTime", "endTime", "endDate", "repeat"]) if (given(name)) problems.push(problem("needsDay", name));
    if (change.needsTicking === false && !given("repeat")) problems.push(problem("needsDay", "needsTicking"));
  }
  if (given("deadlineNotice") && (given("repeat") || !deadline)) problems.push(problem(given("repeat") ? "notWithRepeat" : "needsDeadline", "deadlineNotice"));
  if (change.notify === null) problems.push(problem("value", "notify", null));
  if (notify != null && !startTime) problems.push(problem("needsTime", "notify"));
  if (travel && !startTime) problems.push(problem("needsTime", "travel"));
  if (given("repeat")) {
    if (endDate && endDate !== date) problems.push(problem("notWithRepeat", "endDate"));
    for (const name of ["deadline", "parent", "section"]) if (given(name)) problems.push(problem("notWithRepeat", name));
  } else if (given("section") && (given("date") || given("deadline"))) problems.push(problem("sectionWithDay"));

  const task: Task = {
    ...newOneTimeTask(date || null, title), location, description, startTime, endTime,
    emergency: isWhole(change.priority, 1, 5) ? change.priority : 5,
    notifyBefore: notify,
    timeMode: recurrence || travel === "keep" ? travel || null : null,
  };
  const needsTicking = typeof change.needsTicking === "boolean" ? change.needsTicking : !recurrence;
  if (recurrence) {
    Object.assign(task, { type: "RECURRING", date: undefined, endDate: undefined, horizon: null, trackCompletion: needsTicking, recurrence });
  } else {
    task.deadlineNotice = deadlineNotice;
    task.deadline = deadline || null;
    task.trackCompletion = !date || needsTicking;
    if (date && endDate) task.endDate = endDate;
    if (!date && section) task.horizon = SECTIONS[section];
  }
  return { task, problems };
}

function isAction(value: unknown): value is Action {
  return ["edit", "editDay", "skipDay", "finish", "reopen", "delete"].some(action => action === value);
}

// INPUT: a repeating task, a day here and what the answer does with it
// OUTPUT: the day that this repetition has in the zone of the task
// EFFECT: none; of two repetitions on one day here, it takes the one that can still be finished or reopened
function findOriginalDay(task: Task, day: string, action: Action) {
  const items = [...shownRepetitions(normalizeTask(task), day)];
  const fits = (action === "finish" || action === "reopen") && items.find(item => !item.completedAt === (action === "finish"));
  return (fits || items[0])?.originalDay;
}

function readExisting(key: string, change: Fields, action: Action, snapshot: ListSnapshot, tasks: Map<string, Task>): ChangeRow {
  const name = typeof change.task === "string" ? change.task : "";
  const target = /^T[1-9]\d*$/.test(name) && snapshot.tasks[Number(name.slice(1)) - 1];
  if (!target) return { key, label: name, problems: [problem("unknownTask")], ticked: false };
  const raw = isObject(change.set) ? change.set : {};
  const editing = action === "edit" || action === "editDay";
  const hasDay = action !== "edit" && action !== "delete";
  const problems = listUnknown(change, ["action", "task", ...(editing ? ["set", "addNote"] : []), ...(hasDay ? ["day"] : [])]);
  const given = typeof change.day === "string" && isYmd(change.day) ? change.day : undefined;
  const task = tasks.get(target.id);
  const original = given && hasDay && task && isRecurringTask(task) ? findOriginalDay(task, given, action) : given;
  const day = original ?? given;
  if (hasDay && change.day != null && !original) problems.push(problem("invalidDay"));
  const reset = Object.keys(raw).filter(field => raw[field] === null);
  if (change.set != null && !isObject(change.set)) problems.push(problem("badSet"));
  problems.push(...listUnknown(raw, action === "editDay" ? Object.keys(dayFields) : ADD_FIELDS.slice(2)));
  const fields = readFields(raw, problems);
  if ("needsTicking" in raw && !fields.given("needsTicking")) problems.push(problem("value", "needsTicking", raw.needsTicking));
  const parsed = { deadlineNotice: fields.deadlineNotice, notify: fields.notify, title: fields.title, startTime: fields.startTime, endTime: fields.endTime, location: fields.location,
    date: fields.date || null, deadline: fields.deadline || null, endDate: fields.endDate || null,
    section: SECTIONS[fields.section] ?? null, note: fields.description, priority: isWhole(raw.priority, 1, 5) ? raw.priority : 5,
    parent: null, repeat: fields.recurrence ?? null, needsTicking: raw.needsTicking === true, travel: fields.travel || null };
  const set: Edit["set"] = Object.fromEntries(Object.entries(parsed).filter(([field]) => Object.hasOwn(raw, field)
    && !problems.some(issue => issue.field === field) && (field !== "repeat" || fields.validRepeat)));
  const addNote = typeof change.addNote === "string" ? change.addNote.trim() : "";
  if (change.addNote != null && typeof change.addNote !== "string") problems.push(problem("value", "note", change.addNote));
  if (fields.given("parent")) {
    if (typeof raw.parent === "string") set.parent = raw.parent;
    else { delete set.parent; problems.push(problem("parentMissing")); }
  }
  return { key, label: name, problems, ticked: true,
    change: { action, day, reset, id: target.id, updatedAt: target.updatedAt, set, addNote } };
}

// INPUT: the pasted answer, what was copied for it, the current tasks and today
// OUTPUT: one row for each change with the reasons why it cannot be used, or why the whole answer is refused
// EFFECT: none; a task is only made for rows that can be corrected in the editor
export function parseAnswer(text: string, snapshot: ListSnapshot | null, tasks: Task[], today: string): ParsedAnswer {
  if (text.length > MAX_ANSWER) return { error: "tooLong" };
  const answer = findAnswer(text);
  if (typeof answer === "string") return { error: answer };
  const { changes: input, list } = answer;
  const sameList = !!snapshot && list === snapshot.code;
  const changes = sameList ? input : input.filter(item => !isObject(item) || !isAction(item.action));
  if (!input.length) return { error: "empty" };
  if (input.length > MAX_CHANGES) return { error: "tooMany" };
  if (input.every(change => isObject(change) && change.title === EXAMPLE_TITLE)) return { error: "ownPrompt" };
  const live = new Map(tasks.map(task => [task.id, task]));
  const rows = changes.map((change, index): ChangeRow => {
    const key = String(index);
    if (isObject(change) && change.action === "add") {
      const { task, problems } = readAdd(change);
      return { key, label: task.title, task, problems, ticked: true };
    }
    if (isObject(change) && isAction(change.action) && sameList) return readExisting(key, change, change.action, snapshot, live);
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
    const { task, problems, change: edit } = rows[index];
    const parent = edit ? edit.set.parent : isObject(change) ? change.parent : null;
    if (parent == null || parent === "" || (task && isRecurringTask(task)) || (!task && !edit)) return;
    const name = typeof parent === "string" ? parent.trim() : "";
    const listed = /^T([1-9]\d*)$/.exec(name);
    const id = refs.has(name) ? refs.get(name)?.id : listed && sameList ? snapshot.tasks[Number(listed[1]) - 1]?.id : null;
    if (task) task.parentId = id ?? null;
    if (edit && id) edit.set.parent = id;
    else if (edit) delete edit.set.parent;
    if (!id) problems.push(problem(listed && !sameList && !refs.has(name) ? "parentOtherList" : "parentMissing"));
  });

  const checks = checkRows(rows, tasks, today);
  for (const row of rows) if (checks.get(row.key)!.duplicate || checks.get(row.key)!.changed) row.ticked = false;
  return { rows, noList: list == null && changes.length !== input.length, otherList: !sameList && list != null };
}

const plainTitle = (task: Task) => singleLine(toPlainText(task.title).replace(/[\u200C\u200D]/gu, "")).toLowerCase();

function looksSame(old: Task, added: Task) {
  if (!isRecurringTask(old)) return !isRecurringTask(added) && (old.date ?? old.deadline ?? "") === (added.date ?? added.deadline ?? "");
  if (!isRecurringTask(added)) return !!added.date && [...shownRepetitions(normalizeTask(old), added.date)].some(item => !item.completedAt || isScheduleOnly(old));
  const until = old.recurrence?.until;
  return (timeHere(nextRepeatStart(normalizeTask({ ...old, occurrenceOverrides: undefined })))?.time ?? (old.startTime || "")) === (added.startTime || "") && (!until || until >= (added.beginDate ?? ""));
}

// INPUT: the rows of an answer, the current tasks and today
// OUTPUT: for each row the reasons why it cannot be used, whether the task may already exist, and whether Confirm adds it
// EFFECT: none; a step only counts while its bigger task exists or is added too
export function checkRows(rows: ChangeRow[], tasks: Task[], today: string, complete = true, now = Date.now()): Map<string, RowCheck> {
  rows = startsFirst(rows);
  const live = new Map(tasks.map(task => [task.id, task]));
  const cutoff = dayjs(today).subtract(30, "day").format("YYYY-MM-DD");
  const expires = (task: Task) => task.type === "ONCE" && task.trackCompletion === false && !task.completedAt
    && !!task.beginDate && (task.endDate || task.beginDate) < cutoff;
  const stamp = new Date(now).toISOString();
  const additions = new Map(rows.flatMap(row => row.task ? [[row.task.id, row.task] as const] : []));
  const changed = (row: ChangeRow) => !!row.change && live.has(row.change.id)
    && live.get(row.change.id)!.updatedAt !== (row.accepted ?? row.change.updatedAt);
  const deleting = new Set(rows.flatMap(row => row.change?.action === "delete" && row.ticked && !row.problems.length && !changed(row)
    ? [row.change.id] : []));
  const counts = new Map<string, number>();
  for (const row of rows) {
    const id = row.task?.id ?? row.change?.id;
    if (id) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  const idOf = (row: ChangeRow) => row.task?.id ?? row.change!.id;
  const parentOf = (row: ChangeRow) => row.task?.parentId ?? row.change?.set.parent;
  const eligible = new WeakMap<Task, boolean>();
  function canTakeSteps(task: Task) {
    if (!eligible.has(task)) eligible.set(task, !isRecurringTask(task) && listParents([task], today).length > 0);
    return eligible.get(task);
  }
  const series = new Map<string, Task>();
  const whole = new Map<string, Edit[]>();
  for (const row of rows) {
    const { change } = row;
    if (change?.action !== "edit" || "date" in change.set || "repeat" in change.set || !row.ticked || row.problems.length || changed(row)) continue;
    const task = series.get(change.id) ?? live.get(change.id);
    const previous = whole.get(change.id) ?? [];
    if (!task || !isRecurringTask(task) || previous.some(first => conflicts(first, change, true))) continue;
    const problems: Problem[] = [];
    const view = preview(task, change, stamp, problems);
    if (problems.length) continue;
    series.set(change.id, view.result!);
    whole.set(change.id, [...previous, change]);
  }
  const links = new Map<string, Problem>();
  const checks = new Map<string, RowCheck>();
  let current: Map<string, Task>;
  let retry: boolean;
  do {
    retry = false;
    current = new Map(live);
    const used = new Map<string, Edit[]>();
    for (const row of rows) {
      const { key, change, task } = row;
      const problems = links.has(key) ? [links.get(key)!] : [...row.problems];
      if (!change) {
        if (task && !problems.length) for (const name of listTaskProblems(task, true)) problems.push({ key: taskProblemText[name] });
        if (task && expires(task)) problems.push(problem("expiredEvent"));
        const included = !!task && row.ticked && !problems.length;
        if (included) current.set(task.id, task);
        checks.set(key, { included, problems, duplicate: false });
        continue;
      }
      const { id } = change;
      const source = current.get(id) ?? live.get(id);
      const previous = used.get(id) ?? [];
      if (!source) problems.push(problem(complete ? "gone" : "notLoaded"));
      else if (change.action !== "delete" && deleting.has(id)) problems.push(problem("deleting"));
      else if (previous.length) {
        const recurring = isRecurringTask(source) || isRecurringTask(live.get(id)!);
        if (previous.some(first => conflicts(first, change, recurring))) problems.push(problem("conflict"));
      }
      const final = change.action === "editDay" && series.get(id);
      const view = source && preview(final ? { ...final, occurrenceOverrides: source.occurrenceOverrides } : source, change, stamp, problems);
      if (change.action === "edit" && view?.after && !row.problems.some(issue => issue.field === "date") && expires(view.after) && !expires(view.before)) problems.push(problem("expiredEvent"));
      const stale = changed(row);
      const included = row.ticked && !stale && !problems.length;
      if (included && view) {
        used.set(id, [...previous, change]);
        if (view.result && final) view.result = { ...source, timeZone: hasTime(source) ? source.timeZone : view.result.timeZone, updatedAt: stamp, occurrenceOverrides: view.result.occurrenceOverrides };
        if (view.result) current.set(id, view.result);
        else current.delete(id);
      }
      checks.set(key, { ...view, version: live.get(id)?.updatedAt, changed: stale, included, problems, duplicate: false });
    }

    const pending = rows.filter(row => parentOf(row) && !checks.get(row.key)!.problems.length);
    const visited = new Set<string>();
    const ordered: ChangeRow[] = [];
    const byTarget = new Map<string, ChangeRow[]>();
    for (const row of pending) {
      const id = idOf(row);
      byTarget.set(id, [...(byTarget.get(id) ?? []), row]);
    }
    function visit(row: ChangeRow) {
      if (visited.has(row.key)) return;
      visited.add(row.key);
      const parent = parentOf(row);
      if (parent) for (const upstream of byTarget.get(parent) ?? []) visit(upstream);
      ordered.push(row);
    }
    pending.forEach(visit);
    const cannotTakeSteps = (task?: Task) => !!task && !canTakeSteps(task);
    for (const row of ordered) {
      const id = idOf(row);
      const seen = new Set<string>();
      let next = parentOf(row);
      while (next && !seen.has(next)) {
        if (next === id) {
          const refused = pending.filter(other => (other === row || (seen.has(idOf(other)) && checks.get(other.key)!.included))
            && cannotTakeSteps(current.get(parentOf(other)!)));
          const first = refused.find(other => cannotTakeSteps(live.get(parentOf(other)!))) ?? refused.at(-1);
          if (first) links.set(first.key, problem("parentCannot", undefined, toPlainText(current.get(parentOf(first)!)!.title)));
          else links.set(row.key, problem("circle"));
          retry = true;
          break;
        }
        seen.add(next);
        next = current.get(next)?.parentId;
      }
    }
    if (retry) continue;

    for (const row of ordered) {
      const parent = parentOf(row)!;
      const id = idOf(row);
      const check = checks.get(row.key)!;
      let reason: string | undefined;
      const target = current.get(parent);
      if (target) {
        if (!canTakeSteps(target)) reason = "parentCannot";
      } else if (additions.has(parent)) reason = "parentNotIncluded";
      else reason = !complete && !live.has(parent) ? "parentNotLoaded" : "parentMissing";
      if (!reason) continue;
      const title = (current.get(parent) ?? additions.get(parent))?.title;
      const issue = problem(reason, undefined, title && toPlainText(title));
      links.set(row.key, issue);
      if (check.included && counts.get(id) !== 1) {
        retry = true;
        break;
      }
      if (check.included) {
        retry = true;
        const original = live.get(id);
        if (original) current.set(id, original);
        else current.delete(id);
      }
      checks.set(row.key, { ...check, included: false, problems: [issue] });
    }
  } while (retry);

  if (!additions.size) return checks;
  const known = new Map<string, Task[]>();
  function remember(task: Task) {
    const title = plainTitle(task);
    if (!known.has(title)) known.set(title, []);
    known.get(title)!.push(task);
  }
  for (const task of current.values()) if (!additions.has(task.id) && !task.completedAt && !task.done) remember(shownTask(task));
  for (const { task, key } of rows) {
    const check = checks.get(key)!;
    if (!task || check.problems.length) continue;
    check.duplicate = !!known.get(plainTitle(task))?.some(old => looksSame(old, task));
    remember(task);
  }
  return checks;
}

function startsFirst(rows: ChangeRow[]) {
  const starts = new Set(rows.flatMap(({ change }) => change && "startTime" in change.set ? [change.id] : []));
  const later = ({ change }: ChangeRow) => Number(!!change && starts.has(change.id) && "notify" in change.set && !("startTime" in change.set));
  return starts.size ? [...rows].sort((a, b) => later(a) - later(b)) : rows;
}

export function reviewedTasks(tasks: Task[], rows: ChangeRow[], checks: Map<string, RowCheck>) {
  const result = new Map(tasks.map(task => [task.id, task]));
  for (const row of startsFirst(rows)) {
    const check = checks.get(row.key)!;
    if (!check.included) continue;
    const task = row.task ?? check.result;
    if (task) result.set(task.id, task);
    else if (row.change) result.delete(row.change.id);
  }
  return result;
}

// INPUT: the current tasks, the reviewed rows and today
// OUTPUT: the new task list
// EFFECT: none; every row is checked again, and the order of the answer is kept
export function applyChanges(tasks: Task[], rows: ChangeRow[], today: string, now = Date.now()): Task[] {
  const checks = checkRows(rows, tasks, today, true, now);
  if (![...checks.values()].some(check => check.included)) return tasks;
  const result = reviewedTasks(tasks, rows, checks);
  const added = rows.filter(row => row.task && checks.get(row.key)!.included);
  added.forEach(({ task }, index) => result.set(task!.id, storedTask(normalizeTask({ ...task!,
    createdAt: new Date(now - added.length + index).toISOString(), updatedAt: new Date(now).toISOString() }))));
  return [...result.values()];
}
