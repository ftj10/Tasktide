import { ThemeProvider } from "@mui/material/styles";
import { lookThemes } from "../src/app/theme";
import { StrictMode, useState } from "react";
import type { Task } from "../src/types";
import userEvent from "@testing-library/user-event";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { expect, it, vi } from "vitest";
import i18n from "../src/i18n";
import { TodayPage } from "../src/pages/TodayPage";
import { ReminderPage } from "../src/pages/ReminderPage";
import { renderWithProviders } from "./test-utils";

const reminder = { id: "r", title: "Reminder title", content: "**Review**", done: false,
  emergency: 2, createdAt: "2026-12-02", updatedAt: "2026-12-02" };

function setup(content = reminder.content) {
  const setReminders = vi.fn();
  renderWithProviders(<ReminderPage reminders={[{ ...reminder, content }]} setReminders={setReminders} />);
  return setReminders;
}

it("double-clicks a desktop card Note to edit its raw source", async () => {
  setup();
  fireEvent.doubleClick(await screen.findByText("Review"));
  expect(screen.getByRole("textbox", { name: i18n.t("note.label") })).toHaveValue("**Review**");
});

it("maps a styled text click to its position in the raw source", async () => {
  setup();
  const span = await screen.findByText("Review");
  const range = document.createRange();
  range.setStart(span.firstChild!, 3);
  Object.defineProperty(document, "caretRangeFromPoint", { configurable: true, value: () => range });
  try {
    fireEvent.doubleClick(span);
    expect((screen.getByRole("textbox", { name: i18n.t("note.label") }) as HTMLTextAreaElement).selectionStart).toBe(5);
  } finally {
    Reflect.deleteProperty(document, "caretRangeFromPoint");
  }
});

function openFromTitle() {
  fireEvent.doubleClick(screen.getByText(reminder.title));
  return screen.getByRole("textbox", { name: i18n.t("note.label") }) as HTMLTextAreaElement;
}

it.each(["blur", "Ctrl+Enter", "Cmd+Enter"])("saves a changed reminder once with %s", action => {
  const save = setup();
  const field = openFromTitle();
  expect(field.selectionStart).toBe(reminder.content.length);
  fireEvent.change(field, { target: { value: "new text" } });
  if (action !== "blur") fireEvent.keyDown(field, { key: "Enter", ctrlKey: action === "Ctrl+Enter", metaKey: action === "Cmd+Enter" });
  if (action === "blur") act(() => field.blur());
  else fireEvent.blur(field);
  fireEvent(window, new Event("pagehide"));
  expect(save).toHaveBeenCalledTimes(1);
  expect(save.mock.calls[0][0][0]).toMatchObject({ content: "new text" });
  expect(screen.queryByRole("textbox", { name: i18n.t("note.label") })).toBeNull();
});

it("discards a draft on Escape even when blur follows", () => {
  const save = setup();
  const field = openFromTitle();
  fireEvent.change(field, { target: { value: "discard" } });
  fireEvent.keyDown(field, { key: "Escape" });
  fireEvent(window, new Event("pagehide"));
  fireEvent.blur(field);
  expect(screen.queryByRole("textbox", { name: i18n.t("note.label") })).toBeNull();
  expect(save).not.toHaveBeenCalled();
});

it.each(["b", "i"])("keeps selected text selected after applying %s", key => {
  setup("study plan");
  const field = openFromTitle();
  field.setSelectionRange(0, 5);
  fireEvent.keyDown(field, { key, metaKey: true });
  const marker = key === "b" ? "**" : "*";
  expect(field.value).toBe(marker + "study" + marker + " plan");
  expect(field.value.slice(field.selectionStart, field.selectionEnd)).toBe("study");
});

it("leaves Chinese composition in control of Escape and modifier shortcuts", () => {
  const save = setup("中文");
  const field = openFromTitle();
  for (const key of ["b", "i", "Enter", "Escape"]) {
    fireEvent.keyDown(field, { key, isComposing: true, ctrlKey: key !== "Escape" });
    expect(screen.getByRole("textbox", { name: i18n.t("note.label") })).toHaveValue("中文");
  }
  expect(save).not.toHaveBeenCalled();
});

it("opens an empty note and skips unchanged saves", () => {
  const save = setup("");
  const field = openFromTitle();
  expect(field).toHaveValue("");
  expect(field).toHaveFocus();
  fireEvent.change(field, { target: { value: "  " } });
  fireEvent(window, new Event("pagehide"));
  act(() => field.blur());
  expect(save).not.toHaveBeenCalled();
});

it("ignores controls and touch-only double taps", () => {
  setup();
  fireEvent.click(screen.getByRole("button", { name: "Actions for Reminder title" }));
  for (const el of [screen.getByRole("button", { name: "Edit" }), screen.getByRole("img", { name: /High/ })]) {
    fireEvent.doubleClick(el);
    expect(screen.queryByRole("textbox", { name: i18n.t("note.label") })).toBeNull();
  }
  const media = vi.spyOn(window, "matchMedia").mockImplementation(query => ({ media: query, matches: false } as MediaQueryList));
  try {
    fireEvent.doubleClick(screen.getByText(reminder.title));
    expect(screen.queryByRole("textbox", { name: i18n.t("note.label") })).toBeNull();
  } finally {
    media.mockRestore();
  }
});

it("removes a reminder checkbox line on tap and restores its exact source with Undo", () => {
  const source = "keep\r\n- [ ] pack\r\nend";
  const save = vi.fn();
  const toast = vi.fn();
  const original = window.matchMedia;
  const media = vi.spyOn(window, "matchMedia").mockImplementation(query => query.includes("pointer: fine")
    ? { ...original(query), matches: false } : original(query));
  renderWithProviders(<ReminderPage reminders={[{ ...reminder, content: source }]} setReminders={save} showToast={toast} />);
  const box = screen.getByRole("checkbox", { name: "pack" });
  fireEvent.doubleClick(box);
  expect(screen.queryByRole("textbox", { name: i18n.t("note.label") })).toBeNull();
  fireEvent.click(box);
  expect(save.mock.calls[0][0][0].content).toBe("keep\r\nend");
  const options = toast.mock.lastCall![2];
  expect(options).toMatchObject({ actionLabel: "Undo", durationMs: 5000 });
  options.onAction();
  expect(save.mock.lastCall![0][0].content).toBe(source);
  media.mockRestore();
});

it("applies reminder Undo to the latest list after another reminder changes", () => {
  const other = { ...reminder, id: "other", content: "before" };
  const item = { ...reminder, content: "- [ ] checklist" };
  const save = vi.fn();
  const toast = vi.fn();
  const page = (reminders: typeof reminder[]) =>
    <ThemeProvider theme={lookThemes.day}><MemoryRouter><ReminderPage reminders={reminders} setReminders={save} showToast={toast} /></MemoryRouter></ThemeProvider>;
  const { rerender } = render(page([item, other]));
  fireEvent.click(screen.getByRole("checkbox"));
  const undo = toast.mock.lastCall![2].onAction;
  rerender(page([{ ...item, content: "" }, { ...other, content: "after" }]));
  undo();
  expect(save.mock.lastCall![0].map((r: typeof reminder) => r.content)).toEqual(["- [ ] checklist", "after"]);
});

it.each(["deleted", "done"])("offers to copy the unsaved text when the edited reminder is %s", async reason => {
  const showToast = vi.fn(), save = vi.fn(), writeText = vi.fn().mockResolvedValue(undefined);
  const page = (items: typeof reminder[]) =>
    <ThemeProvider theme={lookThemes.day}><MemoryRouter><ReminderPage reminders={items} setReminders={save} showToast={showToast} /></MemoryRouter></ThemeProvider>;
  const { rerender } = render(page([reminder]));
  const field = openFromTitle();
  fireEvent.change(field, { target: { value: "我的草稿" } });
  rerender(page([{ ...reminder, content: "synced" }]));
  expect(field).toHaveValue("我的草稿");
  expect(field).toHaveFocus();
  rerender(page(reason === "deleted" ? [] : [{ ...reminder, done: true }]));
  expect(screen.queryByRole("textbox", { name: i18n.t("note.label") })).toBeNull();
  expect(save).not.toHaveBeenCalled();
  expect(showToast.mock.lastCall![2].actionLabel).toBe("Copy my text");
  const clipboard = Object.getOwnPropertyDescriptor(navigator, "clipboard");
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
  try {
    await showToast.mock.lastCall![2].onAction();
    expect(writeText).toHaveBeenCalledWith("我的草稿");
  } finally {
    if (clipboard) Object.defineProperty(navigator, "clipboard", clipboard);
    else Reflect.deleteProperty(navigator, "clipboard");
  }
});

it("saves the first draft when double-clicking a second card", async () => {
  const user = userEvent.setup(), save = vi.fn();
  renderWithProviders(<ReminderPage reminders={[reminder, { ...reminder, id: "two", title: "Second", content: "" }]} setReminders={save} />);
  await user.dblClick(screen.getByText(reminder.title));
  await user.type(screen.getByRole("textbox", { name: i18n.t("note.label") }), " draft");
  await user.dblClick(screen.getByText("Second"));
  expect(save).toHaveBeenCalledTimes(1);
  expect(save.mock.calls[0][0].find((r: typeof reminder) => r.id === reminder.id).content).toContain(" draft");
  expect(screen.getAllByRole("textbox", { name: i18n.t("note.label") })).toHaveLength(1);
  expect(screen.getByRole("textbox", { name: i18n.t("note.label") })).toHaveValue("");
});

it("fits the full note after text wraps at a narrower width and focuses without scrolling", () => {
  let height = 180;
  const focus = vi.spyOn(HTMLElement.prototype, "focus");
  Object.defineProperty(HTMLTextAreaElement.prototype, "scrollHeight", { configurable: true, get: () => height });
  try {
    setup("long note");
    const field = openFromTitle();
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
    expect(field.style.height).toBe("180px");
    height = 360;
    fireEvent(window, new Event("resize"));
    expect(field.style.height).toBe("360px");
    expect(field.style.overflow).toBe("hidden");
    expect(field.style.maxHeight).toBe("");
  } finally {
    focus.mockRestore();
    Reflect.deleteProperty(HTMLTextAreaElement.prototype, "scrollHeight");
  }
});

it("leaves a collapsed caret inside the markers and saves blank input as an empty note", () => {
  const save = setup("plan");
  const field = openFromTitle();
  fireEvent.keyDown(field, { key: "b", ctrlKey: true });
  expect(field).toHaveValue("plan****");
  expect([field.selectionStart, field.selectionEnd]).toEqual([6, 6]);
  fireEvent.change(field, { target: { value: " \n " } });
  act(() => field.blur());
  expect(save.mock.lastCall![0][0].content).toBe("");
});

it("leaves a link interactive without opening the editor", async () => {
  setup("[course](https://example.org)");
  fireEvent.doubleClick(await screen.findByRole("link", { name: "course" }));
  expect(screen.queryByRole("textbox", { name: i18n.t("note.label") })).toBeNull();
});

it.each(["en", "zh"])("shows the editor's marker hint and six color names in %s", async language => {
  await i18n.changeLanguage(language);
  try {
    setup();
    openFromTitle();
    const hint = screen.getByText(text => text.includes(language === "zh" ? "**粗体**" : "**bold**"));
    for (const example of ["~~", ":red[", "- [ ]", "orange", "green", "blue", "purple", "gray"]) {
      expect(hint).toHaveTextContent(example);
    }
  } finally {
    await i18n.changeLanguage("en");
  }
});

it.each(["Today", "Reminders"])("disables hover movement on an edited %s card", page => {
  if (page === "Reminders") setup("details");
  else renderWithProviders(<TodayPage setTasks={vi.fn()} tasks={[{
    id: "task", title: reminder.title, description: "details", type: "ONCE", date: "2026-12-02",
    createdAt: "2026-12-02", updatedAt: "2026-12-02",
  }]} />, "/?date=2026-12-02");
  const card = screen.getByText(reminder.title).closest(".MuiCard-root")!;
  function hoverTransform() {
    const rules = Array.from(document.styleSheets).flatMap(sheet => Array.from(sheet.cssRules));
    const matched = rules.filter((rule): rule is CSSStyleRule => "selectorText" in rule &&
      typeof rule.selectorText === "string" && rule.selectorText.endsWith(":hover") &&
      card.matches(rule.selectorText.slice(0, -6)));
    return matched.map(rule => rule.style.transform).filter(Boolean).pop();
  }
  expect(hoverTransform()).toBe(page === "Today" ? "none" : undefined);
  openFromTitle();
  expect(hoverTransform()).toBe(page === "Today" ? "none" : undefined);
});

function ChecklistPage({ page, source }: { page: string; source: string }) {
  const [reminders, setReminders] = useState([{ ...reminder, content: source }]);
  const [tasks, setTasks] = useState<Task[]>([{ id: "task", title: "Tasks", type: "ONCE", date: "2026-12-02",
    createdAt: "2026-12-02", updatedAt: "2026-12-02", description: source }]);
  return page === "Today" ? <TodayPage tasks={tasks} setTasks={setTasks} /> :
    <ReminderPage reminders={reminders} setReminders={setReminders} />;
}

it.each(["Today", "Reminders"])("edits checklist text at the clicked source position on %s", async page => {
  const source = "- [ ] one\n- [ ] **two**\n- [ ] three";
  renderWithProviders(<ChecklistPage page={page} source={source} />, "/?date=2026-12-02");
  if (page === "Today") fireEvent.click(screen.getByRole("button", { name: "Details for Tasks" }));
  const user = userEvent.setup();
  const word = await screen.findByText("two");
  await user.click(word);
  expect(screen.getByRole("checkbox", { name: "two" })).toBeInTheDocument();
  const range = document.createRange();
  range.setStart(word.firstChild!, 1);
  Object.defineProperty(document, "caretRangeFromPoint", { configurable: true, value: () => range });
  try {
    await user.dblClick(word);
    const field = screen.getByRole("textbox", { name: "Note" }) as HTMLTextAreaElement;
    expect(field.value).toBe(source);
    expect(field.selectionStart).toBe(source.indexOf("two") + 1);
  } finally {
    Reflect.deleteProperty(document, "caretRangeFromPoint");
  }
});

it.each(["Today", "Reminders"])("removes one checkbox per double-click and accepts Space on %s", async page => {
  renderWithProviders(<ChecklistPage page={page} source={"- [ ] one\n- [ ] two\n- [ ] end"} />, "/?date=2026-12-02");
  if (page === "Today") fireEvent.click(screen.getByRole("button", { name: "Details for Tasks" }));
  const first = screen.getByRole("checkbox", { name: "one" });
  fireEvent.click(first, { detail: 1 });
  const second = screen.getByRole("checkbox", { name: "two" });
  expect(second).toBe(first);
  fireEvent.click(second, { detail: 2 });
  fireEvent.doubleClick(second, { detail: 2 });
  const inNote = () => screen.getAllByRole("checkbox").filter(box => box.closest("[data-note-source]"));
  expect(inNote()).toHaveLength(2);
  expect(screen.queryByRole("textbox", { name: i18n.t("note.label") })).toBeNull();
  second.focus();
  await userEvent.setup().keyboard("[Space]");
  expect(inNote()).toEqual([screen.getByRole("checkbox", { name: "end" })]);
});

it("keeps the draft when switching windows and saves once on the next in-page click", async () => {
  const save = setup();
  const field = openFromTitle();
  fireEvent.change(field, { target: { value: "still editing" } });
  fireEvent.blur(field);
  expect(screen.getByRole("textbox", { name: i18n.t("note.label") })).toHaveFocus();
  expect(field).toHaveValue("still editing");
  expect(save).not.toHaveBeenCalled();
  await userEvent.setup().click(screen.getByText(reminder.title));
  expect(screen.queryByRole("textbox", { name: i18n.t("note.label") })).toBeNull();
  expect(save).toHaveBeenCalledTimes(1);
  expect(save.mock.lastCall![0][0].content).toBe("still editing");
});

it.each(["pagehide", "unmount"])("saves a reminder once on %s in StrictMode", event => {
  const save = vi.fn();
  let live = [reminder];
  const view = renderWithProviders(<StrictMode>
    <ReminderPage reminders={live} getReminders={() => live} setReminders={save} />
  </StrictMode>);
  const field = openFromTitle();
  fireEvent.change(field, { target: { value: " \n " } });
  expect(field).toHaveFocus();
  expect(save).not.toHaveBeenCalled();
  live = [reminder, { ...reminder, id: "another" }];
  if (event === "pagehide") {
    fireEvent(window, new Event("pagehide"));
    fireEvent.blur(field);
    fireEvent(window, new Event("pagehide"));
  }
  view.unmount();
  expect(save).toHaveBeenCalledTimes(1);
  expect(save.mock.lastCall![0]).toEqual([expect.objectContaining({ content: "" }), live[1]]);
});

it.each(["done", "deleted"])("offers a copy if a reminder is %s just before leaving", reason => {
  const save = vi.fn(), toast = vi.fn();
  let live = [reminder];
  const view = renderWithProviders(<ReminderPage reminders={live} getReminders={() => live} setReminders={save} showToast={toast} />);
  fireEvent.change(openFromTitle(), { target: { value: "draft" } });
  live = reason === "deleted" ? [] : [{ ...reminder, done: reason === "done", content: "remote" }];
  view.unmount();
  expect(save).not.toHaveBeenCalled();
  expect(toast).toHaveBeenCalledWith(expect.any(String), "warning", expect.objectContaining({ actionLabel: "Copy my text", copyFallbackText: "draft" }));
});

it.each(["blur", "unmount"])("keeps a title changed on another device when the note is saved on %s", event => {
  const save = vi.fn(), toast = vi.fn();
  let live = [reminder];
  const view = renderWithProviders(<ReminderPage reminders={live} getReminders={() => live} setReminders={save} showToast={toast} />);
  const field = openFromTitle();
  fireEvent.change(field, { target: { value: "draft" } });
  live = [{ ...reminder, title: "New title", updatedAt: "2026-12-03T00:00:00.000Z" }];
  if (event === "blur") act(() => field.blur());
  view.unmount();
  expect(save).toHaveBeenCalledTimes(1);
  expect(save.mock.lastCall![0]).toEqual([expect.objectContaining({ title: "New title", content: "draft" })]);
  expect(toast).not.toHaveBeenCalledWith(expect.any(String), "warning", expect.anything());
});

it("restores the reminder checkbox and all its explanation lines with Undo", () => {
  const content = "keep\r\n- [ ] pack\r\n> bring\r\n> **water**";
  const save = vi.fn(), toast = vi.fn();
  renderWithProviders(<ReminderPage reminders={[{ ...reminder, content }]} setReminders={save} showToast={toast} />);
  fireEvent.click(screen.getByRole("checkbox", { name: "pack" }));
  expect(save.mock.lastCall![0][0].content).toBe("keep");
  toast.mock.lastCall![2].onAction();
  expect(save.mock.lastCall![0][0].content).toBe(content);
});

it("folds a trailing blank explanation line and removes it when ticking the checkbox", () => {
  const content = "- [ ] Pack\n> First\n>\nNext";
  const save = vi.fn();
  renderWithProviders(<ReminderPage reminders={[{ ...reminder, content }]} setReminders={save} showToast={vi.fn()} />);
  fireEvent.click(screen.getByRole("button", { name: "Explanation" }));
  expect(screen.getByText("First").closest(".note-explanation")?.textContent).toBe("First\n");
  expect(screen.getByText("Next")).toBeVisible();
  fireEvent.click(screen.getByRole("checkbox", { name: "Pack" }));
  expect(save.mock.lastCall![0][0].content).toBe("Next");
});

it("ignores double clicks on the arrow and edits at the source position inside an explanation", async () => {
  const source = "😀 lesson\r\n> first\r\n> **Reason**";
  setup(source);
  const button = screen.getByRole("button", { name: "Explanation" });
  fireEvent.doubleClick(button);
  expect(screen.queryByRole("textbox", { name: "Note" })).toBeNull();
  fireEvent.click(button);
  const span = await screen.findByText("Reason");
  const range = document.createRange();
  range.setStart(span.firstChild!, 2);
  Object.defineProperty(document, "caretRangeFromPoint", { configurable: true, value: () => range });
  try {
    fireEvent.doubleClick(span);
    const field = screen.getByRole("textbox", { name: "Note" }) as HTMLTextAreaElement;
    expect(field.value).toBe(source.replaceAll("\r\n", "\n"));
    expect(field.selectionStart).toBe(field.value.indexOf("Reason") + 2);
  } finally {
    Reflect.deleteProperty(document, "caretRangeFromPoint");
  }
});

it.each(["after the text", "after the arrow", "inside the text"])("places the caret %s on a closed explained line", (position) => {
  setup("Lesson one\n> Why.\nPlain line");
  const label = screen.getByText("Lesson one");
  const line = label.closest(".note-explained-line")!;
  const inside = position === "inside the text";
  const range = document.createRange();
  range.setStart(inside ? label.firstChild! : line, inside ? 4 : position === "after the arrow" ? 2 : 1);
  Object.defineProperty(document, "caretRangeFromPoint", { configurable: true, value: () => range });
  try {
    fireEvent.doubleClick(inside ? label : line);
    const field = screen.getByRole("textbox", { name: "Note" }) as HTMLTextAreaElement;
    expect(field.selectionStart).toBe(inside ? 4 : 10);
  } finally {
    Reflect.deleteProperty(document, "caretRangeFromPoint");
  }
});
