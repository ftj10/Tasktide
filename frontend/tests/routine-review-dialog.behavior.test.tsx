import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { RoutineReviewDialog } from "../src/components/RoutineReviewDialog";
import type { Task } from "../src/types";
import i18n from "../src/i18n";
import { setScreenWidth } from "./setup";
import { renderWithProviders } from "./test-utils";

const task: Task = { id: "a", title: "**Rent**", type: "RECURRING", beginDate: "2026-12-01",
  recurrence: { frequency: "WEEKLY", weekdays: [1] }, startTime: "09:00", createdAt: "", updatedAt: "" };
beforeEach(async () => { await i18n.changeLanguage("en"); });
afterEach(() => { vi.restoreAllMocks(); });
function props(tasks: Task[]) {
  return { tasks, getTasks: () => tasks, setTasks: vi.fn(), onClose: vi.fn(), onExited: vi.fn() };
}

it("freezes the rows and touched switches until confirmation and keeps content during exit", () => {
  vi.spyOn(performance, "now").mockReturnValue(1000);
  const sameTitle = { ...task, id: "b", startTime: "10:00", recurrence: { ...task.recurrence!, weekdays: [2] } };
  const original = props([sameTitle, task, { ...task, title: "Art", id: "art" }]);
  const view = render(<RoutineReviewDialog {...original} mode="undecided"/>);
  const switches = screen.getAllByRole("switch");
  expect(switches.map(s => s.getAttribute("aria-label"))).toEqual(["Art", "Rent", "Rent"].map(name => "I need to tick this off: " + name));
  expect(switches.slice(1).map(s => document.getElementById(s.getAttribute("aria-describedby")!)?.textContent))
    .toEqual([expect.stringMatching(/Tue.*10:00/), expect.stringMatching(/Mon.*9:00/)]);
  expect(screen.getAllByText(/Weekly.*Mon.*9:00/)).toHaveLength(2);
  expect(screen.getByText(/Weekly.*Tue.*10:00/)).toBeVisible();
  const rent = screen.getAllByRole("switch", { name: /Rent/ })[0];
  fireEvent.click(rent);
  const live = [{ ...sameTitle, trackCompletion: false }, task, { ...task, id: "new" }];
  view.rerender(<RoutineReviewDialog {...original} tasks={live} getTasks={() => live} mode="undecided"/>);
  expect(screen.getAllByRole("switch")).toHaveLength(3);
  expect(screen.getByRole("switch", { name: /Art/ })).toBeEnabled();
  expect(rent).toBeChecked();
  fireEvent.click(screen.getByRole("button", { name: "Confirm" }), { detail: 2 });
  expect(original.setTasks).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
  expect(original.setTasks).toHaveBeenCalledWith([live[0], expect.objectContaining({ id: "a", trackCompletion: false }), live[2]]);
  expect(screen.getByText("Art")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
  expect(original.setTasks).toHaveBeenCalledTimes(1);
});

it.each(["Confirm", "Not now", "backdrop", "Escape"])("leaves decided tasks unchanged on %s in Settings", action => {
  const original = props([{ ...task, trackCompletion: true }]);
  renderWithProviders(<RoutineReviewDialog {...original} mode="all"/>);
  expect(screen.getByRole("switch")).toBeChecked();
  expect(screen.queryByText("Not chosen yet")).toBeNull();
  if (action === "Escape") fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
  else if (action === "backdrop") {
    const outside = screen.getByRole("dialog").parentElement!;
    fireEvent.mouseDown(outside);
    fireEvent.click(outside);
  } else fireEvent.click(screen.getByRole("button", { name: action }));
  expect(original.onClose).toHaveBeenCalledTimes(1);
  expect(original.setTasks).not.toHaveBeenCalled();
});

it.each([390, 320])("keeps both Chinese actions outside the scrolling list at %i px", async width => {
  setScreenWidth(width);
  await i18n.changeLanguage("zh");
  const tasks = Array.from({ length: 40 }, (_, i) => ({ ...task, title: "课程" + i, id: String(i) }));
  const original = props(tasks);
  renderWithProviders(<RoutineReviewDialog {...original} mode="all"/>);
  const dialog = screen.getByRole("dialog", { name: "哪些重复任务需要您勾选完成？" });
  const switches = within(dialog).getAllByRole("switch");
  expect(switches).toHaveLength(40);
  const list = switches[0].closest(".MuiDialogContent-root")!;
  expect(getComputedStyle(list).overflowY).toBe("auto");
  expect(within(dialog).getByRole("button", { name: "以后再说" })).toBeVisible();
  const confirm = within(dialog).getByRole("button", { name: "确认" });
  expect(confirm).toBeVisible();
  expect(list.contains(confirm)).toBe(false);
  fireEvent.click(switches[39]);
  fireEvent.click(confirm);
  expect(original.setTasks.mock.calls[0][0].filter((item: Task) => item.trackCompletion)).toHaveLength(1);
});

it("preserves a checked switch on an early pointer click and accepts the next click", () => {
  const clock = vi.spyOn(performance, "now").mockReturnValue(1000);
  render(<RoutineReviewDialog {...props([{ ...task, trackCompletion: true }])} mode="all"/>);
  const toggle = screen.getByRole("switch");
  clock.mockReturnValue(1499);
  fireEvent.click(toggle, { detail: 1 });
  expect(toggle).toBeChecked();
  expect(screen.getByText("I need to tick this off")).toBeVisible();
  clock.mockReturnValue(1501);
  fireEvent.click(toggle, { detail: 1 });
  expect(toggle).not.toBeChecked();
  expect(screen.getByText("Just show it on my calendar")).toBeVisible();
});

it.each([
  ["en", "Monthly · day 4", "Monthly · days 4, 18", "Weekly · Mon, Wed"],
  ["zh", "每月 · 4 日", "每月 · 4 日、18 日", "每周 · 一、三"],
])("labels month days and separates weekdays in %s", async (language, single, multiple, weekly) => {
  await i18n.changeLanguage(language);
  const rows: Task[] = [[4], [4, 18]].map((monthDays, index) => ({
    ...task, id: String(index), startTime: undefined, recurrence: { frequency: "MONTHLY", monthDays },
  }));
  rows.push({ ...task, startTime: undefined, recurrence: { frequency: "WEEKLY", weekdays: [1, 3] } });
  render(<RoutineReviewDialog {...props(rows)} mode="all"/>);
  for (const label of [single, multiple, weekly]) expect(screen.getByText(label)).toBeVisible();
});

it("uses the Chinese measure word for each repeat interval", async () => {
  await i18n.changeLanguage("zh");
  const rows = (["DAILY", "WEEKLY", "MONTHLY", "YEARLY"] as const).map(frequency => ({
    ...task, id: frequency, recurrence: { frequency, interval: 2 },
  }));
  render(<RoutineReviewDialog {...props(rows)} mode="all"/>);
  expect(screen.getAllByRole("switch").map(toggle =>
    document.getElementById(toggle.getAttribute("aria-describedby")!)?.textContent?.split(" · ")[0]
  )).toEqual(["每 2 天", "每 2 周", "每 2 个月", "每 2 年"]);
});
