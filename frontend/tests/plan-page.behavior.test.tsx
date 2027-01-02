import { expectStorageError, limitStorage } from "./limitedStorage";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useRef, useState } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Task } from "../src/types";
import { PlanPage } from "../src/pages/PlanPage";
import { MissingEdit } from "../src/components/MissingEdit";
import { lookThemes } from "../src/app/theme";
import i18n from "../src/i18n";
import * as storage from "../src/app/storage";
import { setScreenWidth } from "./setup";
import { readQuestion, renderWithProviders } from "./test-utils";
import type { ShowToast } from "../src/app/toast";

const date = "2026-05-04";
const task = (id: string, fields: Partial<Task> = {}): Task => ({ id, title: id, date, type: "ONCE", createdAt: date, updatedAt: date, ...fields });
function mountClosed(initial: Task[], reviewDue = false) {
  localStorage.setItem("tasktide_plan_open_v2", '{"horizon":false,"direction":false}');
  return mount(initial, reviewDue);
}
function mount(initial: Task[], reviewDue = false) {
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
    return <PlanPage reviewIsDue={() => reviewDue} tasks={tasks} getTasks={() => latest.current} setTasks={replace} reloadTasks={reload} showToast={toast} onTaskDialogVisibilityChange={visibility}/>;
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
  localStorage.setItem("tasktide_plan_open_v1", lang === "en" ? "{" : '{"next":"no","overdue":"no"}');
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
  mountClosed([task("Coming", { date: "2026-05-11" })]);
  expect(screen.queryByText("Coming")).toBeNull();
  vi.setSystemTime(new Date("2026-05-05T00:01"));
  fireEvent(window, new Event("focus"));
  expect(screen.getByText("Coming")).toBeVisible();
});

it("edits an undated direction and offers achievement with Undo", async () => {
  const view = mountClosed([task("Learn", { date: null, horizon: "DIRECTION" })]);
  fireEvent.click(screen.getByRole("button", { name: "Long-Term Direction (1)" }));
  expect(screen.queryByRole("checkbox")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Details for Learn" }));
  fireEvent.click(screen.getByRole("button", { name: "Edit" }));
  expect(view.visibility).toHaveBeenLastCalledWith(true);
  expect(screen.getByRole("button", { name: "No date", pressed: true })).toBeVisible();
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Save" }));
  expect(view.visibility).toHaveBeenLastCalledWith(false);
  expect(view.current()[0]).toMatchObject({ date: null, horizon: "DIRECTION" });
  fireEvent.click(await screen.findByRole("button", { name: "Mark as achieved" }));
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
  fireEvent.change(screen.getByRole("textbox", { name: "Note" }), { target: { value: "Keep draft" } });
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

it("reports a failed syllabus deletion and reloads after each try", async () => {
  const remove = vi.spyOn(storage, "deleteSyllabusBatch").mockRejectedValueOnce(Error("offline")).mockResolvedValue(undefined);
  const view = mount(["Class", "Exam"].map(id => task(id, { syllabusImportBatchId: "import" })));
  fireEvent.click(screen.getByRole("button", { name: "Details for Exam" }));
  fireEvent.click(screen.getByRole("button", { name: "Delete" }));
  const button = screen.getByRole("button", { name: "Delete all 2 syllabus tasks" });
  await act(async () => { button.click(); });
  expect(view.toast.mock.lastCall?.[0]).toBe(i18n.t("toast.syllabusDeleteFailed"));
  expect(view.reload).toHaveBeenCalledOnce();
  await act(async () => { button.click(); });
  expect(remove).toHaveBeenCalledWith("import", ["Class", "Exam"], expect.any(Function));
  expect(view.reload).toHaveBeenCalledTimes(2);
});

it.each([["en","Details for Read","Edit","Cancel","Save"],["zh","Read的详情","编辑","取消","保存"]])("reports phone editor visibility in %s", async (lang, details, edit, cancel, save) => {
  await i18n.changeLanguage(lang);
  setScreenWidth(320);
  const view = mount([task("Read")]);
  fireEvent.click(screen.getByRole("button", { name: details }));
  for (const action of [cancel, save]) {
    fireEvent.click(await screen.findByRole("button", { name: edit }));
    expect(view.visibility).toHaveBeenLastCalledWith(true);
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: action }));
    expect(view.visibility).toHaveBeenLastCalledWith(false);
  }
});

it("shows how many items the closed sections hold", () => {
  mountClosed([task("A", { date: null, horizon: "HORIZON" }), task("B", { date: "2026-06-01" }), task("C", { date: "2027-06-01" })]);
  expect(screen.getByRole("button", { name: "On the Horizon (2)" })).toHaveAttribute("aria-expanded", "false");
  expect(screen.getByRole("button", { name: "Long-Term Direction (1)" })).toHaveAttribute("aria-expanded", "false");
  for (const name of ["On the Horizon (2)", "Long-Term Direction (1)"]) {
    expect(screen.getByRole("button", { name }).closest("section")).toHaveStyle({
      borderRadius: lookThemes.day.shape.borderRadius + "px",
    });
  }
});

it("keeps the note of a finished item read-only", () => {
  const view = mount([task("Read", { description: "- [ ] Chapter 1\nPlain", completedAt: date + "T10:00" })]);
  fireEvent.click(screen.getByRole("button", { name: "Done today (1)" }));
  fireEvent.click(screen.getByRole("button", { name: "Details for Read" }));
  fireEvent.doubleClick(screen.getByText("Plain"));
  expect(screen.queryByRole("textbox", { name: "Note" })).toBeNull();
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
  fireEvent.change(screen.getByRole("textbox", { name: "Note" }), { target: { value: "Typed" } });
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
  mountClosed([task("Coming", { date: "2026-05-11" })]);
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
  mountClosed([task("Graduate", { date: "2027-06-01", location: "Hall A&B #2" })]);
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
  expect(screen.queryByRole("textbox", { name: "Note" })).toBeNull();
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
  await user.click(screen.getByRole("button", { name: /^(Does not repeat|Daily|Weekly|Monthly|Yearly)$/ }));
  await user.click(screen.getAllByRole("combobox")[0]);
  await user.click(screen.getByRole("option", { name: "Daily" }));
  await user.click(screen.getByRole("button", { name: "Done" }));
  await user.click(await screen.findByRole("button", { name: "Save" }));
  expect(view.current()[0].completedAt).toBeNull();
  await user.click(await screen.findByRole("button", { name: "1 scheduled today" }));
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
    await readQuestion();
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
  await readQuestion();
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

it.each([["en","Quick capture","Tomorrow"],["zh","快速添加","明天"]])("captures a composed title after midnight in %s", async (lang, label, tomorrow) => {
  await i18n.changeLanguage(lang);
  const view = mount([]);
  const field = screen.getByRole("textbox", { name: label });
  fireEvent.click(screen.getByRole("button", { name: tomorrow }));
  fireEvent.change(field, { target: { value: "  明天  开会  " } });
  for (const options of [{ isComposing: true }, { keyCode: 229 }, { repeat: true }]) fireEvent.keyDown(field, { key: "Enter", ...options });
  expect(view.current()).toHaveLength(0);
  view.replace([task("remote")]);
  vi.setSystemTime(new Date("2026-05-05T00:01"));
  fireEvent.keyDown(field, { key: "Enter" });
  expect(view.current()).toHaveLength(2);
  expect(view.current()[1]).toMatchObject({ title: "明天  开会", date: "2026-05-06", horizon: null });
  expect(field).toHaveFocus();
  expect(field).toHaveValue("");
  expect(screen.getByRole("button", { name: tomorrow })).toHaveAttribute("aria-pressed","true");
});

function clickButton(name: string | RegExp) { fireEvent.click(screen.getByRole("button", { name })); }
function chooseMove(title: string, target: string) {
  clickButton("Details for " + title);
  clickButton("Move to");
  fireEvent.click(screen.getByRole("menuitem", { name: target }));
}

it("moves a span, restores its scheduling fields on the latest task and handles a missing task", () => {
  const view = mount([task("A", { endDate: "2026-05-06", startTime: "08:00", endTime: "10:00" }), task("B")]);
  chooseMove("A", "Tomorrow");
  expect(view.current()[0]).toMatchObject({ date: "2026-05-05", endDate: "2026-05-07", startTime: "08:00" });
  expect(screen.getByRole("checkbox", { name: "B" })).toHaveFocus();
  chooseMove("A", "Long-Term Direction");
  expect(view.current()[0]).toMatchObject({ date: null, horizon: "DIRECTION", startTime: "", endTime: "" });
  const undo = view.toast.mock.calls.at(-1)?.[2];
  expect(undo?.durationMs).toBe(5000);
  view.replace(view.current().map(item => ({ ...item, description: "later edit" })));
  act(() => { void undo?.onAction(); });
  expect(view.current()[0]).toMatchObject({ date: "2026-05-05", endDate: "2026-05-07", startTime: "08:00", endTime: "10:00", description: "later edit" });
  view.storeWithoutRender([]);
  act(() => { void undo?.onAction(); });
  expect(view.current()).toEqual([]);
  expect(view.toast).toHaveBeenLastCalledWith(i18n.t("toast.taskAlreadyDeleted"), "info");
});

it("skips only the shown occurrence and restores its exact override after a series edit", () => {
  const original = { title: "Lab", description: "Bring notes", startTime: "11:00", endTime: "12:00" };
  const view = mount([daily({ occurrenceOverrides: { [date]: original } })]);
  clickButton("Details for Lab");
  clickButton("Skip this one");
  expect(view.current()[0].occurrenceOverrides?.[date]?.deleted).toBe(true);
  expect(screen.queryByText("Lab")).toBeNull();
  view.replace([{ ...view.current()[0], title: "Series edit", occurrenceOverrides: { ...view.current()[0].occurrenceOverrides, "2026-05-05": { title: "Other" } } }]);
  act(() => { void view.toast.mock.calls.at(-1)?.[2]?.onAction(); });
  expect(view.current()[0]).toMatchObject({ title: "Series edit", occurrenceOverrides: { [date]: original, "2026-05-05": { title: "Other" } } });
  expect(screen.getByText("Lab")).toBeVisible();
});

it("clears only listed items still old at confirmation and reports the actual count", () => {
  const old = (id: string) => task(id, { date: "2026-04-03", syllabusImportBatchId: "class" });
  const month = { ...old("30"), date: "2026-04-04" };
  const view = mount([old("31"), old("tick"), old("move"), old("gone"), month]);
  clickButton("Old unfinished (4)");
  clickButton("Clear all");
  expect(screen.getByRole("dialog")).toHaveTextContent("Delete 4 old unfinished items?");
  clickButton("Cancel");
  expect(view.current()).toHaveLength(5);
  clickButton("Clear all");
  view.replace([old("31"), { ...old("tick"), completedAt: date }, { ...old("move"), date }, month, old("arrived")]);
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Delete" }));
  expect(view.current().map(item => item.id)).toEqual(["tick","move","30","arrived"]);
  expect(view.current().filter(item => item.completedAt)).toHaveLength(1);
  expect(view.toast.mock.lastCall?.slice(0, 2)).toEqual(["Deleted 1 item.", "info"]);
  view.replace(view.current().filter(item => item.id !== "tick"));
  act(() => { void view.toast.mock.lastCall?.[2]?.onAction(); });
  expect(view.current().map(item => item.id)).toEqual(["move","30","arrived","31"]);
});

it("validates the picked date, flattens pasted lines and reports hidden destinations", async () => {
  const view = mount([]);
  const user = userEvent.setup();
  const field = screen.getByRole("textbox", { name: "Quick capture" });
  await user.click(field);
  await user.paste("  Buy\r\n milk tomorrow  ");
  expect(field).toHaveValue("  Buy  milk tomorrow  ");
  clickButton("Pick a date");
  clickButton("Add a task");
  const picker = screen.getByLabelText("Pick a date", { selector: "input" });
  expect(picker).toHaveFocus();
  expect(view.current()).toEqual([]);
  fireEvent.change(picker, { target: { value: "2027-01-01" } });
  await user.click(screen.getByRole("button", { name: "Add a task" }));
  expect(view.current()[0]).toMatchObject({ title: "Buy  milk tomorrow", date: "2027-01-01", emergency: 5, recurrence: { frequency: "NONE" } });
  expect(field).toHaveFocus();
  expect(view.toast).toHaveBeenLastCalledWith("Added to Long-Term Direction.", "info");
  clickButton("Pick a date");
  act(() => {
    for (const title of ["one", "two"]) {
      fireEvent.change(field, { target: { value: title } });
      fireEvent.keyDown(field, { key: "Enter" });
    }
  });
  expect(view.current().slice(1).map(item => [item.title,item.date,item.horizon])).toEqual([["one",null,"NEXT"],["two",null,"NEXT"]]);
  expect(view.toast).toHaveBeenCalledTimes(1);
});

it("keeps separate section drafts and returns focus to the plus button on Escape", async () => {
  const view = mount([]);
  const user = userEvent.setup();
  const horizon = "Add to On the Horizon", next = "Add to Up Next";
  await user.click(screen.getByRole("button", { name: horizon }));
  const first = screen.getByRole("textbox", { name: horizon });
  expect(first).toHaveFocus();
  await user.type(first, "Reading");
  await user.click(screen.getByRole("button", { name: next }));
  expect(screen.queryByRole("textbox", { name: horizon })).toBeNull();
  await user.tab();
  expect(screen.queryByRole("textbox", { name: next })).toBeNull();
  await user.click(screen.getByRole("button", { name: horizon }));
  const field = screen.getByRole("textbox", { name: horizon });
  expect(field).toHaveValue("Reading");
  await user.keyboard("{Enter}");
  expect(view.current()[0]).toMatchObject({ title: "Reading", date: null, horizon: "HORIZON" });
  expect(field).toHaveFocus();
  await user.keyboard("{Escape}");
  expect(screen.getByRole("button", { name: horizon })).toHaveFocus();
  expect(view.toast).not.toHaveBeenCalled();
});

it.each(["Quick capture", "Pick a date", "Tomorrow", "Move to", "Clear all"])("saves a note on the first click of %s", async name => {
  const view = mount([task("A", { description: "Old" }), task("Late", { date: "2026-01-01" })]);
  const user = userEvent.setup();
  clickButton("Old unfinished (1)");
  clickButton("Pick a date");
  clickButton("Details for A");
  await user.dblClick(screen.getByText("Old"));
  fireEvent.change(screen.getByRole("textbox", { name: "Note" }), { target: { value: "Saved" } });
  const field = name === "Quick capture" || name === "Pick a date";
  const control = field ? screen.getByLabelText(name, { selector: "input" }) : screen.getByRole("button", { name });
  await user.click(control);
  expect(view.current().find(task => task.id === "A")?.description).toBe("Saved");
  if (field) expect(control).toHaveFocus();
  if (name === "Tomorrow") expect(control).toHaveAttribute("aria-pressed", "true");
  if (name === "Move to") expect(screen.getByRole("menu", { name })).toBeVisible();
  if (name === "Clear all") expect(screen.getByRole("dialog")).toBeVisible();
});

it("saves an occurrence note before skipping and restores it on Undo", async () => {
  const view = mount([daily({ description: "Old" })]);
  const user = userEvent.setup();
  clickButton("Details for Class");
  await user.dblClick(screen.getByText("Old"));
  fireEvent.change(screen.getByRole("textbox", { name: "Note" }), { target: { value: "Keep" } });
  await user.click(screen.getByRole("button", { name: "Skip this one" }));
  await readQuestion();
  await user.click(screen.getByRole("button", { name: "This day only" }));
  fireEvent.click(await screen.findByRole("button", { name: "Skip this one" }));
  act(() => { void view.toast.mock.calls.at(-1)?.[2]?.onAction(); });
  expect(view.current()[0].occurrenceOverrides?.[date]).toMatchObject({ description: "Keep" });
});

it("operates the Chinese move menu and date dialog with a keyboard", async () => {
  await i18n.changeLanguage("zh");
  const view = mount([task("A")]);
  const user = userEvent.setup();
  clickButton("A的详情");
  const trigger = screen.getByRole("button", { name: "移到" });
  trigger.focus();
  await user.keyboard("{Enter}");
  expect(screen.getByRole("menu", { name: "移到" })).toBeVisible();
  await user.keyboard("{ArrowDown}{ArrowDown}{ArrowDown}{Enter}");
  const dialog = screen.getByRole("dialog", { name: "选择日期" });
  const field = within(dialog).getByLabelText("选择日期");
  expect(field).toHaveValue(date);
  fireEvent.change(field, { target: { value: "" } });
  expect(within(dialog).getByRole("button", { name: "移动" })).toBeDisabled();
  await user.keyboard("{Escape}");
  expect(trigger).toHaveFocus();
  expect(view.current()[0].date).toBe(date);
});

it.each(["deleted", "finished", "repeating", "same day"])("rechecks a move menu choice when the item is %s", state => {
  const view = mount([task("A")]);
  clickButton("Details for A");
  clickButton("Move to");
  const latest = state === "deleted" ? [] : state === "finished" ? [task("A", { completedAt: date })]
    : state === "repeating" ? [{ ...daily(), id: "A" }] : [task("A")];
  view.storeWithoutRender(latest);
  fireEvent.click(screen.getByRole("menuitem", { name: state === "same day" ? "Today" : "Tomorrow" }));
  expect(view.current()).toBe(latest);
  if (state === "deleted") expect(view.toast).toHaveBeenLastCalledWith(i18n.t("toast.taskAlreadyDeleted"), "info");
  else expect(view.toast).not.toHaveBeenCalled();
});

it("delivers the checkbox click before closing an empty section field", async () => {
  const view = mount([task("A")]);
  const user = userEvent.setup();
  clickButton("Add to Up Next");
  const field = screen.getByRole("textbox", { name: "Add to Up Next" });
  const box = screen.getByRole("checkbox", { name: "A" });
  await user.pointer({ target: box, keys: "[MouseLeft>]" });
  expect(field).toBeVisible();
  await user.pointer({ target: box, keys: "[/MouseLeft]" });
  expect(view.current()[0].completedAt).toBeTruthy();
  expect(field).not.toBeInTheDocument();
});

it("deletes flattened paste without the draft returning", async () => {
  const view = mount([]);
  const user = userEvent.setup();
  const field = screen.getByRole("textbox", { name: "Quick capture" }) as HTMLInputElement;
  await user.click(field);
  await user.paste("ab\ncd");
  expect(field.selectionStart).toBe(5);
  await user.keyboard("{Control>}a{/Control}{Backspace}");
  clickButton("Tomorrow");
  expect(field).toHaveValue("");
  const capture = within(document.getElementById("plan-capture")!);
  await user.click(capture.getByRole("button", { name: "Add a task" }));
  expect(view.current()).toEqual([]);
  expect(field).toHaveFocus();
});

it.each([["en","Quick capture","Add a task","Tomorrow","Add to Up Next"],["zh","快速添加","添加任务","明天","添加到接下来"]])("shows the capture placeholder, pills and section icon in %s", async (lang, name, placeholder, tomorrow, plus) => {
  await i18n.changeLanguage(lang);
  mount([]);
  expect(screen.getByRole("textbox", { name })).toHaveAttribute("placeholder", placeholder);
  const chip = screen.getByRole("button", { name: tomorrow });
  expect(chip).toHaveStyle({ backgroundColor: lookThemes.day.palette.panel });
  expect(within(screen.getByRole("button", { name: plus })).getByTestId("AddIcon")).toBeVisible();
});

it("layers move choices above the snackbar and formats the destination with the row date", () => {
  const view = mount([task("A")]);
  clickButton("Details for A");
  clickButton("Move to");
  expect(Number(getComputedStyle(screen.getByRole("menu").closest(".MuiModal-root")!).zIndex)).toBeGreaterThan(1400);
  fireEvent.click(screen.getByRole("menuitem", { name: "Tomorrow" }));
  expect(view.toast.mock.lastCall?.[0]).toBe("Moved to Up Next · May 5.");
});

it("names today when skipping today's occurrence", () => {
  const view = mount([daily()]);
  clickButton("Details for Class");
  clickButton("Skip this one");
  expect(view.toast.mock.lastCall?.[0]).toBe("Skipped for today.");
});

it("consumes a title once for two Enter events in one render, keeping live tasks and the preferred map", () => {
  localStorage.setItem("defaultMapProvider", "baidu");
  const view = mount([]);
  view.storeWithoutRender([task("Remote")]);
  const field = screen.getByRole("textbox", { name: "Quick capture" });
  fireEvent.change(field, { target: { value: "Local" } });
  act(() => {
    for (let i = 0; i < 2; i++) field.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  });
  expect(view.current().map(task => task.title)).toEqual(["Remote", "Local"]);
  expect(view.current()[1].mapProvider).toBe("baidu");
});

it("keeps a nonempty section draft on blur and keeps focus during Add mouse down", async () => {
  mount([]);
  const user = userEvent.setup();
  clickButton("Add to Up Next");
  const field = screen.getByRole("textbox", { name: "Add to Up Next" });
  await user.type(field, "Draft");
  await user.click(screen.getByRole("textbox", { name: "Quick capture" }));
  expect(field).toBeVisible();
  expect(field).toHaveValue("Draft");
  await user.click(field);
  await user.pointer({ keys: "[MouseLeft>]", target: screen.getByRole("button", { name: "Add" }) });
  expect(field).toHaveFocus();
});

it.each(["HORIZON",undefined] as const)("restores the stored horizon %s on Undo", horizon => {
  const view = mountClosed([task("A", { date: horizon ? null : date, horizon })]);
  if (horizon) clickButton("On the Horizon (1)");
  chooseMove("A", horizon ? "Tomorrow" : "On the Horizon");
  act(() => { void view.toast.mock.lastCall?.[2]?.onAction(); });
  expect(JSON.parse(JSON.stringify(view.current()[0]))).toMatchObject({ horizon: horizon ?? null, date: horizon ? null : date });
});

it("uses the item's day in the picker and hides phone navigation for both Plan dialogs", () => {
  setScreenWidth(390);
  const view = mount([task("A", { date: "2026-04-02" })]);
  clickButton("Old unfinished (1)");
  chooseMove("A", "Pick a date");
  expect(view.visibility).toHaveBeenLastCalledWith(true);
  expect(within(screen.getByRole("dialog")).getByLabelText("Pick a date")).toHaveValue("2026-04-02");
  clickButton("Cancel");
  expect(view.visibility).toHaveBeenLastCalledWith(false);
  clickButton("Clear all");
  expect(view.visibility).toHaveBeenLastCalledWith(true);
  clickButton("Cancel");
  expect(view.visibility).toHaveBeenLastCalledWith(false);
});

it("focuses the next direction row's details after moving", () => {
  mountClosed(["A","B"].map(id => task(id, { date: null, horizon: "DIRECTION" })));
  clickButton("Long-Term Direction (2)");
  chooseMove("A", "Today");
  expect(screen.getByRole("button", { name: "Details for B" })).toHaveFocus();
});

it("keeps details closed on skip Undo and reports a missing series", () => {
  const view = mount([daily()]);
  clickButton("Details for Class");
  clickButton("Skip this one");
  expect(screen.queryByRole("button", { name: "Details for Class" })).toBeNull();
  const undo = view.toast.mock.lastCall?.[2];
  act(() => { void undo?.onAction(); });
  expect(screen.getByRole("button", { name: "Details for Class" })).toHaveAttribute("aria-expanded", "false");
  view.storeWithoutRender([]);
  act(() => { void undo?.onAction(); });
  expect(view.toast).toHaveBeenLastCalledWith(i18n.t("toast.taskAlreadyDeleted"), "info");
  expect(view.current()).toEqual([]);
});

it("protects unlisted and rescheduled old tasks across unrendered changes", () => {
  const a = task("A", { date: "2026-01-01" });
  const b = { ...a, id: "B" };
  const c = { ...a, id: "C" };
  const view = mount([a, b, { ...c, date }]);
  clickButton("Old unfinished (2)");
  view.storeWithoutRender([a,b,c]);
  clickButton("Clear all");
  expect(screen.getByRole("dialog")).toHaveTextContent("Delete 2 old unfinished items?");
  const moved = { ...b, date: "2026-01-02" };
  view.storeWithoutRender([a,moved,c]);
  clickButton("Delete");
  expect(view.current()).toEqual([moved,c]);
});

it("announces another open section and the folded current section only", () => {
  const view = mountClosed([]);
  const field = screen.getByRole("textbox", { name: "Quick capture" });
  const add = () => {
    fireEvent.change(field, { target: { value: "Task" } });
    fireEvent.keyDown(field, { key: "Enter" });
  };
  add();
  expect(view.toast).not.toHaveBeenCalled();
  clickButton("Up Next");
  add();
  expect(view.toast).toHaveBeenLastCalledWith("Added to Up Next.", "info");
  view.toast.mockClear();
  clickButton("On the Horizon (0)");
  clickButton("Next week");
  add();
  expect(view.toast).toHaveBeenLastCalledWith("Added to On the Horizon.", "info");
});

it("opens another section field on the first click after an empty one", async () => {
  mount([]);
  const user = userEvent.setup();
  clickButton("Add to Up Next");
  await user.click(screen.getByRole("button", { name: "Add to On the Horizon" }));
  expect(screen.getByRole("textbox", { name: "Add to On the Horizon" })).toHaveFocus();
});

it.each(["Details for A", "Edit", "background", "outside release"])("closes empty capture after interaction with %s", async target => {
  const view = mount([task("A")]);
  const user = userEvent.setup();
  if (target === "Edit") clickButton("Details for A");
  clickButton("Add to Up Next");
  const field = screen.getByRole("textbox", { name: "Add to Up Next" });
  const control = target === "background" || target === "outside release"
    ? screen.getByRole("heading", { name: "Plan" }) : screen.getByRole("button", { name: target });
  await user.pointer({ target: control, keys: "[MouseLeft>]" });
  expect(field).toBeVisible();
  if (target === "outside release") fireEvent.mouseUp(window);
  else await user.pointer({ target: control, keys: "[/MouseLeft]" });
  await vi.waitFor(() => expect(field).not.toBeInTheDocument());
  if (target === "Details for A") expect(control).toHaveAttribute("aria-expanded","true");
  if (target === "Edit") expect(view.visibility).toHaveBeenLastCalledWith(true);
});

it.each([["en","Details for Class","Skip this one","Skipped this occurrence."],["zh","Class的详情","跳过这一次","已跳过这一次。"]])("uses a neutral skip message across midnight in %s", async (lang, details, skip, message) => {
  await i18n.changeLanguage(lang);
  const view = mount([daily()]);
  clickButton(details);
  vi.setSystemTime(new Date("2026-05-05T00:01"));
  clickButton(skip);
  expect(view.toast.mock.lastCall?.[0]).toBe(message);
});

it("closes after mouseup even when a capture handler stops the click", async () => {
  const view = mount([task("A")]);
  clickButton("Add to Up Next");
  const field = screen.getByRole("textbox", { name: "Add to Up Next" });
  const checkbox = screen.getByRole("checkbox", { name: "A" });
  view.container.addEventListener("click", event => {
    event.preventDefault();
    event.stopPropagation();
  }, { capture: true, once: true });
  await userEvent.setup().click(checkbox);
  await vi.waitFor(() => expect(field).not.toBeInTheDocument());
  expect(view.current()[0].completedAt).toBeFalsy();
});

it.each(["plus", "padding"])("keeps the empty section input focused after clicking its %s", async target => {
  mount([]);
  const user = userEvent.setup();
  const plus = screen.getByRole("button", { name: "Add to Up Next" });
  await user.click(plus);
  const field = screen.getByRole("textbox", { name: "Add to Up Next" });
  await user.click(target === "plus" ? plus : field.parentElement!);
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });
  expect(field).toHaveFocus();
});

it("places the caret after a multiline paste in the middle of a title", async () => {
  mount([]);
  const user = userEvent.setup();
  const field = screen.getByRole("textbox", { name: "Quick capture" }) as HTMLInputElement;
  await user.type(field, "abcXYZ");
  field.setSelectionRange(3, 3);
  await user.paste("1\n2\r\n3");
  expect(field).toHaveValue("abc1 2 3XYZ");
  expect([field.selectionStart, field.selectionEnd]).toEqual([8, 8]);
});

it.each([false, true, undefined])("sets and restores tracking on a move to no date from %s", original => {
  const view = mount([task("A")]);
  clickButton("Details for A");
  view.storeWithoutRender([task("A", { trackCompletion: original })]);
  clickButton("Move to");
  fireEvent.click(screen.getByRole("menuitem", { name: "On the Horizon" }));
  expect(view.current()[0].trackCompletion).toBe(original === false ? true : original);
  act(() => { void view.toast.mock.lastCall?.[2]?.onAction(); });
  expect(view.current()[0].trackCompletion).toBe(original);
});

it("keeps a newer tracking setting when Undo reverses a move that did not change it", () => {
  const view = mount([task("A", { trackCompletion: true })]);
  chooseMove("A", "On the Horizon");
  view.replace([{ ...view.current()[0], trackCompletion: false }]);
  act(() => { void view.toast.mock.lastCall?.[2]?.onAction(); });
  expect(view.current()[0].trackCompletion).toBe(false);
});

const lecture = (id: string, startTime?: string, fields: Partial<Task> = {}) => daily({ id, title: id, startTime, trackCompletion: false, ...fields });

it("sums up tasks that need no ticking in one folded line and remembers it open", () => {
  const tasks = [task("Essay"), lecture("Early", "09:00"), lecture("Evening", "18:00"), lecture("CPSC", "13:30", { title: "**CPSC** 340" }), lecture("Anytime talk")];
  const view = mount(tasks);
  const line = screen.getByRole("button", { name: /^4 scheduled today · next 1:30\sPM CPSC 340$/ });
  expect(line).toHaveAttribute("aria-expanded", "false");
  expect(screen.queryByText("Evening")).toBeNull();
  fireEvent.click(line);
  expect(screen.getByText("Evening")).toBeVisible();
  expect(screen.getAllByRole("checkbox")).toEqual([screen.getByRole("checkbox", { name: "Essay" })]);
  expect(screen.queryByText("•")).toBeNull();
  view.unmount();
  mount(tasks);
  expect(screen.getByText("Evening")).toBeVisible();
});

it("shows the line in Chinese", async () => {
  await i18n.changeLanguage("zh");
  mount([lecture("数学", "13:30")]);
  expect(screen.getByRole("button", { name: "今天有 1 项日程 · 下一项 13:30 数学" })).toBeVisible();
});

it("updates the next start each minute and drops it after the last one", () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(date + "T13:29:30"));
  mount([lecture("Class", "13:30"), lecture("Odd", "later"), task("Trip", { date: "2026-05-03", endDate: "2026-05-05", startTime: "23:00", trackCompletion: false })]);
  expect(screen.getByRole("button", { name: /^3 scheduled today · next/ })).toBeVisible();
  act(() => { vi.advanceTimersByTime(60000); });
  expect(screen.getByRole("button", { name: "3 scheduled today" })).toBeVisible();
});

it("keeps Today and the empty text when only scheduled tasks exist", () => {
  mount([lecture("Class")]);
  expect(screen.getByText("Nothing coming up.")).toBeVisible();
  expect(screen.getByRole("heading", { name: "Today" })).toBeVisible();
});

it("skips a scheduled occurrence, deletes a scheduled event and never offers Move to", () => {
  localStorage.setItem("tasktide_plan_open_v1", '{"scheduled":true}');
  const view = mount([lecture("Class", "09:00", { location: "ICCS", description: "Bring laptop" }), task("Dentist", { trackCompletion: false })]);
  clickButton("Details for Class");
  expect(screen.getByText("Bring laptop")).toBeVisible();
  expect(screen.getByRole("link", { name: "ICCS" })).toBeVisible();
  expect(screen.queryByRole("button", { name: "Delete" })).toBeNull();
  clickButton("Skip this one");
  expect(view.current()[0].occurrenceOverrides?.[date]?.deleted).toBe(true);
  expect(screen.queryByText("Class")).toBeNull();
  clickButton("Details for Dentist");
  expect(screen.queryByRole("button", { name: "Move to" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Skip this one" })).toBeNull();
  clickButton("Delete");
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Delete" }));
  expect(view.current().map(item => item.id)).toEqual(["Class"]);
});

it("keeps saved folds when a newer one is missing", () => {
  localStorage.setItem("tasktide_plan_open_v1", JSON.stringify({ next: true, overdue: false, old: false, done: false, horizon: true, direction: false }));
  mount([task("Late", { date: "2026-05-01" }), task("Far", { date: "2026-06-01" }), lecture("Class")]);
  expect(screen.getByRole("button", { name: "Overdue (1)" })).toHaveAttribute("aria-expanded", "false");
  expect(screen.getByText("Far")).toBeVisible();
  expect(screen.getByRole("button", { name: "1 scheduled today" })).toHaveAttribute("aria-expanded", "false");
});

const rent = () => task("Rent", { date: null, type: "RECURRING", beginDate: "2026-01-01", description: "Transfer", recurrence: { frequency: "MONTHLY", monthDays: [1] } });

it("ticks, undoes and reopens a missed occurrence on its own date", () => {
  const view = mount([rent()]);
  expect(screen.getByRole("button", { name: "Overdue (1)" })).toBeVisible();
  expect(screen.getByText("May 1")).toBeVisible();
  const box = () => screen.getByRole("checkbox", { name: "Rent" });
  fireEvent.click(box());
  expect(Object.keys(view.current()[0].occurrenceOverrides ?? {})).toEqual(["2026-05-01"]);
  expect(view.current()[0].occurrenceOverrides?.["2026-05-01"].completedAt).toBeTruthy();
  expect(screen.queryByRole("button", { name: /^Overdue/ })).toBeNull();
  act(() => { void view.toast.mock.lastCall?.[2]?.onAction(); });
  expect(screen.getByRole("button", { name: "Overdue (1)" })).toBeVisible();
  fireEvent.click(box());
  clickButton("Done today (1)");
  fireEvent.click(box());
  expect(screen.getByRole("button", { name: "Overdue (1)" })).toBeVisible();
  expect(box()).not.toBeChecked();
});

it("skips a missed occurrence and brings it back", () => {
  const view = mount([rent()]);
  clickButton("Details for Rent");
  clickButton("Skip this one");
  expect(view.toast.mock.lastCall?.[0]).toBe("Skipped this occurrence.");
  expect(screen.queryByText("Rent")).toBeNull();
  act(() => { void view.toast.mock.lastCall?.[2]?.onAction(); });
  expect(screen.getByRole("button", { name: "Overdue (1)" })).toBeVisible();
});

it("edits a missed row and its note on that row's own day", async () => {
  const view = mount([rent()]);
  clickButton("Details for Rent");
  fireEvent.doubleClick(screen.getByText("Transfer"));
  const field = screen.getByRole("textbox", { name: "Note" });
  fireEvent.change(field, { target: { value: "Paid half" } });
  fireEvent.keyDown(field, { key: "Enter", ctrlKey: true });
  fireEvent.click(await screen.findByRole("button", { name: "This day only" }));
  expect(view.current()[0].occurrenceOverrides).toMatchObject({ "2026-05-01": { description: "Paid half" } });
  await screen.findByText("Paid half");
  fireEvent.click(await screen.findByRole("button", { name: "Edit" }));
  fireEvent.change(screen.getByLabelText("Task name"), { target: { value: "May rent" } });
  clickButton("Save");
  clickButton("This day only");
  expect(view.current()[0].title).toBe("Rent");
  expect(Object.keys(view.current()[0].occurrenceOverrides ?? {})).toEqual(["2026-05-01"]);
  expect(view.current()[0].occurrenceOverrides?.["2026-05-01"].title).toBe("May rent");
});

it("ticks a coming occurrence on its own date", () => {
  const view = mount([task("Gym", { date: null, type: "RECURRING", beginDate: "2026-05-06", recurrence: { frequency: "WEEKLY", weekdays: [3] } })]);
  expect(screen.getByRole("heading", { name: "Later this week" })).toBeVisible();
  fireEvent.click(screen.getByRole("checkbox", { name: "Gym" }));
  expect(Object.keys(view.current()[0].occurrenceOverrides ?? {})).toEqual(["2026-05-06"]);
});

it("announces a one-time appointment and edits a scheduled row", () => {
  const view = mount([task("Dentist", { startTime: "15:00", trackCompletion: false }), lecture("Class", "09:00")]);
  clickButton(/^2 scheduled today · next 3:00\sPM Dentist$/);
  clickButton("Details for Class");
  clickButton("Edit");
  fireEvent.change(screen.getByLabelText("Task name"), { target: { value: "Guest talk" } });
  clickButton("Save");
  clickButton("This day only");
  expect(view.current()[1].occurrenceOverrides?.[date]?.title).toBe("Guest talk");
  expect(screen.getByText("Guest talk")).toBeVisible();
});

it("removes a checklist line of a missed row from that row's own day", async () => {
  const view = mount([{ ...rent(), description: "- [ ] Transfer" }]);
  clickButton("Details for Rent");
  fireEvent.click(await screen.findByRole("checkbox", { name: /Transfer/ }));
  clickButton("This day only");
  expect(view.current()[0].occurrenceOverrides).toEqual({ "2026-05-01": { description: "" } });
  expect(view.toast.mock.lastCall?.[0]).toBe("Item removed");
});

const weeklyGym = () => task("Gym", { date: null, type: "RECURRING", beginDate: date, recurrence: { frequency: "WEEKLY", weekdays: [1] } });

it.each(["save", "delete", "confirm"])("changes nothing for this day only once the task stopped repeating, at %s", step => {
  const once = task("Gym", { completedAt: date });
  const view = mount([weeklyGym()]);
  clickButton("Details for Gym");
  clickButton("Edit");
  if (step !== "confirm") view.storeWithoutRender([once]);
  fireEvent.change(screen.getByLabelText("Task name"), { target: { value: "Edited" } });
  clickButton(step === "save" ? "Save" : "Delete");
  clickButton("This day only");
  if (step === "confirm") {
    view.storeWithoutRender([once]);
    fireEvent.click(within(screen.getByRole("dialog", { name: "Confirm" })).getByRole("button", { name: "Delete" }));
  }
  expect(view.current()).toEqual([once]);
  expect(view.toast).toHaveBeenCalledTimes(1);
  expect(view.toast).toHaveBeenLastCalledWith("This item was changed on another device. Your edit wasn't saved.", "info");
  expect(view.visibility).toHaveBeenLastCalledWith(false);
});

it("deletes one day of a series that still repeats", () => {
  const view = mount([weeklyGym()]);
  clickButton("Details for Gym");
  clickButton("Edit");
  clickButton("Delete");
  clickButton("This day only");
  fireEvent.click(within(screen.getByRole("dialog", { name: "Confirm" })).getByRole("button", { name: "Delete" }));
  expect(view.current()).toHaveLength(1);
  expect(view.current()[0].occurrenceOverrides?.[date]).toMatchObject({ deleted: true });
});

it.each(["save", "delete", "confirm"])("reports a series that was deleted on another device while its editor was open, at %s", step => {
  const view = mount([weeklyGym()]);
  clickButton("Details for Gym");
  clickButton("Edit");
  if (step !== "confirm") view.storeWithoutRender([]);
  fireEvent.change(screen.getByLabelText("Task name"), { target: { value: "Edited" } });
  clickButton(step === "save" ? "Save" : "Delete");
  clickButton("This day only");
  view.storeWithoutRender([]);
  if (step !== "save") fireEvent.click(within(screen.getByRole("dialog", { name: "Confirm" })).getByRole("button", { name: "Delete" }));
  expect(view.current()).toEqual([]);
  expect(view.toast.mock.calls).toEqual([["This task was deleted.", "info"]]);
  expect(view.visibility).toHaveBeenLastCalledWith(false);
});

it("keeps the typed Plan edit for its account when a refresh removes the task", async () => {
  storage.setAuth("tom");
  const request = vi.spyOn(window, "fetch").mockResolvedValue(new Response());
  const dispatch = vi.spyOn(window, "dispatchEvent");
  const view = mount([project, step("Report", date, { syllabusImportBatchId: "batch" })]);
  renderWithProviders(<MissingEdit owner="tom" reload={view.reload} />);
  clickButton("Details for Report");
  clickButton("Edit");
  view.replace([project]);
  fireEvent.change(screen.getByLabelText("Task name"), { target: { value: "Edited report" } });
  clickButton("Save");

  const edit = storage.firstMissingEdit("tom");
  const now = new Date().toISOString();
  expect(edit).toMatchObject({ title: "Edited report", parentId: null, createdAt: now, updatedAt: now });
  expect(view.toast).not.toHaveBeenCalledWith("This task was deleted.", "info");
  expect(view.toast.mock.calls).toEqual([["Some task changes could not be saved.", "warning"]]);
  expect(edit?.id).toBeTruthy();
  expect(edit?.id).not.toBe("Report");
  expect(edit?.syllabusImportBatchId).toBeUndefined();
  expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ type: "missing-task-edit" }));
  expect(view.visibility).toHaveBeenLastCalledWith(false);
  expect(view.current()).toEqual([project]);
  const dialog = await screen.findByRole("dialog", { name: "Unsynced edit" });
  expect(within(dialog).getByText("Edited report")).toBeVisible();
  expect(request).not.toHaveBeenCalled();
  storage.setAuth("sam");
  expect(storage.firstMissingEdit("sam")).toBeUndefined();
  storage.setAuth("tom");
  expect(storage.firstMissingEdit("tom")).toEqual(edit);
});

it("keeps a missing Plan edit for the signed-in account after the stored username changes", () => {
  storage.setAuth("tom");
  const view = mount([task("Report")]);
  clickButton("Details for Report");
  clickButton("Edit");
  view.replace([]);
  fireEvent.change(screen.getByLabelText("Task name"), { target: { value: "Edited report" } });
  localStorage.setItem("tasktide_username", "sam");
  clickButton("Save");

  expect(view.toast.mock.calls).toEqual([["Some task changes could not be saved.", "warning"]]);
  storage.setAuth("sam");
  expect(storage.firstMissingEdit("sam")).toBeUndefined();
  storage.setAuth("tom");
  expect(storage.firstMissingEdit("tom")).toMatchObject({ title: "Edited report" });
});

it("warns when a second missing edit is kept after choosing Later on Plan", async () => {
  storage.setAuth("tom");
  const second = task("Second");
  const view = mount([task("First"), second]);
  renderWithProviders(<MissingEdit owner="tom" reload={view.reload} />);
  clickButton("Details for First");
  clickButton("Edit");
  view.replace([second]);
  fireEvent.change(screen.getByLabelText("Task name"), { target: { value: "Edited first" } });
  clickButton("Save");
  const dialog = await screen.findByRole("dialog", { name: "Unsynced edit" });
  expect(within(dialog).getByText("Edited first")).toBeVisible();
  clickButton("Later");
  view.toast.mockClear();

  clickButton("Details for Second");
  clickButton("Edit");
  view.replace([]);
  fireEvent.change(screen.getByLabelText("Task name"), { target: { value: "Edited second" } });
  clickButton("Save");

  expect(view.visibility).toHaveBeenLastCalledWith(false);
  expect(screen.queryByRole("dialog", { name: "Unsynced edit" })).toBeNull();
  expect(view.toast.mock.calls).toEqual([["Some task changes could not be saved.", "warning"]]);
});

it.each(["Entire series", "This day only"])("keeps only whole edits of a missing series on Plan with %s", scope => {
  storage.setAuth("tom");
  const view = mount([daily()]);
  clickButton("Details for Class");
  clickButton("Edit");
  view.replace([]);
  fireEvent.change(screen.getByLabelText("Task name"), { target: { value: "New class" } });
  clickButton("Save");
  clickButton(scope);
  expect(view.current()).toEqual([]);
  if (scope === "Entire series") {
    expect(storage.firstMissingEdit("tom")).toMatchObject({ title: "New class", type: "RECURRING", recurrence: { frequency: "DAILY" } });
    expect(view.toast.mock.calls).toEqual([["Some task changes could not be saved.", "warning"]]);
  } else {
    expect(storage.firstMissingEdit("tom")).toBeUndefined();
    expect(view.toast).toHaveBeenCalledWith("This task was deleted.", "info");
  }
});

it("keeps the plan editor open when storage cannot keep the missing edit", () => {
  storage.setAuth("tom");
  const view = mount([task("Report")]);
  clickButton("Details for Report");
  clickButton("Edit");
  view.replace([]);
  fireEvent.change(screen.getByLabelText("Task name"), { target: { value: "Edited report" } });
  const message = "This device's storage is full. This change could not be saved.";
  const write = limitStorage(0);
  try {
    expectStorageError(() => fireEvent.click(screen.getByRole("button", { name: "Save" })), message);
    expect(screen.getByLabelText("Task name")).toHaveValue("Edited report");
    expect(view.toast.mock.calls).toEqual([[message, "error"]]);
    expect(storage.firstMissingEdit("tom")).toBeUndefined();
    expect(view.visibility).toHaveBeenLastCalledWith(true);
    expect(view.current()).toEqual([]);
  } finally {
    write.mockRestore();
  }
});

it.each(["tick", "delete"])("reports a missing task without keeping an edit on %s", action => {
  storage.setAuth("tom");
  const view = mount([task("Report")]);
  if (action === "delete") {
    clickButton("Details for Report");
    clickButton("Delete");
    view.replace([]);
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Delete" }));
  } else {
    view.storeWithoutRender([]);
    fireEvent.click(screen.getByRole("checkbox", { name: "Report" }));
  }
  expect(view.toast).toHaveBeenCalledWith("This task was deleted.", "info");
  expect(storage.firstMissingEdit("tom")).toBeUndefined();
  expect(view.current()).toEqual([]);
});

it("deletes a one-time task from its editor", () => {
  const view = mount([task("Report"), task("Keep")]);
  clickButton("Details for Report");
  clickButton("Edit");
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Delete" }));
  fireEvent.click(within(screen.getByRole("dialog", { name: "Confirm" })).getByRole("button", { name: "Delete" }));
  expect(view.current().map(item => item.id)).toEqual(["Keep"]);
});

it("keeps the closing editor on top for the second click of a double click on Save", async () => {
  const view = mount([task("Report")]);
  clickButton("Details for Report");
  for (const title of ["First", "Second"]) {
    clickButton("Edit");
    fireEvent.change(screen.getByLabelText("Task name"), { target: { value: title } });
    const save = screen.getByRole("button", { name: "Save" });
    fireEvent.click(save);
    expect(save).toBeInTheDocument();
    expect(view.visibility).toHaveBeenLastCalledWith(false);
    const saved = view.current();
    fireEvent.click(save);
    expect(view.current()).toBe(saved);
    expect(saved.map(item => item.title)).toEqual([title]);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  }
  expect(view.toast).toHaveBeenCalledTimes(2);
});

it("shows each task's own values when another one is edited right after", async () => {
  const view = mount([task("First", { location: "Room 1" }), task("Second")]);
  for (const [name, location] of [["First", "Room 1"], ["Second", ""]]) {
    fireEvent.click(await screen.findByRole("button", { name: "Details for " + name }));
    clickButton("Edit");
    expect(screen.getByLabelText("Task name")).toHaveValue(name);
    expect(screen.getByLabelText(/Location/)).toHaveValue(location);
    clickButton("Save");
  }
  expect(view.current().map(item => [item.title, item.location])).toEqual([["First", "Room 1"], ["Second", ""]]);
});

it.each(["quick capture", "inline capture", "capture date", "move menu", "move date", "edit", "delete", "note", "clear"])(
  "waits for %s when a task becomes eligible for review", async surface => {
    const item = task("Read", { date: "2026-01-01", description: "A note" });
    const view = mount([item], true);
    const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
    click("Old unfinished (1)");
    if (surface === "quick capture") {
      fireEvent.change(screen.getByRole("textbox", { name: "Quick capture" }), { target: { value: "Typing" } });
    } else if (surface === "inline capture") click("Add to Up Next");
    else if (surface === "capture date") click("Pick a date");
    else if (surface === "clear") click("Clear all");
    else {
      click("Details for Read");
      if (surface === "move menu" || surface === "move date") {
        click("Move to");
        if (surface === "move date") fireEvent.click(screen.getByRole("menuitem", { name: "Pick a date" }));
      } else if (surface === "note") fireEvent.doubleClick(screen.getByText("A note"));
      else click(surface === "edit" ? "Edit" : "Delete");
    }
    view.replace([item, daily()]);
    expect(screen.queryByText("Which repeating tasks do you need to tick off?")).toBeNull();
    if (surface === "quick capture") fireEvent.change(screen.getByRole("textbox", { name: "Quick capture" }), { target: { value: "" } });
    else if (surface === "capture date") click("Pick a date");
    else if (surface === "edit" || surface === "clear" || surface === "delete" || surface === "move date") click("Cancel");
    else await userEvent.keyboard("{Escape}");
    expect(await screen.findByRole("switch", { name: "I need to tick this off: Class" })).toBeEnabled();
  });

it("waits for the scope question after ticking a repeating note checklist line", async () => {
  const item = daily({ trackCompletion: true, description: "- [ ] Bring ID" });
  const view = mount([item], true);
  clickButton("Details for Class");
  fireEvent.click(screen.getByRole("checkbox", { name: "Bring ID" }));
  const choose = screen.getByRole("button", { name: "This day only" });
  expect(screen.getByRole("button", { name: "Entire series" })).toBeVisible();
  view.replace([item, daily({ id: "rent", title: "Rent" })]);
  expect(screen.queryByText("Which repeating tasks do you need to tick off?")).toBeNull();
  fireEvent.click(choose);
  expect(await screen.findByRole("dialog", { name: "Which repeating tasks do you need to tick off?" })).toBeVisible();
  expect(screen.getByRole("switch", { name: "I need to tick this off: Rent" })).toBeEnabled();
});

it.each([["en", "May 4 · due May 6", "due today"], ["zh", "5月4日 · 5月6日截止", "今天截止"]])("shows planned and due dates in %s", async (lang, both, today) => {
  await i18n.changeLanguage(lang);
  mount([task("Dated", { deadline: "2026-05-06" }), task("Undated", { date: null, deadline: date })]);
  expect(screen.getByText(both)).toBeVisible();
  expect(screen.getByText(today)).toBeVisible();
});

it("refuses a move after the deadline and edits the latest task", () => {
  const initial = [task("Paper", { deadline: "2026-05-08" })];
  const view = mount(initial);
  chooseMove("Paper", "Next week");
  expect(view.current()).toBe(initial);
  const [message, , action] = view.toast.mock.calls.at(-1)!;
  expect(message).toBe("This is due on May 8. Change the deadline first.");
  expect(action?.actionLabel).toBe("Edit");
  view.storeWithoutRender([{ ...initial[0], title: "Changed" }]);
  act(() => { void action?.onAction(); });
  expect(screen.getByDisplayValue("Changed")).toBeVisible();
});

it("removes the planned day while keeping the deadline and stored horizon", () => {
  const view = mount([task("Paper", { horizon: "DIRECTION", deadline: date, startTime: "10:00", endTime: "11:00" })]);
  clickButton("Details for Paper");
  clickButton("Move to");
  for (const name of ["Anytime", "On the Horizon", "Long-Term Direction"]) expect(screen.queryByRole("menuitem", { name })).toBeNull();
  fireEvent.click(screen.getByRole("menuitem", { name: "No planned day" }));
  expect(view.current()[0]).toMatchObject({ date: null, endDate: "", startTime: "", endTime: "", deadline: date, horizon: "DIRECTION" });
  clickButton("Details for Paper");
  clickButton("Move to");
  expect(screen.queryByRole("menuitem", { name: "No planned day" })).toBeNull();
});

it("validates the last planned day and restores the earlier placement after clearing the deadline", () => {
  const view = mount([task("Paper", { horizon: "DIRECTION", deadline: date })]);
  clickButton("Details for Paper");
  clickButton("Edit");
  clickButton("Pick a date");
  fireEvent.change(screen.getByLabelText("End date"), { target: { value: "2026-05-05" } });
  expect(screen.getByText("The plan is after the deadline.")).toBeVisible();
  expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
  clickButton("No date");
  expect(screen.getByText("The deadline decides where this appears on Plan.")).toBeVisible();
  expect(screen.queryByRole("button", { name: "Long-Term Direction", pressed: true })).toBeNull();
  clickButton("Clear deadline");
  expect(screen.getByRole("button", { name: "Long-Term Direction" })).toHaveAttribute("aria-pressed", "true");
  clickButton("Save");
  expect(view.current()[0]).toMatchObject({ date: null, horizon: "DIRECTION", deadline: null });
});

it("refuses undo when a newly set deadline precedes the restored day", () => {
  const view = mount([task("Paper", { date: "2026-05-06" })]);
  chooseMove("Paper", "Today");
  const undo = view.toast.mock.calls.at(-1)?.[2];
  const latest = [{ ...view.current()[0], deadline: date }];
  view.storeWithoutRender(latest);
  act(() => { void undo?.onAction(); });
  expect(view.current()).toBe(latest);
  expect(view.toast).toHaveBeenLastCalledWith("This item was changed on another device. Your edit wasn't saved.", "info");
});

it("keeps an old item whose deadline changed during confirmation", () => {
  const old = task("Paper", { date: null, deadline: "2026-04-01" });
  const view = mount([old]);
  clickButton("Old unfinished (1)");
  clickButton("Clear all");
  view.storeWithoutRender([{ ...old, deadline: "2026-04-02" }]);
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Delete" }));
  expect(view.current()).toHaveLength(1);
});

it("shows the day once when a task is planned on its deadline", () => {
  mount([task("Same", { date: "2026-05-06", deadline: "2026-05-06" }), task("Now", { deadline: date })]);
  expect(screen.getByText("due May 6")).toBeVisible();
  expect(screen.getByText("due today")).toBeVisible();
});

it("moves an overdue task to its deadline but not past it, by menu and by a picked day", () => {
  const view = mount([task("Late", { date: "2026-05-01", deadline: "2026-05-03" }), task("Fits", { date: "2026-05-01", deadline: "2026-05-05" })]);
  chooseMove("Late", "Today");
  expect(view.current()[0].date).toBe("2026-05-01");
  expect(view.toast).toHaveBeenLastCalledWith("This is due on May 3. Change the deadline first.", "warning", expect.anything());
  chooseMove("Fits", "Tomorrow");
  expect(view.current()[1].date).toBe("2026-05-05");
  view.toast.mockClear();
  chooseMove("Fits", "Pick a date");
  fireEvent.change(within(screen.getByRole("dialog")).getByLabelText("Pick a date"), { target: { value: "2026-05-06" } });
  clickButton("Move");
  expect(view.current()[1].date).toBe("2026-05-05");
  expect(view.toast).toHaveBeenLastCalledWith("This is due on May 5. Change the deadline first.", "warning", expect.anything());
});

it("keeps an undated task's deadline when it gets a planned day", () => {
  const view = mount([task("Paper", { date: null, deadline: "2026-05-08" })]);
  chooseMove("Paper", "Tomorrow");
  expect(view.current()[0]).toMatchObject({ date: "2026-05-05", deadline: "2026-05-08" });
});

const goal = task("Goal", { date: null, horizon: "DIRECTION" });
const project = task("Project", { date: null, horizon: "HORIZON" });
const step = (title: string, day: string | null, fields: Partial<Task> = {}) => task(title, { date: day, parentId: "Project", ...fields });
const openDetails = (title: string) => fireEvent.click(screen.getByRole("button", { name: "Details for " + title }));
const openSection = (name: string) => fireEvent.click(screen.getByRole("button", { name: new RegExp("^" + name) }));
const lastToast = (view: ReturnType<typeof mount>) => view.toast.mock.calls.at(-1)?.[0];

it.each([["en", "On the Horizon (1)", "Next: Essay · in 9 days", "Details for Project", "Steps (2)"], ["zh", "近期计划 (1)", "下一步：Essay · 9天后", "Project的详情", "步骤（2）"]])("shows steps only under a farther parent, with its next one, in %s", async (lang, section, next, details, steps) => {
  await i18n.changeLanguage(lang);
  mountClosed([project, step("Essay", "2026-05-13"), step("Exam", "2026-06-01")]);
  fireEvent.click(screen.getByRole("button", { name: section }));
  expect(screen.getByText(next)).toBeVisible();
  expect(screen.queryByText("Essay")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: details }));
  expect(screen.getByRole("heading", { name: steps })).toBeVisible();
  expect(screen.getAllByRole("checkbox").map(box => box.getAttribute("aria-label"))).toEqual(["Project", "Essay", "Exam"]);
  expect(screen.queryByText(next)).toBeNull();
});

it("labels a step in a nearer section with its parent, but not under the parent", () => {
  mountClosed([project, step("Soon", "2026-05-06")]);
  expect(screen.getByText("Supports Project")).toBeVisible();
  openSection("On the Horizon");
  openDetails("Project");
  expect(screen.getAllByText("Soon")).toHaveLength(2);
  expect(screen.getAllByText("Supports Project")).toHaveLength(1);
});

it("keeps every parent open while a step deep in the chain is used", () => {
  const view = mountClosed([goal, { ...project, parentId: "Goal" }, step("Essay", "2026-07-01", { description: "Outline" }), step("Exam", "2026-07-02")]);
  openSection("Long-Term Direction");
  openDetails("Goal");
  openDetails("Project");
  openDetails("Essay");
  expect(screen.getByText("Outline")).toBeVisible();
  const box = screen.getByRole("checkbox", { name: "Essay" });
  box.focus();
  fireEvent.click(box);
  expect(view.current().find(item => item.id === "Essay")?.completedAt).toBeTruthy();
  expect(screen.queryByRole("checkbox", { name: "Essay" })).toBeNull();
  expect(screen.getByRole("checkbox", { name: "Exam" })).toHaveFocus();
  act(() => { void view.toast.mock.calls.at(-1)![2]?.onAction(); });
  expect(screen.getByText("Outline")).toBeVisible();
  openDetails("Essay");
  expect(screen.queryByText("Outline")).toBeNull();
  expect(screen.getByText("Exam")).toBeVisible();
});

it("adds a step from the empty line and says where it went", () => {
  const view = mountClosed([goal]);
  openSection("Long-Term Direction");
  expect(screen.getByText("No next step yet")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Add a step to Goal" }));
  const field = screen.getByRole("textbox", { name: "Add a step to Goal" });
  expect(field).toHaveFocus();
  fireEvent.change(field, { target: { value: "Ask about it" } });
  fireEvent.keyDown(field, { key: "Enter" });
  expect(view.current()[1]).toMatchObject({ title: "Ask about it", parentId: "Goal", date: null, horizon: "NEXT" });
  expect(lastToast(view)).toBe("Added to Up Next.");
  expect(field).toHaveValue("");
  expect(field).toHaveFocus();
  const capture = within(document.querySelector<HTMLElement>('[id^="step-open:"]')!);
  fireEvent.change(field, { target: { value: "Next year" } });
  fireEvent.click(capture.getByRole("button", { name: "Pick a date" }));
  fireEvent.change(capture.getByLabelText("Pick a date", { selector: "input" }), { target: { value: "2027-05-04" } });
  fireEvent.keyDown(field, { key: "Enter" });
  expect(view.current()[2]).toMatchObject({ parentId: "Goal", date: "2027-05-04" });
  expect(lastToast(view)).toBe("Added to Long-Term Direction · under Goal.");
  openDetails("Goal");
  expect(screen.getByText("Next: Next year · in 1 year")).toBeVisible();
});

it.each([["ticked", { completedAt: date }], ["repeating", { type: "RECURRING" as const, beginDate: date, recurrence: { frequency: "WEEKLY" as const, weekdays: [1] } }]])("keeps the text when the parent was just %s elsewhere", (_name, change) => {
  const view = mountClosed([project]);
  openSection("On the Horizon");
  openDetails("Project");
  const field = screen.getByRole("textbox", { name: "Add a step to Project" });
  fireEvent.change(field, { target: { value: "Draft" } });
  view.storeWithoutRender([{ ...project, ...change }]);
  fireEvent.keyDown(field, { key: "Enter" });
  expect(view.current()).toHaveLength(1);
  expect(lastToast(view)).toBe('"Project" can\'t take new steps any more. Your text is still here.');
  expect(field).toHaveValue("Draft");
});

it("offers unfinished step text on its own once the parent is gone", () => {
  const next = mountClosed([project]);
  openSection("On the Horizon");
  openDetails("Project");
  fireEvent.change(screen.getByRole("textbox", { name: "Add a step to Project" }), { target: { value: "Draft" } });
  next.replace([]);
  expect(screen.getByText('"Project" can\'t take new steps any more. You can add this on its own:')).toBeVisible();
  const field = screen.getByDisplayValue("Draft");
  fireEvent.keyDown(field, { key: "Enter" });
  expect(next.current()).toEqual([expect.objectContaining({ title: "Draft", date: null })]);
  expect(next.current()[0].parentId ?? null).toBeNull();
  expect(screen.queryByDisplayValue("Draft")).toBeNull();
});

it("does not open the repeating-tasks screen over unfinished step text", async () => {
  const undecided = task("Gym", { type: "RECURRING", date: undefined, beginDate: date, recurrence: { frequency: "WEEKLY", interval: 1, weekdays: [1], until: null } });
  const view = mountClosed([project], true);
  openSection("On the Horizon");
  openDetails("Project");
  const field = screen.getByRole("textbox", { name: "Add a step to Project" });
  fireEvent.change(field, { target: { value: "Draft" } });
  view.replace([project, undecided]);
  expect(screen.queryByRole("dialog")).toBeNull();
  fireEvent.change(field, { target: { value: "" } });
  expect(await screen.findByRole("dialog")).toBeVisible();
});

it("moves a step under its parent, says so, and undoes it", () => {
  const view = mount([project, step("Soon", "2026-05-06")]);
  openDetails("Soon");
  fireEvent.click(screen.getByRole("button", { name: "Move to" }));
  fireEvent.click(screen.getByRole("menuitem", { name: "Long-Term Direction" }));
  expect(lastToast(view)).toBe("Moved to Long-Term Direction · under Project.");
  expect(view.current()[1]).toMatchObject({ parentId: "Project", horizon: "DIRECTION", date: null });
  expect(screen.queryByText("Soon")).toBeNull();
  act(() => { void view.toast.mock.calls.at(-1)![2]?.onAction(); });
  expect(screen.getByText("Soon")).toBeVisible();
});

it("edits a step under its parent and says that steps stay when the parent is deleted", async () => {
  const view = mountClosed([project, step("Essay", "2026-06-01"), step("Exam", "2026-06-02")]);
  openSection("On the Horizon");
  openDetails("Project");
  openDetails("Essay");
  fireEvent.click(screen.getAllByRole("button", { name: "Edit" })[1]);
  fireEvent.change(await screen.findByLabelText("Task name"), { target: { value: "Long essay" } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  expect(view.current().find(item => item.id === "Essay")).toMatchObject({ title: "Long essay", parentId: "Project" });
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  fireEvent.click(screen.getAllByRole("button", { name: "Delete" })[0]);
  const dialog = await screen.findByRole("dialog");
  expect(within(dialog).getByText("If you delete only this item, its 2 steps are kept.")).toBeVisible();
  fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }));
  expect(view.current().map(item => item.id)).toEqual(expect.arrayContaining(["Essay", "Exam"]));
  await waitFor(() => expect(screen.getByRole("button", { name: "On the Horizon (2)" })).toBeVisible());
});

it("checks off a note line on a step without losing its parent", () => {
  const view = mountClosed([project, step("Essay", "2026-06-01", { description: "- [ ] Outline\n- [ ] Draft" })]);
  openSection("On the Horizon");
  openDetails("Project");
  openDetails("Essay");
  fireEvent.click(screen.getByRole("checkbox", { name: /Outline/ }));
  expect(view.current().find(item => item.id === "Essay")).toMatchObject({ description: "- [ ] Draft", parentId: "Project" });
});

it("keeps the text and the date of an unfinished step, separately for each parent", () => {
  const view = mountClosed([goal, project]);
  openSection("On the Horizon");
  openSection("Long-Term Direction");
  openDetails("Project");
  fireEvent.change(screen.getByRole("textbox", { name: "Add a step to Project" }), { target: { value: "Draft" } });
  fireEvent.click(screen.getAllByRole("button", { name: "Tomorrow" }).at(-1)!);
  openDetails("Goal");
  expect(screen.getByRole("textbox", { name: "Add a step to Goal" })).toHaveValue("");
  openDetails("Project");
  const field = screen.getByRole("textbox", { name: "Add a step to Project" });
  expect(field).toHaveValue("Draft");
  fireEvent.keyDown(field, { key: "Enter" });
  expect(view.current()[2]).toMatchObject({ title: "Draft", date: "2026-05-05", parentId: "Project" });
});

it("moves focus and the date along when the parent disappears while a step is typed", () => {
  const view = mountClosed([project]);
  openSection("On the Horizon");
  openDetails("Project");
  const step = screen.getByRole("textbox", { name: "Add a step to Project" });
  fireEvent.click(screen.getAllByRole("button", { name: "Tomorrow" }).at(-1)!);
  act(() => step.focus());
  fireEvent.change(step, { target: { value: "Draft" } });
  view.replace([{ ...project, completedAt: date }]);
  const field = screen.getByDisplayValue("Draft");
  expect(field).toHaveFocus();
  fireEvent.change(field, { target: { value: "" } });
  expect(field).toBeInTheDocument();
  expect(field).toHaveFocus();
  fireEvent.change(field, { target: { value: "Reworded" } });
  fireEvent.keyDown(field, { key: "Enter" });
  expect(view.current()[1]).toMatchObject({ title: "Reworded", date: "2026-05-05" });
  expect(field).not.toBeInTheDocument();
  expect(screen.getByRole("textbox", { name: "Quick capture" })).toHaveFocus();
});

it.each([["the next step", ["Essay", "Exam"], "check"], ["the parent", ["Essay"], "details"]])("focuses %s after a step is deleted or ticked", async (_name, titles, target) => {
  const steps = titles.map(title => step(title, "2026-06-01"));
  for (const action of ["delete", "tick"]) {
    const view = mountClosed([project, ...steps]);
    openSection("On the Horizon");
    openDetails("Project");
    if (action === "delete") {
      openDetails("Essay");
      fireEvent.click(screen.getAllByRole("button", { name: "Delete" })[1]);
      fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Delete" }));
    } else {
      act(() => screen.getByRole("checkbox", { name: "Essay" }).focus());
      fireEvent.click(screen.getByRole("checkbox", { name: "Essay" }));
    }
    const expected = target === "check" ? screen.getByRole("checkbox", { name: "Exam", hidden: true }) : screen.getByRole("button", { name: "Details for Project", hidden: true });
    await waitFor(() => expect(expected).toHaveFocus());
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(expected).toHaveFocus();
    expect(screen.getByRole("button", { name: "Details for Project", hidden: true })).toHaveAttribute("aria-expanded", "true");
    view.unmount();
    localStorage.clear();
  }
});

it("moves focus on after an undated long-term step is marked as achieved", () => {
  mountClosed([goal, step("Dream", null, { parentId: "Goal", horizon: "DIRECTION" })]);
  openSection("Long-Term Direction");
  openDetails("Goal");
  openDetails("Dream");
  const achieve = screen.getAllByRole("button", { name: "Mark as achieved" })[1];
  act(() => achieve.focus());
  fireEvent.click(achieve);
  expect(screen.getByRole("button", { name: "Details for Goal" })).toHaveFocus();
});

it("keeps the parent open when the opened step is moved here or removed on another device", () => {
  const view = mountClosed([project, step("Essay", "2026-06-01"), step("Exam", "2026-06-02")]);
  openSection("On the Horizon");
  openDetails("Project");
  openDetails("Essay");
  fireEvent.click(screen.getAllByRole("button", { name: "Move to" })[1]);
  fireEvent.click(screen.getByRole("menuitem", { name: "Long-Term Direction" }));
  expect(screen.getByRole("button", { name: "Details for Project" })).toHaveAttribute("aria-expanded", "true");
  openDetails("Exam");
  view.replace(view.current().filter(item => item.id !== "Exam"));
  expect(screen.getByRole("button", { name: "Details for Project" })).toHaveAttribute("aria-expanded", "true");
  expect(screen.getByText("Essay")).toBeVisible();
});

it("opens one copy of a step and its own note on a double click", () => {
  vi.spyOn(window, "matchMedia").mockImplementation(query => ({ matches: query.includes("hover"), media: query, addEventListener: vi.fn(), removeEventListener: vi.fn(), addListener: vi.fn(), removeListener: vi.fn(), dispatchEvent: vi.fn(), onchange: null }) as unknown as MediaQueryList);
  const view = mountClosed([{ ...project, description: "Parent note" }, step("Soon", "2026-05-06", { description: "Step note" })]);
  openSection("On the Horizon");
  openDetails("Project");
  const copies = () => screen.getAllByRole("button", { name: "Details for Soon" });
  fireEvent.click(copies()[1]);
  expect(copies().map(button => button.getAttribute("aria-expanded"))).toEqual(["false", "true"]);
  fireEvent.doubleClick(screen.getByText("Step note"));
  const editor = screen.getByDisplayValue("Step note");
  fireEvent.change(editor, { target: { value: "New note" } });
  fireEvent.keyDown(editor, { key: "Enter", ctrlKey: true });
  expect(view.current().map(item => item.description)).toEqual(expect.arrayContaining(["Parent note", "New note"]));
});

it("lists an appointment under its parent without a checkbox or a move", () => {
  mountClosed([project, step("Interview", "2026-06-01", { trackCompletion: false })]);
  openSection("On the Horizon");
  expect(screen.getByText("Next: Interview · in 4 weeks")).toBeVisible();
  openDetails("Project");
  openDetails("Interview");
  expect(screen.queryByRole("checkbox", { name: "Interview" })).toBeNull();
  expect(screen.getAllByRole("button", { name: "Move to" })).toHaveLength(1);
  expect(screen.queryByRole("textbox", { name: "Add a step to Interview" })).toBeNull();
});

it.each([["en", "2026-05-01", "Next: Essay · overdue"], ["en", date, "Next: Essay · today"], ["en", null, "Next: Essay"], ["zh", "2026-05-01", "下一步：Essay · 已逾期"], ["zh", date, "下一步：Essay · 今天"]])("words the next step in %s for %s", async (lang, day, text) => {
  await i18n.changeLanguage(lang);
  mountClosed([project, step("Essay", day)]);
  fireEvent.click(document.getElementById("heading-horizon")!);
  expect(screen.getByText(text)).toBeVisible();
});

it("gives steps their own rows while the parent is ticked, and takes them back on Undo", () => {
  const view = mountClosed([project, step("Essay", "2026-06-01")]);
  openSection("On the Horizon");
  fireEvent.click(screen.getByRole("checkbox", { name: "Project" }));
  expect(screen.getByText("Essay")).toBeVisible();
  expect(screen.queryByText("Supports Project")).toBeNull();
  act(() => { void view.toast.mock.calls.at(-1)![2]?.onAction(); });
  expect(screen.queryByText("Essay")).toBeNull();
});

it("links a task from its editor", async () => {
  const view = mount([project, task("Essay")]);
  openDetails("Essay");
  fireEvent.click(screen.getByRole("button", { name: "Edit" }));
  fireEvent.click(await screen.findByRole("button", { name: "More" }));
  fireEvent.mouseDown(await screen.findByRole("combobox", { name: "Supports (optional)" }));
  fireEvent.click(await screen.findByRole("option", { name: "Project" }));
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  expect(view.current().find(item => item.id === "Essay")?.parentId).toBe("Project");
});

it("reopens the parent with its text when an item above it disappears while a step is typed", async () => {
  const view = mountClosed([goal, { ...project, parentId: "Goal" }]);
  openSection("Long-Term Direction");
  openDetails("Goal");
  openDetails("Project");
  const field = screen.getByRole("textbox", { name: "Add a step to Project" });
  act(() => field.focus());
  fireEvent.change(field, { target: { value: "Draft" } });
  view.replace([{ ...project, parentId: "Goal" }]);
  await waitFor(() => expect(screen.getByRole("textbox", { name: "Add a step to Project" })).toHaveFocus());
  expect(screen.getByRole("textbox", { name: "Add a step to Project" })).toHaveValue("Draft");
  expect(screen.getByRole("button", { name: "On the Horizon (1)" })).toHaveAttribute("aria-expanded", "true");
});

it("keeps the separate field while its own date buttons are used, and drops it when left empty", () => {
  const view = mountClosed([project]);
  openSection("On the Horizon");
  openDetails("Project");
  const step = screen.getByRole("textbox", { name: "Add a step to Project" });
  act(() => step.focus());
  fireEvent.change(step, { target: { value: "Draft" } });
  view.replace([]);
  const field = screen.getByDisplayValue("Draft");
  fireEvent.change(field, { target: { value: "" } });
  const tomorrow = screen.getAllByRole("button", { name: "Tomorrow" })[1];
  fireEvent.blur(field, { relatedTarget: tomorrow });
  expect(field).toBeInTheDocument();
  fireEvent.click(tomorrow);
  expect(field).toBeInTheDocument();
  fireEvent.blur(tomorrow, { relatedTarget: null });
  expect(field).toBeInTheDocument();
  fireEvent.click(screen.getByRole("heading", { name: "Plan" }));
  expect(field).not.toBeInTheDocument();
});

it("returns to the Delete button on Cancel, also after a slow syllabus delete was cancelled", async () => {
  let finish!: () => void;
  vi.spyOn(storage, "deleteSyllabusBatch").mockReturnValueOnce(new Promise<void>(resolve => { finish = resolve; }));
  mount([task("A", { syllabusImportBatchId: "batch" }), task("B"), task("C")]);
  openDetails("A");
  fireEvent.click(screen.getByRole("button", { name: "Delete" }));
  fireEvent.click(await screen.findByRole("button", { name: /syllabus/ }));
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cancel" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  await act(async () => finish());
  openDetails("C");
  const remove = screen.getByRole("button", { name: "Delete" });
  act(() => remove.focus());
  fireEvent.click(remove);
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Cancel" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(remove).toHaveFocus();
});

it.each([["another row", () => openDetails("Goal")], ["the parent itself", () => openDetails("Project")], ["its section", () => openSection("On the Horizon")]])("lets the user close a step field that still has focus by using %s", async (_name, close) => {
  mountClosed([goal, project]);
  openSection("Long-Term Direction");
  openSection("On the Horizon");
  openDetails("Project");
  const field = screen.getByRole("textbox", { name: "Add a step to Project" });
  act(() => field.focus());
  fireEvent.change(field, { target: { value: "Draft" } });
  close();
  await act(async () => {});
  expect(screen.queryByRole("textbox", { name: "Add a step to Project" })).toBeNull();
});

it("leaves the sections as they are when an item above an empty step field disappears", async () => {
  const view = mountClosed([goal, { ...project, parentId: "Goal" }]);
  openSection("Long-Term Direction");
  openDetails("Goal");
  openDetails("Project");
  act(() => screen.getByRole("textbox", { name: "Add a step to Project" }).focus());
  view.replace([{ ...project, parentId: "Goal" }]);
  await act(async () => {});
  expect(screen.getByRole("button", { name: "On the Horizon (1)" })).toHaveAttribute("aria-expanded", "false");
});

it("uses local starts for next and restores the stored zone on move Undo", async () => {
  const { refreshTimeZone } = await import("../src/app/timeZones");
  const spy = vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions")
    .mockReturnValue({ ...Intl.DateTimeFormat().resolvedOptions(), timeZone: "America/Toronto" });
  refreshTimeZone();
  try {
    vi.setSystemTime(new Date(date + "T00:10"));
    const fields = { date: "2026-05-03", startTime: "22:00", timeZone: "America/Vancouver" };
    const view = mount([task("A", fields), task("Flight", { ...fields, trackCompletion: false })]);
    expect(screen.getByText(/next .*1:00.*Flight/)).toBeVisible();
    chooseMove("A", "Tomorrow");
    expect(view.current()[0]).toMatchObject({ date: "2026-05-05", startTime: "01:00", timeZone: "America/Toronto" });
    act(() => { void view.toast.mock.calls.at(-1)?.[2]?.onAction(); });
    expect(view.current()[0]).toMatchObject(fields);
  } finally {
    spy.mockRestore();
    refreshTimeZone();
  }
});

it("saves a quick capture without a time zone", () => {
  const view = mount([]);
  const field = screen.getByRole("textbox", { name: "Quick capture" });
  fireEvent.change(field, { target: { value: "Call" } });
  fireEvent.keyDown(field, { key: "Enter" });
  expect(view.current()[0]).toMatchObject({ title: "Call", timeZone: null });
});

it("opens the date picker on the day a travelled task has here", async () => {
  const { refreshTimeZone } = await import("../src/app/timeZones");
  const spy = vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions")
    .mockReturnValue({ ...Intl.DateTimeFormat().resolvedOptions(), timeZone: "America/Toronto" });
  refreshTimeZone();
  try {
    vi.setSystemTime(new Date(date + "T00:10"));
    mount([task("A", { date: "2026-05-03", startTime: "22:00", timeZone: "America/Vancouver" })]);
    chooseMove("A", "Pick a date");
    expect(within(screen.getByRole("dialog")).getByLabelText("Pick a date")).toHaveValue("2026-05-04");
  } finally {
    spy.mockRestore();
    refreshTimeZone();
  }
});

it.each(["skip","edit","tick"])("uses yesterday's key for today's %s and shows the next open row", async action => {
  const { refreshTimeZone } = await import("../src/app/timeZones");
  const spy = vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions")
    .mockReturnValue({ ...Intl.DateTimeFormat().resolvedOptions(), timeZone: "America/Toronto" });
  refreshTimeZone();
  try {
    const original = "2026-05-03";
    const view = mount([daily({ beginDate: original, timeZone: "America/Vancouver", timeMode: "follow", startTime: "22:00",
      occurrenceOverrides: { [date]: { title: "Second", startTime: "09:00" } } })]);
    const override = () => view.current()[0].occurrenceOverrides?.[original];
    clickButton("Details for Class");
    if (action === "edit") {
      clickButton("Edit");
      expect(screen.getByDisplayValue("22:00")).toBeVisible();
      fireEvent.change(screen.getByLabelText("Task name"), { target: { value: "Guest" } });
      clickButton("Save");
      clickButton("This day only");
      expect(override()).toEqual({ title: "Guest" });
      return;
    }
    if (action === "skip") {
      clickButton("Skip this one");
      expect(override()?.deleted).toBe(true);
      expect(view.toast.mock.lastCall?.[0]).toBe("Skipped for today.");
    } else {
      fireEvent.click(screen.getByRole("checkbox", { name: "Class" }));
      expect(override()?.completedAt).toBeTruthy();
    }
    expect(screen.getByText("Second")).toBeVisible();
    act(() => { void view.toast.mock.lastCall?.[2]?.onAction(); });
    expect(screen.getByText("Class")).toBeVisible();
  } finally { spy.mockRestore(); refreshTimeZone(); }
});

it("labels notes and checklists by shown day but stores both on the original day", async () => {
  const { refreshTimeZone } = await import("../src/app/timeZones");
  const spy = vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions")
    .mockReturnValue({ ...Intl.DateTimeFormat().resolvedOptions(), timeZone: "America/Toronto" });
  refreshTimeZone();
  try {
    const view = mount([daily({ timeZone: "America/Vancouver", timeMode: "follow", startTime: "22:00", description: "Draft" })]);
    clickButton("Details for Class");
    fireEvent.doubleClick(screen.getByText("Draft"));
    const field = screen.getByRole("textbox", { name: "Note" });
    fireEvent.change(field, { target: { value: "- [ ] Pack\nBring ID" } });
    fireEvent.keyDown(field, { key: "Enter", ctrlKey: true });
    expect(screen.getByText("Editing occurrence on " + date)).toBeVisible();
    clickButton("This day only");
    fireEvent.click(await screen.findByRole("checkbox", { name: "Pack" }));
    expect(screen.getByText("Editing occurrence on " + date)).toBeVisible();
    clickButton("This day only");
    expect(view.current()[0].occurrenceOverrides).toEqual({ "2026-05-03": { description: "Bring ID" } });
  } finally { spy.mockRestore(); refreshTimeZone(); }
});

it("lists an overnight repetition once with its local end", async () => {
  const { refreshTimeZone } = await import("../src/app/timeZones");
  const spy = vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions")
    .mockReturnValue({ ...Intl.DateTimeFormat().resolvedOptions(), timeZone: "America/Toronto" });
  refreshTimeZone();
  try {
    mount([daily({ timeZone: "America/Vancouver", timeMode: "follow", startTime: "20:00", endTime: "22:00" })]);
    expect(screen.getByText("11:00 PM – 1:00 AM")).toBeVisible();
  } finally { spy.mockRestore(); refreshTimeZone(); }
});

it("still opens a finished day whose repeat rule has changed", () => {
  const view = mount([daily({ recurrence: { frequency: "DAILY", until: "2026-05-01" }, occurrenceOverrides: { [date]: { title: "Guest", completedAt: new Date().toISOString() } } })]);
  fireEvent.click(screen.getByRole("button", { name: /^Done today/ }));
  clickButton("Details for Guest");
  clickButton("Edit");
  expect(screen.getByLabelText("Task name")).toHaveValue("Guest");
  fireEvent.change(screen.getByLabelText("Task name"), { target: { value: "Class" } });
  clickButton("Save");
  clickButton("This day only");
  expect(view.current()[0].occurrenceOverrides?.[date]).toMatchObject({ title: "Class", completedAt: expect.any(String) });
});

it.each(["other", "changed", "finished", "deleted"])("checks the latest Plan list on unmount after a remote edit (%s)", reason => {
  const item = task("A", { description: "Old" });
  const view = mount([item]);
  fireEvent.click(screen.getByRole("button", { name: "Details for A" }));
  fireEvent.doubleClick(screen.getByText("Old"));
  fireEvent.change(screen.getByRole("textbox", { name: "Note" }), { target: { value: "Draft" } });
  const live = reason === "other" ? [item, task("B")] : reason === "deleted" ? [] :
    [reason === "finished" ? { ...item, completedAt: date } : { ...item, title: "Remote", updatedAt: new Date().toISOString() }];
  view.storeWithoutRender(live);
  view.unmount();
  if (reason === "changed") {
    expect(view.current()).toEqual([expect.objectContaining({ title: "Remote", description: "Draft" })]);
    return expect(view.toast.mock.calls).toEqual([["Task updated"]]);
  }
  if (reason === "other") {
    expect(view.current()).toEqual([expect.objectContaining({ description: "Draft" }), live[1]]);
    expect(view.toast).toHaveBeenCalledWith("Task updated");
  } else {
    expect(view.current()).toBe(live);
    expect(view.toast.mock.lastCall?.[2]).toMatchObject({ actionLabel: "Copy my text", copyFallbackText: "Draft" });
  }
});

it("updates picture progress immediately on tick and Undo while overdue stays visible", () => {
  const view = mount([task("Late", { date: "2026-05-03" })]);
  expect(screen.queryByText(/done today/i)).toBeNull();
  view.replace([...view.current(), task("Now")]);
  const water = document.querySelector<HTMLElement>(".plan-water")!;
  const low = water.style.transform;
  expect(screen.getByText("0 of 1 done today")).toBeVisible();
  fireEvent.click(screen.getByRole("checkbox", { name: "Now" }));
  expect(screen.getByText("All done for today!")).toBeVisible();
  expect(screen.getByText("Late")).toBeVisible();
  expect(water.style.transform).not.toBe(low);
  act(() => { void view.toast.mock.calls[0][2]?.onAction(); });
  expect(screen.getByText("0 of 1 done today")).toBeVisible();
  expect(water.style.transform).toBe(low);
});

it("commits composition on round Add, submits a chosen day once and ignores delayed composition events", async () => {
  const view = mount([]);
  const user = userEvent.setup();
  const field = screen.getByRole("textbox", { name: "Quick capture" });
  const button = screen.getByRole("button", { name: "Add a task" });
  await user.click(button);
  expect(field).toHaveFocus();
  expect(view.current()).toEqual([]);
  clickButton("Tomorrow");
  field.focus();
  fireEvent.compositionStart(field);
  fireEvent.change(field, { target: { value: "开" } });
  fireEvent.keyDown(field, { key: "Enter", isComposing: true });
  expect(view.current()).toEqual([]);
  field.addEventListener("blur", () => {
    fireEvent.change(field, { target: { value: "开会" } });
  }, { once: true });
  await user.click(button);
  expect(view.current()).toMatchObject([{ title: "开会", date: "2026-05-05" }]);
  expect(field).toHaveFocus();
  expect(field).toHaveValue("");
  fireEvent.compositionEnd(field, { data: "会" });
  fireEvent.change(field, { target: { value: "开会" } });
  expect(field).toHaveValue("");
  expect(screen.queryByRole("button", { name: "Add" })).toBeNull();
  await user.dblClick(button);
  expect(view.current()).toMatchObject([{ title: "开会", date: "2026-05-05" }]);
  expect(field).toHaveFocus();
  expect(field).toHaveValue("");
  await user.type(field, "New task");
  expect(field).toHaveValue("New task");
});

it.each([true, false])("accepts the same title in one piece after an Add that ended a composition, ended by the blur: %s", async byBlur => {
  const view = mount([]);
  const field = screen.getByRole("textbox", { name: "Quick capture" });
  fireEvent.compositionStart(field);
  fireEvent.change(field, { target: { value: "Milk" } });
  if (byBlur) field.addEventListener("blur", () => fireEvent.compositionEnd(field, { data: "Milk" }), { once: true });
  field.focus();
  clickButton("Add a task");
  expect(view.current()).toMatchObject([{ title: "Milk" }]);
  if (!byBlur) await new Promise(resolve => setTimeout(resolve, 600));
  fireEvent.change(field, { target: { value: "Milk" } });
  expect(field).toHaveValue("Milk");
});

it("focuses the top textbox from its padded edge and keeps it first in the tab order", async () => {
  mount([]);
  const user = userEvent.setup();
  const capture = document.getElementById("plan-capture")!;
  const field = within(capture).getByRole("textbox");
  const button = within(capture).getByRole("button", { name: "Add a task" });
  await user.tab();
  expect(field).toHaveFocus();
  await user.tab();
  expect(button).toHaveFocus();
  await user.click(capture.firstElementChild!);
  expect(field).toHaveFocus();
});

it("keeps the capture focus ring inside the field", () => {
  mount([]);
  const field = document.getElementById("plan-capture")!.firstElementChild!;
  const rules = [...document.styleSheets].flatMap(sheet => [...sheet.cssRules]);
  const ring = rules.find((rule): rule is CSSStyleRule => rule instanceof CSSStyleRule &&
    rule.selectorText.endsWith(":focus-within") && field.matches(rule.selectorText.replace(/:focus-within$/, "")));
  expect(parseFloat(ring?.style.getPropertyValue("outline-offset") ?? "")).toBeLessThan(0);
});

it("leaves 12px before the top day chips", () => {
  mount([]);
  const group = within(document.getElementById("plan-capture")!).getByRole("group");
  expect(getComputedStyle(group).marginTop).toBe("12px");
});

it("groups the flag with the date on a dated step and directly follows the title on an undated step", () => {
  setScreenWidth(390);
  mount([project, step("Dated step", "2026-06-01", { emergency: 1 }), step("Undated step", null, { emergency: 2, horizon: "HORIZON" })]);
  clickButton("Details for Project");
  const dated = screen.getByRole("img", { name: "Priority: Urgent" });
  expect(dated.nextElementSibling?.textContent).toMatch(/Jun/);
  expect(getComputedStyle(dated.parentElement!).flexDirection).toBe("row");
  const undated = screen.getByRole("img", { name: "Priority: High" });
  expect(undated.closest(".MuiPaper-root")).toHaveTextContent("Undated step");
  expect(undated.parentElement?.previousElementSibling).toHaveTextContent("Undated step");
  expect(undated.nextElementSibling).toBeNull();
});

it("aligns the undated Long-Term title with its preview and details", () => {
  mount([goal, task("Regular row")]);
  const row = screen.getByText("Goal").closest<HTMLElement>(".MuiPaper-root")!;
  const bullet = row.querySelector<HTMLElement>('[aria-hidden="true"]')!;
  const box = screen.getByRole("checkbox", { name: "Regular row" }).closest(".MuiCheckbox-root")!;
  expect(getComputedStyle(bullet).marginLeft).toBe(getComputedStyle(box).marginLeft);
  expect(getComputedStyle(bullet).width).toBe(getComputedStyle(box).width);
  const preview = within(row).getByText("No next step yet");
  expect(getComputedStyle(preview.parentElement!).paddingLeft).toBe("40px");
  const details = within(row).getByRole("button", { name: "Details for Goal" });
  clickButton("Details for Goal");
  expect(getComputedStyle(document.getElementById(details.getAttribute("aria-controls")!)!).paddingLeft).toBe("40px");
});

it("keeps the checkbox focus ring inside its 44px target", () => {
  mount([task("Regular row")]);
  const box = screen.getByRole("checkbox", { name: "Regular row" }).closest(".MuiCheckbox-root")!;
  const rules = [...document.styleSheets].flatMap(sheet => [...sheet.cssRules]);
  const ring = rules.find((rule): rule is CSSStyleRule => rule instanceof CSSStyleRule &&
    rule.selectorText.endsWith(".Mui-focusVisible") && box.matches(rule.selectorText.replace(/\.Mui-focusVisible$/, "")) &&
    Boolean(rule.style.getPropertyValue("outline")));
  expect(getComputedStyle(box).width).toBe("44px");
  expect(parseFloat(ring?.style.getPropertyValue("outline-offset") ?? "")).toBeLessThan(0);
});

it("lets the fixed section headings wrap at spaces and keeps user titles breakable", () => {
  mount([task("a".repeat(150))]);
  for (const title of ["Up Next", "On the Horizon (0)", "Long-Term Direction (0)"]) {
    const button = screen.getByRole("button", { name: title });
    for (let element: HTMLElement | null = button; element; element = element.parentElement) {
      expect(getComputedStyle(element).overflowWrap).not.toBe("anywhere");
    }
    expect(getComputedStyle(button).marginLeft).toBe("-4px");
    expect(getComputedStyle(button).maxWidth).toBe("calc(100% + 4px)");
    expect(getComputedStyle(button).whiteSpace).not.toBe("nowrap");
  }
  expect(getComputedStyle(screen.getByText("a".repeat(150)).parentElement!).overflowWrap).toBe("anywhere");
});

it("names only the two urgent open flags and keeps native checkboxes", () => {
  mount([1, 2, 3, 4, 5].flatMap(emergency => [task("Open"+emergency, { emergency }), task("Done"+emergency, { emergency, completedAt: date+"T09:00" })]));
  clickButton("Done today (5)");
  for (const box of screen.getAllByRole("checkbox")) {
    expect(box).toBeInstanceOf(HTMLInputElement);
    const name = box.getAttribute("aria-label")!;
    const row = within(box.closest<HTMLElement>(".MuiPaper-root")!);
    const flag = row.queryByRole("img");
    if (name === "Open1" || name === "Open2") expect(flag).toHaveAccessibleName(name === "Open1" ? "Priority: Urgent" : "Priority: High");
    else expect(flag).toBeNull();
    expect(box).toHaveAccessibleName(name);
  }
  expect(screen.getAllByRole("checkbox")).toHaveLength(10);
});

it.each([null, "{", "null"])("migrates only boolean v1 folds with v2 %s and persists all seven", v2 => {
  const legacy = '{"next":false,"scheduled":true,"overdue":false,"old":true,"done":"yes","horizon":false,"direction":false}';
  localStorage.setItem("tasktide_plan_open_v1", legacy);
  if (v2) localStorage.setItem("tasktide_plan_open_v2", v2);
  const view = mount([]);
  expect(document.getElementById("heading-direction")).toHaveAttribute("aria-expanded", "true");
  clickButton("On the Horizon (0)");
  expect(JSON.parse(localStorage.getItem("tasktide_plan_open_v2")!)).toEqual({
    next: false, scheduled: true, overdue: false, old: true, done: false, horizon: false, direction: true,
  });
  expect(localStorage.getItem("tasktide_plan_open_v1")).toBe(legacy);
  view.unmount();
  mount([]);
  expect(document.getElementById("heading-horizon")).toHaveAttribute("aria-expanded", "false");
});

it("can toggle open defaults with blocked storage", () => {
  const blocked = () => { throw new Error("blocked"); };
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(blocked);
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(blocked);
  mount([]);
  clickButton("Long-Term Direction (0)");
  expect(document.getElementById("heading-direction")).toHaveAttribute("aria-expanded", "false");
});

it("keeps the Plan reading order across the 1200px grid breakpoint", () => {
  mount([]);
  const elements = [screen.getByRole("heading", { level: 1 }), screen.getByRole("textbox"), screen.getByRole("button", { name: "Tomorrow" }),
    ...["ai-changes", "heading-next", "heading-horizon", "heading-direction"].map(id => document.getElementById(id)!)];
  for (const [i, element] of elements.slice(1).entries()) expect(elements[i].compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  const grid = document.querySelector<HTMLElement>(".plan-columns")!;
  const rules = Array.from(document.styleSheets).flatMap(sheet => Array.from(sheet.cssRules));
  const gridRules = rules.filter(rule => Array.from(grid.classList).some(name => rule.cssText.includes(name)))
    .map(rule => rule.cssText.replace(/\s/g, ""));
  expect(gridRules.some(rule => rule.includes("min-width:0px") && rule.includes("grid-template-columns:minmax(0,1fr)"))).toBe(true);
  expect(gridRules.some(rule => rule.includes("min-width:1200px") && rule.includes("grid-template-columns:repeat(2,minmax(0,1fr))"))).toBe(true);
});

it.each([null, "{"])("opens both panels with v1 %s and no v2", legacy => {
  if (legacy) localStorage.setItem("tasktide_plan_open_v1", legacy);
  mount([project, goal]);
  expect(screen.getByText("Project")).toBeVisible();
  expect(screen.getByText("Goal")).toBeVisible();
  expect(localStorage.getItem("tasktide_plan_open_v2")).toBeNull();
});

it("counts a repeating row and counts Anytime only once finished", () => {
  mount([daily(), task("Any", { date: null }), lecture("Talk")]);
  expect(screen.getByText("0 of 1 done today")).toBeVisible();
  fireEvent.click(screen.getByRole("checkbox", { name: "Any" }));
  expect(screen.getByText("1 of 2 done today")).toBeVisible();
  fireEvent.click(screen.getByRole("checkbox", { name: "Class" }));
  expect(screen.getByText("All done for today!")).toBeVisible();
});

it("opens explanations in read-only finished Plan notes", () => {
  mount([task("Read", { description: "- [ ] Learn\n> Why", completedAt: date + "T10:00" })]);
  clickButton("Done today (1)");
  clickButton("Details for Read");
  expect(screen.getByRole("checkbox", { name: "Learn" })).toBeDisabled();
  clickButton("Explanation");
  fireEvent.doubleClick(screen.getByText("Why"));
  expect(screen.queryByRole("textbox", { name: "Note" })).toBeNull();
});

it("shows short cleanup dates and includes the year only when it differs", () => {
  mount([task("Old", { cleanupAfter: "2026-05-18" }), task("Later", { cleanupAfter: "2027-01-04" })]);
  for (const date of ["May 18", "Jan 4, 2027"]) {
    const warning = screen.getByText((_, element) => element?.textContent === "Deleted after " + date);
    expect(warning).toBeVisible();
    expect(within(warning).getByText(date)).toHaveStyle({ whiteSpace: "nowrap" });
  }
});

it("announces approaching cleanup while folded and shows only server dates", () => {
  const view = mount([task("Old", { date: "2026-01-01", cleanupAfter: "2026-05-18" }),
    task("Later", { date: "2026-01-02", cleanupAfter: "2026-05-19" })]);
  fireEvent.click(screen.getByRole("button", { name: /Old unfinished.*1 will be deleted soon/ }));
  expect(screen.getByText((_, element) => element?.textContent === "Deleted after May 18")).toBeVisible();
  view.replace([task("Old", { date: "2026-01-01", cleanupDisabled: true })]);
  expect(screen.queryByText(/Deleted after|90 days|deleted soon/)).toBeNull();
});
