import { fireEvent, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import i18n from "../src/i18n";
import { PlanPage } from "../src/pages/PlanPage";
import { renderWithProviders } from "./test-utils";

const state = vi.hoisted(() => ({ offline: false }));
vi.mock("../src/pages/SyllabusImportDialog", () => ({
  get SyllabusImportDialog() {
    if (state.offline) throw new Error("offline");
    return ({ open, stayOnPage, onImportSuccess }: { open: boolean; stayOnPage?: boolean; onImportSuccess: () => void }) =>
      open && <button onClick={onImportSuccess}>{stayOnPage ? "Stays" : "Leaves"}</button>;
  },
}));

const toast = vi.fn();
const reload = vi.fn(async () => {});
function choose() {
  renderWithProviders(<PlanPage tasks={[]} getTasks={() => []} setTasks={() => {}} reloadTasks={reload} showToast={toast}/>);
  fireEvent.click(screen.getByRole("button", { name: "Add or change with AI" }));
  fireEvent.click(screen.getByRole("menuitem", { name: "Course syllabus" }));
}
beforeEach(() => i18n.changeLanguage("en"));

it("says when the syllabus import cannot be loaded", async () => {
  state.offline = true;
  choose();
  await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.stringContaining("couldn't be opened"), "error"));
});

it("opens the syllabus import so that it stays on Plan, and shows the new tasks", async () => {
  state.offline = false;
  choose();
  fireEvent.click(await screen.findByRole("button", { name: "Stays" }));
  expect(reload).toHaveBeenCalledTimes(1);
});
