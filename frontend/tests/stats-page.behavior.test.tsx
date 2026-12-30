// INPUT: task collections with fewer or more than five recent scheduled tasks
// OUTPUT: behavior coverage for Stats page empty and analytics states
// EFFECT: Verifies the analytics page gates rich sections until enough task data exists
import { screen, within } from "@testing-library/react";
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

  it("renders the empty state when fewer than five tasks are in the current window", () => {
    renderWithProviders(<StatsPage tasks={[
      makeTask({ id: "one", date: "2026-05-04", beginDate: "2026-05-04" }),
      makeTask({ id: "two", date: "2026-05-05", beginDate: "2026-05-05" }),
    ]} />);

    expect(screen.getByText(i18n.t("stats.subtitle")).nextElementSibling).toHaveTextContent(i18n.t("stats.tickHint"));
    expect(screen.getByText("Not enough activity yet")).toBeInTheDocument();
  });

  it.each(["day", "night"] as const)("uses %s inset for streaks, stripes, category tracks and the title icon", look => {
    const theme = lookThemes[look];
    renderWithProviders(<ThemeProvider theme={theme}><StatsPage tasks={makeCompletedTasks()} /></ThemeProvider>);
    const inset = { backgroundColor: theme.palette.inset };
    for (const key of ["stats.streak.current", "stats.streak.longest", "stats.avgDaily"]) {
      expect(screen.getByText(i18n.t(key)).parentElement).toHaveStyle(inset);
    }
    expect(screen.getByText(i18n.t("stats.categoryBreakdown.typeONCE")).parentElement?.nextElementSibling).toHaveStyle(inset);
    expect(screen.getByTestId("BarChartRoundedIcon").parentElement).toHaveStyle(inset);
  });

  it.each(["day", "night"] as const)("uses the %s chart palette for priority bars", look => {
    const theme = lookThemes[look];
    renderWithProviders(<ThemeProvider theme={theme}><StatsPage tasks={makeCompletedTasks()} /></ThemeProvider>);
    const label = screen.getByText(i18n.t("stats.priorityBreakdown.p5"));
    const track = label.parentElement?.nextElementSibling;
    expect(track?.firstElementChild).toHaveStyle({ backgroundColor: theme.palette.chart[4] });
    expect(track).toHaveStyle({ backgroundColor: look === "day" ? "#e6f5f7" : "#34407f" });
  });

  it.each(["day", "night"] as const)("uses the %s trend colors in the bars and legend", look => {
    const theme = lookThemes[look];
    const remaining = look === "day" ? "#7f98a3" : "#6f7abb";
    renderWithProviders(<ThemeProvider theme={theme}><StatsPage tasks={[
      ...makeCompletedTasks(), makeTask({ date: "2026-05-04", beginDate: "2026-05-04" }),
    ]} /></ThemeProvider>);
    const trend = within(screen.getByText(i18n.t("stats.trendTitle")).closest<HTMLElement>(".MuiPaper-root")!);
    const bar = (label: string) => trend.getByText(label).previousElementSibling!.firstElementChild!;
    expect.soft(trend.getByText(i18n.t("stats.legendRemaining")).previousElementSibling)
      .toHaveStyle({ backgroundColor: remaining });
    expect.soft(bar("5/4").firstElementChild).toHaveStyle({ backgroundColor: remaining });
    expect.soft(bar("5/4").lastElementChild).toHaveStyle({ backgroundColor: theme.palette.success.main });
    expect.soft(bar("5/5")).toHaveStyle({ backgroundColor: look === "day" ? "#e6f5f7" : "#34407f" });
  });

  it("renders summary cards with five or more completed tasks", () => {
    renderWithProviders(<StatsPage tasks={makeCompletedTasks()} />);

    expect(screen.getAllByText("Completed")[0]).toBeInTheDocument();
    expect(screen.getAllByText("Created")[0]).toBeInTheDocument();
    expect(screen.getAllByText("Completion Rate")[0]).toBeInTheDocument();
    expect(screen.getAllByText("Overdue")[0]).toBeInTheDocument();
  });

  it("renders the trend chart section with five or more tasks", () => {
    renderWithProviders(<StatsPage tasks={makeCompletedTasks()} />);

    expect(screen.getByText(i18n.t("stats.subtitle")).nextElementSibling).toHaveTextContent(i18n.t("stats.tickHint"));
    expect(screen.getByText("30-Day Completion Trend")).toBeInTheDocument();
  });

  it.each([["en", "Sunday", "Saturday"], ["zh", "周日", "周六"]])("names the best and the worst weekday in %s", async (language, best, worst) => {
    await i18n.changeLanguage(language);
    renderWithProviders(<StatsPage tasks={[
      ...makeCompletedTasks().filter(task => task.date === "2026-05-03" || task.date === "2026-05-04"),
      ...[1, 2, 3].map(id => makeTask({ id: "open-" + id, date: "2026-05-02", beginDate: "2026-05-02" })),
    ]} />);
    expect(screen.getByText(language === "zh" ? "当前：4月6日 – 5月5日" : "Current: Apr 6 – May 5")).toBeInTheDocument();
    expect(screen.getByText(best)).toBeInTheDocument();
    expect(screen.getByText(worst)).toBeInTheDocument();
  });

  it("keeps current activity and insights without comparing expired history", () => {
    renderWithProviders(<StatsPage tasks={makeCompletedTasks()} />);

    expect(screen.getByText("Last 30 Days")).toBeInTheDocument();
    expect(screen.getByText("Behaviour Insights")).toBeInTheDocument();
    expect(screen.getByText("Current: Apr 6 – May 5")).toBeInTheDocument();
    expect(screen.queryByText("Compared With Previous 30 Days")).toBeNull();
    expect(screen.queryByText(/^Previous:/)).toBeNull();
  });
});
