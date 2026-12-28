import { afterEach, beforeEach, expect, it, vi } from "vitest";
import dayjs from "dayjs";
import examples from "../../backend/tests/fixtures/time-zones.json";
import type { Task } from "../src/types";
import { refreshTimeZone, shownTask, startMoment, travelNotice } from "../src/app/timeZones";
import { buildPlan, findPlace, listParents, moveTask } from "../src/app/plan";
import { completeTaskInCollection, getOverdueTasks, normalizeTask, reopenTaskInCollection, saveTaskCollection } from "../src/app/tasks";
import { buildPrompt, buildSnapshot } from "../src/app/changePrompt";
import { checkRows, applyChanges, type ChangeRow } from "../src/app/textChanges";
import * as logic from "../src/app/taskLogic";

const meeting: Task = { id: "m", title: "Meet", type: "ONCE", createdAt: "", updatedAt: "",
  date: "2026-01-10", timeZone: "America/Vancouver", startTime: "22:00" };

it.each(examples.filter(example => !example.rows))("$name", ({ task, zone, expected, moment }) => {
  const input = { id: "m", title: "Meet", createdAt: "", updatedAt: "", ...task } as Task;
  expect(startMoment(input)).toBe(moment ? Date.parse(moment) : null);
  const shown = shownTask(input, zone);
  if (!expected) expect(shown).toBe(input);
  else expect(shown).toMatchObject({ ...expected, beginDate: expected.date, timeZone: zone });
});

it.each([{ type: "RECURRING" as const }, { date: null }, { endTime: "bad" }, { timeZone: "UTC" }])("leaves %o alone", fields => {
  const input = { ...meeting, ...fields };
  expect(shownTask(input, "UTC")).toBe(input);
});

const today = "2026-01-11";
const zone = "America/Toronto";
beforeEach(() => {
  vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockReturnValue({ ...Intl.DateTimeFormat().resolvedOptions(), timeZone: zone });
  refreshTimeZone();
});
afterEach(() => {
  vi.restoreAllMocks();
  refreshTimeZone();
});

it("uses the local day for plan placement, sorting, parents and overdue", () => {
  const later = { ...meeting, id: "late", date: today, timeZone: zone };
  expect(buildPlan([later, meeting], today).today.map(row => row.task.id)).toEqual(["m", "late"]);
  expect(findPlace([meeting], today, "m")?.group).toBe("today");
  expect(listParents([meeting], "2026-01-04")[0]?.date).toBe(today);
  expect(getOverdueTasks([meeting], today)).toEqual([]);
});

it("shows local dates across views and statistics", () => {
  expect(logic.tasksForDate([meeting], today)[0]?.startTime).toBe("01:00");
  expect(logic.completedTasksForDate([{ ...meeting, completedAt: today }], today)[0]?.date).toBe(today);
  expect(logic.calendarTasksForDate([meeting], today, today)[0]?.date).toBe(today);
  expect(logic.taskLookForDate(meeting, today, today)).toBe("open");
  expect(logic.toCalendarEventsForRange([meeting], dayjs(today), dayjs(today).add(1, "day"), today)[0]?.start).toBe(today);
  expect(logic.toCalendarEventsForRange([meeting], dayjs(today), dayjs(today).add(1, "day"), today)[0]?.extendedProps.task?.startTime).toBe("01:00");
  expect(logic.productivityStatsForDate([meeting], today).totalCount).toBe(1);
  expect(logic.productivityStatsSeries([meeting], today, 2).map(d => d.totalCount)).toEqual([0, 1]);
  const overnight = { ...meeting, startTime: "20:00", endTime: "22:00" };
  for (const date of [meeting.date!, today]) expect(logic.tasksForDate([overnight], date)).toHaveLength(1);
});

it("lists and detects AI duplicates by local day", () => {
  const tasks = [meeting];
  const snapshot = buildSnapshot(tasks, today);
  expect(buildPrompt("Meet", today, { snapshot, tasks })).toContain('"date":"2026-01-11"');
  const task = { ...meeting, id: "copy", date: today, beginDate: today, endDate: today, startTime: "01:00", timeZone: undefined };
  const row = { task, key: "1", label: "Meet", ticked: true, problems: [] };
  expect(checkRows([row], tasks, today).get("1")?.duplicate).toBe(true);
  expect(applyChanges(tasks, [row], today)[1].timeZone).toBe(zone);
});

it("reviews AI edits here and stores only real schedule changes here", () => {
  const tasks = [{ ...meeting, deadline: meeting.date }];
  const row: ChangeRow = { key: "1", label: "Meet", ticked: true, problems: [],
    change: { action: "edit", id: "m", updatedAt: "", set: { startTime: "01:00" } } };
  expect(checkRows([row], tasks, today).get("1")?.problems).toContainEqual({ key: "textChanges.problem.unchanged" });
  row.change!.set = { title: "Talk" };
  const review = checkRows([row], tasks, today).get("1")!;
  expect(review.before?.date).toBe(today);
  expect(review.after?.startTime).toBe("01:00");
  expect(applyChanges(tasks, [row], today)[0]).toMatchObject({ ...meeting, updatedAt: expect.any(String), title: "Talk" });
  row.change!.set = { startTime: "02:00" };
  expect(checkRows([row], tasks, today).get("1")?.included).toBe(false);
  expect(applyChanges([meeting], [row], today)[0]).toMatchObject({ date: today, startTime: "02:00", timeZone: zone });
});

it("keeps stored schedules for displayed edits and ticks, and stamps changed schedules", () => {
  const original = normalizeTask(meeting);
  const shown = shownTask(original);
  const save = (patch: Partial<Task>) => saveTaskCollection([original], { ...shown, ...patch }, { editingSourceTask: shown })[0];
  for (const change of [{ title: "Talk" }, { description: "Tea" }, { parentId: "p" }]) {
    expect(save(change)).toMatchObject({ ...meeting, ...change });
  }
  const done = completeTaskInCollection([original], "m", { occurrenceDateYmd: today });
  expect(done[0]).toMatchObject({ ...meeting, updatedAt: expect.any(String) });
  expect(reopenTaskInCollection(done, "m")[0]).toMatchObject({ ...meeting, updatedAt: expect.any(String) });
  expect(save({ startTime: "" })).toMatchObject({ date: today, timeZone: null });
  expect(save({ startTime: "02:00" })).toMatchObject({ date: today, timeZone: zone });
  expect(saveTaskCollection([], meeting)[0].timeZone).toBe(zone);
  expect(moveTask(original, "tomorrow", today)).toMatchObject({ date: "2026-01-12", timeZone: zone, startTime: "01:00" });
  expect(moveTask(original, "today", today)).toBe(original);
});

it("stamps new local schedules when moving or changing a kept task", () => {
  const kept: Task = { ...meeting, timeMode: "keep" };
  expect(moveTask(kept, "tomorrow", today)).toMatchObject({ date: "2026-01-12", startTime: "22:00", timeZone: zone, timeMode: "keep" });
  const row: ChangeRow = { key: "1", label: "Meet", ticked: true, problems: [],
    change: { action: "edit", id: "m", updatedAt: "", set: { startTime: "23:00" } } };
  expect(applyChanges([kept], [row], today)[0]).toMatchObject({ startTime: "23:00", timeZone: zone, timeMode: "keep" });
});

it("stamps series schedules but leaves single days and legacy title edits alone", () => {
  const legacy = normalizeTask({ ...meeting, timeZone: undefined });
  const series = normalizeTask({ ...legacy, type: "RECURRING", recurrence: { frequency: "DAILY" } });
  expect(saveTaskCollection([legacy], legacy, { editingSourceTask: legacy })[0].timeZone).toBeNull();
  expect(saveTaskCollection([legacy], series, { editingSourceTask: legacy })[0].timeZone).toBe(zone);
  expect(saveTaskCollection([], series)[0].timeZone).toBe(zone);
  expect(saveTaskCollection([series], { ...series, startTime: "12:00" },
    { editingSourceTask: series, scope: "single", occurrenceDateYmd: today })[0].timeZone).toBeNull();
});

it("remembers each device zone once and skips closed, unchanged and old tasks", () => {
  localStorage.clear();
  const from = "America/Vancouver";
  expect(travelNotice([meeting], from, "en")).toBeUndefined();
  expect(travelNotice([meeting], zone, "en")).toBe("Eastern Time");
  expect(travelNotice([meeting], zone, "en")).toBeUndefined();
  expect(travelNotice([{ ...meeting, completedAt: today }, { ...meeting, timeMode: "keep" }, { ...meeting, timeZone: undefined }], from, "en")).toBeUndefined();
  expect(travelNotice([meeting], from, "en")).toBeUndefined();
  expect(travelNotice([meeting], zone, "zh")).toMatch(/时间/);
  expect(travelNotice([meeting], "America/New_York", "en")).toBeUndefined();
  expect(travelNotice([meeting], from, "invalid_locale")).toBe("Vancouver");
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw Error(); });
  expect(travelNotice([meeting], from, "en")).toBeUndefined();
});

it("converts once for a whole statistics window and skips Intl for local tasks", () => {
  const parts = vi.spyOn(Intl.DateTimeFormat.prototype, "formatToParts");
  logic.computeStreakStats([{ ...meeting, timeZone: zone }, { ...meeting, timeZone: undefined }], today);
  expect(parts).not.toHaveBeenCalled();
  logic.computeStreakStats([meeting], today);
  expect(parts.mock.calls.length).toBeLessThan(6);
  for (const result of [logic.periodStatsForWindow([meeting], today, 1), logic.productivityStatsForRollingWindow([meeting], today, 1),
    ...logic.taskTypeBreakdown([meeting], today, 1), ...logic.priorityBreakdown([meeting], today, 1)]) expect(result.totalCount).toBe(1);
  expect(logic.weekdayProductivitySeries([meeting], today, 1)[dayjs(today).day()].totalCount).toBe(1);
});

it.each([undefined, "Etc/Unknown", "Mars/Base"])("treats device zone %s as unavailable", timeZone => {
  const resolved = Intl.DateTimeFormat().resolvedOptions();
  vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockReturnValue({ ...resolved, timeZone: timeZone! });
  const deviceZone = refreshTimeZone();
  expect(deviceZone).toBeNull();
  expect(shownTask(meeting)).toBe(meeting);
  expect(saveTaskCollection([], meeting)[0].timeZone).toBeNull();
  localStorage.setItem("tasktide_last_time_zone", "America/Toronto");
  expect(travelNotice([meeting], deviceZone, "en")).toBeUndefined();
});

it("converts each of 2,000 travelled schedules once across the month grid", () => {
  const parts = vi.spyOn(Intl.DateTimeFormat.prototype, "formatToParts");
  const schedules = Array.from({ length: 2000 }, (_, index) => {
    const date = dayjs("2026-05-01").add(Math.floor(index / 60), "day").format("YYYY-MM-DD");
    return { ...meeting, id: String(index), date, startTime: "22:" + String(index % 60).padStart(2, "0") };
  });
  const monthDay = (index: number) => dayjs("2026-04-27").add(index, "day").format("YYYY-MM-DD");
  logic.calendarTasksForDate(schedules, monthDay(0), monthDay(0));
  const initialCalls = parts.mock.calls.length;
  expect(initialCalls).toBeGreaterThanOrEqual(schedules.length);
  for (let day = 1; day < 42; day++) logic.calendarTasksForDate(schedules, monthDay(day), monthDay(0));
  expect(parts.mock.calls.length).toBe(initialCalls);
  const edited = { ...schedules[0], title: "Renamed", completedAt: today };
  expect(shownTask(edited)).toMatchObject({ title: "Renamed", completedAt: today, startTime: "01:00" });
  expect(parts.mock.calls.length).toBe(initialCalls);
  expect(shownTask({ ...edited, startTime: "21:00" }).startTime).toBe("00:00");
  expect(shownTask(edited, "Asia/Shanghai").startTime).toBe("13:00");
  expect(shownTask({ ...edited, timeZone: "America/Edmonton" }).startTime).toBe("00:00");
});

it("keeps the stored moment when an unconverted task is saved with a new title", () => {
  const [saved] = saveTaskCollection([meeting], { ...meeting, title: "Renamed" }, { editingSourceTask: meeting });
  expect(saved).toMatchObject({ title: "Renamed", date: "2026-01-10", startTime: "22:00", timeZone: "America/Vancouver" });
});

it("orders the list for the AI by the day here", () => {
  const local = { ...meeting, id: "a", createdAt: "2026-01-02", startTime: "09:00", timeZone: zone };
  const travelled = { ...meeting, id: "b", createdAt: "2026-01-01" };
  expect(buildSnapshot([travelled, local], "2026-01-10").tasks.map(task => task.id)).toEqual(["a", "b"]);
});

import { setRepeatSettings, storedTask } from "../src/app/timeZones";
import { shownRepetitions } from "../src/app/tasks";

it.each(examples.filter(example => example.rows))("$name", ({ task, zone, shownDay, rows, setting }) => {
  setRepeatSettings(setting);
  const series = normalizeTask({ ...meeting, date: undefined, ...task } as Task);
  const shown = [...shownRepetitions(series, shownDay!, undefined, zone)];
  expect(shown.map(item => [item.originalDay, item.startTime, item.endTime || null]))
    .toEqual(rows!.map(([day, time, , end]) => [day, time, end ?? null]));
});

const series = normalizeTask({ ...meeting, type: "RECURRING", timeMode: "follow", recurrence: { frequency: "DAILY", until: meeting.date } });
it("uses shown days for lists, looks and events, leaving statistics on the original day", () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(today + "T12:00"));
  try {
    expect(logic.tasksForDate([series], today)[0]?.startTime).toBe("01:00");
    expect(logic.taskLookForDate(series, meeting.date!, today)).toBeNull();
    expect(logic.calendarTasksForDate([series], today, today)[0]?.look).toBe("open");
    expect(logic.toCalendarEventsForRange([series], dayjs(today), dayjs(today).add(1,"day"), today)[0])
      .toMatchObject({ start: today, extendedProps: { occurrenceDate: meeting.date } });
    const done = completeTaskInCollection([series], "m", { occurrenceDateYmd: meeting.date! });
    expect(logic.completedTasksForDate(done, today)[0]?.startTime).toBe("01:00");
    expect(logic.productivityStatsSeries(done, today, 2).map(day => day.completedCount)).toEqual([1, 0]);
  } finally { vi.useRealTimers(); }
});

it("shares conversions for 500 daily tasks and skips them for keep", () => {
  const parts = vi.spyOn(Intl.DateTimeFormat.prototype, "formatToParts");
  const tasks = Array.from({length: 500}, (_, id) => ({ ...series, id: String(id), recurrence: { frequency: "DAILY" as const } }));
  logic.calendarTasksForDate(tasks.map(task => ({ ...task, timeMode: "keep" })), today, today);
  expect(parts).not.toHaveBeenCalled();
  for (let i = 0; i < 31; i++) {
    const day = dayjs(today).add(i,"day").format("YYYY-MM-DD");
    expect(logic.calendarTasksForDate(tasks, day, today)[0].startTime).toBe("01:00");
  }
  expect(parts.mock.calls.length).toBeLessThan(200);
});

it("places shifted scheduled, overdue, later and completed rows by shown day", () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(today+"T12:00"));
  try {
    const row = { occurrenceDate: meeting.date, day: today, task: { startTime: "01:00" } };
    const weekly = { ...series, recurrence: { ...series.recurrence, frequency: "WEEKLY" as const, weekdays: [6] } };
    expect(buildPlan([weekly], "2026-01-12").overdue[0]).toMatchObject(row);
    expect(buildPlan([weekly], meeting.date!).later[0]).toMatchObject(row);
    expect(buildPlan([{ ...series, trackCompletion: false }], today).scheduled[0]).toMatchObject(row);
    expect(buildPlan([{ ...series, occurrenceOverrides: { [meeting.date!]: { completedAt: today+"T12:00" } } }], today).done[0]).toMatchObject(row);
  } finally { vi.useRealTimers(); }
});

it("saves schedule edits in the resulting series zone, including inheritance and explicit follow", () => {
  const legacy = { ...series, timeZone: null, timeMode: null };
  const account = { repeatTimes: "follow", repeatTimeZone: "Europe/London" };
  try {
    setRepeatSettings(account);
    for (const change of [{ startTime: "08:00" }, { endTime: "23:00" }, { beginDate: today }]) {
      expect(storedTask({ ...series, ...change }, series).timeZone).toBe(series.timeZone);
      expect(storedTask({ ...legacy, ...change }, legacy).timeZone).toBe(account.repeatTimeZone);
      expect(storedTask({ ...series, ...change, timeMode: "keep" }, series).timeZone).toBe(zone);
    }
    for (const change of [{ title: "New" }, { description: "Tea" }, { recurrence: { frequency: "WEEKLY" as const } }]) {
      expect(storedTask({ ...legacy, ...change }, legacy).timeZone).toBeNull();
    }
    expect(storedTask({ ...legacy, timeMode: "follow" }, legacy).timeZone).toBe(account.repeatTimeZone);
    expect(storedTask({ ...legacy, timeMode: "follow" }, { ...legacy, timeMode: "keep" }).timeZone).toBe(zone);
    expect(storedTask({ ...meeting, timeZone: null }, legacy).timeZone).toBe(account.repeatTimeZone);
    expect(storedTask(series).timeZone).toBe(zone);
    expect(storedTask(series, meeting).timeZone).toBe(zone);
    setRepeatSettings({ ...account, repeatTimes: "keep" });
    expect(storedTask({ ...legacy, timeMode: "follow" }, legacy).timeZone).toBe(zone);
    expect(storedTask({ ...legacy, startTime: "09:00" }, legacy).timeZone).toBe(zone);
  } finally { setRepeatSettings(); }
});

it("checks the next active repeat for travel, ignoring ended series and equal clocks", () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-01-11T12:00Z"));
  try {
    localStorage.clear();
    travelNotice([], "UTC", "en");
    expect(travelNotice([series], zone, "en")).toBeUndefined();
    const ongoing = { ...series, recurrence: { frequency: "DAILY" as const } };
    expect(travelNotice([ongoing], "America/New_York", "en")).toBeUndefined();
    expect(travelNotice([ongoing], "UTC", "en")).toBeTruthy();
    expect(travelNotice([ongoing], "UTC", "en")).toBeUndefined();
  } finally { vi.useRealTimers(); }
});

it("keeps date helpers out of persistence and supports overrides two calendar days away", () => {
  const input = normalizeTask({ ...series, timeZone: "Etc/GMT+12", startTime: "", occurrenceOverrides: {
    "2026-01-10": { startTime: "23:00" },
  } });
  const [shown] = shownRepetitions(input, "2026-01-12", undefined, "Pacific/Kiritimati");
  expect(shown).toMatchObject({ originalDay: meeting.date, shownDay: "2026-01-12", startTime: "01:00" });
  const saved = storedTask(shown, input);
  expect(saved).not.toHaveProperty("originalDay");
  expect(saved).not.toHaveProperty("shownDay");
});

it("keeps the same settings object when nothing changed", () => {
  const first = setRepeatSettings({ repeatTimes: "follow", repeatTimeZone: "UTC" });
  expect(setRepeatSettings({ repeatTimes: "follow", repeatTimeZone: "UTC" })).toBe(first);
  expect(setRepeatSettings()).not.toBe(first);
});

it("counts a time added to a series without one in the zone of here", () => {
  setRepeatSettings({ repeatTimes: "follow", repeatTimeZone: "Europe/London" });
  try {
    const timeless = { ...series, timeZone: null, timeMode: null, startTime: "", endTime: "" };
    const timed = { ...timeless, startTime: "09:00" };
    expect(storedTask(timed, timeless).timeZone).toBe(zone);
    expect(storedTask({ ...timed, timeMode: "follow" }, timeless).timeZone).toBe(zone);
    expect(storedTask({ ...timed, type: "ONCE", date: today }, timeless).timeZone).toBe(zone);
    const day = saveTaskCollection([timeless], timed, { editingSourceTask: timeless, scope: "single", occurrenceDateYmd: meeting.date! })[0];
    expect(day).toMatchObject({ timeZone: zone, startTime: "", occurrenceOverrides: { [meeting.date!]: { startTime: "09:00" } } });
    const legacy = { ...timeless, occurrenceOverrides: { [today]: { startTime: "08:00" } } };
    expect(storedTask({ ...legacy, startTime: "09:00" }, legacy).timeZone).toBe("Europe/London");
    expect(storedTask({ ...day, beginDate: today }, day).timeZone).toBe(zone);
  } finally { setRepeatSettings(); }
});

it("keeps the stored times when a shown card is saved, and the own zone of a day whose time was removed", () => {
  const card = { ...series, startTime: "01:00", originalDay: meeting.date!, shownDay: today };
  expect(storedTask(card, series)).toEqual(series);
  const removed = { ...series, startTime: "", occurrenceOverrides: { [meeting.date!]: { startTime: "" } } };
  expect(storedTask({ ...removed, startTime: "10:00" }, removed).timeZone).toBe(series.timeZone);
});

it("finds the next start, not one that has passed", async () => {
  const { nextRepeatStart } = await import("../src/app/timeZones");
  vi.useFakeTimers({ toFake: ["Date"] });
  try {
    vi.setSystemTime(new Date("2026-01-10T12:00-08:00"));
    const daily = { ...series, startTime: "09:00", recurrence: { frequency: "DAILY" as const } };
    expect(nextRepeatStart(daily)?.date).toBe("2026-01-11");
    expect(nextRepeatStart({ ...daily, startTime: "13:00" })?.date).toBe("2026-01-10");
  } finally { vi.useRealTimers(); }
});

it("covers two days of shift in order and keeps the 30-day limit by the day shown", () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  try {
    vi.setSystemTime(new Date("2026-02-15T12:00"));
    const daily = normalizeTask({ ...meeting, type: "RECURRING", date: undefined, beginDate: "2025-12-01", timeMode: "follow", recurrence: { frequency: "DAILY" } });
    const list = (task: Task, first: string, end: string, zone: string) => [...shownRepetitions(task, first, end, zone)].map(item => [item.originalDay, item.shownDay, item.startTime]);
    const far = { ...daily, id: "far", timeZone: "Pacific/Pago_Pago", startTime: "23:30" };
    expect(list(far, "2026-02-10", "2026-02-11", "Pacific/Kiritimati")).toEqual([["2026-02-08", "2026-02-10", "00:30"]]);
    const mixed = { ...daily, id: "mixed", startTime: "20:00", occurrenceOverrides: { "2026-02-10": { startTime: "22:00" }, "2026-02-11": { startTime: "00:30" } } };
    expect(list(mixed, "2026-02-11", "2026-02-12", "Europe/London").map(item => item[2])).toEqual(["06:00", "08:30"]);
    const old = { ...daily, id: "old", startTime: "22:00" };
    expect(list({ ...old, timeZone: zone }, "2026-01-14", "2026-01-20", zone)[0][1]).toBe("2026-01-16");
    expect(list(old, "2026-01-16", "2026-01-18", zone)[0]).toEqual(["2026-01-15", "2026-01-16", "01:00"]);
  } finally { vi.useRealTimers(); }
});

it("gives each of two repetitions on one shown day its own look", () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  try {
    vi.setSystemTime(new Date("2026-01-12T12:00"));
    const task = { ...series, trackCompletion: true, recurrence: { frequency: "DAILY" as const },
      occurrenceOverrides: { "2026-01-10": { completedAt: today + "T10:00:00Z" }, [today]: { startTime: "20:00" } } };
    const look = (day: string) => logic.taskLookForDate(task, today, "2026-01-12", day);
    expect([look("2026-01-10"), look(today)]).toEqual(["done", "missed"]);
  } finally { vi.useRealTimers(); }
});
