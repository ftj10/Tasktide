// INPUT: the app without a connection, on a device that never loaded Week
// OUTPUT: behavior coverage for the Calendar view switch
// EFFECT: Verifies Day stays reachable when another calendar view cannot load
import { fireEvent, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";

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
