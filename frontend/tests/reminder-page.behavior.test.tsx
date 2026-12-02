// INPUT: reminder page and reminder fixtures
// OUTPUT: behavior coverage for reminder completion
// EFFECT: Verifies the reminder feature updates reminder state when users mark an item done
import { loadNoteMarkupParser } from "../src/components/loadNoteMarkupParser";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, describe, beforeEach, expect, it, vi } from "vitest";

import { NOTE_COLORS } from "../src/app/noteMarkup";
import i18n from "../src/i18n";
import type { Reminder } from "../src/types";
import { ReminderPage } from "../src/pages/ReminderPage";
import { renderWithProviders } from "./test-utils";
import { setScreenWidth } from "./setup";

beforeAll(async () => { await loadNoteMarkupParser(); });

describe("ReminderPage behavior", () => {
  beforeEach(async () => {
    setScreenWidth(1024);
    await i18n.changeLanguage("en");
  });

  it("marks a reminder as done through the action button", async () => {
    const user = userEvent.setup();
    const reminders: Reminder[] = [
      {
        id: "r1",
        title: "Buy milk",
        content: "",
        emergency: 2,
        done: false,
        createdAt: "2026-04-20T00:00:00.000Z",
        updatedAt: "2026-04-20T00:00:00.000Z",
      },
    ];
    const setReminders = vi.fn();
    const showToast = vi.fn();

    renderWithProviders(
      <ReminderPage reminders={reminders} setReminders={setReminders} showToast={showToast} />
    );

    await user.click(screen.getByRole("button", { name: "Done" }));

    expect(setReminders).toHaveBeenCalledTimes(1);
    const nextReminders = setReminders.mock.calls[0][0] as Reminder[];
    expect(nextReminders[0].done).toBe(true);
    expect(showToast).toHaveBeenCalledWith("Reminder completed");
    expect(showToast).not.toHaveBeenCalledWith("Reminder created");
  });

  it("opens the reminder dialog full-screen on mobile screens", async () => {
    const user = userEvent.setup();
    setScreenWidth(390);

    renderWithProviders(<ReminderPage reminders={[]} setReminders={vi.fn()} />);

    await user.click(screen.getAllByRole("button", { name: "Add Reminder" })[0]);

    expect(screen.getByRole("dialog")).toHaveClass("MuiDialog-paperFullScreen");
  });
});

it("renders the title and note on a reminder card", () => {
  const reminder: Reminder = {
    id: "exam", title: "**Exam** :red[Friday]", content: "Bring *pencils*",
    emergency: 2, done: false, createdAt: "2026-04-20", updatedAt: "2026-04-20",
  };
  renderWithProviders(<ReminderPage reminders={[reminder]} setReminders={vi.fn()} />);
  expect(screen.getByText("Exam").closest("strong")).toBeInTheDocument();
  expect(screen.getByText("Friday")).toHaveStyle({ color: NOTE_COLORS.red });
  expect(screen.getByText("pencils").closest("em")).toBeInTheDocument();
});
