import { act, fireEvent, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useRef, useState } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Task } from "../src/types";
import { PlanPage } from "../src/pages/PlanPage";
import i18n from "../src/i18n";
import * as storage from "../src/app/storage";
import { setScreenWidth } from "./setup";
import { renderWithProviders } from "./test-utils";
import type { ShowToast } from "../src/app/toast";

const date = "2026-05-04";
const task = (id: string, fields: Partial<Task> = {}): Task => ({ id, title: id, date, type: "ONCE", createdAt: date, updatedAt: date, ...fields });
function mount(initial: Task[]) {
  const toast = vi.fn<ShowToast>();
  const visibility = vi.fn();
  const reload = vi.fn().mockResolvedValue(undefined);
  let replace: (tasks: Task[]) => void;
  let current = initial;
  let store: (tasks: Task[]) => void;
  function Harness() {
    const [tasks, render] = useState(initial);
    const latest = useRef(tasks);
    replace = next => {
      current = latest.current = next;
      render(next);
    };
    store = next => { current = latest.current = next; };
    return <PlanPage tasks={tasks} getTasks={() => latest.current} setTasks={replace} reloadTasks={reload} showToast={toast} onTaskDialogVisibilityChange={visibility}/>;
  }
  return { ...renderWithProviders(<Harness/>), toast, visibility, reload, replace: (tasks: Task[]) => act(() => replace(tasks)), current: () => current,
    storeWithoutRender: (tasks: Task[]) => store(tasks) };
}
beforeEach(async () => {
  localStorage.clear();
  await i18n.changeLanguage("en");
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(date + "T12:00"));
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); setScreenWidth(1024); });

it.each([["en", "Today", "Overdue", "Up Next"], ["zh", "今天", "已逾期", "接下来"]])("remembers folded groups in %s", async (lang, today, overdue, next) => {
  await i18n.changeLanguage(lang);
  localStorage.setItem("tasktide_plan_open_v1", lang === "en" ? "{" : '{"next":"no","overdue":false}');
  const tasks = [task("First"), task("Second"), ...Array.from({ length: 12 }, (_, i) => task("Late"+i, { date: "2026-05-01" }))];
  const view = mount(tasks);
  expect(screen.getByRole("button", { name: next })).toHaveAttribute("aria-expanded", "true");
  expect(screen.getByRole("heading", { name: today }).compareDocumentPosition(screen.getByText("Late0")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: overdue+" (12)" }));
  view.unmount();
  mount(tasks);
  expect(screen.getByText("First")).toBeVisible();
  expect(screen.queryByText("Late0")).toBeNull();
});

it("keeps rapid ticks, moves focus, and undoes against the latest collection", () => {
  const view = mount([task("A", { description: "Note" }), task("B")]);
  fireEvent.click(screen.getByRole("button", { name: "Details for A" }));
  expect(screen.getByText("Note")).toBeVisible();
  const [a,b] = screen.getAllByRole("checkbox");
  a.focus();
  act(() => { a.click(); b.click(); });
  expect(view.current().every(item => item.completedAt)).toBe(true);
  expect(document.activeElement).not.toBe(document.body);
  view.current()[0] = { ...view.current()[0], title: "Changed" };
  act(() => { void view.toast.mock.calls[0][2]?.onAction(); });
  expect(screen.getByRole("checkbox", { name: "Changed" })).toBeEnabled();
  expect(screen.getByText("Changed")).toBeVisible();
  expect(screen.getByText("Note")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Done today (1)" }));
  expect(screen.getByRole("checkbox", { name: "B" })).toBeChecked();
});

it("regroups on focus after midnight", () => {
  mount([task("Coming", { date: "2026-05-11" })]);
  expect(screen.queryByText("Coming")).toBeNull();
  vi.setSystemTime(new Date("2026-05-05T00:01"));
  fireEvent(window, new Event("focus"));
  expect(screen.getByText("Coming")).toBeVisible();
});

it("edits an undated direction and offers achievement with Undo", () => {
  const view = mount([task("Learn", { date: null, horizon: "DIRECTION" })]);
  fireEvent.click(screen.getByRole("button", { name: "Long-Term Direction (1)" }));
  expect(screen.queryByRole("checkbox")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Details for Learn" }));
  fireEvent.click(screen.getByRole("button", { name: "Edit" }));
  expect(view.visibility).toHaveBeenLastCalledWith(true);
  expect(screen.getByLabelText("No date")).toBeChecked();
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Save" }));
  expect(view.visibility).toHaveBeenLastCalledWith(false);
  expect(view.current()[0]).toMatchObject({ date: null, horizon: "DIRECTION" });
  fireEvent.click(screen.getByRole("button", { name: "Mark as achieved" }));
  act(() => { void view.toast.mock.calls.at(-1)?.[2]?.onAction(); });
  expect(screen.getByText("Learn")).toBeVisible();
});

const daily = (fields: Partial<Task> = {}) => task("Class", {
  type: "RECURRING", beginDate: "2026-01-01", recurrence: { frequency: "DAILY" }, ...fields,
});

it.each(["single", "series"])("edits a note and removes a checklist line on a %s row", async kind => {
  const recurring = kind === "series";
  const view = mount([recurring ? daily({ description: "Draft" }) : task("Class", { description: "Draft" })]);
  fireEvent.click(screen.getByRole("button", { name: "Details for Class" }));
  fireEvent.doubleClick(screen.getByText("Draft"));
  const field = screen.getByRole("textbox", { name: "Note" });
  fireEvent.change(field, { target: { value: "- [ ] Pack\nBring ID" } });
  fireEvent.keyDown(field, { key: "Enter", ctrlKey: true });
  if (recurring) fireEvent.click(screen.getByRole("button", { name: "This day only" }));
  fireEvent.click(await screen.findByRole("checkbox", { name: "Pack" }));
  if (recurring) fireEvent.click(screen.getByRole("button", { name: "This day only" }));
  const item = view.current()[0];
  expect((recurring ? item.occurrenceOverrides?.[date] : item)?.description).toBe("Bring ID");
  if (recurring) expect(item.description).toBe("Draft");
  act(() => { void view.toast.mock.lastCall?.[2]?.onAction(); });
  expect(await screen.findByRole("checkbox", { name: "Pack" })).toBeEnabled();
});

it.each(["reload", "midnight", "ticked elsewhere"])("offers the disappearing note draft after %s", reason => {
  const view = mount([daily({ description: "Original" })]);
  fireEvent.click(screen.getByRole("button", { name: "Details for Class" }));
  fireEvent.doubleClick(screen.getByText("Original"));
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "Keep draft" } });
  if (reason === "reload") view.replace([]);
  if (reason === "ticked elsewhere") view.replace([daily({ description: "Original", occurrenceOverrides: { [date]: { completedAt: date + "T11:00" } } })]);
  if (reason === "midnight") {
    vi.setSystemTime(new Date("2026-05-05T00:01"));
    fireEvent(document, new Event("visibilitychange"));
  }
  const offers = view.toast.mock.calls.filter(call => call[2]?.copyFallbackText === "Keep draft");
  expect(offers.map(call => call[0])).toEqual(["This item was changed on another device. Your edit wasn't saved."]);
});

it("reopens only the selected occurrence after a reload", () => {
  const yesterday = "2026-05-03";
  const view = mount([daily({ occurrenceOverrides: {
    [yesterday]: { description: "First note", title: "First", completedAt: date + "T10:00" },
    [date]: { description: "Second note", title: "Second" },
  } })]);
  fireEvent.click(screen.getByRole("checkbox", { name: "Second" }));
  const saved = view.current();
  view.unmount();
  const reloaded = mount(saved);
  fireEvent.click(screen.getByRole("button", { name: "Done today (2)" }));
  fireEvent.click(screen.getByRole("checkbox", { name: "First" }));
  const overrides = reloaded.current()[0].occurrenceOverrides!;
  expect(overrides[yesterday]).toMatchObject({ description: "First note" });
  expect(overrides[yesterday].completedAt).toBeFalsy();
  expect(overrides[date]).toMatchObject({ description: "Second note", completedAt: expect.any(String) });
});

it("ticks the displayed day across midnight and safely undoes after deletion", () => {
  const view = mount([daily()]);
  vi.setSystemTime(new Date("2026-05-05T00:01"));
  fireEvent.click(screen.getByRole("checkbox", { name: "Class" }));
  expect(view.current()[0].occurrenceOverrides?.[date]?.completedAt).toBeTruthy();
  const undo = view.toast.mock.lastCall![2]!.onAction;
  view.replace([]);
  act(() => { void undo(); });
  expect(view.current()).toEqual([]);
  expect(view.toast.mock.lastCall?.[0]).toBe("This task was deleted.");
});

it("focuses the next checkbox, then the previous one, then the surviving heading", () => {
  mount(["A", "B", "C"].map(id => task(id)));
  const tick = (name: string) => {
    const box = screen.getByRole("checkbox", { name });
    box.focus();
    fireEvent.click(box);
  };
  tick("B");
  expect(screen.getByRole("checkbox", { name: "C" })).toHaveFocus();
  tick("C");
  expect(screen.getByRole("checkbox", { name: "A" })).toHaveFocus();
  tick("A");
  expect(screen.getByRole("button", { name: "Up Next" })).toHaveFocus();
});

it("confirms a single delete without a batch option", () => {
  const view = mount([task("Solo")]);
  fireEvent.click(screen.getByRole("button", { name: "Details for Solo" }));
  fireEvent.click(screen.getByRole("button", { name: "Delete" }));
  const dialog = within(screen.getByRole("dialog"));
  expect(dialog.queryByRole("button", { name: /syllabus/i })).toBeNull();
  fireEvent.click(dialog.getByRole("button", { name: "Delete" }));
  expect(view.current()).toEqual([]);
});

it("reports a failed syllabus deletion and reloads after a successful retry", async () => {
  const remove = vi.spyOn(storage, "deleteSyllabusBatch").mockRejectedValueOnce(Error("offline")).mockResolvedValue(undefined);
  const view = mount(["Class", "Exam"].map(id => task(id, { syllabusImportBatchId: "import" })));
  fireEvent.click(screen.getByRole("button", { name: "Details for Exam" }));
  fireEvent.click(screen.getByRole("button", { name: "Delete" }));
  const button = screen.getByRole("button", { name: "Delete all 2 syllabus tasks" });
  await act(async () => { button.click(); });
  expect(view.toast.mock.lastCall?.[0]).toBe("Failed to delete syllabus tasks");
  expect(view.reload).not.toHaveBeenCalled();
  await act(async () => { button.click(); });
  expect(remove).toHaveBeenCalledWith("import");
  expect(view.reload).toHaveBeenCalledOnce();
});

it.each([["en","Details for Read","Edit","Cancel","Save"],["zh","Read的详情","编辑","取消","保存"]])("reports phone editor visibility in %s", async (lang, details, edit, cancel, save) => {
  await i18n.changeLanguage(lang);
  setScreenWidth(320);
  const view = mount([task("Read")]);
  fireEvent.click(screen.getByRole("button", { name: details }));
  for (const action of [cancel, save]) {
    fireEvent.click(screen.getByRole("button", { name: edit }));
    expect(view.visibility).toHaveBeenLastCalledWith(true);
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: action }));
    expect(view.visibility).toHaveBeenLastCalledWith(false);
  }
});

it("shows how many items the closed sections hold", () => {
  mount([task("A", { date: null, horizon: "HORIZON" }), task("B", { date: "2026-06-01" }), task("C", { date: "2027-06-01" })]);
  expect(screen.getByRole("button", { name: "On the Horizon (2)" })).toHaveAttribute("aria-expanded", "false");
  expect(screen.getByRole("button", { name: "Long-Term Direction (1)" })).toHaveAttribute("aria-expanded", "false");
});

it("keeps the note of a finished item read-only", () => {
  const view = mount([task("Read", { description: "- [ ] Chapter 1\nPlain", completedAt: date + "T10:00" })]);
  fireEvent.click(screen.getByRole("button", { name: "Done today (1)" }));
  fireEvent.click(screen.getByRole("button", { name: "Details for Read" }));
  fireEvent.doubleClick(screen.getByText("Plain"));
  expect(screen.queryByRole("textbox")).toBeNull();
  const step = screen.queryByRole("checkbox", { name: "Chapter 1" });
  if (step) fireEvent.click(step);
  expect(view.toast).not.toHaveBeenCalled();
  expect(view.current()[0].description).toBe("- [ ] Chapter 1\nPlain");
});

it("leaves deleting a repeating task to Edit, which asks which days", () => {
  const view = mount([daily(), task("Solo")]);
  fireEvent.click(screen.getByRole("button", { name: "Details for Class" }));
  expect(screen.queryByRole("button", { name: "Delete" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Edit" }));
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Delete" }));
  fireEvent.click(screen.getByRole("button", { name: "This day only" }));
  fireEvent.click(screen.getByRole("button", { name: "Delete" }));
  expect(view.current()).toHaveLength(2);
  expect(view.current()[0].occurrenceOverrides?.[date]).toMatchObject({ deleted: true });
});

it.each(["row", "section"])("closes an untouched note with its %s and saves a typed one", async place => {
  const view = mount([task("Read", { description: "Original" })]);
  const close = () => userEvent.setup().click(screen.getByRole("button", { name: place === "row" ? "Details for Read" : "Up Next" }));
  const edit = () => {
    fireEvent.click(screen.getByRole("button", { name: "Details for Read" }));
    fireEvent.doubleClick(screen.getByText("Original"));
  };
  edit();
  await close();
  expect(view.toast).not.toHaveBeenCalled();
  if (place === "section") await close();
  edit();
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "Typed" } });
  await close();
  expect(view.toast.mock.calls.map(call => call[0])).toEqual(["Task updated"]);
  expect(view.current()[0].description).toBe("Typed");
  expect(screen.queryByText("Typed")).toBeNull();
});

it("shows dates only when they are not today and survives an unreadable time", () => {
  mount([task("Now"), task("Next year", { date: "2026-05-05", endDate: "2027-01-02" }), task("Trip", { date: "2026-05-03", endDate: "2026-05-05" }), task("Late", { date: "2026-04-20", endDate: "2026-04-22" }), task("Odd", { startTime: "9:00 AM" }), task("Soon", { date: "2026-05-06", startTime: "09:30" })]);
  expect(screen.queryByText(/May 4$/)).toBeNull();
  expect(screen.getByText(/^May 3\s–\s5$/)).toBeVisible();
  expect(screen.getByText("Apr 22")).toBeVisible();
  expect(screen.getByText(/May 5, 2026\s–\sJan 2, 2027/)).toBeVisible();
  expect(screen.getByText("9:00 AM")).toBeVisible();
  expect(screen.getByText(/May 6 · 9:30\sAM/)).toBeVisible();
});

it("keeps a change that arrived just before the tick", () => {
  const view = mount([task("A"), task("B")]);
  view.storeWithoutRender([...view.current(), task("Arrived")]);
  fireEvent.click(screen.getByRole("checkbox", { name: "A" }));
  expect(view.current().map(item => [item.id, !!item.completedAt])).toEqual([["A", true], ["B", false], ["Arrived", false]]);
});

it("regroups within a minute while the page stays open", () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(date + "T23:59:30"));
  mount([task("Coming", { date: "2026-05-11" })]);
  expect(screen.queryByText("Coming")).toBeNull();
  act(() => { vi.advanceTimersByTime(60000); });
  expect(screen.getByText("Coming")).toBeVisible();
});

it("edits only the shown day of a repeating task", () => {
  const view = mount([daily()]);
  fireEvent.click(screen.getByRole("button", { name: "Details for Class" }));
  fireEvent.click(screen.getByRole("button", { name: "Edit" }));
  fireEvent.change(screen.getByLabelText("Task name"), { target: { value: "Class moved" } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  fireEvent.click(screen.getByRole("button", { name: "This day only" }));
  expect(view.current()[0].title).toBe("Class");
  expect(view.current()[0].occurrenceOverrides?.[date]?.title).toBe("Class moved");
});

it("gives a dated long-term item a checkbox and opens its location safely", () => {
  mount([task("Graduate", { date: "2027-06-01", location: "Hall A&B #2" })]);
  fireEvent.click(screen.getByRole("button", { name: "Long-Term Direction (1)" }));
  expect(screen.getByRole("checkbox", { name: "Graduate" })).toBeEnabled();
  expect(screen.getByText("Jun 1, 2027")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Details for Graduate" }));
  expect(screen.queryByRole("button", { name: "Mark as achieved" })).toBeNull();
  const link = screen.getByRole("link", { name: "Hall A&B #2" });
  expect(link).toHaveAttribute("href", "https://maps.google.com/?q=Hall%20A%26B%20%232");
  expect(link).toHaveAttribute("rel", expect.stringContaining("noopener"));
});

it("ignores the second click of a double-click on a checkbox", () => {
  const view = mount([task("A"), task("B")]);
  fireEvent.click(screen.getByRole("checkbox", { name: "A" }), { detail: 1 });
  fireEvent.click(screen.getByRole("checkbox", { name: "B" }), { detail: 2 });
  expect(view.current().map(item => !!item.completedAt)).toEqual([true, false]);
});

it("adds a first note by double-clicking the open row", () => {
  const view = mount([task("Read")]);
  fireEvent.doubleClick(screen.getByText("Read"));
  fireEvent.click(screen.getByRole("button", { name: "Details for Read" }));
  expect(screen.queryByRole("textbox")).toBeNull();
  expect(view.toast).not.toHaveBeenCalled();
  fireEvent.doubleClick(screen.getByText("Read"));
  const field = screen.getByRole("textbox", { name: "Note" });
  fireEvent.change(field, { target: { value: "Chapter 2" } });
  fireEvent.keyDown(field, { key: "Enter", ctrlKey: true });
  expect(view.current()[0].description).toBe("Chapter 2");
});

it("saves a note after a finished item was changed to repeat", async () => {
  vi.useRealTimers();
  const day = new Date().toISOString();
  const view = mount([task("Read", { date: null, description: "Old", completedAt: day })]);
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "Done today (1)" }));
  await user.click(screen.getByRole("button", { name: "Details for Read" }));
  await user.click(screen.getByRole("button", { name: "Edit" }));
  await user.click(screen.getByRole("button", { name: /Edit$/ }));
  await user.click(screen.getAllByRole("combobox")[0]);
  await user.click(screen.getByRole("option", { name: "Daily" }));
  await user.click(screen.getByRole("button", { name: "Done" }));
  await user.click(await screen.findByRole("button", { name: "Save" }));
  expect(view.current()[0].completedAt).toBeNull();
  await user.click(await screen.findByRole("button", { name: "Details for Read" }));
  fireEvent.doubleClick(screen.getByText("Old"));
  const field = screen.getByRole("textbox", { name: "Note" });
  fireEvent.change(field, { target: { value: "New" } });
  fireEvent.keyDown(field, { key: "Enter", ctrlKey: true });
  fireEvent.click(await screen.findByRole("button", { name: "Entire series" }));
  expect(view.current()[0].description).toBe("New");
});

it.each(["single", "series"])("saves the typed note before Edit opens on a %s row", async kind => {
  const recurring = kind === "series";
  const view = mount([recurring ? daily({ description: "Old" }) : task("Class", { description: "Old" })]);
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "Details for Class" }));
  await user.dblClick(screen.getByText("Old"));
  fireEvent.change(screen.getByRole("textbox", { name: "Note" }), { target: { value: "New" } });
  const button = screen.getByRole("button", { name: "Edit" });
  expect(fireEvent.mouseDown(button)).toBe(false);
  await user.click(button);
  if (recurring) {
    expect(screen.queryByLabelText("Task name")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Entire series" }));
  } else expect(screen.getByLabelText("Description (Optional)")).toHaveValue("New");
  expect(view.current()[0].description).toBe("New");
});

it.each(["checkbox", "button"] as const)("saves a typed note and still acts on the first click of another row's %s", async role => {
  const view = mount([task("A", { description: "Old" }), task("B")]);
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "Details for A" }));
  await user.dblClick(screen.getByText("Old"));
  fireEvent.change(screen.getByRole("textbox", { name: "Note" }), { target: { value: "New" } });
  const target = screen.getByRole(role, { name: role === "button" ? "Details for B" : "B" });
  expect(fireEvent.mouseDown(target)).toBe(false);
  expect(screen.getByRole("textbox", { name: "Note" })).toBeVisible();
  await userEvent.setup().click(target);
  expect(view.current().find(item => item.id === "A")?.description).toBe("New");
  expect(!!view.current().find(item => item.id === "B")?.completedAt).toBe(role === "checkbox");
  expect(view.toast.mock.calls.some(call => call[2]?.copyFallbackText)).toBe(false);
});

it.each(["B", "Class"])("asks which days a typed note is for before ticking %s", async name => {
  const view = mount([daily({ description: "Old" }), task("B")]);
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "Details for Class" }));
  await user.dblClick(screen.getByText("Old"));
  fireEvent.change(screen.getByRole("textbox", { name: "Note" }), { target: { value: "New" } });
  await user.click(screen.getByRole("checkbox", { name }));
  expect(view.current().map(item => [item.completedAt, item.occurrenceOverrides?.[date]?.completedAt])).toEqual([[undefined, undefined], [undefined, undefined]]);
  await user.click(screen.getByRole("button", { name: "Entire series" }));
  expect(view.current()[0].description).toBe("New");
});

it("offers a typed note when the item moves to an open Done today", () => {
  localStorage.setItem("tasktide_plan_open_v1", JSON.stringify({ next: true, overdue: true, old: false, done: true, horizon: false, direction: false }));
  const item = task("A", { description: "Old" });
  const view = mount([item]);
  fireEvent.click(screen.getByRole("button", { name: "Details for A" }));
  fireEvent.doubleClick(screen.getByText("Old"));
  fireEvent.change(screen.getByRole("textbox", { name: "Note" }), { target: { value: "Keep draft" } });
  view.replace([{ ...item, completedAt: date + "T11:00" }]);
  expect(view.toast.mock.lastCall?.[2]).toMatchObject({ copyFallbackText: "Keep draft" });
});

it("keeps the note open when a text selection ends outside it", async () => {
  const view = mount([task("A", { description: "Old" })]);
  fireEvent.click(screen.getByRole("button", { name: "Details for A" }));
  fireEvent.doubleClick(screen.getByText("Old"));
  const field = screen.getByRole("textbox", { name: "Note" });
  fireEvent.change(field, { target: { value: "New" } });
  fireEvent.mouseDown(field);
  fireEvent.mouseUp(screen.getByRole("heading", { name: "Plan" }));
  expect(field).toBeVisible();
  expect(view.current()[0].description).toBe("Old");
});

it("ticks another row at once when only spaces were typed into an empty repeating note", async () => {
  const view = mount([daily(), task("B")]);
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "Details for Class" }));
  await user.dblClick(screen.getByText("Class"));
  fireEvent.change(screen.getByRole("textbox", { name: "Note" }), { target: { value: " " } });
  await userEvent.setup().click(screen.getByRole("checkbox", { name: "B" }));
  expect(view.current().find(item => item.id === "B")?.completedAt).toBeTruthy();
});
