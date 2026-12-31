import { MemoryRouter } from "react-router-dom";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import dayjs from "dayjs";
import { TextChangesDialog } from "../src/components/TextChangesDialog";
import { clearAuth, loadTasks, setAuth } from "../src/app/storage";
import { loadDraft, saveDraft } from "../src/app/changePrompt";
import { askClaude } from "../src/app/aiKey";
import { newOneTimeTask } from "../src/app/tasks";
import i18n from "../src/i18n";
import { renderWithProviders } from "./test-utils";

const key = { revision: "secret-revision", last4: "Z9qX", usable: true, savedAt: "2026-12-28" };
const answer = JSON.stringify({ changes: [{ action: "add", title: "Study" }] });
const lookup = vi.fn(), ask = vi.fn(), save = vi.fn(), training = vi.fn();
const day = dayjs().format("YYYY-MM-DD");
const task = { ...newOneTimeTask(null, "Book"), title: "Book", note: "private note" };
const button = (name: string) => screen.getByRole("button", { name });
const click = (name: string) => fireEvent.click(button(name));
const write = (value: string) => fireEvent.change(screen.getByRole("textbox"), { target: { value } });
const ready = () => screen.findByRole("button", { name: "Ask Claude" });
const reviewed = () => screen.findByRole("checkbox", { name: "Add Study" });
const mount = (tasks = [task], ensureTasksLoaded?: () => Promise<boolean>) =>
  renderWithProviders(<TextChangesDialog tasks={tasks} getTasks={() => tasks} setTasks={save} today={day}
    ensureTasksLoaded={ensureTasksLoaded} onExited={vi.fn()}/>);
function pending<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => { resolve = done; });
  return { promise, resolve };
}
function online(value: boolean) {
  Object.defineProperty(navigator, "onLine", { configurable: true, value });
  fireEvent(window, new Event(value ? "online" : "offline"));
}
beforeEach(async () => {
  localStorage.clear();
  sessionStorage.clear();
  setAuth("ann");
  await i18n.changeLanguage("en");
  vi.resetAllMocks();
  lookup.mockImplementation(async () => Response.json({ available: true, key }));
  ask.mockImplementation(async () => Response.json({ text: answer }));
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    if (url.endsWith("/ai-key")) return lookup();
    if (url.endsWith("/ai/ask")) return ask(url, init);
    if (url.endsWith("/training-examples")) training(JSON.parse(String(init.body)));
    return Response.json({ shareTraining: true });
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, "onLine");
  clearAuth();
});

const reasons = ["wrong_key", "enter_again", "workspace", "no_credit", "busy", "often", "running", "no_model", "declined", "too_long", "changed", "no_answer"];
it("provides both languages for every new label and reason", () => {
  for (const name of ["ask", "copyInstead", "tryAgain", "sends", "sendsTasks", "showSent", "hideSent", "waiting", "cancelled",
    "ownKey", "toSettings", ...reasons.map(reason => "askError." + reason)]) {
    expect(i18n.getResource("en", "translation", "textChanges." + name)).toMatch(/[A-Za-z]/);
    expect(i18n.getResource("zh", "translation", "textChanges." + name)).toMatch(/[\u4e00-\u9fff]/);
  }
});
it("maps auth changes and unreadable, unknown, offline, cancelled and timed out responses without retries", async () => {
  const controller = new AbortController();
  const send = () => askClaude("ann", key.revision, "words", controller.signal);
  for (const status of [409, 401, 403, 503, 500, 422]) {
    ask.mockResolvedValueOnce(Response.json({ reason: status === 422 ? "unknown" : "busy" }, { status }));
    expect(await send()).toEqual({ reason: [409, 401, 403].includes(status) ? "changed" : "no_answer" });
  }
  ask.mockResolvedValueOnce(new Response("bad")).mockRejectedValueOnce(new Error()).mockResolvedValueOnce(Response.json({ reason: "unreadable" }, { status: 422 }));
  for (let i = 0; i < 3; i++) expect(await send()).toEqual({ reason: "no_answer" });
  vi.useFakeTimers();
  ask.mockImplementation((_, { signal }) => new Promise((_, reject) => signal.addEventListener("abort", () => reject(signal.reason))));
  const result = send();
  await vi.advanceTimersByTimeAsync(149999);
  expect(ask.mock.lastCall![1].signal.aborted).toBe(false);
  await vi.advanceTimersByTimeAsync(1);
  expect(await result).toEqual({ reason: "no_answer" });
  const cancelled = send();
  controller.abort();
  expect(await cancelled).toEqual({ reason: "no_answer" });
  expect(ask).toHaveBeenCalledTimes(11);
});

it.each([false, true])("previews and sends the same prompt, then shares only the reviewed answer (tasks %s)", async withTasks => {
  mount();
  expect(await ready()).toBeDisabled();
  click("Show what is sent");
  write("Study tonight");
  if (withTasks) fireEvent.click(screen.getByRole("checkbox"));
  const prompt = document.querySelector("pre")!.textContent!;
  expect(prompt).toContain("Study tonight");
  expect(prompt).toContain("Answer with one JSON object and nothing else:");
  expect(prompt.includes("Book")).toBe(withTasks);
  expect(prompt).not.toContain("private note");
  expect(screen.getByText(/ending in Z9qX/).textContent?.includes("Notes")).toBe(withTasks);
  const send = button("Ask Claude");
  fireEvent.click(send);
  fireEvent.click(send);
  expect(await reviewed()).toBeChecked();
  expect(ask).toHaveBeenCalledTimes(1);
  expect(ask).toHaveBeenCalledWith("/api/ai/ask", expect.objectContaining({ method: "POST", credentials: "include",
    headers: expect.objectContaining({ "x-tasktide-account": "ann" }), body: JSON.stringify({ revision: key.revision, prompt }) }));
  expect(loadDraft("ann")).toMatchObject({ step: "write", answer, source: "claude", prompt, day });
  for (const value of [key.last4, key.revision, key.savedAt]) expect(JSON.stringify([localStorage, sessionStorage])).not.toContain(value);
  expect(screen.queryByRole("combobox")).toBeNull();
  expect(button("Turn off")).toBeVisible();
  click("Add 1 task");
  expect(training).toHaveBeenCalledWith(expect.objectContaining({ source: "claude", answer, words: "Study tonight" }));
  expect(loadDraft("ann")).toBeNull();
});

it("sends the JSON-only prompt when the preview is closed", async () => {
  mount();
  await ready();
  write("Study tonight");
  expect(button("Show what is sent")).toBeVisible();
  click("Ask Claude");
  expect(await reviewed()).toBeChecked();
  expect(ask).toHaveBeenCalledTimes(1);
  const { prompt } = JSON.parse(ask.mock.calls[0][1].body);
  expect(prompt).toContain("Answer with one JSON object and nothing else:");
  expect(prompt).not.toContain("Work in this order:");
});

it("reviews and saves the same tasks by asking and pasting", async () => {
  for (const automatic of [true, false]) {
    const view = mount([]);
    await ready();
    write("study");
    if (automatic) click("Ask Claude");
    else {
      click("Copy instead");
      click("I have the answer");
      write(answer);
      click("Check the answer");
      expect(loadDraft("ann")?.source).toBeUndefined();
    }
    expect(await reviewed()).toBeChecked();
    expect(screen.getByRole("status")).toHaveTextContent("Add 1");
    click("Add 1 task");
    view.unmount();
  }
  const normalized = save.mock.calls.map(([tasks]) => tasks.map((item: typeof task) => ({ ...item, id: "", createdAt: "", updatedAt: "" })));
  expect(normalized[0]).toEqual(normalized[1]);
});

it.each(["cancel", "leave", "switch", "end", "renew", "pagehide"])("locks while waiting and settles after %s", async action => {
  const wait = pending<Response>();
  ask.mockReturnValueOnce(wait.promise);
  const view = mount();
  await ready();
  write("stay");
  click("Ask Claude");
  expect(screen.getByRole("status")).toHaveTextContent("Claude is working");
  expect(screen.getByRole("textbox")).toBeDisabled();
  expect(screen.getByRole("checkbox")).toBeDisabled();
  expect(screen.getAllByRole("button")).toEqual([button("Cancel")]);
  expect(button("Cancel")).toHaveFocus();
  fireEvent.keyDown(button("Cancel"), { key: "Escape" });
  const backdrop = document.querySelector(".MuiDialog-container")!;
  fireEvent.mouseDown(backdrop);
  fireEvent.click(backdrop);
  expect(button("Cancel")).toBeVisible();
  if (action === "cancel") {
    click("Cancel");
    expect(screen.getByRole("alert")).toHaveTextContent("Cancelled");
    expect(screen.getByRole("alert")).toHaveClass("MuiAlert-standardInfo");
  } else if (action === "leave") {
    view.unmount();
    mount();
    await ready();
  } else if (action === "pagehide") {
    fireEvent(window, new Event("pagehide"));
    fireEvent(window, new Event("pageshow"));
  } else if (action === "end") {
    vi.stubGlobal("fetch", async () => new Response(null, { status: 401 }));
    vi.spyOn(console, "error").mockImplementation(() => {});
    await act(async () => { await loadTasks().catch(() => {}); });
  } else act(() => setAuth(action === "renew" ? "ann" : "bob"));
  if (action === "cancel" || action === "leave" || action === "pagehide") expect(ask.mock.calls[0][1].signal.aborted).toBe(true);
  await act(async () => wait.resolve(Response.json({ text: answer })));
  expect(screen.queryByText(/Claude is working/)).toBeNull();
  if (action === "end" || action === "renew") {
    expect(await reviewed()).toBeChecked();
    expect(loadDraft("ann")?.answer).toBe(answer);
    click("Add 1 task");
    expect(save).toHaveBeenCalledTimes(action === "renew" ? 1 : 0);
    return;
  }
  if (action === "switch") expect(screen.getByRole("alert")).toHaveTextContent(i18n.t("textChanges.askError.changed"));
  if (action === "pagehide") expect(screen.getByRole("alert")).toHaveTextContent(i18n.t("textChanges.askError.no_answer"));
  expect(screen.getByRole("textbox")).toHaveValue("stay");
  expect(loadDraft("ann")?.answer).toBeUndefined();
  expect(loadDraft("bob")).toBeNull();
  expect(ask).toHaveBeenCalledTimes(1);
});

it.each(["words", "tasks", "copy", "reset"])("keeps corrections across Back and drops the asked answer on %s", async action => {
  mount();
  await ready();
  write("study");
  click("Ask Claude");
  await reviewed();
  fireEvent.click(screen.getByRole("button", { name: /^Study/ }));
  click("Edit: Study");
  fireEvent.change(screen.getByRole("textbox", { name: "Task name" }), { target: { value: "Read" } });
  click("Save");
  await screen.findByRole("checkbox", { name: "Add Read" });
  click("Back");
  expect(screen.queryByText("I have the answer")).toBeNull();
  click("Check the answer");
  expect(screen.getByRole("checkbox", { name: "Add Read" })).toBeChecked();
  click("Back");
  if (action === "words") write("new");
  if (action === "tasks") fireEvent.click(screen.getByRole("checkbox"));
  if (action === "copy") click("Copy instead");
  if (action === "reset") { click("Start over"); click("Start over"); }
  const draft = loadDraft("ann");
  expect(draft?.source).toBeUndefined();
  expect(draft?.answer).toBeUndefined();
  if (action !== "copy") expect(draft?.prompt).toBeFalsy();
  expect(ask).toHaveBeenCalledTimes(1);
});

it.each([true, false])("rechecks the saved list against today's tasks on remount (loading %s)", async loading => {
  const view = mount();
  await ready();
  write("change");
  fireEvent.click(screen.getByRole("checkbox"));
  ask.mockImplementationOnce(async (_, init) => Response.json({ text: JSON.stringify({
    list: /"list": "(\w+)"/.exec(JSON.parse(init.body).prompt)![1], changes: [{ action: "edit", task: "T1", set: { title: "Read" } }],
  }) }));
  click("Ask Claude");
  await screen.findByText("Back");
  view.unmount();
  const wait = pending<boolean>();
  mount([{ ...task, updatedAt: "later" }], loading ? () => wait.promise : undefined);
  if (loading) {
    expect(screen.queryByText("Back")).toBeNull();
    await act(async () => wait.resolve(true));
  }
  expect(await screen.findByText(/has changed since you copied/)).toBeVisible();
  expect(ask).toHaveBeenCalledTimes(1);
});

it.each(["yesterday", "broken"])("ignores %s answers without losing words", async mode => {
  saveDraft("ann", { words: "study", step: "write", prompt: "old", withTasks: false, snapshot: null, source: "claude",
    day: mode === "yesterday" ? "2020-01-01" : day, answer: mode === "broken" ? "?" : answer });
  mount();
  await ready();
  expect(screen.getByRole("textbox")).toHaveValue("study");
  expect(screen.queryByText("Check the answer")).toBeNull();
  expect(screen.queryByText("I have the answer")).toBeNull();
  expect(ask).not.toHaveBeenCalled();
});

it("opens review even if saving the answer fails", async () => {
  mount();
  await ready();
  write("study");
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("full"); });
  click("Ask Claude");
  expect(await reviewed()).toBeChecked();
});

it("handles delayed key state and reconnects without sending or losing words", async () => {
  const wait = pending<Response>();
  lookup.mockReturnValueOnce(wait.promise);
  mount();
  write("stay");
  expect(button("Next")).toBeEnabled();
  await act(async () => wait.resolve(Response.json({ available: true, key })));
  fireEvent.click(button("Ask Claude"), { detail: 1 });
  expect(ask).not.toHaveBeenCalled();
  online(false);
  expect(button("Next")).toBeEnabled();
  online(true);
  await ready();
  expect(screen.getByRole("textbox")).toHaveValue("stay");
  expect(lookup).toHaveBeenCalledTimes(2);
});

it.each([null, { ...key, usable: false }, undefined])("offers Settings only for available keys (%j)", async stored => {
  if (stored === undefined) lookup.mockRejectedValueOnce(new Error());
  else lookup.mockResolvedValueOnce(Response.json({ available: true, key: stored }));
  await act(async () => { mount(); });
  write("stay");
  expect(button("Next")).toBeEnabled();
  if (stored === undefined) expect(screen.queryByRole("link")).toBeNull();
  else {
    const link = screen.getByRole("link", { name: "Open Settings" });
    expect(link).toHaveAttribute("href", "/settings/ai");
    fireEvent.click(link);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(loadDraft("ann")?.words).toBe("stay");
  }
});

it.each(reasons)("shows %s on the write step, and clears it when editing", async reason => {
  ask.mockResolvedValueOnce(Response.json({ reason }, { status: reason === "changed" ? 409 : 422 }));
  mount();
  await ready();
  lookup.mockResolvedValueOnce(Response.json({ available: true, key: { ...key, last4: "new4", revision: "new" } }));
  write("study");
  click("Ask Claude");
  expect(await screen.findByRole("alert")).toHaveTextContent(i18n.t("textChanges.askError." + reason));
  if (reason === "changed") await screen.findByText(/ending in new4/);
  expect(button("Try again")).toBeEnabled();
  expect(button("Copy instead")).toBeEnabled();
  expect(!!screen.queryByRole("link")).toBe(["wrong_key", "enter_again"].includes(reason));
  write("again");
  expect(screen.queryByRole("alert")).toBeNull();
  expect(button("Ask Claude")).toBeEnabled();
});

it("refuses oversized prompts locally and keeps unreadable answers out of the draft", async () => {
  mount();
  await ready();
  write("字".repeat(400001));
  click("Ask Claude");
  expect(screen.getByRole("alert")).toHaveTextContent("too much");
  expect(ask).not.toHaveBeenCalled();
  write("study");
  ask.mockResolvedValueOnce(Response.json({ text: "?" }));
  click("Ask Claude");
  expect(await screen.findByRole("alert")).toHaveTextContent(/can't read this answer/);
  expect(loadDraft("ann")?.answer).toBeUndefined();
  expect(button("Try again")).toBeEnabled();
});

it("ignores an older key lookup that completes after reconnecting", async () => {
  const old = pending<Response>();
  lookup.mockReturnValueOnce(old.promise);
  mount();
  online(false);
  online(true);
  await ready();
  await act(async () => old.resolve(Response.json({ available: true, key: null })));
  expect(button("Ask Claude")).toBeVisible();
});

it("requires a fresh key after a conflict and sends only on another click", async () => {
  ask.mockResolvedValueOnce(Response.json({ reason: "changed" }, { status: 409 }));
  mount();
  await ready();
  const fresh = pending<Response>();
  lookup.mockReturnValueOnce(fresh.promise);
  write("study");
  click("Ask Claude");
  await screen.findByRole("alert");
  expect(screen.queryByText("Try again")).toBeNull();
  expect(screen.queryByText(/ending in Z9qX/)).toBeNull();
  await act(async () => fresh.resolve(Response.json({ available: true, key: { ...key, revision: "second", last4: "new4" } })));
  expect(ask).toHaveBeenCalledTimes(1);
  click("Try again");
  await reviewed();
  expect(JSON.parse(ask.mock.calls[1][1].body).revision).toBe("second");
});

it("stops on pagehide and reopens only the words while the list is still loading", async () => {
  const wait = pending<Response>();
  ask.mockReturnValueOnce(wait.promise);
  const view = mount();
  await ready();
  write("keep");
  fireEvent.click(screen.getByRole("checkbox"));
  click("Ask Claude");
  fireEvent(window, new Event("pagehide"));
  expect(ask.mock.calls[0][1].signal.aborted).toBe(true);
  view.unmount();
  const loading = pending<boolean>();
  mount([task], () => loading.promise);
  expect(await ready()).toBeDisabled();
  expect(button("Copy instead")).toBeDisabled();
  await act(async () => {
    wait.resolve(Response.json({ text: answer }));
    loading.resolve(true);
  });
  expect(button("Ask Claude")).toBeEnabled();
  expect(screen.getByRole("textbox")).toHaveValue("keep");
  expect(loadDraft("ann")?.answer).toBeUndefined();
  expect(ask).toHaveBeenCalledTimes(1);
});

it("updates the preview when tasks change and reviews against the list at send time", async () => {
  const wait = pending<Response>();
  ask.mockReturnValueOnce(wait.promise);
  let tasks = [task];
  const dialog = () => <TextChangesDialog tasks={tasks} getTasks={() => tasks} setTasks={save} today={day} onExited={vi.fn()}/>;
  const { rerender } = render(dialog(), { wrapper: MemoryRouter });
  await ready();
  write("change");
  fireEvent.click(screen.getByRole("checkbox"));
  click("Show what is sent");
  expect(document.querySelector("pre")).toHaveTextContent("Book");
  tasks = [{ ...task, title: "Changed", updatedAt: "changed" }];
  rerender(dialog());
  const prompt = document.querySelector("pre")!.textContent!;
  expect(prompt).toContain("Changed");
  click("Ask Claude");
  expect(JSON.parse(ask.mock.calls[0][1].body).prompt).toBe(prompt);
  tasks = [{ ...task, title: "Later", updatedAt: "later" }];
  rerender(dialog());
  await act(async () => wait.resolve(Response.json({ text: JSON.stringify({
    list: /"list": "(\w+)"/.exec(prompt)![1], changes: [{ action: "edit", task: "T1", set: { title: "Read" } }],
  }) })));
  expect(loadDraft("ann")?.snapshot?.tasks[0].updatedAt).toBe("changed");
  expect(screen.getByText(/has changed since you copied/)).toBeVisible();
});

it("starts with the words the day after checking a pasted answer", async () => {
  saveDraft("ann", { words: "study", step: "paste", prompt: "old", withTasks: false, snapshot: null, day: "2020-01-01", answer });
  await act(async () => { mount(); });
  expect(screen.getByRole("textbox")).toHaveValue("study");
  expect(button("I have the answer")).toBeVisible();
  expect(ask).not.toHaveBeenCalled();
});

it("unticks a duplicate that arrived while Claude was working before the list rerendered", async () => {
  const wait = pending<Response>();
  ask.mockReturnValueOnce(wait.promise);
  let current = [task];
  renderWithProviders(<TextChangesDialog tasks={current} getTasks={() => current} setTasks={save} today={day} onExited={vi.fn()}/>);
  await ready();
  write("study");
  click("Ask Claude");
  current = [{ ...task, title: "Study" }];
  await act(async () => wait.resolve(Response.json({ text: answer })));
  expect(await reviewed()).not.toBeChecked();
  expect(screen.getByText(i18n.t("textChanges.duplicate"))).toBeVisible();
});

it("clears the previous list warning when asking again", async () => {
  let current = [task];
  renderWithProviders(<TextChangesDialog tasks={current} getTasks={() => current} setTasks={save} today={day} onExited={vi.fn()}/>);
  await ready();
  write("study");
  click("Ask Claude");
  await reviewed();
  current = [{ ...task, title: "Study" }];
  click("Add 1 task");
  expect(screen.getByText(/Your tasks have changed in the meantime/)).toBeVisible();
  click("Back");
  click("Ask Claude");
  await reviewed();
  expect(screen.queryByText(/Your tasks have changed in the meantime/)).toBeNull();
});

it.each([answer, "?"])("keeps a new paste while the list loads over saved answer %s", async saved => {
  saveDraft("ann", { words: "study", step: "paste", prompt: "old", withTasks: false, snapshot: null, day, answer: saved });
  const loading = pending<boolean>();
  mount([], () => loading.promise);
  const replacement = answer.replace("Study", "Read");
  write(replacement);
  await act(async () => loading.resolve(true));
  expect(screen.getByRole("textbox")).toHaveValue(replacement);
  click("Check the answer");
  expect(screen.getByRole("checkbox", { name: "Add Read" })).toBeChecked();
  click("Add 1 task");
  expect(save).toHaveBeenCalledWith([expect.objectContaining({ title: "Read" })]);
});

it("aligns the preview button with the text on the left", async () => {
  mount();
  await ready();
  expect(button("Show what is sent")).toHaveStyle({ alignSelf: "flex-start", paddingLeft: "0px" });
});

it("hides the copy privacy message when going offline while waiting", async () => {
  const wait = pending<Response>();
  ask.mockReturnValueOnce(wait.promise);
  mount();
  await ready();
  write("study");
  click("Ask Claude");
  online(false);
  expect(screen.getByRole("status")).toHaveTextContent("Claude is working");
  expect(screen.queryByText(i18n.t("textChanges.privacy"))).toBeNull();
  click("Cancel");
  await act(async () => wait.resolve(Response.json({ text: answer })));
});

it("keeps the empty answer message for Ask Claude", async () => {
  mount();
  await ready();
  write("Study");
  ask.mockResolvedValueOnce(Response.json({ text: '{"changes":[]}' }));
  click("Ask Claude");
  expect(await screen.findByRole("alert")).toHaveTextContent("This answer contains no changes.");
});
