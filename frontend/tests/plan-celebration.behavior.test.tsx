import { act, fireEvent, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Task } from "../src/types";
import type { ShowToast } from "../src/app/toast";
import { PlanPage } from "../src/pages/PlanPage";
import i18n from "../src/i18n";
import { setReducedMotion } from "./setup";
import { renderWithProviders } from "./test-utils";

const date = "2026-05-04";
const task = (id: string, fields: Partial<Task> = {}): Task => ({ id, title: id, date, type: "ONCE", createdAt: date, updatedAt: date, ...fields });
const check = (name: string) => screen.getByRole("checkbox", { name });
const button = (name: string) => screen.getByRole("button", { name });
const advance = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });

function mount(...initial: Task[]) {
  const toast = vi.fn<ShowToast>();
  let current = initial;
  let render: (tasks: Task[]) => void;
  const save = vi.fn((next: Task[]) => render(current = next));
  function Harness() {
    const [tasks, setTasks] = useState(initial);
    render = setTasks;
    return <PlanPage tasks={tasks} getTasks={() => current} setTasks={save} showToast={toast}/>;
  }
  return { ...renderWithProviders(<Harness/>), toast, save, current: () => current,
    replace: (next: Task[], refresh = true) => act(() => { current = next; if (refresh) render(next); }),
    undo: (index = 0) => act(() => { void toast.mock.calls[index][2]!.onAction(); }) };
}

beforeEach(async () => {
  localStorage.clear();
  await i18n.changeLanguage("en");
  vi.useFakeTimers();
  vi.setSystemTime(new Date(date + "T12:00"));
  setReducedMotion(false);
});
afterEach(() => { act(() => setReducedMotion(true)); vi.useRealTimers(); });

it("saves each tick immediately and moves all three 900 ms after the last tick", () => {
  const view = mount(task("A"), task("B"), task("C"));
  const boxes = screen.getAllByRole("checkbox");
  boxes.forEach((box, index) => {
    if (index) advance(800);
    fireEvent.click(box);
    expect(view.save).toHaveBeenCalledTimes(index + 1);
    expect(view.current()[index].completedAt).toBe(new Date().toISOString());
    expect(box).toBeChecked();
    expect(screen.getByText(index === 2 ? "All done for today!" : (index + 1) + " of 3 done today")).toBeVisible();
  });
  advance(899);
  expect(screen.getAllByRole("checkbox")).toEqual(boxes);
  expect(screen.queryByText(/Done today \(/)).toBeNull();
  advance(1);
  expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
  expect(button("Done today (3)")).toBeVisible();
  expect(view.save).toHaveBeenCalledTimes(3);
});

it("ignores the second click of a double-click, allows a new tick and supports Undo on either side of the move", () => {
  const view = mount(task("A"));
  const box = check("A");
  fireEvent.click(box, { detail: 1 });
  fireEvent.click(box, { detail: 2 });
  expect(box).toBeChecked();
  expect(view.save).toHaveBeenCalledTimes(1);
  expect(fireEvent.keyDown(box, { key: " ", repeat: true })).toBe(false);
  fireEvent.click(box, { detail: 1 });
  expect(box).not.toBeChecked();
  expect(view.current()[0].completedAt).toBeNull();
  fireEvent.click(box);
  view.undo(1);
  expect(box).not.toBeChecked();
  fireEvent.click(box);
  advance(900);
  expect(box).not.toBeInTheDocument();
  view.undo(2);
  expect(check("A")).not.toBeChecked();
  expect(view.save).toHaveBeenCalledTimes(6);
});

it.each(["Undo", "second tick"])("%s only reopens our finish using the latest collection", action => {
  for (const change of ["rename", "delete", "reopen", "refinish"]) {
    const view = mount(task("A"));
    fireEvent.click(check("A"));
    const latest = { ...view.current()[0], title: "New" };
    if (change === "reopen") latest.completedAt = null;
    if (change === "refinish") latest.completedAt = "2026-05-04T21:00:00Z";
    const next = change === "delete" ? [] : [latest];
    const refresh = action === "Undo" || change === "rename";
    view.replace(next, refresh);
    if (change === "rename") expect(check("New")).toBeChecked();
    else if (refresh && change === "reopen") expect(check("New")).not.toBeChecked();
    else if (refresh) expect(screen.queryByRole("checkbox")).toBeNull();
    if (action === "Undo") view.undo();
    else fireEvent.click(check(refresh ? "New" : "A"));
    expect(view.save).toHaveBeenCalledTimes(change === "rename" ? 2 : 1);
    if (change === "rename") expect(view.current()[0]).toMatchObject({ title: "New", completedAt: null });
    else expect(view.current()).toBe(next);
    if (change === "delete") expect(view.toast.mock.lastCall?.[0]).toBe(i18n.t("toast.taskAlreadyDeleted"));
    else if (change === "refinish") expect(view.toast.mock.lastCall?.[0]).toBe(i18n.t("note.changedElsewhere"));
    else expect(view.toast).toHaveBeenCalledTimes(1);
    view.unmount();
  }
});

it("leaves a newer tick alone when an older Undo runs", () => {
  const view = mount(task("A"));
  fireEvent.click(check("A"));
  advance(50);
  fireEvent.click(check("A"));
  advance(50);
  fireEvent.click(check("A"));
  const latest = view.current();
  view.undo();
  expect(view.current()).toBe(latest);
  expect(check("A")).toBeChecked();
  expect(view.toast.mock.lastCall?.[0]).toBe(i18n.t("note.changedElsewhere"));
  advance(900);
  expect(button("Done today (1)")).toBeVisible();
});

it("cancels the move on unmount and still supports Undo from another page", () => {
  const view = mount(task("A"));
  fireEvent.click(check("A"));
  expect(view.toast.mock.calls[0][2]).toMatchObject({ durationMs: 5000, actionLabel: "Undo" });
  const timers = vi.getTimerCount();
  view.unmount();
  expect(vi.getTimerCount()).toBeLessThan(timers);
  expect(vi.getTimerCount()).toBe(0);
  view.undo();
  advance(2000);
  expect(view.current()[0].completedAt).toBeNull();
  expect(view.save).toHaveBeenCalledTimes(2);
});

it("releases the batch on a preference change and never holds with reduced motion", () => {
  const view = mount(task("A"), task("B"));
  fireEvent.click(check("A"));
  act(() => setReducedMotion(true));
  expect(screen.queryByText("A")).toBeNull();
  fireEvent.click(check("B"));
  expect(button("Done today (2)")).toBeVisible();
  act(() => setReducedMotion(false));
  advance(900);
  expect(screen.queryByRole("checkbox")).toBeNull();
  expect(view.save).toHaveBeenCalledTimes(2);
});

const details = (name: string) => button("Details for " + name);
const rowOf = (name: string) => check(name).closest<HTMLElement>("[id^='row-']")!;
const bursts = () => [...document.querySelectorAll("[data-burst]")];

it("bursts once at the clicked row, keeps its flag and locks everything but its checkbox", () => {
  mount(task("A", { emergency: 1, description: "A note" }), task("B"));
  fireEvent.click(details("A"));
  expect(bursts()).toHaveLength(0);
  fireEvent.click(check("A"));
  expect(bursts()).toHaveLength(1);
  expect(rowOf("A")).toContainElement(bursts()[0] as HTMLElement);
  expect(bursts()[0]).toHaveAttribute("aria-hidden", "true");
  expect(screen.getByRole("img", { name: "Priority: Urgent" })).toBeVisible();
  expect(details("A").closest("[inert]")).not.toBeNull();
  expect(screen.getByText("A note").closest("[inert]")).not.toBeNull();
  expect(check("A").closest("[inert]")).toBeNull();
  expect(details("B").closest("[inert]")).toBeNull();
  fireEvent.doubleClick(screen.getByText("A note"));
  expect(screen.queryByRole("textbox", { name: /note/i })).toBeNull();
  fireEvent.click(check("A"));
  expect(bursts()).toHaveLength(0);
  expect(details("A")).toHaveAttribute("aria-expanded", "true");
  expect(details("A").closest("[inert]")).toBeNull();
});

it("does not celebrate what was finished elsewhere or is taken back from Done today", () => {
  const view = mount(task("A"), task("B"));
  view.replace([{ ...view.current()[0], completedAt: new Date().toISOString() }, view.current()[1]]);
  expect(bursts()).toHaveLength(0);
  fireEvent.click(button("Done today (1)"));
  fireEvent.click(check("A"));
  expect(bursts()).toHaveLength(0);
  expect(check("A")).not.toBeChecked();
});

it("shows the next row of a repeating task only after the move, also with another day in Done today", () => {
  const view = mount(task("Walk", { type: "RECURRING", trackCompletion: true, date: "2026-04-27",
    recurrence: { frequency: "WEEKLY", interval: 1, weekdays: [1, 3] },
    occurrenceOverrides: { "2026-04-29": { completedAt: new Date(date + "T08:00").toISOString() } } }));
  fireEvent.click(button("Done today (1)"));
  const open = () => screen.getAllByRole("checkbox", { name: "Walk" }).filter(box => box.id.startsWith("check-open"));
  const before = open()[0];
  fireEvent.click(before);
  expect(view.current()[0].occurrenceOverrides?.[date]?.completedAt).toBe(new Date().toISOString());
  expect(open()).toEqual([before]);
  expect(before).toBeChecked();
  expect(button("Done today (1)")).toBeVisible();
  advance(900);
  expect(button("Done today (2)")).toBeVisible();
  expect(open()).toHaveLength(1);
  expect(open()[0]).not.toBeChecked();
});

it("checks both copies of a step but bursts only at the clicked one, and gives steps rows once the parent has moved", () => {
  const view = mount(task("Goal", { date: null, horizon: "DIRECTION" }), task("Step", { parentId: "Goal" }), task("Far step", { parentId: "Goal", date: null, horizon: "DIRECTION" }));
  fireEvent.click(details("Goal"));
  const copies = screen.getAllByRole("checkbox", { name: "Step" });
  expect(copies).toHaveLength(2);
  fireEvent.click(copies[0]);
  copies.forEach(box => expect(box).toBeChecked());
  expect(bursts()).toHaveLength(1);
  advance(900);
  expect(screen.queryByRole("checkbox", { name: "Step" })).toBeNull();
  fireEvent.click(screen.getAllByRole("button", { name: "Mark as achieved" })[0]);
  expect(view.current()[0].completedAt).toBe(new Date().toISOString());
  expect(bursts()).toHaveLength(1);
  expect(screen.queryByRole("button", { name: "Long-Term Direction (1)" })).toBeVisible();
  expect(details("Goal").closest("[inert]")).not.toBeNull();
  advance(900);
  expect(screen.queryByRole("button", { name: "Details for Goal" })).toBeNull();
  expect(details("Far step")).toBeVisible();
});

it("keeps a half-typed step while its parent waits and offers it after the move", () => {
  mount(task("Trip", { date: "2026-06-01" }));
  fireEvent.click(details("Trip"));
  fireEvent.change(screen.getByRole("textbox", { name: "Add a step to Trip" }), { target: { value: "Book a room" } });
  fireEvent.click(check("Trip"));
  const field = screen.getByDisplayValue("Book a room");
  expect(field.closest("[inert]")).not.toBeNull();
  advance(900);
  expect(field).not.toBeInTheDocument();
  expect(screen.getByDisplayValue("Book a room").closest("[inert]")).toBeNull();
});

it("moves the focus past waiting rows and to the heading after the last one", () => {
  mount(task("A"), task("B"), task("C"));
  for (const [name, next] of [["A", "B"], ["B", "C"]]) {
    check(name).focus();
    fireEvent.click(check(name));
    expect(check(next)).toHaveFocus();
  }
  fireEvent.click(check("C"));
  expect(document.getElementById("heading-next")).toHaveFocus();
  advance(900);
  expect(document.getElementById("heading-next")).toHaveFocus();
});

it("goes on from a waiting row that has the focus again when it moves", () => {
  mount(task("A"), task("B"));
  check("A").focus();
  fireEvent.click(check("A"));
  act(() => check("A").focus());
  advance(900);
  expect(check("B")).toHaveFocus();
});

it("never takes the focus from another field when rows move", () => {
  mount(task("A"), task("B"));
  check("A").focus();
  fireEvent.click(check("A"));
  const field = screen.getByRole("textbox", { name: "Quick capture" });
  act(() => field.focus());
  fireEvent.change(field, { target: { value: "Buy br" } });
  advance(900);
  expect(field).toHaveFocus();
  expect(field).toHaveValue("Buy br");
  fireEvent.click(button(i18n.t("plan.sectionAdd", { section: "Up Next" })));
  const section = document.activeElement;
  fireEvent.click(check("B"));
  act(() => (section as HTMLElement).focus());
  advance(900);
  expect(section).toHaveFocus();
});

it.each([[1, true], [0, false]])("keeps the page still after a click but scrolls along for the keyboard (detail %i)", (detail, preventScroll) => {
  mount(task("A"), task("B"));
  check("A").focus();
  const focus = vi.spyOn(HTMLElement.prototype, "focus");
  fireEvent.click(check("A"), { detail });
  expect(check("B")).toHaveFocus();
  expect(focus).toHaveBeenLastCalledWith({ preventScroll });
  focus.mockRestore();
});

it("goes to the heading of today when scheduled tasks keep it on the page", () => {
  mount(task("A"), task("Call", { trackCompletion: false, startTime: "15:00", endTime: "16:00" }));
  check("A").focus();
  fireEvent.click(check("A"));
  expect(document.getElementById("heading-today")).toHaveFocus();
  advance(900);
  expect(document.getElementById("heading-today")).toHaveFocus();
});

it("takes back a repeating task during and after the wait", () => {
  const view = mount(task("Walk", { type: "RECURRING", trackCompletion: true, recurrence: { frequency: "DAILY", interval: 1 } }));
  for (const [index, wait] of [100, 900].entries()) {
    fireEvent.click(check("Walk"));
    expect(view.current()[0].occurrenceOverrides?.[date]?.completedAt).toBeTruthy();
    advance(wait);
    view.undo(index);
    expect(view.current()[0].occurrenceOverrides?.[date]?.completedAt).toBeFalsy();
    expect(check("Walk")).not.toBeChecked();
    advance(900);
    expect(check("Walk")).not.toBeChecked();
  }
});

it("moves a step and its parent together when both are ticked within one wait", () => {
  const view = mount(task("Trip", { date: "2026-06-01" }), task("Step", { parentId: "Trip" }));
  fireEvent.click(check("Step"));
  advance(500);
  fireEvent.click(check("Trip"));
  advance(899);
  expect(check("Step")).toBeChecked();
  expect(check("Trip")).toBeChecked();
  advance(1);
  expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
  expect(button("Done today (2)")).toBeVisible();
  expect(view.current().every(item => item.completedAt)).toBe(true);
});

it("leaves the focus in an open window while rows move", () => {
  mount(task("A"), task("B"));
  fireEvent.click(details("B"));
  fireEvent.click(check("A"));
  fireEvent.click(button("Edit"));
  const field = screen.getByRole("dialog").querySelector<HTMLElement>("input")!;
  act(() => field.focus());
  advance(900);
  expect(document.getElementById("heading-done")).toHaveTextContent("Done today (1)");
  expect(field).toHaveFocus();
});
