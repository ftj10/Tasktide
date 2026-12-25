import { fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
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
      expect(screen.getByText("Lecture").closest(".fc-event")).toHaveStyle({ backgroundColor: "#e5e7eb" });
      expect(screen.getByText("Filed").closest(".fc-event")).toHaveTextContent("✓");
      for (const { title } of tasks.slice(0, 2)) {
        const event = (await screen.findByText(title)).closest(".fc-event");
        expect(event).toHaveClass("calendar-missed");
        expect(event).toHaveStyle({ outline: "2px solid #881337", outlineOffset: "-2px",
          boxShadow: "inset 0 0 0 3px #fff" });
        expect(event).toHaveTextContent(lang === "zh" ? "未完成" : "Missed");
        expect(event).toHaveStyle({ backgroundColor: "#ef4444" });
      }
      const finished = (await screen.findByText("Submitted")).closest(".fc-event")!;
      expect(finished).toHaveStyle({ backgroundColor: "#e5e7eb" });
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
  expect((await screen.findByText("Archive")).closest(".fc-event")).toHaveStyle({ backgroundColor: "#e5e7eb" });
});
