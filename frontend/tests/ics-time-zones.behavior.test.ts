// INPUT: calendar files with time zones, as Google, Outlook and Apple write them
// OUTPUT: tasks with the right moments, and files that other calendars read the same way
// EFFECT: Verifies import, repeated import and export across time zones
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { calendarImportMessage, mergeImportedTasks, parseIcsTasks, tasksToIcs } from "../src/app/ics";
import { normalizeTask, shownRepetitions } from "../src/app/tasks";
import { refreshTimeZone, setRepeatSettings, shownTask } from "../src/app/timeZones";
import i18n from "../src/i18n";
import type { Task } from "../src/types";

function moveTo(timeZone: string) {
  const spy = vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions")
    .mockReturnValue({ ...Intl.DateTimeFormat().resolvedOptions(), timeZone });
  refreshTimeZone();
  spy.mockRestore();
}
beforeEach(() => moveTo("America/Toronto"));
afterEach(() => { setRepeatSettings(); vi.useRealTimers(); refreshTimeZone(); });

const event = (...lines: string[]) => ["BEGIN:VEVENT", "UID:x", "SUMMARY:Meet", ...lines, "END:VEVENT"].join("\r\n");
const calendar = (...events: string[]) => ["BEGIN:VCALENDAR", "VERSION:2.0", ...events, "END:VCALENDAR"].join("\r\n");
const read = (...lines: string[]) => parseIcsTasks(calendar(event(...lines))).tasks[0];
const again = (saved: Task, ...lines: string[]) => mergeImportedTasks(parseIcsTasks(calendar(event(...lines)), [saved]).tasks, [saved])[0];
const LA = "America/Los_Angeles";

it.each([
  ["Google", "America/Los_Angeles", LA],
  ["Outlook", "Pacific Standard Time", LA],
  ["Outlook in British Columbia", "British Columbia Standard Time", "America/Vancouver"],
  ["a quoted name", '"Pacific Standard Time"', LA],
  ["Apple", "/mozilla.org/20050126_1/America/Los_Angeles", LA],
  ["three parts", "/freeassociation.sourceforge.net/America/Argentina/Buenos_Aires", "America/Argentina/Buenos_Aires"],
])("keeps the time zone of a file from %s", (_, name, timeZone) => {
  const task = read(`DTSTART;TZID=${name}:20270610T140000`, `DTEND;TZID=${name}:20270610T150000`);
  expect(task).toMatchObject({ type: "ONCE", date: "2027-06-10", startTime: "14:00", endTime: "15:00", timeZone, timeMode: null });
  if (timeZone === LA) expect(shownTask(task)).toMatchObject({ startTime: "17:00", endTime: "18:00" });
});

it("reads folded lines, other parameters and a start that comes last", () => {
  const task = read("RRULE:FREQ=WEEKLY", `EXDATE;TZID="America/Los_An\r\n geles":20270617T140000`, `DTSTART;VALUE=DATE-TIME;TZID=America/Los_Angeles:20270610T140000`);
  expect(task).toMatchObject({ type: "RECURRING", timeZone: LA, timeMode: "follow", recurrence: { weekdays: [4] },
    occurrenceOverrides: { "2027-06-17": { deleted: true } } });
});

it("imports an unknown zone as written, counts it and says so", async () => {
  const outlook = 'TZID="(UTC-08:00) Pacific Time (US & Canada)"';
  const file = parseIcsTasks(calendar(event(`DTSTART;${outlook}:20270610T140000`), event("UID:y", "DTSTART;TZID=Customized Time Zone:20270610T140000", "RRULE:FREQ=DAILY")));
  expect(file.unknownZones).toBe(2);
  expect(file.tasks).toMatchObject([{ startTime: "14:00", timeZone: "America/Toronto", timeMode: "keep" },
    { startTime: "14:00", timeZone: "America/Toronto", timeMode: null }]);
  for (const [language, one, many] of [["en", "1 event has", "2 events have"], ["zh", "1 个事件", "2 个事件"]]) {
    await i18n.changeLanguage(language);
    expect(calendarImportMessage(i18n.t, "a.ics", 3, 0, [], 1)).toContain(one);
    expect(calendarImportMessage(i18n.t, "a.ics", 3, 1, ["A"], 2)).toContain(many);
    expect(calendarImportMessage(i18n.t, "a.ics", 3, 0, [])).not.toMatch(/time zone|时区/);
  }
});

it("keeps text with unusual line separators and reads the zone names of Exchange", () => {
  expect(read("DTSTART:20270610T140000", "DESCRIPTION:One\u2028Two: three", 'X-A;B="a\u2029b":c')).toMatchObject({ title: "Meet", description: "One\u2028Two: three" });
  for (const name of ["tzone://Microsoft/Utc", '"tzone://Microsoft/Utc"']) expect(read(`DTSTART;TZID=${name}:20270610T180000`)).toMatchObject({ startTime: "14:00", timeZone: "America/Toronto", timeMode: null });
});

it("counts an offset as an unknown zone, because the server does not store one", () => {
  const file = parseIcsTasks(calendar(event('DTSTART;TZID="+08:00":20270610T140000')));
  expect(file.unknownZones).toBe(1);
  expect(file.tasks[0]).toMatchObject({ startTime: "14:00", timeZone: "America/Toronto", timeMode: "keep" });
});

it("gives events without a zone the zone of here, and all-day events none", () => {
  expect(read("DTSTART:20270610T140000")).toMatchObject({ startTime: "14:00", timeZone: "America/Toronto", timeMode: "keep" });
  expect(read("DTSTART:20270610T140000", "RRULE:FREQ=DAILY")).toMatchObject({ timeZone: "America/Toronto", timeMode: null });
  expect(read("DTSTART;VALUE=DATE:20270610")).toMatchObject({ startTime: "", timeZone: null, timeMode: null });
});

it("follows only repeating events from another zone, also under an older name", () => {
  const weekly = (zone: string) => read(`DTSTART;TZID=${zone}:20270610T140000`, "RRULE:FREQ=WEEKLY;BYDAY=TH");
  expect(weekly(LA)).toMatchObject({ timeZone: LA, timeMode: "follow" });
  expect(weekly("America/Toronto")).toMatchObject({ timeZone: "America/Toronto", timeMode: null });
  moveTo("Asia/Kolkata");
  expect(weekly("Asia/Calcutta")).toMatchObject({ timeZone: "Asia/Kolkata", timeMode: null });
});

it("turns UTC into the time of here and moves the days of a rule with it", () => {
  expect(read("DTSTART:20270610T020000Z", "DTEND:20270610T030000Z")).toMatchObject({ date: "2027-06-09", startTime: "22:00", endTime: "23:00", timeZone: "America/Toronto", timeMode: null });
  expect(read("DTSTART;TZID=Etc/UTC:20270610T180000")).toMatchObject({ startTime: "14:00", timeZone: "America/Toronto" });
  expect(read("DTSTART:20270614T020000Z", "RRULE:FREQ=WEEKLY;BYDAY=MO,WE;UNTIL=20270701T015900Z", "EXDATE:20270616T020000Z")).toMatchObject({
    beginDate: "2027-06-13", timeZone: "America/Toronto", timeMode: null, recurrence: { weekdays: [2, 7], until: "2027-06-29" },
    occurrenceOverrides: { "2027-06-15": { deleted: true } } });
  expect(read("DTSTART:20270610T020000Z", "RRULE:FREQ=MONTHLY;BYMONTHDAY=10,15").recurrence?.monthDays).toEqual([9, 14]);
  moveTo("Asia/Shanghai");
  expect(read("DTSTART:20270613T200000Z", "RRULE:FREQ=WEEKLY;BYDAY=SU")).toMatchObject({ beginDate: "2027-06-14", recurrence: { weekdays: [1] } });
});

it("keeps monthly UTC events in UTC when their days here fall into another month", () => {
  const days = (first: string, last: string, ...lines: string[]) => [...shownRepetitions(read(...lines), first, last)].map(({ shownDay, startTime }) => `${shownDay} ${startTime}`);
  const first = ["DTSTART:20270615T020000Z", "RRULE:FREQ=MONTHLY;BYMONTHDAY=1,15"];
  expect(read(...first)).toMatchObject({ timeZone: "UTC", timeMode: "follow", recurrence: { monthDays: [1, 15] } });
  expect(days("2027-06-30", "2027-08-01", ...first)).toEqual(["2027-06-30 22:00", "2027-07-14 22:00", "2027-07-31 22:00"]);
  const saved = { ...read(...first), timeMode: "keep" as const };
  moveTo("Asia/Shanghai");
  expect(again(saved, ...first)).toMatchObject({ timeZone: "UTC", timeMode: "keep" });
  expect(read(...first)).toMatchObject({ timeZone: "Asia/Shanghai", timeMode: null, recurrence: { monthDays: [1, 15] } });
  expect(days("2027-02-01", "2027-03-31", "DTSTART:20270128T200000Z", "RRULE:FREQ=MONTHLY")).toEqual(["2027-03-01 04:00", "2027-03-29 04:00"]);
});

it("keeps monthly UTC events right when they are imported again elsewhere or move to another month", () => {
  const monthly = (start: string, days: string) => ["DTSTART:" + start, "RRULE:FREQ=MONTHLY;BYMONTHDAY=" + days];
  moveTo("Asia/Shanghai");
  const saved = read(...monthly("20270615T020000Z", "1,15"));
  moveTo("America/Toronto");
  expect(again(saved, ...monthly("20270615T020000Z", "1,15"))).toMatchObject({ startTime: "10:00", timeZone: "Asia/Shanghai", timeMode: null, recurrence: { monthDays: [1, 15] } });
  const here = read(...monthly("20270615T020000Z", "15"));
  expect(here).toMatchObject({ timeZone: "America/Toronto", recurrence: { monthDays: [14] } });
  for (const next of [monthly("20270601T020000Z", "1"), monthly("20270615T020000Z", "1,15")]) expect(again(here, ...next)).toMatchObject({ startTime: "02:00", timeZone: "UTC", timeMode: "follow" });
  expect(again({ ...read(...monthly("20270601T020000Z", "1")), timeMode: null }, ...monthly("20270601T020000Z", "1"))).toMatchObject({ timeZone: "UTC", timeMode: null });
});

it("keeps ticks and the shown time when a monthly event moves into UTC", () => {
  const monthly = (days: string, day = "15") => [`DTSTART:202706${day}T020000Z`, "RRULE:FREQ=MONTHLY;BYMONTHDAY=" + days];
  const tick = { completedAt: "2027-06-15T03:00:00Z" };
  const saved = { ...read(...monthly("15")), timeMode: "keep" as const, occurrenceOverrides: { "2027-06-14": tick } };
  const moved = again(saved, ...monthly("1,15"));
  expect(moved).toMatchObject({ timeZone: "UTC", timeMode: "follow", occurrenceOverrides: { "2027-06-15": tick } });
  expect(moved.occurrenceOverrides).not.toHaveProperty("2027-06-14");
  expect(again({ ...read("DTSTART:20270601T020000Z"), timeMode: "keep" }, ...monthly("1", "01"))).toMatchObject({ timeZone: "UTC", timeMode: "follow" });
});

it("imports over a saved task whose zone this browser does not know", () => {
  const saved = { ...read("DTSTART:20270610T140000Z", "RRULE:FREQ=WEEKLY"), timeZone: "Mars/Base" };
  expect(again(saved, "DTSTART:20270610T140000Z", "RRULE:FREQ=WEEKLY")).toMatchObject({ startTime: "10:00", timeZone: "America/Toronto" });
  expect(again(saved, "DTSTART:20270610T100000", "RRULE:FREQ=WEEKLY;UNTIL=20270710T140000Z")).toMatchObject({ startTime: "10:00", timeZone: "Mars/Base" });
});

it("finds the excluded and changed days of a UTC event after the clocks have changed", () => {
  const { tasks } = parseIcsTasks(calendar(
    event("DTSTART:20270104T043000Z", "RRULE:FREQ=WEEKLY;BYDAY=MO", "EXDATE:20270322T043000Z", "EXDATE;TZID=Europe/London:20270405T053000"),
    event("RECURRENCE-ID:20270329T043000Z", "DTSTART:20270329T053000Z", "SUMMARY:Later")));
  expect(tasks[0]).toMatchObject({ beginDate: "2027-01-03", startTime: "23:30", recurrence: { weekdays: [7] },
    occurrenceOverrides: { "2027-03-21": { deleted: true }, "2027-04-04": { deleted: true }, "2027-03-28": { title: "Later" } } });
});

it.each(["America/Toronto", "Europe/Berlin", "Asia/Shanghai", "Australia/Sydney"])("keeps changed days of a UTC event on their repetition all year in %s", zone => {
  moveTo(zone);
  for (const time of ["0430", "1130", "1330", "2230"]) {
    const start = Date.parse(`2027-01-04T${time.slice(0, 2)}:${time.slice(2)}:00Z`);
    const stamp = (week: number, minutes = 0) => new Date(start + week * 7 * 864e5 + minutes * 6e4).toISOString().replace(/[-:]|\.000/g, "");
    const task = parseIcsTasks(calendar(event("DTSTART:" + stamp(0), "DTEND:" + stamp(0, 15), "RRULE:FREQ=WEEKLY"),
      ...Array.from({ length: 50 }, (_, week) => event("RECURRENCE-ID:" + stamp(week + 1), "DTSTART:" + stamp(week + 1), "DTEND:" + stamp(week + 1, 10), "SUMMARY:Other")))).tasks[0];
    const days = [...shownRepetitions(task, "2027-01-08", "2027-12-24")];
    expect(days).toHaveLength(50);
    expect(new Set(days.map(({ title, startTime, endTime }) => `${title} ${startTime} ${endTime! > startTime!}`))).toEqual(new Set([`Other ${task.startTime} true`]));
  }
});

it("moves ticks with the event on a device that is set to UTC", () => {
  const saved = { ...read("DTSTART:20270614T020000Z", "RRULE:FREQ=WEEKLY;BYDAY=MO"), occurrenceOverrides: { "2027-06-13": { completedAt: "2027-06-14T03:00:00Z" } } };
  moveTo("UTC");
  expect(again(saved, "DTSTART:20270614T030000Z", "RRULE:FREQ=WEEKLY;BYDAY=MO").occurrenceOverrides).toHaveProperty("2027-06-14");
});

it("excludes the written day of an all-day series", () => {
  for (const line of ["EXDATE:20270609T000000Z", "EXDATE;TZID=Europe/Berlin:20270609T000000", "EXDATE;VALUE=DATE:20270609"])
    expect(read("DTSTART;VALUE=DATE:20270607", "RRULE:FREQ=DAILY", line).occurrenceOverrides).toEqual({ "2027-06-09": expect.objectContaining({ deleted: true }) });
});

it("keeps the exact moment of a UTC event in the hour that comes twice", () => {
  const late = read("DTSTART:20271107T063000Z", "DTEND:20271107T073000Z");
  expect(late).toMatchObject({ startTime: "06:30", timeZone: "UTC", timeMode: null });
  expect(shownTask(late)).toMatchObject({ date: "2027-11-07", startTime: "01:30", endTime: "02:30" });
  expect(tasksToIcs([late])).toContain("DTSTART:20271107T063000Z");
  expect(read("DTSTART:20271107T043000Z", "DTEND:20271107T063000Z")).toMatchObject({ timeZone: "UTC" });
  expect(read("DTSTART:20271107T053000Z")).toMatchObject({ startTime: "01:30", timeZone: "America/Toronto" });
});

it("keeps the user's choice on a device that is set to UTC", () => {
  const saved = { ...read("DTSTART:20270610T140000Z"), timeMode: "keep" as const };
  moveTo("UTC");
  expect(again(saved, "DTSTART:20270610T150000Z")).toMatchObject({ startTime: "15:00", timeZone: "UTC", timeMode: "keep" });
});

it("counts an unknown zone of a changed day", () => {
  expect(parseIcsTasks(calendar(event(`DTSTART;TZID=${LA}:20270607T090000`, "RRULE:FREQ=WEEKLY"),
    event(`RECURRENCE-ID;TZID=${LA}:20270614T090000`, "DTSTART;TZID=Customized Time Zone:20270614T100000"))).unknownZones).toBe(1);
});

it("never writes an end before the start when the clocks change", () => {
  const file = tasksToIcs([once({ date: "2027-03-14", startTime: "02:30", endTime: "03:15" })]);
  expect(file).toContain("DTSTART:20270314T103000Z\r\nDTEND:20270314T103000Z");
});

it("does not invent days for a monthly UTC event at the end of a month", () => {
  for (const day of ["29", "30", "31"]) expect(read(`DTSTART:202701${day}T020000Z`, "RRULE:FREQ=MONTHLY")).toMatchObject({ timeZone: "UTC", timeMode: "follow", recurrence: { monthDays: [Number(day)] } });
  expect(read("DTSTART:20270128T020000Z", "RRULE:FREQ=MONTHLY")).toMatchObject({ timeZone: "America/Toronto", recurrence: { monthDays: [27] } });
  expect(read("DTSTART:20270131T180000Z", "RRULE:FREQ=MONTHLY")).toMatchObject({ timeZone: "America/Toronto", recurrence: { monthDays: [31] } });
});

it("takes a UTC event that starts repeating after a flight into the zone of here", () => {
  const once = read("DTSTART:20270610T140000Z");
  moveTo("Europe/Berlin");
  expect(again(once, "DTSTART:20270610T140000Z", "RRULE:FREQ=WEEKLY")).toMatchObject({ startTime: "16:00", timeZone: "Europe/Berlin", timeMode: null });
});

it("includes the last day of a UTC event after the clocks have changed", () => {
  const until = (...lines: string[]) => read(...lines).recurrence?.until;
  expect(until("DTSTART:20260615T140000Z", "RRULE:FREQ=WEEKLY;UNTIL=20261214T140000Z")).toBe("2026-12-14");
  expect(until("DTSTART:20260615T140000Z", "RRULE:FREQ=WEEKLY;UNTIL=20261214T135900Z")).toBe("2026-12-13");
  expect(until("DTSTART:20260616T020000Z", "RRULE:FREQ=WEEKLY;UNTIL=20261215T020000Z")).toBe("2026-12-14");
});

it("reads the last possible year as no end and leaves out such an event", () => {
  moveTo("Asia/Shanghai");
  for (const last of ["99991231T235959Z", "99991231"]) expect(read("DTSTART:20270610T060000Z", "RRULE:FREQ=DAILY;UNTIL=" + last).recurrence?.until).toBeNull();
  expect(parseIcsTasks(calendar(event("DTSTART:99991231T235900Z")))).toMatchObject({ tasks: [], skippedCount: 1 });
});

it("gives a changed day no end that the file does not have", () => {
  const day = (...lines: string[]) => parseIcsTasks(calendar(event("DTSTART:20270607T200000", "DTEND:20270607T210000", "RRULE:FREQ=DAILY"),
    event("RECURRENCE-ID:20270609T200000", ...lines))).tasks[0].occurrenceOverrides?.["2027-06-09"];
  expect(day("DTSTART:20270609T233000", "DTEND:20270610T003000")).toMatchObject({ startTime: "23:30", endTime: "" });
  expect(day("DTSTART;VALUE=DATE:20270609")).toMatchObject({ startTime: "", endTime: "" });
  const allDay = parseIcsTasks(calendar(event("DTSTART;VALUE=DATE:20270607", "RRULE:FREQ=DAILY"), event("RECURRENCE-ID;VALUE=DATE:20270609", "DTSTART;VALUE=DATE:20270609")));
  expect(allDay.tasks[0].occurrenceOverrides?.["2027-06-09"]).not.toHaveProperty("startTime");
});

it("takes the zone of a changed day when the series has no time", () => {
  const { tasks } = parseIcsTasks(calendar(event("DTSTART;VALUE=DATE:20270607", "RRULE:FREQ=DAILY"),
    event("RECURRENCE-ID;VALUE=DATE:20270609", `DTSTART;TZID=${LA}:20270609T090000`)));
  expect(tasks[0]).toMatchObject({ startTime: "", timeZone: LA, timeMode: "follow", occurrenceOverrides: { "2027-06-09": { startTime: "09:00" } } });
});

it("uses the clock of the device when it has no known time zone", () => {
  moveTo("Etc/Unknown");
  const day = new Date("2027-06-10T18:00Z");
  expect(read("DTSTART:20270610T180000Z")).toMatchObject({ startTime: `${String(day.getHours()).padStart(2, "0")}:00`, timeZone: null });
});

it("brings excluded and changed days, the end and the last day into the zone of the series", () => {
  const { tasks } = parseIcsTasks(calendar(
    event(`DTSTART;TZID=${LA}:20270607T200000`, "DTEND:20270608T040000Z", "RRULE:FREQ=DAILY;UNTIL=20270613T030000Z", "EXDATE:20270609T030000Z"),
    event("RECURRENCE-ID:20270610T030000Z", "DTSTART;TZID=America/Toronto:20270610T001500", "DTEND;TZID=America/Toronto:20270610T011500", "SUMMARY:Late")));
  expect(tasks[0]).toMatchObject({ startTime: "20:00", endTime: "21:00", recurrence: { until: "2027-06-12" },
    occurrenceOverrides: { "2027-06-08": { deleted: true }, "2027-06-09": { title: "Late", startTime: "21:15", endTime: "22:15" } } });
  const until = (value: string) => read(`DTSTART;TZID=${LA}:20270607T200000`, "RRULE:FREQ=DAILY;UNTIL=" + value).recurrence?.until;
  expect([until("20270613"), until("20270613T000000"), until("20270613T025900Z")]).toEqual(["2027-06-13", "2027-06-12", "2027-06-11"]);
});

it("keeps the end of a one-time event over midnight, but no end before the start", () => {
  expect(read(`DTSTART;TZID=${LA}:20270610T220000`, `DTEND;TZID=${LA}:20270611T010000`)).toMatchObject({ date: "2027-06-10", endDate: "2027-06-11", startTime: "22:00", endTime: "01:00" });
  expect(read("DTSTART:20270610T220000", "DTEND:20270609T010000")).toMatchObject({ endDate: "2027-06-10", endTime: "" });
  expect(read("DTSTART:20270610T220000", "DTEND:20270611T010000", "RRULE:FREQ=DAILY").endTime).toBe("");
});

it("keeps the user's choice when the same calendar is imported again", () => {
  const zoned = [`DTSTART;TZID=${LA}:20270610T140000`];
  const weekly = [...zoned, "RRULE:FREQ=WEEKLY"];
  for (const timeMode of ["keep", null] as const) expect(again({ ...read(...zoned), timeMode }, ...zoned)).toMatchObject({ timeZone: LA, timeMode });
  for (const timeMode of ["keep", "follow", null] as const) expect(again({ ...read(...weekly), timeMode }, ...weekly)).toMatchObject({ timeZone: LA, timeMode });
  const old = { timeZone: null, timeMode: null };
  expect(again({ ...read(...weekly), ...old }, ...weekly)).toMatchObject({ timeZone: LA, timeMode: "follow" });
  expect(again({ ...read(...weekly), ...old, timeMode: "keep" }, ...weekly).timeMode).toBe("keep");
  expect(again({ ...read(...zoned), ...old, startTime: "" }, "DTSTART:20270610T140000")).toMatchObject({ timeZone: "America/Toronto", timeMode: "keep" });
});

it("keeps the clock time that the user chose when an event starts or stops repeating", () => {
  const zoned = [`DTSTART;TZID=${LA}:20270610T140000`];
  const weekly = [...zoned, "RRULE:FREQ=WEEKLY"];
  for (const [from, to] of [[zoned, weekly], [weekly, zoned]]) expect(again({ ...read(...from), timeMode: "keep" }, ...to).timeMode).toBe("keep");
  expect(again(read(...zoned), ...weekly).timeMode).toBe("follow");
  expect(again(read(...weekly), ...zoned).timeMode).toBeNull();
});

it("does not move an event without a zone, or a UTC one, when it is imported again somewhere else", () => {
  const plain = ["DTSTART:20270610T140000", "RRULE:FREQ=WEEKLY"];
  const utc = ["DTSTART:20270611T013000Z", "DTEND:20270611T023000Z"];
  const [series, once] = [{ ...read(...plain), timeMode: "follow" as const }, { ...read(...utc), deadline: "2027-06-10" }];
  const repeating = read(...utc, "RRULE:FREQ=WEEKLY;BYDAY=FR");
  const old = { ...series, timeZone: null };
  moveTo("Asia/Shanghai");
  expect(again(series, ...plain)).toMatchObject({ startTime: "14:00", timeZone: "America/Toronto", timeMode: "follow" });
  expect(again(old, ...plain)).toMatchObject({ startTime: "14:00", timeZone: null });
  expect(again(once, ...utc)).toMatchObject({ date: "2027-06-10", startTime: "21:30", timeZone: "America/Toronto", deadline: "2027-06-10" });
  expect(again(repeating, ...utc, "RRULE:FREQ=WEEKLY;BYDAY=FR")).toMatchObject({ beginDate: "2027-06-10", startTime: "21:30", timeZone: "America/Toronto", recurrence: { weekdays: [4] } });
});

it("takes a changed UTC event into the zone of here", () => {
  const series = read("DTSTART:20270610T140000Z", "RRULE:FREQ=WEEKLY");
  const once = { ...read("DTSTART:20270610T140000Z"), timeMode: "keep" as const };
  moveTo("Europe/Berlin");
  expect(again(series, "DTSTART:20270610T150000Z", "RRULE:FREQ=WEEKLY")).toMatchObject({ startTime: "17:00", timeZone: "Europe/Berlin", timeMode: null });
  expect(again(once, "DTSTART:20270610T150000Z")).toMatchObject({ startTime: "17:00", timeZone: "Europe/Berlin", timeMode: "keep" });
  expect(again(once, "DTSTART:20270610T140000Z", "DTEND:20270610T160000Z")).toMatchObject({ startTime: "10:00", endTime: "12:00", timeZone: "America/Toronto" });
});

const base = { title: "Meet", createdAt: "", updatedAt: "" };
const once = (fields: Partial<Task>) => normalizeTask({ ...base, id: "o", type: "ONCE", date: "2027-06-10", timeZone: LA, startTime: "22:00", ...fields });
const series = (fields: Partial<Task>) => normalizeTask({ ...base, id: "s", type: "RECURRING", beginDate: "2027-03-01", timeZone: LA, timeMode: "follow",
  startTime: "20:00", endTime: "21:00", recurrence: { frequency: "WEEKLY", interval: 1, weekdays: [1], until: "2027-04-12" }, ...fields });

it("writes the moment of one-time tasks and the zone of repeating ones that follow", () => {
  const file = tasksToIcs([once({ endDate: "2027-06-11", endTime: "01:00" }), series({ occurrenceOverrides: { "2027-03-08": { deleted: true }, "2027-03-15": { startTime: "09:00", endTime: "10:00" } } })]).split("\r\n");
  for (const line of ["DTSTART:20270611T050000Z", "DTEND:20270611T080000Z", `DTSTART;TZID=${LA}:20270301T200000`, `DTEND;TZID=${LA}:20270301T210000`,
    `EXDATE;TZID=${LA}:20270308T200000`, `RECURRENCE-ID;TZID=${LA}:20270315T200000`, `DTSTART;TZID=${LA}:20270315T090000`,
    "RRULE:FREQ=WEEKLY;BYDAY=MO;UNTIL=20270413T065900Z"]) expect(file).toContain(line);
});

it("writes tasks that keep their clock time without a zone", () => {
  const keep = { timeMode: "keep" as const };
  const file = tasksToIcs([once({ ...keep, endTime: "24:00" }), series({ ...keep, occurrenceOverrides: { "2027-03-15": { startTime: "09:00" } } }), series({ timeMode: null })]);
  expect(file).not.toMatch(/TZID|T\d{6}Z(?<!DTSTAMP:\d{8}T\d{6}Z)/);
  for (const line of ["DTSTART:20270610T220000", "DTEND:20270611T000000", "RECURRENCE-ID:20270315T200000", "DTSTART:20270315T090000", "UNTIL=20270412"]) expect(file).toContain(line);
  setRepeatSettings({ repeatTimes: "follow", repeatTimeZone: "Europe/London" });
  expect(tasksToIcs([series({ timeMode: null, timeZone: null })])).toContain("DTSTART;TZID=Europe/London:20270301T200000");
  expect(tasksToIcs([series({ startTime: "", endTime: "", occurrenceOverrides: { "2027-03-15": { startTime: "09:00" } } })])).toContain("RECURRENCE-ID;VALUE=DATE:20270315");
});

it("writes a series without its zone when this browser does not know it", () => {
  const file = tasksToIcs([series({ timeZone: "Mars/Base" }), once({})]);
  expect(file).toContain("DTSTART:20270301T200000");
  expect(file).toContain("UNTIL=20270412\r\n");
  expect(file).toContain("DTSTART:20270611T050000Z");
});

it("writes the last day of an all-day series as a day", () => {
  setRepeatSettings({ repeatTimes: "follow", repeatTimeZone: "Europe/London" });
  expect(tasksToIcs([series({ startTime: "", endTime: "", timeZone: null, timeMode: null })])).toContain("UNTIL=20270412\r\n");
});

it("filters one-time tasks by the day shown here", () => {
  const range = (day: string) => tasksToIcs([once({})], { type: "dateRange", startDate: day, endDate: day }).includes("BEGIN:VEVENT");
  expect([range("2027-06-10"), range("2027-06-11")]).toEqual([false, true]);
});

it.each(["America/Toronto", "Europe/Berlin", "Asia/Shanghai"])("gives the same moments after exporting and importing in %s", zone => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2027-03-20T12:00Z"));
  const tasks = [once({ endDate: "2027-06-11", endTime: "01:00" }), once({ id: "p", date: "2027-03-14", startTime: "02:30", endTime: "04:00" }),
    series({ occurrenceOverrides: { "2027-03-08": { deleted: true }, "2027-03-15": { startTime: "23:15", endTime: "23:45" } } })];
  const file = tasksToIcs(tasks);
  moveTo(zone);
  const imported = parseIcsTasks(file).tasks;
  const see = (task: Task) => {
    const shown = shownTask(task);
    return task.type === "ONCE" ? [shown.date, shown.startTime, shown.endDate, shown.endTime]
      : [...shownRepetitions(task, "2027-03-01", "2027-05-01")].map(item => [item.originalDay, item.shownDay, item.startTime, item.endTime]);
  };
  expect(imported.map(see)).toEqual(tasks.map(see));
  expect(see(tasks[2])).toHaveLength(6);
});

it("keeps the clock time of a kept task after exporting and importing somewhere else", () => {
  const file = tasksToIcs([once({ timeMode: "keep" })]);
  moveTo("Europe/Berlin");
  expect(shownTask(parseIcsTasks(file).tasks[0])).toMatchObject({ date: "2027-06-10", startTime: "22:00", timeMode: "keep" });
});

it("keeps only the task reminder across repeated imports and changes of frequency", () => {
  const start = "DTSTART:20270610T140000";
  const daily = "RRULE:FREQ=DAILY";
  const first = read(start);
  const saved = { ...first, deadline: "2027-06-12", deadlineNotice: 7 as const };
  expect(again(again(saved, start), start)).toMatchObject({ deadlineNotice: 7 });
  expect(again(saved, start, daily).deadlineNotice ?? null).toBeNull();
  expect(first.notifyBefore ?? null).toBeNull();
  const series = again({ ...first, notifyBefore: 0 }, start, daily);
  expect(series.notifyBefore).toBe(0);
  const updated = again({ ...series, occurrenceOverrides: { "2027-06-11": { notifyBefore: -1 } } }, start, daily);
  expect(updated.occurrenceOverrides).toEqual({});
  expect(again(updated, start).notifyBefore).toBe(0);
  expect(again(updated, "DTSTART;VALUE=DATE:20270610").notifyBefore).toBeNull();
});
