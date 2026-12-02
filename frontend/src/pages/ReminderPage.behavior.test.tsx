import { act, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../tests/test-utils";
import i18n from "../i18n";
import type { Reminder } from "../types";
import { ReminderPage } from "./ReminderPage";

const reminder: Reminder = {
  id: "dentist", title: "Call dentist", content: "Ask about **Friday**", emergency: 3,
  done: false, createdAt: "2026-12-01", updatedAt: "2026-12-01",
};
const writeText = vi.fn<(text: string) => Promise<void>>();

beforeEach(async () => {
  await i18n.changeLanguage("en");
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
  writeText.mockResolvedValue(undefined);
});

afterEach(() => {
  Reflect.deleteProperty(navigator, "clipboard");
  vi.useRealTimers();
  writeText.mockReset();
});

function renderReminders(reminders = [reminder]) {
  return renderWithProviders(<ReminderPage reminders={reminders} setReminders={vi.fn()} />);
}

it("copies a reminder's title and original note", async () => {
  renderReminders();
  const button = screen.getByTestId("reminder-copy-button");
  expect(button).toHaveAccessibleName("Copy title and note");
  await act(async () => fireEvent.click(button));
  expect(writeText).toHaveBeenCalledWith("Call dentist\n\nAsk about **Friday**");
});

it("hides completed reminders", () => {
  renderReminders([{ ...reminder, done: true }]);
  expect(screen.queryByText(reminder.title)).not.toBeInTheDocument();
});

it("places copy before Modify within the card", () => {
  renderReminders();
  const copy = screen.getByTestId("reminder-copy-button");
  const modify = screen.getByRole("button", { name: "Modify" });
  expect(copy.nextElementSibling).toBe(modify);
});

it("shows independent success feedback on each copied card", async () => {
  renderReminders([reminder, { ...reminder, id: "other", title: "Other" }]);
  const [first, second] = screen.getAllByTestId("reminder-copy-button");
  await act(async () => fireEvent.click(first));
  expect(within(first).getByTestId("CheckRoundedIcon")).toBeVisible();
  expect(within(second).getByTestId("ContentCopyRoundedIcon")).toBeVisible();
  await act(async () => fireEvent.click(second));
  expect(within(first).getByTestId("CheckRoundedIcon")).toBeVisible();
  expect(within(second).getByTestId("CheckRoundedIcon")).toBeVisible();
});

it("restores the copy icon 1500 ms after the latest successful click", async () => {
  vi.useFakeTimers();
  renderReminders();
  const button = screen.getByTestId("reminder-copy-button");
  await act(async () => fireEvent.click(button));
  act(() => vi.advanceTimersByTime(1000));
  await act(async () => fireEvent.click(button));
  act(() => vi.advanceTimersByTime(1499));
  expect(within(button).getByTestId("CheckRoundedIcon")).toBeVisible();
  act(() => vi.advanceTimersByTime(1));
  expect(within(button).getByTestId("ContentCopyRoundedIcon")).toBeVisible();
});

it("keeps the copy icon when clipboard access and the fallback fail", async () => {
  writeText.mockRejectedValue(new Error("Denied"));
  renderReminders();
  const button = screen.getByTestId("reminder-copy-button");
  await act(async () => fireEvent.click(button));
  expect(writeText).toHaveBeenCalledOnce();
  expect(within(button).getByTestId("ContentCopyRoundedIcon")).toBeVisible();
});
