import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import userEvent from "@testing-library/user-event";
import { newOneTimeTask } from "../src/app/tasks";
import type { Task } from "../src/types";
import { LookProvider } from "../src/components/LookProvider";
import { PlanPage } from "../src/pages/PlanPage";
import { MemoryRouter } from "react-router-dom";
import "../src/i18n";

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem("tasktide_plan_view_v1", "clean");
  save.mockClear();
});

const save = vi.fn();
const page = (tasks: Task[] = []) => <MemoryRouter><LookProvider>
  <PlanPage tasks={tasks} getTasks={() => tasks} setTasks={save} reviewIsDue={() => true}/>
</LookProvider></MemoryRouter>;
const button = (name: string) => screen.getByRole("button", { name });
const routine: Task = { ...newOneTimeTask(null, "Class"), type: "RECURRING", trackCompletion: undefined, beginDate: "2026-01-01", recurrence: { frequency: "DAILY" } };
const reviewTitle = "Which repeating tasks do you need to tick off?";
function mount() {
  render(page());
  return screen.getByRole("textbox", { name: "Quick capture" });
}

it("only shows Tomorrow after the main field receives focus in Clean", () => {
  const field = mount();
  expect(screen.queryByRole("button", { name: "Tomorrow" })).toBeNull();
  act(() => field.focus());
  expect(screen.getByRole("button", { name: "Tomorrow" })).toBeVisible();
});

it("floats dates above the list, keeps the field focused after adding, and drops the date on leaving", async () => {
  const user = userEvent.setup();
  const field = mount();
  await user.click(field);
  const tomorrow = button("Tomorrow");
  expect(tomorrow.closest('[role="group"]')).toHaveStyle({ position: "absolute" });
  await user.click(tomorrow);
  expect(field).toHaveFocus();
  await user.keyboard("First{Enter}");
  expect(save.mock.lastCall?.[0][0].date).toBeTruthy();
  expect(field).toHaveFocus();
  expect(tomorrow).toHaveAttribute("aria-pressed", "true");
  await user.click(document.body);
  expect(screen.queryByText("Tomorrow")).toBeNull();
  await user.type(field, "Second{Enter}");
  expect(save.mock.lastCall?.[0][0]).toMatchObject({ title: "Second", date: null });
});

it.each(["field padding", "gap"])("keeps Tomorrow through a press on the %s", async target => {
  const user = userEvent.setup();
  const field = mount();
  await user.click(field);
  await user.click(button("Tomorrow"));
  const pressed = target === "field padding" ? field.parentElement! : field.closest("#plan-capture")!;
  await user.pointer({ keys: "[MouseLeft>]", target: pressed });
  expect(field).toHaveFocus();
  expect(button("Tomorrow")).toHaveAttribute("aria-pressed", "true");
  await user.pointer("[/MouseLeft]");
  expect(fireEvent.mouseDown(field)).toBe(true);
  await user.keyboard("Dated{Enter}");
  expect(save.mock.lastCall?.[0][0].date).toBeTruthy();
});

it.each(["field", "button", "date"])("clears an empty capture on Escape from the %s", async source => {
  const user = userEvent.setup();
  const field = mount();
  await user.click(field);
  await user.click(button("Pick a date"));
  const date = screen.getByLabelText("Pick a date");
  fireEvent.change(date, { target: { value: "2027-03-09" } });
  act(() => (source === "date" ? date : source === "button" ? button("Tomorrow") : field).focus());
  await user.keyboard("{Escape}");
  expect(field).not.toHaveFocus();
  expect(screen.queryByText("Tomorrow")).toBeNull();
  await user.click(field);
  expect(button("Pick a date")).toHaveAttribute("aria-pressed", "false");
  await user.click(button("Pick a date"));
  expect(screen.getByLabelText("Pick a date")).toHaveValue("");
});

it("keeps the native picker through temporary focus loss and a draft through Escape and outside taps", async () => {
  const user = userEvent.setup();
  const field = mount();
  await user.click(field);
  await user.click(button("Pick a date"));
  const date = screen.getByLabelText("Pick a date");
  act(() => { date.focus(); date.blur(); });
  expect(date).toBeVisible();
  fireEvent.change(date, { target: { value: "2027-03-09" } });
  await user.type(field, "Draft");
  await user.keyboard("{Escape}");
  expect(field).toHaveFocus();
  await user.click(document.body);
  expect(field).toHaveValue("Draft");
  expect(date).toHaveValue("2027-03-09");
  await user.click(field);
  await user.keyboard("{Enter}");
  expect(save.mock.lastCall?.[0][0]).toMatchObject({ title: "Draft", date: "2027-03-09" });
});

it("waits to review routines until focus has left the empty panel", async () => {
  const view = render(page());
  act(() => screen.getByRole("textbox").focus());
  act(() => button("Tomorrow").focus());
  view.rerender(page([routine]));
  expect(screen.queryByRole("dialog")).toBeNull();
  act(() => button("Tomorrow").blur());
  expect(await screen.findByRole("dialog")).toBeVisible();
});

it.each(["Escape", "backdrop"])("waits to review after dismissing the Clean AI menu with %s", async close => {
  const user = userEvent.setup();
  const view = render(page());
  const field = screen.getByRole("textbox", { name: "Quick capture" });
  await user.click(field);
  await user.click(button("Tomorrow"));
  view.rerender(page([routine]));
  expect(screen.queryByRole("dialog")).toBeNull();
  const ai = button("Add or change with AI");
  await user.click(ai);
  const menu = screen.getByRole("menu");
  const focus = ai.focus.bind(ai);
  const restoreFocus = vi.spyOn(ai, "focus").mockImplementationOnce(() => {
    ai.addEventListener("focusin", event => event.stopPropagation(), { once: true });
    focus();
  });
  try {
    if (close === "Escape") await user.keyboard("{Escape}");
    else await user.click(menu.closest(".MuiModal-root")!.querySelector(".MuiBackdrop-root")!);
  } finally {
    restoreFocus.mockRestore();
  }
  expect(menu).not.toBeInTheDocument();
  expect(screen.queryByRole("dialog", { name: reviewTitle })).toBeNull();
  expect(ai).toHaveFocus();
  expect(button("Tomorrow")).toHaveAttribute("aria-pressed", "true");
  fireEvent.focusIn(ai);
  await user.click(document.body);
  expect(await screen.findByRole("dialog", { name: reviewTitle })).toBeVisible();
});

it.each(["clean", "full"])("waits to review during syllabus loading in %s", async mode => {
  localStorage.setItem("tasktide_plan_view_v1", mode);
  const user = userEvent.setup();
  const view = render(page());
  await user.click(screen.getByRole("textbox", { name: "Quick capture" }));
  await user.click(button("Add or change with AI"));
  view.rerender(page([routine]));
  fireEvent.click(screen.getByRole("menuitem", { name: "Course syllabus" }));
  expect(screen.queryByRole("menu")).toBeNull();
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(await screen.findByRole("button", { name: "Cancel" })).toBeVisible();
  expect(screen.getAllByRole("dialog", { hidden: true })).toHaveLength(1);
});

it("waits to review when Full loses window focus and the field stays active", async () => {
  localStorage.setItem("tasktide_plan_view_v1", "full");
  const view = render(page());
  const field = screen.getByRole("textbox", { name: "Quick capture" });
  act(() => field.focus());
  view.rerender(page([routine]));
  expect(screen.queryByRole("dialog")).toBeNull();
  fireEvent.focusOut(field, { relatedTarget: null });
  expect(screen.queryByRole("dialog", { name: reviewTitle })).toBeNull();
  expect(field).toHaveFocus();
  act(() => field.blur());
  expect(await screen.findByRole("dialog", { name: reviewTitle })).toBeVisible();
});

it.each(["Anything else", "Course syllabus"])("keeps the menu anchored and returns to Up Next after closing %s", async item => {
  const user = userEvent.setup();
  const field = mount();
  await user.click(field);
  const ai = button("Add or change with AI");
  await user.click(ai);
  expect(ai).toBeInTheDocument();
  await user.click(screen.getByRole("menuitem", { name: item }));
  fireEvent.click(await screen.findByRole("button", { name: item === "Anything else" ? "Close" : "Cancel" }));
  await waitFor(() => expect(button("Up Next")).toHaveFocus());
  expect(screen.queryByText("Tomorrow")).toBeNull();
});

it.each([
  { close: "Escape", text: "" }, { close: "Escape", text: "Draft" },
  { close: "backdrop", text: "" }, { close: "backdrop", text: "Draft" },
])("returns focus to the AI button after $close with draft '$text'", async ({ close, text }) => {
  const user = userEvent.setup();
  const field = mount();
  await user.click(field);
  if (text) await user.type(field, text);
  await user.click(button("Tomorrow"));
  const ai = button("Add or change with AI");
  await user.click(ai);
  const menu = screen.getByRole("menu");
  expect(menu).toContainElement(document.activeElement as HTMLElement);
  if (close === "Escape") await user.keyboard("{Escape}");
  else await user.click(menu.closest(".MuiModal-root")!.querySelector(".MuiBackdrop-root")!);
  expect(menu).not.toBeInTheDocument();
  expect(ai).toHaveFocus();
  expect(field).toHaveValue(text);
  expect(button("Tomorrow")).toHaveAttribute("aria-pressed", "true");
});

it("returns focus to Up Next when the syllabus import cannot load", async () => {
  vi.doMock("../src/pages/SyllabusImportDialog", () => { throw new Error("Offline"); });
  try {
    const user = userEvent.setup();
    const field = mount();
    await user.click(field);
    await user.click(button("Tomorrow"));
    await user.click(button("Add or change with AI"));
    await user.click(screen.getByRole("menuitem", { name: "Course syllabus" }));
    await waitFor(() => expect(button("Up Next")).toHaveFocus());
  } finally {
    vi.doUnmock("../src/pages/SyllabusImportDialog");
  }
});

it("keeps field focus on panel gaps and the date input wrapper, and allows the date input to take focus", async () => {
  const user = userEvent.setup();
  const field = mount();
  await user.click(field);
  await user.click(button("Tomorrow"));
  const panel = screen.getByRole("group", { name: "Schedule item" });
  await user.click(panel);
  expect(field).toHaveFocus();
  expect(button("Tomorrow")).toHaveAttribute("aria-pressed", "true");
  await user.click(button("Pick a date"));
  const date = screen.getByLabelText("Pick a date");
  await user.pointer({ keys: "[MouseLeft>]", target: date.parentElement! });
  expect(field).toHaveFocus();
  expect(date).toBeVisible();
  await user.pointer("[/MouseLeft]");
  expect(fireEvent.mouseDown(date)).toBe(true);
  await user.click(date);
  expect(date).toHaveFocus();
});

it("prevents mousedown on the date and AI buttons from moving focus", () => {
  const field = mount();
  act(() => field.focus());
  expect(fireEvent.mouseDown(button("Tomorrow"))).toBe(false);
  expect(fireEvent.mouseDown(button("Add or change with AI"))).toBe(false);
  expect(field).toHaveFocus();
});

it("keeps Tomorrow when the window blurs and the field remains active", async () => {
  const user = userEvent.setup();
  const field = mount();
  await user.click(field);
  await user.click(button("Tomorrow"));
  fireEvent.focusOut(field, { relatedTarget: null });
  expect(field).toHaveFocus();
  expect(button("Tomorrow")).toHaveAttribute("aria-pressed", "true");
});

it.each(["Tomorrow", "Pick a date"])("closes the empty panel and ticks exactly one task on the first click with %s selected", async choice => {
  const user = userEvent.setup();
  const first = newOneTimeTask(null, "First");
  const second = newOneTimeTask(null, "Second");
  render(page([first, second]));
  const field = screen.getByRole("textbox", { name: "Quick capture" });
  await user.click(field);
  await user.click(button(choice));
  expect(field).toHaveFocus();
  await user.click(screen.getByRole("checkbox", { name: "Second" }));
  expect(screen.queryByText("Tomorrow")).toBeNull();
  expect(save).toHaveBeenCalledTimes(1);
  const saved: Task[] = save.mock.lastCall?.[0];
  expect(saved.filter(task => task.completedAt).map(task => task.id)).toEqual([second.id]);
});

it("keeps the dates in the page above a step that lost its parent", async () => {
  const project = { ...newOneTimeTask(null, "Project"), horizon: "HORIZON" as const };
  const view = render(page([project]));
  const heading = screen.getByRole("button", { name: /^On the Horizon/ });
  if (heading.getAttribute("aria-expanded") === "false") fireEvent.click(heading);
  fireEvent.click(button("Details for Project"));
  fireEvent.change(screen.getByRole("textbox", { name: "Add a step to Project" }), { target: { value: "Draft" } });
  view.rerender(page());
  expect(screen.getAllByRole("button", { name: "Tomorrow" })[1]).toBeVisible();
  const field = screen.getByRole("textbox", { name: "Quick capture" });
  expect(field).not.toHaveFocus();
  expect(screen.getAllByRole("button", { name: "Tomorrow" })).toHaveLength(2);
  act(() => field.focus());
  const dates = screen.getAllByRole("button", { name: "Tomorrow" });
  expect(dates).toHaveLength(2);
  for (const date of dates) expect(date.closest('[role="group"]')).not.toHaveStyle({ position: "absolute" });
  expect(screen.getByDisplayValue("Draft")).toBeVisible();
  const user = userEvent.setup();
  await user.click(dates[0]);
  await user.click(button("Up Next"));
  expect(dates[0]).toHaveAttribute("aria-pressed", "true");
  view.rerender(page([project]));
  expect(screen.queryByText("Tomorrow")).toBeNull();
  await user.click(field);
  expect(button("Tomorrow")).toHaveAttribute("aria-pressed", "false");
});

it.each(["day", "night"])("keeps the moving water, progress and flag without the sky details by %s", look => {
  localStorage.setItem("tasktide_look_v1", look);
  const task = newOneTimeTask(null, "Read");
  const view = render(page([task]));
  const strip = view.container.querySelector("header")!;
  expect(strip.querySelectorAll("svg")).toHaveLength(4);
  const flag = strip.querySelector(".plan-flag")!;
  const water = strip.querySelector<HTMLElement>(".plan-water")!;
  const start = water.style.transform;
  expect(flag).toHaveStyle({ opacity: "0" });
  view.rerender(page([{ ...task, completedAt: new Date().toISOString() }]));
  expect(water.style.transform).not.toBe(start);
  expect(flag).not.toHaveStyle({ opacity: "0" });
  expect(screen.getByText("All done for today!")).toBeVisible();
});

it("clears a picked date on an outside tap even if the picker already lost focus", async () => {
  const user = userEvent.setup();
  const field = mount();
  await user.click(field);
  await user.click(button("Pick a date"));
  const date = screen.getByLabelText("Pick a date");
  act(() => { date.focus(); date.blur(); });
  fireEvent.change(date, { target: { value: "2027-03-09" } });
  await user.click(document.body);
  expect(date).not.toBeInTheDocument();
  await user.type(field, "No date{Enter}");
  expect(save.mock.lastCall?.[0][0].date).toBeNull();
});

it("drops a date hidden by a switch from Full in another tab", async () => {
  localStorage.setItem("tasktide_plan_view_v1", "full");
  const field = mount();
  fireEvent.click(button("Tomorrow"));
  localStorage.setItem("tasktide_plan_view_v1", "clean");
  fireEvent(window, new StorageEvent("storage", { key: "tasktide_plan_view_v1" }));
  expect(screen.queryByText("Tomorrow")).toBeNull();
  await userEvent.type(field, "No date{Enter}");
  expect(save.mock.lastCall?.[0][0].date).toBeNull();
});

it("returns to the visible AI button when text keeps the panel open", async () => {
  const user = userEvent.setup();
  const field = mount();
  await user.type(field, "Draft");
  await user.click(button("Tomorrow"));
  await user.click(button("Add or change with AI"));
  await user.click(screen.getByRole("menuitem", { name: "Anything else" }));
  fireEvent.click(button("Close"));
  await waitFor(() => expect(button("Add or change with AI")).toHaveFocus());
  expect(field).toHaveValue("Draft");
  expect(button("Tomorrow")).toHaveAttribute("aria-pressed", "true");
});

it("keeps the panel while a touch outside has not moved focus from the field", () => {
  const field = mount();
  act(() => field.focus());
  fireEvent.pointerDown(document.body, { pointerType: "touch" });
  expect(field).toHaveFocus();
  expect(button("Tomorrow")).toBeVisible();
  act(() => field.blur());
  expect(screen.queryByText("Tomorrow")).toBeNull();
});
