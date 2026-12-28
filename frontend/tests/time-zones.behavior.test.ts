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

it.each(examples)("$name", ({ task, zone, expected, moment }) => {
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
