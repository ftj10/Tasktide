import { StrictMode } from "react";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import dayjs from "dayjs";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { buildPlan } from "../src/app/plan";
import { setAuth } from "../src/app/storage";
import { newOneTimeTask } from "../src/app/tasks";
import i18n from "../src/i18n";
import { SettingsPage } from "../src/pages/SettingsPage";
import { TodayPage } from "../src/pages/TodayPage";
import type { Task } from "../src/types";
import { renderWithProviders } from "./test-utils";

type Page = "Day" | "Settings" | "Syllabus";
const today = "2026-12-25";
const dates = [-1, 1, 6, ...Array.from({ length: 14 }, (_, n) => 7 + n), 91, 92, 93]
  .map(days => dayjs(today).add(days, "day").format("YYYY-MM-DD"));
const button = (name: string) => screen.getByRole("button", { name });
const radio = (name: string) => screen.getByRole("radio", { name });
const parent = (title: string): Task => ({ ...newOneTimeTask(null, title), horizon: "HORIZON" });

function calendar(days = dates, lecture = false) {
  const events = days.map((day, index) => ["BEGIN:VEVENT", "UID:exam" + index, "SUMMARY:Exam " + index,
    "DTSTART;VALUE=DATE:" + day.replaceAll("-", ""), "END:VEVENT"]);
  if (lecture) events.push(["BEGIN:VEVENT", "UID:lecture", "SUMMARY:Lecture", "DTSTART:20261225T090000", "RRULE:FREQ=WEEKLY", "END:VEVENT"]);
  return new File([["BEGIN:VCALENDAR", ...events.flat(), "END:VCALENDAR"].join("\r\n")], "course.ics");
}

function selectParent(title: string) {
  fireEvent.mouseDown(screen.getByRole("combobox", { name: "Bigger item" }));
  fireEvent.click(screen.getByRole("option", { name: title }));
}

function upload(file: File) {
  fireEvent.change(screen.getByLabelText(i18n.t("today.importIcsInput")), { target: { files: [file] } });
}

async function resume(days = dates) {
  localStorage.setItem("syllabus_wizard_draft:student", JSON.stringify({
    wizardStep: "review", savedAt: Date.now(), pasteText: "", extractedText: "", studyPreferences: "",
    drafts: days.map((date, i) => ({ title: "Exam " + i, type: "once", sourceType: "assignment", sourceText: "Exam", confidence: "high", date })),
  }));
  if (screen.queryByRole("button", { name: "Calendar menu" })) {
    fireEvent.click(button("Calendar menu"));
    fireEvent.click(screen.getByRole("menuitem", { name: "Import Syllabus" }));
  } else fireEvent.click(button("Import Syllabus"));
  fireEvent.click(await screen.findByRole("button", { name: "Resume" }));
}

function setup(page: Page, current: Task[] = [], ensureTasksLoaded = async () => true) {
  const store = { current, writes: [] as Task[][] };
  const toast = vi.fn();
  const visibility = vi.fn();
  const reload = vi.fn();
  const batch = vi.fn<(items: Task[]) => Promise<Response>>(async () => Response.json({}));
  vi.stubGlobal("fetch", vi.fn(async (url, init) => {
    if (String(url).endsWith("/tasks/batch")) {
      const items = JSON.parse(init.body).tasks as Task[];
      store.writes.push(items);
      return batch(items);
    }
    return Response.json({});
  }));
  const props = { tasks: current, getTasks: () => store.current, setTasks: (items: Task[]) => store.writes.push(items),
    showToast: toast, onTaskDialogVisibilityChange: visibility, ensureTasksLoaded };
  const { unmount } = renderWithProviders(<StrictMode>{page === "Settings" ? <SettingsPage {...props} installPrompt={null} onInstallPromptConsumed={vi.fn()}
    avatarUrl={null} onAvatarChange={vi.fn()} onLogout={vi.fn()} onImportSuccess={reload} /> : <TodayPage {...props} />}</StrictMode>, page === "Settings" ? "/settings/tasks" : "/day");
  return { store, toast, visibility, reload, batch, unmount };
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(today + "T12:00:00"));
  setAuth("student");
  await i18n.changeLanguage("en");
});
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

it.each<Page>(["Day", "Settings", "Syllabus"])("groups 20 assignments from %s and keeps near assignments visible", async page => {
  const { store, toast } = setup(page, [parent("Course")]);
  if (page === "Syllabus") await resume();
  else upload(calendar());
  expect(await screen.findByRole("radiogroup", { name: "Put these 20 items under one bigger item?" })).toBeVisible();
  expect(radio("No")).toBeChecked();
  fireEvent.click(radio("A new one"));
  fireEvent.change(screen.getByLabelText("Name of the new item"), { target: { value: " Course " } });
  fireEvent.click(button(page === "Syllabus" ? "Add 20 to Planner" : "Import"));
  await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.stringMatching(/Imported 20 tasks|20 tasks imported/), "success"));
  const saved = store.writes[0].filter(task => task.id !== store.current[0].id);
  expect(saved).toHaveLength(21);
  expect(saved[0]).toMatchObject({ title: "Course", date: null, horizon: "HORIZON", emergency: 5, trackCompletion: true });
  const plan = buildPlan(saved, today);
  expect(plan.horizon).toHaveLength(1);
  expect(plan.horizon[0].steps).toHaveLength(20);
  expect(plan.direction).toHaveLength(0);
  expect([...plan.overdue, ...plan.later].map(row => row.parent?.id)).toEqual(Array(3).fill(saved[0].id));
});

it.each<Page>(["Day", "Settings", "Syllabus"])("checks the account when confirming on %s", async page => {
  const course = parent("Course");
  const { store } = setup(page, [course]);
  if (page === "Syllabus") await resume([today]);
  else upload(calendar([today]));
  await screen.findByRole("radiogroup");
  fireEvent.click(radio("An existing one"));
  selectParent(course.title);
  store.current = [];
  localStorage.setItem("tasktide_username", "another");
  fireEvent.click(button(page === "Syllabus" ? "Add 1 to Planner" : "Import"));
  expect(await screen.findByRole("alert")).toHaveTextContent("The account changed, so nothing was imported.");
  expect(store.writes).toEqual([]);
});

it.each<Page>(["Day", "Settings", "Syllabus"])("refuses a parent removed after the question opened on %s", async page => {
  const course = parent("Course");
  const { store } = setup(page, [course]);
  if (page === "Syllabus") await resume([today]);
  else upload(calendar([today]));
  await screen.findByRole("radiogroup");
  fireEvent.click(radio("An existing one"));
  const save = button(page === "Syllabus" ? "Add 1 to Planner" : "Import");
  expect(save).toBeDisabled();
  selectParent(course.title);
  store.current = [];
  fireEvent.click(save);
  expect(await screen.findByRole("alert")).toHaveTextContent(i18n.t("plan.parentGone"));
  expect(store.writes).toEqual([]);
  fireEvent.click(radio("No"));
  expect(screen.queryByRole("alert")).toBeNull();
});

it.each(["Day", "Settings"] as const)("cancels all three ways and allows the same file again on %s", async page => {
  const { store, visibility } = setup(page);
  const file = calendar([today]);
  for (const how of ["Cancel", "Escape", "outside"]) {
    upload(file);
    const dialog = await screen.findByRole("dialog", { name: "Import ICS" });
    expect(visibility).toHaveBeenLastCalledWith(true);
    expect(screen.queryByRole("radio", { name: "An existing one" })).toBeNull();
    if (how === "Cancel") fireEvent.click(button("Cancel"));
    if (how === "Escape") await userEvent.keyboard("{Escape}");
    if (how === "outside") {
      fireEvent.mouseDown(dialog.parentElement!);
      fireEvent.click(dialog.parentElement!);
    }
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(button(page === "Day" ? "Calendar menu" : "Import ICS")).toHaveFocus();
    expect(visibility).toHaveBeenLastCalledWith(false);
    expect(store.writes).toEqual([]);
  }
});

it.each(["one-time", "changed account", "repeating"])("finishes a delayed %s file after leaving Day", async kind => {
  let finish!: (loaded: boolean) => void;
  const load = vi.fn(() => new Promise<boolean>(resolve => { finish = resolve; }));
  const { unmount, store, toast } = setup("Day", [], load);
  upload(kind === "repeating" ? calendar([], true) : calendar([today]));
  await waitFor(() => expect(load).toHaveBeenCalledOnce());
  unmount();
  if (kind === "changed account") setAuth("another");
  await act(async () => finish(true));
  if (kind === "repeating") {
    expect(store.writes[0]).toHaveLength(1);
    expect(store.writes[0][0].type).toBe("RECURRING");
  } else {
    expect(store.writes).toEqual([]);
    if (kind === "changed account") expect(toast).not.toHaveBeenCalled();
    else expect(toast).toHaveBeenCalledWith(i18n.t("today.importError", { name: "course.ics" }), "error");
  }
});

it("imports a lecture immediately and shows the mixed-file hint and Chinese count", async () => {
  const { store } = setup("Day");
  upload(calendar([], true));
  await waitFor(() => expect(store.writes).toHaveLength(1));
  expect(screen.queryByRole("dialog")).toBeNull();
  await act(async () => { await i18n.changeLanguage("zh"); });
  upload(calendar([today, today], true));
  expect(await screen.findByRole("radiogroup", { name: "把这 2 个任务放到一个大任务下吗？" })).toBeVisible();
  expect(screen.getByText("上课等重复任务不包括在内。")).toBeVisible();
  fireEvent.click(radio("新建一个"));
  fireEvent.change(screen.getByLabelText("新任务的名称"), { target: { value: "作业" } });
  fireEvent.click(button("导入"));
  expect(store.writes[1].filter(item => item.parentId)).toHaveLength(2);
  expect(store.writes[1].find(item => item.type === "RECURRING")?.parentId).toBeNull();
});

it("keeps a pending Settings request locked and retries identical ids after a failure", async () => {
  const { store, batch } = setup("Settings");
  let finish!: (response: Response) => void;
  batch.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  upload(calendar([today]));
  fireEvent.click(await screen.findByRole("radio", { name: "A new one" }));
  fireEvent.change(screen.getByLabelText("Name of the new item"), { target: { value: "Course" } });
  const save = button("Import");
  fireEvent.click(save);
  fireEvent.click(save);
  expect(save).toBeDisabled();
  expect(button("Cancel")).toBeDisabled();
  expect(screen.getByLabelText("Name of the new item")).toBeDisabled();
  expect(radio("No")).toBeDisabled();
  await userEvent.keyboard("{Escape}");
  expect(screen.getByRole("dialog")).toBeVisible();
  expect(store.writes).toHaveLength(1);
  await act(async () => finish(Response.json({}, { status: 500 })));
  expect(screen.getByRole("alert")).toHaveTextContent(i18n.t("today.importError", { name: "course.ics" }));
  fireEvent.click(save);
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(button("Import ICS")).toHaveFocus();
  expect(store.writes[1]).toEqual(store.writes[0]);
});

it("says that a deleted event was left out, closes the question, and reloads the rest", async () => {
  const { toast, reload, batch } = setup("Settings");
  batch.mockResolvedValueOnce(Response.json({ created: 1, stored: false }));
  upload(calendar([today, today]));
  await screen.findByRole("dialog");
  fireEvent.click(button("Import"));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(toast.mock.calls).toEqual([[i18n.t("today.importPartly", { name: "course.ics" }), "warning"]]);
  expect(reload).toHaveBeenCalledOnce();
});

it.each(["Day", "Settings"] as const)("merges the latest items before applying the answer on %s", async page => {
  const course = parent("Course");
  const other = parent("Literature");
  const { store, toast } = setup(page, [course, other]);
  const file = calendar([today, today]);
  const exams = [0, 1].map(i => ({ ...newOneTimeTask(today, "Exam " + i), id: "ics-exam" + i, parentId: other.id }));
  upload(file);
  await screen.findByRole("radiogroup");
  store.current = [course, other, ...exams];
  fireEvent.click(button("Import"));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(store.writes[0].slice(-2).map(task => task.parentId)).toEqual([other.id, other.id]);
  upload(file);
  fireEvent.click(await screen.findByRole("radio", { name: "An existing one" }));
  selectParent(course.title);
  const kept = { ...exams[0], date: "2026-12-21", beginDate: "2026-12-21", endDate: "2026-12-21", deadline: "2026-12-22" };
  store.current = [course, other, kept, exams[1]];
  fireEvent.click(button("Import"));
  await waitFor(() => expect(toast).toHaveBeenLastCalledWith(expect.stringMatching(/Imported 1 tasks.*Not changed.*Exam 0/), "success"));
  expect(store.writes[1].at(-1)).toMatchObject({ id: exams[1].id, parentId: course.id });
  expect(store.writes[1].find(item => item.id === kept.id)).toEqual(page === "Day" ? kept : undefined);
  store.current = [kept];
  upload(calendar([today]));
  fireEvent.click(await screen.findByRole("radio", { name: "A new one" }));
  fireEvent.change(screen.getByLabelText("Name of the new item"), { target: { value: "unused" } });
  fireEvent.click(button("Import"));
  await waitFor(() => expect(toast).toHaveBeenLastCalledWith(expect.stringMatching(/Imported 0 tasks.*Exam 0/), "success"));
  expect(store.writes).toHaveLength(2);
});

it("sends 200 calendar events and their parent together from Settings", async () => {
  const { store, toast } = setup("Settings");
  upload(calendar(Array(200).fill(today)));
  fireEvent.click(await screen.findByRole("radio", { name: "A new one" }));
  fireEvent.change(screen.getByLabelText("Name of the new item"), { target: { value: "Assignments" } });
  fireEvent.click(button("Import"));
  await waitFor(() => expect(toast).toHaveBeenCalledWith("Imported 200 tasks from course.ics.", "success"));
  expect(store.writes.map(items => items.length)).toEqual([201]);
});

it("starts the next syllabus review fresh and keeps each import independently undoable", async () => {
  const { store } = setup("Syllabus");
  const create = async () => {
    await resume([today]);
    expect(radio("No")).toBeChecked();
    fireEvent.click(radio("A new one"));
    expect(screen.getByLabelText("Name of the new item")).toHaveValue("");
    fireEvent.change(screen.getByLabelText("Name of the new item"), { target: { value: "Course" } });
    fireEvent.click(button("Add 1 to Planner"));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  };
  await create();
  const [course, first] = store.writes[0];
  store.current = [course, first];
  await resume([today]);
  fireEvent.click(radio("An existing one"));
  selectParent(course.title);
  fireEvent.click(button("Add 1 to Planner"));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(store.writes[1]).toHaveLength(1);
  const [second] = store.writes[1];
  expect(second.parentId).toBe(course.id);
  expect(second.syllabusImportBatchId).not.toBe(first.syllabusImportBatchId);
  const all = [course, first, second];
  expect(all.filter(item => item.syllabusImportBatchId !== second.syllabusImportBatchId)).toEqual([course, first]);
  const remaining = all.filter(item => item.syllabusImportBatchId !== first.syllabusImportBatchId);
  expect(remaining).toEqual([second]);
  expect(buildPlan(remaining, today).today[0].parent).toBeUndefined();
  await create();
  expect(store.writes[2][0].id).not.toBe(course.id);
});

it("follows edits, removals and restores in syllabus review", async () => {
  setup("Syllabus");
  await resume([today, today]);
  fireEvent.click(screen.getAllByRole("button", { name: "Edit" })[0]);
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: /^(Does not repeat|Daily|Weekly|Monthly|Yearly)$/ }));
  await user.click(screen.getAllByRole("combobox")[0]);
  await user.click(screen.getByRole("option", { name: "Weekly" }));
  await user.click(button("Done"));
  await user.click(await screen.findByRole("button", { name: "Save" }));
  await screen.findByRole("radiogroup", { name: "Put this item under a bigger one?" });
  expect(screen.getByText("Repeating items, such as lectures, are not included.")).toBeVisible();
  fireEvent.click(screen.getAllByRole("button", { name: "Remove" })[1]);
  expect(screen.queryByRole("radiogroup")).toBeNull();
  expect(button("Add 1 to Planner")).toBeEnabled();
  fireEvent.click(button("Restore"));
  expect(screen.getByRole("radiogroup", { name: "Put this item under a bigger one?" })).toBeVisible();
  fireEvent.click(screen.getAllByRole("button", { name: "Edit" })[0]);
  await user.click(await screen.findByRole("button", { name: /^(Does not repeat|Daily|Weekly|Monthly|Yearly)$/ }));
  await user.click(screen.getAllByRole("combobox")[0]);
  await user.click(screen.getByRole("option", { name: "Does not repeat" }));
  await user.click(button("Done"));
  await user.click(await screen.findByRole("button", { name: "Save" }));
  await screen.findByRole("radiogroup", { name: "Put these 2 items under one bigger item?" });
  expect(screen.queryByText("Repeating items, such as lectures, are not included.")).toBeNull();
});

it("offers the live parents from Settings in a resumed syllabus review", async () => {
  const course = parent("Course");
  const { store } = setup("Settings", [course]);
  await resume([today]);
  fireEvent.click(radio("An existing one"));
  selectParent(course.title);
  fireEvent.click(button("Add 1 to Planner"));
  await waitFor(() => expect(store.writes).toHaveLength(1));
  expect(store.writes[0]).toEqual([expect.objectContaining({ title: "Exam 0", parentId: course.id })]);
});

it.each(["Day", "Settings"] as const)("protects the first file while loading and asking on %s", async page => {
  let finish!: (loaded: boolean) => void;
  const load = vi.fn(() => new Promise<boolean>(resolve => { finish = resolve; }));
  const { store, toast } = setup(page, [], load);
  const trigger = page === "Day" ? screen.getByLabelText("Import ICS file") : button("Import ICS");
  const second = new File([calendar([today, today])], "second.ics");
  upload(calendar([today]));
  await waitFor(() => expect(load).toHaveBeenCalledTimes(1));
  const disabled = () => trigger.matches(':disabled, [aria-disabled="true"]');
  expect(disabled()).toBe(true);
  upload(second);
  await waitFor(() => expect(toast).toHaveBeenCalledWith(i18n.t("today.importError", { name: second.name }), "error"));
  await act(async () => finish(true));
  await screen.findByRole("radiogroup", { name: "Put this item under a bigger one?" });
  upload(second);
  expect(toast).toHaveBeenCalledTimes(2);
  expect(disabled()).toBe(true);
  fireEvent.click(button("Import"));
  await waitFor(() => expect(disabled()).toBe(false));
  expect(load).toHaveBeenCalledTimes(1);
  expect(store.writes[0]).toHaveLength(1);
});

it.each([true, false])("refuses another file during a Settings lecture save (second has exams: %s)", async exams => {
  const { store, toast, batch } = setup("Settings");
  let finish!: (response: Response) => void;
  batch.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  upload(calendar([], true));
  await waitFor(() => expect(batch).toHaveBeenCalledTimes(1));
  const second = new File([calendar(exams ? [today] : [], true)], "next.ics");
  upload(second);
  await waitFor(() => expect(toast).toHaveBeenCalledWith(i18n.t("today.importError", { name: second.name }), "error"));
  expect(button("Import ICS")).toBeDisabled();
  expect(screen.queryByRole("dialog")).toBeNull();
  await act(async () => finish(Response.json({})));
  expect(store.writes).toHaveLength(1);
  expect(button("Import ICS")).toBeEnabled();
});

it("offers plain parent titles in the app menu", async () => {
  setup("Day", [parent("**Bold** goal")]);
  upload(calendar([today]));
  fireEvent.click(await screen.findByRole("radio", { name: "An existing one" }));
  const select = screen.getByRole("combobox", { name: "Bigger item" });
  fireEvent.mouseDown(select);
  const option = screen.getByRole("option", { name: "Bold goal" });
  expect(option).toHaveAttribute("aria-selected", "false");
  expect(option).toHaveStyle({ minHeight: "44px", whiteSpace: "normal", overflowWrap: "anywhere" });
  fireEvent.click(option);
  expect(select).toHaveTextContent("Bold goal");
});

it("shows the grouping question before the first syllabus item", async () => {
  setup("Syllabus");
  await resume();
  expect(screen.getByRole("radiogroup").compareDocumentPosition(screen.getByText("Exam 0")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

it.each(["Day", "Syllabus"] as const)("keeps the %s error between the scrolling content and actions", async page => {
  setup(page);
  if (page === "Syllabus") await resume([today]);
  else upload(calendar([today]));
  await screen.findByRole("radiogroup");
  localStorage.setItem("tasktide_username", "another");
  fireEvent.click(button(page === "Day" ? "Import" : "Add 1 to Planner"));
  const alert = await screen.findByRole("alert");
  expect(alert.previousElementSibling).toHaveClass("MuiDialogContent-root");
  expect(alert.nextElementSibling).toHaveClass("MuiDialogActions-root");
});

it("uses a contained calendar Import action", async () => {
  setup("Day");
  upload(calendar([today]));
  expect(await screen.findByRole("button", { name: "Import" })).toHaveClass("MuiButton-contained");
});

it("accepts the next file after empty, unreadable, unloaded and failed lecture imports", async () => {
  const load = vi.fn(async () => true).mockResolvedValueOnce(false);
  const { toast, batch } = setup("Settings", [], load);
  const unreadable = calendar([today]);
  unreadable.text = vi.fn().mockRejectedValue(new Error("read failed"));
  const uploadFailure = async (file: File, message: string) => {
    toast.mockClear();
    upload(file);
    await waitFor(() => expect(toast).toHaveBeenCalledWith(message, "error"));
    expect(button("Import ICS")).toBeEnabled();
  };
  await uploadFailure(calendar([]), i18n.t("today.importEmpty", { name: "course.ics" }));
  const error = i18n.t("today.importError", { name: "course.ics" });
  await uploadFailure(unreadable, error);
  await uploadFailure(calendar([today]), i18n.t("today.importNotLoaded"));
  batch.mockResolvedValueOnce(Response.json({}, { status: 500 }));
  await uploadFailure(calendar([], true), error);
  upload(calendar([today]));
  expect(await screen.findByRole("radiogroup")).toBeVisible();
  fireEvent.click(button("Cancel"));
  expect(button("Import ICS")).toBeEnabled();
});

it.each(["Settings", "Syllabus"] as const)("clears a save error when editing the selected parent or title on %s", async page => {
  const { batch } = setup(page, [parent("Course"), parent("Literature")]);
  batch.mockImplementation(async () => Response.json({}, { status: 500 }));
  if (page === "Syllabus") await resume([today]);
  else upload(calendar([today]));
  fireEvent.click(await screen.findByRole("radio", { name: "An existing one" }));
  selectParent("Course");
  const save = button(page === "Syllabus" ? "Add 1 to Planner" : "Import");
  fireEvent.click(save);
  await screen.findByRole("alert");
  selectParent("Literature");
  expect(screen.queryByRole("alert")).toBeNull();
  fireEvent.click(radio("A new one"));
  const title = screen.getByLabelText("Name of the new item");
  fireEvent.change(title, { target: { value: "Math" } });
  fireEvent.click(save);
  await screen.findByRole("alert");
  fireEvent.change(title, { target: { value: "Math assignments" } });
  expect(screen.queryByRole("alert")).toBeNull();
});

it.each(["once", "repeating", "mixed"])("opens a %s file through the Day menu", async kind => {
  const { store } = setup("Day");
  const input = screen.getByLabelText("Import ICS file");
  const click = vi.spyOn(input, "click");
  fireEvent.click(button("Calendar menu"));
  fireEvent.click(screen.getByRole("menuitem", { name: "Import ICS" }));
  expect(click).toHaveBeenCalledOnce();
  expect(input).toBeInTheDocument();
  upload(calendar(kind === "repeating" ? [] : [today], kind !== "once"));
  if (kind !== "repeating") fireEvent.click(await screen.findByRole("button", { name: "Import" }));
  await waitFor(() => expect(store.writes).toHaveLength(1));
  expect(store.writes[0]).toHaveLength(kind === "mixed" ? 2 : 1);
});
