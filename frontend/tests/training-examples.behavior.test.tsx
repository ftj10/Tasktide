import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { newOneTimeTask } from "../src/app/tasks";
import dayjs from "dayjs";
import { TrainingCard } from "../src/components/TrainingCard";
import { TextChangesDialog } from "../src/components/TextChangesDialog";
import { buildPrompt, saveDraft } from "../src/app/changePrompt";
import { clearAuth, pauseTaskSync, resumeTaskSync, setAuth } from "../src/app/storage";
import * as training from "../src/app/training";
import i18n from "../src/i18n";
import { renderWithProviders } from "./test-utils";

const save = vi.fn();
const toast = vi.fn();
const request = vi.fn();
const clipboard = vi.fn<(text: string) => Promise<void>>().mockResolvedValue(undefined);
const reply = (data: unknown, ok = true) => ({ ok, json: async () => data });
const add = { action: "add", title: "Study" };
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const trainingRequests = (method: string) => request.mock.calls.filter(([url, init]) =>
  url.endsWith("/training-examples") && init?.method === method);
const posts = () => trainingRequests("POST");
const deletes = () => trainingRequests("DELETE");

beforeEach(async () => {
  localStorage.clear();
  setAuth("ann", "USER");
  await i18n.changeLanguage("en");
  vi.stubGlobal("fetch", request.mockReset().mockResolvedValue(reply({ shareTraining: true })));
  vi.clearAllMocks();
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: clipboard } });
});
afterEach(() => { Reflect.deleteProperty(navigator, "clipboard"); vi.restoreAllMocks(); vi.unstubAllGlobals(); clearAuth(); });

async function review(changes: unknown[] = [add], tasks = [] as ReturnType<typeof newOneTimeTask>[], withTasks = tasks.length > 0, getTasks = () => tasks) {
  renderWithProviders(<TextChangesDialog tasks={tasks} getTasks={getTasks} setTasks={save} today={dayjs().format("YYYY-MM-DD")}
    words="Plan study" onExited={vi.fn()} showToast={toast}/>);
  if (withTasks) fireEvent.click(screen.getByRole("checkbox"));
  await act(async () => { click("Next"); });
  click("Copy");
  await screen.findByRole("button", { name: "Copied" });
  const prompt = clipboard.mock.lastCall![0];
  const list = /"list": "(\w+)"/.exec(prompt)?.[1];
  click("I have the answer");
  const answer = JSON.stringify({ list, changes });
  fireEvent.change(screen.getByRole("textbox"), { target: { value: answer } });
  click("Check the answer");
  return answer;
}

it.each([true, false])("saves one add and shares only when enabled (%s)", async shareTraining => {
  request.mockResolvedValue(reply({ shareTraining }));
  const answer = await review();
  click("Add 1 task");
  expect(save).toHaveBeenCalledWith([expect.objectContaining({ title: "Study" })]);
  expect(posts()).toHaveLength(shareTraining ? 1 : 0);
  if (shareTraining) {
    expect(posts()[0][1]).toMatchObject({ method: "POST", credentials: "include" });
    expect(JSON.parse(posts()[0][1].body)).toMatchObject({ words: "Plan study", answer, taskList: "", changes: [add], language: "en" });
  }
});

it.each([true, false])("stops sharing immediately even if saving the preference fails (ok=%s)", async ok => {
  await review();
  expect(screen.getByText(/What you wrote, the AI's answer/)).toBeVisible();
  request.mockResolvedValue(reply({}, ok));
  click("Turn off");
  expect(request).toHaveBeenLastCalledWith("/api/user/training", expect.objectContaining({
    method: "PUT", credentials: "include", body: JSON.stringify({ shareTraining: false }),
  }));
  expect(await screen.findByText(ok ? /earlier examples in Settings/ : /could not save/)).toHaveTextContent(/Nothing from this review/);
  click("Add 1 task");
  expect(posts()).toHaveLength(0);
});

it("offers an optional source and shares the app language", async () => {
  await review();
  const source = screen.getByRole("combobox", { name: "Which AI answered?" });
  expect(source).toHaveValue("");
  expect(screen.getAllByRole("option").map(option => option.textContent)).toEqual(["—", "ChatGPT", "Claude", "Gemini", "Copilot", "DeepSeek", "Other"]);
  fireEvent.change(source, { target: { value: "claude" } });
  await act(async () => { await i18n.changeLanguage("zh"); });
  expect(screen.getByText(/会用来训练 TaskTide/)).toBeVisible();
  click(i18n.t("textChanges.confirm", { count: 1 }));
  expect(JSON.parse(posts()[0][1].body)).toMatchObject({ source: "claude", language: "zh" });
});

it("sends the copied list and only corrected, selected changes after Delete and apply", async () => {
  const tasks = [newOneTimeTask(null, "Old"), newOneTimeTask(null, "Keep")];
  const remove = { action: "delete", task: "T1" };
  const edit = { action: "edit", task: "T2", set: { priority: 2 } };
  await review([remove, edit, add, { ...add, title: "Skip" }], tasks);
  fireEvent.click(screen.getByRole("checkbox", { name: "Add Skip" }));
  click(/^Study/);
  click("Edit: Study");
  fireEvent.change(screen.getByRole("textbox", { name: "Task name" }), { target: { value: "Read" } });
  click("Save");
  await waitFor(() => expect(screen.getByRole("checkbox", { name: "Add Read" })).toBeChecked());
  click("Apply 3 changes");
  expect(posts()).toHaveLength(0);
  expect(screen.getByRole("button", { name: "Turn off" })).toBeVisible();
  click("Delete and apply");
  const body = JSON.parse(posts()[0][1].body);
  const copied = clipboard.mock.lastCall![0];
  expect(body.taskList).toBe(/\nMy open tasks:\n([\s\S]+)\n\nWhat I say:\n/.exec(copied)![1]);
  expect(body.changes).toMatchObject([remove, edit, { action: "add", title: "Read" }]);
  for (const task of tasks) expect(posts()[0][1].body).not.toContain(task.id);
  expect(toast).toHaveBeenCalledWith(expect.any(String), "success", expect.objectContaining({ actionLabel: "Undo deleting" }));
});

it.each([400, 413, 429, 500, "offline", "pending"])("never delays or changes saving for %s", async status => {
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  await review();
  const upload = deferred();
  if (status === "pending") request.mockReturnValueOnce(upload.promise);
  else if (status === "offline") request.mockRejectedValue(new Error());
  else request.mockResolvedValue({ ok: false, status });
  const button = screen.getByRole("button", { name: "Add 1 task" });
  fireEvent.click(button);
  fireEvent.click(button);
  expect(posts()).toHaveLength(1);
  const uploadIndex = request.mock.calls.indexOf(posts()[0]);
  expect(save.mock.invocationCallOrder[0]).toBeLessThan(request.mock.invocationCallOrder[uploadIndex]);
  expect(toast).toHaveBeenCalledWith("Added 1 task.", "success");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(error).not.toHaveBeenCalled();
  upload.resolve(reply({}));
  error.mockRestore();
});

it.each(["old", "failed", "loading", "other account", "offline"])("never shares without a visible notice (%s)", async mode => {
  if (mode === "old") request.mockResolvedValue(reply({}));
  if (mode === "failed") request.mockRejectedValue(new Error());
  if (mode === "loading") request.mockReturnValue(new Promise(() => {}));
  if (mode === "other account") request.mockResolvedValue(reply({ username: "bob", shareTraining: true }));
  if (mode === "offline") vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
  await review();
  expect(screen.queryByText("Turn off")).toBeNull();
  click("Add 1 task");
  expect(posts()).toHaveLength(0);
  vi.restoreAllMocks();
});

it("does not share if the owner changes during save", async () => {
  await review();
  save.mockImplementationOnce(() => setAuth("bob", "USER"));
  click("Add 1 task");
  expect(posts()).toHaveLength(0);
});

it("never shares on Back or Close and reads the setting once", async () => {
  await review();
  click("Back");
  click("Check the answer");
  click("Close");
  expect(request.mock.calls.filter(([url]) => url === "/api/user/me")).toHaveLength(1);
  expect(posts()).toHaveLength(0);
  expect(request).toHaveBeenCalledWith("/api/user/me", { credentials: "include" });
});

it("hides the notice immediately when the account changes in another tab", async () => {
  await review();
  expect(screen.getByText("Turn off")).toBeVisible();
  localStorage.setItem("tasktide_username", "bob");
  fireEvent(window, new Event("storage"));
  expect(screen.queryByText("Turn off")).toBeNull();
  click("Add 1 task");
  expect(posts()).toHaveLength(0);
});

it("keeps parent references and repeat fields in answer format without planner IDs", async () => {
  const date = dayjs().add(1, "day").format("YYYY-MM-DD");
  await review([{ ...add, title: "Term", ref: "Goal", section: "horizon" }, { ...add, parent: "Goal" },
    { ...add, title: "Class", date, repeat: { every: "week", weekdays: [1, 4] }, needsTicking: false }]);
  click("Add 3 tasks");
  const { changes } = JSON.parse(posts()[0][1].body);
  expect(changes[0]).toMatchObject({ section: "horizon", ref: expect.stringMatching(/^N\d+$/) });
  expect(changes[1].parent).toEqual(changes[0].ref);
  expect(changes[2]).toMatchObject({ date, repeat: { every: "week", weekdays: [1, 4] }, needsTicking: false });
  for (const task of save.mock.calls[0][0]) expect(posts()[0][1].body).not.toContain(task.id);
});

it("retains null resets alongside an appended note in the answer format", async () => {
  const edit = { action: "edit", task: "T1", set: { location: null }, addNote: "Read first" };
  await review([edit], [{ ...newOneTimeTask(null, "Book"), location: "Home" }]);
  click("Apply 1 change");
  expect(JSON.parse(posts()[0][1].body).changes).toEqual([edit]);
});

it("saves tasks without sharing when building the example throws", async () => {
  const content = vi.spyOn(training, "exampleContent").mockImplementationOnce(() => { throw new Error("Example failed"); });
  await review();
  click("Add 1 task");
  expect(content).toHaveBeenCalledTimes(1);
  expect(save).toHaveBeenCalledWith([expect.objectContaining({ title: "Study" })]);
  expect(toast).toHaveBeenCalledWith("Added 1 task.", "success");
  expect(posts()).toHaveLength(0);
});

it("does not share when saving throws after building the example", async () => {
  const content = vi.spyOn(training, "exampleContent");
  await review();
  save.mockImplementationOnce(() => { throw new Error("Save failed"); });
  click("Add 1 task");
  expect(content).toHaveReturnedWith(expect.objectContaining({ changes: [expect.objectContaining(add)] }));
  expect(save).toHaveBeenCalledTimes(1);
  expect(posts()).toHaveLength(0);
});

it("does not share while opting out is still pending", async () => {
  await review();
  request.mockReturnValue(new Promise(() => {}));
  click("Turn off");
  click("Add 1 task");
  expect(posts()).toHaveLength(0);
  expect(save).toHaveBeenCalledTimes(1);
});

async function correctBook(fields: Record<string, string>) {
  click(/^Book Change/);
  click("Edit: Book");
  for (const [label, value] of Object.entries(fields)) {
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  }
  click("Save");
  await waitFor(() => expect(screen.queryByRole("button", { name: "Save" })).toBeNull());
}

it("omits an untouched location trimmed by the editor", async () => {
  const task = { ...newOneTimeTask(null, "Book"), location: "Dr. Smith Clinic " };
  await review([{ action: "edit", task: "T1", set: { priority: 2 } }], [task]);
  await correctBook({ "Task name": "Read" });
  click("Apply 1 change");
  expect(save).toHaveBeenCalledWith([expect.objectContaining({ title: "Read", location: "Dr. Smith Clinic" })]);
  expect(JSON.parse(posts()[0][1].body).changes).toEqual([
    { action: "edit", task: "T1", set: { priority: 2, title: "Read" } },
  ]);
});

it.each([
  ["Description (Optional)", "Private", "Private\nnew"],
  ["Location (Optional)", "Dr. Smith Clinic ", "Dr. Smith Clinic"],
])("skips the example when a later correction retains cleared private text (%s)", async (label, old, retained) => {
  const field = label.startsWith("Description") ? "description" : "location";
  const task = { ...newOneTimeTask(null, "Book"), [field]: old };
  let current = [task];
  await review([{ action: "edit", task: "T1", set: { priority: 2 } }], current, true, () => current);
  await correctBook({ [label]: retained });
  current = [{ ...task, [field]: "", updatedAt: dayjs().add(1, "second").toISOString() }];
  click("Apply 1 change");
  click(/^Book Change/);
  await correctBook({ "Task name": "Read" });
  click("Apply 1 change");
  expect(save).toHaveBeenCalledWith([expect.objectContaining({ title: "Read", [field]: retained })]);
  expect(posts()).toHaveLength(0);
});

it("saves an extended private location without sharing", async () => {
  const location = "Dr. Smith Clinic, Room 4";
  await review([{ action: "edit", task: "T1", set: { priority: 2 } }], [{ ...newOneTimeTask(null, "Book"), location: "Dr. Smith Clinic" }]);
  await correctBook({ "Location (Optional)": location });
  click("Apply 1 change");
  expect(save).toHaveBeenCalledWith([expect.objectContaining({ location })]);
  expect(posts()).toHaveLength(0);
});

it("shares the original private-field proposals for an uncorrected row", async () => {
  const edit = { action: "edit", task: "T1", set: { location: "Home", note: "Private\nnew" } };
  await review([edit], [{ ...newOneTimeTask(null, "Book"), description: "Private", location: "Home" }]);
  click("Apply 1 change");
  expect(JSON.parse(posts()[0][1].body).changes).toEqual([edit]);
});

it("recognizes the original AI location and appended line after two corrections", async () => {
  const task = { ...newOneTimeTask(null, "Book"), description: "Private" };
  await review([{ action: "edit", task: "T1", set: { location: "Library" }, addNote: "Read first" }], [task]);
  await correctBook({ "Location (Optional)": "Elsewhere", "Description (Optional)": "Draft" });
  click(/^Book Change/);
  await correctBook({ "Location (Optional)": "Library", "Description (Optional)": "Private\nRead first", "Task name": "Read" });
  click("Apply 1 change");
  expect(save).toHaveBeenCalledWith([expect.objectContaining({ title: "Read", description: "Private\nRead first" })]);
  expect(JSON.parse(posts()[0][1].body).changes).toEqual([
    { action: "edit", task: "T1", set: { location: "Library", title: "Read" }, addNote: "Read first" },
  ]);
  expect(posts()[0][1].body).not.toContain("Private");
});

it.each([
  { old: "  Private\n", note: "Private", expected: { priority: 2 } },
  { old: "Private", note: "Private\nAnother line", expected: null },
  { old: "Private", note: "Private\nAnother line", expected: null, mutateOnSave: true },
  { old: "Private", note: "AI replacement", proposed: "AI replacement", expected: { priority: 2, note: "AI replacement" } },
  { old: "", note: "New note", expected: null },
  { old: "Private", note: "Rewritten", expected: null },
  { old: "Private", note: "", expected: { priority: 2, note: null } },
])("protects existing notes when confirming a corrected whole-task edit (%j)", async ({ old, note, expected, proposed, mutateOnSave }) => {
  const task = { ...newOneTimeTask(null, "Book"), description: old };
  await review([{ action: "edit", task: "T1", set: { priority: 2, ...(proposed && { note: proposed }) } }], [task]);
  await correctBook({ "Description (Optional)": note });
  if (mutateOnSave) save.mockImplementationOnce(([saved]) => Object.assign(task, saved));
  click("Apply 1 change");
  expect(save.mock.calls[0][0][0].description).toBe(note);
  if (expected) {
    expect(posts()).toHaveLength(1);
    expect(JSON.parse(posts()[0][1].body).changes).toEqual([{ action: "edit", task: "T1", set: expected }]);
    expect(posts()[0][1].body).not.toContain("Private");
  } else expect(posts()).toHaveLength(0);
});

it("uses the copied words even after editing them and keeps embedded prompt markers", async () => {
  const day = dayjs().format("YYYY-MM-DD");
  const words = "Plan study\n\nWhat I say:\nRead\nMy open tasks:\nAlso in my words";
  saveDraft("ann", { words, withTasks: false, step: "prompt", prompt: buildPrompt(words, day), day, snapshot: null });
  renderWithProviders(<TextChangesDialog tasks={[]} getTasks={() => []} setTasks={save} today={day} onExited={vi.fn()}/>);
  click("Back");
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "Edited later" } });
  click("I have the answer");
  fireEvent.change(screen.getByRole("textbox"), { target: { value: JSON.stringify({ changes: [add] }) } });
  click("Check the answer");
  await screen.findByRole("button", { name: "Turn off" });
  click("Add 1 task");
  expect(JSON.parse(posts()[0][1].body)).toMatchObject({ words, taskList: "" });
});

it.each(["date", "deadline"])("writes a corrected %s in the answer format", async field => {
  const date = dayjs().add(10, "day").format("YYYY-MM-DD");
  await review([{ action: "edit", task: "T1", set: { [field]: date } }], [newOneTimeTask(null, "Book")]);
  await correctBook({ "Task name": "Read" });
  click("Apply 1 change");
  expect(JSON.parse(posts()[0][1].body).changes).toEqual([
    { action: "edit", task: "T1", set: { [field]: date, title: "Read" } },
  ]);
});

it.each([["", ""], ["11:00", "12:00"]])("shares corrected times (%s, %s) and serializes cleared fields as null", async (startTime, endTime) => {
  const day = dayjs().format("YYYY-MM-DD");
  await review([{ action: "edit", task: "T1", set: { priority: 2 } }], [
    { ...newOneTimeTask(day, "Book"), location: "Home", startTime: "09:00", endTime: "10:00" },
  ]);
  await correctBook({ "Location (Optional)": "", "Start Time (Optional)": startTime, "End Time (Optional)": endTime });
  click("Apply 1 change");
  expect(JSON.parse(posts()[0][1].body).changes).toEqual([
    { action: "edit", task: "T1", set: { priority: 2, location: null, startTime: startTime || null, endTime: endTime || null } },
  ]);
});

it("saves an edit that only changes the map provider without sharing an empty edit", async () => {
  await review([{ action: "edit", task: "T1", set: { priority: 1 } }], [
    { ...newOneTimeTask(null, "Book"), emergency: 1, location: "Hall", mapProvider: "google" },
  ]);
  click(/^Book Change/);
  click("Edit: Book");
  fireEvent.mouseDown(screen.getByText("Google Maps"));
  fireEvent.click(screen.getByRole("option", { name: "Apple Maps" }));
  click("Save");
  fireEvent.click(await screen.findByRole("button", { name: "Apply 1 change" }));
  expect(save.mock.calls[0][0][0].mapProvider).toBe("apple");
  expect(posts()).toHaveLength(0);
  expect(toast).toHaveBeenCalledTimes(1);
  expect(toast).toHaveBeenCalledWith(expect.any(String), "success");
});

it("saves all rows without sharing when one link cannot be expressed in the example", async () => {
  const parent = { ...newOneTimeTask(null, "Term"), horizon: "HORIZON" as const };
  await review([{ ...add, title: "Read" }, add, { ...add, title: "Write" }], [parent], false);
  click(/^Study/);
  click("Edit: Study");
  click("More");
  fireEvent.mouseDown(screen.getByRole("combobox", { name: "Supports (optional)" }));
  fireEvent.click(screen.getByRole("option", { name: "Term" }));
  click("Save");
  await waitFor(() => expect(screen.queryByRole("button", { name: "Save" })).toBeNull());
  click("Add 3 tasks");
  expect(save).toHaveBeenCalledWith([parent, expect.objectContaining({ title: "Read" }),
    expect.objectContaining({ title: "Study", parentId: parent.id }), expect.objectContaining({ title: "Write" })]);
  expect(posts()).toHaveLength(0);
  expect(toast).toHaveBeenCalledWith("Added 3 tasks.", "success");
});

function deferred() {
  let resolve!: (response: ReturnType<typeof reply>) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<ReturnType<typeof reply>>((done, fail) => { resolve = done; reject = fail; });
  return { promise, resolve, reject };
}

it.each(["success", "failure", "timeout"])("deletes stored examples after an in-flight upload (%s)", async mode => {
  const upload = deferred();
  await review();
  request.mockReturnValueOnce(upload.promise);
  click("Add 1 task");
  const signal: AbortSignal | undefined = posts()[0][1].signal;
  expect(save).toHaveBeenCalledTimes(1);
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

  renderWithProviders(<TrainingCard owner="ann" initial/>);
  click("Delete stored examples");
  if (mode === "timeout") vi.useFakeTimers();
  try {
    click("Delete");
    expect(deletes()).toHaveLength(0);
    if (mode === "timeout") {
      await act(async () => { await vi.advanceTimersByTimeAsync(9999); });
      expect(deletes()).toHaveLength(0);
      expect(signal?.aborted).toBe(false);
      await act(async () => { await vi.advanceTimersByTimeAsync(1); });
      expect(signal?.aborted).toBe(true);
      upload.reject(new Error("Aborted"));
    } else {
      await act(async () => {
        if (mode === "success") upload.resolve(reply({ stored: true }));
        else upload.reject(new Error("Upload failed"));
      });
    }
    expect(deletes()).toHaveLength(1);
    expect(screen.getByText("Stored examples deleted.")).toBeInTheDocument();
  } finally {
    vi.useRealTimers();
  }
});

it.each(["account switch", "logout"])("skips deletion after %s while waiting for an upload", async mode => {
  const upload = deferred();
  request.mockReturnValueOnce(upload.promise);
  training.sendTrainingExample("ann", { words: "", taskList: "", changes: [], answer: "", language: "en" });
  renderWithProviders(<TrainingCard owner="ann" initial/>);
  click("Delete stored examples");
  click("Delete");
  expect(deletes()).toHaveLength(0);
  if (mode === "logout") clearAuth();
  else setAuth("bob", "USER");
  await act(async () => { upload.resolve(reply({})); });
  expect(deletes()).toHaveLength(0);
});

it("deletes without waiting for uploads from another account", async () => {
  const upload = deferred();
  request.mockReturnValueOnce(upload.promise);
  training.sendTrainingExample("bob", { words: "", taskList: "", changes: [], answer: "", language: "en" });
  renderWithProviders(<TrainingCard owner="ann" initial/>);
  click("Delete stored examples");
  click("Delete");
  try {
    await screen.findByText("Stored examples deleted.");
    expect(deletes()).toHaveLength(1);
    expect(posts()[0][1].signal.aborted).toBe(false);
  } finally {
    await act(async () => { upload.resolve(reply({})); });
  }
});

it.each(["upload", "delete", "preference"])("re-enables the card when the same account returns after a pending %s", async operation => {
  const pending = deferred();
  request.mockReturnValueOnce(pending.promise);
  if (operation === "upload") {
    training.sendTrainingExample("ann", { words: "", taskList: "", changes: [], answer: "", language: "en" });
  }
  renderWithProviders(<TrainingCard owner="ann" initial/>);
  if (operation === "preference") fireEvent.click(screen.getByRole("switch"));
  else {
    click("Delete stored examples");
    click("Delete");
  }
  try {
    expect(await screen.findByRole("switch")).toBeDisabled();
    expect(request).toHaveBeenCalledTimes(1);
    pauseTaskSync();
  } finally {
    await act(async () => { pending.resolve(reply({}, false)); });
    resumeTaskSync();
  }
  expect(deletes()).toHaveLength(operation === "delete" ? 1 : 0);
  await act(async () => { await i18n.changeLanguage("zh"); });
  expect(screen.getByRole("switch")).toBeEnabled();
  expect(screen.getByRole("switch")).toBeChecked();
  expect(screen.getByRole("status")).toHaveTextContent(i18n.t(operation === "preference" ? "training.saveError" : "training.deleteError"));
  expect(screen.getByRole("button", { name: i18n.t("training.remove") })).toBeEnabled();
});

it.each([
  [false, "What you wrote, the AI's answer and these changes help train TaskTide's own AI.",
    "你写的内容、AI 的回答和这些更改会用来训练 TaskTide 自己的 AI。"],
  [true, "What you wrote, the task list you shared, the AI's answer and these changes help train TaskTide's own AI.",
    "你写的内容、你提供的任务列表、AI 的回答和这些更改会用来训练 TaskTide 自己的 AI。"],
])("discloses what will be shared in both languages (copied list: %s)", async (withTasks, en, zh) => {
  await review([add], [newOneTimeTask(null, "Book")], withTasks);
  expect(screen.getByText(en)).toBeVisible();
  await act(async () => { await i18n.changeLanguage("zh"); });
  expect(screen.getByText(zh)).toBeVisible();
});

it("explains where the text goes in both languages", async () => {
  renderWithProviders(<TextChangesDialog tasks={[]} getTasks={() => []} setTasks={save} today={dayjs().format("YYYY-MM-DD")} onExited={vi.fn()}/>);
  expect(screen.getByText("Nothing is sent now. You paste the text into your AI yourself.")).toBeVisible();
  await act(async () => { await i18n.changeLanguage("zh"); });
  expect(screen.getByText("现在不会发送任何内容，文字由你自己粘贴给 AI。")).toBeVisible();
});

it("saves a moved day in the example without a redundant end date", async () => {
  const today = dayjs().format("YYYY-MM-DD");
  const tomorrow = dayjs().add(1, "day").format("YYYY-MM-DD");
  const edit = { action: "edit", task: "T1", set: { date: tomorrow } };
  await review([{ ...edit, set: { ...edit.set, endDate: tomorrow } }], [newOneTimeTask(today, "Book")]);
  click("Apply 1 change");
  expect(save.mock.calls[0][0][0].beginDate).toBe(tomorrow);
  expect(JSON.parse(posts()[0][1].body).changes).toEqual([edit]);
});

it.each([false, true])("keeps the end date of a task shortened to one day (corrected: %s)", async corrected => {
  const edit = { action: "edit", task: "T1", set: { date: "2027-01-05", endDate: "2027-01-05" } };
  await review([edit], [{ ...newOneTimeTask("2027-01-01", "Book"), endDate: "2027-01-03" }]);
  if (corrected) await correctBook({ "Task name": "Read" });
  click("Apply 1 change");
  expect(save).toHaveBeenCalledWith([expect.objectContaining({ beginDate: "2027-01-05", endDate: "2027-01-05" })]);
  expect(JSON.parse(posts()[0][1].body).changes).toEqual([
    { ...edit, set: { ...edit.set, ...(corrected && { title: "Read" }) } },
  ]);
});

it("stores the changed repeat settings in the answer format", async () => {
  const date = dayjs().add(1, "day").format("YYYY-MM-DD");
  const until = dayjs().add(28, "day").format("YYYY-MM-DD");
  const edit = { action: "edit", task: "T1", set: { repeat: { every: "week", interval: 2, weekdays: [2, 4], until } } };
  await review([edit], [{ ...newOneTimeTask(date, "Book"), type: "RECURRING", recurrence: { frequency: "DAILY" } }]);
  click("Apply 1 change");
  expect(JSON.parse(posts()[0][1].body).changes).toEqual([edit]);
});

it("stores editDay resets, skipDay, finish and reopen in the answer format", async () => {
  const date = (offset: number) => dayjs().add(offset, "day").format("YYYY-MM-DD");
  const task = { ...newOneTimeTask(date(-4), "Book"), type: "RECURRING" as const, trackCompletion: true,
    recurrence: { frequency: "DAILY" as const }, location: "Home",
    occurrenceOverrides: { [date(0)]: { location: "Library" }, [date(-1)]: { completedAt: dayjs().subtract(1, "day").toISOString() } } };
  const changes = [
    { action: "editDay", task: "T1", day: date(0), set: { location: null } },
    { action: "skipDay", task: "T1", day: date(1) },
    { action: "finish", task: "T1", day: date(-2) },
    { action: "reopen", task: "T1", day: date(-1) },
  ];
  await review(changes, [task]);
  click("Apply 4 changes");
  expect(save).toHaveBeenCalledTimes(1);
  expect(JSON.parse(posts()[0][1].body).changes).toEqual(changes);
});

it("applies deletions without sharing after Turn off in the deletion question", async () => {
  await review([{ action: "delete", task: "T1" }], [newOneTimeTask(null, "Book")]);
  click("Apply 1 change");
  await act(async () => { click("Turn off"); });
  click("Delete and apply");
  expect(save).toHaveBeenCalledWith([]);
  expect(posts()).toHaveLength(0);
});

it("removes the notice and saves without sharing when the review goes offline", async () => {
  await review();
  expect(screen.getByRole("button", { name: "Turn off" })).toBeVisible();
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
  fireEvent(window, new Event("offline"));
  expect(screen.queryByRole("button", { name: "Turn off" })).toBeNull();
  click("Add 1 task");
  expect(save).toHaveBeenCalledTimes(1);
  expect(posts()).toHaveLength(0);
});

it.each([true, false])("shares only if the setting arrives before confirmation (%s)", async arrivesBeforeConfirm => {
  const profile = deferred();
  request.mockReturnValueOnce(profile.promise);
  await review();
  expect(screen.queryByRole("button", { name: "Turn off" })).toBeNull();
  const arrive = () => act(async () => { profile.resolve(reply({ shareTraining: true })); });
  if (arrivesBeforeConfirm) {
    await arrive();
    expect(screen.getByRole("button", { name: "Turn off" })).toBeVisible();
  }
  click("Add 1 task");
  if (!arrivesBeforeConfirm) await arrive();
  expect(save).toHaveBeenCalledTimes(1);
  expect(posts()).toHaveLength(arrivesBeforeConfirm ? 1 : 0);
});

it("leaves out what a new task without a day or with one day does not need", async () => {
  const date = dayjs().add(1, "day").format("YYYY-MM-DD");
  await review([add, { ...add, title: "Trip", date, endDate: date }]);
  click("Add 2 tasks");
  const { changes } = JSON.parse(posts()[0][1].body);
  expect(changes[0]).not.toHaveProperty("needsTicking");
  expect(changes[1]).toMatchObject({ title: "Trip", date });
  expect(changes[1]).not.toHaveProperty("endDate");
});

it("does not share when an existing task is linked to one that was not copied", async () => {
  const book = newOneTimeTask(null, "Book");
  const term = { ...newOneTimeTask(null, "Term"), horizon: "HORIZON" as const };
  let current = [book];
  await review([{ action: "edit", task: "T1", set: { priority: 2 } }], current, true, () => current);
  current = [{ ...book, updatedAt: dayjs().add(1, "second").toISOString() }, term];
  click("Apply 1 change");
  click(/^Book Change/);
  click("Edit: Book");
  click("More");
  fireEvent.mouseDown(screen.getByRole("combobox", { name: "Supports (optional)" }));
  fireEvent.click(screen.getByRole("option", { name: "Term" }));
  click("Save");
  await waitFor(() => expect(screen.queryByRole("button", { name: "Save" })).toBeNull());
  click("Apply 1 change");
  expect(save.mock.calls[0][0]).toContainEqual(expect.objectContaining({ title: "Book", parentId: term.id }));
  expect(posts()).toHaveLength(0);
});

it("does not share a note that differs from the line the AI proposed", async () => {
  await review([{ action: "edit", task: "T1", addNote: "Read first" }], [{ ...newOneTimeTask(null, "Book"), description: "Private" }]);
  await correctBook({ "Description (Optional)": "Private\nRead first and more" });
  click("Apply 1 change");
  expect(save).toHaveBeenCalledTimes(1);
  expect(posts()).toHaveLength(0);
});

it.each([true, false])("asks about stored examples after switching off only in the same account (%s)", async same => {
  const pending = deferred();
  request.mockReturnValueOnce(pending.promise);
  renderWithProviders(<TrainingCard owner="ann" initial/>);
  fireEvent.click(screen.getByRole("switch"));
  try {
    if (!same) pauseTaskSync();
    await act(async () => { pending.resolve(reply({})); });
  } finally {
    resumeTaskSync();
  }
  await act(async () => { await i18n.changeLanguage("zh"); });
  expect(screen.queryAllByRole("dialog")).toHaveLength(same ? 1 : 0);
});

it("reviews a pasted conversation and shares only the exact final JSON", async () => {
  const earlier = await review([{ action: "add", title: "Draft" }]);
  click("Back");
  const json = '{\n  "changes": [ { "action": "add", "title": "Study" } ]\n}';
  const conversation = [earlier, "Which subject?", "Study.", "I'll add Study. Is that right?", "Yes.", "```json", json, "```"].join("\n");
  fireEvent.change(screen.getByRole("textbox"), { target: { value: conversation } });
  click("Check the answer");
  const study = () => screen.getByRole("checkbox", { name: "Add Study" });
  expect(study()).toBeChecked();
  fireEvent.click(study());
  click("Back");
  expect(screen.getByRole("textbox")).toHaveValue(conversation);
  click("Check the answer");
  expect(study()).not.toBeChecked();
  click("Back");
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "New conversation\n" + conversation } });
  click("Check the answer");
  expect(study()).toBeChecked();
  click("Add 1 task");
  expect(JSON.parse(posts()[0][1].body)).toMatchObject({ answer: json, changes: [add] });
});
