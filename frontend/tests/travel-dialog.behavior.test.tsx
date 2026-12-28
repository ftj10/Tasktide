import { fireEvent, screen, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TaskDialog } from "../src/components/TaskDialog";
import { saveTaskCollection } from "../src/app/tasks";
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

  it("offers follow on creation and hides the choice for series", () => {
    const view = render(<TaskDialog {...props} mode="create" defaultStartTime="09:00"/>);
    expect(screen.getByLabelText(label)).toHaveValue("follow");
    view.rerender(<TaskDialog {...props} task={{ ...task, type: "RECURRING", recurrence: { frequency: "DAILY" } }}/>);
    expect(screen.queryByLabelText(label)).toBeNull();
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
  fireEvent.click(screen.getByRole("button", { name: /None \(Once\) Edit/ }));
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
  fireEvent.click(screen.getByRole("button", { name: /None \(Once\) Edit/ }));
  fireEvent.mouseDown(screen.getByRole("combobox"));
  fireEvent.click(screen.getByRole("option", { name: "Weekly" }));
  fireEvent.click(screen.getByRole("button", { name: "Tuesday" }));
  fireEvent.click(screen.getByRole("button", { name: "Done" }));
  fireEvent.change(screen.getByDisplayValue("2026-01-11"), { target: { value: "2026-01-12" } });
  fireEvent.click(screen.getByRole("button", { name: "Save", hidden: true }));
  expect(props.onSave.mock.lastCall?.[0].recurrence.weekdays).toEqual([2, 7]);
});
