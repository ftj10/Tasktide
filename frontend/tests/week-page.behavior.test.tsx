// INPUT: week page, mocked calendar interactions, and task fixtures
// OUTPUT: behavior coverage for weekly planning actions
// EFFECT: Verifies week-view navigation, delete confirmation, and prefilled date flows
import { expectStorageError, limitStorage } from "./limitedStorage";
import { loadNoteMarkupParser } from "../src/components/loadNoteMarkupParser";
import dayjs from "dayjs";
import { useState } from "react";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, describe, beforeEach, expect, it, vi } from "vitest";

import { ThemeProvider } from "@mui/material/styles";
import { lookThemes } from "../src/app/theme";
import i18n from "../src/i18n";
import { tasksForDate, type PlannerCalendarEvent } from "../src/app/taskLogic";
import { refreshTimeZone } from "../src/app/timeZones";
import { firstMissingEdit } from "../src/app/storage";
import { weekdayISO, weekStartMonday } from "../src/app/date";
import type { Task } from "../src/types";
import { WeekPage } from "../src/pages/WeekPage";
import { readQuestion, renderWithProviders } from "./test-utils";
import { setScreenWidth } from "./setup";

beforeAll(async () => { await loadNoteMarkupParser(); });

const navigateMock = vi.fn();

type MockCalendarProps = {
  locale?: { code: string };
  buttonHints?: { prev: string; next: string };
  events: (PlannerCalendarEvent & { backgroundColor: string; textColor: string })[];
  slotMinTime?: string;
  scrollTime?: string;
  scrollTimeReset?: boolean;
  eventMinHeight?: number;
  displayEventEnd?: boolean;
  dayMaxEvents?: number | false;
  moreLinkClick?: unknown;
  height?: string;
  eventContent?: (info: { event: PlannerCalendarEvent; timeText: string }) => React.ReactNode;
  initialView?: string;
  visibleRange?: {
    start: string;
    end: string;
  };
  headerToolbar?: false | Record<string, string>;
  selectable?: boolean;
  navLinkDayClick?: (date: Date) => void;
  dateClick?: (info: { dateStr: string }) => void;
  select?: (info: {
    startStr: string;
    endStr: string;
    allDay: boolean;
    jsEvent?: Event;
    view: {
      calendar: {
        unselect: () => void;
      };
    };
  }) => void;
  eventClick: (info: {
    event: {
      extendedProps: PlannerCalendarEvent["extendedProps"];
      startStr: string;
    };
  }) => void;
};

const calendarRenderProps: MockCalendarProps[] = [];

vi.mock("react-router-dom", async () => {
  const actual = await vi.importActual<typeof import("react-router-dom")>("react-router-dom");
  return {
    ...actual,
    useNavigate: () => navigateMock,
  };
});

vi.mock("@fullcalendar/react", () => ({
  default: (props: MockCalendarProps) => {
    calendarRenderProps.push(props);
    return (
      <div>
        <div className="fc-col-header-cell"/>
        {props.headerToolbar && <button className="fc-button">Previous week</button>}
        <button type="button" onClick={() => props.navLinkDayClick?.(new Date("2026-04-22T00:00:00"))}>
        jump-day
        </button>
        <button type="button" onClick={() => props.dateClick?.({ dateStr: "2026-04-23T09:00:00" })}>
        blank-slot
        </button>
        {props.selectable ? (
          <button
            type="button"
            onClick={() =>
              props.select?.({
                startStr: "2026-04-24T09:30:00",
                endStr: "2026-04-24T11:00:00",
                allDay: false,
                view: {
                  calendar: {
                    unselect: () => {},
                  },
                },
              })
            }
          >
            select-range
          </button>
        ) : null}
        {props.selectable ? (
          <button
            type="button"
            onClick={() =>
              props.select?.({
                startStr: "2026-04-24T23:30:00",
                endStr: "2026-04-25T01:00:00",
                allDay: false,
                view: {
                  calendar: {
                    unselect: () => {},
                  },
                },
              })
            }
          >
            select-range-cross-day
          </button>
        ) : null}
        {props.events.map((event) => (
          <button
            key={event.id}
            type="button"
            onClick={() =>
              props.eventClick({
                event: {
                  extendedProps: event.extendedProps,
                  startStr: event.start,
                },
              })
            }
          >
            {props.eventContent?.({ event, timeText: "" }) ?? event.title}
          </button>
        ))}
      </div>
    );
  },
}));

describe("WeekPage behavior", () => {
  afterEach(() => vi.useRealTimers());
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-02T12:00:00"));
    setScreenWidth(1024);
    navigateMock.mockReset();
    calendarRenderProps.length = 0;
    await i18n.changeLanguage("en");
  });

  it.each([
    ["09:00", undefined, "9:00 AM – 10:00 AM", "9:00 AM"],
    ["23:30", undefined, "11:30 PM – 11:59 PM", "11:30 PM"],
    ["23:30", "23:59", "11:30 PM – 11:59 PM", "11:30 PM – 11:59 PM"],
  ])("shows only real end times in desktop Week for %s to %s", (startTime, endTime, timeText, expected) => {
    const date = dayjs().format("YYYY-MM-DD");
    renderWithProviders(<WeekPage tasks={[{ id: "walk", title: "Walk", type: "ONCE", date, beginDate: date,
      startTime, endTime, createdAt: date, updatedAt: date }]} setTasks={vi.fn()} />);
    const props = calendarRenderProps.find(p => p?.events[0]?.title === "Walk")!;
    renderWithProviders(<div data-testid="label">{props.eventContent!({ event: props.events[0], timeText })}</div>);
    expect(screen.getByTestId("label").textContent).toBe(expected + "Walk");
  });

  it("opens all hours near now, the first timed task or eight, keeping the selected view across pages", () => {
    setScreenWidth(390);
    vi.setSystemTime(new Date("2026-12-02T14:30:00"));
    const date = "2026-12-05";
    const tasks = ["11:30", "03:15"].map(startTime => ({ id: startTime, title: startTime, type: "ONCE" as const,
      date, startTime, createdAt: date, updatedAt: date }));
    renderWithProviders(<WeekPage tasks={tasks} setTasks={vi.fn()} />);
    const pages = calendarRenderProps.slice(-3);
    expect(pages.map(page => page.scrollTime)).toEqual(["08:00:00", "13:30:00", "03:15:00"]);
    for (const page of pages) expect(page).toMatchObject({ slotMinTime: "00:00:00", height: "100%", scrollTimeReset: false });
    const pager = screen.getByTestId("mobile-week-pager");
    vi.spyOn(pager, "getBoundingClientRect").mockReturnValue({ top: window.innerHeight - 240 } as DOMRect);
    fireEvent(window, new Event("resize"));
    expect(pager).toHaveStyle({ height: "320px" });
    fireEvent.click(screen.getByLabelText("Calendar menu"));
    fireEvent.click(screen.getByRole("menuitemradio", { name: "List View", checked: false }));
    fireEvent.click(screen.getByLabelText("Next days"));
    expect(calendarRenderProps.at(-2)).toMatchObject({ visibleRange: pages[2].visibleRange, initialView: "mobileDayGrid" });
    fireEvent.click(screen.getByLabelText("Previous days"));
    expect(calendarRenderProps.at(-2)).toMatchObject({ visibleRange: pages[1].visibleRange, initialView: "mobileDayGrid" });
  });

  it.each([390, 1280])("limits the all-day tasks above the hours and opens Day for the rest only on a phone, at %i", width => {
    setScreenWidth(width);
    calendarRenderProps.length = 0;
    renderWithProviders(<WeekPage tasks={[]} setTasks={vi.fn()} />);
    const props = calendarRenderProps[0];
    expect(props).toMatchObject({ eventMinHeight: 44, displayEventEnd: width === 1280 });
    if (width === 1280) return expect(props).toMatchObject({ dayMaxEvents: false, moreLinkClick: "popover" });
    expect(props.dayMaxEvents).toBe(2);
    expect((props.moreLinkClick as (arg: { date: Date }) => unknown)({ date: new Date("2026-12-02T00:00:00Z") })).toBeTruthy();
    expect(navigateMock).toHaveBeenLastCalledWith("/day?date=2026-12-02");
    fireEvent.click(screen.getByLabelText("Calendar menu"));
    fireEvent.click(screen.getByRole("menuitemradio", { name: "List View" }));
    expect(calendarRenderProps.at(-1)!.dayMaxEvents).toBe(false);
  });

  it("starts at midnight in the first hour and measures space above the bottom bar", () => {
    setScreenWidth(390);
    vi.setSystemTime(new Date("2026-12-02T00:30:00"));
    using observe = vi.spyOn(ResizeObserver.prototype, "observe");
    renderWithProviders(<><WeekPage tasks={[]} setTasks={vi.fn()} /><div className="mobile-bottom-navigation" /></>);
    expect(calendarRenderProps.at(-2)?.scrollTime).toBe("00:00:00");
    const pager = screen.getByTestId("mobile-week-pager");
    const bar = document.querySelector(".mobile-bottom-navigation")!;
    expect(observe).toHaveBeenCalledWith(bar, { box: "border-box" });
    vi.spyOn(pager, "getBoundingClientRect").mockReturnValue({ top: 160 } as DOMRect);
    vi.spyOn(bar, "getBoundingClientRect").mockReturnValue({ height: 65 } as DOMRect);
    fireEvent(window, new Event("resize"));
    expect(pager).toHaveStyle({ height: window.innerHeight - 225 + "px" });
  });

  it("clears held ranges, taps and cancelled edits on phone Add", async () => {
    setScreenWidth(390);
    const user = userEvent.setup();
    const date = "2026-12-03";
    renderWithProviders(<WeekPage tasks={[{ id: "lab", title: "Lab", type: "ONCE", date, startTime: "09:00",
      createdAt: date, updatedAt: date }]} setTasks={vi.fn()} />);
    async function cancel() {
      await user.click(screen.getByRole("button", { name: "Cancel" }));
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    }
    async function fresh(day: string) {
      await user.click(screen.getByRole("button", { name: "Add Task" }));
      await user.click(screen.getByRole("button", { name: "Pick a date" }));
      expect(screen.getByLabelText("Begin date")).toHaveValue(day);
      expect(screen.getByLabelText("Start Time (Optional)")).toHaveValue("");
      expect(screen.getByLabelText("End Time (Optional)")).toHaveValue("");
      expect(screen.getByLabelText("Task name")).toHaveValue("");
      await cancel();
    }
    await user.click(screen.getAllByText("select-range-cross-day")[1]);
    await cancel();
    await fresh("2026-12-02");
    await user.click(screen.getByText("Lab"));
    await cancel();
    await user.click(screen.getAllByText("blank-slot")[1]);
    await fresh("2026-12-02");
    await user.click(screen.getByLabelText("Next days"));
    await fresh("2026-12-04");
  });

  it.each([390, 1280])("groups only single-day finished all-day entries, including series, at %i", width => {
    setScreenWidth(width);
    const date = "2026-12-01";
    const base = { type: "ONCE" as const, date, completedAt: date, createdAt: date, updatedAt: date };
    const tasks: Task[] = [
      { ...base, id: "d", title: "Done once" },
      { ...base, id: "r", title: "Routine", type: "RECURRING", beginDate: date, completedAt: null,
        recurrence: { frequency: "DAILY", until: date }, occurrenceOverrides: { [date]: { completedAt: date } } },
      { ...base, id: "long", title: "Trip", date: "2026-11-30", endDate: date },
      { ...base, id: "single", title: "Single", date: "2026-11-30" },
      { ...base, id: "m", title: "Missed one", completedAt: null },
      { ...base, id: "t", title: "Timed", startTime: "12:00" },
    ];
    renderWithProviders(<WeekPage tasks={tasks} setTasks={vi.fn()} />);
    for (const title of ["Trip", "Single", "Missed one", "Timed"]) expect(screen.getByText(title)).toBeVisible();
    expect(screen.queryByText("Routine")).toBeNull();
    expect(screen.queryByText("Done once")).toBeNull();
    fireEvent.click(screen.getByText("2 done"));
    expect(navigateMock).toHaveBeenCalledWith("/day?date=" + date);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("asks for delete confirmation before removing a task", async () => {
    const user = userEvent.setup();
    const task: Task = {
      id: "t1",
      title: "Design review",
      type: "TEMPORARY",
      date: dayjs().format("YYYY-MM-DD"),
      emergency: 3,
      createdAt: "2026-04-20T00:00:00.000Z",
      updatedAt: "2026-04-20T00:00:00.000Z",
    };
    const setTasks = vi.fn();

    renderWithProviders(<WeekPage tasks={[task]} setTasks={setTasks} />);

    await user.click(screen.getByRole("button", { name: "Design review" }));
    await user.click(screen.getByRole("button", { name: "Delete" }));

    expect(screen.getByText('Delete "Design review"?')).toBeInTheDocument();
    expect(setTasks).not.toHaveBeenCalled();

    const confirmDialog = screen.getByRole("dialog", { name: "Confirm" });
    await readQuestion();
    await user.click(within(confirmDialog).getByRole("button", { name: "Delete" }));

    expect(setTasks).toHaveBeenCalledWith([]);
  });

  it("lets recurring task deletion target only one week occurrence", async () => {
    const user = userEvent.setup();
    const recurringTask: Task = {
      id: "repeat-week-delete",
      title: "Weekly review",
      type: "RECURRING",
      beginDate: "2026-04-20",
      emergency: 3,
      createdAt: "2026-04-20T00:00:00.000Z",
      updatedAt: "2026-04-20T00:00:00.000Z",
      recurrence: {
        frequency: "WEEKLY",
        interval: 1,
        weekdays: [3],
        until: null,
      },
    };
    const setTasks = vi.fn();

    renderWithProviders(<WeekPage tasks={[recurringTask]} setTasks={setTasks} />);

    await user.click(screen.getByRole("button", { name: "Weekly review" }));
    await user.click(screen.getByRole("button", { name: "Delete" }));
    await readQuestion();
    await user.click(screen.getByRole("button", { name: "This day only" }));

    const confirmDialog = screen.getByRole("dialog", { name: "Confirm" });
    await readQuestion();
    await user.click(within(confirmDialog).getByRole("button", { name: "Delete" }));

    expect(setTasks).toHaveBeenCalledTimes(1);
    const nextTasks = setTasks.mock.calls[0][0] as Task[];
    const deletedDate = Object.keys(nextTasks[0].occurrenceOverrides ?? {})[0];
    expect(deletedDate).toBeTruthy();
    expect(tasksForDate(nextTasks, deletedDate)).toEqual([]);
    expect(tasksForDate(nextTasks, dayjs(deletedDate).add(7, "day").format("YYYY-MM-DD"))).toHaveLength(1);
    expect(nextTasks[0].occurrenceOverrides?.[deletedDate]?.deleted).toBe(true);
  });

  it("jumps to Today when a week date header is clicked", async () => {
    const user = userEvent.setup();

    renderWithProviders(<WeekPage tasks={[]} setTasks={vi.fn()} />);

    await user.click(screen.getByRole("button", { name: "jump-day" }));

    expect(navigateMock).toHaveBeenCalledWith("/day?date=2026-04-22");
  });

  it("opens the help walkthrough from the week header", async () => {
    const user = userEvent.setup();

    renderWithProviders(<WeekPage tasks={[]} setTasks={vi.fn()} />);

    await user.click(screen.getByLabelText("Calendar menu"));
    await user.click(screen.getByRole("menuitem", { name: "Add a task in Week" }));

    expect(navigateMock).toHaveBeenCalledWith("/help?topic=add-in-week");
  });

  it("uses the clicked blank week date as the default date for a new task", async () => {
    const user = userEvent.setup();
    const setTasks = vi.fn();

    renderWithProviders(<WeekPage tasks={[]} setTasks={setTasks} />);

    await user.click(screen.getByRole("button", { name: "blank-slot" }));
    await user.click(screen.getByRole("button", { name: "Add Task" }));
    await user.type(screen.getByLabelText("Task name"), "Blank slot task");
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(setTasks).toHaveBeenCalledTimes(1);
    const savedTasks = setTasks.mock.calls[0][0] as Task[];
    expect(savedTasks[0].date).toBe("2026-04-23");
  });

  it.each(["day", "night"] as const)("uses %s Week frame and column colors at both widths", look => {
    const theme = lookThemes[look];
    for (const width of [390, 1280]) {
      setScreenWidth(width);
      const view = renderWithProviders(<ThemeProvider theme={theme}><WeekPage tasks={[]} setTasks={vi.fn()} /></ThemeProvider>);
      expect(screen.getByLabelText(width === 390 ? "Previous days" : "Previous week")).toHaveStyle({ height: "44px", width: "44px" });
      const heads = view.container.querySelectorAll(".fc-col-header-cell");
      expect(heads.length).toBeGreaterThan(0);
      for (const head of heads) {
        expect(head).toHaveStyle({ backgroundColor: theme.palette.inset });
        expect(head.closest(".MuiPaper-root")).toHaveStyle({ borderColor: theme.palette.calendarLine });
      }
      view.unmount();
    }
  });

  it("uses time grid as the default week view on desktop and mobile", () => {
    renderWithProviders(<WeekPage tasks={[]} setTasks={vi.fn()} />);

    const latestDesktopCalendar = calendarRenderProps.at(-1)!;
    expect(latestDesktopCalendar.initialView).toBe("timeGridWeek");

    calendarRenderProps.length = 0;
    setScreenWidth(390);
    renderWithProviders(<WeekPage tasks={[]} setTasks={vi.fn()} />);

    const latestMobileCalendars = calendarRenderProps.slice(-3);
    expect(latestMobileCalendars[0].initialView).toBe("mobileTimeGrid");
  });

  it("renders one-time multi-day all-day tasks across the whole date range in week view", () => {
    const weekStart = dayjs(weekStartMonday(dayjs()));
    const beginDate = weekStart.add(1, "day").format("YYYY-MM-DD");
    const endDate = weekStart.add(3, "day").format("YYYY-MM-DD");
    const endPlusOne = weekStart.add(4, "day").format("YYYY-MM-DD");

    renderWithProviders(
      <WeekPage
        tasks={[
          {
            id: "range-1",
            title: "Conference",
            type: "ONCE",
            beginDate,
            endDate,
            date: beginDate,
            createdAt: `${beginDate}T00:00:00.000Z`,
            updatedAt: `${beginDate}T00:00:00.000Z`,
          },
        ]}
        setTasks={vi.fn()}
      />
    );

    const latestDesktopCalendar = calendarRenderProps.at(-1)!;
    const renderedEvent = latestDesktopCalendar.events.find((event) => event.id === "range-1");

    expect(renderedEvent).toMatchObject({
      start: beginDate,
      end: endPlusOne,
      allDay: true,
    });
  });

  it("switches the calendar and phone dates with the language", async () => {
    setScreenWidth(390);
    renderWithProviders(<WeekPage tasks={[]} setTasks={vi.fn()} />);
    expect(screen.getAllByText("Nov 30 - Dec 3")[0]).toBeInTheDocument();
    await act(async () => { await i18n.changeLanguage("zh"); });
    expect(calendarRenderProps.at(-1)?.locale?.code).toBe("zh-cn");
    expect(calendarRenderProps.at(-1)?.buttonHints).toEqual({ prev: "上一周", next: "下一周" });
    expect(screen.getAllByText("11月30日 - 12月3日")[0]).toBeInTheDocument();
    await act(async () => { await i18n.changeLanguage("en"); });
    expect(calendarRenderProps.at(-1)?.locale).toBeUndefined();
    expect(calendarRenderProps.at(-1)?.buttonHints).toEqual({ prev: "Previous week", next: "Next week" });
    expect(screen.getAllByText("Nov 30 - Dec 3")[0]).toBeInTheDocument();
  });

  it("rolls mobile week view from a 3-day page into the next week's 4-day page", () => {
    setScreenWidth(390);

    renderWithProviders(<WeekPage tasks={[]} setTasks={vi.fn()} />);

    const latestCalendarProps = calendarRenderProps.slice(-3);
    const pageLengths = latestCalendarProps.map((item) =>
      dayjs(item.visibleRange!.end).diff(dayjs(item.visibleRange!.start), "day")
    );

    expect(latestCalendarProps).toHaveLength(3);
    expect(pageLengths.filter((length) => length === 3).length).toBeGreaterThanOrEqual(1);
    expect(pageLengths.filter((length) => length === 4).length).toBeGreaterThanOrEqual(1);
    expect(latestCalendarProps[0]!.visibleRange!.end).toBe(latestCalendarProps[1]!.visibleRange!.start);
    expect(latestCalendarProps[1]!.visibleRange!.end).toBe(latestCalendarProps[2]!.visibleRange!.start);
    expect(latestCalendarProps[0]!.headerToolbar).toBe(false);
    expect(latestCalendarProps[1]!.headerToolbar).toBe(false);
    expect(latestCalendarProps[2]!.headerToolbar).toBe(false);
  });

  it("advances only one mobile page after a swipe settles", () => {
    vi.useFakeTimers();
    setScreenWidth(390);

    renderWithProviders(<WeekPage tasks={[]} setTasks={vi.fn()} />);
    const initialCalendarProps = calendarRenderProps.slice(-3);
    act(() => {
      vi.advanceTimersByTime(100);
    });

    const pager = screen.getByTestId("mobile-week-pager");
    Object.defineProperty(pager, "clientWidth", {
      configurable: true,
      value: 100,
    });

    Object.defineProperty(pager, "scrollLeft", {
      configurable: true,
      writable: true,
      value: 190,
    });
    act(() => {
      fireEvent.scroll(pager, { target: { scrollLeft: 190 } });
    });
    pager.scrollLeft = 195;
    act(() => {
      fireEvent.scroll(pager, { target: { scrollLeft: 195 } });
    });

    act(() => {
      vi.advanceTimersByTime(150);
    });

    const latestCalendarProps = calendarRenderProps.slice(-3);
    expect(latestCalendarProps[1]!.visibleRange).toMatchObject(initialCalendarProps[2]!.visibleRange!);
  });

  it("offers mobile Add alongside time-range creation", async () => {
    setScreenWidth(390);
    const user = userEvent.setup();

    renderWithProviders(<WeekPage tasks={[]} setTasks={vi.fn()} />);

    expect(screen.getByRole("button", { name: "Add Task" })).toBeVisible();

    await user.click(screen.getByLabelText("Calendar menu"));
    await user.click(screen.getByRole("menuitemradio", { name: "Time Grid", checked: true }));
    await user.click(screen.getAllByRole("button", { name: "select-range" })[0]);

    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByLabelText("Begin date")).toHaveValue("2026-04-24");
    expect(screen.getByLabelText("End date")).toHaveValue("2026-04-24");
    expect(screen.getByLabelText("Start Time (Optional)")).toHaveValue("09:30");
    expect(screen.getByLabelText("End Time (Optional)")).toHaveValue("11:00");
  });

  it("keeps the lifted finger from also clicking in the dialog it just opened", async () => {
    setScreenWidth(390);
    const user = userEvent.setup();
    renderWithProviders(<WeekPage tasks={[]} setTasks={vi.fn()} />);
    await user.click(screen.getByLabelText("Calendar menu"));
    await user.click(screen.getByRole("menuitemradio", { name: "Time Grid", checked: true }));
    const jsEvent = new Event("touchend", { cancelable: true });
    act(() => calendarRenderProps.at(-1)!.select!({
      startStr: "2026-04-24T09:30:00", endStr: "2026-04-24T11:00:00", allDay: false, jsEvent,
      view: { calendar: { unselect: () => {} } },
    }));

    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(jsEvent.defaultPrevented).toBe(true);
  });

  it("prefills and saves the end date when a mobile week selection crosses into the next day", async () => {
    setScreenWidth(390);
    const user = userEvent.setup();
    const setTasks = vi.fn();

    renderWithProviders(<WeekPage tasks={[]} setTasks={setTasks} />);

    await user.click(screen.getByLabelText("Calendar menu"));
    await user.click(screen.getByRole("menuitemradio", { name: "Time Grid", checked: true }));
    await user.click(screen.getAllByRole("button", { name: "select-range-cross-day" })[0]);

    expect(screen.getByLabelText("Begin date")).toHaveValue("2026-04-24");
    expect(screen.getByLabelText("End date")).toHaveValue("2026-04-25");
    expect(screen.getByLabelText("Start Time (Optional)")).toHaveValue("23:30");
    expect(screen.getByLabelText("End Time (Optional)")).toHaveValue("01:00");

    await user.type(screen.getByLabelText("Task name"), "Overnight work");
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(setTasks).toHaveBeenCalledTimes(1);
    const savedTasks = setTasks.mock.calls[0][0] as Task[];
    expect(savedTasks[0]).toMatchObject({
      title: "Overnight work",
      beginDate: "2026-04-24",
      endDate: "2026-04-25",
      startTime: "23:30",
      endTime: "01:00",
    });
  });

  it("uses the occurrence override time for recurring events in the calendar", () => {
    const occurrenceStart = dayjs(weekStartMonday(dayjs())).add(1, "day");
    const occurrenceDate = occurrenceStart.format("YYYY-MM-DD");
    const recurringTask: Task = {
      id: "recurring-1",
      title: "Team sync",
      type: "RECURRING",
      beginDate: occurrenceDate,
      recurrence: {
        frequency: "WEEKLY",
        interval: 1,
        weekdays: [weekdayISO(occurrenceStart)],
        until: null,
      },
      occurrenceOverrides: {
        [occurrenceDate]: {
          title: "Team sync - moved",
          startTime: "14:30",
          endTime: "15:15",
        },
      },
      createdAt: "2026-04-20T00:00:00.000Z",
      updatedAt: "2026-04-20T00:00:00.000Z",
    };

    renderWithProviders(<WeekPage tasks={[recurringTask]} setTasks={vi.fn()} />);

    const latestDesktopCalendar = calendarRenderProps.at(-1)!;
    const event = latestDesktopCalendar.events.find((item) => item.id === `recurring-1::${occurrenceDate}`)!;

    expect(event.title).toBe("Team sync - moved");
    expect(event.start).toBe(`${occurrenceDate}T14:30:00`);
    expect(event.end).toBe(`${occurrenceDate}T15:15:00`);
  });
});

it("provides a plain fallback calendar title and keeps the raw occurrence title", () => {
  const date = dayjs().format("YYYY-MM-DD");
  const title = "**Exam** :red[Friday]";
  const task: Task = {
    id: "exam", title, type: "ONCE", date, beginDate: date,
    createdAt: date, updatedAt: date,
  };
  setScreenWidth(1024);
  renderWithProviders(<WeekPage tasks={[task]} setTasks={vi.fn()} />);
  const [event] = calendarRenderProps.at(-1)!.events;
  expect(event.title).toBe("Exam Friday");
  expect(event.extendedProps.task?.title).toBe(title);
});

it("renders title markup inside the week calendar event", () => {
  const date = dayjs().format("YYYY-MM-DD");
  renderWithProviders(<WeekPage tasks={[{
    id: "exam", title: "**Exam** :red[Friday]", type: "ONCE", date, beginDate: date,
    createdAt: date, updatedAt: date,
  }]} setTasks={vi.fn()} />);
  expect(screen.getByText("Exam").closest("strong")).toBeInTheDocument();
  expect(screen.getByText("Friday").closest("[style]")?.getAttribute("style")).toContain("var(--note-red)");
});

it("shows a task whose time cannot be read as an all-day task", () => {
  const day = dayjs().format("YYYY-MM-DD");
  const task = (id: string, startTime: string, endTime: string): Task => ({ id, title: id, type: "ONCE", date: day, beginDate: day, endDate: day, startTime, endTime, createdAt: day, updatedAt: day });
  calendarRenderProps.length = 0;
  renderWithProviders(<WeekPage tasks={[task("bad", "9:00 AM", "soon"), task("open", "09:00", "soon")]} setTasks={vi.fn()} />);
  const events = calendarRenderProps[calendarRenderProps.length - 1].events;
  expect(events.find(event => event.title === "bad")).toMatchObject({ allDay: true });
  expect(events.find(event => event.title === "open")).toMatchObject({ allDay: false, start: day + "T09:00:00", end: day + "T10:00:00" });
});

it("opens the shared walkthrough from the week header on a phone", () => {
  setScreenWidth(390);
  renderWithProviders(<WeekPage tasks={[]} setTasks={vi.fn()} />);
  fireEvent.click(screen.getByLabelText("Calendar menu"));
  fireEvent.click(screen.getByRole("menuitem", { name: "Add a task in Week" }));
  expect(navigateMock).toHaveBeenLastCalledWith("/help?topic=add-in-week");
  setScreenWidth(1024);
});

it("keeps every day of a multi-day task whose time cannot be read", () => {
  const day = dayjs().format("YYYY-MM-DD"), last = dayjs().add(2, "day").format("YYYY-MM-DD");
  calendarRenderProps.length = 0;
  renderWithProviders(<WeekPage tasks={[{ id: "trip", title: "Trip", type: "ONCE", date: day, beginDate: day, endDate: last, startTime: "9:00 AM", createdAt: day, updatedAt: day }]} setTasks={vi.fn()} />);
  expect(calendarRenderProps[calendarRenderProps.length - 1].events.find(event => event.title === "Trip"))
    .toMatchObject({ allDay: true, start: day, end: dayjs().add(3, "day").format("YYYY-MM-DD") });
});

it.each([1280, 390, 320])("renders the look on timed and all-day events at %i px", width => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-03T12:00:00"));
  setScreenWidth(width);
  try {
    const date = "2026-12-02";
    const tasks: Task[] = ["Timed", "All day", "Finished", "Lecture"].map((title, i) => ({
      type: "ONCE", date: i === 3 ? "2026-12-04" : date, id: title, title, emergency: 1,
      startTime: i === 0 ? "10:00" : "", completedAt: i >= 2 ? date : null,
      trackCompletion: i !== 3, createdAt: date, updatedAt: date,
    }));
    renderWithProviders(<WeekPage tasks={tasks} setTasks={vi.fn()} />);
    for (const title of ["Timed", "All day"]) {
      expect(screen.getByRole("button", { name: new RegExp("Missed.*" + title) })).toBeVisible();
    }
    expect(screen.getByRole("button", { name: /Done.*Finished/ })).toBeVisible();
    const events = calendarRenderProps.flatMap(calendar => calendar.events);
    expect(events.find(event => event.title === "Lecture")?.backgroundColor).toBe(lookThemes.day.palette.urgency[1].fill);
    expect(events.find(event => event.title === "Finished")?.backgroundColor).toBe(lookThemes.day.palette.pastFill);
  } finally { vi.useRealTimers(); }
});

it("opens the finished Week occurrence and saves this day untouched", () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-03T12:00:00"));
  try {
    const date = "2026-12-02";
    const series: Task = { id: "series", title: "Base", type: "RECURRING", beginDate: date,
      recurrence: { frequency: "DAILY", interval: 1 }, createdAt: date, updatedAt: date,
      occurrenceOverrides: { [date]: { title: "Guest", startTime: "11:00", location: "Library",
        description: "Bring ID", completedAt: date } } };
    const save = vi.fn();
    renderWithProviders(<WeekPage tasks={[series]} setTasks={save} />);
    fireEvent.click(screen.getByRole("button", { name: /Done.*Guest/ }));
    for (const value of ["Guest", "Bring ID", "11:00", "Library"]) expect(screen.getByDisplayValue(value)).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    fireEvent.click(screen.getByRole("button", { name: "This day only" }));
    expect(save).toHaveBeenCalledWith([series]);
  } finally { vi.useRealTimers(); }
});

it.each(["one-time task", "Entire series", "This day only"])("handles a missing Week edit with %s", scope => {
  const owner = "student-" + scope.toLowerCase().replaceAll(" ", "-");
  localStorage.setItem("tasktide_username", owner);
  const date = dayjs().format("YYYY-MM-DD");
  const task: Task = { id: "a", title: "Report", type: "ONCE", date, createdAt: date, updatedAt: date,
    ...(scope !== "one-time task" && { type: "RECURRING", beginDate: date, recurrence: { frequency: "DAILY", until: date } }) };
  const save = vi.fn();
  const toast = vi.fn();
  let refresh!: (tasks: Task[]) => void;
  function Host() {
    const [tasks, setTasks] = useState([task]);
    refresh = setTasks;
    return <WeekPage tasks={tasks} setTasks={save} showToast={toast} />;
  }
  renderWithProviders(<Host />);
  fireEvent.click(screen.getByRole("button", { name: "Report" }));
  act(() => refresh([]));
  fireEvent.change(screen.getByLabelText("Task name"), { target: { value: "Edited on Week" } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  if (scope !== "one-time task") fireEvent.click(screen.getByRole("button", { name: scope }));
  const edit = firstMissingEdit(owner);
  expect(save).not.toHaveBeenCalled();
  if (scope === "This day only") {
    expect(edit).toBeUndefined();
    expect(toast.mock.calls).toEqual([["This task was deleted.", "info"]]);
  } else {
    expect(edit).toMatchObject({ title: "Edited on Week", parentId: null, type: task.type });
    expect(edit?.id).not.toBe(task.id);
    expect(toast.mock.calls).toEqual([["Some task changes could not be saved.", "warning"]]);
  }
});

it("keeps the week editor open when storage cannot keep the missing edit", () => {
  const owner = "student-storage-full";
  localStorage.setItem("tasktide_username", owner);
  const date = dayjs().format("YYYY-MM-DD");
  const task: Task = { id: "a", title: "Report", type: "ONCE", date, createdAt: date, updatedAt: date };
  const save = vi.fn();
  const toast = vi.fn();
  const visibility = vi.fn();
  let refresh!: (tasks: Task[]) => void;
  function Host() {
    const [tasks, setTasks] = useState([task]);
    refresh = setTasks;
    return <WeekPage tasks={tasks} setTasks={save} showToast={toast} onTaskDialogVisibilityChange={visibility} />;
  }
  renderWithProviders(<Host />);
  fireEvent.click(screen.getByRole("button", { name: "Report" }));
  act(() => refresh([]));
  fireEvent.change(screen.getByLabelText("Task name"), { target: { value: "Edited on Week" } });
  const message = "This device's storage is full. This change could not be saved.";
  const write = limitStorage(0);
  try {
    expectStorageError(() => fireEvent.click(screen.getByRole("button", { name: "Save" })), message);
    expect(visibility).toHaveBeenLastCalledWith(true);
    expect(screen.getByLabelText("Task name")).toHaveValue("Edited on Week");
    expect(toast.mock.calls).toEqual([[message, "error"]]);
    expect(firstMissingEdit(owner)).toBeUndefined();
  } finally {
    write.mockRestore();
  }
});

it.each([false, true])("preserves a live completion while saving from Week, repeating=%s", recurring => {
  const date = dayjs().format("YYYY-MM-DD");
  const tomorrow = dayjs().add(1, "day").format("YYYY-MM-DD");
  const task: Task = { id: "a", title: "Calendar title", type: recurring ? "RECURRING" : "ONCE",
    date, beginDate: date, createdAt: date, updatedAt: date,
    recurrence: { frequency: recurring ? "DAILY" : "NONE", interval: 1, until: date } };
  let live = [{ ...task, title: "Latest title" }];
  const save = vi.fn();
  renderWithProviders(<WeekPage tasks={[task]} getTasks={() => live} setTasks={save} />);
  fireEvent.click(screen.getByRole("button", { name: "Calendar title" }));
  expect(screen.getByDisplayValue("Latest title")).toBeVisible();
  live = [{ ...live[0], ...(recurring ? { occurrenceOverrides: { [tomorrow]: { completedAt: date } } } : { completedAt: date }) }];
  fireEvent.change(screen.getByLabelText("Task name"), { target: { value: "Edited title" } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  if (recurring) fireEvent.click(screen.getByRole("button", { name: "Entire series" }));
  expect(save.mock.lastCall![0][0]).toMatchObject({ title: "Edited title", ...(recurring
    ? { occurrenceOverrides: { [tomorrow]: { completedAt: date } } } : { completedAt: date }) });
});

it("refreshes Week looks after midnight and keeps the end time with a blank end date", () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  setScreenWidth(1280);
  vi.setSystemTime(new Date("2026-12-02T23:59:00"));
  try {
    const date = "2026-12-02";
    const task: Task = { id: "a", title: "Seminar", type: "ONCE", date, endDate: "",
      startTime: "10:00", endTime: "12:00", createdAt: date, updatedAt: date };
    const tasks = [task];
    renderWithProviders(<WeekPage tasks={tasks} setTasks={vi.fn()} />);
    expect(calendarRenderProps.at(-1)?.events[0].end).toBe(date + "T12:00:00");
    const event = screen.getByRole("button", { name: "Seminar" });
    vi.setSystemTime(new Date("2026-12-03T00:01:00"));
    fireEvent.click(event);
    expect(event).toHaveTextContent("Missed");
  } finally { vi.useRealTimers(); }
});

it("deletes one day from the live series and reports a task that is already gone", () => {
  const date = dayjs().format("YYYY-MM-DD");
  const series: Task = { id: "a", title: "Series", type: "RECURRING", beginDate: date,
    recurrence: { frequency: "DAILY", until: date }, createdAt: date, updatedAt: date };
  let live: Task[] = [series];
  const save = vi.fn();
  const toast = vi.fn();
  const open = () => renderWithProviders(<WeekPage tasks={[series]} getTasks={() => live} setTasks={save} showToast={toast} />);
  const first = open();
  const remove = () => {
    fireEvent.click(screen.getByRole("button", { name: "Series" }));
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    fireEvent.click(screen.getByRole("button", { name: "This day only" }));
  };
  const confirm = () => fireEvent.click(within(screen.getByRole("dialog", { name: "Confirm" })).getByRole("button", { name: "Delete" }));
  remove();
  live = [{ ...series, title: "Renamed" }, { ...series, id: "new" }];
  confirm();
  expect(save).toHaveBeenCalledExactlyOnceWith([
    expect.objectContaining({ title: "Renamed", occurrenceOverrides: { [date]: expect.objectContaining({ deleted: true }) } }), live[1],
  ]);
  first.unmount();
  live = [series];
  open();
  remove();
  live = [];
  confirm();
  expect(save).toHaveBeenCalledTimes(1);
  expect(toast).toHaveBeenLastCalledWith("This task was deleted.", "info");
});

it.each(["save", "delete", "confirm"])("changes nothing for this day only once the task stopped repeating, at %s", step => {
  const date = dayjs().format("YYYY-MM-DD");
  const series: Task = { id: "a", title: "Series", type: "RECURRING", beginDate: date,
    recurrence: { frequency: "DAILY", until: date }, createdAt: date, updatedAt: date };
  let live: Task[] = [series];
  const save = vi.fn();
  const toast = vi.fn();
  renderWithProviders(<WeekPage tasks={[series]} getTasks={() => live} setTasks={save} showToast={toast} />);
  const once = () => { live = [{ ...series, type: "ONCE", date, recurrence: undefined, completedAt: date }]; };
  fireEvent.click(screen.getByRole("button", { name: "Series" }));
  if (step !== "confirm") once();
  fireEvent.change(screen.getByLabelText("Task name"), { target: { value: "Edited" } });
  fireEvent.click(screen.getByRole("button", { name: step === "save" ? "Save" : "Delete" }));
  fireEvent.click(screen.getByRole("button", { name: "This day only" }));
  if (step === "confirm") {
    once();
    fireEvent.click(within(screen.getByRole("dialog", { name: "Confirm" })).getByRole("button", { name: "Delete" }));
  }
  expect(save).not.toHaveBeenCalled();
  expect(toast).toHaveBeenLastCalledWith("This item was changed on another device. Your edit wasn't saved.", "info");
});

it("keeps one series after a double click on Entire series", () => {
  const date = dayjs().format("YYYY-MM-DD");
  let live: Task[] = [{ id: "a", title: "Series", type: "RECURRING", beginDate: date,
    recurrence: { frequency: "DAILY", until: date }, createdAt: date, updatedAt: date }];
  renderWithProviders(<WeekPage tasks={live} getTasks={() => live} setTasks={next => { live = next; }} />);
  fireEvent.click(screen.getByRole("button", { name: "Series" }));
  fireEvent.change(screen.getByLabelText("Task name"), { target: { value: "Edited" } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  const series = screen.getByRole("button", { name: "Entire series" });
  fireEvent.click(series);
  fireEvent.click(series);
  expect(live.map(task => task.title)).toEqual(["Edited"]);
});

it.each([["22:35", "01:35", "01:00:00"], ["04:10", "07:10", "06:00:00"]])(
  "starts the week grid at the earliest visible full hour for %s Vancouver", (startTime, localTime, gridStart) => {
    setScreenWidth(1024);
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-01-14T12:00:00"));
    const spy = vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions")
      .mockReturnValue({ ...Intl.DateTimeFormat().resolvedOptions(), timeZone: "America/Toronto" });
    refreshTimeZone();
    try {
      const date = dayjs(weekStartMonday(dayjs())).format("YYYY-MM-DD");
      const task: Task = { id: "trip", title: "Trip", type: "ONCE", date, startTime, timeZone: "America/Vancouver",
        createdAt: date, updatedAt: date };
      const outside = { ...task, id: "outside", startTime: "21:00", date: dayjs(date).add(8, "day").format("YYYY-MM-DD") };
      renderWithProviders(<WeekPage tasks={[task, outside]} setTasks={vi.fn()}/>);
      const calendar = calendarRenderProps.at(-1)!;
      expect(calendar.events.find(event => event.id === task.id)?.start).toMatch(new RegExp(localTime));
      expect(calendar.slotMinTime).toBe(gridStart);
    } finally {
      vi.useRealTimers();
      spy.mockRestore();
      refreshTimeZone();
    }
  },
);

it.each([
  ["2026-01-14", "22:00", "01:00:00", "00:00:00"],
  ["2026-01-11", "22:00", "01:00:00", "00:00:00"],
  ["2026-01-14", "21:00", "00:00:00", "06:00:00"],
  ["2026-01-14", "03:00", "06:00:00", "00:00:00"],
  ["2026-01-14", "14:00", "17:00:00", "06:00:00"],
])("sets the week grid for a Vancouver task starting %s and ending at %s", (date, endTime, localEnd, gridStart) => {
  setScreenWidth(1024);
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-01-14T12:00:00"));
  const spy = vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions")
    .mockReturnValue({ ...Intl.DateTimeFormat().resolvedOptions(), timeZone: "America/Toronto" });
  refreshTimeZone();
  try {
    const nextDate = dayjs(date).add(1, "day").format("YYYY-MM-DD");
    const task: Task = { id: "trip", title: "Trip", type: "ONCE", date, startTime: "20:00",
      endDate: endTime < "20:00" ? nextDate : date, endTime, timeZone: "America/Vancouver",
      createdAt: date, updatedAt: date };
    renderWithProviders(<WeekPage tasks={[task]} setTasks={vi.fn()} />);
    const calendar = calendarRenderProps.at(-1)!;
    expect(calendar.events[0]).toMatchObject({
      start: date + "T23:00:00",
      end: nextDate + "T" + localEnd,
    });
    expect(calendar.slotMinTime).toBe(gridStart);
  } finally {
    vi.useRealTimers();
    spy.mockRestore();
    refreshTimeZone();
  }
});

it("saves the travelled schedule that was open when the Week task changed", async () => {
  await i18n.changeLanguage("en");
  setScreenWidth(1024);
  const spy = vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions")
    .mockReturnValue({ ...Intl.DateTimeFormat().resolvedOptions(), timeZone: "America/Toronto" });
  refreshTimeZone();
  try {
    const date = dayjs().format("YYYY-MM-DD");
    const schedule = { date, beginDate: date, endDate: date, startTime: "14:00", endTime: "15:00",
      timeZone: "America/Los_Angeles" };
    const task: Task = { ...schedule, id: "a", title: "Trip", type: "ONCE", createdAt: date, updatedAt: date };
    const save = vi.fn();
    let arrive!: (tasks: Task[]) => void;
    function Host() {
      const [tasks, setTasks] = useState([task]);
      arrive = setTasks;
      return <WeekPage tasks={tasks} setTasks={save} />;
    }

    renderWithProviders(<Host />);
    fireEvent.click(screen.getByRole("button", { name: "Trip" }));
    expect(screen.getByDisplayValue("17:00")).toBeVisible();
    act(() => arrive([{ ...task, startTime: "14:30" }]));
    expect(calendarRenderProps.at(-1)?.events[0].start).toBe(date + "T17:30:00");
    expect(screen.getByDisplayValue("17:00")).toBeVisible();
    fireEvent.change(screen.getByLabelText("Task name"), { target: { value: "Renamed" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(save).toHaveBeenCalledWith([expect.objectContaining({ ...schedule, title: "Renamed" })]);
  } finally {
    spy.mockRestore();
    refreshTimeZone();
  }
});

it("draws a shifted Sunday through Monday and edits the original day's event", async () => {
  await i18n.changeLanguage("en");
  setScreenWidth(1024);
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-01-14T12:00"));
  const spy = vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions")
    .mockReturnValue({ ...Intl.DateTimeFormat().resolvedOptions(), timeZone: "America/Toronto" });
  refreshTimeZone();
  try {
    const date = "2026-01-11";
    const task: Task = { id: "r", title: "Lab", type: "RECURRING", beginDate: date, startTime: "20:00",
      endTime: "22:00", timeMode: "follow", timeZone: "America/Vancouver", recurrence: { frequency: "DAILY", until: "2026-01-12" },
      occurrenceOverrides: { "2026-01-12": { title: "Guest", startTime: "22:00", endTime: "23:00" } },
      createdAt: date, updatedAt: date };
    const save = vi.fn();
    renderWithProviders(<WeekPage tasks={[task]} setTasks={save}/>);
    const calendar = calendarRenderProps.at(-1)!;
    expect(calendar.events[0]).toMatchObject({ start: "2026-01-11T23:00:00", end: "2026-01-12T01:00:00" });
    expect(calendar.slotMinTime).toBe("00:00:00");
    expect(calendar.events[1]).toMatchObject({ start: "2026-01-13T01:00:00", id: "r::2026-01-12" });
    fireEvent.click(screen.getByRole("button", { name: /Guest/ }));
    fireEvent.change(screen.getByDisplayValue("22:00"), { target: { value: "22:30" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByText("Editing occurrence on 2026-01-13")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "This day only" }));
    expect(save.mock.lastCall?.[0][0].occurrenceOverrides).toEqual({ "2026-01-12": { title: "Guest", startTime: "22:30", endTime: "23:00" } });
    fireEvent.click(await screen.findByRole("button", { name: "Add Task" }));
    expect(await screen.findByLabelText("Begin date")).toHaveValue("2026-01-13");
  } finally { vi.useRealTimers(); spy.mockRestore(); refreshTimeZone(); }
});

it("lists overnight repeats in one day in mobile Week list view", async () => {
  await i18n.changeLanguage("en");
  setScreenWidth(390);
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-01-14T12:00"));
  const spy = vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions")
    .mockReturnValue({ ...Intl.DateTimeFormat().resolvedOptions(), timeZone: "America/Toronto" });
  refreshTimeZone();
  try {
    const date = "2026-01-14";
    renderWithProviders(<WeekPage tasks={[{ id: "r", type: "RECURRING", title: "Lab", beginDate: date, createdAt: date, updatedAt: date,
      recurrence: { frequency: "DAILY", until: date }, timeMode: "follow", timeZone: "America/Vancouver", startTime: "20:00", endTime: "22:00" },
      { id: "k", type: "RECURRING", title: "Tea", beginDate: date, createdAt: date, updatedAt: date,
        recurrence: { frequency: "DAILY", until: date }, startTime: "09:00", endTime: "10:00" }]} setTasks={vi.fn()}/>);
    fireEvent.click(screen.getByLabelText("Calendar menu"));
    fireEvent.click(screen.getByRole("menuitemradio", { name: "List View", checked: false }));
    expect(screen.getByText("11:00 PM – 1:00 AM")).toBeVisible();
    expect(screen.getAllByText(/ – /)).toHaveLength(1);
    expect(calendarRenderProps.at(-2)?.events.find(event => event.title === "Lab")?.end).toBe("2026-01-14T23:59:59");
  } finally { vi.useRealTimers(); spy.mockRestore(); refreshTimeZone(); setScreenWidth(1024); }
});

it.each([undefined, "soon"])("extends a timed multi-day task through its last day with end time %s", endTime => {
  const day = dayjs().format("YYYY-MM-DD");
  const last = dayjs().add(2, "day").format("YYYY-MM-DD");
  const task: Task = { id: "trip", title: "Trip", type: "ONCE", date: day, beginDate: day, endDate: last,
    startTime: "09:00", endTime, createdAt: day, updatedAt: day };
  renderWithProviders(<WeekPage tasks={[task, { ...task, id: "late", title: "Late", startTime: "23:30", endDate: day }]} setTasks={vi.fn()} />);
  const events = calendarRenderProps.at(-1)!.events;
  expect(events.find(event => event.title === "Late")?.end).toBe(day + "T23:59:00");
  expect(events.find(event => event.title === "Trip")?.end).toBe(last + "T23:59:00");
});
