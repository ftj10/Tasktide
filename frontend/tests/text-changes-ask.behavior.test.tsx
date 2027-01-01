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
import { setScreenWidth } from "./setup";
import { renderWithProviders } from "./test-utils";

const key = { revision: "secret-revision", last4: "Z9qX", usable: true, savedAt: "2026-12-28" };
const answer = JSON.stringify({ changes: [{ action: "add", title: "Study" }] });
const lookup = vi.fn(), ask = vi.fn(), save = vi.fn(), training = vi.fn();
const day = dayjs().format("YYYY-MM-DD");
const task = { ...newOneTimeTask(null, "Book"), title: "Book", note: "private note" };
const button = (name: string) => screen.getByRole("button", { name });
const click = (name: string) => fireEvent.click(button(name));
const write = (value: string) => fireEvent.change(screen.getByRole("textbox"), { target: { value } });
const ready = () => screen.findByRole("button", { name: "Send" });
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
  setScreenWidth(1024);
  Reflect.deleteProperty(navigator, "onLine");
  clearAuth();
});

function phoneViewport() {
  setScreenWidth(390);
  const viewport = Object.assign(new EventTarget(), { height: 384, offsetTop: 330, scale: 1 });
  vi.stubGlobal("visualViewport", viewport);
  return viewport;
}

it("fits the AI window to the phone keyboard and clears the fit on close", async () => {
  const viewport = phoneViewport();
  mount();
  await ready();
  const paper = screen.getByRole("dialog");
  expect(paper.style.height).toBe("384px");
  expect(paper.style.top).toBe("330px");
  viewport.height = 714;
  viewport.offsetTop = 0;
  viewport.dispatchEvent(new Event("resize"));
  expect(paper.style.height).toBe("714px");
  expect(paper.style.top).toBe("0px");
  click("Close");
  expect(paper.style.height).toBe("");
  expect(paper.style.top).toBe("");
});

it("keeps the focused field in view when the AI window shrinks before chat", async () => {
  const viewport = phoneViewport();
  mount();
  await ready();
  const field = screen.getByRole("textbox");
  expect(field).toHaveFocus();
  field.scrollIntoView = vi.fn();
  viewport.height = 320;
  viewport.dispatchEvent(new Event("resize"));
  expect(field.scrollIntoView).toHaveBeenCalledWith({ block: "nearest" });
  viewport.height = 384;
  viewport.dispatchEvent(new Event("resize"));
  viewport.offsetTop = 200;
  viewport.dispatchEvent(new Event("scroll"));
  expect(field.scrollIntoView).toHaveBeenCalledOnce();
});

it("fits the AI window above the keyboard on a sideways phone and keeps Enter to send", async () => {
  setScreenWidth(844);
  vi.stubGlobal("innerHeight", 390);
  const viewport = Object.assign(new EventTarget(), { height: 390, offsetTop: 0, scale: 1 });
  vi.stubGlobal("visualViewport", viewport);
  mount();
  await ready();
  const paper = screen.getByRole("dialog");
  expect(paper).toHaveClass("MuiDialog-paperFullScreen");
  viewport.height = 190;
  viewport.dispatchEvent(new Event("resize"));
  expect(paper).toHaveStyle({ height: "190px" });
  write("Study");
  const field = screen.getByRole("textbox");
  fireEvent.keyDown(field, { key: "Enter", shiftKey: true });
  expect(ask).not.toHaveBeenCalled();
  fireEvent.keyDown(field, { key: "Enter" });
  expect(await reviewed()).toBeChecked();
  expect(ask).toHaveBeenCalledOnce();
});

it("leaves Enter for typing in both AI fields on a 390 px phone", async () => {
  setScreenWidth(390);
  ask.mockResolvedValueOnce(Response.json({ text: "Which dinner?" }));
  mount();
  await ready();
  write("Move dinner");
  expect(button("Send")).toBeEnabled();
  fireEvent.keyDown(screen.getByRole("textbox"), { key: "Enter" });
  expect(ask).not.toHaveBeenCalled();
  click("Send");
  await screen.findByRole("log");
  write("Friday");
  expect(button("Send")).toBeEnabled();
  fireEvent.keyDown(screen.getByRole("textbox"), { key: "Enter" });
  expect(ask).toHaveBeenCalledOnce();
});

it("scrolls the chat on message arrival and brings the focused reply into view on viewport shrink", async () => {
  const viewport = phoneViewport();
  ask.mockResolvedValueOnce(Response.json({ text: "Which dinner?" }));
  mount();
  await ready();
  const content = screen.getByRole("textbox").closest(".MuiDialogContent-root")!;
  Object.defineProperty(content, "scrollHeight", { value: 900 });
  viewport.height = 320;
  viewport.dispatchEvent(new Event("resize"));
  expect(content.scrollTop).toBe(0);
  write("Move dinner");
  click("Send");
  expect(await screen.findByRole("log")).toHaveTextContent("Which dinner?");
  expect(content.scrollTop).toBe(900);
  const reply = screen.getByRole("textbox");
  expect(reply).toHaveFocus();
  const scrollReply = vi.fn(() => expect(content.scrollTop).toBe(900));
  reply.scrollIntoView = scrollReply;
  content.scrollTop = 0;
  viewport.height = 280;
  viewport.dispatchEvent(new Event("resize"));
  expect(content.scrollTop).toBe(900);
  expect.soft(scrollReply).toHaveBeenCalledExactlyOnceWith({ block: "nearest" });
  scrollReply.mockClear();
  content.scrollTop = 150;
  viewport.height = 384;
  viewport.dispatchEvent(new Event("resize"));
  expect.soft(content.scrollTop).toBe(150);
  expect(scrollReply).not.toHaveBeenCalled();
  content.scrollTop = 200;
  viewport.offsetTop = 200;
  viewport.dispatchEvent(new Event("scroll"));
  expect(content.scrollTop).toBe(200);
  expect(scrollReply).not.toHaveBeenCalled();
  expect(screen.getByRole("dialog").style.top).toBe("200px");
});

it("keeps the empty reply label raised without focus", async () => {
  ask.mockResolvedValueOnce(Response.json({ text: "Which dinner?" }));
  mount();
  await ready();
  write("Move dinner");
  click("Send");
  await screen.findByRole("log");
  const reply = screen.getByRole("textbox") as HTMLTextAreaElement;
  act(() => reply.blur());
  expect(reply).not.toHaveFocus();
  expect(reply).toHaveValue("");
  expect(reply.labels[0]).toHaveAttribute("data-shrink", "true");
});

it("leaves the AI window height alone on wide screens", async () => {
  vi.stubGlobal("visualViewport", Object.assign(new EventTarget(), { height: 384, offsetTop: 330, scale: 1 }));
  mount();
  await ready();
  expect(screen.getByRole("dialog").style.height).toBe("");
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
  const send = button("Send");
  fireEvent.click(send);
  fireEvent.click(send);
  expect(await reviewed()).toBeChecked();
  expect(ask).toHaveBeenCalledTimes(1);
  expect(ask).toHaveBeenCalledWith("/api/ai/ask", expect.objectContaining({ method: "POST", credentials: "include",
    headers: expect.objectContaining({ "x-tasktide-account": "ann" }), body: JSON.stringify({ revision: key.revision, messages: [{ role: "user", content: prompt }] }) }));
  expect(loadDraft("ann")).toMatchObject({ step: "write", answer, source: "claude", prompt, day });
  for (const value of [key.last4, key.revision, key.savedAt]) expect(JSON.stringify([localStorage, sessionStorage])).not.toContain(value);
  expect(screen.queryByRole("combobox")).toBeNull();
  expect(button("Turn off")).toBeVisible();
  click("Add 1 task");
  expect(training).toHaveBeenCalledWith(expect.objectContaining({ source: "claude", answer, words: "user: Study tonight\nassistant: " + answer }));
  expect(loadDraft("ann")).toBeNull();
});

it("sends the chat prompt when the preview is closed", async () => {
  mount();
  await ready();
  write("Study tonight");
  expect(button("Show what is sent")).toBeVisible();
  click("Send");
  expect(await reviewed()).toBeChecked();
  expect(ask).toHaveBeenCalledTimes(1);
  const prompt = JSON.parse(ask.mock.calls[0][1].body).messages[0].content;
  expect(prompt).toContain("Answer with one JSON object and nothing else:");
  expect(prompt).not.toContain("Work in this order:");
});

it("reviews and saves the same tasks by asking and pasting", async () => {
  for (const automatic of [true, false]) {
    const view = mount([]);
    await ready();
    write("study");
    if (automatic) click("Send");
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
  click("Send");
  expect(screen.getByRole("status")).toHaveTextContent("Claude is thinking");
  expect(screen.getByRole("textbox")).toBeDisabled();
  expect(screen.getByRole("checkbox")).toBeDisabled();
  expect(screen.getAllByRole("button")).toEqual([button("Stop")]);
  expect(button("Stop")).toHaveFocus();
  fireEvent.keyDown(button("Stop"), { key: "Escape" });
  const backdrop = document.querySelector(".MuiDialog-container")!;
  fireEvent.mouseDown(backdrop);
  fireEvent.click(backdrop);
  expect(button("Stop")).toBeVisible();
  if (action === "cancel") {
    click("Stop");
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
  expect(screen.queryByText(/Claude is thinking/)).toBeNull();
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

it.each(["words", "tasks", "reset"])("keeps chat and corrections until a confirmed reset (%s)", async action => {
  mount();
  await ready();
  write("study");
  click("Send");
  await reviewed();
  fireEvent.click(screen.getByRole("button", { name: /^Study/ }));
  click("Edit: Study");
  fireEvent.change(screen.getByRole("textbox", { name: "Task name" }), { target: { value: "Read" } });
  click("Save");
  await screen.findByRole("checkbox", { name: "Add Read" });
  expect(screen.queryByText("Back")).toBeNull();
  click("Keep talking");
  click("Check the answer");
  expect(screen.getByRole("checkbox", { name: "Add Read" })).toBeChecked();
  click("Keep talking");
  if (action === "words") write("new");
  if (action === "tasks") fireEvent.click(screen.getByRole("checkbox"));
  if (action === "reset") { click("Start over"); click("Start over"); }
  const draft = loadDraft("ann");
  if (action === "reset") expect(draft).toBeNull();
  else {
    expect(draft?.chat).toHaveLength(2);
    expect(draft?.feedback).toContain("Read");
  }
  expect(ask).toHaveBeenCalledTimes(1);
});

it.each([true, false])("rechecks the saved list against today's tasks on remount (loading %s)", async loading => {
  const view = mount();
  await ready();
  write("change");
  fireEvent.click(screen.getByRole("checkbox"));
  ask.mockImplementationOnce(async (_, init) => Response.json({ text: JSON.stringify({
    list: /"list": "(\w+)"/.exec(JSON.parse(init.body).messages[0].content)![1], changes: [{ action: "edit", task: "T1", set: { title: "Read" } }],
  }) }));
  click("Send");
  await screen.findByText("Keep talking");
  view.unmount();
  const wait = pending<boolean>();
  mount([{ ...task, updatedAt: "later" }], loading ? () => wait.promise : undefined);
  if (loading) {
    expect(screen.queryByText("Keep talking")).toBeNull();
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
  click("Send");
  expect(await reviewed()).toBeChecked();
});

it("handles delayed key state and reconnects without sending or losing words", async () => {
  const wait = pending<Response>();
  lookup.mockReturnValueOnce(wait.promise);
  mount();
  write("stay");
  expect(button("Next")).toBeEnabled();
  await act(async () => wait.resolve(Response.json({ available: true, key })));
  fireEvent.click(button("Send"), { detail: 1 });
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
  click("Send");
  expect(await screen.findByRole("alert")).toHaveTextContent(i18n.t("textChanges.askError." + reason));
  if (reason === "changed") await screen.findByText(/ending in new4/);
  expect(button("Try again")).toBeEnabled();
  expect(button("Copy instead")).toBeEnabled();
  expect(!!screen.queryByRole("link")).toBe(["wrong_key", "enter_again"].includes(reason));
  write("again");
  expect(screen.queryByRole("alert")).toBeNull();
  expect(button("Send")).toBeEnabled();
});

it("refuses oversized prompts locally and keeps unreadable answers out of the draft", async () => {
  mount();
  await ready();
  write("字".repeat(400001));
  click("Send");
  expect(screen.getByRole("alert")).toHaveTextContent("too much");
  expect(ask).not.toHaveBeenCalled();
  write("study");
  ask.mockResolvedValueOnce(Response.json({ text: "?" }));
  click("Send");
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
  expect(button("Send")).toBeVisible();
});

it("requires a fresh key after a conflict and sends only on another click", async () => {
  ask.mockResolvedValueOnce(Response.json({ reason: "changed" }, { status: 409 }));
  mount();
  await ready();
  const fresh = pending<Response>();
  lookup.mockReturnValueOnce(fresh.promise);
  write("study");
  click("Send");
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
  click("Send");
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
  expect(button("Send")).toBeEnabled();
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
  click("Send");
  expect(JSON.parse(ask.mock.calls[0][1].body).messages[0].content).toBe(prompt);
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
  click("Send");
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
  click("Send");
  await reviewed();
  current = [{ ...task, title: "Study" }];
  click("Add 1 task");
  expect(screen.getByText(/Your tasks have changed in the meantime/)).toBeVisible();
  click("Keep talking");
  write("Try this again");
  click("Send");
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
  click("Send");
  online(false);
  expect(screen.getByRole("status")).toHaveTextContent("Claude is thinking");
  expect(screen.queryByText(i18n.t("textChanges.privacy"))).toBeNull();
  click("Stop");
  await act(async () => wait.resolve(Response.json({ text: answer })));
});

it("keeps the empty answer message for Ask Claude", async () => {
  mount();
  await ready();
  write("Study");
  ask.mockResolvedValueOnce(Response.json({ text: '{"changes":[]}' }));
  click("Send");
  expect(await screen.findByRole("alert")).toHaveTextContent("This answer contains no changes.");
});

it("resumes a question, shares tasks later and sends both sides only after confirmation", async () => {
  const question = "Which {dinner}? <b>Friday</b> or Sunday?";
  ask.mockResolvedValueOnce(Response.json({ text: question }));
  const view = mount();
  await ready();
  write("Move the dinner to Saturday");
  fireEvent.keyDown(screen.getByRole("textbox"), { key: "Enter", isComposing: true });
  fireEvent.keyDown(screen.getByRole("textbox"), { key: "Enter", shiftKey: true });
  expect(ask).not.toHaveBeenCalled();
  fireEvent.keyDown(screen.getByRole("textbox"), { key: "Enter" });
  expect(await screen.findByRole("log")).toHaveTextContent(question);
  expect(screen.getByRole("textbox")).toHaveFocus();
  expect(button("Send")).toBeDisabled();
  write("Friday");
  view.unmount();
  expect(loadDraft("bob")).toBeNull();
  mount();
  await ready();
  expect(screen.getByRole("textbox")).toHaveValue("Friday");
  fireEvent.click(screen.getByRole("checkbox"));
  click("Send");
  await reviewed();
  const messages = JSON.parse(ask.mock.lastCall![1].body).messages;
  expect(messages).toHaveLength(3);
  expect(messages[1]).toEqual({ role: "assistant", content: question });
  expect(messages[2].content).toContain("Book");
  expect(messages[2].content).not.toContain("private note");
  expect(save).not.toHaveBeenCalled();
  expect(training).not.toHaveBeenCalled();
  click("Add 1 task");
  expect(training.mock.calls[0][0].words).toContain(question + "\nuser: Friday");
  expect(loadDraft("ann")).toBeNull();
});

it("sends only corrected and selected proposals on the next turn, retrying the same words", async () => {
  ask.mockResolvedValueOnce(Response.json({ text: JSON.stringify({ changes: [
    { action: "add", title: "Study" }, { action: "add", title: "Skip" },
  ] }) }));
  mount();
  await ready();
  write("Plan");
  click("Send");
  await reviewed();
  fireEvent.click(screen.getByRole("checkbox", { name: "Add Skip" }));
  fireEvent.click(screen.getByRole("button", { name: /^Study/ }));
  click("Edit: Study");
  fireEvent.change(screen.getByRole("textbox", { name: "Task name" }), { target: { value: "Read" } });
  click("Save");
  await screen.findByRole("checkbox", { name: "Add Read" });
  click("Keep talking");
  write("Make it 7 pm");
  ask.mockRejectedValueOnce(new Error());
  click("Send");
  await screen.findByRole("alert");
  expect(screen.getByRole("textbox")).toHaveValue("Make it 7 pm");
  click("Try again");
  await reviewed();
  const last = JSON.parse(ask.mock.lastCall![1].body).messages.at(-1).content;
  expect(last).toContain("Read");
  expect(last).not.toContain("Skip");
  expect(last).toContain("7 pm");
  expect(save).not.toHaveBeenCalled();
});

it("refreshes yesterday's list before requesting changes and skips oversized training", async () => {
  const view = mount();
  await ready();
  write("a".repeat(200001));
  fireEvent.click(screen.getByRole("checkbox"));
  click("Send");
  await reviewed();
  view.unmount();
  const draft = loadDraft("ann")!;
  saveDraft("ann", { ...draft, day: "2020-02-01" });
  mount([{ ...task, title: "New title", updatedAt: "2026-12-29" }]);
  await ready();
  expect(screen.queryByRole("checkbox", { name: "Add Study" })).toBeNull();
  click("Show the changes");
  await reviewed();
  const last = JSON.parse(ask.mock.lastCall![1].body).messages.at(-1).content;
  expect(last).toContain("New title");
  expect(last).toContain(day);
  click("Add 1 task");
  expect(training).not.toHaveBeenCalled();
});

it("keeps a stopped reply, replaces a changed list and rejects proposals using its old code", async () => {
  const tasks = [task];
  const wait = pending<Response>();
  ask.mockResolvedValueOnce(Response.json({ text: "Which book?" })).mockReturnValueOnce(wait.promise);
  mount(tasks);
  await ready();
  write("Move the book");
  fireEvent.click(screen.getByRole("checkbox"));
  click("Send");
  await screen.findByRole("log");
  const old = loadDraft("ann")!.snapshot!.code;
  write("Tomorrow");
  click("Send");
  click("Stop");
  expect(screen.getByRole("textbox")).toHaveValue("Tomorrow");
  await act(async () => wait.resolve(Response.json({ text: answer })));
  expect(loadDraft("ann")?.chat).toHaveLength(2);
  tasks[0] = { ...task, updatedAt: "later", title: "Updated" };
  ask.mockResolvedValueOnce(Response.json({ text: JSON.stringify({ list: old, changes: [
    { action: "delete", task: "T1" }, { action: "add", title: "Study" },
  ] }) }));
  click("Try again");
  await reviewed();
  expect(JSON.parse(ask.mock.lastCall![1].body).messages[2].content).toContain("Updated");
  expect(screen.getAllByRole("checkbox")).toHaveLength(1);
  click("Turn off");
  click("Add 1 task");
  expect(training).not.toHaveBeenCalled();
  expect(save.mock.calls[0][0]).toHaveLength(2);
});

it("returns an open review to chat when the day rolls over", async () => {
  let today = day;
  const dialog = () => <MemoryRouter><TextChangesDialog tasks={[task]} getTasks={() => [task]} setTasks={save} today={today} onExited={vi.fn()}/></MemoryRouter>;
  const view = render(dialog());
  await ready();
  write("Study");
  click("Send");
  await reviewed();
  fireEvent.click(screen.getByRole("checkbox", { name: "Add Study" }));
  today = dayjs().add(1, "day").format("YYYY-MM-DD");
  view.rerender(dialog());
  expect(await screen.findByRole("button", { name: "Show the changes" })).toBeVisible();
  expect(loadDraft("ann")?.feedback).toContain("[]");
  expect(save).not.toHaveBeenCalled();
});

it("keeps the review available at the chat limit", async () => {
  const view = mount();
  await ready();
  write("Study");
  click("Send");
  await reviewed();
  view.unmount();
  const draft = loadDraft("ann")!;
  saveDraft("ann", { ...draft, chat: Array(30).fill(draft.chat).flat() });
  mount();
  await reviewed();
  click("Keep talking");
  expect(screen.getByRole("alert")).toHaveTextContent(/limit/);
  click("Add 1 task");
  expect(save).toHaveBeenCalledOnce();
});

it("retries loading a previously shared list without sending a stale one", async () => {
  ask.mockResolvedValueOnce(Response.json({ text: "Which book?" }));
  const view = mount();
  await ready();
  write("Book");
  fireEvent.click(screen.getByRole("checkbox"));
  click("Send");
  await screen.findByRole("log");
  view.unmount();
  mount([task], vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true));
  await ready();
  write("This book");
  expect(button("Send")).toBeDisabled();
  click("Reload tasks");
  await waitFor(() => expect(button("Send")).toBeEnabled());
  expect(ask).toHaveBeenCalledTimes(1);
});

it("preserves safe changes when a private correction cannot go with the next message", async () => {
  mount();
  await ready();
  write("Change priority");
  fireEvent.click(screen.getByRole("checkbox"));
  ask.mockImplementationOnce(async (_, init) => Response.json({ text: JSON.stringify({
    list: /"list": "(\w+)"/.exec(JSON.parse(init.body).messages[0].content)![1],
    changes: [{ action: "edit", task: "T1", set: { priority: 2 } }, { action: "add", title: "Study" }],
  }) }));
  click("Send");
  await reviewed();
  fireEvent.click(screen.getByRole("button", { name: /^Book Change/ }));
  click("Edit: Book");
  fireEvent.change(screen.getByLabelText("Description (Optional)"), { target: { value: "Never share this" } });
  click("Save");
  await waitFor(() => expect(screen.queryByRole("button", { name: "Save" })).toBeNull());
  click("Keep talking");
  expect(screen.getByRole("alert")).toHaveTextContent(/private/);
  expect(loadDraft("ann")?.feedback).toContain("Study");
  expect(loadDraft("ann")?.feedback).not.toContain("Never share this");
  click("Check the answer");
  click("Apply 2 changes");
  expect(save.mock.calls[0][0]).toContainEqual(expect.objectContaining({ description: "Never share this" }));
});

it("reopens selected corrections without spending another message after reaching the limit", async () => {
  const view = mount();
  await ready();
  write("Study");
  ask.mockResolvedValueOnce(Response.json({ text: JSON.stringify({ changes: [
    { action: "add", title: "Study" }, { action: "add", title: "Skip" },
  ] }) }));
  click("Send");
  await reviewed();
  const draft = loadDraft("ann")!;
  view.unmount();
  saveDraft("ann", { ...draft, chat: Array(30).fill(draft.chat).flat() });
  const capped = mount();
  await reviewed();
  fireEvent.click(screen.getByRole("checkbox", { name: "Add Skip" }));
  capped.unmount();
  mount();
  await reviewed();
  click("Add 1 task");
  expect(ask).toHaveBeenCalledOnce();
  expect(save.mock.calls[0][0]).toHaveLength(2);
});
