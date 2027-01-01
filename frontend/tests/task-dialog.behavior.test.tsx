// INPUT: task dialog and invalid time input
// OUTPUT: behavior coverage for task validation
// EFFECT: Verifies the task editor blocks invalid timed-task saves
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, beforeEach, expect, it, vi } from "vitest";

import i18n from "../src/i18n";
import type { Task } from "../src/types";
import { TaskDialog } from "../src/components/TaskDialog";
import { readQuestion, renderWithProviders } from "./test-utils";
import { setScreenWidth } from "./setup";

describe("TaskDialog behavior", () => {
  beforeEach(async () => {
    setScreenWidth(1024);
    await i18n.changeLanguage("en");
  });

  it.each(["en", "zh"])("explains Location and note styles in %s", async language => {
    await i18n.changeLanguage(language);
    renderWithProviders(<TaskDialog open mode="create" defaultDateYmd="2026-04-20" onClose={vi.fn()} onSave={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: i18n.t("dialog.more") }));
    expect(screen.getByLabelText(i18n.t("common.locationOptional"))).toHaveAccessibleDescription(i18n.t("dialog.locationHint"));
    expect(screen.getByText(i18n.t("note.hint"), { normalizer: text => text })).toBeVisible();
  });

  it("blocks saving when end time is earlier than start time", async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();

    renderWithProviders(
      <TaskDialog
        open
        mode="create"
        defaultDateYmd="2026-04-20"
        onClose={vi.fn()}
        onSave={onSave}
      />
    );

    const priority = within(screen.getByRole("group", { name: "Priority" }));
    expect(priority.getByRole("button", { pressed: true })).toHaveTextContent("None");
    expect(priority.getAllByRole("button").map(button => button.textContent)).toEqual(["Urgent", "High", "Normal", "Low", "None"]);
    await user.click(priority.getByRole("button", { name: "High" }));
    await user.type(screen.getByLabelText("Task name"), "Late task");
    await user.type(screen.getByLabelText("Start Time (Optional)"), "1800");
    await user.type(screen.getByLabelText("End Time (Optional)"), "1700");

    expect(screen.getByText("End time must be equal to or later than start time.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    expect(onSave).not.toHaveBeenCalled();

    const endTime = screen.getByLabelText("End Time (Optional)");
    await user.clear(endTime);
    await user.type(endTime, "1900");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(onSave.mock.calls[0]?.[0]).toMatchObject({ emergency: 2 });
  });

  it("blocks saving when end date is earlier than begin date", async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();

    renderWithProviders(
      <TaskDialog
        open
        mode="create"
        defaultDateYmd="2026-04-20"
        onClose={vi.fn()}
        onSave={onSave}
      />
    );

    await user.type(screen.getByLabelText("Task name"), "Trip");
    await user.clear(screen.getByLabelText("End date"));
    await user.type(screen.getByLabelText("End date"), "2026-04-19");

    expect(screen.getByText("End date must be the same as or later than begin date.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    expect(onSave).not.toHaveBeenCalled();
  });

  it.each([
    ["a one-time task", "End date", { type: "ONCE" as const, date: "2026-04-20" }],
    ["a repeating task", "Begin date", { type: "RECURRING" as const, beginDate: "2026-04-20", recurrence: { frequency: "DAILY" as const } }],
  ])("blocks saving %s when the %s has a year the planner cannot store", (_name, label, schedule) => {
    renderWithProviders(
      <TaskDialog open mode="edit" defaultDateYmd="2026-04-20" onClose={vi.fn()} onSave={vi.fn()} task={{
        id: "trip", title: "Trip", createdAt: "2026-04-01T08:00:00.000Z", updatedAt: "2026-04-01T08:00:00.000Z", ...schedule,
      }} />
    );
    const save = screen.getByRole("button", { name: "Save" });
    expect(save).toBeEnabled();
    fireEvent.change(screen.getByLabelText(label), { target: { value: "20260-04-20" } });
    expect(save).toBeDisabled();
  });

  it("can move the start of a repeating task to a later day", () => {
    renderWithProviders(
      <TaskDialog open mode="edit" defaultDateYmd="2026-04-20" onClose={vi.fn()} onSave={vi.fn()} task={{
        id: "class", title: "Class", type: "RECURRING", beginDate: "2026-04-20", recurrence: { frequency: "DAILY" },
        createdAt: "2026-04-01T08:00:00.000Z", updatedAt: "2026-04-01T08:00:00.000Z",
      }} />
    );
    fireEvent.change(screen.getByLabelText("Begin date"), { target: { value: "2026-04-27" } });
    expect(screen.getByRole("button", { name: "Save" })).toBeEnabled();
    fireEvent.change(screen.getByLabelText("Start Time (Optional)"), { target: { value: "09:00" } });
    fireEvent.change(screen.getByLabelText("End Time (Optional)"), { target: { value: "08:00" } });
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
  });

  it("uses a full-screen dialog layout on mobile screens", () => {
    setScreenWidth(390);

    renderWithProviders(
      <TaskDialog
        open
        mode="create"
        defaultDateYmd="2026-04-20"
        onClose={vi.fn()}
        onSave={vi.fn()}
      />
    );

    expect(screen.getByRole("dialog")).toHaveClass("MuiDialog-paperFullScreen");
  });

  it("uses a full-screen repeat dialog layout on mobile screens", async () => {
    setScreenWidth(390);
    const user = userEvent.setup();

    renderWithProviders(
      <TaskDialog
        open
        mode="create"
        defaultDateYmd="2026-04-20"
        onClose={vi.fn()}
        onSave={vi.fn()}
      />
    );

    await user.click(screen.getByRole("button", { name: "Does not repeat" }));

    expect(document.querySelectorAll(".MuiDialog-paperFullScreen")).toHaveLength(2);
  });

  it.each([
    ["DAILY", "每 2 天"], ["WEEKLY", "每 2 周"], ["MONTHLY", "每 2 个月"], ["YEARLY", "每 2 年"],
  ] as const)("shows the selected Chinese interval for %s", async (frequency, interval) => {
    await i18n.changeLanguage("zh");
    renderWithProviders(<TaskDialog open mode="edit" defaultDateYmd="2026-04-20" onClose={vi.fn()} onSave={vi.fn()}
      task={{ id: "test", title: "Test", type: "RECURRING", beginDate: "2026-04-20", createdAt: "", updatedAt: "",
        recurrence: { frequency, interval: 2 } }}/>);
    fireEvent.click(screen.getByRole("button", { name: i18n.t("dialog.repeatOptions." + frequency.toLowerCase()) }));
    expect(screen.getByText(interval, { selector: '[role="combobox"]' })).toBeVisible();
    await i18n.changeLanguage("en");
  });

  it("keeps the repeat selector label fully visible in the repeat dialog", async () => {
    const user = userEvent.setup();

    renderWithProviders(
      <TaskDialog
        open
        mode="create"
        defaultDateYmd="2026-04-20"
        onClose={vi.fn()}
        onSave={vi.fn()}
      />
    );

    await user.click(screen.getByRole("button", { name: "Does not repeat" }));

    expect(screen.getAllByText("Repeat")[0]).toBeInTheDocument();
  });

  it("asks whether to update one day or the entire series when saving a repeating task edit", async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();

    renderWithProviders(
      <TaskDialog
        open
        mode="edit"
        defaultDateYmd="2026-04-22"
        occurrenceDateYmd="2026-04-22"
        task={{
          id: "repeat-1",
          title: "Weekly review",
          type: "RECURRING",
          beginDate: "2026-04-20",
          createdAt: "2026-04-20T00:00:00.000Z",
          updatedAt: "2026-04-20T00:00:00.000Z",
          recurrence: {
            frequency: "WEEKLY",
            interval: 1,
            weekdays: [3],
            until: null,
          },
        }}
        onClose={vi.fn()}
        onSave={onSave}
      />
    );

    await user.clear(screen.getByLabelText("Task name"));
    await user.type(screen.getByLabelText("Task name"), "Updated weekly review");
    await user.click(screen.getByRole("button", { name: "Save" }));
    await readQuestion();
    await user.click(screen.getByRole("button", { name: "This day only" }));

    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave.mock.calls[0][1]).toBe("single");
  });

  it("asks whether to delete one day or the entire series when deleting a repeating task edit", async () => {
    const user = userEvent.setup();
    const onDelete = vi.fn();

    renderWithProviders(
      <TaskDialog
        open
        mode="edit"
        defaultDateYmd="2026-04-22"
        occurrenceDateYmd="2026-04-22"
        task={{
          id: "repeat-delete-1",
          title: "Weekly review",
          type: "RECURRING",
          beginDate: "2026-04-20",
          createdAt: "2026-04-20T00:00:00.000Z",
          updatedAt: "2026-04-20T00:00:00.000Z",
          recurrence: {
            frequency: "WEEKLY",
            interval: 1,
            weekdays: [3],
            until: null,
          },
        }}
        onClose={vi.fn()}
        onSave={vi.fn()}
        onDelete={onDelete}
      />
    );

    await user.click(screen.getByRole("button", { name: "Delete" }));
    await readQuestion();
    await user.click(screen.getByRole("button", { name: "This day only" }));

    expect(onDelete).toHaveBeenCalledTimes(1);
    expect(onDelete).toHaveBeenCalledWith("repeat-delete-1", "single");
  });

  it("generates a fresh task id on each open so consecutive creates do not share the same id", async () => {
    const user = userEvent.setup();
    const savedTasks: { id: string }[] = [];

    const { rerender } = renderWithProviders(
      <TaskDialog
        open
        mode="create"
        defaultDateYmd="2026-05-05"
        onClose={vi.fn()}
        onSave={(task) => savedTasks.push({ id: task.id })}
      />
    );

    await user.type(screen.getByLabelText("Task name"), "First task");
    await user.click(screen.getByRole("button", { name: "Save" }));

    rerender(
      <TaskDialog
        open={false}
        mode="create"
        defaultDateYmd="2026-05-05"
        onClose={vi.fn()}
        onSave={(task) => savedTasks.push({ id: task.id })}
      />
    );

    rerender(
      <TaskDialog
        open
        mode="create"
        defaultDateYmd="2026-05-05"
        onClose={vi.fn()}
        onSave={(task) => savedTasks.push({ id: task.id })}
      />
    );

    await user.type(screen.getByLabelText("Task name"), "Second task");
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(savedTasks).toHaveLength(2);
    expect(savedTasks[0].id).not.toBe(savedTasks[1].id);
  });
});

it("keeps typed dates while switching modes and clears scheduling fields when saved without a date", () => {
  const save = vi.fn();
  renderWithProviders(<TaskDialog open mode="create" defaultDateYmd="2026-04-20" onSave={save} onClose={vi.fn()}/>);
  fireEvent.change(screen.getByLabelText("Task name"), { target: { value: "Read" } });
  fireEvent.change(screen.getByLabelText("Start Time (Optional)"), { target: { value: "10:15" } });
  const toggle = screen.getByRole("button", { name: "No date" });
  fireEvent.click(toggle);
  expect(screen.queryByLabelText("Begin date")).toBeNull();
  expect(screen.queryByLabelText("End Time (Optional)")).toBeNull();
  expect(screen.getByRole("button", { name: "Anytime" })).toHaveAttribute("aria-pressed", "true");
  fireEvent.click(screen.getByRole("button", { name: "Pick a date" }));
  expect(screen.getByLabelText("Start Time (Optional)")).toHaveValue("10:15");
  fireEvent.click(toggle);
  fireEvent.click(screen.getByRole("button", { name: "On the Horizon" }));
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  expect(save.mock.calls[0][0]).toMatchObject({ date: null, horizon: "HORIZON", beginDate: undefined, endDate: undefined, startTime: "", endTime: "" });
});

it.each([["Weekly", null], ["Monthly", null], ["Weekly", "2026-04-21"], ["Monthly", "2026-04-21"]])("starts an undated %s repeat today without a series prompt, first dated %s", async (frequency, dated) => {
  vi.useFakeTimers({ toFake: ["Date"] });
  try {
    vi.setSystemTime(new Date("2026-05-04T12:00"));
    setScreenWidth(320);
    const save = vi.fn();
    const user = userEvent.setup();
    const { getTaskOccurrence } = await import("../src/app/tasks");
    renderWithProviders(<TaskDialog open mode="edit" defaultDateYmd="2025-01-01" task={{
      id: "undated", type: "ONCE", date: dated, title: "Study", horizon: "DIRECTION", createdAt: "2025-01-01", updatedAt: "2025-01-01",
    }} onSave={save} onClose={vi.fn()}/>);
    if (dated) await user.click(screen.getByRole("button", { name: "No date" }));
    await user.click(screen.getByRole("button", { name: /^(Does not repeat|Daily|Weekly|Monthly|Yearly)$/ }));
    await user.click(screen.getAllByRole("combobox")[0]);
    await user.click(screen.getByRole("option", { name: frequency }));
    await user.click(screen.getByRole("button", { name: "Done" }));
    await user.click(await screen.findByRole("button", { name: "Save" }));
    expect(save).toHaveBeenCalledOnce();
    const item = save.mock.calls[0][0];
    expect(item).toMatchObject({ beginDate: "2026-05-04", horizon: null, recurrence: frequency === "Weekly" ? { weekdays: [1] } : { monthDays: [4] } });
    expect(getTaskOccurrence(item, frequency === "Weekly" ? "2026-05-11" : "2026-06-04")).toBeTruthy();
  } finally {
    vi.useRealTimers();
    setScreenWidth(1024);
  }
});

it("starts with today when an undated task gets a date again", () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  try {
    vi.setSystemTime(new Date("2026-05-04T12:00"));
    renderWithProviders(<TaskDialog open mode="edit" defaultDateYmd="2025-01-01" task={{
      id: "undated", type: "ONCE", date: null, title: "Study", createdAt: "2025-01-01", updatedAt: "2025-01-01",
    }} onSave={vi.fn()} onClose={vi.fn()}/>);
    const toggle = screen.getByRole("button", { name: "No date" });
    fireEvent.click(screen.getByRole("button", { name: "Pick a date" }));
    expect(screen.getByLabelText("Begin date")).toHaveValue("2026-05-04");
    fireEvent.change(screen.getByLabelText("Begin date"), { target: { value: "" } });
    fireEvent.click(toggle);
    fireEvent.click(screen.getByRole("button", { name: "Pick a date" }));
    expect(screen.getByLabelText("Begin date")).toHaveValue("2026-05-04");
  } finally {
    vi.useRealTimers();
  }
});

it("falls back to today's month day when the begin date is empty", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  try {
    vi.setSystemTime(new Date("2026-05-04T12:00"));
    const user = userEvent.setup();
    renderWithProviders(<TaskDialog open mode="edit" defaultDateYmd="2026-04-21" task={{
      id: "dated", type: "ONCE", date: "2026-04-21", title: "Study", createdAt: "2025-01-01", updatedAt: "2025-01-01",
    }} onSave={vi.fn()} onClose={vi.fn()}/>);
    fireEvent.change(screen.getByLabelText("Begin date"), { target: { value: "" } });
    await user.click(screen.getByRole("button", { name: /^(Does not repeat|Daily|Weekly|Monthly|Yearly)$/ }));
    await user.click(screen.getAllByRole("combobox")[0]);
    await user.click(screen.getByRole("option", { name: "Monthly" }));
    await user.click(screen.getAllByRole("combobox")[2]);
    await user.click(screen.getByRole("option", { name: "21" }));
    expect(screen.queryByText("NaN")).toBeNull();
    expect(screen.getByRole("option", { name: "4" })).toHaveAttribute("aria-selected", "true");
  } finally {
    vi.useRealTimers();
  }
});

it("stays undated in its section when a repeat is tried and set back to none", async () => {
  const save = vi.fn();
  const user = userEvent.setup();
  renderWithProviders(<TaskDialog open mode="edit" defaultDateYmd="2026-04-21" task={{
    id: "undated", type: "ONCE", date: null, horizon: "DIRECTION", title: "Study", createdAt: "2025-01-01", updatedAt: "2025-01-01",
  }} onSave={save} onClose={vi.fn()}/>);
  await user.click(screen.getByRole("button", { name: /^(Does not repeat|Daily|Weekly|Monthly|Yearly)$/ }));
  for (const name of ["Weekly", "Monthly", "Does not repeat"]) {
    await user.click(screen.getAllByRole("combobox")[0]);
    await user.click(screen.getByRole("option", { name }));
  }
  await user.click(screen.getByRole("button", { name: "Done" }));
  await user.click(await screen.findByRole("button", { name: "Save" }));
  expect(save.mock.calls[0][0]).toMatchObject({ date: null, horizon: "DIRECTION" });
});

it("normalizes a loose default day when creating a task", () => {
  const { container } = renderWithProviders(<TaskDialog open mode="create" defaultDateYmd="2026-5-1" onClose={vi.fn()} onSave={vi.fn()}/>);
  fireEvent.click(screen.getByRole("button", { name: "More" }));
  const dates = [...container.ownerDocument.querySelectorAll<HTMLInputElement>('input[type="date"]')];
  expect(dates.map(field => field.value)).toEqual(["2026-05-01","2026-05-01", ""]);
});

it.each([["9:00 AM", "10:00 AM"], ["09:00 AM", "01:00 PM"]])("saves a task whose times %s and %s cannot be read, and keeps them as written", async (startTime, endTime) => {
  await i18n.changeLanguage("en");
  const onSave = vi.fn();
  renderWithProviders(<TaskDialog open mode="edit" defaultDateYmd="2026-04-20" onClose={vi.fn()} onSave={onSave} task={{
    id: "a", title: "Old", type: "ONCE", date: "2026-04-20", beginDate: "2026-04-20", endDate: "2026-04-20",
    startTime, endTime, createdAt: "2026-04-20", updatedAt: "2026-04-20" }} />);
  fireEvent.change(screen.getByLabelText("Task name"), { target: { value: "New" } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  expect(onSave.mock.lastCall?.[0]).toMatchObject({ title: "New", startTime, endTime });
});

it.each(["create", "edit"] as const)("follows repeat defaults until the checkbox is touched in %s mode", async mode => {
  await i18n.changeLanguage("en");
  setScreenWidth(320);
  const user = userEvent.setup();
  const task = { id: "a", type: "ONCE" as const, date: "2026-04-20", title: "Study", createdAt: "", updatedAt: "" };
  renderWithProviders(<TaskDialog open mode={mode} defaultDateYmd={task.date} task={task} onSave={vi.fn()} onClose={vi.fn()} />);
  fireEvent.click(screen.getByRole("button", { name: "More" }));
  const check = () => screen.getByRole("checkbox", { name: "I need to tick this off" });
  async function repeat(name: string | RegExp) {
    await user.click(screen.getByRole("button", { name: /^(Does not repeat|Daily|Weekly|Monthly|Yearly)$/ }));
    await user.click(screen.getAllByRole("combobox")[0]);
    await user.click(screen.getByRole("option", { name }));
    await user.click(screen.getByRole("button", { name: "Done" }));
    await screen.findByRole("checkbox", { name: "I need to tick this off" });
  }
  expect(check()).toBeChecked();
  await repeat("Weekly");
  await waitFor(() => expect(screen.getAllByRole("dialog")).toHaveLength(1));
  expect(check()).not.toBeChecked();
  await repeat("Does not repeat");
  expect(check()).toBeChecked();
  check().focus();
  await user.keyboard("  ");
  await repeat("Weekly");
  await waitFor(() => expect(screen.getAllByRole("dialog")).toHaveLength(1));
  expect(check()).toBeChecked();
});

it.each([
  ["en", "I need to tick this off", "Only shown on your calendar. Never overdue.", "Removed 30 days after its last day."],
  ["zh", "我需要勾选完成", "只显示在日历中，不会逾期。", "最后一天过后 30 天自动删除。"],
])("labels the checkbox and explains one-time retention at 320 px in %s", async (language, label, helper, retention) => {
  await i18n.changeLanguage(language);
  try {
    setScreenWidth(320);
    renderWithProviders(<TaskDialog open mode="create" defaultDateYmd="2026-04-20" onSave={vi.fn()} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: i18n.t("dialog.more") }));
    const check = screen.getByRole("checkbox", { name: label });
    expect(check.closest("label")).toHaveStyle({ minHeight: "44px" });
    check.focus();
    await userEvent.keyboard(" ");
    expect(check).not.toBeChecked();
    expect(screen.getByText(text => text.includes(helper) && text.includes(retention))).toBeVisible();
  } finally {
    await i18n.changeLanguage("en");
    setScreenWidth(1024);
  }
});

it.each([null, "2026-04-20"])("hides tracking for an undated or finished one-time task dated %s", date => {
  renderWithProviders(<TaskDialog open mode="edit" defaultDateYmd="2026-04-20" onSave={vi.fn()} onClose={vi.fn()}
    task={{ id: "old", type: "ONCE", title: "Old", date, completedAt: date, createdAt: "", updatedAt: "" }} />);
  fireEvent.click(screen.getByRole("button", { name: "More" }));
  expect(screen.queryByRole("checkbox", { name: "I need to tick this off" })).toBeNull();
});

it.each([true, false])("saves the displayed setting when converting a task with recurring=%s", async recurring => {
  const user = userEvent.setup();
  const save = vi.fn();
  const day = "2026-04-20";
  renderWithProviders(<TaskDialog open mode="edit" defaultDateYmd={day} onSave={save} onClose={vi.fn()}
    task={{ id: "task", type: recurring ? "RECURRING" : "ONCE", recurrence: { frequency: recurring ? "DAILY" : "NONE" },
      beginDate: day, title: "Study", trackCompletion: false, createdAt: day, updatedAt: day }} />);
  await user.click(screen.getByRole("button", { name: /^(Does not repeat|Daily|Weekly|Monthly|Yearly)$/ }));
  await user.click(screen.getAllByRole("combobox")[0]);
  await user.click(screen.getByRole("option", { name: recurring ? "Does not repeat" : "Weekly" }));
  await user.click(screen.getByRole("button", { name: "Done" }));
  await user.click(await screen.findByRole("button", { name: "Save" }));
  expect(save.mock.calls[0][0]).toMatchObject({ type: recurring ? "ONCE" : "RECURRING", trackCompletion: recurring });
});

it("shows tracking after choosing a repeat for a finished one-time task", async () => {
  const user = userEvent.setup();
  const date = "2026-04-20";
  renderWithProviders(<TaskDialog open mode="edit" defaultDateYmd={date} onSave={vi.fn()} onClose={vi.fn()}
    task={{ id: "old", type: "ONCE", title: "Old", date, completedAt: date, createdAt: date, updatedAt: date }} />);
  await user.click(screen.getByRole("button", { name: /^(Does not repeat|Daily|Weekly|Monthly|Yearly)$/ }));
  await user.click(screen.getAllByRole("combobox")[0]);
  await user.click(screen.getByRole("option", { name: "Weekly" }));
  await user.click(screen.getByRole("button", { name: "Done" }));
  await user.click(await screen.findByRole("button", { name: "More" }));
  expect(await screen.findByLabelText("I need to tick this off")).not.toBeChecked();
});

it.each(["en", "zh"])("keeps all five named priorities together at 320px in %s", async language => {
  await i18n.changeLanguage(language);
  setScreenWidth(320);
  renderWithProviders(<TaskDialog open mode="create" defaultDateYmd="2026-04-20" onSave={vi.fn()} onClose={vi.fn()} />);
  const group = screen.getByRole("group", { name: i18n.t("common.priority") });
  expect(group).toHaveStyle({ gridTemplateColumns: "repeat(auto-fit, minmax(3rem, 1fr))" });
  for (const level of ["urgent", "high", "normal", "low", "none"]) {
    const button = within(group).getByRole("button", { name: i18n.t("priority." + level) });
    fireEvent.click(button);
    expect(within(group).getByRole("button", { pressed: true })).toBe(button);
    expect(button).toHaveStyle({ borderWidth: "2px" });
  }
  await i18n.changeLanguage("en");
});

it.each([undefined, false])("keeps the setting %s of a finished task whose repeat was chosen and removed again", async original => {
  const user = userEvent.setup();
  const onSave = vi.fn();
  const date = "2026-04-20";
  renderWithProviders(<TaskDialog open mode="edit" defaultDateYmd={date} onSave={onSave} onClose={vi.fn()}
    task={{ id: "old", type: "ONCE", title: "Old", date, trackCompletion: original, completedAt: date, createdAt: date, updatedAt: date }} />);
  const repeat = async (name: string) => {
    await user.click(await screen.findByRole("button", { name: /^(Does not repeat|Daily|Weekly|Monthly|Yearly)$/ }));
    await user.click(screen.getAllByRole("combobox")[0]);
    await user.click(screen.getByRole("option", { name }));
    await user.click(screen.getByRole("button", { name: "Done" }));
  };
  await repeat("Weekly");
  if (original === undefined) await user.click(await screen.findByRole("button", { name: "More" }));
  await user.click(await screen.findByLabelText("I need to tick this off"));
  if (original === undefined) await user.click(screen.getByLabelText("I need to tick this off"));
  await repeat("Does not repeat");
  await user.click(await screen.findByRole("button", { name: "Save" }));
  expect(screen.queryByLabelText("I need to tick this off")).not.toBeInTheDocument();
  expect(onSave.mock.calls[0][0]).toMatchObject({ type: "ONCE", completedAt: date });
  expect(onSave.mock.calls[0][0].trackCompletion).toBe(original);
});

const dialogDay = "2026-04-20";
const onceTask = { id: "a", title: "Report", type: "ONCE" as const, date: dialogDay, beginDate: dialogDay, createdAt: dialogDay, updatedAt: dialogDay };
const dailyTask = { ...onceTask, type: "RECURRING" as const, date: undefined, recurrence: { frequency: "DAILY" as const } };

it.each([
  ["Save for a new task", undefined, ["Save"], "save"],
  ["Save for a one-time task", onceTask, ["Save"], "save"],
  ["Entire series after Save", dailyTask, ["Save", "Entire series"], "save"],
  ["This day only after Save", dailyTask, ["Save", "This day only"], "save"],
  ["Delete for a one-time task", onceTask, ["Delete"], "remove"],
  ["Entire series after Delete", dailyTask, ["Delete", "Entire series"], "remove"],
  ["This day only after Delete", dailyTask, ["Delete", "This day only"], "remove"],
])("acts once on a double click on %s, also after opening again", async (_name, task, buttons, action) => {
  const save = vi.fn(), remove = vi.fn();
  function Harness() {
    const [open, setOpen] = useState(true);
    return <>
      <button onClick={() => setOpen(true)}>Open again</button>
      <TaskDialog open={open} mode={task ? "edit" : "create"} task={task} defaultDateYmd={dialogDay} occurrenceDateYmd={dialogDay}
        onClose={() => setOpen(false)} onSave={save} onDelete={remove} />
    </>;
  }
  renderWithProviders(<Harness />);
  const called = action === "save" ? save : remove;
  const run = () => {
    fireEvent.change(screen.getByLabelText("Task name"), { target: { value: "Report" } });
    for (const name of buttons.slice(0, -1)) fireEvent.click(screen.getByRole("button", { name }));
    const last = screen.getByRole("button", { name: buttons[buttons.length - 1] });
    fireEvent.click(last);
    fireEvent.click(last);
  };
  run();
  expect(called).toHaveBeenCalledTimes(1);
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  fireEvent.click(screen.getByText("Open again"));
  run();
  expect(called).toHaveBeenCalledTimes(2);
  expect(save.mock.calls.length + remove.mock.calls.length).toBe(2);
  expect(called.mock.calls.map(call => call[1])).toEqual(Array(2).fill(buttons[buttons.length - 1] === "This day only" ? "single" : "series"));
});

it.each([["Save", 1280], ["Delete", 1280], ["Save", 390], ["Delete", 390]])("keeps the question open when the double click on %s reaches it at %i px", (name, width) => {
  setScreenWidth(width);
  const now = vi.spyOn(performance, "now").mockReturnValue(20_000);
  const save = vi.fn(), remove = vi.fn();
  renderWithProviders(<TaskDialog open mode="edit" task={dailyTask} defaultDateYmd={dialogDay} occurrenceDateYmd={dialogDay}
    onClose={vi.fn()} onSave={save} onDelete={remove} />);
  fireEvent.click(screen.getByRole("button", { name }));
  const question = screen.getByRole("dialog", { name: name === "Save" ? "Update repeating task" : "Delete repeating task" });
  const backdrop = question.closest(".MuiDialog-container")!;
  const press = () => {
    fireEvent.mouseDown(backdrop);
    fireEvent.click(backdrop, { detail: 1 });
  };
  now.mockReturnValue(20_499);
  for (const choice of ["Entire series", "This day only", "Cancel"]) fireEvent.click(within(question).getByRole("button", { name: choice }), { detail: 2 });
  press();
  expect(save.mock.calls.length + remove.mock.calls.length).toBe(0);
  expect(question).toBeVisible();
  now.mockReturnValue(20_500);
  fireEvent.click(within(question).getByRole("button", { name: "Entire series" }), { detail: 1 });
  expect((name === "Save" ? save : remove).mock.lastCall?.[1]).toBe("series");
  now.mockRestore();
});

it("hides the deadline while a repeat is chosen, brings it back for a one-time task and saves none for a series", async () => {
  await i18n.changeLanguage("en");
  const save = vi.fn();
  const user = userEvent.setup();
  renderWithProviders(<TaskDialog open mode="edit" defaultDateYmd="2026-04-20" task={{
    id: "a", type: "ONCE", date: "2026-04-20", title: "Paper", deadline: "2026-04-24", parentId: "goal", createdAt: "", updatedAt: "",
  }} onSave={save} onClose={vi.fn()} />);
  async function repeat(name: string | RegExp) {
    await user.click(await screen.findByRole("button", { name: /^(Does not repeat|Daily|Weekly|Monthly|Yearly)$/ }));
    await user.click(screen.getAllByRole("combobox")[0]);
    await user.click(screen.getByRole("option", { name }));
    await user.click(screen.getByRole("button", { name: "Done" }));
    await waitFor(() => expect(screen.getAllByRole("dialog")).toHaveLength(1));
  }
  await repeat("Weekly");
  expect(screen.queryByLabelText("Deadline (optional)")).toBeNull();
  fireEvent.click(await screen.findByRole("button", { name: "Save" }));
  expect(save.mock.lastCall?.[0]).toMatchObject({ type: "RECURRING", deadline: null, parentId: null });
  await repeat("Does not repeat");
  expect(screen.getByLabelText("Deadline (optional)")).toHaveValue("2026-04-24");
  fireEvent.click(await screen.findByRole("button", { name: "Save" }));
  expect(save.mock.lastCall?.[0]).toMatchObject({ type: "ONCE", deadline: "2026-04-24", parentId: "goal" });
});

it.each([["2026-04-20", "20261-04-24"], ["2026-04-20", "0026-04-24"], [null, "20261-04-24"], [null, "0026-04-24"]])("does not save a task dated %s with the unreadable deadline %s", async (planned, typed) => {
  await i18n.changeLanguage("en");
  const save = vi.fn();
  renderWithProviders(<TaskDialog open mode="edit" defaultDateYmd="2026-04-20" task={{
    id: "a", type: "ONCE", date: planned, title: "Paper", deadline: "2026-04-24", createdAt: "", updatedAt: "",
  }} onSave={save} onClose={vi.fn()} />);
  const deadline = screen.getByLabelText("Deadline (optional)");
  fireEvent.change(deadline, { target: { value: typed } });
  expect(screen.getByText("Enter a valid date with a four-digit year.")).toBeVisible();
  expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
  fireEvent.change(deadline, { target: { value: "2026-04-25" } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  expect(save.mock.lastCall?.[0]).toMatchObject({ deadline: "2026-04-25" });
});

describe("Supports", () => {
  const item = (id: string, fields: Partial<Task> = {}): Task => ({ id, title: id, type: "ONCE", date: null, createdAt: "2026-01-01", updatedAt: "2026-01-01", ...fields });
  const goal = item("Goal", { horizon: "DIRECTION" }), project = item("Project", { horizon: "HORIZON" });
  const field = () => screen.getByRole("combobox", { name: "Supports (optional)" });
  function mountDialog(tasks: Task[], task?: Task) {
    let current = tasks;
    const onSave = vi.fn(), onClose = vi.fn();
    renderWithProviders(<TaskDialog open mode={task ? "edit" : "create"} task={task} defaultDateYmd="2026-05-04" getTasks={() => current} onSave={onSave} onClose={onClose}/>);
    if (!task?.parentId) fireEvent.click(screen.getByRole("button", { name: "More" }));
    return { onSave, onClose, store: (next: Task[]) => { current = next; } };
  }
  const pick = async (name: string) => {
    fireEvent.mouseDown(field());
    fireEvent.click(await screen.findByRole("option", { name }));
  };
  const save = () => fireEvent.click(screen.getByRole("button", { name: "Save" }));
  beforeEach(async () => { await i18n.changeLanguage("en"); });

  it("lists long-term items first, without the item or its own steps, and saves the choice", async () => {
    const child = item("Child", { parentId: "Project", horizon: "HORIZON" });
    const { onSave } = mountDialog([project, goal, child, item("Near")], project);
    fireEvent.mouseDown(field());
    expect((await screen.findAllByRole("option")).map(option => option.textContent)).toEqual(["None", "Goal"]);
    fireEvent.click(screen.getByRole("option", { name: "Goal" }));
    expect(field()).toHaveTextContent("Goal");
    save();
    expect(onSave.mock.calls[0][0]).toMatchObject({ id: "Project", parentId: "Goal" });
  });

  it("keeps a parent that moved to Up Next selectable, and removes it with None", async () => {
    const near = item("Near", { horizon: "NEXT" });
    const child = item("Child", { parentId: "Near" });
    const { onSave } = mountDialog([near, child], child);
    expect(field()).toHaveTextContent("Near");
    await pick("None");
    fireEvent.mouseDown(field());
    expect(await screen.findByRole("option", { name: "Near" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("option", { name: "None" }));
    save();
    expect(onSave.mock.calls[0][0].parentId).toBeNull();
  });

  it("saves the parent it shows when another device changed it while the editor was open", () => {
    const child = item("Child", { parentId: "Goal" });
    const onSave = vi.fn();
    let current = [goal, project, child];
    function Editor() {
      const [, refresh] = useState(0);
      return <><button onClick={() => refresh(1)}>refresh</button>
        <TaskDialog open mode="edit" task={child} defaultDateYmd="2026-05-04" getTasks={() => current} onSave={onSave} onClose={vi.fn()}/></>;
    }
    renderWithProviders(<Editor/>);
    current = [goal, project, { ...child, parentId: "Project" }];
    fireEvent.click(screen.getByText("refresh"));
    expect(field()).toHaveTextContent("Project");
    save();
    expect(onSave.mock.calls[0][0].parentId).toBe("Project");
  });

  it("shows None for a link that does not count, and keeps it until it is changed", () => {
    const child = item("Child", { parentId: "Goal" });
    const { onSave } = mountDialog([{ ...goal, completedAt: "2026-05-01" }, child], child);
    expect(field()).toHaveTextContent("None");
    save();
    expect(onSave.mock.calls[0][0].parentId).toBe("Goal");
  });

  it.each([["deleted", []], ["ticked", [{ ...goal, completedAt: "2026-05-01" }]], ["linked below the task", [{ ...goal, parentId: "Child" }]]])("refuses a parent that was just %s and stays open", async (_name, change) => {
    const child = item("Child");
    const { onSave, onClose, store } = mountDialog([goal, project, child], child);
    await pick("Goal");
    fireEvent.click(screen.getByRole("button", { name: "More" }));
    store([...change, project, child]);
    save();
    expect(onSave).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByText("This item can't be chosen any more. Please choose again.")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "More" }));
    expect(field()).toBeVisible();
    await pick("Project");
    save();
    expect(onSave.mock.calls[0][0].parentId).toBe("Project");
  });

  it("is not offered for repeating or finished tasks, or without a task list", () => {
    const repeating = item("Gym", { type: "RECURRING", date: undefined, beginDate: "2026-05-04", recurrence: { frequency: "DAILY", interval: 1, until: null } });
    for (const task of [repeating, item("Done", { completedAt: "2026-05-01" })]) {
      const view = renderWithProviders(<TaskDialog open mode="edit" task={task} defaultDateYmd="2026-05-04" getTasks={() => [goal, task]} onSave={vi.fn()} onClose={vi.fn()}/>);
      expect(screen.queryByLabelText("Supports (optional)")).toBeNull();
      view.unmount();
    }
    renderWithProviders(<TaskDialog open mode="create" defaultDateYmd="2026-05-04" onSave={vi.fn()} onClose={vi.fn()}/>);
    expect(screen.queryByLabelText("Supports (optional)")).toBeNull();
  });
});

it("saves tomorrow with high priority without opening More", () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  try {
    vi.setSystemTime(new Date("2026-04-20T12:00"));
    const save = vi.fn();
    renderWithProviders(<TaskDialog open mode="create" defaultDateYmd={dialogDay} onClose={vi.fn()} onSave={save}/>);
    fireEvent.change(screen.getByLabelText("Task name"), { target: { value: "Report" } });
    fireEvent.click(screen.getByRole("button", { name: "Tomorrow" }));
    fireEvent.click(screen.getByRole("button", { name: "High" }));
    expect(screen.getByLabelText("Deadline (optional)")).not.toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(save).toHaveBeenCalledWith(expect.objectContaining({
      title: "Report", date: "2026-04-21", beginDate: "2026-04-21", endDate: "2026-04-21", emergency: 2,
    }), "series");
  } finally {
    vi.useRealTimers();
  }
});

const saveCases: [string, Partial<Task>][] = [
  ["one day", {}],
  ["several days", { endDate: "2026-04-24" }],
  ["anytime", { date: null, horizon: "NEXT" }],
  ["horizon", { date: null, horizon: "HORIZON" }],
  ["direction", { date: null, horizon: "DIRECTION" }],
  ["deadline", { date: null, horizon: "NEXT", deadline: "2026-07-20", deadlineNotice: 3 }],
  ["finished", { completedAt: "2026-04-21" }],
  ["without a tick", { trackCompletion: false }],
  ["daily", { recurrence: { frequency: "DAILY" } }],
  ["weekly", { recurrence: { frequency: "WEEKLY", weekdays: [1, 3] } }],
  ["monthly", { recurrence: { frequency: "MONTHLY", monthDays: [20] } }],
  ["yearly", { recurrence: { frequency: "YEARLY", interval: 2 } }],
  ["single", { recurrence: { frequency: "DAILY" }, trackCompletion: true, startTime: "10:00", notifyBefore: 15 }],
  ["imported", { syllabusImportBatchId: "batch", location: "Room 2", description: "Bring notes", mapProvider: "apple" }],
  ["parent", { parentId: "goal" }],
  ["travel", { startTime: "09:00", endTime: "10:00", timeZone: "Asia/Tokyo", timeMode: "follow" }],
  ["AI", { startTime: "11:00", notifyBefore: 0, timeMode: "keep", timeZone: "America/Toronto" }],
];

it.each(saveCases)("preserves saved values for %s untouched and renamed", (kind, fields) => {
  const single = kind === "single";
  const repeat = fields.recurrence;
  const undated = fields.date === null;
  const task: Task = { ...onceTask, endDate: dialogDay, startTime: "", endTime: "", ...fields,
    ...(undated && { beginDate: undefined, endDate: undefined }),
    ...(repeat && { type: "RECURRING", date: undefined, endDate: undefined }) };
  for (const title of ["Report", "Renamed"]) {
    const save = vi.fn();
    const view = renderWithProviders(<TaskDialog open mode="edit" task={task} defaultDateYmd={dialogDay}
      unsaved={kind === "AI"} occurrenceDateYmd={single ? dialogDay : undefined}
      getTasks={() => [task, { ...onceTask, id: "goal", date: null, horizon: "DIRECTION" }]} onClose={vi.fn()} onSave={save}/>);
    if (title !== task.title) fireEvent.change(screen.getByLabelText("Task name"), { target: { value: title } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    if (repeat) fireEvent.click(screen.getByRole("button", { name: single ? "This day only" : "Entire series" }));
    expect(save.mock.calls).toStrictEqual([[{
      timeMode: null, timeZone: null, deadline: null, deadlineNotice: null, notifyBefore: null, horizon: null, parentId: null,
      trackCompletion: undated ? true : undefined, emergency: 5, location: "", description: "", mapProvider: "google",
      done: undefined, completedAt: null, occurrenceOverrides: {}, weekday: undefined,
      ...task, title, updatedAt: expect.any(String),
      recurrence: repeat ? { interval: 1, until: null, weekdays: undefined, monthDays: undefined, ...repeat }
        : { frequency: "NONE", interval: 1, until: null },
      ...(single && { trackCompletion: undefined, timeMode: undefined, notifyBefore: undefined }),
    }, single ? "single" : "series"]]);
    view.unmount();
  }
});

const button = (name: string) => screen.getByRole("button", { name });
const press = (name: string) => fireEvent.click(button(name));
const change = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe("When", () => {
  it("derives the choice from both days, remembers an explicit pick and resets it on reopen", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(new Date(dialogDay + "T12:00"));
      const dialog = (open: boolean) => <TaskDialog open={open} mode="create" defaultDateYmd={dialogDay} onSave={vi.fn()} onClose={vi.fn()}/>;
      const view = renderWithProviders(dialog(true));
      const selected = () => within(screen.getByRole("group", { name: "When" })).getByRole("button", { pressed: true }).textContent;
      expect(selected()).toBe("Today");
      expect(screen.queryByLabelText("Begin date")).toBeNull();
      press("Tomorrow");
      expect(selected()).toBe("Tomorrow");
      press("Pick a date");
      expect(screen.getByLabelText("Begin date")).toHaveValue("2026-04-21");
      expect(screen.getByLabelText("End date")).toHaveValue("2026-04-21");
      change("End date", "");
      expect(selected()).toBe("Pick a date");
      change("End date", dialogDay);
      change("Begin date", dialogDay);
      expect(selected()).toBe("Pick a date");
      press("No date");
      press("No date");
      expect(selected()).toBe("No date");
      expect(screen.queryByLabelText("Start Time (Optional)")).toBeNull();
      press("Today");
      expect(selected()).toBe("Today");
      press("Pick a date");
      view.rerender(dialog(false));
      view.rerender(dialog(true));
      expect(selected()).toBe("Today");
    } finally {
      vi.useRealTimers();
    }
  });

  it.each([["Today", "2026-04-21"], ["Tomorrow", "2026-04-22"]])("sets both days at the moment %s is pressed", (name, date) => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(new Date(dialogDay + "T23:59"));
      const save = vi.fn();
      renderWithProviders(<TaskDialog open mode="edit" task={onceTask} defaultDateYmd={dialogDay} onSave={save} onClose={vi.fn()}/>);
      vi.setSystemTime(new Date("2026-04-21T00:01"));
      press(name);
      press("Save");
      expect(save.mock.calls[0][0]).toMatchObject({ date, beginDate: date, endDate: date });
    } finally {
      vi.useRealTimers();
    }
  });

  it("opens Pick a date on the first press after Today becomes yesterday", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(new Date(dialogDay + "T23:59"));
      renderWithProviders(<TaskDialog open mode="create" defaultDateYmd={dialogDay} onSave={vi.fn()} onClose={vi.fn()}/>);
      vi.setSystemTime(new Date("2026-04-21T00:01"));
      press("Pick a date");
      expect(screen.getByLabelText("Begin date")).toHaveValue(dialogDay);
      expect(screen.getByLabelText("End date")).toHaveValue(dialogDay);
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps the date fields while a range is typed, also when it passes today", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(new Date(dialogDay + "T12:00"));
      renderWithProviders(<TaskDialog open mode="create" defaultDateYmd={dialogDay} defaultEndDateYmd="2026-04-21"
        onSave={vi.fn()} onClose={vi.fn()}/>);
      expect(button("Pick a date")).toHaveAttribute("aria-pressed", "true");
      press("Pick a date");
      change("End date", "20260-04-21");
      expect(button("Pick a date")).toHaveAttribute("aria-pressed", "true");
      change("End date", dialogDay);
      expect(button("Pick a date")).toHaveAttribute("aria-pressed", "true");
      change("End date", "2026-04-25");
      expect(screen.getByLabelText("End date")).toHaveValue("2026-04-25");
      press("Today");
      expect(screen.queryByLabelText("Begin date")).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("shows only the first day for a repeat", () => {
    renderWithProviders(<TaskDialog open mode="edit" task={dailyTask} defaultDateYmd={dialogDay} onSave={vi.fn()} onClose={vi.fn()}/>);
    expect(screen.queryByRole("group", { name: "When" })).toBeNull();
    expect(screen.getByLabelText("Begin date")).toBeVisible();
    expect(screen.queryByLabelText("End date")).toBeNull();
  });
});

it.each(["Close", "Escape", "Cancel"])("discards the draft with %s", action => {
  const save = vi.fn(), close = vi.fn();
  renderWithProviders(<TaskDialog open mode="create" defaultDateYmd={dialogDay} onSave={save} onClose={close}/>);
  change("Task name", "Draft");
  if (action === "Escape") fireEvent.keyDown(screen.getByLabelText("Task name"), { key: "Escape" });
  else press(action);
  expect(close).toHaveBeenCalledOnce();
  expect(save).not.toHaveBeenCalled();
});

const moreCases: [Partial<Task>, string][] = [
  [{ deadline: "2026-07-20" }, "Deadline Jul 20"],
  [{ trackCompletion: false }, "no tick"],
  [{ ...dailyTask, trackCompletion: true }, "tick required"],
  [{ startTime: "10:00", notifyBefore: 0 }, "notification"],
  [{ startTime: "10:00", timeMode: "keep" }, "travel setting"],
  [{ location: "Gym" }, "place"],
  [{ description: "Read" }, "note"],
  [{ parentId: "goal" }, "bigger goal"],
];

it.each(moreCases)("opens More for %j and describes the setting when closed", (fields, text) => {
  const task = { ...onceTask, ...fields };
  renderWithProviders(<TaskDialog open mode="edit" task={task} unsaved getTasks={() => [task]} defaultDateYmd={dialogDay} onSave={vi.fn()} onClose={vi.fn()}/>);
  const more = button("More");
  expect(more).toHaveAttribute("aria-expanded", "true");
  press("More");
  expect(document.getElementById(more.getAttribute("aria-controls")!)).not.toBeVisible();
  expect(more).toHaveAccessibleDescription(expect.stringContaining(text));
});

it("keeps a hidden map provider and saves the collapsed draft", () => {
  const save = vi.fn();
  localStorage.setItem("defaultMapProvider", "apple");
  try {
    renderWithProviders(<TaskDialog open mode="create" defaultDateYmd={dialogDay} onSave={save} onClose={vi.fn()}/>);
    expect(button("More")).toHaveAccessibleDescription(i18n.t("dialog.moreHint"));
    press("More");
    expect(screen.queryByLabelText("Map Provider")).toBeNull();
    change("Task name", "Report");
    change("Deadline (optional)", "2026-07-20");
    change("Description (Optional)", "Read");
    change("Location (Optional)", "Hall");
    expect(screen.getByRole("combobox", { name: "Map Provider" })).toHaveTextContent("Apple Maps");
    change("Location (Optional)", "");
    expect(screen.queryByLabelText("Map Provider")).toBeNull();
    press("More");
    expect(button("More")).toHaveAccessibleDescription(/Deadline Jul 20.*?, note/);
    press("More");
    expect(screen.getByLabelText("Description (Optional)")).toHaveValue("Read");
    press("More");
    press("Save");
    expect(save.mock.calls[0][0]).toMatchObject({ deadline: "2026-07-20", description: "Read", location: "", mapProvider: "apple" });
    expect(localStorage.getItem("defaultMapProvider")).toBe("apple");
  } finally {
    localStorage.removeItem("defaultMapProvider");
  }
});

it.each(["deadline", "afterDeadline", "lead"])("keeps More open and directs Enter to the %s error", error => {
  const save = vi.fn();
  renderWithProviders(<TaskDialog open mode="create" defaultDateYmd={dialogDay} defaultStartTime="09:00" onSave={save} onClose={vi.fn()}/>);
  change("Task name", "Report");
  press("More");
  if (error === "lead") {
    change("Notify me", "other");
    change("Start Time (Optional)", "");
    press("More");
    change("Start Time (Optional)", "09:00");
  } else if (error === "afterDeadline") {
    change("Deadline (optional)", dialogDay);
    press("More");
    change("End date", "2026-04-21");
  } else change("Deadline (optional)", "20260-07-20");
  press("More");
  expect(button("More")).toHaveAttribute("aria-expanded", "true");
  const title = screen.getByLabelText("Task name");
  title.focus();
  fireEvent.keyDown(title, { key: "Enter" });
  expect(screen.getByLabelText(error === "lead" ? /Minutes before/ : "Deadline (optional)")).toHaveFocus();
  expect(save).not.toHaveBeenCalled();
});

it("opens More for a half-typed deadline that the browser refuses", async () => {
  renderWithProviders(<TaskDialog open mode="create" defaultDateYmd={dialogDay} onSave={vi.fn()} onClose={vi.fn()}/>);
  const field = document.querySelector<HTMLInputElement>('[id] input[type="date"]')!;
  const report = vi.spyOn(field, "reportValidity");
  expect(button("More")).toHaveAttribute("aria-expanded", "false");
  expect(fireEvent(field, new Event("invalid", { cancelable: true }))).toBe(false);
  expect(button("More")).toHaveAttribute("aria-expanded", "true");
  await waitFor(() => expect(report).toHaveBeenCalled());
  expect(fireEvent(field, new Event("invalid", { cancelable: true }))).toBe(true);
});

it("forgets an error under More when the window opens for the next task", () => {
  const dialog = (open: boolean) => <TaskDialog open={open} mode="create" defaultDateYmd={dialogDay} onSave={vi.fn()} onClose={vi.fn()}/>;
  const view = renderWithProviders(dialog(true));
  press("More");
  change("Deadline (optional)", "2026-01-01");
  expect(button("More")).toHaveAttribute("aria-disabled", "true");
  view.rerender(dialog(false));
  view.rerender(dialog(true));
  expect(button("More")).toHaveAttribute("aria-expanded", "false");
});

it("leaves the focus in the name when Enter confirms Chinese input", () => {
  renderWithProviders(<TaskDialog open mode="create" defaultDateYmd={dialogDay} onSave={vi.fn()} onClose={vi.fn()}/>);
  press("More");
  change("Deadline (optional)", "2026-01-01");
  const name = screen.getByLabelText("Task name");
  name.focus();
  fireEvent.keyDown(name, { key: "Enter", keyCode: 229 });
  expect(name).toHaveFocus();
  fireEvent.keyDown(name, { key: "Enter", keyCode: 13 });
  expect(screen.getByLabelText("Deadline (optional)")).toHaveFocus();
});

it("leaves the task window height alone on wide screens", () => {
  setScreenWidth(1024);
  vi.stubGlobal("visualViewport", Object.assign(new EventTarget(), { height: 384, offsetTop: 330, scale: 1 }));
  try {
    renderWithProviders(<TaskDialog open mode="create" defaultDateYmd={dialogDay} onSave={vi.fn()} onClose={vi.fn()}/>);
    expect(screen.getByRole("dialog").style.height).toBe("");
  } finally {
    vi.unstubAllGlobals();
  }
});

it("fits a phone held sideways above its keyboard", () => {
  setScreenWidth(844);
  const viewport = Object.assign(new EventTarget(), { height: 390, offsetTop: 0, scale: 1 });
  vi.stubGlobal("visualViewport", viewport);
  vi.stubGlobal("innerHeight", 390);
  try {
    renderWithProviders(<TaskDialog open mode="create" defaultDateYmd={dialogDay} onSave={vi.fn()} onClose={vi.fn()}/>);
    viewport.height = 190;
    fireEvent(viewport as unknown as Window, new Event("resize"));
    expect(screen.getByRole("dialog")).toHaveStyle({ height: "190px" });
  } finally {
    vi.unstubAllGlobals();
  }
});

it.each([true, false])("keeps Save outside the phone scroller with visualViewport=%s", available => {
  setScreenWidth(390);
  const viewport = Object.assign(new EventTarget(), { height: 720, offsetTop: 0, scale: 1 });
  const remove = vi.spyOn(viewport, "removeEventListener");
  vi.stubGlobal("visualViewport", available ? viewport : undefined);
  try {
    const dialog = (open: boolean) => <TaskDialog open={open} mode="create" defaultDateYmd={dialogDay} onSave={vi.fn()} onClose={vi.fn()}/>;
    const view = renderWithProviders(dialog(true));
    const paper = screen.getByRole("dialog");
    const field = screen.getByLabelText("Task name");
    expect(field.closest(".MuiDialogContent-root")).not.toContainElement(button("Save"));
    if (!available) {
      expect(paper).toHaveStyle({ height: "100dvh" });
      return;
    }
    expect(paper).toHaveStyle({ height: "720px" });
    field.focus();
    field.scrollIntoView = vi.fn();
    viewport.height = 180;
    viewport.dispatchEvent(new Event("resize"));
    expect(paper).toHaveStyle({ height: "180px" });
    expect(field.scrollIntoView).toHaveBeenCalledOnce();
    viewport.offsetTop = 100;
    viewport.dispatchEvent(new Event("scroll"));
    expect(paper).toHaveStyle({ top: "100px" });
    viewport.scale = 2;
    viewport.height = 80;
    viewport.offsetTop = 200;
    viewport.dispatchEvent(new Event("resize"));
    viewport.dispatchEvent(new Event("scroll"));
    expect(paper).toHaveStyle({ top: "100px", height: "180px" });
    view.rerender(dialog(false));
    for (const event of ["scroll", "resize"]) expect(remove).toHaveBeenCalledWith(event, expect.any(Function));
  } finally {
    vi.unstubAllGlobals();
    setScreenWidth(1024);
  }
});
