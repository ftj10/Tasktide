import { useState } from "react";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { lookThemes } from "../src/app/theme";
import { useLocation } from "react-router-dom";
import { ThemeProvider } from "@mui/material/styles";
import i18n from "../src/i18n";
import { WeekPage } from "../src/pages/WeekPage";
import type { Task } from "../src/types";
import { setScreenWidth } from "./setup";
import { renderWithProviders } from "./test-utils";

function Address() {
  const { pathname, search } = useLocation();
  return <output data-testid="address">{pathname + search}</output>;
}

function chooseList() {
  fireEvent.click(screen.getByLabelText(i18n.t("today.menu")));
  fireEvent.click(screen.getByRole("menuitemradio", { name: i18n.t("week.listView"), checked: false }));
}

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
      if (view === "daygrid") chooseList();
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
      expect(mark?.parentElement).toHaveTextContent(width === 1280 ? /10/ : "Submitted");
      expect(finished).toHaveTextContent(/10/);
    }
  }
);

it("keeps the phone time scroller and its position across a task change, look change and midnight", () => {
  setScreenWidth(390);
  const date = "2026-12-03";
  const task = { id: "lab", title: "Lab", date, type: "ONCE" as const, startTime: "08:00", createdAt: date, updatedAt: date };
  function Calendar() {
    const [changed, setChanged] = useState(false);
    return <ThemeProvider theme={changed ? lookThemes.night : lookThemes.day}>
      <WeekPage tasks={changed ? [{ ...task, title: "Edited" }] : [task]} setTasks={vi.fn()} />
      <button onClick={() => setChanged(true)}>Change all</button>
    </ThemeProvider>;
  }
  renderWithProviders(<Calendar />);
  const scroller = () => screen.getByTestId("mobile-week-pager").children[1].querySelector(".fc-timegrid-body")!.closest(".fc-scroller")!;
  const initial = scroller();
  initial.scrollTop = 415;
  vi.setSystemTime(new Date("2026-12-04T00:01:00"));
  fireEvent.click(screen.getByText("Change all"));
  expect(initial).toContainElement(screen.getByText("Edited").closest(".calendar-missed"));
  expect(scroller()).toBe(initial);
  expect(initial.scrollTop).toBe(415);
});

it("drives the desktop week and returns to Today without losing the list", async () => {
  setScreenWidth(900);
  await i18n.changeLanguage("en");
  const { container } = renderWithProviders(<WeekPage tasks={[]} setTasks={vi.fn()} />);
  expect(container.querySelector(".fc-header-toolbar")).toBeNull();
  const title = () => container.querySelector("h2")!.textContent;
  const original = title();
  expect(original).toMatch(/Nov.*30.*Dec.*6/);
  expect(screen.queryByRole("button", { name: "Today" })).toBeNull();
  chooseList();
  fireEvent.click(screen.getByLabelText("Next week"));
  expect(title()).toMatch(/Dec.*7.*13/);
  expect(container.querySelector(".fc-daygrid")).toBeVisible();
  fireEvent.click(await screen.findByRole("button", { name: "Today" }));
  expect(title()).toBe(original);
  expect(container.querySelector(".fc-daygrid")).toBeVisible();
  fireEvent.click(screen.getByLabelText("Calendar menu"));
  expect(screen.getByRole("menuitemradio", { name: "List View" })).toHaveAttribute("aria-checked", "true");
  fireEvent.click(screen.getByRole("menuitemradio", { name: "Time Grid" }));
  expect(container.querySelector(".fc-timegrid")).toBeVisible();
});

it("shows missed and urgent all-day tasks before the limit on a phone and opens the day of the rest", async () => {
  setScreenWidth(390);
  await i18n.changeLanguage("en");
  const task = (title: string, date: string, more = {}): Task => ({ id: title, title, type: "ONCE", date, emergency: 5, createdAt: date, updatedAt: date, ...more });
  const past = "2026-12-02", today = "2026-12-03";
  const { container } = renderWithProviders(<><WeekPage setTasks={vi.fn()} tasks={[
    task("Return the books", past), task("Send the form", past),
    ...["A", "B", "C"].map(title => task(title, past, { completedAt: past })),
    task("Answer Mia", today), task("Book a room", today), task("Call the dentist", today, { emergency: 1 }),
  ]} /><Address /></>);
  const day = (date: string) => container.querySelector<HTMLElement>(`.fc-daygrid-day[data-date="${date}"]`)!;
  const names = (date: string) => [...day(date).querySelectorAll<HTMLElement>(".fc-daygrid-event-harness")]
    .filter(entry => entry.style.visibility !== "hidden").map(entry => entry.textContent!.replace(/^(Missed|✓) ?/, ""));
  expect(names(past)).toEqual(["Return the books", "Send the form"]);
  expect(names(today)).toEqual(["Call the dentist", "Answer Mia"]);
  fireEvent.click(within(day(past)).getByText("+1 more"));
  expect(screen.getByTestId("address")).toHaveTextContent("/day?date=" + past);
});

it("draws a 40-day-old open one-time event in gray", async () => {
  setScreenWidth(1280);
  const date = "2026-10-24";
  const { container } = renderWithProviders(<WeekPage tasks={[{ id: "old", title: "Archive",
    type: "ONCE", date, createdAt: date, updatedAt: date }]} setTasks={vi.fn()} />);
  for (let week = 0; week < 6; week++) fireEvent.click(within(container).getByLabelText(i18n.t("week.previousWeek")));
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
  function Calendar() {
    const [theme, setTheme] = useState(lookThemes.day);
    return <ThemeProvider theme={theme}><WeekPage tasks={tasks} setTasks={vi.fn()} />
      <button onClick={() => setTheme(lookThemes.night)}>Change look</button></ThemeProvider>;
  }
  const { container } = renderWithProviders(<Calendar />);
  chooseList();
  fireEvent.click(within(container).getByLabelText(i18n.t("week.previousWeek")));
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
  const displayedWeek = container.querySelector("h2")!.textContent;
  checkCalendar(lookThemes.day);
  checkTasks(lookThemes.day);
  fireEvent.click(event("Open task"));
  const dialog = await screen.findByRole("dialog");
  const titleInput = within(dialog).getByRole("textbox", { name: i18n.t("dialog.taskName") });
  expect(titleInput).toHaveValue("Open task");
  fireEvent.change(titleInput, { target: { value: "Unsaved task name" } });
  fireEvent.click(screen.getByText("Change look"));
  expect(screen.getByRole("dialog")).toBe(dialog);
  expect(titleInput).toBeVisible();
  expect(titleInput).toHaveValue("Unsaved task name");
  expect(container.querySelector("h2")!.textContent).toBe(displayedWeek);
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
