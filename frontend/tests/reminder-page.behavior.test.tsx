// INPUT: reminder page and reminder fixtures
// OUTPUT: behavior coverage for reminder completion
// EFFECT: Verifies the reminder feature updates reminder state when users mark an item done
import { useState } from "react";
import { loadNoteMarkupParser } from "../src/components/loadNoteMarkupParser";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, describe, beforeEach, expect, it, vi } from "vitest";

import { ThemeProvider } from "@mui/material/styles";
import { lookThemes } from "../src/app/theme";
import i18n from "../src/i18n";
import type { Reminder } from "../src/types";
import { ReminderPage } from "../src/pages/ReminderPage";
import { renderWithProviders } from "./test-utils";
import { setReducedMotion, setScreenWidth } from "./setup";

beforeAll(async () => { await loadNoteMarkupParser(); });
beforeEach(() => setScreenWidth(1024));
afterEach(() => vi.restoreAllMocks());

const milk = { id: "milk", title: "Milk", content: "", emergency: 5, done: false,
  createdAt: "2026-12-30", updatedAt: "2026-12-30" };

function pointer(target: Element, type: string, x: number, y = 40, pointerType = "touch", pointerId = 1) {
  fireEvent(target, Object.assign(new MouseEvent(type, { bubbles: true, clientX: x, clientY: y }), { pointerType, pointerId }));
}

function mobileCard(width = 390) {
  setScreenWidth(width);
  const save = vi.fn();
  renderWithProviders(<ReminderPage reminders={[milk]} setReminders={save} />);
  const title = screen.getByText("Milk");
  return { save, title };
}

it("hides Done until a full slide opens the actions without finishing", () => {
  const { title, save } = mobileCard();
  expect(screen.queryByRole("button", { name: "Done" })).toBeNull();
  pointer(title, "pointerdown", 40);
  pointer(title, "pointermove", 380);
  pointer(title, "pointerup", 380);
  expect(screen.getByRole("button", { name: "Done" })).toBeVisible();
  expect(save).not.toHaveBeenCalled();
});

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
      <ReminderPage getReminders={() => [{ ...reminders[0], content: "Latest" }]} reminders={reminders} setReminders={setReminders} showToast={showToast} />
    );

    await user.click(arrow("Buy milk"));
    await user.click(screen.getByRole("button", { name: "Done" }));

    expect(setReminders).toHaveBeenCalledTimes(1);
    const nextReminders = setReminders.mock.calls[0][0] as Reminder[];
    expect(nextReminders[0]).toMatchObject({ done: true, content: "Latest" });
    expect(showToast).toHaveBeenCalledWith("Reminder completed", "success", { actionLabel: "Undo", durationMs: 5000, onAction: expect.any(Function) });
    expect(showToast).not.toHaveBeenCalledWith("Reminder created");
  });

  it("opens the reminder dialog full-screen on mobile screens", async () => {
    const user = userEvent.setup();
    setScreenWidth(390);

    renderWithProviders(<ReminderPage reminders={[]} setReminders={vi.fn()} />);

    await user.click(button("Add"));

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
  expect(screen.getByText("Friday").closest("[style]")?.getAttribute("style")).toContain("var(--note-red)");
  expect(screen.getByText("pencils").closest("em")).toBeInTheDocument();
});

it("keeps an edited reminder in its place", async () => {
  const user = userEvent.setup();
  const rows = ["First", "Second"].map(title => ({ id: title, title, content: "", emergency: 5, done: false,
    createdAt: "2026-04-20", updatedAt: "2026-04-20" }));
  const setReminders = vi.fn();
  renderWithProviders(<ReminderPage reminders={rows} setReminders={setReminders} />);
  await user.click(arrow("First"));
  await user.click(button("Edit"));
  await user.click(screen.getByRole("button", { name: "Save" }));
  expect(setReminders.mock.calls[0][0].map((row: Reminder) => row.id)).toEqual(["First", "Second"]);
});

it.each(["day", "night"] as const)("uses the %s priority flags and keeps finished reminders hidden", look => {
  const theme = lookThemes[look];
  const reminder = { id: "open", title: "Open", content: "", done: false, emergency: 2, createdAt: "2026-12-01", updatedAt: "2026-12-01" };
  renderWithProviders(<ThemeProvider theme={theme}><ReminderPage reminders={[reminder, { ...reminder, emergency: 1, id: "urgent", title: "First" }, milk, { ...reminder, id: "old", title: "Old", done: true }]} setReminders={vi.fn()} /></ThemeProvider>);
  expect(screen.queryByText("Old")).toBeNull();
  expect(screen.queryByTestId("NotificationsActiveOutlinedIcon")).toBeNull();
  expect(screen.getAllByRole("heading").map(el => el.textContent)).toEqual(["First", "Open", "Milk"]);
  expect(screen.getAllByTestId("FlagIcon")).toHaveLength(2);
  expect(screen.getByRole("img", { name: /Urgent/ })).toHaveStyle({ color: theme.palette.flag });
  expect(screen.getByRole("img", { name: /High/ })).toHaveStyle({ color: theme.palette.urgency[2].line });
  expect(document.querySelector(".MuiChip-root")).toBeNull();
});

const button = (name: string) => screen.getByRole("button", { name });
const arrow = (title = "Milk") => button("Actions for " + title);

describe.each([200, 264])("with a %i px tray", width => {
  it.each([30, 23, 24, 5, 320])("opens on a right slide of at least 24 px (moved %i px)", distance => {
    const { title, save } = mobileCard();
    const tray = screen.getByTestId("reminder-copy-button").parentElement!;
    Object.defineProperty(tray, "offsetWidth", { value: width });
    expect(tray).toHaveAttribute("inert");
    expect(tray).toHaveAttribute("aria-hidden", "true");
    pointer(title, "pointerdown", 40);
    pointer(title, "pointermove", 40, 41);
    pointer(title, "pointermove", 40 + distance);
    pointer(title, "pointerup", 40 + distance);
    expect(arrow()).toHaveAttribute("aria-expanded", String(distance >= 24));
    expect(save).not.toHaveBeenCalled();
    if (distance >= 24) {
      expect(tray).not.toHaveAttribute("inert");
      expect(Array.from(tray.children, el => el.textContent)).toEqual(["Done", "Add to Plan", "Copy", "Edit"]);
    }
  });

  it.each([23, 24])("slides left %i px from an action button", distance => {
    const { save } = mobileCard();
    fireEvent.click(arrow());
    const done = button("Done");
    Object.defineProperty(done.parentElement!, "offsetWidth", { value: width });
    pointer(done, "pointerdown", 100);
    pointer(done, "pointermove", 100 - distance);
    pointer(done, "pointerup", 100 - distance);
    expect(arrow()).toHaveAttribute("aria-expanded", String(distance < 24));
    expect(save).not.toHaveBeenCalled();
  });
});

it.each([false, true])("keeps the starting state after sliding back to 23 px (open %s)", open => {
  const { title, save } = mobileCard();
  if (open) fireEvent.click(arrow());
  const copy = screen.getByTestId("reminder-copy-button");
  Object.defineProperty(copy.parentElement!, "offsetWidth", { value: 200 });
  const target = open ? copy : title;
  const direction = open ? -1 : 1;
  pointer(target, "pointerdown", 190);
  pointer(target, "pointermove", 190 + direction * 150);
  pointer(target, "pointermove", 190 + direction * 23);
  pointer(target, "pointerup", 190 + direction * 23);
  expect(arrow()).toHaveAttribute("aria-expanded", String(open));
  expect(save).not.toHaveBeenCalled();
});

describe.each(["touch", "pen"])("%s reminder slides", pointerType => {
  it.each([
    { direction: "left and down at 30 degrees", dx: -42, dy: 24, closes: true },
    { direction: "left and down at 45 degrees", dx: -34, dy: 34, closes: true },
    { direction: "left and down at 60 degrees", dx: -24, dy: 42, closes: true },
    { direction: "down", dx: 0, dy: 24, closes: true },
    { direction: "up", dx: 0, dy: -24, closes: true },
    { direction: "right", dx: 40, dy: 24, closes: false },
    { direction: "right and down equally", dx: 24, dy: 24, closes: false },
    { direction: "down 23 px", dx: 0, dy: 23, closes: false },
  ])("handles an open reminder slide $direction", ({ dx, dy, closes }) => {
    const { title } = mobileCard();
    fireEvent.click(arrow());
    pointer(title, "pointerdown", 190, 40, pointerType);
    pointer(title, "pointermove", 190 + dx, 40 + dy, pointerType);
    pointer(title, "pointerup", 190 + dx, 40 + dy, pointerType);
    expect(arrow()).toHaveAttribute("aria-expanded", String(!closes));
    expect(fireEvent.click(title)).toBe(false);
  });

  it("follows only the horizontal movement of a slide that starts downward and curves left", () => {
    setReducedMotion(false);
    try {
      const { title } = mobileCard();
      fireEvent.click(arrow());
      const tray = button("Done").parentElement!;
      Object.defineProperty(tray, "offsetWidth", { value: 200 });
      const surface = arrow().parentElement!;
      pointer(title, "pointerdown", 190, 40, pointerType);
      pointer(title, "pointermove", 190, 54, pointerType);
      expect(surface.style.transform).toBe("translateX(200px)");
      pointer(title, "pointermove", 166, 56, pointerType);
      expect(surface.style.transform).toBe("translateX(176px)");
      pointer(title, "pointerup", 166, 56, pointerType);
      expect(arrow()).toHaveAttribute("aria-expanded", "false");
    } finally {
      act(() => setReducedMotion(true));
    }
  });

  it.each([false, true])("accepts a right-edge slide only when open (open %s)", open => {
    const { title } = mobileCard(402);
    if (open) fireEvent.click(arrow());
    pointer(title, "pointerdown", 381, 40, pointerType);
    pointer(title, "pointermove", 340, 40, pointerType);
    pointer(title, "pointerup", 340, 40, pointerType);
    expect(arrow()).toHaveAttribute("aria-expanded", "false");
    expect(fireEvent.click(title)).toBe(!open);
  });

  it("leaves the left edge free on an open reminder", () => {
    const { title } = mobileCard();
    fireEvent.click(arrow());
    pointer(title, "pointerdown", 23, 40, pointerType);
    pointer(title, "pointermove", 23, 80, pointerType);
    pointer(title, "pointerup", 23, 80, pointerType);
    expect(arrow()).toHaveAttribute("aria-expanded", "true");
    expect(fireEvent.click(title)).toBe(true);
  });
});

it.each([
  { width: 899, open: false, touchAction: "pan-y pinch-zoom" },
  { width: 899, open: true, touchAction: "pinch-zoom" },
  { width: 900, open: true, touchAction: "auto" },
])("uses $touchAction at $width px (open $open)", ({ width, open, touchAction }) => {
  setScreenWidth(width);
  renderWithProviders(<ReminderPage reminders={[milk]} setReminders={vi.fn()} />);
  if (open) fireEvent.click(arrow());
  const card = arrow().closest(".MuiCard-root")!;
  expect(getComputedStyle(card).getPropertyValue("touch-action")).toBe(touchAction);
});

it.each([899, 900])("lays out the four reminder actions at %i px", async width => {
  const mobile = width < 900;
  setScreenWidth(width);
  userEvent.setup();
  const now = vi.spyOn(performance, "now").mockReturnValue(1000);
  const save = vi.fn();
  const content = Array.from({ length: 30 }, (_, index) => `- [ ] Item ${index + 1}`).join("\n");
  renderWithProviders(<ReminderPage reminders={[{ ...milk, content }]} setReminders={save} />);
  fireEvent.click(arrow());
  expect(arrow()).toHaveFocus();
  now.mockReturnValue(1500);

  const done = button("Done");
  const tray = done.parentElement!;
  const card = tray.parentElement!;
  expect(getComputedStyle(card).overflow).toBe(mobile ? "clip" : "hidden");
  expect(getComputedStyle(card.parentElement!.parentElement!).overflowX).toBe("clip");
  expect(getComputedStyle(tray).alignSelf).toBe(mobile ? "stretch" : "center");
  const labels = ["Done", "Add to Plan", "Copy", "Edit"];
  expect(Array.from(tray.children, action => action.textContent)).toEqual(mobile ? labels : labels.reverse());
  expect(done).toHaveClass("MuiButton-containedSuccess");
  const barInset = document.createElement("span").style;
  barInset.bottom = "calc(64px + min(env(safe-area-inset-bottom), 12px))";
  for (const action of tray.children) {
    const icon = action.querySelector("svg")!;
    expect(getComputedStyle(action).flexDirection).toBe(mobile ? "column" : "row");
    expect(getComputedStyle(action).justifyContent).toBe("center");
    if (mobile) {
      const content = icon.parentElement!;
      expect(content.parentElement).toBe(action);
      expect(content.textContent).toBe(action.textContent);
      const style = getComputedStyle(content);
      expect(style.position).toBe("sticky");
      expect(style.top).toBe("64px");
      expect(barInset.bottom).not.toBe("");
      expect(style.bottom).toBe(barInset.bottom);
    } else {
      expect(icon.parentElement).toBe(action);
    }
  }

  const copy = button("Copy title and note");
  copy.focus();
  fireEvent.click(copy);
  expect(await screen.findByText("Copied!")).toHaveAttribute("aria-live", "polite");
  expect(copy).toHaveFocus();
  fireEvent.click(done);
  expect(save.mock.calls[0][0][0]).toMatchObject({ done: true });
});

it.each(["vertical", "edge", "mouse", "pointercancel", "lostpointercapture", "second"])("ignores %s gestures", reason => {
  const { title } = mobileCard();
  const type = reason === "mouse" ? "mouse" : "touch";
  pointer(title, "pointerdown", reason === "edge" ? 23 : 40, 40, type);
  if (reason === "vertical") pointer(title, "pointermove", 45, 51);
  pointer(title, "pointermove", 350, 40, type);
  if (reason === "second") pointer(document.body, "pointerdown", 100, 50, "touch", 2);
  if (reason.endsWith("capture") || reason === "pointercancel") pointer(arrow().parentElement!, reason, 350);
  pointer(title, "pointerup", 350, 40, type);
  expect(arrow()).toHaveAttribute("aria-expanded", "false");
});

it("restores an open card on cancellation and blocks clicks following a pen slide", async () => {
  setScreenWidth(390);
  const save = vi.fn();
  renderWithProviders(<ReminderPage reminders={[{ ...milk, content: "- [ ] Buy\n[shop](https://example.org)" }]} setReminders={save} />);
  const box = await screen.findByRole("checkbox");
  pointer(box, "pointerdown", 40, 40, "pen");
  pointer(box, "pointermove", 350, 40, "pen");
  pointer(box, "pointerup", 350, 40, "pen");
  fireEvent.click(box);
  expect(fireEvent.click(screen.getByRole("link"))).toBe(false);
  fireEvent.doubleClick(screen.getByText("Milk"));
  expect(screen.queryByRole("textbox", { name: "Note" })).toBeNull();
  expect(save).not.toHaveBeenCalled();
  pointer(arrow(), "pointerdown", 350);
  pointer(arrow(), "pointermove", 40);
  pointer(arrow(), "pointercancel", 40);
  expect(arrow()).toHaveAttribute("aria-expanded", "true");
});

it("opens only one desktop tray and closes by arrow, Escape, outside press or note editing", () => {
  setScreenWidth(900);
  renderWithProviders(<ReminderPage reminders={[milk, { ...milk, id: "two", title: "Tea" }]} setReminders={vi.fn()} />);
  fireEvent.click(arrow());
  expect(arrow()).toHaveFocus();
  expect(Array.from(button("Done").parentElement!.children, el => el.textContent)).toEqual(["Edit", "Copy", "Add to Plan", "Done"]);
  fireEvent.click(arrow("Tea"));
  expect(arrow()).toHaveAttribute("aria-expanded", "false");
  button("Done").focus();
  fireEvent.keyDown(button("Done"), { key: "Escape" });
  expect(arrow("Tea")).toHaveFocus();
  expect(arrow("Tea")).toHaveAttribute("aria-expanded", "false");
  fireEvent.click(arrow());
  fireEvent.click(arrow());
  expect(arrow()).toHaveFocus();
  expect(arrow()).toHaveAttribute("aria-expanded", "false");
  fireEvent.click(arrow());
  fireEvent.pointerDown(arrow("Tea"));
  expect(arrow()).toHaveAttribute("aria-expanded", "true");
  fireEvent.click(document.body);
  expect(arrow()).toHaveAttribute("aria-expanded", "false");
  fireEvent.click(arrow());
  fireEvent.doubleClick(screen.getByText("Milk"));
  expect(screen.getByRole("textbox", { name: "Note" })).toBeInTheDocument();
  expect(arrow()).toHaveAttribute("aria-expanded", "false");
});

it("ignores the second tap of a double tap on the arrow of a phone", () => {
  const now = vi.spyOn(performance, "now").mockReturnValue(1000);
  const { save } = mobileCard();
  fireEvent.click(arrow());
  now.mockReturnValue(1300);
  fireEvent.click(button("Done"));
  expect(save).not.toHaveBeenCalled();
  expect(arrow()).toHaveAttribute("aria-expanded", "true");
  now.mockReturnValue(1401);
  fireEvent.click(button("Done"));
  expect(save).toHaveBeenCalledOnce();
});

it("stays open behind the edit window and its priority list", async () => {
  const user = userEvent.setup();
  renderWithProviders(<ReminderPage reminders={[milk]} setReminders={vi.fn()} />);
  await user.click(arrow());
  await user.click(button("Edit"));
  await user.click(screen.getByRole("combobox"));
  fireEvent.click(document.body);
  await user.click(screen.getByRole("option", { name: "Urgent" }));
  await user.click(document.querySelector(".MuiDialog-container")!);
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(arrow()).toHaveAttribute("aria-expanded", "true");
  expect(button("Edit")).toHaveFocus();
});

it("leaves Escape to the edit dialog", async () => {
  const now = vi.spyOn(performance, "now").mockReturnValue(1000);
  mobileCard();
  fireEvent.click(arrow());
  now.mockReturnValue(2000);
  fireEvent.click(button("Edit"));
  fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
  expect(await screen.findByRole("button", { name: "Actions for Milk" })).toHaveAttribute("aria-expanded", "true");
});

it.each(["same", "edited", "open", "gone"])("undo uses the latest reminder when %s", state => {
  let rows = [milk, { ...milk, id: "two", title: "Tea" }];
  const save = vi.fn((next: Reminder[]) => { rows = next; });
  const toast = vi.fn();
  renderWithProviders(<ReminderPage reminders={rows} getReminders={() => rows} setReminders={save} showToast={toast} />);
  fireEvent.click(arrow());
  fireEvent.click(button("Done"));
  expect(rows[0].done).toBe(true);
  if (state === "edited") rows[0] = { ...rows[0], content: "Latest", title: "New", updatedAt: "2027-01-02" };
  if (state === "open") rows[0] = { ...rows[0], done: false };
  if (state === "gone") rows.shift();
  const before = rows.slice();
  toast.mock.calls[0][2].onAction();
  if (state === "gone" || state === "open") {
    expect(save).toHaveBeenCalledOnce();
    if (state === "gone") expect(toast).toHaveBeenLastCalledWith("This reminder no longer exists.", "info");
    else expect(toast).toHaveBeenCalledOnce();
  } else {
    expect(rows).toEqual([{ ...before[0], done: false }, before[1]]);
    expect(save).toHaveBeenCalledTimes(2);
  }
});

it("focuses the next arrow, previous arrow, then empty page button after Done", () => {
  function Page() {
    const [items, setItems] = useState(["Milk", "Tea", "Coffee"].map(title => ({ ...milk, id: title, title })));
    return <ReminderPage reminders={items} setReminders={setItems} />;
  }
  renderWithProviders(<Page />);
  for (const [title, next] of [["Tea", "Coffee"], ["Coffee", "Milk"], ["Milk", ""]]) {
    fireEvent.click(arrow(title));
    fireEvent.click(button("Done"));
    expect(next ? arrow(next) : button("Add Reminder")).toHaveFocus();
    expect(screen.queryByRole("button", { name: "Done" })).toBeNull();
  }
  fireEvent.click(button("Add Reminder"));
  expect(screen.getByRole("textbox", { name: "Add a reminder" })).toHaveFocus();
  expect(screen.queryByRole("dialog")).toBeNull();
});

it.each(["Enter", "Add"])("adds one trimmed reminder with %s and keeps focus", method => {
  const save = vi.fn(), toast = vi.fn();
  renderWithProviders(<ReminderPage reminders={[milk]} setReminders={save} showToast={toast} />);
  const field = screen.getByRole("textbox", { name: "Add a reminder" });
  const title = "牛奶".repeat(200);
  fireEvent.compositionStart(field);
  fireEvent.change(field, { target: { value: " " + title + " " } });
  fireEvent.keyDown(field, { key: "Enter" });
  fireEvent.compositionEnd(field);
  fireEvent.keyDown(field, { key: "Enter", keyCode: 229 });
  expect(save).not.toHaveBeenCalled();
  if (method === "Add") fireEvent.click(button("Add"));
  else fireEvent.keyDown(field, { key: "Enter" });
  fireEvent.keyDown(field, { key: "Enter" });
  expect(save).toHaveBeenCalledOnce();
  expect(save.mock.calls[0][0]).toEqual([milk, expect.objectContaining({ title, emergency: 5, content: "", done: false })]);
  expect(field).toHaveValue("");
  expect(field).toHaveFocus();
  expect(toast).toHaveBeenCalledWith("Reminder created");
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("treats spaces as empty and opens the full window only from Add", () => {
  const { save } = mobileCard();
  const field = screen.getByRole("textbox", { name: "Add a reminder" });
  fireEvent.change(field, { target: { value: "   " } });
  fireEvent.keyDown(field, { key: "Enter" });
  expect(screen.queryByRole("dialog")).toBeNull();
  fireEvent.click(button("Add"));
  expect(screen.getByRole("dialog")).toBeVisible();
  expect(save).not.toHaveBeenCalled();
});

it("slides back from an exposed action without activating it", () => {
  const { save } = mobileCard();
  fireEvent.click(arrow());
  const done = button("Done");
  pointer(done, "pointerdown", 100);
  pointer(done, "pointermove", 30);
  pointer(done, "pointerup", 30);
  fireEvent.click(done);
  expect(save).not.toHaveBeenCalled();
  expect(arrow()).toHaveAttribute("aria-expanded", "false");
});

it.each(["touch", "pen"].flatMap(pointerType => [10, 24].map(distance => ({ pointerType, distance }))))(
  "blocks Done after a $distance px downward $pointerType slide", ({ pointerType, distance }) => {
    const now = vi.spyOn(performance, "now").mockReturnValue(1000);
    const { save } = mobileCard();
    fireEvent.click(arrow());
    const done = button("Done");
    now.mockReturnValue(1500);
    const dx = distance === 10 ? 6 : 0;
    const dy = distance === 10 ? 8 : distance;
    pointer(done, "pointerdown", 100, 40, pointerType);
    pointer(done, "pointermove", 100 + dx, 40 + dy, pointerType);
    pointer(done, "pointerup", 100 + dx, 40 + dy, pointerType);
    expect(fireEvent.click(done)).toBe(false);
    expect(save).not.toHaveBeenCalled();
    expect(arrow()).toHaveAttribute("aria-expanded", String(distance < 24));
  },
);

it.each([true, false])("clamps the moving surface and honors reduced motion %s", reduced => {
  setReducedMotion(reduced);
  try {
    const { title } = mobileCard();
    const tray = screen.getByTestId("reminder-copy-button").parentElement!;
    Object.defineProperty(tray, "offsetWidth", { value: 200 });
    const surface = arrow().parentElement!;
    pointer(title, "pointerdown", 40);
    pointer(title, "pointermove", 100);
    expect(getComputedStyle(surface).transform).toBe(reduced ? "translateX(0px)" : "translateX(60px)");
    pointer(title, "pointermove", 380);
    expect(getComputedStyle(surface).transform).toBe(reduced ? "translateX(0px)" : "translateX(200px)");
    pointer(title, "pointerup", 380);
    expect(getComputedStyle(surface).transition).toBe(reduced ? "none" : "transform 200ms ease-out");
  } finally {
    setReducedMotion(true);
  }
});

it.each([true, false])("reveals the mobile tray during a slide and hides it after closing (reduced motion %s)", reduced => {
  setReducedMotion(reduced);
  try {
    const { title } = mobileCard(899);
    const tray = screen.getByTestId("reminder-copy-button").parentElement!;
    Object.defineProperty(tray, "offsetWidth", { value: 200 });
    expect(tray).not.toBeVisible();

    pointer(title, "pointerdown", 40);
    expect(tray).not.toBeVisible();
    pointer(title, "pointermove", 50);
    expect(tray).toBeVisible();
    expect(getComputedStyle(tray).transition).toBe("none");
    expect(tray).toHaveAttribute("inert");

    pointer(title, "pointermove", 70);
    pointer(title, "pointerup", 70);
    expect(arrow()).toHaveAttribute("aria-expanded", "true");
    expect(tray).toBeVisible();
    expect(getComputedStyle(tray).transition).toBe("none");

    fireEvent.keyDown(arrow(), { key: "Escape" });
    expect(arrow()).toHaveAttribute("aria-expanded", "false");
    expect(getComputedStyle(tray).visibility).toBe("hidden");
    expect(getComputedStyle(tray).transition).toBe(reduced ? "none" : "visibility 0ms linear 200ms");
  } finally {
    act(() => setReducedMotion(true));
  }
});

it("toggles the desktop tray display at 900 px without a visibility transition", () => {
  setReducedMotion(false);
  try {
    mobileCard(900);
    const tray = screen.getByTestId("reminder-copy-button").parentElement!;
    expect(getComputedStyle(tray).display).toBe("none");
    expect(getComputedStyle(tray).visibility).toBe("visible");
    expect(getComputedStyle(tray).transition).toBe("");

    fireEvent.click(arrow());
    expect(getComputedStyle(tray).display).toBe("flex");
    expect(tray).toBeVisible();

    fireEvent.click(arrow());
    expect(getComputedStyle(tray).display).toBe("none");
    expect(getComputedStyle(tray).transition).toBe("");
  } finally {
    act(() => setReducedMotion(true));
  }
});

it("slides from an explanation arrow without toggling it or saving", () => {
  setScreenWidth(390);
  const save = vi.fn();
  renderWithProviders(<ReminderPage reminders={[{ ...milk, content: "Buy\n> Why" }]} setReminders={save} />);
  const target = button("Explanation");
  pointer(target, "pointerdown", 40);
  pointer(target, "pointermove", 350);
  pointer(target, "pointerup", 350);
  fireEvent.click(target);
  expect(arrow()).toHaveAttribute("aria-expanded", "true");
  expect(target).toHaveAttribute("aria-expanded", "false");
  expect(save).not.toHaveBeenCalled();
});

it("copies the original reminder including closed explanations", async () => {
  const user = userEvent.setup();
  const content = "- Buy\n> **Why**\n> More";
  renderWithProviders(<ReminderPage reminders={[{ ...milk, content }]} setReminders={vi.fn()} />);
  await user.click(arrow());
  await user.click(screen.getByTestId("reminder-copy-button"));
  expect(await navigator.clipboard.readText()).toBe("Milk\n\n" + content);
});
