import { useState } from "react";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { lookThemes } from "../src/app/theme";
import { ThemeProvider } from "@mui/material/styles";
import i18n from "../src/i18n";
import { WeekPage } from "../src/pages/WeekPage";
import type { Task } from "../src/types";
import { setScreenWidth } from "./setup";
import { renderWithProviders } from "./test-utils";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-03T12:00:00"));
});

afterEach(() => vi.useRealTimers());

it.each([[1280, "en"], [390, "en"], [390, "zh"], [320, "en"], [320, "zh"]] as const)(
  "marks the FullCalendar event itself in both views at %i px in %s", async (width, lang) => {
    setScreenWidth(width);
    await i18n.changeLanguage(lang);
    const date = "2026-12-02";
    const tasks: Task[] = ["Deadline", "Exam"].map((title, i) => ({
      id: title, title, type: "ONCE", date, emergency: 1, startTime: i ? "10:00" : "",
      endTime: i ? "10:01" : "", createdAt: date, updatedAt: date,
    }));
    tasks.push({ ...tasks[1], id: "done", title: "Submitted", completedAt: date });
    tasks.push({ ...tasks[0], id: "lecture", title: "Lecture", trackCompletion: false },
      { ...tasks[0], id: "all-done", title: "Filed", completedAt: date });
    renderWithProviders(<WeekPage tasks={tasks} setTasks={vi.fn()} />);
    for (const view of ["timegrid", "daygrid"]) {
      if (view === "daygrid") fireEvent.click(screen.getByRole("button", { name: i18n.t("week.listView") }));
      expect(document.querySelector(".fc-" + view)).toBeInTheDocument();
      expect(screen.getByText("Lecture").closest(".fc-event")).toHaveStyle({ backgroundColor: lookThemes.day.palette.pastFill });
      expect(screen.getByText("Filed").closest(".fc-event")).toHaveTextContent("✓");
      for (const { title } of tasks.slice(0, 2)) {
        const event = (await screen.findByText(title)).closest(".fc-event");
        expect(event).toHaveClass("calendar-missed");
        expect(event).toHaveStyle({ outline: `2px solid ${lookThemes.day.palette.missedLine}`, outlineOffset: "-2px",
          boxShadow: `inset 0 0 0 3px ${lookThemes.day.palette.common.white}` });
        expect(event).toHaveTextContent(lang === "zh" ? "未完成" : "Missed");
        expect(event).toHaveStyle({ backgroundColor: lookThemes.day.palette.urgency[1].fill });
      }
      const finished = (await screen.findByText("Submitted")).closest(".fc-event")!;
      expect(finished).toHaveStyle({ backgroundColor: lookThemes.day.palette.pastFill });
      expect(finished).toHaveTextContent(lang === "zh" ? "已完成" : "Done");
      const mark = finished.querySelector('span[aria-hidden=true]');
      expect(mark).toHaveTextContent("✓");
      expect(mark?.parentElement?.textContent).toMatch(/10/);
    }
  }
);

it("draws a 40-day-old open one-time event in gray", async () => {
  setScreenWidth(1280);
  const date = "2026-10-24";
  const { container } = renderWithProviders(<WeekPage tasks={[{ id: "old", title: "Archive",
    type: "ONCE", date, createdAt: date, updatedAt: date }]} setTasks={vi.fn()} />);
  for (let week = 0; week < 6; week++) fireEvent.click(container.querySelector(".fc-prev-button")!);
  expect((await screen.findByText("Archive")).closest(".fc-event")).toHaveStyle({ backgroundColor: lookThemes.day.palette.pastFill });
});

it("recolors the displayed week without replacing the list view or moving dates", async () => {
  setScreenWidth(1280);
  const date = "2026-11-26";
  const base = { type: "ONCE" as const, date, createdAt: date, updatedAt: date };
  const tasks: Task[] = [
    { ...base, id: "finished", title: "Filed", completedAt: date },
    { ...base, id: "open", title: "Open task", emergency: 2, endDate: "2026-12-04" },
    { ...base, id: "missed", title: "Missed task", emergency: 1 },
  ];
  let changeLook!: () => void;
  function Calendar() {
    const [theme, setTheme] = useState(lookThemes.day);
    changeLook = () => setTheme(lookThemes.night);
    return <ThemeProvider theme={theme}><WeekPage tasks={tasks} setTasks={vi.fn()} /></ThemeProvider>;
  }
  const { container } = renderWithProviders(<Calendar />);
  fireEvent.click(screen.getByRole("button", { name: i18n.t("week.listView") }));
  fireEvent.click(container.querySelector(".fc-prev-button")!);
  const grid = container.querySelector(".fc-daygrid");
  expect((await screen.findByText("Filed")).closest(".fc-event")).toHaveStyle({ backgroundColor: lookThemes.day.palette.pastFill });
  const calendar = container.querySelector(".fc")!;
  function checkCalendar(theme: typeof lookThemes.day) {
    const style = getComputedStyle(calendar);
    expect(style.getPropertyValue("--fc-border-color").trim()).toBe(theme.palette.calendarLine);
    expect(style.getPropertyValue("--fc-today-bg-color").trim()).toBe(theme.palette.sky);
    expect(style.getPropertyValue("--fc-now-indicator-color").trim()).toBe(theme.palette.error.main);
    expect(style.getPropertyValue("--fc-page-bg-color").trim()).toBe(theme.palette.background.paper);
  }
  const event = (title: string) => within(calendar as HTMLElement).getByText(title).closest(".fc-event")!;
  function checkTasks(theme: typeof lookThemes.day) {
    const open = event("Open task");
    expect(open).toHaveStyle({ backgroundColor: theme.palette.urgency[2].fill });
    expect(open.querySelector(".fc-event-main")).toHaveStyle({ color: theme.palette.urgencyText });
    expect(event("Missed task")).toHaveClass("calendar-missed");
    expect(event("Missed task")).toHaveStyle({
      backgroundColor: theme.palette.urgency[1].fill,
      outline: `2px solid ${theme.palette.missedLine}`,
      boxShadow: `inset 0 0 0 3px ${theme.palette.separator}`,
    });
  }
  const displayedWeek = calendar.querySelector(".fc-toolbar-title")?.textContent;
  checkCalendar(lookThemes.day);
  checkTasks(lookThemes.day);
  fireEvent.click(event("Open task"));
  const dialog = await screen.findByRole("dialog");
  const titleInput = within(dialog).getByRole("textbox", { name: i18n.t("dialog.taskName") });
  expect(titleInput).toHaveValue("Open task");
  fireEvent.change(titleInput, { target: { value: "Unsaved task name" } });
  act(changeLook);
  expect(screen.getByRole("dialog")).toBe(dialog);
  expect(titleInput).toBeVisible();
  expect(titleInput).toHaveValue("Unsaved task name");
  expect(calendar.querySelector(".fc-toolbar-title")?.textContent).toBe(displayedWeek);
  await waitFor(() => checkTasks(lookThemes.night));
  checkCalendar(lookThemes.night);
  expect(container.querySelector(".fc-daygrid")).toBe(grid);
  expect((await screen.findByText("Filed")).closest(".fc-event")).toHaveStyle({ backgroundColor: lookThemes.night.palette.pastFill });
});

it.each(["day", "night"] as const)("draws the %s timed urgency and past lines inside their events", async look => {
  setScreenWidth(1280);
  const theme = lookThemes[look];
  const date = "2026-12-02";
  const base = { type: "ONCE" as const, date, startTime: "10:00", endTime: "11:00", emergency: 2, createdAt: date, updatedAt: date };
  const tasks = [
    { ...base, id: "open", title: "Open event", date: "2026-12-04" },
    { ...base, id: "past", title: "Past event", trackCompletion: false },
  ];
  const { container } = renderWithProviders(<ThemeProvider theme={theme}><WeekPage tasks={tasks} setTasks={vi.fn()} /></ThemeProvider>);
  for (const [title, line, fill] of [
    ["Open event", lookThemes.day.palette.urgency[2].line, theme.palette.urgency[2].fill],
    ["Past event", "#64748b", theme.palette.pastFill],
  ]) {
    const label = await screen.findByText(title);
    const block = label.closest(".MuiTypography-caption")!.parentElement;
    expect.soft(block).toHaveStyle({ boxShadow: `inset 3px 0 ${line}` });
    expect.soft(block).not.toHaveStyle({ borderLeft: `3px solid ${theme.palette.urgencyText}` });
    expect.soft(block?.closest(".fc-event")).toHaveStyle({ backgroundColor: fill });
  }
  expect(container.querySelector(".fc-col-header-cell")).toHaveStyle({
    backgroundColor: look === "day" ? "#e6f5f7" : "#34407f",
  });
});
