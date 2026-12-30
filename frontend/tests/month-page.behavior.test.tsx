// INPUT: month page and mocked navigation
// OUTPUT: behavior coverage for month-grid navigation
// EFFECT: Verifies the reduced month view keeps the task grid, date navigation, and grid swipe behavior
import { loadNoteMarkupParser } from "../src/components/loadNoteMarkupParser";
import dayjs from "dayjs";
import { fireEvent, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, describe, beforeEach, expect, it, vi } from "vitest";

import { lookThemes } from "../src/app/theme";
import { ThemeProvider, hexToRgb } from "@mui/material/styles";
import i18n from "../src/i18n";
import { MonthPage } from "../src/pages/MonthPage";
import { hoverBackground, renderWithProviders } from "./test-utils";
import { setScreenWidth } from "./setup";

beforeAll(async () => { await loadNoteMarkupParser(); });

const navigateMock = vi.fn();

vi.mock("react-router-dom", async () => {
  const actual = await vi.importActual<typeof import("react-router-dom")>("react-router-dom");
  return {
    ...actual,
    useNavigate: () => navigateMock,
  };
});

describe("MonthPage behavior", () => {
  beforeEach(async () => {
    navigateMock.mockReset();
    setScreenWidth(1024);
    await i18n.changeLanguage("en");
  });

  it("navigates to the selected day route when a calendar cell is clicked", async () => {
    const user = userEvent.setup();
    const todayDate = dayjs().format("YYYY-MM-DD");

    renderWithProviders(<MonthPage tasks={[]} />, `/?date=${todayDate}`);

    await user.click(screen.getByRole("button", { name: todayDate }));

    expect(navigateMock).toHaveBeenCalledWith(`/day?date=${todayDate}`);
  });

  it("seeds the visible month from the selected route date", () => {
    renderWithProviders(<MonthPage tasks={[]} />, "/?date=2026-03-29");

    expect(screen.getByText("March 2026")).toBeInTheDocument();
  });

  it("renders only the month task grid without the extra header controls", () => {
    renderWithProviders(<MonthPage tasks={[]} />);

    expect(screen.getByText(dayjs().format("MMMM YYYY"))).toBeInTheDocument();
    expect(screen.getByText("Jump to Current Month")).toBeInTheDocument();
    expect(screen.getByLabelText("Previous month")).toBeInTheDocument();
    expect(screen.getByLabelText("Next month")).toBeInTheDocument();
    expect(screen.getByTestId("month-grid-surface")).toBeInTheDocument();
  });

  it("changes month when the reduced month grid is swiped vertically on mobile", () => {
    setScreenWidth(390);
    renderWithProviders(<MonthPage tasks={[]} />);

    const swipeSurface = screen.getByTestId("month-grid-surface");

    fireEvent.touchStart(swipeSurface, { touches: [{ clientX: 120, clientY: 260 }] });
    fireEvent.touchMove(swipeSurface, { touches: [{ clientX: 126, clientY: 120 }] });
    fireEvent.touchEnd(swipeSurface);

    expect(screen.getByText(dayjs().add(1, "month").format("MMMM YYYY"))).toBeInTheDocument();
  });

  it("hides month arrow buttons on mobile while keeping the jump button", () => {
    setScreenWidth(390);
    renderWithProviders(<MonthPage tasks={[]} />);

    expect(screen.queryByLabelText("Previous month")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Next month")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Jump to Current Month" })).toBeInTheDocument();
  });

  it("changes month with arrow buttons on desktop", async () => {
    const user = userEvent.setup();
    renderWithProviders(<MonthPage tasks={[]} />);

    await user.click(screen.getByLabelText("Next month"));

    expect(screen.getByText(dayjs().add(1, "month").format("MMMM YYYY"))).toBeInTheDocument();
  });

  it("jumps back to the current month when the month jump button is pressed", async () => {
    const user = userEvent.setup();

    renderWithProviders(<MonthPage tasks={[]} />);

    const swipeSurface = screen.getByTestId("month-grid-surface");
    fireEvent.touchStart(swipeSurface, { touches: [{ clientX: 120, clientY: 260 }] });
    fireEvent.touchMove(swipeSurface, { touches: [{ clientX: 126, clientY: 120 }] });
    fireEvent.touchEnd(swipeSurface);

    await user.click(screen.getByRole("button", { name: "Jump to Current Month" }));

    expect(screen.getByText(dayjs().format("MMMM YYYY"))).toBeInTheDocument();
  });

  it("changes month after opening on a date from the address", () => {
    renderWithProviders(<MonthPage tasks={[]} />, "/month?date=2026-03-29");

    fireEvent.click(screen.getByLabelText("Next month"));
    expect(screen.getByText("April 2026")).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText("Previous month"));
    fireEvent.click(screen.getByLabelText("Previous month"));
    expect(screen.getByText("February 2026")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Jump to Current Month" }));
    expect(screen.getByText(dayjs().format("MMMM YYYY"))).toBeInTheDocument();
  });

  it("does not show a per-day task-count label in month cells", () => {
    renderWithProviders(
      <MonthPage
        tasks={[
          {
            id: "task-1",
            title: "Plan roadmap",
            type: "ONCE",
            date: dayjs().format("YYYY-MM-DD"),
            emergency: 2,
            createdAt: "2026-04-20T00:00:00.000Z",
            updatedAt: "2026-04-20T00:00:00.000Z",
          },
        ]}
      />
    );

    expect(screen.queryByText(/1 tasks?/i)).not.toBeInTheDocument();
  });
});

it("renders title markup in a month calendar cell", () => {
  const date = "2026-04-22";
  renderWithProviders(<MonthPage tasks={[{
    id: "exam", title: "**Exam** :red[Friday]", type: "ONCE", date, beginDate: date,
    createdAt: date, updatedAt: date,
  }]} />, "/?date=2026-04-22");
  expect(screen.getByText("Exam").closest("strong")).toBeInTheDocument();
  expect(screen.getByText("Friday").closest("[style]")?.getAttribute("style")).toContain("var(--note-red)");
});

it("describes yesterday's missed task before three higher priority tasks still running", () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-03T12:00:00"));
  try {
    const date = "2026-12-02";
    const tasks = ["A", "B", "C", "Missed assignment"].map((title, index) => ({
      id: title, title, type: "ONCE" as const, date, endDate: index === 3 ? date : "2026-12-04",
      emergency: index === 3 ? 5 : 1, createdAt: date, updatedAt: date,
    }));
    renderWithProviders(<MonthPage tasks={tasks} />, "/month?date=" + date);
    const cell = screen.getByRole("button", { name: date });
    expect(cell).toHaveAccessibleDescription(/Missed.*Missed assignment.*A.*B.*\+1 more/);
    const chip = cell.querySelector(".MuiTypography-caption");
    expect(chip).toHaveStyle({ outline: `2px solid ${lookThemes.day.palette.missedLine}`, outlineOffset: "-2px", boxShadow: `inset 0 0 0 3px ${lookThemes.day.palette.common.white}` });
    expect(cell.querySelector("svg")).toBeNull();
    expect(cell.firstElementChild?.childElementCount).toBe(1);
  } finally { vi.useRealTimers(); }
});

it("ranks all five looks, preserving priority and title order within a look", () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-03T12:00:00"));
  try {
    const date = "2026-10-24";
    const tasks = [
      { title: "Old" }, { title: "Lecture", trackCompletion: false },
      { title: "Finished", completedAt: date }, { title: "Running", endDate: "2026-12-04" },
      { title: "Miss Z", endDate: "2026-12-02", emergency: 4 },
      { title: "Miss A", endDate: "2026-12-02", emergency: 4 },
      { title: "Urgent", endDate: "2026-12-02", emergency: 1 },
    ].map(task => ({ id: task.title, type: "ONCE" as const, date, createdAt: date, updatedAt: date, ...task }));
    const expected = ["Urgent", "Miss A", "Miss Z", "Running", "Finished", "Lecture", "Old"];
    for (let i = 0; i < expected.length; i++) {
      const remaining = tasks.filter(task => expected.slice(i).includes(task.title));
      const { unmount } = renderWithProviders(<MonthPage tasks={remaining} />, "/month?date=" + date);
      const cell = screen.getByRole("button", { name: date });
      expect(cell).toHaveAccessibleDescription(new RegExp(expected.slice(i, i + 3).join(".*")));
      if (remaining.length > 3) expect(cell).toHaveTextContent("+" + (remaining.length - 3) + " more");
      unmount();
    }
  } finally { vi.useRealTimers(); }
});

it.each([["2026-12-02", "done"], ["2026-12-02", "lecture"], ["2026-10-24", "old"]])(
  "renders the gray Month chip and completion mark for %s %s", (date, kind) => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-03T12:00:00"));
    try {
      renderWithProviders(<MonthPage tasks={[{ id: kind, title: kind, type: "ONCE", date,
        completedAt: kind === "done" ? date : null, trackCompletion: kind !== "lecture",
        createdAt: date, updatedAt: date }]} />, "/month?date=" + date);
      const chip = screen.getByText(kind, { exact: true, selector: "[data-src-start]" }).closest(".MuiTypography-caption")!;
      expect(chip).toHaveStyle({ backgroundColor: lookThemes.day.palette.pastFill });
      if (kind === "done") {
        expect(chip.querySelector('[aria-hidden=true]')).toHaveTextContent("✓");
        expect(screen.getByText("Done", { exact: true })).toHaveStyle({ position: "absolute", width: "1px" });
      } else {
        expect(chip).toHaveTextContent(new RegExp("^" + kind + "$"));
      }
    } finally { vi.useRealTimers(); }
  }
);

it("lists an overnight repetition only in the starting cell with the local end", async () => {
  const { refreshTimeZone } = await import("../src/app/timeZones");
  const spy = vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions")
    .mockReturnValue({ ...Intl.DateTimeFormat().resolvedOptions(), timeZone: "America/Toronto" });
  refreshTimeZone();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-01-14T12:00"));
  try {
    const date = "2026-01-14";
    renderWithProviders(<MonthPage tasks={[{ id: "r", type: "RECURRING", title: "Lab", beginDate: date, createdAt: date, updatedAt: date,
      recurrence: { frequency: "DAILY", until: date }, timeMode: "follow", timeZone: "America/Vancouver", startTime: "20:00", endTime: "22:00" }]}/>);
    expect(document.getElementById("tasks-" + date)).toHaveTextContent("11:00 PM – 1:00 AM");
    expect(document.getElementById("tasks-2026-01-15")).not.toHaveTextContent("Lab");
  } finally { vi.useRealTimers(); spy.mockRestore(); refreshTimeZone(); }
});

it.each(["day", "night"] as const)("keeps neighboring days and open chips readable in %s", look => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-03T12:00:00"));
  try {
    const theme = lookThemes[look];
    const { palette } = theme;
    const tasks = ["Next", "Open", "Missed", "Finished", "Past"].map((title, index) => ({
      id: title, type: "ONCE" as const, title, date: ["2027-01-01", "2026-12-04", "2026-12-02", "2026-12-01", "2026-12-01"][index],
      emergency: 2, completedAt: title === "Finished" ? "2026-12-01" : null, trackCompletion: title !== "Past",
      createdAt: "2026-11-29", updatedAt: "2026-11-29",
    }));
    renderWithProviders(<ThemeProvider theme={theme}><MonthPage tasks={tasks} /></ThemeProvider>, "/month?date=2026-12-15");
    expect.soft(screen.getByText(i18n.t("month.weekdays.sun"))).toHaveStyle({
      backgroundColor: look === "day" ? "#e6f5f7" : "#34407f",
    });
    const cell = screen.getByRole("button", { name: "2027-01-01" });
    expect(hoverBackground(cell)).toBe(hexToRgb(palette.inset));
    expect(cell.querySelector(".MuiTypography-body2")).toHaveStyle({ color: palette.text.secondary });
    const chip = (name: string) => screen.getByText(name, { selector: "[data-src-start]" }).closest(".calendar-chip");
    expect(chip("Next")).toHaveStyle({ backgroundColor: palette.urgency[2].neighbor, color: palette.urgencyText });
    expect(chip("Open")).toHaveStyle({ backgroundColor: palette.urgency[2].fill, color: palette.urgencyText });
    expect(chip("Missed")).toHaveStyle({ backgroundColor: palette.urgency[2].fill, outline: `2px solid ${palette.missedLine}` });
    for (const title of ["Finished", "Past"]) {
      expect(chip(title)).toHaveStyle({ backgroundColor: palette.pastFill, color: palette.pastInk });
    }
    expect(chip("Finished")).toHaveTextContent("✓");
  } finally { vi.useRealTimers(); }
});
