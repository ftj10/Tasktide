// INPUT: tasks without a date, old completed tasks, and imported drafts
// OUTPUT: behavior coverage for undated tasks across saving, planner views, stats, and calendar export
// EFFECT: Keeps a cleared date cleared and keeps undated tasks out of the calendar
import dayjs from "dayjs";
import { describe, expect, it } from "vitest";

import { isYmd, toYmd } from "../src/app/date";
import { parseIcsTasks, tasksToIcs } from "../src/app/ics";
import { transformDraft, type SyllabusTaskDraft } from "../src/app/syllabusSchema";
import {
  completedTasksForDate,
  computeStreakStats,
  periodStatsForWindow,
  tasksForDate,
  toCalendarEventsForRange,
} from "../src/app/taskLogic";
import {
  isAfterDeadline,
  areTasksEqual,
  completeTaskInCollection,
  getOverdueTasks,
  normalizeTask,
  normalizeTasks,
  reopenTaskInCollection,
  saveTaskCollection,
} from "../src/app/tasks";
import type { Task } from "../src/types";

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: "task", title: "Learn to sail", type: "ONCE", completedAt: null,
    createdAt: "2026-04-01T08:00:00.000Z", updatedAt: "2026-04-01T08:00:00.000Z",
    ...overrides,
  };
}

const dated = makeTask({ date: "2026-05-01", beginDate: "2026-05-01", endDate: "2026-05-03", startTime: "09:00", endTime: "10:00" });
const undated = makeTask({ date: null, horizon: "DIRECTION" });
const draft: SyllabusTaskDraft = { title: "Essay", sourceType: "assignment", type: "once", confidence: "high", sourceText: "", startTime: "09:00", endTime: "10:00" };
const sent = (task: Task) => JSON.parse(JSON.stringify(task));

describe("undated tasks", () => {
  it.each([
    ["a cleared date with old schedule fields", { ...dated, date: null }],
    ["an empty date", { ...dated, date: "" }],
    ["no date at all", makeTask({ endDate: "2026-05-03", startTime: "09:00" })],
  ])("treats %s as undated", (_name, task) => {
    const saved = sent(normalizeTask(task));
    expect(saved).toMatchObject({ type: "ONCE", date: null, startTime: "", endTime: "" });
    expect(saved).not.toHaveProperty("beginDate");
    expect(saved).not.toHaveProperty("endDate");
    expect(normalizeTask(saved)).toEqual(normalizeTask(task));
  });

  it("keeps the start of dated, recurring and older tasks", () => {
    expect(normalizeTask(makeTask({ beginDate: "2026-05-01" }))).toMatchObject({ date: "2026-05-01", beginDate: "2026-05-01" });
    expect(normalizeTask(dated)).toMatchObject({ date: "2026-05-01", endDate: "2026-05-03", startTime: "09:00", endTime: "10:00" });
    expect(normalizeTask(makeTask({
      type: "RECURRING", date: null, beginDate: "2026-05-01", startTime: "09:00", recurrence: { frequency: "DAILY" },
    }))).toMatchObject({ type: "RECURRING", date: undefined, beginDate: "2026-05-01", startTime: "09:00" });
    expect(normalizeTask(makeTask({ type: "PERMANENT", weekday: 3, startTime: "09:00" })))
      .toMatchObject({ type: "RECURRING", beginDate: "2026-04-01", startTime: "09:00" });
  });

  it("saves a dated task as undated and gives it a date again", () => {
    const [cleared] = saveTaskCollection([dated], { ...dated, date: null, horizon: "HORIZON", updatedAt: "2026-04-02T08:00:00.000Z" }, { editingSourceTask: dated });
    expect(sent(cleared)).toMatchObject({ date: null, horizon: "HORIZON", startTime: "", endTime: "" });
    expect(sent(cleared)).not.toHaveProperty("endDate");
    const [scheduled] = saveTaskCollection([cleared], { ...cleared, date: "2026-06-01", beginDate: "2026-06-01" }, { editingSourceTask: cleared });
    expect(scheduled).toMatchObject({ date: "2026-06-01", beginDate: "2026-06-01", endDate: "2026-06-01" });
  });

  it("notices and saves a changed horizon", () => {
    const moved = { ...undated, horizon: "NEXT" as const };
    expect(areTasksEqual(undated, moved)).toBe(false);
    expect(areTasksEqual(makeTask({ date: null }), makeTask({ date: null, horizon: null }))).toBe(true);
    expect(saveTaskCollection([undated], moved, { editingSourceTask: undated })[0].horizon).toBe("NEXT");
    expect(sent(saveTaskCollection([undated], { ...undated, horizon: undefined }, { editingSourceTask: undated })[0]).horizon).toBeNull();
  });

  it("stays out of the day, the calendar, the overdue list and the calendar file", () => {
    const today = dayjs().format("YYYY-MM-DD");
    const tasks = [normalizeTask(undated), normalizeTask({ ...undated, id: "due", deadline: today })];
    expect(tasksForDate(tasks, today)).toEqual([]);
    expect(toCalendarEventsForRange(tasks, dayjs().subtract(1, "year"), dayjs().add(1, "year"))).toEqual([]);
    expect(getOverdueTasks(tasks, "2030-01-01")).toEqual([]);
    expect(tasksToIcs(tasks)).not.toContain("VEVENT");
    expect(periodStatsForWindow(tasks, today, 30)).toMatchObject({ totalCount: 0, overdueCount: 0 });
  });

  it("counts in stats on the local day it was completed", () => {
    const lateEvening = dayjs("2026-04-20T23:30:00").toISOString();
    const earlyMorning = dayjs("2026-04-21T00:30:00").toISOString();
    const [first] = completeTaskInCollection([{ ...undated, id: "late" }], "late", { completedAt: lateEvening });
    const [second] = completeTaskInCollection([{ ...undated, id: "early" }], "early", { completedAt: earlyMorning });
    const tasks = [first, second];
    expect(completedTasksForDate(tasks, "2026-04-20").map(task => task.id)).toEqual(["late"]);
    expect(completedTasksForDate(tasks, "2026-04-21").map(task => task.id)).toEqual(["early"]);
    expect(periodStatsForWindow(tasks, "2026-04-30", 30)).toMatchObject({ completedCount: 2, totalCount: 2, completionRate: 100 });
    expect(computeStreakStats(tasks, "2026-04-21").currentStreak).toBe(2);
  });
});

describe("old completed tasks", () => {
  it("stay open after they are reopened and loaded again", () => {
    const old = makeTask({ date: "2026-04-20", done: true, updatedAt: "2026-04-20T10:00:00.000Z" });
    const loaded = normalizeTask(old);
    expect(loaded.completedAt).toBe("2026-04-20T10:00:00.000Z");
    const [reopened] = reopenTaskInCollection([loaded], old.id);
    expect(sent(reopened)).not.toHaveProperty("done");
    expect(normalizeTask(sent(reopened)).completedAt).toBeNull();
  });
});

describe("imported drafts", () => {
  const today = dayjs().format("YYYY-MM-DD");

  it.each([undefined, "", "TBD", "Week 5"])("imports a one-time item with the date %s without a date", date => {
    expect(sent(transformDraft({ ...draft, date }))).toMatchObject({ date: null });
    expect(sent(transformDraft({ ...draft, date }))).not.toHaveProperty("beginDate");
    expect(transformDraft({ ...draft, date }).startTime).toBeUndefined();
    expect(transformDraft({ ...draft, date }).endTime).toBeUndefined();
  });

  it.each([undefined, "", "TBD"])("starts a repeating item with the term dates %s today", termDate => {
    expect(transformDraft({ ...draft, type: "recurring", weekdays: [1], termStart: termDate, termEnd: termDate }))
      .toMatchObject({ beginDate: today, endDate: undefined, recurrence: { until: null }, startTime: "09:00" });
  });
});

describe("loosely written dates", () => {
  it.each([["2026-5-1", "2026-05-01"], ["2026-05-01T23:59", "2026-05-01"], ["2026-05-01T23:59:00.000Z", "2026-05-01"],
    ["May 1, 2026", "2026-05-01"], ["2026-02-30", "2026-03-02"], ["2026-05-01", "2026-05-01"],
    ["20260501", "2026-05-01"], ["2026/5/1", "2026-05-01"], ["5/1/26", "2026-05-01"], ["5/1/2026", "2026-05-01"], ["1 May 2026", "2026-05-01"],
    ["5/1/2026 23:59", "2026-05-01"], ["5/1/2026, 11:59 PM", "2026-05-01"], ["20260501T235900", "2026-05-01"], ["5-1-2026", "2026-05-01"],
    ["May 1 2026 11:59 PM", "2026-05-01"], ["Fri, May 1, 2026", "2026-05-01"], ["Friday 1st May 2026", "2026-05-01"], ["Sept. 8, 2026", "2026-09-08"],
    ["May 1,2026", "2026-05-01"], ["1-May-2026", "2026-05-01"], ["1-May-26", "2026-05-01"], ["2026 May 1", "2026-05-01"], ["2026-May-01", "2026-05-01"],
    ["5.1.2026", "2026-05-01"], ["Fri,May 1,2026", "2026-05-01"],
    ["5 May 10:00", null], ["May 1-2 2026", null],
    ["Week 5, May 2026", null], ["Week 5 May 2026", null], ["Decision 5 2026", null], ["12252026", null], ["2026-13-01", null], ["31/12/2026", null],
    ["Fall 2026", null], ["TBD 2026", null], ["2026", null], ["May 2026", null], ["Week 5 2026", null],
    ["TBD", null], ["Week 5", null], ["202605-01-01", null], ["", null], [null, null], [undefined, null]])(
    "reads %s as %s", (value, expected) => expect(toYmd(value)).toBe(expected));

  it("keeps a saved one-time task usable", () => {
    const [task] = normalizeTasks([{ ...dated, date: "2026-5-1", beginDate: undefined, endDate: "2026-5-3" }]);
    expect(task).toMatchObject({ date: "2026-05-01", beginDate: "2026-05-01", endDate: "2026-05-03", startTime: "09:00" });
    expect(normalizeTasks([{ ...dated, endDate: "TBD" }])[0]).toMatchObject({ date: "2026-05-01", endDate: "2026-05-01" });
    expect(normalizeTasks([{ ...dated, date: "TBD", beginDate: undefined }])[0]).toMatchObject({ date: null, startTime: "" });
    expect(normalizeTasks([undated])[0].date).toBeNull();
  });

  it("keeps a saved repeating task usable", () => {
    const [task] = normalizeTasks([makeTask({ type: "RECURRING", beginDate: "2026-9-8", recurrence: { frequency: "WEEKLY", weekdays: [1] } })]);
    expect(task).toMatchObject({ type: "RECURRING", beginDate: "2026-09-08" });
  });

  it("keeps the dates of an imported draft", () => {
    expect(transformDraft({ ...draft, date: "2026-5-1" })).toMatchObject({ date: "2026-05-01", beginDate: "2026-05-01", startTime: "09:00" });
    expect(transformDraft({ ...draft, type: "recurring", weekdays: [1], termStart: "2026-9-8", termEnd: "2026-12-5" }))
      .toMatchObject({ beginDate: "2026-09-08", endDate: "2026-12-05", recurrence: { until: "2026-12-05" } });
  });

  it("imports a calendar file with dashed dates and skips an unreadable one", () => {
    const event = (...lines: string[]) => ["BEGIN:VEVENT", "UID:" + lines[0], "SUMMARY:Event", ...lines.slice(1), "END:VEVENT"].join("\r\n");
    const { tasks, skippedCount } = parseIcsTasks(["BEGIN:VCALENDAR",
      event("plain", "DTSTART;VALUE=DATE:20260501"),
      event("dashed", "DTSTART;VALUE=DATE:2026-05-01", "DTEND;VALUE=DATE:2026-05-03"),
      event("no-end", "DTSTART;VALUE=DATE:20260501", "DTEND;VALUE=DATE:later"),
      event("far-end", "DTSTART:20260501T090000", "DTEND:99991231T235959Z"),
      event("unreadable", "DTSTART;VALUE=DATE:later"),
      "END:VCALENDAR"].join("\r\n"));
    expect(tasks.map(task => [task.id, task.date, task.endDate])).toEqual([
      ["ics-plain", "2026-05-01", "2026-05-01"], ["ics-dashed", "2026-05-01", "2026-05-02"], ["ics-no-end", "2026-05-01", "2026-05-01"],
      ["ics-far-end", "2026-05-01", expect.toSatisfy(isYmd)],
    ]);
    expect(skippedCount).toBe(1);
  });

  it.each(["RECURRENCE-ID;VALUE=DATE:later", "RECURRENCE-ID:2026-05-11"])("keeps a repeating event when a changed day has the unreadable id %s", id => {
    const { tasks, skippedCount } = parseIcsTasks(["BEGIN:VCALENDAR",
      "BEGIN:VEVENT", "UID:class", "SUMMARY:Class", "DTSTART;VALUE=DATE:20260504", "RRULE:FREQ=WEEKLY", "END:VEVENT",
      "BEGIN:VEVENT", "UID:class", "SUMMARY:Moved class", id, "DTSTART;VALUE=DATE:20260511", "END:VEVENT",
      "END:VCALENDAR"].join("\r\n"));
    expect(tasks.map(task => [task.title, task.type, task.beginDate])).toEqual([["Class", "RECURRING", "2026-05-04"]]);
    expect(skippedCount).toBe(1);
  });
});

describe("isYmd", () => {
  it.each([["2026-02-28", true], ["2028-02-29", true], ["2026-02-29", false], ["2026-5-1", false], ["202605-01-01", false], ["", false], [undefined, false], [null, false]])(
    "%s is a real date: %s", (value, expected) => expect(isYmd(value)).toBe(expected));
});

it("preserves undecided tasks on load and distinguishes explicit decisions on save", () => {
  expect(normalizeTask({ ...dated, trackCompletion: null }).trackCompletion).toBeUndefined();
  expect(areTasksEqual(dated, normalizeTask(dated))).toBe(true);
  expect(areTasksEqual(dated, { ...dated, trackCompletion: true })).toBe(false);
  expect(normalizeTask({ ...undated, trackCompletion: false }).trackCompletion).toBe(true);
  expect(getOverdueTasks([{ ...dated, trackCompletion: false }], "2030-01-01")).toEqual([]);
});

it("keeps the series setting separate from single-day edits and note saves", () => {
  const day = "2026-05-01";
  const series = makeTask({ type: "RECURRING", recurrence: { frequency: "DAILY" }, beginDate: day });
  const edited = { ...series, trackCompletion: false };
  const options = { editingSourceTask: series, occurrenceDateYmd: day, scope: "single" as const };
  const [onlySetting] = saveTaskCollection([series], edited, options);
  expect(onlySetting).toMatchObject({ trackCompletion: false, occurrenceOverrides: {} });
  expect(Object.keys(onlySetting.occurrenceOverrides ?? {})).toEqual([]);
  const [renamed] = saveTaskCollection([series], { ...edited, title: "Guest lecture" }, options);
  expect(renamed.trackCompletion).toBe(false);
  expect(renamed.title).toBe(series.title);
  expect(renamed.occurrenceOverrides?.[day]).toMatchObject({ title: "Guest lecture" });
  for (const scope of ["single", "series"] as const) {
    const [noted] = saveTaskCollection([edited], { ...edited, description: "Note", trackCompletion: true }, {
      ...options, editingSourceTask: edited, scope, noteEdit: { occurrenceDescription: "Note" },
    });
    expect(noted.trackCompletion).toBe(false);
  }
});

it("keeps a Schedule-Only occurrence visible after a tick and hides skipped days", () => {
  const day = "2026-05-01";
  const completedAt = day + "T09:00:00";
  const series = makeTask({ type: "RECURRING", recurrence: { frequency: "DAILY" }, beginDate: day,
    trackCompletion: false, occurrenceOverrides: { [day]: { completedAt }, "2026-05-02": { completedAt, deleted: true } } });
  const tasks = [series, { ...dated, id: "visit", completedAt, trackCompletion: false }];
  expect(tasksForDate(tasks, day)).toHaveLength(2);
  expect(tasksForDate([series], "2026-05-02")).toHaveLength(0);
  expect(completedTasksForDate(tasks, day)).toHaveLength(2);
  expect(periodStatsForWindow(tasks, "2026-05-03", 3)).toMatchObject({ completedCount: 2, totalCount: 2, overdueCount: 0 });
  expect(computeStreakStats(tasks, day).currentStreak).toBe(1);
});

it("preserves a one-time task's current setting when saving only its note", () => {
  const current = { ...dated, trackCompletion: false };
  const [saved] = saveTaskCollection([current], { ...dated, trackCompletion: true, description: "Bring ID" }, {
    editingSourceTask: dated, occurrenceDateYmd: dated.date!, noteEdit: { occurrenceDescription: "Bring ID" },
  });
  expect(saved).toMatchObject({ description: "Bring ID", trackCompletion: false });
});

it("round-trips one-time planning fields and clears them on conversion to a series", () => {
  const linked = { ...undated, deadline: "2026-5-1", parentId: "parent" };
  expect(normalizeTasks([linked])[0]).toMatchObject({ date: null, deadline: "2026-05-01", parentId: "parent" });
  for (const field of ["deadline", "parentId"] as const) {
    expect(areTasksEqual(undated, { ...undated, [field]: "2026-05-01" })).toBe(false);
    expect(areTasksEqual(undated, { ...undated, [field]: null })).toBe(true);
    expect(normalizeTask({ ...undated, [field]: "" })[field]).toBeNull();
  }
  expect(normalizeTask({ ...linked, type: "RECURRING", beginDate: "2026-04-30", recurrence: { frequency: "DAILY" } }))
    .toMatchObject({ deadline: null, parentId: null });
});

it("clears the deadline and the parent when a one-time task starts repeating, and never stores them for one day", () => {
  const paper = normalizeTask({ ...undated, date: "2026-05-04", deadline: "2026-05-08", parentId: "p" });
  const [series] = saveTaskCollection([paper], { ...paper, type: "RECURRING", recurrence: { frequency: "DAILY" } }, { editingSourceTask: paper });
  expect(sent(series)).toMatchObject({ type: "RECURRING", deadline: null, parentId: null });
  const [saved] = saveTaskCollection([series], { ...series, title: "Changed" },
    { editingSourceTask: series, occurrenceDateYmd: "2026-05-05", scope: "single" });
  const override = saved.occurrenceOverrides?.["2026-05-05"];
  expect(override?.title).toBe("Changed");
  for (const field of ["deadline", "parentId"]) expect(override).not.toHaveProperty(field);
});

it.each([
  [{ date: "2026-05-02" }, true], [{ date: "2026-05-01" }, false], [{ beginDate: "2026-05-02" }, true],
  [{ date: "2026-05-01", endDate: "2026-05-02" }, true],
  [{ date: null, beginDate: "2026-05-02", endDate: "2026-05-03" }, false], [{ date: "", beginDate: "2026-05-02" }, false],
])("compares the last planned day of %j with the deadline", (days, late) => {
  expect(isAfterDeadline({ ...days, deadline: "2026-05-01" })).toBe(late);
  expect(isAfterDeadline(days)).toBe(false);
});
