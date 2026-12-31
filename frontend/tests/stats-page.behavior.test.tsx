// INPUT: task collections with fewer or more than five recent scheduled tasks
// OUTPUT: behavior coverage for Stats page empty and analytics states
// EFFECT: Verifies the analytics page gates rich sections until enough task data exists
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ThemeProvider } from "@mui/material/styles";
import { lookThemes } from "../src/app/theme";
import i18n from "../src/i18n";
import { StatsPage } from "../src/pages/StatsPage";
import type { Task } from "../src/types";
import { renderWithProviders } from "./test-utils";
import { setScreenWidth } from "./setup";

function makeTask(overrides: Partial<Task> = {}): Task {
  const id = crypto.randomUUID();
  return {
    id,
    title: "Test task",
    type: "ONCE",
    date: "2026-05-05",
    beginDate: "2026-05-05",
    recurrence: { frequency: "NONE" },
    emergency: 5,
    completedAt: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    ...overrides,
  };
}

function makeCompletedTasks() {
  return [
    "2026-04-20",
    "2026-04-21",
    "2026-04-22",
    "2026-04-23",
    "2026-04-24",
    "2026-04-25",
    "2026-04-26",
    "2026-04-27",
    "2026-05-03",
    "2026-05-04",
  ].map((date, index) => makeTask({
    id: `task-${index}`,
    date,
    beginDate: date,
    completedAt: `${date}T10:00:00.000Z`,
    createdAt: `${date}T08:00:00.000Z`,
    updatedAt: `${date}T10:00:00.000Z`,
  }));
}

describe("StatsPage behavior", () => {
  beforeEach(async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-05-05T12:00:00.000Z"));
    setScreenWidth(1024);
    await i18n.changeLanguage("en");
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows the streak, three totals and the selected day's counts above the bars", () => {
    renderWithProviders(<StatsPage tasks={makeCompletedTasks()} />);
    const chart = screen.getByRole("slider", { name: "Done each day" });
    const line = screen.getByRole("status");
    expect(line).toHaveTextContent("May 5 · 0 done · 0 left over");
    expect(line.compareDocumentPosition(chart) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByText("2 days in a row")).toBeVisible();
    expect(screen.getByText("Longest streak: 8 days")).toBeVisible();
    expect(screen.getByText("10")).toBeVisible();
    expect(screen.getByText("100%")).toBeVisible();
    expect(screen.getByText("0")).toBeVisible();
    expect(chart.children).toHaveLength(30);
    fireEvent.keyDown(chart, { key: "ArrowLeft" });
    expect(line).toHaveTextContent("May 4 · 1 done · 0 left over");
  });

  it("renders the empty state when fewer than five tasks are in the current window", () => {
    renderWithProviders(<StatsPage tasks={[
      makeTask({ id: "one", date: "2026-05-04", beginDate: "2026-05-04" }),
      makeTask({ id: "two", date: "2026-05-05", beginDate: "2026-05-05" }),
    ]} />);

    expect(screen.getByText(i18n.t("stats.tickHint"))).toBeVisible();
    expect(screen.getByText("Not enough activity yet")).toBeInTheDocument();
  });

  it.each([0, 1, 4])("keeps the empty and no-streak messages for %i open tasks", count => {
    renderWithProviders(<StatsPage tasks={Array.from({ length: count }, () => makeTask())} />);
    expect(screen.getByText(i18n.t("stats.streak.none"))).toBeVisible();
    expect(screen.getByText("Not enough activity yet")).toBeVisible();
    expect(screen.queryByRole("slider")).toBeNull();
  });

  it("selects all 30 days by tap and respects both ends by keyboard and button", () => {
    setScreenWidth(320);
    renderWithProviders(<StatsPage tasks={Array.from({ length: 5 }, () => makeTask())} />);
    const chart = screen.getByRole("slider");
    const previous = screen.getByRole("button", { name: "Previous day" });
    const next = screen.getByRole("button", { name: "Next day" });
    expect(next).toBeDisabled();
    expect(chart.tabIndex).toBe(0);
    expect(chart.querySelectorAll("[tabindex]")).toHaveLength(0);
    expect(screen.getByRole("status")).toHaveTextContent("May 5 · 0 done · 5 left over");
    fireEvent.click(previous);
    expect(screen.getByRole("status")).toHaveTextContent("May 4 · 0 done · 0 left over");
    fireEvent.keyDown(chart, { key: "Home" });
    expect(previous).toBeDisabled();
    expect(screen.getByRole("status")).toHaveTextContent("Apr 6");
    fireEvent.click(next);
    expect(chart).toHaveAttribute("aria-valuenow", "2");
    fireEvent.keyDown(chart, { key: "ArrowRight" });
    expect(chart).toHaveAttribute("aria-valuenow", "3");
    vi.spyOn(chart, "getBoundingClientRect").mockReturnValue(new DOMRect(10, 0, 240, 100));
    for (let i = 0; i < 30; i++) {
      fireEvent.click(chart, { clientX: 14 + i * 8 });
      expect(chart).toHaveAttribute("aria-valuenow", String(i + 1));
      expect(chart.children[i]).toHaveAttribute("aria-current", "true");
    }
    fireEvent.keyDown(chart, { key: "Home" });
    fireEvent.keyDown(chart, { key: "End" });
    expect(next).toBeDisabled();
    for (const label of ["Apr 6", "Apr 16", "Apr 26", "Today"]) expect(screen.getByText(label)).toBeVisible();
  });

  it("counts new work after midnight before the next minute check", () => {
    vi.setSystemTime(new Date("2026-05-05T23:59:59"));
    const tasks = Array.from({ length: 60 }, () => makeTask());
    const { rerender } = render(<ThemeProvider theme={lookThemes.day}><StatsPage tasks={tasks} /></ThemeProvider>);
    expect(screen.getByRole("status")).toHaveTextContent("May 5 · 0 done · 60 left over");
    vi.setSystemTime(new Date("2026-05-06T00:00:01"));
    const done = makeTask({ date: "2026-05-06", beginDate: "2026-05-06", completedAt: "2026-05-06T00:00:01" });
    rerender(<ThemeProvider theme={lookThemes.day}><StatsPage tasks={[...tasks, done]} /></ThemeProvider>);
    expect(screen.getByRole("status")).toHaveTextContent("May 6 · 1 done · 0 left over");
    expect(screen.getByText("60")).toBeVisible();
    expect(screen.getByText("2%")).toBeVisible();
  });

  it("keeps the chosen day over midnight until it leaves the chart", () => {
    vi.setSystemTime(new Date("2026-05-05T23:59:30"));
    renderWithProviders(<StatsPage tasks={Array.from({ length: 5 }, () => makeTask())} />);
    const chart = screen.getByRole("slider");
    fireEvent.click(screen.getByRole("button", { name: "Previous day" }));
    act(() => vi.advanceTimersByTime(60000));
    expect(screen.getByRole("status")).toHaveTextContent("May 4 ·");
    expect(chart).toHaveAttribute("aria-valuenow", "28");
    fireEvent.keyDown(chart, { key: "Home" });
    expect(screen.getByRole("status")).toHaveTextContent("Apr 7 ·");
    vi.setSystemTime(new Date("2026-05-07T08:00:00"));
    act(() => { window.dispatchEvent(new Event("focus")); });
    expect(screen.getByRole("status")).toHaveTextContent("May 7 ·");
  });

  it("announces a day once: by the chart itself, or by the line for the buttons", () => {
    renderWithProviders(<StatsPage tasks={makeCompletedTasks()} />);
    fireEvent.keyDown(screen.getByRole("slider"), { key: "ArrowLeft" });
    expect(screen.getByRole("status")).toHaveAttribute("aria-live", "off");
    fireEvent.click(screen.getByRole("button", { name: "Next day" }));
    expect(screen.getByRole("status")).toHaveAttribute("aria-live", "polite");
  });

  it("names no best day when nothing was done", () => {
    renderWithProviders(<StatsPage tasks={Array.from({ length: 5 }, () => makeTask())} />);
    expect(screen.getByText("0%")).toBeVisible();
    expect(screen.queryByText(/best day/)).toBeNull();
  });

  it("follows midnight while the page stays open", () => {
    vi.setSystemTime(new Date("2026-05-05T23:59:30"));
    const tasks = Array.from({ length: 5 }, () => makeTask({ completedAt: "2026-05-05T12:00:00" }));
    renderWithProviders(<StatsPage tasks={tasks} />);
    expect(screen.getByText("1 day in a row")).toBeVisible();
    expect(screen.getByText("Your longest streak so far")).toBeVisible();
    act(() => vi.advanceTimersByTime(60000));
    expect(screen.getByRole("status")).toHaveTextContent("May 6 · 0 done · 0 left over");
    expect(screen.getByText("Apr 7")).toBeVisible();
  });

  it.each(["day", "night"] as const)("uses the %s trend colors in the bars and legend", look => {
    const theme = lookThemes[look];
    const remaining = look === "day" ? "#7f98a3" : "#6f7abb";
    renderWithProviders(<ThemeProvider theme={theme}><StatsPage tasks={[
      ...makeCompletedTasks(), makeTask({ date: "2026-05-04", beginDate: "2026-05-04" }),
    ]} /></ThemeProvider>);
    expect(screen.getByText("2 days in a row").closest(".MuiPaper-root")).toHaveStyle({ backgroundColor: theme.palette.inset });
    expect(screen.queryByTestId("BarChartRoundedIcon")).toBeNull();
    const trend = within(screen.getByText(i18n.t("stats.trendTitle")).closest<HTMLElement>(".MuiPaper-root")!);
    const bars = trend.getByRole("slider").children;
    expect.soft(trend.getByText(i18n.t("stats.legendRemaining")).previousElementSibling)
      .toHaveStyle({ backgroundColor: remaining });
    expect.soft(bars[28].firstElementChild).toHaveStyle({ backgroundColor: remaining });
    expect.soft(bars[28].lastElementChild).toHaveStyle({ backgroundColor: theme.palette.success.main });
    expect.soft(bars[29]).toHaveStyle({ backgroundColor: look === "day" ? "#e6f5f7" : "#34407f" });
  });

  it("renders summary cards with five or more completed tasks", () => {
    renderWithProviders(<StatsPage tasks={makeCompletedTasks()} />);

    expect(screen.getByText("done")).toBeInTheDocument();
    expect(screen.queryByText("Created")).toBeNull();
    expect(screen.getByText("of what you planned")).toBeInTheDocument();
    expect(screen.getByText("overdue")).toBeInTheDocument();
  });

  it("renders the trend chart section with five or more tasks", () => {
    renderWithProviders(<StatsPage tasks={makeCompletedTasks()} />);

    expect(screen.getByText(i18n.t("stats.tickHint"))).toBeVisible();
    expect(screen.getByText("Done each day")).toBeInTheDocument();
  });

  it.each([["en", "Sunday"], ["zh", "周日"]])("names the best weekday in %s", async (language, best) => {
    await i18n.changeLanguage(language);
    renderWithProviders(<StatsPage tasks={[
      ...makeCompletedTasks().filter(task => task.date === "2026-05-03" || task.date === "2026-05-04"),
      ...[1, 2, 3].map(id => makeTask({ id: "open-" + id, date: "2026-05-02", beginDate: "2026-05-02" })),
    ]} />);
    expect(screen.getByText(i18n.t("stats.insightMostProductiveDay", { day: best }))).toBeVisible();
    expect(screen.getByText("40%")).toBeVisible();
    expect(screen.getByText("3")).toBeVisible();
    expect(screen.queryByText("Compared With Previous 30 Days")).toBeNull();
    expect(screen.queryByText(/^Previous:/)).toBeNull();
  });
});
