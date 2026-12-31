import { fireEvent, screen, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TaskDialog } from "../src/components/TaskDialog";
import { normalizeTask, saveTaskCollection } from "../src/app/tasks";
import { refreshTimeZone } from "../src/app/timeZones";
import i18n from "../src/i18n";
import type { Task } from "../src/types";
import { setScreenWidth } from "./setup";

const date = "2026-01-10";
const task: Task = { id: "m", type: "ONCE", title: "Talk", date, startTime: "14:00",
  timeZone: "America/Vancouver", createdAt: "", updatedAt: "" };
const props = { open: true, mode: "edit", defaultDateYmd: date, onClose: vi.fn(), onSave: vi.fn() } as const;

beforeEach(async () => {
  setScreenWidth(320);
  await i18n.changeLanguage("en");
  vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockReturnValue({ ...Intl.DateTimeFormat().resolvedOptions(), timeZone: "America/Toronto" });
  refreshTimeZone();
  props.onSave.mockClear();
});
afterEach(() => {
  vi.restoreAllMocks();
  refreshTimeZone();
  setScreenWidth(1024);
});

it.each([["en","When I travel","Follow my time zone","Keep the same clock time","Save"],
  ["zh","旅行时","跟随我的时区","保持原来的钟点","保存"]])("switches the displayed schedule and resets on reopen in %s", async (lang, label, follow, keep, save) => {
  await i18n.changeLanguage(lang);
  const dialog = (open: boolean) => <TaskDialog {...props} open={open} task={task}/>;
  const view = render(dialog(true));
  fireEvent.click(screen.getByRole("button", { name: i18n.t("dialog.more") }));
  const select = screen.getByRole("combobox", { name: label });
  expect(select).toHaveDisplayValue(follow);
  expect(screen.getByDisplayValue("17:00")).toBeVisible();
  fireEvent.change(select, { target: { value: "keep" } });
  expect(select).toHaveDisplayValue(keep);
  expect(screen.getByDisplayValue("14:00")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: save }));
  expect(props.onSave.mock.lastCall?.[0]).toMatchObject({ date, timeZone: task.timeZone, timeMode: "keep", startTime: "14:00" });
  view.rerender(dialog(false));
  view.rerender(dialog(true));
  expect(screen.getByDisplayValue("17:00")).toBeVisible();
});

describe.each([["en", "When I travel", "Save"], ["zh", "旅行时", "保存"]])("travel choices in %s", (lang, label, save) => {
  beforeEach(async () => { await i18n.changeLanguage(lang); });

  it.each([undefined, "keep", "follow"] as const)("respects legacy or saved choice %s, and explicitly opts in", timeMode => {
    render(<TaskDialog {...props} task={{ ...task, timeZone: undefined, timeMode }}/>);
    const select = screen.getByLabelText(label);
    expect(select).toHaveValue(timeMode ?? "keep");
    fireEvent.change(select, { target: { value: "follow" } });
    fireEvent.click(screen.getByRole("button", { name: save }));
    expect(props.onSave.mock.lastCall?.[0]).toMatchObject({ timeMode: null, timeZone: "America/Toronto" });
  });

  it("defaults to follow for a new time, preserves typing and hides on clearing", () => {
    render(<TaskDialog {...props} task={{ ...task, timeZone: undefined }}/>);
    const start = screen.getByDisplayValue("14:00");
    fireEvent.change(start, { target: { value: "11:00" } });
    expect(screen.getByLabelText(label)).toHaveValue("follow");
    fireEvent.change(screen.getByLabelText(label), { target: { value: "keep" } });
    expect(start).toHaveValue("11:00");
    fireEvent.change(start, { target: { value: "" } });
    expect(screen.queryByLabelText(label)).toBeNull();
  });

  it("allows a title past the displayed deadline but checks a changed day or deadline", () => {
    render(<TaskDialog {...props} task={{ ...task, startTime: "22:00", deadline: date }}/>);
    fireEvent.change(screen.getByDisplayValue("Talk"), { target: { value: "Edited" } });
    const button = screen.getByRole("button", { name: save });
    fireEvent.click(button);
    expect(props.onSave.mock.lastCall?.[0]).toMatchObject({ title: "Edited", startTime: "22:00", date, timeZone: task.timeZone });
    fireEvent.change(screen.getByLabelText(i18n.t("plan.deadline")), { target: { value: "2026-01-09" } });
    expect(button).toBeDisabled();
    fireEvent.change(screen.getByLabelText(i18n.t("plan.deadline")), { target: { value: date } });
    fireEvent.change(screen.getByDisplayValue("01:00"), { target: { value: "" } });
    expect(button).toBeDisabled();
    fireEvent.change(screen.getByLabelText(i18n.t("plan.deadline")), { target: { value: "" } });
    fireEvent.click(button);
    expect(props.onSave.mock.lastCall?.[0]).toMatchObject({ date: "2026-01-11", timeZone: null });
  });

  it("offers follow on creation and defaults series to Settings", () => {
    const view = render(<TaskDialog {...props} mode="create" defaultStartTime="09:00"/>);
    expect(screen.getByLabelText(label)).toHaveValue("follow");
    view.rerender(<TaskDialog {...props} task={{ ...task, type: "RECURRING", recurrence: { frequency: "DAILY" } }}/>);
    expect(screen.getByLabelText(label)).toHaveValue("");
  });

  it("keeps a legacy zone absent after reverting a time edit", () => {
    render(<TaskDialog {...props} task={{ ...task, timeZone: undefined }}/>);
    const start = screen.getByDisplayValue("14:00");
    for (const value of ["15:00", "14:00"]) fireEvent.change(start, { target: { value } });
    expect(screen.getByLabelText(label)).toHaveValue("keep");
    fireEvent.click(screen.getByRole("button", { name: save }));
    expect(props.onSave.mock.lastCall?.[0].timeZone).toBeNull();
  });

  it("restores follow on a kept meeting without changing its stored time", () => {
    render(<TaskDialog {...props} task={{ ...task, timeMode: "keep" }}/>);
    fireEvent.change(screen.getByLabelText(label), { target: { value: "follow" } });
    expect(screen.getByDisplayValue("17:00")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: save }));
    expect(props.onSave.mock.lastCall?.[0]).toMatchObject({ date, startTime: "14:00", timeZone: task.timeZone, timeMode: null });
  });
});

it.each([[task.timeZone, undefined], [task.timeZone, "keep"], [undefined, undefined]] as const)(
  "saves the editor schedule after a reload with zone %s and mode %s", (timeZone, timeMode) => {
    render(<TaskDialog {...props} task={{ ...task, timeZone, timeMode }}/>);
    const latest = { ...task, startTime: "15:00", timeZone: "America/Vancouver" };
    fireEvent.change(screen.getByDisplayValue("Talk"), { target: { value: "Renamed" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    const saved = saveTaskCollection([latest], props.onSave.mock.lastCall?.[0], {
      editingSourceTask: latest, scheduleIsStored: true,
    })[0];
    expect(saved).toMatchObject({ title: "Renamed", date, startTime: "14:00", timeZone: timeZone ?? null, timeMode: timeMode ?? null });
  },
);

it.each([
  ["Weekly", "weekdays", false, 7], ["Monthly", "monthDays", false, 11],
  ["Weekly", "weekdays", true, 6], ["Monthly", "monthDays", true, 10],
] as const)("defaults %s %s to the displayed day with keep=%s", (frequency, field, keep, day) => {
  render(<TaskDialog {...props} task={{ ...task, startTime: "22:00" }}/>);
  if (keep) fireEvent.change(screen.getByLabelText("When I travel"), { target: { value: "keep" } });
  fireEvent.click(screen.getByRole("button", { name: "Does not repeat" }));
  fireEvent.mouseDown(screen.getByRole("combobox"));
  fireEvent.click(screen.getByRole("option", { name: frequency }));
  fireEvent.click(screen.getByRole("button", { name: "Done" }));
  fireEvent.click(screen.getByRole("button", { name: "Save", hidden: true }));
  expect(props.onSave.mock.lastCall?.[0].recurrence[field]).toEqual([day]);
});

it.each([task, { ...task, timeZone: undefined, timeMode: "keep" as const }])(
  "leaves travel settings alone in an unsaved AI review edit", draft => {
    render(<TaskDialog {...props} task={draft} unsaved/>);
    expect(screen.queryByLabelText("When I travel")).toBeNull();
    fireEvent.change(screen.getByDisplayValue("14:00"), { target: { value: "15:00" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(props.onSave.mock.lastCall?.[0]).toMatchObject({
      startTime: "15:00", timeZone: draft.timeZone, timeMode: draft.timeMode,
    });
  },
);

it("keeps weekdays chosen by the user after the displayed date changes", () => {
  render(<TaskDialog {...props} task={{ ...task, startTime: "22:00" }}/>);
  fireEvent.click(screen.getByRole("button", { name: "Does not repeat" }));
  fireEvent.mouseDown(screen.getByRole("combobox"));
  fireEvent.click(screen.getByRole("option", { name: "Weekly" }));
  fireEvent.click(screen.getByRole("button", { name: "Tuesday" }));
  fireEvent.click(screen.getByRole("button", { name: "Done" }));
  fireEvent.change(screen.getByDisplayValue("2026-01-11"), { target: { value: "2026-01-12" } });
  fireEvent.click(screen.getByRole("button", { name: "Save", hidden: true }));
  expect(props.onSave.mock.lastCall?.[0].recurrence.weekdays).toEqual([2, 7]);
});

import { setRepeatSettings } from "../src/app/timeZones";

it.each(["en","zh"])("previews stored repeat times and saves the series choice in %s", async lang => {
  await i18n.changeLanguage(lang);
  const zh = lang === "zh";
  const series = { ...task, type: "RECURRING", beginDate: date, startTime: "22:00", recurrence: { frequency: "DAILY" } } as Task;
  const dialog = <TaskDialog {...props} task={series} occurrenceDateYmd={date}/>;
  render(dialog);
  const select = screen.getByLabelText(i18n.t("dialog.travel"));
  expect(select).toHaveDisplayValue(zh ? "按设置(保持原来的钟点)" : "As in Settings (keep the same clock time)");
  fireEvent.change(select, { target: { value: "follow" } });
  expect(screen.getByRole("status")).toHaveTextContent(zh ? /这里是 .*第二天.*01:00/ : /^Pacific Time.*\. Here it is 01:00 on the next day\.$/);
  fireEvent.change(screen.getByDisplayValue("22:00"), { target: { value: "09:00" } });
  expect(screen.getByRole("status")).toHaveTextContent("12:00");
  fireEvent.change(select, { target: { value: "keep" } });
  expect(screen.queryByRole("status")).toBeNull();
  fireEvent.change(select, { target: { value: "follow" } });
  fireEvent.click(screen.getByRole("button", { name: i18n.t("common.save") }));
  fireEvent.click(screen.getByRole("button", { name: i18n.t("dialog.entireSeries") }));
  expect(props.onSave.mock.lastCall?.[0]).toMatchObject({ timeZone: task.timeZone, timeMode: "follow", startTime: "09:00" });
});

it.each(["en","zh"])("labels a shifted day and inherits follow in %s", async lang => {
  await i18n.changeLanguage(lang);
  setRepeatSettings({ repeatTimes: "follow", repeatTimeZone: "Asia/Shanghai" });
  try {
    const series = { ...task, type: "RECURRING", timeZone: null, beginDate: date, startTime: "08:00", recurrence: { frequency: "DAILY" } } as Task;
    render(<TaskDialog {...props} task={series} occurrenceDateYmd={date}/>);
    expect(screen.getByLabelText(i18n.t("dialog.travel"))).toHaveDisplayValue(lang === "zh" ? "按设置(跟随我的时区)" : "As in Settings (follow my time zone)");
    expect(screen.getByRole("status")).toHaveTextContent(lang === "zh" ? /前一天.*19:00/ : "19:00 on the day before");
    fireEvent.click(screen.getByRole("button", { name: i18n.t("common.save") }));
    expect(screen.getByText(i18n.t("dialog.editingOccurrence", { date: "2026-01-09" }))).toBeInTheDocument();
  } finally { setRepeatSettings(); }
});

it("names the other time zone beside the times while More is closed", () => {
  setRepeatSettings({ repeatTimes: "follow" });
  try {
    render(<TaskDialog {...props} occurrenceDateYmd={date} task={{ ...task, type: "RECURRING", beginDate: date, startTime: "22:00",
      trackCompletion: false, recurrence: { frequency: "DAILY" } }}/>);
    expect(screen.getByRole("button", { name: "More" })).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByRole("status")).toBeVisible();
    expect(screen.getByRole("status")).toHaveTextContent("Here it is 01:00 on the next day.");
  } finally { setRepeatSettings(); }
});

it("keeps the day reminder and announced zone when turning a shifted repeat into a single task", () => {
  const series: Task = { ...task, notifyBefore: 60, occurrenceOverrides: { [date]: { notifyBefore: 0 } }, type: "RECURRING", beginDate: date, startTime: "22:00", timeMode: "follow", recurrence: { frequency: "DAILY" } };
  render(<TaskDialog {...props} task={series} occurrenceDateYmd={date}/>);
  expect(screen.getByRole("heading", { name: /Edit task.*2026-01-11/ })).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Daily" }));
  fireEvent.mouseDown(screen.getAllByRole("combobox")[0]);
  fireEvent.click(screen.getByRole("option", { name: "Does not repeat" }));
  fireEvent.click(screen.getByRole("button", { name: "Done" }));
  expect(screen.getByLabelText("When I travel")).toHaveValue("follow");
  expect(screen.getByText(/^Pacific Time.*\. Here it is 01:00 on the next day\.$/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Save", hidden: true }));
  expect(props.onSave.mock.lastCall?.[0]).toMatchObject({ type: "ONCE", timeZone: task.timeZone, startTime: "22:00", notifyBefore: 0 });
});

it("previews the next weekly repetition across clock changes, skipping deleted days", () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-03-01T10:00Z"));
  try {
    const series: Task = { ...task, type: "RECURRING", beginDate: "2026-03-01", timeZone: "Europe/London", timeMode: "follow",
      recurrence: { frequency: "WEEKLY", weekdays: [7] }, occurrenceOverrides: { "2026-03-01": { deleted: true } } };
    const view = render(<TaskDialog {...props} task={series}/>);
    expect(screen.getByRole("status")).toHaveTextContent("Here it is 10:00.");
    view.rerender(<TaskDialog {...props} task={{ ...series, startTime: "bad" }}/>);
    expect(screen.queryByRole("status")).toBeNull();
    view.rerender(<TaskDialog {...props} task={series} unsaved/>);
    expect(screen.queryByLabelText("When I travel")).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
  } finally { vi.useRealTimers(); }
});

it("applies a new travel choice to the whole series when only one day is saved", () => {
  const series = normalizeTask({ ...task, type: "RECURRING", beginDate: date, timeZone: null, recurrence: { frequency: "DAILY" } });
  render(<TaskDialog {...props} task={series} occurrenceDateYmd={date}/>);
  const saveDay = (source: Task) => {
    fireEvent.click(screen.getByRole("button", { name: "Save", hidden: true }));
    fireEvent.click(screen.getByRole("button", { name: "This day only" }));
    return saveTaskCollection([source], props.onSave.mock.lastCall![0], { editingSourceTask: source, scope: "single", occurrenceDateYmd: date, scheduleIsStored: true })[0];
  };
  const changedElsewhere = { ...series, timeMode: "keep" as const };
  expect(saveDay(changedElsewhere)).toBe(changedElsewhere);
  fireEvent.change(screen.getByLabelText("When I travel"), { target: { value: "follow" } });
  fireEvent.change(screen.getByDisplayValue("14:00"), { target: { value: "15:00" } });
  expect(saveDay(series)).toMatchObject({ timeMode: "follow", timeZone: "America/Toronto", startTime: "14:00",
    occurrenceOverrides: { [date]: { startTime: "15:00" } } });
});

it("shows the time here for a day whose own time was removed", () => {
  const day: Task = { ...task, type: "RECURRING", beginDate: date, startTime: "", timeMode: "follow", recurrence: { frequency: "DAILY" },
    occurrenceOverrides: { [date]: { startTime: "" } } };
  render(<TaskDialog {...props} task={day} occurrenceDateYmd={date}/>);
  fireEvent.change(document.querySelectorAll('input[type="time"]')[0], { target: { value: "10:00" } });
  expect(screen.getByRole("status")).toHaveTextContent("Here it is 13:00");
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  fireEvent.click(screen.getByRole("button", { name: "Entire series" }));
  expect(props.onSave.mock.lastCall?.[0]).toMatchObject({ timeZone: task.timeZone, startTime: "10:00" });
});

it("shows no second time when the other zone has the same clock", () => {
  const series: Task = { ...task, type: "RECURRING", timeZone: "America/New_York", beginDate: date, startTime: "09:00", timeMode: "follow", recurrence: { frequency: "DAILY" } };
  render(<TaskDialog {...props} task={series} occurrenceDateYmd={date}/>);
  expect(screen.getByLabelText("When I travel")).toHaveValue("follow");
  expect(screen.queryByRole("status")).toBeNull();
});

it("offers reminders for timed tasks and validates custom whole minutes", () => {
  render(<TaskDialog {...props} task={task}/>);
  fireEvent.click(screen.getByRole("button", { name: i18n.t("dialog.more") }));
  const select = screen.getByLabelText("Notify me") as HTMLSelectElement;
  expect(Array.from(select.options, option => option.text)).toEqual(["As in Settings (15 minutes before)", "Don't notify me",
    "At the start", "5 minutes before", "10 minutes before", "15 minutes before", "30 minutes before",
    "1 hour before", "2 hours before", "1 day before", "Other"]);
  const save = screen.getByRole("button", { name: "Save" });
  fireEvent.change(select, { target: { value: "other" } });
  for (const value of ["", "-1", "2.5", "1441"]) {
    fireEvent.change(screen.getByLabelText(/Minutes before/), { target: { value } });
    expect(save).toBeDisabled();
    expect(screen.getByText(/whole number/)).toBeVisible();
  }
  fireEvent.change(screen.getByLabelText(/Minutes before/), { target: { value: "1" } });
  fireEvent.click(save);
  expect(props.onSave.mock.lastCall![0]).toMatchObject({ notifyBefore: 1, timeZone: task.timeZone, timeMode: null, startTime: task.startTime });
  fireEvent.change(screen.getByDisplayValue("17:00"), { target: { value: "" } });
  expect(screen.queryByLabelText("Notify me")).toBeNull();
  fireEvent.click(save);
  expect(props.onSave.mock.lastCall![0].notifyBefore).toBeNull();
});

it("saves zero for a new task and opens custom minutes in Chinese", async () => {
  const view = render(<TaskDialog {...props} mode="create" defaultStartTime="09:00"/>);
  fireEvent.click(screen.getByRole("button", { name: i18n.t("dialog.more") }));
  fireEvent.change(screen.getByLabelText("Task name"), { target: { value: "Call" } });
  fireEvent.change(screen.getByLabelText("Notify me"), { target: { value: "0" } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  expect(props.onSave.mock.lastCall![0].notifyBefore).toBe(0);
  await i18n.changeLanguage("zh");
  view.rerender(<TaskDialog {...props} task={{ ...task, notifyBefore: 23 }}/>);
  expect(screen.getByLabelText("通知我")).toHaveDisplayValue("其他");
  expect(screen.getByLabelText("提前几分钟")).toHaveValue(23);
  expect(screen.getByText("按设置（提前 15 分钟）")).toBeInTheDocument();
});

it.each([
  [undefined, "This day only", 60, 30], [undefined, "Entire series", 60, 30],
  ["series", "This day only", 60, undefined], ["settings", "This day only", 60, 15],
  ["settings", "Entire series", null, 30], ["0", "Entire series", 0, 30], ["-1", "This day only", 60, -1],
] as const)("applies %s with %s", (value, scope, expected, override) => {
  const series = normalizeTask({ ...task, beginDate: date, recurrence: { frequency: "DAILY" }, notifyBefore: 60,
    occurrenceOverrides: { [date]: { notifyBefore: 30 } } });
  render(<TaskDialog {...props} task={{ ...series, notifyBefore: 30 }} occurrenceDateYmd={date} getTasks={() => [series]}/>);
  const select = screen.getByLabelText("Notify me");
  expect(select).toHaveDisplayValue("30 minutes before");
  expect(screen.getByText("Same as the other days (1 hour before)")).toBeInTheDocument();
  if (value) fireEvent.change(select, { target: { value } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  fireEvent.click(screen.getByRole("button", { name: scope }));
  const [saved, choice] = props.onSave.mock.lastCall!;
  const next = saveTaskCollection([series], saved, { scope: choice, editingSourceTask: series, occurrenceDateYmd: date, scheduleIsStored: true })[0];
  expect(next.notifyBefore).toBe(expected);
  expect(next.occurrenceOverrides?.[date]?.notifyBefore).toBe(override);
  expect(next.timeZone).toBe(series.timeZone);
  expect(next.timeMode).toBe(series.timeMode);
});

it("shows inherited minutes when turning an unchanged day into its own task", () => {
  const series = normalizeTask({ ...task, beginDate: date, recurrence: { frequency: "DAILY" }, notifyBefore: 60 });
  render(<TaskDialog {...props} task={series} occurrenceDateYmd={date}/>);
  expect(screen.getByLabelText("Notify me")).toHaveDisplayValue("Same as the other days (1 hour before)");
  fireEvent.click(screen.getByRole("button", { name: "Daily" }));
  fireEvent.mouseDown(screen.getAllByRole("combobox")[0]);
  fireEvent.click(screen.getByRole("option", { name: "Does not repeat" }));
  fireEvent.click(screen.getByRole("button", { name: "Done" }));
  expect(screen.getByLabelText("Notify me")).toHaveDisplayValue("1 hour before");
});

it("offers deadline choices only with a deadline", async () => {
  render(<TaskDialog {...props} task={task}/>);
  fireEvent.click(screen.getByRole("button", { name: i18n.t("dialog.more") }));
  expect(screen.queryByLabelText("Deadline reminder")).toBeNull();
  fireEvent.change(screen.getByLabelText("Deadline (optional)"), { target: { value: "2028-01-01" } });
  const select = screen.getByLabelText("Deadline reminder") as HTMLSelectElement;
  expect(Array.from(select.options, option => option.text)).toEqual(["1 day before", "3 days before", "1 week before", "Don't remind me"]);
  expect(screen.getByText("Named in your morning message.")).toBeVisible();
  for (const value of [7, -1, 1]) {
    fireEvent.change(select, { target: { value: String(value) } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(props.onSave.mock.lastCall![0].deadlineNotice).toBe(value === 1 ? null : value);
  }
  fireEvent.change(select, { target: { value: "7" } });
  const field = screen.getByLabelText("Deadline (optional)");
  fireEvent.change(field, { target: { value: "" } });
  expect(screen.queryByLabelText("Deadline reminder")).toBeNull();
  fireEvent.change(field, { target: { value: "2028-02-01" } });
  expect(screen.getByLabelText("Deadline reminder")).toHaveDisplayValue("1 week before");
  fireEvent.change(screen.getByLabelText("Deadline reminder"), { target: { value: "1" } });
  await i18n.changeLanguage("zh");
  expect(screen.getByLabelText("截止日期提醒")).toHaveDisplayValue("提前 1 天");
  fireEvent.change(document.querySelectorAll('input[type="date"]').item(document.querySelectorAll('input[type="date"]').length - 1), { target: { value: "" } });
  expect(screen.queryByLabelText("截止日期提醒")).toBeNull();
});

it.each([
  ["2026-01-10", "Today", "14:00"],
  ["2026-01-09", "Tomorrow", "14:00"],
  ["2026-01-08", "Pick a date", "14:00"],
  ["2026-01-10", "Pick a date", "17:00"],
  ["2026-01-10", "Tomorrow", "17:00"],
  ["2026-01-09", "Today", "17:00"],
])("only touches the schedule on %s if %s changes the selection", (today, name, time) => {
  vi.useFakeTimers({ toFake: ["Date"] });
  try {
    vi.setSystemTime(new Date(today + "T12:00"));
    render(<TaskDialog {...props} task={task}/>);
    fireEvent.click(screen.getByRole("button", { name }));
    fireEvent.click(screen.getByRole("button", { name: "More" }));
    fireEvent.change(screen.getByLabelText("When I travel"), { target: { value: "keep" } });
    expect(screen.getByLabelText("Start Time (Optional)")).toHaveValue(time);
  } finally {
    vi.useRealTimers();
  }
});
