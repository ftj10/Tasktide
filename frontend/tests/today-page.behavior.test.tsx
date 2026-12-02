// INPUT: today page task fixtures and completion actions
// OUTPUT: behavior coverage for retained task completion statistics
// EFFECT: Verifies Today hides completed tasks from active lists, stores recurring completion in task data, and visualizes recent productivity
import { loadNoteMarkupParser } from "../src/components/loadNoteMarkupParser";
import { MemoryRouter } from "react-router-dom";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { NOTE_COLORS } from "../src/app/noteMarkup";
import i18n from "../src/i18n";
import type { Task } from "../src/types";
import { TodayPage } from "../src/pages/TodayPage";
import { renderWithProviders } from "./test-utils";

beforeAll(async () => { await loadNoteMarkupParser(); });

describe("TodayPage behavior", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("en");
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("stores recurring-task completion inside the persisted task record", async () => {
    const user = userEvent.setup();
    const setTasks = vi.fn();
    const recurringTask: Task = {
      id: "recurring-1",
      title: "Weekly review",
      type: "RECURRING",
      beginDate: "2026-04-22",
      createdAt: "2026-04-20T08:00:00.000Z",
      updatedAt: "2026-04-20T08:00:00.000Z",
      recurrence: {
        frequency: "WEEKLY",
        interval: 1,
        weekdays: [3],
        until: null,
      },
    };

    renderWithProviders(<TodayPage tasks={[recurringTask]} setTasks={setTasks} />, "/?date=2026-04-22");

    await user.click(screen.getByRole("button", { name: "Done" }));
    const confirmDialog = screen.getByRole("dialog", { name: "Confirm" });
    await user.click(within(confirmDialog).getByRole("button", { name: "Done" }));

    expect(setTasks).toHaveBeenCalledTimes(1);
    const nextTasks = setTasks.mock.calls[0][0] as Task[];
    expect(nextTasks[0].occurrenceOverrides?.["2026-04-22"]?.completedAt).toMatch(/T/);
  });

  it("keeps completed tasks out of the active list while still counting them in the daily totals", () => {
    const completedTask: Task = {
      id: "completed-1",
      title: "Archived task",
      type: "ONCE",
      beginDate: "2026-04-22",
      date: "2026-04-22",
      completedAt: "2026-04-22T12:00:00.000Z",
      createdAt: "2026-04-22T08:00:00.000Z",
      updatedAt: "2026-04-22T12:00:00.000Z",
    };

    renderWithProviders(<TodayPage tasks={[completedTask]} setTasks={vi.fn()} />, "/?date=2026-04-22");

    expect(screen.getByText("No tasks scheduled for this date.")).toBeInTheDocument();
    expect(screen.getByText("Completed 1")).toBeInTheDocument();
    expect(screen.queryByText("Archived task")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Show Completed History" })).not.toBeInTheDocument();
  });

  it("does not render the productivity stats panel (moved to Stats page)", () => {
    renderWithProviders(
      <TodayPage
        tasks={[
          {
            id: "active-1",
            title: "Active task",
            type: "ONCE",
            beginDate: "2026-04-22",
            date: "2026-04-22",
            createdAt: "2026-04-22T08:00:00.000Z",
            updatedAt: "2026-04-22T08:00:00.000Z",
          },
        ]}
        setTasks={vi.fn()}
      />,
      "/?date=2026-04-22"
    );

    expect(screen.queryByText("Productivity Stats")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "View Stats and Visualization" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("7-Day Completion Trend")).not.toBeInTheDocument();
  });

  it("imports tasks from an ICS file and reports the imported count", async () => {
    const user = userEvent.setup();
    const setTasks = vi.fn();

    renderWithProviders(
      <TodayPage
        tasks={[
          {
            id: "existing-1",
            title: "Existing task",
            type: "ONCE",
            beginDate: "2026-04-22",
            date: "2026-04-22",
            createdAt: "2026-04-22T08:00:00.000Z",
            updatedAt: "2026-04-22T08:00:00.000Z",
          },
        ]}
        setTasks={setTasks}
      />,
      "/?date=2026-04-22"
    );

    const importFile = new File(
      [
        `BEGIN:VCALENDAR
BEGIN:VEVENT
UID:import-1@example.com
DTSTART:20260422T130000
DTEND:20260422T140000
SUMMARY:Imported planning block
END:VEVENT
END:VCALENDAR`,
      ],
      "planner.ics",
      { type: "text/calendar" }
    );

    await user.upload(screen.getByLabelText("Import ICS file"), importFile);

    expect(setTasks).toHaveBeenCalledTimes(1);
    const nextTasks = setTasks.mock.calls[0][0] as Task[];
    expect(nextTasks).toHaveLength(2);
    expect(nextTasks.find((task) => task.id === "ics-import-1-example-com")).toMatchObject({
      title: "Imported planning block",
      beginDate: "2026-04-22",
      startTime: "13:00",
      endTime: "14:00",
    });
  });

  it("imports a multi-day all-day ICS event as one ranged task", async () => {
    const user = userEvent.setup();
    const setTasks = vi.fn();

    renderWithProviders(<TodayPage tasks={[]} setTasks={setTasks} />, "/?date=2026-05-01");

    const importFile = new File(
      [
        `BEGIN:VCALENDAR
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
END:VCALENDAR`,
      ],
      "three-day.ics",
      { type: "text/calendar" }
    );

    await user.upload(screen.getByLabelText("Import ICS file"), importFile);

    expect(setTasks).toHaveBeenCalledTimes(1);
    const nextTasks = setTasks.mock.calls[0][0] as Task[];
    expect(nextTasks[0]).toMatchObject({
      title: "My 3-Day Event",
      beginDate: "2026-05-01",
      endDate: "2026-05-03",
    });
  });

  it("moves a one-time task to the next selected day instead of the next real day", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-04-29T09:00:00.000Z"));
    const setTasks = vi.fn();

    renderWithProviders(
      <TodayPage
        tasks={[
          {
            id: "future-1",
            title: "Future task",
            type: "ONCE",
            beginDate: "2026-05-01",
            endDate: "2026-05-01",
            date: "2026-05-01",
            createdAt: "2026-04-29T08:00:00.000Z",
            updatedAt: "2026-04-29T08:00:00.000Z",
          },
        ]}
        setTasks={setTasks}
      />,
      "/?date=2026-05-01"
    );

    fireEvent.click(screen.getByRole("button", { name: "To Tomorrow" }));

    expect(setTasks).toHaveBeenCalledTimes(1);
    const nextTasks = setTasks.mock.calls[0][0] as Task[];
    expect(nextTasks[0]).toMatchObject({
      beginDate: "2026-05-02",
      endDate: "2026-05-02",
      date: "2026-05-02",
      completedAt: null,
    });
  });
});

it("renders styled titles on the Today card", () => {
  const task: Task = {
    id: "exam", title: "**Exam** :red[Friday]", type: "ONCE",
    date: "2026-04-22", beginDate: "2026-04-22",
    createdAt: "2026-04-20T08:00:00Z", updatedAt: "2026-04-20T08:00:00Z",
  };
  const { container } = renderWithProviders(
    <TodayPage tasks={[task]} setTasks={vi.fn()} />, "/?date=2026-04-22",
  );
  expect(container.querySelector("strong")).toHaveTextContent("Exam");
  expect(screen.getByText("Friday")).toHaveStyle({ color: NOTE_COLORS.red });
});

it("displays markup in a task note", () => {
  const task: Task = {
    id: "exam", title: "Exam", type: "ONCE", description: "- [ ] Bring **pencils**",
    date: "2026-04-22", beginDate: "2026-04-22",
    createdAt: "2026-04-20T08:00:00Z", updatedAt: "2026-04-20T08:00:00Z",
  };
  renderWithProviders(<TodayPage tasks={[task]} setTasks={vi.fn()} />, "/?date=2026-04-22");
  expect(screen.getByRole("checkbox", { name: "Bring pencils" })).toBeEnabled();
  expect(screen.getByText("pencils").closest("strong")).toBeInTheDocument();
});

const noteDay = "2026-12-02";
const noteSeries: Task = {
  id: "series", title: "Daily study", description: "Base note", startTime: "08:00",
  type: "RECURRING", beginDate: "2026-11-01", createdAt: "2026-11-01", updatedAt: "2026-11-01",
  recurrence: { frequency: "DAILY", interval: 1 },
  occurrenceOverrides: { [noteDay]: { title: "Exam day", startTime: "09:00" } },
};

it.each(["This day only", "Entire series"])("saves an inline recurring Note with %s", scope => {
  const save = vi.fn();
  renderWithProviders(<TodayPage tasks={[noteSeries]} setTasks={save} />, "/?date=" + noteDay);
  fireEvent.doubleClick(screen.getByText("Base note"));
  const field = screen.getByRole("textbox");
  fireEvent.change(field, { target: { value: "Bring ID" } });
  fireEvent.keyDown(field, { key: "Enter", ctrlKey: true });
  fireEvent.blur(field);
  fireEvent.keyDown(field, { key: "Enter", ctrlKey: true });
  expect(screen.getAllByRole("dialog")).toHaveLength(1);
  expect(save).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: scope }));
  expect(save).toHaveBeenCalledTimes(1);
  const task = save.mock.calls[0][0][0] as Task;
  expect(task.title).toBe("Daily study");
  expect(task.startTime).toBe("08:00");
  expect(task.description).toBe(scope === "Entire series" ? "Bring ID" : "Base note");
  expect(task.occurrenceOverrides?.[noteDay]).toMatchObject({
    title: "Exam day", startTime: "09:00", ...(scope === "This day only" && { description: "Bring ID" }),
  });
});

it("returns to the draft after canceling its scope dialog and can save again", () => {
  const save = vi.fn();
  renderWithProviders(<TodayPage tasks={[noteSeries]} setTasks={save} />, "/?date=" + noteDay);
  fireEvent.doubleClick(screen.getByText("Base note"));
  const field = screen.getByRole("textbox");
  fireEvent.change(field, { target: { value: "Draft" } });
  fireEvent.keyDown(field, { key: "Enter", ctrlKey: true });
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(field).toHaveValue("Draft");
  expect(save).not.toHaveBeenCalled();
  fireEvent.keyDown(field, { key: "Enter", ctrlKey: true });
  fireEvent.click(screen.getByRole("button", { name: "Entire series" }));
  expect(save).toHaveBeenCalledTimes(1);
});

it("keeps an overdue pinned task on its original date after a note edit", () => {
  const save = vi.fn();
  const overdue: Task = { ...noteSeries, id: "overdue", type: "TEMPORARY", recurrence: { frequency: "NONE" },
    beginDate: "2020-01-02", endDate: "2020-01-02", occurrenceOverrides: {} };
  renderWithProviders(<TodayPage tasks={[overdue]} setTasks={save} />);
  fireEvent.doubleClick(screen.getByText("Base note"));
  const field = screen.getByRole("textbox");
  fireEvent.change(field, { target: { value: "Later" } });
  act(() => field.blur());
  expect(save.mock.calls[0][0][0]).toMatchObject({ beginDate: "2020-01-02", endDate: "2020-01-02", description: "Later" });
});

it("reuses checkbox scope on the card and undoes against the latest task list", async () => {
  const save = vi.fn(), toast = vi.fn();
  const item = { ...noteSeries, description: "- [ ] one\n- [ ] two" };
  const other = { ...noteSeries, id: "other", title: "Other", occurrenceOverrides: {} };
  const page = (tasks: Task[]) => <MemoryRouter initialEntries={["/?date=" + noteDay]}>
    <TodayPage tasks={tasks} setTasks={save} showToast={toast} />
  </MemoryRouter>;
  const { rerender } = render(page([item, other]));
  fireEvent.click(screen.getByRole("checkbox", { name: "one" }));
  fireEvent.click(screen.getByRole("button", { name: "This day only" }));
  const first: Task[] = save.mock.lastCall![0];
  expect(first[0].occurrenceOverrides?.[noteDay]?.description).toBe("- [ ] two");
  rerender(page([first[0], { ...other, title: "Changed elsewhere" }]));
  fireEvent.click(await screen.findByRole("checkbox", { name: "two" }));
  const second: Task[] = save.mock.lastCall![0];
  expect(second[0].occurrenceOverrides?.[noteDay]?.description).toBe("");
  const undo = toast.mock.lastCall![2].onAction;
  rerender(page([second[0], { ...other, title: "Changed again" }]));
  undo();
  const restored: Task[] = save.mock.lastCall![0];
  expect(restored[0].occurrenceOverrides?.[noteDay]?.description).toBe("- [ ] two");
  expect(restored[0].description).toBe(item.description);
  expect(restored[1].title).toBe("Changed again");
});

it("applies a series checkbox to the displayed day's custom note and restores both sources on Undo", () => {
  const item: Task = { ...noteSeries, description: "- [ ] weekly",
    occurrenceOverrides: { [noteDay]: { title: "Exam", description: "- [ ] custom\nkeep" } } };
  const save = vi.fn(), toast = vi.fn();
  const page = (tasks: Task[]) => <MemoryRouter initialEntries={["/?date=" + noteDay]}>
    <TodayPage tasks={tasks} setTasks={save} showToast={toast} />
  </MemoryRouter>;
  const { rerender } = render(page([item]));
  fireEvent.click(screen.getByRole("checkbox", { name: "custom" }));
  fireEvent.click(screen.getByRole("button", { name: "Entire series" }));
  const next: Task[] = save.mock.lastCall![0];
  expect(next[0].description).toBe("keep");
  expect(next[0].occurrenceOverrides?.[noteDay]?.description ?? next[0].description).toBe("keep");
  rerender(page(next));
  toast.mock.lastCall![2].onAction();
  expect(save.mock.lastCall![0][0]).toMatchObject({ description: "- [ ] weekly", occurrenceOverrides: item.occurrenceOverrides });
});

it("restores editor focus when a click-away scope prompt is canceled", async () => {
  const user = userEvent.setup(), save = vi.fn();
  renderWithProviders(<TodayPage tasks={[noteSeries]} setTasks={save} />, "/?date=" + noteDay);
  await user.dblClick(screen.getByText("Base note"));
  const field = screen.getByRole("textbox");
  await user.type(field, " draft");
  await user.tab();
  await user.click(screen.getByRole("button", { name: "Cancel" }));
  expect(field).toHaveFocus();
  expect(save).not.toHaveBeenCalled();
});

it("keeps the rest of a single occurrence inherited when only its note changes", () => {
  const save = vi.fn();
  const item = { ...noteSeries, occurrenceOverrides: {} };
  renderWithProviders(<TodayPage tasks={[item]} setTasks={save} />, "/?date=" + noteDay);
  fireEvent.doubleClick(screen.getByText("Base note"));
  const field = screen.getByRole("textbox");
  fireEvent.change(field, { target: { value: "Only today" } });
  act(() => field.blur());
  fireEvent.click(screen.getByRole("button", { name: "This day only" }));
  expect(save.mock.calls[0][0][0].occurrenceOverrides[noteDay]).toEqual({ description: "Only today" });
});

it("closes a pending recurring edit if that occurrence is completed elsewhere", () => {
  const save = vi.fn(), toast = vi.fn();
  const page = (task: Task) => <MemoryRouter initialEntries={["/?date=" + noteDay]}>
    <TodayPage tasks={[task]} setTasks={save} showToast={toast} />
  </MemoryRouter>;
  const { rerender } = render(page(noteSeries));
  fireEvent.doubleClick(screen.getByText("Base note"));
  const field = screen.getByRole("textbox");
  fireEvent.change(field, { target: { value: "draft" } });
  act(() => field.blur());
  expect(screen.getByRole("dialog")).toBeInTheDocument();
  rerender(page({ ...noteSeries, occurrenceOverrides: { [noteDay]: { completedAt: "2026-12-02T08:00:00Z" } } }));
  expect(screen.queryByRole("textbox")).toBeNull();
  expect(save).not.toHaveBeenCalled();
  expect(toast.mock.lastCall![2].actionLabel).toBe("Copy my text");
});

it("asks for checkbox scope independently on another card and after leaving the page", async () => {
  const first = { ...noteSeries, description: "- [ ] first" };
  const second = { ...noteSeries, id: "second", description: "- [ ] second" };
  const mount = () => renderWithProviders(<TodayPage tasks={[first, second]} setTasks={vi.fn()} />, "/?date=" + noteDay);
  const page = mount();
  fireEvent.click(screen.getByRole("checkbox", { name: "first" }));
  fireEvent.click(screen.getByRole("button", { name: "This day only" }));
  fireEvent.click(await screen.findByRole("checkbox", { name: "second" }));
  expect(screen.getByRole("button", { name: "Entire series" })).toBeVisible();
  page.unmount();
  mount();
  fireEvent.click(screen.getByRole("checkbox", { name: "first" }));
  expect(screen.getByRole("button", { name: "This day only" })).toBeVisible();
});

it("skips the scope prompt when a recurring note is unchanged", () => {
  const save = vi.fn();
  renderWithProviders(<TodayPage tasks={[noteSeries]} setTasks={save} />, "/?date=" + noteDay);
  fireEvent.doubleClick(screen.getByText("Base note"));
  act(() => screen.getByRole("textbox").blur());
  expect(screen.queryByRole("textbox")).toBeNull();
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(save).not.toHaveBeenCalled();
});
