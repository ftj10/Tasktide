import { here, repeatZone, shownTask, storedTask, zoneForDay } from "./timeZones";
import type { Task } from "../types";
import { moveTask } from "./plan";
import { listTaskProblems, taskProblemText } from "./taskRules";
import type { Problem } from "./textChanges";
import { completeTaskInCollection, getTaskOccurrenceSnapshotFromNormalizedTask, normalizeTask, removeTaskFromCollection, reopenTaskInCollection, saveTaskCollection } from "./tasks";

export function values(task: Task) {
  return {
    title: task.title, date: task.beginDate || null, endDate: task.endDate || null,
    notify: task.notifyBefore ?? null, startTime: task.startTime || "", endTime: task.endTime || "", location: task.location || "",
    mapProvider: task.mapProvider || "google", note: task.description || "", priority: task.emergency ?? 5, deadline: task.deadline || null,
    deadlineNotice: task.deadlineNotice ?? null,
    needsTicking: task.trackCompletion !== false, parent: task.parentId || null,
    section: task.beginDate || task.deadline ? null : task.horizon ?? "NEXT",
    repeat: task.recurrence?.frequency === "NONE" ? null : task.recurrence ?? null,
  };
}
export type Patch = Partial<ReturnType<typeof values>> & { travel?: Task["timeMode"] };

// INPUT: a task
// OUTPUT: what the editor shows under "When I travel"; null is "As in Settings", or nothing without a time
// EFFECT: none
export function travelOf(task: Task): Task["timeMode"] {
  if (task.type === "RECURRING") return task.timeMode ?? null;
  if (!task.startTime) return null;
  return task.timeMode === "keep" || !task.timeZone ? "keep" : "follow";
}
export const dayFields = { notify: "notifyBefore", title: "title", startTime: "startTime", endTime: "endTime", location: "location", note: "description", priority: "emergency" } as const;
export type Action = "edit" | "editDay" | "skipDay" | "finish" | "reopen" | "delete";
export type Edit = { action: Action; day?: string; reset?: string[]; id: string; updatedAt: string; set: Patch; addNote?: string; zone?: string | null };

export function difference(before: Task, after: Task): Patch {
  const old: Patch = values(before);
  return Object.fromEntries(Object.entries(values(after)).filter(([name, value]) =>
    JSON.stringify(old[name as keyof Patch]) !== JSON.stringify(value)));
}

function validate(before: Task, after: Task, problems: Problem[], timesChanged = true) {
  const badDate = problems.some(issue => issue.field === "date");
  const old = listTaskProblems(before, true);
  for (const name of listTaskProblems(after, true, before)) {
    if (name === "timeWithoutDay" && problems.some(issue => issue.key === "textChanges.problem.needsDay")) continue;
    if (badDate && ["timeWithoutDay", "beginDate", "endBeforeBegin", "afterDeadline", "until"].includes(name)) continue;
    if ((["time", "timeWithoutDay", "until"].includes(name) || !timesChanged) && old.includes(name)) continue;
    problems.push({ key: taskProblemText[name] });
  }
}

function editTask(task: Task, { set, addNote, zone, reset }: Edit, stamp: string, problems: Problem[]) {
  const wasSeries = task.type === "RECURRING";
  const recurring = set.repeat === undefined ? wasSeries : !!set.repeat;
  const timed = zone !== undefined || wasSeries !== recurring || ["date", "endDate", "startTime", "endTime"].some(field => field in set);
  const before = shownTask(set.travel === undefined || timed ? task : { ...task, timeMode: recurring || set.travel === "keep" ? set.travel : null });
  const moved = set.date === undefined || (set.date === null && !before.beginDate) || recurring ? before : moveTask(before, set.date ? { date: set.date } : "NEXT", stamp);
  const fields = { ...values(moved), ...set };
  if (set.date === null && !recurring) {
    fields.startTime = set.startTime ?? "";
    fields.endTime = set.endTime ?? "";
    fields.endDate = set.endDate ?? null;
  }
  const noticed = "deadlineNotice" in set && !reset?.includes("deadlineNotice");
  const refuse = (key: string, field?: string) => problems.push({ key: "textChanges.problem." + key, field });
  const badDate = problems.some(issue => issue.field === "date");
  if (!wasSeries && before.completedAt && "needsTicking" in set) refuse("finishedCheckbox");
  if (recurring) {
    if (!fields.date && !badDate) refuse("needsDay", "repeat");
    if (before.completedAt) refuse("finishedRepeat");
    if (noticed) refuse("notWithRepeat", "deadlineNotice");
    for (const name of ["parent", "section", "deadline", "endDate"] as const) if (set[name]) refuse("notWithRepeat", name);
  } else {
    if (noticed && !fields.deadline) refuse("needsDeadline", "deadlineNotice");
    if (wasSeries && set.date === undefined && !badDate) refuse("endSeries");
    if (!fields.date && !badDate) {
      for (const name of ["startTime", "endTime", "endDate"] as const) if (set[name]) refuse("needsDay", name);
      if (set.needsTicking === false) refuse("needsDay", "needsTicking");
    }
    if (set.section && (fields.date || fields.deadline)) refuse("sectionWithDay");
  }
  if (set.notify != null && !fields.startTime) refuse("needsTime", "notify");
  if (set.travel && !fields.startTime) refuse("needsTime", "travel");
  const timeMode = set.travel === undefined ? moved.timeMode : recurring || set.travel === "keep" ? set.travel : null;
  const next: Task = {
    ...moved, timeMode, notifyBefore: fields.startTime ? fields.notify : null, title: fields.title, startTime: fields.startTime, endTime: fields.endTime,
    type: recurring ? "RECURRING" : "ONCE", weekday: undefined, recurrence: fields.repeat ?? { frequency: "NONE" },
    beginDate: fields.date || undefined, date: recurring ? undefined : fields.date,
    endDate: recurring ? undefined : fields.endDate || fields.date || undefined,
    mapProvider: fields.mapProvider, location: fields.location, emergency: fields.priority, description: [fields.note, addNote].filter(Boolean).join("\n"),
    deadlineNotice: !recurring && fields.deadline ? fields.deadlineNotice : null,
    deadline: recurring ? null : fields.deadline, parentId: recurring ? null : fields.parent,
    horizon: fields.date || fields.deadline ? null : fields.section ?? "NEXT",
    trackCompletion: set.needsTicking ?? (wasSeries !== recurring ? !recurring : moved.trackCompletion),
    updatedAt: stamp,
  };
  if (!recurring && set.travel !== undefined && (timed || (!task.timeZone && set.travel !== "keep"))) next.timeZone = here;
  if (addNote && next.description!.length > 10000) refuse("tooLong", "note");
  const listedZone = repeatZone(task);
  const countsHere = wasSeries && set.travel !== undefined && (timed || !!set.repeat) && (!listedZone || listedZone === here);
  const source = wasSeries && zone !== undefined ? { ...task, timeZone: zone } : countsHere ? { ...task, timeZone: here } : task;
  const saved = saveTaskCollection([source], next, { editingSourceTask: source })[0];
  validate(task, storedTask(next, source), problems);
  if (!problems.length && !Object.keys(difference(before, shownTask(saved))).length &&
    (set.travel === undefined || travelOf(task) === travelOf(saved))) refuse("unchanged");
  return saved;
}

function editDay(source: Task, before: Task, day: string, change: Edit, stamp: string, problems: Problem[]) {
  const overrides = { ...source.occurrenceOverrides };
  const patch = { ...overrides[day] };
  for (const field of Object.keys(dayFields) as (keyof typeof dayFields)[]) {
    const key = dayFields[field];
    if (change.reset?.includes(field)) delete patch[key];
    else if (field in change.set && change.set[field] !== values(before)[field]) Object.assign(patch, { [key]: change.set[field] });
  }
  if (change.addNote) {
    patch.description = [patch.description ?? source.description, change.addNote].filter(Boolean).join("\n");
    if (patch.description.length > 10000) problems.push({ key: "textChanges.problem.tooLong", field: "note" });
  }
  if (!(patch.startTime ?? source.startTime)) {
    delete patch.notifyBefore;
    if (change.set.notify != null) problems.push({ key: "textChanges.problem.needsTime", field: "notify" });
  }
  if (Object.values(patch).some(value => value != null)) overrides[day] = patch;
  else delete overrides[day];
  const after = { ...source, ...patch };
  validate(before, after, problems, ["startTime", "endTime"].some(field => field in change.set));
  if (!problems.length && !Object.keys(difference(before, getTaskOccurrenceSnapshotFromNormalizedTask({ ...source, occurrenceOverrides: overrides }, day)!)).length) problems.push({ key: "textChanges.problem.unchanged" });
  return { ...source, timeZone: zoneForDay(source, patch.startTime), updatedAt: stamp, occurrenceOverrides: overrides };
}

export function preview(task: Task, change: Edit, stamp: string, problems: Problem[]) {
  const { action, day } = change;
  const source = normalizeTask(task);
  if (action === "delete") return { before: shownTask(source), result: removeTaskFromCollection([task], task.id)[0] };
  if (action === "edit") {
    const after = editTask(source, change, stamp, problems);
    return { before: shownTask(source), after: shownTask(after), result: after };
  }
  const recurring = source.type === "RECURRING";
  const single = action === "skipDay" || action === "editDay";
  const before = problems.some(issue => issue.key === "textChanges.problem.invalidDay") ? null
    : day ? getTaskOccurrenceSnapshotFromNormalizedTask(shownTask(source), day) : shownTask(source);
  if ((!recurring && single) || (recurring && !day) || !before) {
    if (!problems.some(issue => issue.key === "textChanges.problem.invalidDay")) problems.push({ key: "textChanges.problem.invalidDay" });
    return { before: source };
  }
  const options = { occurrenceDateYmd: day, updatedAt: stamp };
  if (action === "skipDay") return { before, result: removeTaskFromCollection([source], task.id,
    { ...options, editingSourceTask: source, scope: "single" })[0] };
  if (action === "editDay" && day) {
    const result = editDay(source, before, day, change, stamp, problems);
    return { before, after: getTaskOccurrenceSnapshotFromNormalizedTask(result, day)!, result };
  }
  if (source.trackCompletion === false) problems.push({ key: "textChanges.problem.noCheckbox" });
  else if (!!before.completedAt === (action === "finish")) problems.push({ key: "textChanges.problem." + (before.completedAt ? "finished" : "open") });
  const result = action === "finish" ? completeTaskInCollection([source], task.id, { ...options, completedAt: stamp })[0]
    : reopenTaskInCollection([source], task.id, options)[0];
  return { before, result };
}

export function conflicts(first: Edit, next: Edit, series: boolean) {
  const changesSchedule = (edit: Edit) => edit.action === "edit" && ("repeat" in edit.set || "date" in edit.set);
  if (series && ((first.day && changesSchedule(next)) || (next.day && changesSchedule(first)))) return true;
  if (series && first.day !== next.day) return false;
  if (next.action === "delete") return first.action === "delete";
  if (first.action === "skipDay" || next.action === "skipDay") return true;
  const completion = (edit: Edit) => edit.action === "finish" || edit.action === "reopen";
  if (completion(first) && completion(next)) return true;
  if ((first.addNote && "note" in next.set) || (next.addNote && "note" in first.set)) return true;
  return Object.keys(first.set).some(key => key in next.set);
}
