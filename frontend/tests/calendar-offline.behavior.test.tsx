// INPUT: the app without a connection, on a device that never loaded Week
// OUTPUT: behavior coverage for the Calendar view switch
// EFFECT: Verifies Day stays reachable when another calendar view cannot load
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import { setScreenWidth } from "./setup";
import { TodayPage } from "../src/pages/TodayPage";
import App from "../src/App";
import i18n from "../src/i18n";
import { LATEST_RELEASE_ID } from "../src/app/releaseNotes";
import { saveCachedTasks, setAuth } from "../src/app/storage";
import { renderWithProviders } from "./test-utils";

vi.mock("../src/pages/WeekPage", () => ({
  get WeekPage() { throw new TypeError("Failed to fetch dynamically imported module"); },
}));

it("switches to Day when Week cannot load", async () => {
  await i18n.changeLanguage("en");
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("offline")));
  localStorage.setItem("release-notes-seen:tom", LATEST_RELEASE_ID);
  localStorage.setItem("tasktide:onboarding:v1.18.4", "done");
  setAuth("tom", "USER");
  const day = new Intl.DateTimeFormat("en-CA").format(new Date());
  saveCachedTasks([{ id: "a", title: "Saved here", type: "ONCE", date: day, beginDate: day, endDate: day, createdAt: day, updatedAt: day }]);
  renderWithProviders(<App />, "/week");
  expect(await screen.findByText("This page isn't available offline. Go back online to load it.")).toBeVisible();
  const views = screen.getByRole("navigation", { name: "Calendar views" });
  fireEvent.click(within(views).getByRole("link", { name: "Day" }));
  expect(await screen.findByRole("checkbox", { name: "Saved here" })).toBeEnabled();
});

const failed = vi.hoisted(() => vi.fn());
vi.mock("../src/components/DayTimeline", () => ({
  get default() { failed(); throw new TypeError("Failed to fetch dynamically imported module"); },
}));

it("keeps the timed list usable while the timeline loads and after it fails", async () => {
  setScreenWidth(1280);
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    const date = "2026-12-02";
    const save = vi.fn();
    renderWithProviders(<TodayPage tasks={[{ id: "a", type: "ONCE", title: "Offline", date,
      startTime: "09:00", createdAt: date, updatedAt: date }]} setTasks={save} />, "/day?date=" + date);
    expect(screen.getByRole("heading", { name: "With a time 1" })).toBeVisible();
    await waitFor(() => expect(failed).toHaveBeenCalled());
    fireEvent.click(screen.getByRole("checkbox", { name: "Offline" }));
    expect(save.mock.lastCall?.[0][0].completedAt).toBeTruthy();
  } finally { error.mockRestore(); setScreenWidth(1024); }
});
