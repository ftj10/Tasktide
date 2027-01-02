// INPUT: today page task fixtures and completion actions
// OUTPUT: behavior coverage for retained task completion statistics
// EFFECT: Verifies Today hides completed tasks from active lists, stores recurring completion in task data, and visualizes recent productivity
import { expectStorageError, limitStorage } from "./limitedStorage";
import { loadNoteMarkupParser } from "../src/components/loadNoteMarkupParser";
import dayjs from "dayjs";
import { useState } from "react";
import { MemoryRouter, useNavigate } from "react-router-dom";
import { act, cleanup, fireEvent, render as renderTree, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { setScreenWidth } from "./setup";
import { lookThemes } from "../src/app/theme";
import { ThemeProvider, hexToRgb } from "@mui/material/styles";
import i18n from "../src/i18n";
import type { Task } from "../src/types";
import { buildPlan } from "../src/app/plan";
import { firstMissingEdit } from "../src/app/storage";
import { TodayPage } from "../src/pages/TodayPage";
import { readQuestion, hoverBackground, renderWithProviders } from "./test-utils";

function render(ui: React.ReactElement) {
  return renderTree(ui, { wrapper: ({ children }) => <ThemeProvider theme={lookThemes.day}>{children}</ThemeProvider> });
}

beforeAll(async () => { await loadNoteMarkupParser(); });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-02T12:00:00"));
});
afterEach(() => vi.useRealTimers());

describe("TodayPage behavior", () => {
  beforeEach(async () => {
    vi.setSystemTime(new Date("2026-04-22T12:00:00"));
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

    renderWithProviders(<TodayPage tasks={[recurringTask]} setTasks={setTasks} />, "/day?date=2026-04-22");

    await user.click(screen.getByRole("checkbox", { name: "Weekly review" }));
    expect(screen.queryByRole("dialog")).toBeNull();

    expect(setTasks).toHaveBeenCalledTimes(1);
    const nextTasks = setTasks.mock.calls[0][0] as Task[];
    expect(nextTasks[0].occurrenceOverrides?.["2026-04-22"]?.completedAt).toMatch(/T/);
  });

  it("keeps completed tasks out of the active list and counts them in folded Done", () => {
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

    renderWithProviders(<TodayPage tasks={[completedTask]} setTasks={vi.fn()} />, "/day?date=2026-04-22");

    expect(screen.queryByText("No tasks scheduled for this date.")).toBeNull();
    expect(screen.getByRole("button", { name: "Done 1", expanded: false })).toBeInTheDocument();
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
      "/day?date=2026-04-22"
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
      "/day?date=2026-04-22"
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

    localStorage.setItem("tasktide_username", "student");
    await user.upload(screen.getByLabelText("Import ICS file"), importFile);
    expect(await screen.findByRole("radiogroup", { name: "Put this item under a bigger one?" })).toBeVisible();
    expect(setTasks).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Import" }));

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

    renderWithProviders(<TodayPage tasks={[]} setTasks={setTasks} />, "/day?date=2026-05-01");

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

    localStorage.setItem("tasktide_username", "student");
    await user.upload(screen.getByLabelText("Import ICS file"), importFile);
    expect(await screen.findByRole("radiogroup", { name: "Put this item under a bigger one?" })).toBeVisible();
    expect(setTasks).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Import" }));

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
      "/day?date=2026-05-01"
    );

    details("Future task");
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
    <TodayPage tasks={[task]} setTasks={vi.fn()} />, "/day?date=2026-04-22",
  );
  expect(container.querySelector("strong")).toHaveTextContent("Exam");
  expect(screen.getByText("Friday").closest("[style]")?.getAttribute("style")).toContain("var(--note-red)");
  expect(screen.getByRole("checkbox", { name: "Exam Friday" })).toBeEnabled();
});

it("displays markup in a task note", () => {
  const task: Task = {
    id: "exam", title: "Exam", type: "ONCE", description: "- [ ] Bring **pencils**",
    date: "2026-04-22", beginDate: "2026-04-22",
    createdAt: "2026-04-20T08:00:00Z", updatedAt: "2026-04-20T08:00:00Z",
  };
  renderWithProviders(<TodayPage tasks={[task]} setTasks={vi.fn()} />, "/day?date=2026-04-22");
  details("Exam");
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
  renderWithProviders(<TodayPage tasks={[noteSeries]} setTasks={save} />, "/day?date=" + noteDay);
  details("Exam day");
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
  renderWithProviders(<TodayPage tasks={[noteSeries]} setTasks={save} />, "/day?date=" + noteDay);
  details("Exam day");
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
  details("Daily study");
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
  const page = (tasks: Task[]) => <MemoryRouter initialEntries={["/day?date=" + noteDay]}>
    <TodayPage tasks={tasks} setTasks={save} showToast={toast} />
  </MemoryRouter>;
  const { rerender } = render(page([item, other]));
  details("Exam day");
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
  const page = (tasks: Task[]) => <MemoryRouter initialEntries={["/day?date=" + noteDay]}>
    <TodayPage tasks={tasks} setTasks={save} showToast={toast} />
  </MemoryRouter>;
  const { rerender } = render(page([item]));
  details("Exam");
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
  renderWithProviders(<TodayPage tasks={[noteSeries]} setTasks={save} />, "/day?date=" + noteDay);
  details("Exam day");
  await user.dblClick(screen.getByText("Base note"));
  const field = screen.getByRole("textbox");
  await user.type(field, " draft");
  await user.tab();
  await readQuestion();
  await user.click(screen.getByRole("button", { name: "Cancel" }));
  expect(field).toHaveFocus();
  expect(save).not.toHaveBeenCalled();
});

it("keeps the rest of a single occurrence inherited when only its note changes", () => {
  const save = vi.fn();
  const item = { ...noteSeries, occurrenceOverrides: {} };
  renderWithProviders(<TodayPage tasks={[item]} setTasks={save} />, "/day?date=" + noteDay);
  details("Daily study");
  fireEvent.doubleClick(screen.getByText("Base note"));
  const field = screen.getByRole("textbox");
  fireEvent.change(field, { target: { value: "Only today" } });
  act(() => field.blur());
  fireEvent.click(screen.getByRole("button", { name: "This day only" }));
  expect(save.mock.calls[0][0][0].occurrenceOverrides[noteDay]).toEqual({ description: "Only today" });
});

it("closes a pending recurring edit if that occurrence is completed elsewhere", () => {
  const save = vi.fn(), toast = vi.fn();
  const page = (task: Task) => <MemoryRouter initialEntries={["/day?date=" + noteDay]}>
    <TodayPage tasks={[task]} setTasks={save} showToast={toast} />
  </MemoryRouter>;
  const { rerender } = render(page(noteSeries));
  details("Exam day");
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
  const second = { ...noteSeries, id: "second", occurrenceOverrides: {}, title: "Other", description: "- [ ] second" };
  const mount = () => renderWithProviders(<TodayPage tasks={[first, second]} setTasks={vi.fn()} />, "/day?date=" + noteDay);
  const page = mount();
  details("Exam day");
  fireEvent.click(screen.getByRole("checkbox", { name: "first" }));
  fireEvent.click(screen.getByRole("button", { name: "This day only" }));
  fireEvent.click(await screen.findByRole("button", { name: "Details for Other" }));
  fireEvent.click(screen.getByRole("checkbox", { name: "second" }));
  expect(screen.getByRole("button", { name: "Entire series" })).toBeVisible();
  page.unmount();
  mount();
  details("Exam day");
  fireEvent.click(screen.getByRole("checkbox", { name: "first" }));
  expect(screen.getByRole("button", { name: "This day only" })).toBeVisible();
});

it("skips the scope prompt when a recurring note is unchanged", () => {
  const save = vi.fn();
  renderWithProviders(<TodayPage tasks={[noteSeries]} setTasks={save} />, "/day?date=" + noteDay);
  details("Exam day");
  fireEvent.doubleClick(screen.getByText("Base note"));
  act(() => screen.getByRole("textbox").blur());
  expect(screen.queryByRole("textbox")).toBeNull();
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(save).not.toHaveBeenCalled();
});

const dayTask = (id: string, more: Partial<Task> = {}): Task => ({
  id, title: "Task " + id, type: "ONCE", date: noteDay, beginDate: noteDay, endDate: noteDay,
  createdAt: "2026-04-01", updatedAt: "2026-04-01", ...more,
});

function renderDay(initial: Task[], address = "/day?date=" + noteDay) {
  const store = { tasks: initial, saves: 0 };
  const toast = vi.fn();
  const visibility = vi.fn();
  let redraw!: (tasks: Task[]) => void;
  function Host() {
    const [tasks, setTasks] = useState(initial);
    redraw = setTasks;
    return <TodayPage tasks={tasks} getTasks={() => store.tasks} showToast={toast} onTaskDialogVisibilityChange={visibility}
      setTasks={next => { store.saves++; store.tasks = next; setTasks(next); }} />;
  }
  render(<MemoryRouter initialEntries={[address]}><Host /></MemoryRouter>);
  const find = (id: string) => store.tasks.find(task => task.id === id)!;
  return {
    store, toast, visibility, find,
    undo: () => act(() => toast.mock.calls.filter(call => call[2]).pop()![2].onAction()),
    behind: (tasks: Task[]) => { store.tasks = tasks; },
    arrive: (tasks: Task[]) => act(() => { store.tasks = tasks; redraw(tasks); }),
  };
}
const box = (name: string) => screen.getByRole("checkbox", { name });
const press = (target: Element) => { fireEvent.mouseDown(target); fireEvent.mouseUp(target); fireEvent.click(target, { detail: 1 }); };

it("ticks and reopens the shown day of a repeating task after moving to another day", () => {
  const day = renderDay([{ ...noteSeries, occurrenceOverrides: {} }]);
  fireEvent.click(box("Daily study"));
  expect(day.find("series").occurrenceOverrides?.[noteDay]?.completedAt).toBeTruthy();
  expect(day.find("series").completedAt).toBeFalsy();
  expect(day.toast).toHaveBeenLastCalledWith("Task marked as done", "success", expect.objectContaining({ actionLabel: "Undo", durationMs: 5000 }));
  fireEvent.click(screen.getByRole("button", { name: "Next day" }));
  day.undo();
  expect(day.find("series").occurrenceOverrides?.[noteDay]?.completedAt).toBeFalsy();
});

it("keeps a later change when a tick is undone", () => {
  const day = renderDay([dayTask("a")]);
  fireEvent.click(box("Task a"));
  day.behind([{ ...day.find("a"), title: "Renamed" }]);
  day.undo();
  expect(day.find("a")).toMatchObject({ title: "Renamed", completedAt: null });
});

it.each(["one-time task", "Entire series", "This day only"])("handles a missing Day edit with %s", scope => {
  const owner = "student-" + scope.toLowerCase().replaceAll(" ", "-");
  localStorage.setItem("tasktide_username", owner);
  const item = scope === "one-time task" ? dayTask("a") : { ...noteSeries, occurrenceOverrides: {} };
  const day = renderDay([item]);
  details(item.title);
  fireEvent.click(screen.getByRole("button", { name: "Edit" }));
  day.arrive([]);
  fireEvent.change(screen.getByLabelText("Task name"), { target: { value: "Edited on Day" } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  if (scope !== "one-time task") fireEvent.click(screen.getByRole("button", { name: scope }));
  const edit = firstMissingEdit(owner);
  expect(day.store.saves).toBe(0);
  if (scope === "This day only") {
    expect(edit).toBeUndefined();
    expect(day.toast.mock.calls).toEqual([["This task was deleted.", "info"]]);
  } else {
    expect(edit).toMatchObject({ title: "Edited on Day", parentId: null, type: item.type });
    expect(edit?.id).not.toBe(item.id);
    expect(day.toast.mock.calls).toEqual([["Some task changes could not be saved.", "warning"]]);
  }
});

it("keeps the today editor open when storage cannot keep the missing edit", () => {
  const owner = "student-storage-full";
  localStorage.setItem("tasktide_username", owner);
  const item = dayTask("a");
  const day = renderDay([item]);
  details(item.title);
  fireEvent.click(screen.getByRole("button", { name: "Edit" }));
  day.arrive([]);
  fireEvent.change(screen.getByLabelText("Task name"), { target: { value: "Edited on Day" } });
  const message = "This device's storage is full. This change could not be saved.";
  const write = limitStorage(0);
  try {
    expectStorageError(() => fireEvent.click(screen.getByRole("button", { name: "Save" })), message);
    expect(day.visibility).toHaveBeenLastCalledWith(true);
    expect(screen.getByLabelText("Task name")).toHaveValue("Edited on Day");
    expect(day.toast.mock.calls).toEqual([[message, "error"]]);
    expect(firstMissingEdit(owner)).toBeUndefined();
  } finally {
    write.mockRestore();
  }
});

it("reports a task that is gone when it is ticked, undone, moved or edited", () => {
  const day = renderDay([dayTask("a"), dayTask("b")]);
  fireEvent.click(box("Task b"));
  day.behind([]);
  const saves = day.store.saves;
  day.undo();
  fireEvent.click(box("Task a"));
  details("Task a");
  fireEvent.click(screen.getByRole("button", { name: "To Tomorrow" }));
  fireEvent.click(screen.getByRole("button", { name: "Edit" }));
  expect(day.store.saves).toBe(saves);
  expect(day.toast.mock.calls.slice(-4).map(call => call[0])).toEqual(Array(4).fill("This task was deleted."));
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("ignores the second click of a double-click on a card's checkbox", () => {
  const day = renderDay([dayTask("a"), dayTask("b")]);
  fireEvent.click(box("Task a"), { detail: 1 });
  fireEvent.click(box("Task b"), { detail: 2 });
  expect(day.store.tasks.filter(task => task.completedAt).map(task => task.id)).toEqual(["a"]);
});

it("moves the focus to the next card, the previous one, then Add Task", () => {
  renderDay([dayTask("a"), dayTask("b"), dayTask("c")]);
  box("Task b").focus();
  fireEvent.click(box("Task b"));
  expect(box("Task c")).toHaveFocus();
  fireEvent.click(box("Task c"));
  expect(box("Task a")).toHaveFocus();
  fireEvent.click(box("Task a"));
  expect(screen.getAllByRole("button", { name: "Add Task" })[0]).toHaveFocus();
});

it("saves an open note and ticks with the first click", () => {
  const day = renderDay([dayTask("a", { description: "Old note" }), dayTask("b")]);
  details("Task a");
  fireEvent.doubleClick(screen.getByText("Old note"));
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "New note" } });
  expect(fireEvent.mouseDown(box("Task b"))).toBe(false);
  press(box("Task b"));
  expect(day.find("a").description).toBe("New note");
  expect(day.find("b").completedAt).toBeTruthy();
});

it("asks which days a repeating note means before anything else happens", () => {
  const day = renderDay([noteSeries, dayTask("b")]);
  details("Exam day");
  fireEvent.doubleClick(screen.getByText("Base note"));
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "New note" } });
  press(box("Task b"));
  expect(day.store.saves).toBe(0);
  fireEvent.click(screen.getByRole("button", { name: "Entire series" }));
  expect(day.find("series").description).toBe("New note");
  expect(day.find("b").completedAt).toBeFalsy();
});

it("moves only the schedule of the latest version and keeps its length and times", () => {
  const long = dayTask("a", { endDate: dayjs(noteDay).add(2, "day").format("YYYY-MM-DD"), startTime: "09:00", endTime: "10:00" });
  const day = renderDay([long]);
  day.behind([{ ...long, title: "Renamed elsewhere" }]);
  details("Task a");
  fireEvent.click(screen.getByRole("button", { name: "To Tomorrow" }));
  const next = (days: number) => dayjs(noteDay).add(days, "day").format("YYYY-MM-DD");
  expect(day.find("a")).toMatchObject({ title: "Renamed elsewhere", date: next(1), beginDate: next(1), endDate: next(3), startTime: "09:00", endTime: "10:00" });
});

it("keeps ticks that arrived while the editor was open", () => {
  const day = renderDay([{ ...noteSeries, occurrenceOverrides: {} }]);
  details("Daily study");
  fireEvent.click(screen.getByRole("button", { name: "Edit" }));
  day.arrive([{ ...noteSeries, occurrenceOverrides: { "2026-04-29": { completedAt: "2026-04-29T10:00:00Z" } } }]);
  fireEvent.change(screen.getByLabelText("Task name"), { target: { value: "Study more" } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  const whole = screen.queryByRole("button", { name: "Entire series" });
  if (whole) fireEvent.click(whole);
  expect(day.find("series").title).toBe("Study more");
  expect(day.find("series").occurrenceOverrides?.["2026-04-29"]?.completedAt).toBeTruthy();
});

it.each(["save", "delete", "confirm"])("changes nothing for this day only once the task stopped repeating, at %s", step => {
  const day = renderDay([noteSeries]);
  const once = () => day.behind([{ ...noteSeries, type: "ONCE", date: noteDay, recurrence: undefined, completedAt: noteDay }]);
  details("Exam day");
  fireEvent.click(screen.getByRole("button", { name: "Edit" }));
  if (step !== "confirm") once();
  fireEvent.change(screen.getByLabelText("Task name"), { target: { value: "Edited" } });
  fireEvent.click(screen.getByRole("button", { name: step === "save" ? "Save" : "Delete" }));
  fireEvent.click(screen.getByRole("button", { name: "This day only" }));
  if (step === "confirm") {
    once();
    fireEvent.click(within(screen.getByRole("dialog", { name: "Confirm" })).getByRole("button", { name: "Delete" }));
  }
  expect(day.store.saves).toBe(0);
  expect(day.toast).toHaveBeenLastCalledWith("This item was changed on another device. Your edit wasn't saved.", "info");
});

it("keeps a change that arrives while a calendar file is read", async () => {
  const day = renderDay([]);
  let finish!: (text: string) => void;
  const file = new File([""], "a.ics", { type: "text/calendar" });
  Object.defineProperty(file, "text", { value: () => new Promise<string>(resolve => { finish = resolve; }) });
  fireEvent.change(screen.getByLabelText("Import ICS file"), { target: { files: [file] } });
  day.behind([dayTask("late")]);
  await act(async () => finish("BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:x\r\nSUMMARY:Imported\r\nDTSTART;VALUE=DATE:20260422\r\nEND:VEVENT\r\nEND:VCALENDAR"));
  localStorage.setItem("tasktide_username", "student");
  fireEvent.click(await screen.findByRole("button", { name: "Import" }));
  expect(day.store.tasks.map(task => task.title)).toEqual(["Task late", "Imported"]);
});

it("opens with a time that cannot be read and shows it as written", () => {
  renderDay([dayTask("a", { startTime: "9:00 AM", endTime: "soon" })]);
  expect(screen.getByText("9:00 AM – soon")).toBeVisible();
});

it.each([["2026-4-22", "Wednesday, Apr 22"], ["abc", undefined], ["2026-13-45", undefined]])("opens /day?date=%s", (date, title) => {
  renderDay([], "/day?date=" + date);
  const today = new Intl.DateTimeFormat("en", { weekday: "long", month: "short", day: "numeric" }).format(new Date());
  expect(screen.getByText(title ?? "Today · " + today)).toBeVisible();
  expect(screen.queryByRole("button", { name: "Today" }) !== null).toBe(!!title);
  expect(screen.getByRole("button", { name: "Calendar menu" })).toBeVisible();
});

it("has no Done button and no Mark All Done", () => {
  renderDay([dayTask("a")]);
  expect(screen.queryByRole("button", { name: /^(done|mark all done)$/i })).toBeNull();
});

it("ticks an overdue task by keyboard, moves the focus on and undoes it", () => {
  const today = dayjs().format("YYYY-MM-DD"), past = dayjs().subtract(3, "day").format("YYYY-MM-DD");
  const on = (date: string) => ({ date, beginDate: date, endDate: date });
  const day = renderDay([dayTask("late", on(past)), dayTask("now", on(today))], "/day");
  expect(screen.queryByText("Missed")).toBeNull();
  expect(screen.getByText("Task late")).not.toHaveStyle({ color: lookThemes.day.palette.missed });
  expect(screen.getByRole("heading", { name: "Overdue 1" })).toBeVisible();
  expect(screen.getByRole("heading", { name: "Any time 1" })).toBeVisible();
  box("Task late").focus();
  fireEvent.click(box("Task late"));
  expect(day.find("late").completedAt).toBeTruthy();
  expect(box("Task now")).toHaveFocus();
  day.undo();
  expect(day.find("late")).toMatchObject({ completedAt: null, ...on(past) });
  expect(screen.getByRole("heading", { name: "Overdue 1" })).toBeVisible();
  box("Task now").focus();
  fireEvent.click(box("Task now"));
  expect(box("Task late")).toHaveFocus();
});

it("moves a task from another day to the real today with its length and times", () => {
  const ahead = (days: number) => dayjs().add(days, "day").format("YYYY-MM-DD");
  const day = renderDay([dayTask("a", { date: ahead(5), beginDate: ahead(5), endDate: ahead(6), startTime: "09:00", endTime: "10:00" })], "/day?date=" + ahead(5));
  details("Task a");
  fireEvent.click(screen.getByRole("button", { name: "To Today" }));
  expect(day.find("a")).toMatchObject({ date: ahead(0), beginDate: ahead(0), endDate: ahead(1), startTime: "09:00", endTime: "10:00" });
});

it("deletes one day of the latest series, and reports a task that is already gone", () => {
  let day = renderDay([{ ...noteSeries, occurrenceOverrides: {} }]);
  const remove = () => {
    fireEvent.click(screen.getByRole("button", { name: /Details for/ }));
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Delete" }));
    fireEvent.click(screen.getByRole("button", { name: "This day only" }));
  };
  const confirm = () => fireEvent.click(within(screen.getAllByRole("dialog").pop()!).getByRole("button", { name: "Delete" }));
  remove();
  day.behind([{ ...day.find("series"), title: "Renamed elsewhere" }]);
  confirm();
  expect(day.find("series")).toMatchObject({ title: "Renamed elsewhere", occurrenceOverrides: { [noteDay]: { deleted: true } } });
  cleanup();
  day = renderDay([noteSeries]);
  remove();
  day.behind([]);
  const saves = day.store.saves;
  confirm();
  expect(day.store.saves).toBe(saves);
  expect(day.toast).toHaveBeenLastCalledWith("This task was deleted.", "info");
});

it("does not move a task that became a series or already has the new date", () => {
  const next = dayjs(noteDay).add(1, "day").format("YYYY-MM-DD");
  const day = renderDay([dayTask("a")]);
  details("Task a");
  for (const latest of [{ ...noteSeries, id: "a" }, dayTask("a", { date: next, beginDate: next, endDate: next })]) {
    day.behind([latest]);
    fireEvent.click(screen.getByRole("button", { name: "To Tomorrow" }));
  }
  expect(day.store.saves).toBe(0);
});

it("saves the setting for the series and the edited title for this day only", async () => {
  const day = renderDay([{ ...noteSeries, occurrenceOverrides: {} }]);
  details("Daily study");
  fireEvent.click(screen.getByRole("button", { name: "Edit" }));
  fireEvent.click(box("I need to tick this off"));
  fireEvent.change(screen.getByLabelText("Task name"), { target: { value: "Guest lecture" } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  fireEvent.click(screen.getByRole("button", { name: "This day only" }));
  const reloaded: Task = JSON.parse(JSON.stringify(day.find("series")));
  expect(reloaded.trackCompletion).toBe(false);
  expect(reloaded.title).toBe(noteSeries.title);
  expect(reloaded.occurrenceOverrides?.[noteDay]).toEqual({ title: "Guest lecture" });
  day.arrive([reloaded]);
  expect(await screen.findByText("Guest lecture")).toBeVisible();
  expect(screen.queryByRole("checkbox", { name: "Guest lecture" })).toBeNull();
});

it("changes only the series setting when a single-day edit leaves the fields untouched", () => {
  localStorage.setItem("defaultMapProvider", "apple");
  try {
    const day = renderDay([{ ...noteSeries, occurrenceOverrides: {} }]);
    details("Daily study");
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.click(box("I need to tick this off"));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    fireEvent.click(screen.getByRole("button", { name: "This day only" }));
    expect(day.find("series").trackCompletion).toBe(false);
    expect(day.find("series").occurrenceOverrides).toEqual({});
  } finally {
    localStorage.removeItem("defaultMapProvider");
  }
});

it("edits a note on a ticked Schedule-Only day", () => {
  vi.setSystemTime(new Date("2026-12-03T12:00:00"));
  const day = renderDay([{ ...noteSeries, trackCompletion: false, occurrenceOverrides: {
    [noteDay]: { completedAt: noteDay + "T09:00:00" },
  } }]);
  details("Daily study");
  fireEvent.doubleClick(screen.getByText("Base note"));
  const field = screen.getByRole("textbox");
  fireEvent.change(field, { target: { value: "Bring ID" } });
  fireEvent.keyDown(field, { key: "Enter", ctrlKey: true });
  fireEvent.click(screen.getByRole("button", { name: "This day only" }));
  expect(day.find("series").occurrenceOverrides?.[noteDay]?.description).toBe("Bring ID");
});

it.each([true, false])("keeps an incoming series setting when the dialog originally showed %s", original => {
  const series = { ...noteSeries, trackCompletion: original };
  const day = renderDay([series]);
  details("Exam day");
  fireEvent.click(screen.getByRole("button", { name: "Edit" }));
  day.arrive([{ ...series, trackCompletion: !original }]);
  fireEvent.change(screen.getByLabelText("Task name"), { target: { value: "Guest" } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  fireEvent.click(screen.getByRole("button", { name: "This day only" }));
  expect(day.find("series").trackCompletion).toBe(!original);
  expect(day.find("series").occurrenceOverrides?.[noteDay]?.title).toBe("Guest");
});

it("ignores dialog trimming when saving just the checkbox", () => {
  const day = renderDay([{ ...noteSeries, title: " Daily study ", description: " Base note ", location: " Room ", occurrenceOverrides: {} }]);
  details("Daily study");
  fireEvent.click(screen.getByRole("button", { name: "Edit" }));
  fireEvent.click(box("I need to tick this off"));
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  fireEvent.click(screen.getByRole("button", { name: "This day only" }));
  expect(day.find("series").occurrenceOverrides).toEqual({});
});

it.each([true, false])("says a checklist item was removed only after saving, Schedule-Only=%s", scheduleOnly => {
  const day = renderDay([{ ...noteSeries, description: "- [ ] Milk\n- [ ] Eggs", trackCompletion: !scheduleOnly }]);
  details("Exam day");
  fireEvent.click(screen.getByLabelText("Milk"));
  day.arrive([{ ...day.find("series"), occurrenceOverrides: { [noteDay]: { completedAt: noteDay + "T09:00:00" } } }]);
  fireEvent.click(screen.getByRole("button", { name: "Entire series" }));
  expect(day.find("series").description).toBe(scheduleOnly ? "- [ ] Eggs" : "- [ ] Milk\n- [ ] Eggs");
  expect(day.toast.mock.calls.some(call => call[0] === "Item removed")).toBe(scheduleOnly);
});

it("edits the note of a ticked one-time Schedule-Only task", () => {
  const day = renderDay([{ id: "once", title: "Visit", type: "ONCE", date: noteDay, trackCompletion: false, description: "Old note",
    completedAt: noteDay + "T09:00:00", createdAt: noteDay, updatedAt: noteDay }]);
  details("Visit");
  fireEvent.doubleClick(screen.getByText("Old note"));
  const field = screen.getByRole("textbox");
  fireEvent.change(field, { target: { value: "Bring ID" } });
  fireEvent.keyDown(field, { key: "Enter", ctrlKey: true });
  expect(day.find("once")).toMatchObject({ description: "Bring ID", completedAt: noteDay + "T09:00:00" });
});

it("shows a checkbox only on cards that need ticking", () => {
  renderDay([dayTask("due", { startTime: "09:00" }), dayTask("lecture", { trackCompletion: false }), dayTask("talk", { trackCompletion: false, startTime: "10:00" })]);
  expect(screen.getByText("Task lecture")).toBeVisible();
  expect(screen.getByText("Task talk")).toBeVisible();
  expect(screen.getAllByRole("checkbox")).toEqual([box("Task due")]);
});

it("retains yesterday's checkbox focus while moving groups across completion and reopening", () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-03T12:00:00"));
  try {
    const day = renderDay([dayTask("a", { description: "Plain finished note\n- [ ] Checklist", emergency: 1, location: "Library" }),
      dayTask("b", { trackCompletion: false })]);
    let checkbox = box("Task a");
    expect(screen.getByText("Task b")).toHaveStyle({ color: lookThemes.day.palette.past });
    expect(screen.getByText("Task a")).toHaveStyle({ color: lookThemes.day.palette.missed });
    checkbox.focus();
    expect(checkbox).toHaveAccessibleDescription("Missed");
    expect(screen.getByText("Missed")).toBeVisible();
    expect(screen.getByRole("heading", { name: "Any time 2" })).toBeVisible();
    fireEvent.click(checkbox, { detail: 1 });
    checkbox = box("Task a");
    fireEvent.click(checkbox, { detail: 2 });
    expect(checkbox).toBeChecked();
    expect(checkbox).toHaveAccessibleDescription("Done");
    expect(checkbox).toHaveFocus();
    expect(screen.getByText("Task a")).toHaveStyle({ color: lookThemes.day.palette.past });
    expect(screen.getByRole("button", { name: "Done 1", expanded: true })).toBeVisible();
    details("Task a");
    const card = checkbox.closest(".MuiCard-root") as HTMLElement;
    expect(within(card).getByRole("button", { name: "Edit" })).toBeVisible();
    expect(within(card).getByRole("button", { name: "Map" })).toBeVisible();
    expect(within(card).queryByRole("button", { name: /To Today|To Tomorrow/ })).toBeNull();
    expect(buildPlan(day.store.tasks, "2026-12-03").done.map(row => row.task.id)).toEqual(["a"]);
    expect(screen.getByRole("heading", { name: "Any time 1" })).toBeVisible();
    expect(screen.queryByText("No tasks scheduled for this date.")).toBeNull();
    expect(box("Checklist")).toBeDisabled();
    day.toast.mockClear();
    fireEvent.doubleClick(screen.getByText("Plain finished note"));
    expect(day.toast).not.toHaveBeenCalled();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(day.find("a").completedAt).toBeTruthy();
    checkbox.focus();
    fireEvent.click(checkbox, { detail: 1 });
    checkbox = box("Task a");
    fireEvent.click(checkbox, { detail: 2 });
    expect(checkbox).not.toBeChecked();
    expect(checkbox).toHaveFocus();
    expect(day.find("a").completedAt).toBeNull();
    expect(box("Checklist")).toBeEnabled();
    expect(checkbox).toHaveAccessibleDescription("Missed");
    expect(screen.getByText("Missed")).toBeVisible();
  } finally { vi.useRealTimers(); }
});

it("opens and saves a finished day's fields without changing the series or its tick", async () => {
  vi.setSystemTime(new Date("2026-12-03T12:00:00"));
  const override = { title: "Guest seminar", description: "Bring ID", startTime: "11:00",
    location: "Library", completedAt: "2026-12-03T08:00:00" };
  const series = { ...noteSeries, occurrenceOverrides: { [noteDay]: override } };
  const day = renderDay([series]);
  expect(box("Guest seminar")).toBeChecked();
  details("Guest seminar");
  fireEvent.click(screen.getByRole("button", { name: "Edit" }));
  for (const value of ["Guest seminar", "Bring ID", "11:00", "Library"]) expect(screen.getByDisplayValue(value)).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  fireEvent.click(screen.getByRole("button", { name: "This day only" }));
  expect(day.find("series")).toEqual(series);
  expect(await screen.findByRole("checkbox", { name: "Guest seminar" })).toBeChecked();
});

it("updates the same day after midnight and preserves a draft when the card is finished elsewhere", () => {
  const tasks = [dayTask("a", { description: "Original note" })];
  const day = renderDay(tasks);
  expect(screen.queryByText("Missed")).toBeNull();
  vi.setSystemTime(new Date("2026-12-03T00:01:00"));
  details("Task a");
  fireEvent.doubleClick(screen.getByText("Original note"));
  expect(screen.getByText("Missed")).toBeVisible();
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "My draft" } });
  day.arrive([{ ...tasks[0], completedAt: "2026-12-03T00:02:00" }]);
  expect(day.toast).toHaveBeenCalledWith(expect.any(String), "warning", expect.objectContaining({ copyFallbackText: "My draft" }));
  expect(screen.queryByRole("textbox")).toBeNull();
});

it("reopens only the finished occurrence shown on the past day", () => {
  vi.setSystemTime(new Date("2026-12-03T12:00:00"));
  const earlier = "2026-12-01";
  const series = { ...noteSeries, occurrenceOverrides: {
    [earlier]: { completedAt: earlier },
    [noteDay]: { completedAt: noteDay, title: "Exam day" },
  } };
  const day = renderDay([series]);
  fireEvent.click(box("Exam day"));
  expect(day.find("series").occurrenceOverrides).toEqual({
    [earlier]: { completedAt: earlier }, [noteDay]: { title: "Exam day" },
  });
  expect(box("Exam day")).toHaveAccessibleDescription("Missed");
});

it("shows the 40-day-old assignment in gray and omits expired daily occurrences", () => {
  vi.setSystemTime(dayjs(noteDay).add(40, "day").hour(12).toDate());
  renderDay([dayTask("assignment"), noteSeries, { ...noteSeries, id: "lecture", trackCompletion: false }]);
  expect(screen.getAllByRole("checkbox")).toHaveLength(1);
  const assignment = box("Task assignment");
  expect(assignment).not.toBeChecked();
  expect(screen.getByText("Task assignment")).toHaveStyle({ color: lookThemes.day.palette.past });
  expect(screen.queryByText("Exam day")).toBeNull();
  expect(screen.queryByText("Missed")).toBeNull();
  expect(screen.getByRole("heading", { name: "Any time 1" })).toBeVisible();
  assignment.focus();
  fireEvent.click(assignment);
  expect(box("Task assignment")).toBeChecked();
  expect(box("Task assignment")).toHaveFocus();
});

it.each([1, 40])("moves cards %i days in the past from both date buttons", age => {
  vi.setSystemTime(dayjs(noteDay).add(age, "day").hour(12).toDate());
  const day = renderDay([dayTask("a"), dayTask("b")]);
  for (const [id, label, target] of [["a", "To Today", dayjs()], ["b", "To Tomorrow", dayjs(noteDay).add(1, "day")]] as const) {
    details("Task " + id);
    const card = within(box("Task " + id).closest(".MuiCard-root") as HTMLElement);
    expect(card.getByRole("button", { name: "To Today" })).toBeVisible();
    expect(card.getByRole("button", { name: "To Tomorrow" })).toBeVisible();
    fireEvent.click(card.getByRole("button", { name: label }));
    expect(day.find(id).date).toBe(target.format("YYYY-MM-DD"));
  }
  expect(day.toast).not.toHaveBeenCalled();
});

it.each(["finished", "scheduled"])("ignores a stale tick after the live task became %s", state => {
  const task = dayTask("a");
  const day = renderDay([task]);
  day.behind([{ ...task, completedAt: state === "finished" ? "earlier" : null, trackCompletion: state !== "scheduled" }]);
  fireEvent.click(box("Task a"));
  expect(day.store.saves).toBe(0);
});

it("keeps one series after a double click on Entire series", () => {
  const day = renderDay([noteSeries]);
  details("Exam day");
  fireEvent.click(screen.getByRole("button", { name: "Edit" }));
  fireEvent.change(screen.getByLabelText("Task name"), { target: { value: "Edited" } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  const series = screen.getByRole("button", { name: "Entire series" });
  fireEvent.click(series);
  fireEvent.click(series);
  expect(day.store.tasks.map(task => task.title)).toEqual(["Edited"]);
});

it.each([["en", "To Tomorrow", "This is due on Dec 2. Change the deadline first.", "Edit"],
  ["zh", "移到明天", "此任务于12月2日截止，请先修改截止日期。", "编辑"]])("does not move a task past its deadline on Day in %s", async (lang, button, message, edit) => {
  await i18n.changeLanguage(lang);
  const day = renderDay([dayTask("a", { deadline: noteDay })]);
  details("Task a");
  fireEvent.click(screen.getByRole("button", { name: button }));
  expect(day.store.saves).toBe(0);
  expect(day.toast).toHaveBeenLastCalledWith(message, "warning", expect.objectContaining({ actionLabel: edit }));
  day.undo();
  expect(within(screen.getByRole("dialog")).getByDisplayValue("Task a")).toBeVisible();
});

it("leaves undated tasks with a deadline out of Day", () => {
  renderDay([dayTask("a", { date: null, beginDate: undefined, endDate: undefined, deadline: noteDay })]);
  expect(screen.queryByText("Task a")).toBeNull();
});

it("names a task that a calendar file would move past its deadline and imports the rest", async () => {
  await i18n.changeLanguage("en");
  const event = (id: string, date: string) => `BEGIN:VEVENT\r\nUID:${id}\r\nSUMMARY:New ${id}\r\nDTSTART;VALUE=DATE:${date}\r\nEND:VEVENT\r\n`;
  const day = renderDay([dayTask("ics-a", { deadline: "2026-12-05", parentId: "p" }), dayTask("ics-b", { deadline: "2026-12-30" })]);
  const file = new File(["BEGIN:VCALENDAR\r\n" + event("a", "20261210") + event("b", "20261210") + "END:VCALENDAR"], "a.ics", { type: "text/calendar" });
  fireEvent.change(screen.getByLabelText("Import ICS file"), { target: { files: [file] } });
  localStorage.setItem("tasktide_username", "student");
  fireEvent.click(await screen.findByRole("button", { name: "Import" }));
  await vi.waitFor(() => expect(day.store.saves).toBe(1));
  expect(day.find("ics-a")).toEqual(dayTask("ics-a", { deadline: "2026-12-05", parentId: "p" }));
  expect(day.find("ics-b")).toMatchObject({ title: "New b", date: "2026-12-10", deadline: "2026-12-30" });
  expect(day.store.tasks).toHaveLength(2);
  expect(day.toast.mock.lastCall?.[0]).toMatch(/Imported 1 .*Not changed, because the new date is after the deadline: Task ics-a\.$/);
});

it("moves to tomorrow in the local zone without a toast", async () => {
  vi.setSystemTime(new Date("2026-01-11T12:00:00"));
  await i18n.changeLanguage("en");
  const { refreshTimeZone } = await import("../src/app/timeZones");
  const spy = vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions")
    .mockReturnValue({ ...Intl.DateTimeFormat().resolvedOptions(), timeZone: "America/Toronto" });
  refreshTimeZone();
  try {
    const date = "2026-01-10";
    const fields = { date, beginDate: date, endDate: date, startTime: "22:00", timeZone: "America/Vancouver" };
    const day = renderDay([dayTask("a", fields)], "/day?date=2026-01-11");
    details("Task a");
    fireEvent.click(screen.getByRole("button", { name: "To Tomorrow" }));
    expect(day.find("a")).toMatchObject({ startTime: "01:00", timeZone: "America/Toronto" });
    expect(day.toast).not.toHaveBeenCalled();
  } finally {
    spy.mockRestore();
    refreshTimeZone();
  }
});

it("saves the travelled schedule that was open when the Day task changed", async () => {
  await i18n.changeLanguage("en");
  const { refreshTimeZone } = await import("../src/app/timeZones");
  const spy = vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions")
    .mockReturnValue({ ...Intl.DateTimeFormat().resolvedOptions(), timeZone: "America/Toronto" });
  refreshTimeZone();
  try {
    const date = "2026-12-01";
    const schedule = { date, beginDate: date, endDate: date, startTime: "22:00", endTime: "23:00",
      timeZone: "America/Vancouver" };
    const task = dayTask("a", schedule);
    const day = renderDay([task], "/day?date=2026-12-02");
    details("Task a");
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    expect(screen.getByDisplayValue("01:00")).toBeVisible();
    day.arrive([{ ...task, startTime: "22:30" }]);
    expect(screen.getByDisplayValue("01:00")).toBeVisible();
    fireEvent.change(screen.getByLabelText("Task name"), { target: { value: "Renamed" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(day.find("a")).toMatchObject({ ...schedule, title: "Renamed" });
  } finally {
    spy.mockRestore();
    refreshTimeZone();
  }
});

it.each(["tick", "edit", "delete", "note", "checklist"].flatMap(action =>
  ["list", "timeline"].map(layout => [action, layout])))("uses the original day for %s when two days coincide in the %s", async (action, layout) => {
  const restore = layout === "timeline" ? timelineSize() : undefined;
  const { refreshTimeZone } = await import("../src/app/timeZones");
  const spy = vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions")
    .mockReturnValue({ ...Intl.DateTimeFormat().resolvedOptions(), timeZone: "America/New_York" });
  refreshTimeZone();
  try {
    const original = "2026-12-01";
    const day = renderDay([{ ...noteSeries, startTime: "22:00", timeZone: "America/Los_Angeles", timeMode: "follow",
      description: "- [ ] Pack", occurrenceOverrides: { [noteDay]: { title: "Second", startTime: "09:00" } } }]);
    if (restore) await waitFor(() => expect(document.querySelectorAll(".fc-event")).toHaveLength(2));
    const first = box("Daily study");
    if (restore) {
      expect(first.closest(".fc-event")).toHaveTextContent("1:00 AM");
      expect(box("Second").closest(".fc-event")).toHaveTextContent("12:00 PM");
    }
    expect(first.id).not.toBe(box("Second").id);
    const override = () => day.find("series").occurrenceOverrides?.[original];
    const single = () => fireEvent.click(screen.getByRole("button", { name: "This day only" }));
    if (action === "tick") {
      first.focus();
      fireEvent.click(first);
      expect(override()?.completedAt).toBeTruthy();
      expect(box("Second")).toHaveFocus();
      day.undo();
      expect(override()?.completedAt).toBeFalsy();
      fireEvent.click(box("Second"));
      expect(day.find("series").occurrenceOverrides?.[noteDay].completedAt).toBeTruthy();
    } else if (action === "note" || action === "checklist") {
      if (restore || action === "checklist") details("Daily study");
      if (action === "note") {
        fireEvent.doubleClick(screen.getByText(restore ? "Pack" : "Daily study"));
        const field = screen.getByRole("textbox");
        fireEvent.change(field, { target: { value: "Changed" } });
        act(() => field.blur());
      } else fireEvent.click(screen.getAllByRole("checkbox", { name: "Pack" })[0]);
      single();
      expect(override()?.description).toBe(action === "note" ? "Changed" : "");
    } else {
      details("Daily study");
      fireEvent.click(screen.getByRole("button", { name: "Edit" }));
      expect(screen.getByDisplayValue("22:00")).toBeVisible();
      if (action === "edit") {
        fireEvent.change(screen.getByLabelText("Task name"), { target: { value: "Changed" } });
        fireEvent.click(screen.getByRole("button", { name: "Save" }));
        single();
        expect(override()).toEqual({ title: "Changed" });
      } else {
        fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Delete" }));
        single();
        fireEvent.click(within(screen.getAllByRole("dialog").pop()!).getByRole("button", { name: "Delete" }));
        expect(override()?.deleted).toBe(true);
        day.undo();
        expect(override()?.deleted).toBeFalsy();
      }
    }
    expect(day.find("series")).not.toHaveProperty("originalDay");
  } finally { restore?.(); spy.mockRestore(); refreshTimeZone(); }
});

it.each(["Back", "scope dialog", "pagehide"])("saves the original Day occurrence once on leaving via %s", reason => {
  const save = vi.fn(), toast = vi.fn();
  let back!: () => void;
  function Day() {
    const navigate = useNavigate();
    back = () => navigate(-1);
    return <TodayPage tasks={[noteSeries]} setTasks={save} showToast={toast} />;
  }
  const view = render(<MemoryRouter initialEntries={["/day?date=2026-12-01", "/day?date=" + noteDay]}><Day /></MemoryRouter>);
  details("Exam day");
  fireEvent.doubleClick(screen.getByText("Base note"));
  const field = screen.getByRole("textbox");
  fireEvent.change(field, { target: { value: "Bring ID" } });
  if (reason === "scope dialog") {
    act(() => field.blur());
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  }
  if (reason === "Back") act(back);
  if (reason === "pagehide") fireEvent(window, new Event("pagehide"));
  if (reason !== "scope dialog") {
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(save).toHaveBeenCalledTimes(1);
  }
  view.unmount();
  expect(save).toHaveBeenCalledTimes(1);
  expect(save.mock.lastCall![0][0]).toMatchObject({
    description: "Base note", occurrenceOverrides: { [noteDay]: { title: "Exam day", description: "Bring ID" } },
  });
  expect(toast.mock.calls).toEqual([["Note saved for this day only"]]);
});

it.each(["day", "night"] as const)("uses %s row text and priority flags", look => {
  const theme = lookThemes[look];
  const { palette } = theme;
  const tasks = [dayTask("open", { emergency: 2, endDate: "2026-12-04" }), dayTask("missed"),
    dayTask("done", { completedAt: noteDay }), dayTask("past", { trackCompletion: false })];
  vi.setSystemTime(new Date("2026-12-03T12:00:00"));
  renderWithProviders(<ThemeProvider theme={theme}><TodayPage tasks={tasks} setTasks={vi.fn()} /></ThemeProvider>, "/day?date=" + noteDay);
  for (const key of ["today.previousDay", "today.nextDay"]) {
    expect(hoverBackground(screen.getByRole("button", { name: i18n.t(key) }))).toBe(hexToRgb(palette.inset));
  }
  for (const [id, color] of [["open", palette.text.primary], ["missed", palette.missed], ["done", palette.past], ["past", palette.past]]) {
    const title = screen.getByText("Task " + id);
    expect(title).toHaveStyle({ color });
    expect(title.closest(".MuiCard-root")).toHaveStyle({ backgroundColor: "rgba(0, 0, 0, 0)", boxShadow: "none", overflow: "visible" });
  }
  expect(screen.getByRole("heading", { name: "Task done" })).toHaveStyle({ textDecoration: "line-through" });
  expect(screen.getByRole("img", { name: "Priority: High" })).toHaveStyle({ color: palette.urgency[2].line });
  expect(document.querySelector(".MuiChip-root")).toBeNull();
});

it.each(["day", "night"] as const)("uses the %s warning text for overdue tasks", look => {
  const theme = lookThemes[look];
  vi.setSystemTime(new Date("2026-12-03T12:00:00"));
  renderWithProviders(<ThemeProvider theme={theme}><TodayPage tasks={[dayTask("late")]} setTasks={vi.fn()} /></ThemeProvider>, "/day");
  expect(screen.getByText("Task late")).toHaveStyle({ color: theme.palette.warning.main });
});

it("lists and reopens today's finishes from Plan by original day", () => {
  const completedAt = noteDay + "T10:00:00";
  const earlier = "2026-12-01";
  const day = renderDay([
    dayTask("today", { completedAt }),
    dayTask("late", { date: earlier, beginDate: earlier, endDate: earlier, completedAt }),
    dayTask("undated", { date: null, beginDate: undefined, endDate: undefined, completedAt }),
    { ...noteSeries, occurrenceOverrides: { [earlier]: { completedAt, title: "Earlier" }, [noteDay]: { completedAt } } },
  ]);
  const done = screen.getByRole("button", { name: "Done 5" });
  expect(done).toHaveAttribute("aria-expanded", "false");
  expect(screen.queryByText("No tasks scheduled for this date.")).toBeNull();
  fireEvent.click(done);
  for (const id of ["today", "late", "undated"]) {
    expect(box("Task " + id)).toBeChecked();
    fireEvent.click(box("Task " + id));
    expect(day.find(id).completedAt).toBeNull();
  }
  fireEvent.click(box("Earlier"));
  expect(day.find("series").occurrenceOverrides?.[earlier]?.completedAt).toBeFalsy();
  expect(day.find("series").occurrenceOverrides?.[noteDay]?.completedAt).toBe(completedAt);
  expect(box("Daily study")).toBeChecked();
});

it("keeps the short date, named Add and Go to today on a phone", () => {
  setScreenWidth(320);
  try {
    renderDay([], "/day?date=2026-12-01");
    expect(screen.getByText("Dec 1")).toBeVisible();
    expect(document.getElementById("today-add-task-button")).toHaveAccessibleName("Add Task");
    expect(screen.queryByRole("button", { name: "Today" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Calendar menu" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Go to today" }));
    expect(screen.getByText("Today · Dec 2")).toBeVisible();
    expect(screen.getByText("Today · Dec 2")).toBeVisible();
  } finally { setScreenWidth(1024); }
});

function details(title: string) {
  fireEvent.click(screen.getByRole("button", { name: i18n.t("plan.details", { title }) }));
}

it("groups compact rows, folds overdue and shows details one at a time", () => {
  const date = "2026-12-01";
  renderDay([dayTask("late", { date, beginDate: date, endDate: date }),
    dayTask("free", { location: "Library", emergency: 1 }), noteSeries]);
  expect(screen.getAllByRole("heading", { level: 2 }).slice(1).map(h => h.textContent))
    .toEqual(["Overdue 1", "Any time 1", "With a time 1"]);
  expect(screen.getByText("Dec 1")).toBeVisible();
  expect(screen.getByRole("img", { name: "Priority: Urgent" })).toBeVisible();
  expect(screen.queryByText("Library")).toBeNull();
  expect(screen.queryByText("Daily")).toBeNull();
  details("Task free");
  expect(screen.getByText("Library")).toBeVisible();
  details("Exam day");
  expect(screen.getByText("Daily")).toBeVisible();
  expect(screen.queryByText("Library")).toBeNull();
  const overdue = screen.getByRole("button", { name: "Overdue 1" });
  expect(overdue).toHaveAttribute("aria-expanded", "true");
  fireEvent.click(overdue);
  expect(overdue).toHaveAttribute("aria-expanded", "false");
  expect(screen.queryByText("Task late")).toBeNull();
  expect(screen.queryByText(/^(Active|Completed) /)).toBeNull();
  fireEvent.doubleClick(screen.getByText("Task free"));
  expect(screen.getByRole("textbox")).toHaveFocus();
  fireEvent.keyDown(screen.getByRole("textbox"), { key: "Escape" });
  expect(screen.getByText("Library")).toBeVisible();
  expect(screen.queryByText("Daily")).toBeNull();
});

it.each(["Undo", "untick"])("guards %s against later finishes, changed series and already-open occurrences", action => {
  for (const state of ["later", "once", "open"]) {
    const day = renderDay([noteSeries]);
    fireEvent.click(box("Exam day"));
    if (action === "untick") fireEvent.click(screen.getByRole("button", { name: "Done 1" }));
    const completedAt = noteDay + "T22:00:00";
    const latest = state === "once" ? dayTask("series", { completedAt }) : state === "open" ? noteSeries :
      { ...noteSeries, occurrenceOverrides: { [noteDay]: { completedAt } } };
    day.behind([latest]);
    if (action === "Undo") day.undo();
    else fireEvent.click(box("Exam day"));
    expect(day.store.saves).toBe(1);
    expect(day.find("series")).toEqual(latest);
    if (state === "open") expect(day.toast).toHaveBeenCalledOnce();
    else expect(day.toast).toHaveBeenLastCalledWith(i18n.t("note.changedElsewhere"), "info");
    cleanup();
  }
});

it("has no Done group on a later day", () => {
  renderDay([dayTask("finished", { completedAt: noteDay })], "/day?date=2026-12-03");
  expect(screen.queryByRole("heading", { name: /Done/ })).toBeNull();
  expect(screen.getByText("No tasks scheduled for this date.")).toBeVisible();
});

it("places each timed task once on the timeline or below it and keeps the grid after a tick", async () => {
  const restore = timelineSize();
  try {
    renderDay([
      dayTask("overlap", { startTime: "02:15", endTime: "03:00", trackCompletion: false }),
      dayTask("early", { startTime: "02:00", endTime: "02:30", emergency: 2 }),
      dayTask("overnight", { startTime: "22:00", endTime: "03:00", endDate: "2026-12-03" }),
      dayTask("late", { startTime: "23:30" }),
      dayTask("last", { startTime: "23:59" }),
      dayTask("bad", { startTime: "9:00 AM", endTime: "soon" }),
      dayTask("bad end", { startTime: "09:00", endTime: "soon" }),
      dayTask("midnight", { date: "2026-12-01", beginDate: "2026-12-01", startTime: "21:00", endTime: "00:00" }),
    ]);
    await waitFor(() => expect(document.querySelectorAll(".fc-event")).toHaveLength(4));
    const grid = document.querySelector(".fc")!;
    expect(grid.querySelector(".fc-timegrid-slot")).toHaveAttribute("data-time", "02:00:00");
    for (const id of ["overlap", "early", "overnight", "late", "last", "bad", "bad end", "midnight"]) {
      const title = screen.getByText("Task " + id);
      expect(!!title.closest(".fc-event")).toBe(["overlap", "early", "overnight", "late"].includes(id));
    }
    expect(screen.getByRole("heading", { name: "With a time 8" })).toBeVisible();
    expect(screen.queryByRole("checkbox", { name: "Task overlap" })).toBeNull();
    const early = box("Task early");
    expect(early.closest("button")).toBeNull();
    const harness = (id: string) => screen.getByText("Task " + id).closest<HTMLElement>(".fc-timegrid-event-harness")!;
    expect(harness("early").style.right).toBe("50%");
    expect(harness("overlap").style.left).toBe("50%");
    expect(grid.querySelector(".fc-timegrid-now-indicator-line")).toBeInTheDocument();
    expect(early.closest(".fc-event")).toHaveStyle({ backgroundColor: lookThemes.day.palette.urgency[2].fill });
    expect(early.closest(".fc-event")).not.toHaveAttribute("tabindex", "0");
    const button = screen.getByRole("button", { name: "Details for Task early" });
    expect(button).toHaveTextContent("2:00 AM");
    fireEvent.click(button);
    expect(screen.getByRole("button", { name: "Edit" })).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(button).toHaveFocus());
    fireEvent.click(early);
    await waitFor(() => expect(document.querySelectorAll(".fc-event")).toHaveLength(3));
    expect(document.querySelector(".fc")).toBe(grid);
  } finally { restore(); }
});

function timelineSize() {
  setScreenWidth(1200);
  const height = vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(48);
  const rect = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    return new DOMRect(0, this instanceof HTMLTableRowElement ? this.rowIndex * 48 : 0, 500, 48);
  });
  return () => { height.mockRestore(); rect.mockRestore(); setScreenWidth(1024); };
}

it("draws tasks past midnight in the timeline on both days, in the order of their start", async () => {
  const restore = timelineSize();
  try {
    const tasks = [
      dayTask("shift", { startTime: "22:00", endTime: "03:00", endDate: "2026-12-03" }),
      dayTask("old shift", { startTime: "21:00", endTime: "02:00" }),
      dayTask("dinner", { startTime: "18:00", endTime: "19:00" }),
    ];
    const day = renderDay(tasks);
    await waitFor(() => expect(document.querySelectorAll(".fc-event")).toHaveLength(3));
    expect(screen.getByRole("heading", { name: "With a time 3" })).toBeVisible();
    expect(box("Task old shift").closest(".fc-event")).toHaveTextContent("9:00 PM – 2:00 AM");
    expect(box("Task shift").closest(".fc-event")).toHaveTextContent("10:00 PM – 3:00 AM");
    await waitFor(() => expect([...document.querySelectorAll(".fc-event input")].map(item => item.getAttribute("aria-label")))
      .toEqual(["Task dinner", "Task old shift", "Task shift"]));
    const order = () => [...document.querySelectorAll(".fc-event input")].map(item => item.getAttribute("aria-label"));
    for (const id of ["dinner", "old shift", "shift"]) {
      const button = screen.getByRole("button", { name: "Details for Task " + id });
      fireEvent.click(button);
      fireEvent.keyDown(screen.getByRole("button", { name: "Edit" }), { key: "Escape" });
      await waitFor(() => expect(document.querySelector(".MuiPopover-root")).toBeNull());
      await waitFor(() => expect(button).toHaveFocus());
      box("Task " + id).focus();
      day.arrive(day.store.tasks.map(task => ({ ...task })));
      await waitFor(() => expect(order()).toEqual(["Task dinner", "Task old shift", "Task shift"]));
      expect(box("Task " + id)).toHaveFocus();
    }
    box("Task dinner").focus();
    const seen = [];
    for (let i = 0; i < 6; i++) {
      seen.push(document.activeElement?.getAttribute("aria-label"));
      await userEvent.tab();
    }
    expect(seen).toEqual(["dinner", "old shift", "shift"].flatMap(id => ["Task " + id, "Details for Task " + id]));
    fireEvent.click(box("Task old shift"));
    expect(day.find("old shift").completedAt).toBeTruthy();
    await waitFor(() => expect(document.querySelectorAll(".fc-event")).toHaveLength(2));
    cleanup();
    renderDay(tasks, "/day?date=2026-12-03");
    await waitFor(() => expect(document.querySelectorAll(".fc-event")).toHaveLength(1));
    expect(box("Task shift").closest("[data-start]")).toHaveAttribute("data-start", expect.stringMatching(/^2026-12-03T00:00/));
    expect(box("Task shift").closest(".fc-event")).toHaveTextContent("10:00 PM – 3:00 AM");
  } finally { restore(); }
});

it("follows a past checkbox from the timeline to Done and back", async () => {
  const restore = timelineSize();
  try {
    vi.setSystemTime(new Date("2026-12-03T12:00:00"));
    renderDay([dayTask("past", { startTime: "09:00" }), dayTask("other", { startTime: "10:00" })]);
    await waitFor(() => expect(box("Task past").closest(".fc-event")).toBeInTheDocument());
    const first = box("Task past");
    first.focus();
    fireEvent.click(first);
    expect(box("Task past")).toHaveFocus();
    expect(box("Task past")).toBeChecked();
    fireEvent.click(box("Task past"));
    await waitFor(() => expect(box("Task past")).toHaveFocus());
    expect(box("Task past").closest(".fc-event")).toHaveTextContent("Missed");
  } finally { restore(); }
});

it("keeps the timeline, scroll and button order across a look change", async () => {
  const restore = timelineSize();
  try {
    const tasks = [dayTask("first", { startTime: "06:00" }), dayTask("later", { startTime: "10:00", emergency: 1 }),
      dayTask("early", { startTime: "08:00", endTime: "11:00" }), dayTask("middle", { startTime: "09:00", endTime: "10:30" })];
    const page = (look: "day" | "night") => <MemoryRouter><ThemeProvider theme={lookThemes[look]}>
      <TodayPage tasks={tasks} setTasks={vi.fn()} />
    </ThemeProvider></MemoryRouter>;
    const view = render(page("day"));
    await waitFor(() => expect(document.querySelectorAll(".fc-event")).toHaveLength(4));
    const grid = document.querySelector(".fc")!;
    grid.parentElement!.scrollTop = 120;
    view.rerender(page("night"));
    expect(document.querySelector(".fc")).toBe(grid);
    expect(grid.parentElement!.scrollTop).toBe(120);
    const names = () => [...grid.querySelectorAll("button")].map(button => button.getAttribute("aria-label"));
    const byTime = ["Details for Task first", "Details for Task early", "Details for Task middle", "Details for Task later"];
    await waitFor(() => expect(names()).toEqual(byTime));
    const first = grid.querySelector(".fc-timegrid-event-harness")!;
    first.parentElement!.append(first);
    first.querySelector("input")!.focus();
    await waitFor(() => expect(names()).toEqual(byTime));
    expect(first.querySelector("input")).toHaveFocus();
    const trigger = screen.getByRole("button", { name: "Details for Task early" });
    trigger.focus();
    fireEvent.click(trigger);
    fireEvent.click(document.querySelector(".MuiBackdrop-root")!);
    await waitFor(() => expect(trigger).toHaveFocus());
  } finally { restore(); }
});

it.each([["today", noteDay, 5 / 18], ["another day", "2026-12-03", 9 / 18]])("opens the timeline of %s where it matters", async (_name, date, part) => {
  const restore = timelineSize();
  const height = Object.getOwnPropertyDescriptor(Element.prototype, "scrollHeight")!;
  Object.defineProperty(Element.prototype, "scrollHeight", { configurable: true, get: () => 1800 });
  vi.setSystemTime(new Date(noteDay + "T12:00:00"));
  try {
    renderDay([dayTask("a", { date, beginDate: date, endDate: date, startTime: "15:00" })], "/day?date=" + date);
    await waitFor(() => expect(document.querySelector(".fc")).not.toBeNull());
    expect(document.querySelector(".fc")!.parentElement!.scrollTop).toBe(1800 * part);
  } finally {
    Object.defineProperty(Element.prototype, "scrollHeight", height);
    restore();
  }
});

it("opens a finish outside the current pattern with the fields of its own day", async () => {
  const completedAt = noteDay + "T10:00:00";
  const day = renderDay([{ ...noteSeries, recurrence: { frequency: "WEEKLY", interval: 1, weekdays: [4], until: null },
    occurrenceOverrides: { [noteDay]: { title: "Own title", description: "Own note", completedAt } } }]);
  fireEvent.click(screen.getByRole("button", { name: "Done 1" }));
  details("Own title");
  fireEvent.click(screen.getByRole("button", { name: "Edit" }));
  expect(screen.getByLabelText("Task name")).toHaveValue("Own title");
  expect(screen.getByDisplayValue("Own note")).toBeInTheDocument();
  expect(day.store.saves).toBe(0);
});

it("moves the focus on when a task that still runs leaves a past day", () => {
  vi.setSystemTime(new Date("2026-12-03T12:00:00"));
  renderDay([dayTask("a", { endDate: "2026-12-04" }), dayTask("b")]);
  box("Task a").focus();
  fireEvent.click(box("Task a"));
  expect(screen.queryByText("Task a")).toBeNull();
  expect(box("Task b")).toHaveFocus();
});

it("keeps the focus with a finish that is taken back on today", () => {
  const completedAt = noteDay + "T10:00:00";
  renderDay([dayTask("here", { completedAt }),
    dayTask("away", { date: "2026-12-09", beginDate: "2026-12-09", endDate: "2026-12-09", completedAt }), dayTask("open")]);
  fireEvent.click(screen.getByRole("button", { name: "Done 2" }));
  box("Task here").focus();
  fireEvent.click(box("Task here"));
  expect(box("Task here")).not.toBeChecked();
  expect(box("Task here")).toHaveFocus();
  box("Task away").focus();
  fireEvent.click(box("Task away"));
  expect(screen.queryByText("Task away")).toBeNull();
  expect(document.getElementById("today-add-task-button")).toHaveFocus();
});

it("opens the real today after midnight", () => {
  setScreenWidth(1200);
  try {
    renderDay([], "/day?date=2026-12-01");
    vi.setSystemTime(new Date("2026-12-03T00:01:00"));
    fireEvent.click(screen.getByRole("button", { name: "Today" }));
    expect(screen.getByText("Today · Thursday, Dec 3")).toBeVisible();
  } finally { setScreenWidth(1024); }
});

it("edits the note after a double-click on a block and forgets the details of a deleted one", async () => {
  const restore = timelineSize();
  try {
    const gone = dayTask("gone", { startTime: "09:00", description: "Block note" });
    const day = renderDay([gone, dayTask("next", { startTime: "10:00" })]);
    await waitFor(() => expect(box("Task gone").closest(".fc-event")).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: "Details for Task gone" }), { detail: 1 });
    fireEvent.click(document.querySelector(".MuiBackdrop-root")!, { detail: 2 });
    expect(screen.getByDisplayValue("Block note")).toHaveFocus();
    fireEvent.keyDown(screen.getByDisplayValue("Block note"), { key: "Escape" });
    expect(screen.queryByDisplayValue("Block note")).toBeNull();
    fireEvent.keyDown(screen.getByText("Block note"), { key: "Escape" });
    await waitFor(() => expect(document.querySelector(".MuiPopover-root")).toBeNull());
    expect(day.store.saves).toBe(0);
    fireEvent.click(screen.getByRole("button", { name: "Details for Task gone" }));
    day.arrive([day.store.tasks[1]]);
    day.arrive([gone, day.store.tasks[0]]);
    await waitFor(() => expect(box("Task gone")).toBeInTheDocument());
    expect(document.querySelector(".MuiPopover-root")).toBeNull();
    box("Task gone").focus();
    fireEvent.click(box("Task gone"));
    await waitFor(() => expect(box("Task next")).toHaveFocus());
  } finally { restore(); }
});

it("shows the 30-day boundary in gray while preserving the missed status", () => {
  vi.setSystemTime(dayjs(noteDay).add(30, "day").hour(12).toDate());
  renderDay([dayTask("boundary")]);
  expect(screen.getByText("Task boundary")).toHaveStyle({ color: lookThemes.day.palette.past });
  expect(box("Task boundary")).toHaveAccessibleDescription("Missed");
});

it("preserves an unseen task that arrived while the Day editor was open", () => {
  const original = dayTask("original");
  const incoming = dayTask("incoming");
  const day = renderDay([original]);
  details(original.title);
  fireEvent.click(screen.getByRole("button", { name: "Edit" }));
  day.behind([original, incoming]);
  fireEvent.change(screen.getByLabelText("Task name"), { target: { value: "New title" } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  expect(day.find("original").title).toBe("New title");
  expect(day.find("incoming")).toEqual(incoming);
});

it.each(["Undo", "untick"])("leaves a later one-time finish alone on %s", action => {
  const day = renderDay([dayTask("a")]);
  fireEvent.click(box("Task a"));
  if (action === "untick") fireEvent.click(screen.getByRole("button", { name: "Done 1" }));
  const later = dayTask("a", { completedAt: noteDay + "T23:00:00" });
  day.behind([later]);
  if (action === "Undo") day.undo();
  else fireEvent.click(box("Task a"));
  expect(day.store.saves).toBe(1);
  expect(day.find("a")).toEqual(later);
  expect(day.toast).toHaveBeenLastCalledWith(i18n.t("note.changedElsewhere"), "info");
});

it("restores a task checkbox with its explanation without folding another open line", () => {
  const description = "- [ ] pack\n> first\n> second\n- stay\n> still open";
  const day = renderDay([dayTask("a", { description })]);
  details("Task a");
  fireEvent.click(screen.getAllByRole("button", { name: "Explanation" })[1]);
  fireEvent.click(screen.getByRole("checkbox", { name: "pack" }));
  expect(day.find("a").description).toBe("- stay\n> still open");
  expect(screen.getByText("still open")).toBeVisible();
  day.undo();
  expect(day.find("a").description).toBe(description);
  expect(screen.getByText("still open")).toBeVisible();
});

it("opens explanations in read-only finished Day notes", () => {
  const day = renderDay([dayTask("a", { description: "Lesson\n> Why", completedAt: noteDay + "T10:00:00" })]);
  fireEvent.click(screen.getByRole("button", { name: "Done 1" }));
  details("Task a");
  fireEvent.click(screen.getByRole("button", { name: "Explanation" }));
  fireEvent.doubleClick(screen.getByText("Why"));
  expect(screen.queryByRole("textbox", { name: "Note" })).toBeNull();
  expect(day.store.saves).toBe(0);
});
