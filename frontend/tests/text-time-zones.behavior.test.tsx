// INPUT: AI answers and syllabus drafts of a person whose tasks follow other time zones
// OUTPUT: changes that hit the right day and moment, and a review that names the zone
// EFFECT: Verifies "Add or change with AI" and the syllabus import across time zones
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { buildPrompt, buildSnapshot, type TextDraft } from "../src/app/changePrompt";
import { transformDraft, type SyllabusTaskDraft } from "../src/app/syllabusSchema";
import { applyChanges, checkRows, parseAnswer, type ChangeRow } from "../src/app/textChanges";
import { newOneTimeTask, normalizeTask } from "../src/app/tasks";
import { refreshTimeZone, setRepeatSettings, shownTask } from "../src/app/timeZones";
import { exampleContent } from "../src/app/training";
import { useCalendarImport } from "../src/components/useCalendarImport";
import { TextChangesReview } from "../src/components/TextChangesReview";
import i18n from "../src/i18n";
import type { Task } from "../src/types";
import { renderWithProviders } from "./test-utils";

const today = "2027-01-13";
function moveTo(timeZone: string) {
  const spy = vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions")
    .mockReturnValue({ ...Intl.DateTimeFormat().resolvedOptions(), timeZone });
  refreshTimeZone();
  spy.mockRestore();
}
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2027-01-13T17:00Z"));
  moveTo("America/Toronto");
  await i18n.changeLanguage("en");
});
afterEach(() => { setRepeatSettings(); vi.useRealTimers(); refreshTimeZone(); });

const LA = "America/Los_Angeles";
const call: Task = { ...newOneTimeTask("2027-01-20", "Call"), id: "call", startTime: "14:00", endTime: "15:00", timeZone: LA, timeMode: null };
const late = normalizeTask({ id: "late", title: "Late call", type: "RECURRING", beginDate: "2027-01-01", createdAt: "", updatedAt: "", trackCompletion: true,
  startTime: "22:00", endTime: "23:00", timeZone: LA, timeMode: "follow", recurrence: { frequency: "DAILY", interval: 1, until: null } });
function read(changes: unknown[], tasks: Task[]) {
  const parsed = parseAnswer(JSON.stringify({ list: "abcd", changes }), { code: "abcd", tasks }, tasks, today);
  if ("error" in parsed) throw Error(parsed.error);
  return parsed.rows;
}
const promptFor = (tasks: Task[]) => buildPrompt("Move it", today, { snapshot: buildSnapshot(tasks, today), tasks });
const edit = (set: object) => ({ action: "edit", task: "T1", set });
const apply = (change: object, task: Task) => applyChanges([task], read([change], [task]), today)[0];
const problems = (change: object, task: Task) => checkRows(read([change], [task]), [task], today).get("0")!.problems.map(({ key }) => key.split(".").at(-1));
const added = (change: object) => applyChanges([], read([{ action: "add", title: "New", ...change }], []), today)[0];

it("adds tasks in the time of here, with the choice from the answer", () => {
  const timed = { date: "2027-01-20", startTime: "08:00" };
  const repeat = { every: "day" };
  for (const [change, timeMode] of [[{}, null], [{ travel: "keep" }, "keep"], [{ travel: "follow" }, null], [{ travel: null }, null],
    [{ repeat }, null], [{ repeat, travel: "keep" }, "keep"], [{ repeat, travel: "follow" }, "follow"]] as const) {
    expect(added({ ...timed, ...change })).toMatchObject({ startTime: "08:00", timeZone: "America/Toronto", timeMode });
  }
  const refused = (change: object) => read([{ action: "add", title: "New", ...change }], [])[0].problems;
  expect(refused({ date: "2027-01-20", travel: "keep" })).toEqual([{ key: "textChanges.problem.needsTime", field: "travel", value: undefined }]);
  expect(refused({ ...timed, travel: "stay" })).toMatchObject([{ key: "textChanges.problem.value", field: "travel", value: "stay" }]);
});

it("changes only the choice of a one-time task, as the editor does", () => {
  const kept = apply(edit({ travel: "keep" }), call);
  expect(kept).toMatchObject({ date: "2027-01-20", startTime: "14:00", endTime: "15:00", timeZone: LA, timeMode: "keep" });
  expect(shownTask(kept).startTime).toBe("14:00");
  for (const travel of ["follow", null]) {
    const following = apply(edit({ travel }), kept);
    expect(following).toMatchObject({ startTime: "14:00", timeZone: LA, timeMode: null });
    expect(shownTask(following).startTime).toBe("17:00");
  }
  expect(apply(edit({ travel: "follow" }), { ...call, timeZone: null })).toMatchObject({ startTime: "14:00", timeZone: "America/Toronto", timeMode: null });
  expect(problems(edit({ travel: "follow" }), call)).toEqual(["unchanged"]);
  expect(problems(edit({ travel: "keep" }), { ...call, timeZone: null })).toEqual(["unchanged"]);
});

it("takes new times of a one-time task as times of here", () => {
  expect(apply(edit({ startTime: "10:00", endTime: "11:00" }), call)).toMatchObject({ startTime: "10:00", timeZone: "America/Toronto", timeMode: null });
  expect(apply(edit({ startTime: "10:00", endTime: "11:00", travel: "keep" }), call)).toMatchObject({ startTime: "10:00", timeZone: "America/Toronto", timeMode: "keep" });
  expect(apply(edit({ date: "2027-01-21", travel: "keep" }), call)).toMatchObject({ date: "2027-01-21", startTime: "17:00", timeZone: "America/Toronto", timeMode: "keep" });
  expect(apply(edit({ startTime: "16:00", travel: "keep" }), call)).toMatchObject({ startTime: "16:00", endTime: "18:00", timeZone: "America/Toronto", timeMode: "keep" });
  expect(apply(edit({ startTime: "14:00", travel: "follow" }), { ...call, timeMode: "keep" })).toMatchObject({ startTime: "14:00", endTime: "15:00", timeZone: "America/Toronto", timeMode: null });
});

it("takes new times of a repeating task in its own zone and changes its choice", () => {
  expect(apply(edit({ startTime: "20:00", endTime: "21:00" }), late)).toMatchObject({ startTime: "20:00", timeZone: LA, timeMode: "follow" });
  for (const travel of ["keep", null]) expect(apply(edit({ travel }), late)).toMatchObject({ startTime: "22:00", timeZone: LA, timeMode: travel });
  expect(apply(edit({ travel: "follow" }), { ...late, timeZone: null, timeMode: null })).toMatchObject({ startTime: "22:00", timeZone: "America/Toronto", timeMode: "follow" });
  expect(apply(edit({ repeat: { every: "day" }, travel: "follow" }), call)).toMatchObject({ type: "RECURRING", timeMode: "follow" });
  expect(problems(edit({ travel: null }), { ...late, timeMode: null })).toEqual(["unchanged"]);
});

it("refuses the choice without a start time and for a single day", () => {
  expect(problems(edit({ travel: "keep" }), { ...call, startTime: "", endTime: "" })).toEqual(["needsTime"]);
  expect(problems(edit({ travel: "keep", startTime: null, endTime: null }), call)).toEqual(["needsTime"]);
  expect(problems({ action: "editDay", task: "T1", day: today, set: { title: "X", travel: "keep" } }, late)).toContain("unknownField");
});

it("means the day here in answers and stores the original one", () => {
  const day = "2027-01-13", original = "2027-01-12";
  const overrides = (change: object, task = late) => apply({ task: "T1", day, ...change }, task).occurrenceOverrides!;
  expect(overrides({ action: "skipDay" })).toEqual({ [original]: { deleted: true } });
  expect(overrides({ action: "editDay", set: { title: "X" } })).toEqual({ [original]: { title: "X" } });
  expect(Object.keys(overrides({ action: "finish" }))).toEqual([original]);
  const rows = read([{ action: "finish", task: "T1", day }], [late]);
  moveTo(LA);
  expect(Object.keys(applyChanges([late], rows, today)[0].occurrenceOverrides!)).toEqual([original]);
});

it("counts a new time in the time of here when a repeating task from elsewhere starts to follow", () => {
  const kept = { ...late, timeMode: "keep" as const };
  expect(promptFor([kept])).not.toContain("timeZone");
  expect(apply(edit({ startTime: "10:00", endTime: "11:00", travel: "follow" }), kept)).toMatchObject({ startTime: "10:00", endTime: "11:00", timeZone: "America/Toronto", timeMode: "follow" });
  expect(apply(edit({ travel: "follow" }), kept)).toMatchObject({ startTime: "22:00", timeZone: LA, timeMode: "follow" });
  expect(apply(edit({ date: "2027-01-20", repeat: { every: "week", weekdays: [3] }, travel: "follow" }), kept)).toMatchObject({ beginDate: "2027-01-20", startTime: "22:00", timeZone: "America/Toronto" });
  expect(apply(edit({ repeat: { every: "day", interval: 2 }, travel: "follow" }), kept)).toMatchObject({ startTime: "22:00", timeZone: "America/Toronto" });
  expect(apply(edit({ repeat: { every: "week", weekdays: [3] }, travel: "keep" }), call)).toMatchObject({ startTime: "17:00", endTime: "18:00", timeZone: "America/Toronto", timeMode: "keep" });
  setRepeatSettings({ repeatTimes: "follow", repeatTimeZone: LA });
  expect(apply(edit({ startTime: "10:00", endTime: "11:00", travel: null }), kept)).toMatchObject({ startTime: "10:00", timeZone: "America/Toronto", timeMode: null });
  expect(apply(edit({ startTime: "10:00", endTime: "11:00", travel: "follow" }), late)).toMatchObject({ startTime: "10:00", timeZone: LA });
});

it("still writes the text for the AI when this browser does not know a zone", () => {
  expect(promptFor([{ ...late, timeZone: "Mars/Base" }])).toContain('"timeZone":"Mars/Base"');
});

it("does not name a zone that is only another name of the one here", () => {
  moveTo("Asia/Kolkata");
  expect(promptFor([{ ...late, timeZone: "Asia/Calcutta" }])).not.toMatch(/timeZone|I am in the time zone/);
});

it("imports a calendar with the saved zone and warns about an unknown one", async () => {
  const file = (...lines: string[]) => new File([["BEGIN:VCALENDAR", "BEGIN:VEVENT", "UID:x", "SUMMARY:Call", ...lines, "RRULE:FREQ=WEEKLY", "END:VEVENT", "END:VCALENDAR"].join("\r\n")], "x.ics");
  const saved = normalizeTask({ ...late, id: "ics-x", startTime: "09:00", timeZone: "Asia/Shanghai" });
  const save = vi.fn(async () => true);
  const showToast = vi.fn();
  function Import() {
    const { read } = useCalendarImport({ importButtonRef: { current: document.body }, getTasks: () => [saved], save, showToast });
    return <input aria-label="file" type="file" onChange={event => void read(event.target.files![0])} />;
  }
  localStorage.setItem("tasktide_username", "tester");
  renderWithProviders(<Import />);
  fireEvent.change(screen.getByLabelText("file"), { target: { files: [file("DTSTART:20270610T090000")] } });
  await waitFor(() => expect(showToast).toHaveBeenLastCalledWith(expect.any(String), "success"));
  expect(save).toHaveBeenLastCalledWith([expect.objectContaining({ id: "ics-x", timeZone: "Asia/Shanghai" })], [saved]);
  fireEvent.change(screen.getByLabelText("file"), { target: { files: [file("DTSTART;TZID=Customized Time Zone:20270610T090000")] } });
  await waitFor(() => expect(showToast).toHaveBeenLastCalledWith(expect.stringContaining("time zone that TaskTide does not know"), "warning"));
});

it("accepts the day here for a one-time task too", () => {
  const night = { ...call, startTime: "22:00", endTime: "23:00" };
  expect(problems({ action: "finish", task: "T1", day: "2027-01-21" }, night)).toEqual([]);
  expect(problems({ action: "finish", task: "T1", day: "2027-01-20" }, night)).toEqual(["invalidDay"]);
  const done = apply({ action: "finish", task: "T1", day: "2027-01-21" }, night);
  expect(done).toMatchObject({ date: "2027-01-20", startTime: "22:00", timeZone: LA, completedAt: expect.any(String) });
});

it("chooses between two repetitions on one day here", () => {
  const first = "2027-01-12", second = "2027-01-13";
  const two = (done: string[]) => ({ ...late, occurrenceOverrides: { [second]: { startTime: "20:00", endTime: "20:30", ...(done.includes(second) && { completedAt: "2027-01-13T10:00:00Z" }) },
    ...(done.includes(first) && { [first]: { completedAt: "2027-01-13T10:00:00Z" } }) } });
  const target = (action: string, done: string[]) => read([{ action, task: "T1", day: second }], [two(done)])[0].change?.day;
  expect([target("finish", []), target("finish", [first]), target("reopen", [second]), target("reopen", [first]), target("skipDay", [first])])
    .toEqual([first, second, second, first, first]);
  expect(problems({ action: "finish", task: "T1", day: second }, two([first, second]))).toEqual(["finished"]);
});

it("refuses a day on which nothing is shown, even if it is an original day", () => {
  const once = { ...late, recurrence: { frequency: "WEEKLY" as const, weekdays: [2], interval: 1 } };
  expect(problems({ action: "skipDay", task: "T1", day: "2027-01-12" }, once)).toEqual(["invalidDay"]);
  expect(problems({ action: "skipDay", task: "T1", day: "2027-01-13" }, once)).toEqual([]);
});

it("names the zones in the prompt only when a repeating task follows another one", () => {
  const done = { ...late, occurrenceOverrides: { "2027-01-11": { completedAt: "2027-01-12T10:00:00Z" } } };
  const prompt = promptFor([done, call]);
  expect(prompt).toContain('"timeZone":"' + LA + '"');
  expect(prompt).toContain('"finishedDays":["2027-01-12"]');
  expect(prompt).toContain("I am in the time zone America/Toronto.");
  expect(prompt).toContain("so convert it");
  for (const tasks of [[call], [{ ...late, timeMode: "keep" as const }], [{ ...late, timeZone: "America/Toronto" }], [{ ...late, startTime: "", endTime: "" }]]) {
    expect(promptFor(tasks)).not.toMatch(/"timeZone":|time zone America|convert it/);
  }
  setRepeatSettings({ repeatTimes: "follow", repeatTimeZone: LA });
  expect(promptFor([{ ...late, timeMode: null, timeZone: null }])).toContain('"timeZone":"' + LA + '"');
  expect(buildPrompt("Add tea", today)).toContain("- travel:");
});

it("finds a task that already exists by its time and day here", () => {
  const same = (change: object) => read([{ action: "add", title: "Late call", ...change }], [late])[0].ticked;
  expect(same({ date: "2027-01-20", repeat: { every: "day" }, startTime: "01:00" })).toBe(false);
  expect(same({ date: "2027-01-20", repeat: { every: "day" }, startTime: "22:00" })).toBe(true);
  expect(read([{ action: "add", title: "Late call", date: "2027-01-01" }], [late])[0].ticked).toBe(true);
  expect(read([{ action: "add", title: "Late call", date: "2027-01-02" }], [late])[0].ticked).toBe(false);
});

it("keeps the day here and the choice, but no zone, in a training example", () => {
  const draft: TextDraft = { words: "", withTasks: true, step: "paste", day: today, snapshot: { code: "abcd", tasks: [late] }, prompt: promptFor([late]) };
  const rows = read([{ action: "skipDay", task: "T1", day: today }, { action: "add", title: "Tea", date: today, startTime: "08:00", travel: "keep" }], [late]);
  const content = exampleContent(draft, rows, [late], applyChanges([late], rows, today))!;
  expect(content.changes).toMatchObject([{ action: "skipDay", day: today }, { action: "add", travel: "keep" }]);
  expect(content.taskList).toContain('"task":"T1"');
  expect(JSON.stringify(content)).not.toContain(LA);
});

function review(rows: ChangeRow[], tasks: Task[]) {
  const onChange = vi.fn();
  renderWithProviders(<TextChangesReview rows={rows} checks={checkRows(rows, tasks, today)} tasks={tasks} today={today}
    otherList={false} noList={false} summary="x" onChange={onChange}/>);
  return onChange;
}
it.each([
  ["en", "When I travel: Follow my time zone → Keep the same clock time", /10:00 PM – 11:00 PM, Pacific Time \(here 1:00 AM on the next day\) → 8:00 PM – 9:00 PM, Pacific Time \(here 11:00 PM\)/, /Skip Wed, Jan 13/],
  ["zh", "旅行时：跟随我的时区 → 保持原来的钟点", /太平洋时间（这里是第二天.*1:00）.*太平洋时间（这里是23:00）/, /跳过1月13日/],
])("names the choice, the zone and the day here in the review in %s", async (language, choice, times, day) => {
  await i18n.changeLanguage(language);
  review([...read([edit({ travel: "keep" })], [call]), ...read([edit({ startTime: "20:00", endTime: "21:00" }), { action: "skipDay", task: "T1", day: today }], [late])]
    .map((row, index) => ({ ...row, key: String(index) })), [call, late]);
  expect(screen.getByText(choice)).toBeVisible();
  expect(screen.getByText(times)).toBeVisible();
  expect(screen.getByText(day)).toBeVisible();
});

it("shows the choice of a new task and no zone for it", () => {
  setRepeatSettings({ repeatTimes: "follow", repeatTimeZone: LA });
  review(read([{ action: "add", title: "Tea", date: today, startTime: "08:00", repeat: { every: "day" }, travel: "keep" }, { action: "add", title: "Gym", date: today, startTime: "09:00", repeat: { every: "day" } }], []), []);
  expect(screen.getByText(/8:00 AM · .*When I travel: Keep the same clock time/)).toBeVisible();
  expect(screen.getByText(/9:00 AM/)).not.toHaveTextContent(/Pacific|travel/);
});

it("keeps the choice when the change is corrected in the review", () => {
  const onChange = review(read([edit({ travel: "keep" })], [call]), [call]);
  fireEvent.click(screen.getByRole("button", { name: /When I travel/ }));
  fireEvent.click(screen.getByRole("button", { name: "Edit: Call" }));
  expect(screen.getByLabelText(/start time/i)).toHaveValue("14:00");
  fireEvent.change(screen.getByLabelText(/Task name/), { target: { value: "Call Ann" } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  const row = { ...read([edit({ travel: "keep" })], [call])[0], ...onChange.mock.lastCall![1] };
  expect(applyChanges([call], [row], today)[0]).toMatchObject({ title: "Call Ann", startTime: "14:00", timeZone: LA, timeMode: "keep" });
});

it.each([
  [call, { startTime: "17:00", travel: "keep" }, { startTime: "17:00", endTime: "18:00", timeZone: "America/Toronto", timeMode: "keep" }],
  [{ ...call, timeMode: "keep" as const }, { startTime: "14:00", travel: "follow" }, { startTime: "14:00", endTime: "15:00", timeZone: "America/Toronto", timeMode: null }],
  [{ ...late, timeMode: "keep" as const }, { startTime: "22:00", travel: "follow" }, { startTime: "22:00", timeZone: "America/Toronto", timeMode: "follow" }],
  [{ ...late, timeMode: "keep" as const }, { travel: "follow" }, { startTime: "22:00", timeZone: LA, timeMode: "follow" }],
])("keeps the times when only the name is corrected in the review", (task, set, result) => {
  expect(apply(edit(set), task)).toMatchObject(result);
  const onChange = review(read([edit(set)], [task]), [task]);
  fireEvent.click(screen.getByRole("button", { name: /When I travel/ }));
  fireEvent.click(screen.getByRole("button", { name: /^Edit: / }));
  fireEvent.change(screen.getByLabelText(/Task name/), { target: { value: "Other" } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  const row = { ...read([edit(set)], [task])[0], ...onChange.mock.lastCall![1] };
  expect(applyChanges([task], [row], today)[0]).toMatchObject({ ...result, title: "Other" });
});

function correct(task: Task, set: object, ...edits: Record<string, string>[]) {
  const row = read([edit(set)], [task])[0];
  for (const fields of edits) {
    const { onChange, unmount } = reviewRow(row, task);
    fireEvent.click(screen.getByRole("button", { expanded: false, name: new RegExp(task.title + "|Name") }));
    fireEvent.click(screen.getByRole("button", { name: /^Edit: / }));
    for (const [label, value] of Object.entries(fields)) fireEvent.change(screen.getByLabelText(new RegExp(label, "i")), { target: { value } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    Object.assign(row, onChange.mock.lastCall![1]);
    unmount();
  }
  return { row, task: applyChanges([task], [row], today)[0] };
}
function reviewRow(row: ChangeRow, task: Task) {
  const onChange = vi.fn();
  const { unmount } = renderWithProviders(<TextChangesReview rows={[row]} checks={checkRows([row], [task], today)} tasks={[task]} today={today}
    otherList={false} noList={false} summary="x" onChange={onChange}/>);
  return { onChange, unmount };
}

it("does not move the time when a row is corrected again and again", () => {
  const names = [{ "Task name": "Name 1" }, { "Task name": "Name 2" }, { "Task name": "Name 3" }];
  for (const travel of [{}, { travel: "follow" }, { travel: null }]) {
    const { task } = correct(late, { repeat: null, date: "2027-01-20", ...travel }, ...names);
    expect(shownTask(task)).toMatchObject({ title: "Name 3", type: "ONCE", date: "2027-01-21", startTime: "01:00", timeZone: "America/Toronto" });
  }
  const typed = correct(late, { repeat: null, date: "2027-01-20" }, { "start time": "02:00", "end time": "03:00" }, names[0]).task;
  expect(shownTask(typed)).toMatchObject({ title: "Name 1", date: "2027-01-21", startTime: "02:00", timeZone: "America/Toronto" });
  expect(correct(call, { startTime: "10:00", travel: "keep" }, { "start time": "17:00" }, names[0]).task).toMatchObject({ startTime: "17:00", timeZone: "America/Toronto", timeMode: "keep" });
});

it("accepts the shown day of a stopped series once it was confirmed in the editor", () => {
  const { row, task } = correct(late, { repeat: null, travel: "follow" }, { "Task name": "Name" });
  expect(checkRows([row], [late], today).get("0")!.problems).toEqual([]);
  expect(task).toMatchObject({ title: "Name", type: "ONCE" });
});

it("keeps the stored time when only another field of a row was wrong", () => {
  const { task } = correct(call, { title: "Meeting", priority: 9 }, { "Task name": "Meeting" }, { "Task name": "Name" });
  expect(task).toMatchObject({ title: "Name", startTime: "14:00", endTime: "15:00", timeZone: LA });
});

it("counts the first time of a day here when the series is renamed too", () => {
  setRepeatSettings({ repeatTimes: "follow", repeatTimeZone: LA });
  const plain = { ...late, startTime: "", endTime: "", timeZone: null, timeMode: null };
  const day = { action: "editDay", task: "T1", day: "2027-01-20", set: { startTime: "09:00" } };
  for (const changes of [[edit({ title: "Name" }), day], [day, edit({ title: "Name" })]]) {
    const rows = read(changes, [plain]).map((row, index) => ({ ...row, key: String(index) }));
    expect(applyChanges([plain], rows, today)[0]).toMatchObject({ title: "Name", timeZone: "America/Toronto", occurrenceOverrides: { "2027-01-20": { startTime: "09:00" } } });
  }
});

it("remembers the choice while the time is gone, and adds no times that nobody changed", () => {
  const kept = correct(call, { travel: "keep" }, { "start time": "", "end time": "" }, { "start time": "14:00" }).task;
  expect(kept).toMatchObject({ startTime: "14:00", timeMode: "keep" });
  expect(correct({ ...call, timeZone: "America/Toronto" }, { travel: "keep" }, { "Task name": "Name" }).row.change!.set).toEqual({ title: "Name", travel: "keep" });
  expect(correct(call, { travel: "keep" }, { "Task name": "Name" }).row.change!.set).toEqual({ title: "Name", travel: "keep" });
});

it("reads a time corrected in the review in the zone that the editor showed", () => {
  const kept = { ...late, timeMode: "keep" as const };
  const onChange = review(read([edit({ travel: "follow" })], [kept]), [kept]);
  fireEvent.click(screen.getByRole("button", { name: /When I travel/ }));
  fireEvent.click(screen.getByRole("button", { name: /^Edit: / }));
  fireEvent.change(screen.getByLabelText(/start time/i), { target: { value: "21:00" } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  const row = { ...read([edit({ travel: "follow" })], [kept])[0], ...onChange.mock.lastCall![1] };
  expect(applyChanges([kept], [row], today)[0]).toMatchObject({ startTime: "21:00", timeZone: LA, timeMode: "follow" });
});

const draft: SyllabusTaskDraft = { title: "Exam", sourceType: "final", type: "once", date: "2027-04-20", startTime: "09:00", confidence: "high", sourceText: "" };
it("keeps the printed time of a one-time event from a syllabus", () => {
  expect(transformDraft(draft)).toMatchObject({ timeZone: "America/Toronto", timeMode: "keep" });
  expect(transformDraft({ ...draft, startTime: undefined })).toMatchObject({ timeZone: null, timeMode: "keep" });
  const weekly = transformDraft({ ...draft, type: "recurring", weekdays: [1], termStart: "2027-01-04" });
  expect(weekly).toMatchObject({ timeZone: "America/Toronto" });
  expect(weekly.timeMode ?? null).toBeNull();
});

const editDay = (set: object) => ({ action: "editDay", task: "T1", day: today, set });

it.each([0, 1, 1440, "none"])("accepts notify %s on additions, tasks and individual days", notify => {
  const notifyBefore = notify === "none" ? -1 : notify;
  expect(added({ date: today, startTime: "08:00", notify })).toMatchObject({ notifyBefore });
  expect(apply(edit({ notify }), call)).toMatchObject({ notifyBefore, timeZone: LA, timeMode: null, startTime: "14:00" });
  expect(apply(editDay({ notify }), late).occurrenceOverrides?.["2027-01-12"]).toMatchObject({ notifyBefore });
  expect(problems(edit({ notify }), { ...call, notifyBefore: Number(notifyBefore) })).toEqual(["unchanged"]);
});

it.each(["5", "", true, -1, 2.5, 1441])("rejects notify %s in every action", notify => {
  for (const action of [edit({ notify }), editDay({ notify }), { action: "add", title: "New", date: today, startTime: "08:00", notify }]) {
    expect(read([action], [late])[0].problems).toContainEqual(expect.objectContaining({ key: "textChanges.problem.value", field: "notify" }));
  }
});

it("resets day and series choices, removes them with the time and refuses a reminder alone", () => {
  const day = "2027-01-12";
  const series = { ...late, notifyBefore: 60, occurrenceOverrides: { [day]: { notifyBefore: 0 } } };
  expect(apply(editDay({ notify: null }), series).occurrenceOverrides?.[day]).toBeUndefined();
  expect(apply(edit({ notify: null }), series)).toMatchObject({ notifyBefore: null, occurrenceOverrides: series.occurrenceOverrides });
  expect(apply(editDay({ startTime: "" }), series).occurrenceOverrides?.[day]?.notifyBefore).toBeUndefined();
  expect(apply(edit({ startTime: null }), series).notifyBefore).toBeNull();
  expect(problems(edit({ notify: 0 }), { ...call, startTime: "" })).toContain("needsTime");
  expect(problems(editDay({ notify: "none" }), { ...late, startTime: "" })).toContain("needsTime");
  expect(read([{ action: "add", title: "Tea", notify: 5 }], [])[0].problems[0].key).toBe("textChanges.problem.needsTime");
  expect(read([{ action: "add", title: "Tea", notify: null }], [])[0].problems[0].key).toBe("textChanges.problem.value");
});

it.each([true, false])("uses the resulting start time regardless of row order, reversed=%s", reverse => {
  for (const [first, second] of [[edit, edit], [editDay, editDay], [edit, editDay]]) {
    const task = { ...late, startTime: "", endTime: "", timeZone: null, timeMode: null };
    const changes = [first({ startTime: "08:00" }), second({ notify: 0 })];
    const rows = read(reverse ? changes.reverse() : changes, [task]);
    expect([...checkRows(rows, [task], today).values()].map(item => item.problems)).toEqual([[], []]);
    const result = applyChanges([task], rows, today)[0];
    expect(second === edit ? result.notifyBefore : result.occurrenceOverrides?.[today]?.notifyBefore).toBe(0);
  }
  const task = { ...call, startTime: "", endTime: "" };
  const changes = [edit({ startTime: "09:00" }), edit({ notify: 60 })];
  expect(applyChanges([task], read(reverse ? changes.reverse() : changes, [task]), today)[0]).toMatchObject({ notifyBefore: 60, startTime: "09:00" });
});

it("lists only explicit reminders and teaches the public notify format", () => {
  const tasks = [{ ...late, notifyBefore: -1 }, call];
  const prompt = promptFor(tasks);
  expect(prompt).toMatch(/- notify: .*only if I ask.*reminder/i);
  expect(prompt.split("My open tasks:")[1].match(/"notify":/g)).toHaveLength(1);
  expect(prompt).toContain('"notify":"none"');
  const draft: TextDraft = { words: "", withTasks: true, step: "paste", day: today, snapshot: { code: "abcd", tasks }, prompt };
  const rows = read([edit({ notify: 0 }), editDay({ notify: "none" }), { action: "add", title: "Tea", date: today, startTime: "08:00", notify: "none" }], tasks);
  expect(exampleContent(draft, rows, tasks, applyChanges(tasks, rows, today))!.changes).toMatchObject([
    { set: { notify: 0 } }, { set: { notify: "none" } }, { notify: "none" },
  ]);
});

it("shows reminder changes and retains them through corrections", () => {
  const { unmount } = reviewRow(read([edit({ notify: 60 })], [call])[0], call);
  expect(screen.getByText("Notify me: As in Settings (15 minutes before) → 1 hour before")).toBeVisible();
  unmount();
  expect(correct(call, { notify: 60 }, { "Task name": "New" }).task).toMatchObject({ title: "New", notifyBefore: 60, timeZone: LA });
  expect(correct(call, { notify: 60 }, { "Notify me": "0" }).task.notifyBefore).toBe(0);
});

it.each([0, 1441])("reviews a day reminder of %i without an editor", notify => {
  reviewRow(read([editDay({ notify })], [late])[0], late);
  fireEvent.click(screen.getByRole("button", { name: /Late call/ }));
  if (notify === 1441) expect(screen.getByText(/Notify me can't be "1441"/)).toBeVisible();
  expect(screen.queryByRole("button", { name: /^Edit: / })).toBeNull();
});

it("keeps a proposed reminder when the editor supplies its missing time", () => {
  const task = { ...call, startTime: "", endTime: "" };
  expect(correct(task, { notify: 30 }, { "Start time": "08:00" }).task).toMatchObject({ notifyBefore: 30, startTime: "08:00" });
});

const deadline = "2027-02-01";
it.each([1, 3, 7, null, "none"])("reviews deadline choice %s on additions and edits", deadlineNotice => {
  const expected = deadlineNotice === "none" ? -1 : deadlineNotice === 1 ? null : deadlineNotice;
  expect(added({ deadline, deadlineNotice }).deadlineNotice).toBe(expected);
  const saved = apply(edit({ deadline, deadlineNotice }), call);
  expect(saved.deadlineNotice).toBe(expected);
  expect(problems(edit({ deadlineNotice }), saved)).toEqual(["unchanged"]);
  expect(apply(edit({ deadline: null }), saved).deadlineNotice).toBeNull();
  expect(apply(edit({ repeat: { every: "day" } }), saved).deadlineNotice).toBeNull();
});

it.each([{ title: "Name" }, { deadline: null }, { deadlineNotice: 7 }])("lets a corrected row %j lose its deadline and reminder", set => {
  const task = { ...call, deadline, deadlineNotice: 3 as const };
  const { row, task: result } = correct(task, set, { "Deadline \\(": "", "Task name": "Other" });
  expect(checkRows([row], [task], today).get(row.key)!.problems).toEqual([]);
  expect(result).toMatchObject({ title: "Other", deadline: null, deadlineNotice: null });
});

it("checks deadline choices against the current and earlier rows", () => {
  const notice = edit({ deadlineNotice: 7 });
  const changes = [edit({ deadline }), notice];
  expect(applyChanges([call], read(changes, [call]), today)[0].deadlineNotice).toBe(7);
  expect(checkRows(read(changes.reverse(), [call]), [call], today).get("0")!.problems[0].key).toBe("textChanges.problem.needsDeadline");
  expect(problems(notice, late)).toContain("notWithRepeat");
  expect(problems(editDay({ deadlineNotice: 3 }), late)).toEqual(problems(editDay({ deadline }), late));
  expect(read([{ action: "add", title: "Tea", deadlineNotice: 1 }], [])[0].problems[0].key).toBe("textChanges.problem.needsDeadline");
  expect(read([{ action: "add", title: "Tea", deadlineNotice: null }], [])[0].problems).toEqual([]);
  expect(problems(edit({ deadline: null, deadlineNotice: null }), { ...call, deadline })).toEqual([]);
  expect(problems(edit({ repeat: { every: "day" }, deadline: null, deadlineNotice: null }), { ...call, deadline })).toEqual([]);
  for (const deadlineNotice of [0, -1, 2, "7", "", true]) {
    expect(problems(edit({ deadline, deadlineNotice }), call)).toContain("value");
    expect(read([{ action: "add", title: "Tea", deadline, deadlineNotice }], [])[0].problems[0].key).toBe("textChanges.problem.value");
  }
});

it("names explicit deadline choices in prompts, corrections and training", () => {
  const task = { ...call, deadline, deadlineNotice: -1 as const };
  const tasks = [task];
  const prompt = promptFor([task, { ...call, id: "other", deadline }]);
  expect(prompt).toMatch(/- deadlineNotice: .*only if I ask/);
  expect(prompt.split("My open tasks:")[1].match(/"deadlineNotice":/g)).toHaveLength(1);
  expect(prompt).toContain('"deadlineNotice":"none"');
  const rows = read([edit({ deadlineNotice: 7 }), { action: "add", title: "Tea", deadline, deadlineNotice: "none" }], tasks);
  const draft: TextDraft = { words: "", withTasks: true, step: "paste", day: today, snapshot: { code: "abcd", tasks }, prompt };
  expect(exampleContent(draft, rows, tasks, applyChanges(tasks, rows, today))!.changes).toMatchObject([{ set: { deadlineNotice: 7 } }, { deadlineNotice: "none" }]);
  const { unmount } = reviewRow(rows[0], task);
  expect(screen.getByText("Deadline reminder: Don't remind me → 1 week before")).toBeVisible();
  unmount();
  expect(correct(task, { deadlineNotice: 7 }, { "Deadline reminder": "3" }).task.deadlineNotice).toBe(3);
});
