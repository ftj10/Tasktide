// INPUT: representative ICS calendar exports and planner task arrays
// OUTPUT: behavior coverage for task import and export
// EFFECT: Verifies ICS events convert into planner tasks and planner tasks produce valid ICS output
import { describe, expect, it, vi } from "vitest";

import i18n from "../src/i18n";
import { getTaskOccurrence } from "../src/app/tasks";
import { calendarImportMessage, mergeImportedTasks, parseIcsTasks, saveCalendarBatch, tasksToIcs } from "../src/app/ics";
import type { Task } from "../src/types";

describe("ICS import behavior", () => {
  it("converts one-time timed events into one-time tasks", () => {
    const result = parseIcsTasks(`BEGIN:VCALENDAR
BEGIN:VEVENT
UID:event-1@example.com
DTSTART:20260428T090000
DTEND:20260428T100000
SUMMARY:Sprint sync
DESCRIPTION:Team update
LOCATION:Room A
PRIORITY:3
END:VEVENT
END:VCALENDAR`);

    expect(result.skippedCount).toBe(0);
    expect(result.tasks).toHaveLength(1);
    expect(result.tasks[0]).toMatchObject({
      id: "ics-event-1-example-com",
      title: "Sprint sync",
      type: "ONCE",
      beginDate: "2026-04-28",
      date: "2026-04-28",
      startTime: "09:00",
      endTime: "10:00",
      description: "Team update",
      location: "Room A",
      emergency: 2,
    });
  });

  it("converts recurring events, exclusions, and overridden occurrences", () => {
    const result = parseIcsTasks(`BEGIN:VCALENDAR
BEGIN:VEVENT
UID:series-1@example.com
DTSTART;VALUE=DATE:20260428
SUMMARY:Pay rent
RRULE:FREQ=MONTHLY;INTERVAL=1;BYMONTHDAY=28;UNTIL=20260928
EXDATE;VALUE=DATE:20260628
END:VEVENT
BEGIN:VEVENT
UID:series-1@example.com
RECURRENCE-ID;VALUE=DATE:20260728
DTSTART;VALUE=DATE:20260728
SUMMARY:Pay rent early
DESCRIPTION:Adjusted for travel
END:VEVENT
END:VCALENDAR`);

    expect(result.skippedCount).toBe(0);
    expect(result.tasks).toHaveLength(1);
    expect(result.tasks[0]).toMatchObject({
      id: "ics-series-1-example-com",
      title: "Pay rent",
      type: "RECURRING",
      beginDate: "2026-04-28",
      recurrence: {
        frequency: "MONTHLY",
        interval: 1,
        monthDays: [28],
        until: "2026-09-28",
      },
    });
    expect(result.tasks[0].occurrenceOverrides?.["2026-06-28"]).toMatchObject({ deleted: true });
    expect(result.tasks[0].occurrenceOverrides?.["2026-07-28"]).toMatchObject({
      title: "Pay rent early",
      description: "Adjusted for travel",
      mapProvider: "google",
    });
  });

  it("converts multi-day all-day events into one task range", () => {
    const result = parseIcsTasks(`BEGIN:VCALENDAR
VERSION:2.0
CALSCALE:GREGORIAN
BEGIN:VEVENT
UID:123456@example.com
DTSTAMP:20260428T160000Z
DTSTART;VALUE=DATE:20260501
DTEND;VALUE=DATE:20260504
SUMMARY:My 3-Day Event
DESCRIPTION:Example event description
END:VEVENT
END:VCALENDAR`);

    expect(result.tasks).toHaveLength(1);
    expect(result.skippedCount).toBe(0);
    expect(result.tasks[0]).toMatchObject({
      title: "My 3-Day Event",
      beginDate: "2026-05-01",
      endDate: "2026-05-03",
      description: "Example event description",
    });
  });
});

describe("ICS export behavior", () => {
  const baseTask: Task = {
    id: "task-abc123",
    title: "Team standup",
    type: "ONCE",
    date: "2026-05-10",
    beginDate: "2026-05-10",
    startTime: "09:00",
    endTime: "09:30",
    description: "Daily sync",
    location: "Zoom",
    emergency: 2,
    completedAt: null,
    createdAt: "2026-05-01T00:00:00.000Z",
    updatedAt: "2026-05-01T00:00:00.000Z",
  };

  it("exports explanation lines with their original markers", () => {
    const description = "- Lesson\n> **Why**\n> More";
    const ics = tasksToIcs([{ ...baseTask, description }]);
    expect(ics).toContain("DESCRIPTION:- Lesson\\n> **Why**\\n> More");
    expect(parseIcsTasks(ics).tasks[0].description).toBe(description);
  });

  it("produces a valid VCALENDAR wrapper", () => {
    const ics = tasksToIcs([baseTask]);
    expect(ics).toContain("BEGIN:VCALENDAR");
    expect(ics).toContain("END:VCALENDAR");
    expect(ics).toContain("VERSION:2.0");
  });

  it("maps task fields to VEVENT properties", () => {
    const ics = tasksToIcs([baseTask]);
    expect(ics).toContain("BEGIN:VEVENT");
    expect(ics).toContain("END:VEVENT");
    expect(ics).toContain("UID:task-abc123");
    expect(ics).toContain("SUMMARY:Team standup");
    expect(ics).toContain("DESCRIPTION:Daily sync");
    expect(ics).toContain("LOCATION:Zoom");
    expect(ics).toContain("DTSTART:20260510T090000");
    expect(ics).toContain("DTEND:20260510T093000");
    expect(ics).toContain("STATUS:NEEDS-ACTION");
    expect(ics).toContain("PRIORITY:3");
  });

  it("sets STATUS:COMPLETED for completed tasks", () => {
    const completed: Task = { ...baseTask, completedAt: "2026-05-10T10:00:00.000Z" };
    const ics = tasksToIcs([completed]);
    expect(ics).toContain("STATUS:COMPLETED");
  });

  it("uses DATE format for all-day tasks", () => {
    const allDay: Task = {
      ...baseTask,
      startTime: undefined,
      endTime: undefined,
      date: "2026-05-15",
      beginDate: "2026-05-15",
    };
    const ics = tasksToIcs([allDay]);
    expect(ics).toContain("DTSTART;VALUE=DATE:20260515");
    expect(ics).toContain("DTEND;VALUE=DATE:20260516");
  });

  it("emits RRULE for recurring tasks", () => {
    const recurring: Task = {
      ...baseTask,
      id: "task-recurring",
      type: "RECURRING",
      date: undefined,
      beginDate: "2026-05-01",
      recurrence: { frequency: "WEEKLY", interval: 1, weekdays: [1, 3], until: "2026-07-31" },
    };
    const ics = tasksToIcs([recurring]);
    expect(ics).toContain("RRULE:FREQ=WEEKLY;BYDAY=MO,WE;UNTIL=20260731");
  });

  it("emits EXDATE for deleted occurrences", () => {
    const withDeleted: Task = {
      ...baseTask,
      id: "task-exdate",
      type: "RECURRING",
      date: undefined,
      beginDate: "2026-05-01",
      recurrence: { frequency: "DAILY", interval: 1 },
      occurrenceOverrides: { "2026-05-05": { deleted: true } },
    };
    const ics = tasksToIcs([withDeleted]);
    expect(ics).toContain("EXDATE:20260505T090000");
  });

  it("filters out completed tasks when filter is incomplete", () => {
    const completed: Task = { ...baseTask, id: "done", completedAt: "2026-05-10T10:00:00.000Z" };
    const active: Task = { ...baseTask, id: "active", completedAt: null };
    const ics = tasksToIcs([completed, active], { type: "incomplete" });
    expect(ics).toContain("UID:active");
    expect(ics).not.toContain("UID:done");
  });

  it("filters tasks by date range", () => {
    const inRange: Task = { ...baseTask, id: "in-range", date: "2026-06-15", beginDate: "2026-06-15" };
    const outOfRange: Task = { ...baseTask, id: "out", date: "2026-08-01", beginDate: "2026-08-01" };
    const ics = tasksToIcs([inRange, outOfRange], {
      type: "dateRange",
      startDate: "2026-06-01",
      endDate: "2026-06-30",
    });
    expect(ics).toContain("UID:in-range");
    expect(ics).not.toContain("UID:out");
  });

  it("escapes special characters in text fields", () => {
    const special: Task = {
      ...baseTask,
      title: "Task, with; special\\chars",
      description: "Line one\nLine two",
    };
    const ics = tasksToIcs([special]);
    expect(ics).toContain("SUMMARY:Task\\, with\\; special\\\\chars");
    expect(ics).toContain("DESCRIPTION:Line one\\nLine two");
  });
});

it("merges calendar content with current decisions and completion history", () => {
  const source = ["BEGIN:VCALENDAR", ...["class", "new", "undecided", "once"].flatMap(uid => [
    "BEGIN:VEVENT", "UID:" + uid, "SUMMARY:New title", "DTSTART:20260420T090000",
    ...(uid === "once" ? [] : ["RRULE:FREQ=DAILY", "EXDATE:20260422T090000"]), "END:VEVENT",
  ]), "END:VCALENDAR"].join("\r\n");
  const parsed = parseIcsTasks(source).tasks;
  const tick = "2026-04-20T10:00:00Z";
  const current = [
    { ...parsed[0], title: "Old", trackCompletion: true, occurrenceOverrides: {
      "2026-04-21": { completedAt: tick, description: "Old note" }, "2026-04-22": { completedAt: tick },
    } },
    { ...parsed[2], trackCompletion: undefined }, { ...parsed[3], completedAt: tick },
  ];
  const merged = mergeImportedTasks([...parsed, parsed[0]], current);
  expect(merged).toHaveLength(4);
  expect(merged[0]).toMatchObject({ title: "New title", trackCompletion: true });
  expect(merged[0].occurrenceOverrides?.["2026-04-21"]).toEqual({ completedAt: tick });
  expect(merged[0].occurrenceOverrides?.["2026-04-22"]).toMatchObject({ deleted: true, completedAt: tick });
  expect(merged[1].trackCompletion).toBe(false);
  expect(JSON.parse(JSON.stringify(merged[2]))).not.toHaveProperty("trackCompletion");
  expect(merged[3]).toMatchObject({ trackCompletion: true, completedAt: tick });
  expect(mergeImportedTasks(parsed, [])).toEqual(parsed);
  for (const [from, to] of [[current[0], parsed[3]], [current[2], parsed[0]]]) {
    expect(mergeImportedTasks([to], [{ ...from, id: to.id }])).toEqual([to]);
  }
});

it("excludes conflicting events from calendar writes and preserves valid planning fields", () => {
  const tasks = parseIcsTasks(["BEGIN:VCALENDAR", ...["A", "B"].flatMap(id => ["BEGIN:VEVENT", "UID:"+id, "SUMMARY:"+id,
    "DTSTART;VALUE=DATE:20261230", "DTEND;VALUE=DATE:20270102", "END:VEVENT"]), "END:VCALENDAR"].join("\r\n")).tasks;
  const previous = tasks.map((task, i) => ({ ...task, parentId: "p", deadline: i ? "2027-01-01" : "2026-12-31" }));
  const kept: string[] = [];
  const accepted = mergeImportedTasks(tasks, previous, kept);
  expect(kept).toEqual(["A"]);
  expect(accepted).toHaveLength(1);
  expect(accepted[0]).toMatchObject({ id: "ics-B", deadline: "2027-01-01", parentId: "p" });
});

it.each([["en", "A, B, C", "4 tasks were not changed"], ["zh", "A, B, C", "4 个任务保持不变"]])("names up to three unchanged tasks and counts more in %s", async (lang, names, counted) => {
  await i18n.changeLanguage(lang);
  const message = (kept: string[]) => calendarImportMessage(i18n.t, "a.ics", 2, 0, kept);
  expect(message([])).not.toContain("A");
  expect(message(["A", "B", "C"])).toContain(names);
  expect(message(["A", "B", "C", "D"])).toContain(counted);
  expect(message(["A", "B", "C", "D"])).not.toContain("A, B");
});

it("clears the deadline and the parent when an imported event starts repeating", () => {
  const calendar = (rule: string[]) => ["BEGIN:VCALENDAR", "BEGIN:VEVENT", "UID:x", "SUMMARY:Lab", "DTSTART;VALUE=DATE:20260420", ...rule, "END:VEVENT", "END:VCALENDAR"].join("\r\n");
  const once = { ...parseIcsTasks(calendar([])).tasks[0], deadline: "2026-04-21", parentId: "p" };
  const kept: string[] = [];
  const [weekly] = mergeImportedTasks(parseIcsTasks(calendar(["RRULE:FREQ=WEEKLY"])).tasks, [once], kept);
  expect(weekly).toMatchObject({ id: once.id, type: "RECURRING", deadline: null, parentId: null });
  expect(kept).toEqual([]);
});

it("re-imports the file schedule while keeping the travel choice, and sends zone and choice also when they are empty", async () => {
  const { tasks } = parseIcsTasks(["BEGIN:VCALENDAR", "BEGIN:VEVENT", "UID:x", "SUMMARY:Lab",
    "DTSTART;VALUE=DATE:20260420", "END:VEVENT", "END:VCALENDAR"].join("\r\n"));
  const [updated] = mergeImportedTasks(tasks, [{ ...tasks[0], startTime: "15:00",
    timeZone: "America/Toronto", timeMode: "keep" }]);
  const fetchMock = vi.fn<(url: string, request: RequestInit) => Promise<Response>>(async () => Response.json({ stored: true }));
  vi.stubGlobal("fetch", fetchMock);
  try {
    await saveCalendarBatch([...tasks, updated]);
    const sent = JSON.parse(String(fetchMock.mock.calls[0][1].body)).tasks;
    expect(sent).toMatchObject([
      { startTime: tasks[0].startTime, timeZone: null, timeMode: null },
      { startTime: tasks[0].startTime, timeZone: null, timeMode: "keep" },
    ]);
  } finally {
    vi.unstubAllGlobals();
  }
});

it.each([
  ["20260105", "DAILY;COUNT=1", "2026-01-05"],
  ["20260105", "DAILY;INTERVAL=2;COUNT=4", "2026-01-11"],
  ["20260105", "WEEKLY;BYDAY=WE,MO;INTERVAL=2;COUNT=3", "2026-01-19"],
  ["20260131", "MONTHLY;COUNT=3", "2026-05-31"],
  ["20260115", "MONTHLY;BYMONTHDAY=15,1;COUNT=2", "2026-02-01"],
  ["20240229", "YEARLY;COUNT=2", "2028-02-29"],
  ["20260105", "DAILY", null],
])("imports %s with %s before applying exclusions", (start, rule, until) => {
  const result = parseIcsTasks(`BEGIN:VCALENDAR
BEGIN:VEVENT
UID:counted
DTSTART;VALUE=DATE:${start}
SUMMARY:Walk
RRULE:FREQ=${rule}
EXDATE;VALUE=DATE:20260107
END:VEVENT
END:VCALENDAR`);
  expect(result.tasks[0].recurrence?.until).toBe(until);
});

it("counts partial first weeks and excludes skipped days without extending the series", () => {
  const [task] = parseIcsTasks(`BEGIN:VCALENDAR
BEGIN:VEVENT
UID:partial
DTSTART;VALUE=DATE:20260107
SUMMARY:Walk
RRULE:FREQ=WEEKLY;BYDAY=MO,WE;INTERVAL=2;COUNT=3
EXDATE;VALUE=DATE:20260119
END:VEVENT
END:VCALENDAR`).tasks;
  expect(task.recurrence?.until).toBe("2026-01-21");
  const days = ["05", "07", "12", "14", "19", "21", "26", "28"];
  expect(days.filter(day => getTaskOccurrence(task, "2026-01-" + day))).toEqual(["07", "21"]);
});
