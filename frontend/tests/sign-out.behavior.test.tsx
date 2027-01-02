import { act, fireEvent, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { limitStorage } from "./limitedStorage";
import { saveDraft } from "../src/app/changePrompt";
import { saveUnfinished, whileSaving } from "../src/app/syllabusUnfinished";
import { syncPushSubscription } from "../src/app/pushNotifications";
import { useDeviceNotifications } from "../src/components/useDeviceNotifications";
import App from "../src/App";
import * as storage from "../src/app/storage";
import { LATEST_RELEASE_ID } from "../src/app/releaseNotes";
import { renderWithProviders } from "./test-utils";
import i18n from "../src/i18n";

const stamp = "tasktide_signing_out";
const mark = "tasktide_signed_out:ann";
const copies = ["tasktide_tasks_cache_v1", "tasktide_tasks_cache_partial_v1", "tasktide_reminders_cache_v1", "tasktide_text_changes_v1"];
const queue = "tasktide_tasks_sync_queue_v1:ann";
const reload = vi.fn();
function pendingResponse() {
  let resolve!: (response: Response) => void;
  const promise = new Promise<Response>(finish => { resolve = finish; });
  return { promise, resolve };
}
let logout: ReturnType<typeof pendingResponse>;
const server = vi.fn(async (url: string, options: RequestInit = {}) => {
  if (url.endsWith("/notifications/public-key")) return Response.json({ publicKey: "AAAA" });
  if (url.endsWith("/session")) return Response.json({ username: "ann", role: "USER" });
  if (url.endsWith("/logout") && options.method === "POST") return logout.promise;
  return Response.json(/\/(tasks|reminders)$/.test(url) ? [] : {});
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

beforeEach(async () => {
  localStorage.clear();
  storage.setAuth("ann");
  localStorage.setItem("tasktide:onboarding:v1.18.4", "done");
  localStorage.setItem("release-notes-seen:ann", LATEST_RELEASE_ID);
  await i18n.changeLanguage("en");
  logout = pendingResponse();
  server.mockClear();
  vi.stubGlobal("fetch", server);
  reload.mockClear();
  vi.stubGlobal("location", { ...window.location, reload });
});

async function settings() {
  renderWithProviders(<App />, "/settings");
  return screen.findByRole("button", { name: "Logout" }, { timeout: 4000 });
}

function contents() {
  const values = { ...localStorage };
  delete values[stamp];
  return values;
}

it("waits for 200 before clearing only the departing account and reloading", async () => {
  const button = await settings();
  storage.addSavedAccount("bob", "second");
  storage.addSavedAccount("ann", "first");
  for (const name of copies) {
    localStorage.setItem(name + ":ann", JSON.stringify({ chat: ["private"] }));
    localStorage.setItem(name + ":bob", "other");
  }
  for (const key of ["tasktide_look_v1", "tasktide_text_size_v1", "tasktide_plan_view_v1", "tasktide_calendar_view_v1",
    "tasktide_plan_open_v2", "i18nextLng", "defaultMapProvider", "tasktide_notifications_off", "notification-history",
    "tasktide_last_time_zone", "tasktide_lastWeekStart_v1", "tasktide_routine_review_v1:ann", "tasktide_repeat:ann",
    "tasktide_notify:ann", "tasktide_tasks_cache_v1", "tasktide_tasks_sync_queue_v1", "tasktide_tasks_legacy_seen",
    "tasktide_tasks_sync_queue_v1:bob", "syllabus_wizard_draft:bob"]) localStorage.setItem(key, "kept");
  const before = contents();
  fireEvent.click(button);
  await waitFor(() => expect(server).toHaveBeenCalledWith("/api/logout", expect.objectContaining({ method: "POST", credentials: "include" })));
  expect(contents()).toEqual(before);
  expect(screen.getByText("Signing out…")).toBeVisible();
  expect(localStorage.getItem(stamp)).toBeTruthy();
  expect(reload).not.toHaveBeenCalled();
  await act(async () => logout.resolve(new Response(new ReadableStream())));
  expect(reload).toHaveBeenCalledOnce();
  expect(screen.getByLabelText(/^Username/)).toBeVisible();
  expect(screen.queryByText(i18n.t("app.noOfflineCopy"))).toBeNull();
  expect(screen.queryByText(i18n.t("app.tasksNotLoaded"))).toBeNull();
  for (const key of [...copies.map(name => name + ":ann"), "tasktide_username", "tasktide_user_role"]) delete before[key];
  before.savedAccounts = JSON.stringify([{ username: "bob", switchToken: "second" }]);
  expect(localStorage.getItem(mark)).toBeTruthy();
  expect({ ...localStorage }).toEqual({ ...before, [mark]: localStorage.getItem(mark) });
});

const failure = "Signing out needs a connection. You are still signed in.";

it("leaves notifications and data alone offline and retries on the same button", async () => {
  const button = await settings();
  expect(screen.getByText("Signing out removes your tasks from this browser. Your look and settings stay.")).toBeVisible();
  const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
  const before = contents();
  server.mockClear();
  fireEvent.click(button);
  expect(screen.getByRole("alert")).toHaveTextContent(failure);
  expect(server).not.toHaveBeenCalled();
  expect({ ...localStorage }).toEqual(before);
  expect(button.parentElement).toHaveStyle({ gap: "8px" });
  expect(button.nextElementSibling).toBe(screen.getByRole("alert"));
  expect(button.nextElementSibling?.nextElementSibling).toHaveTextContent(i18n.t("settings.account.signOutNote"));
  online.mockReturnValue(true);
  logout.resolve(new Response());
  fireEvent.click(button);
  await waitFor(() => expect(reload).toHaveBeenCalledOnce());
});

const draft = "syllabus_wizard_draft:ann";
const reminders = "tasktide_reminders_sync_queue_v1:ann";
const edits = "tasktide_missing_edits_v1:ann";
const leave = () => fireEvent.click(screen.getByRole("button", { name: "Sign out anyway" }));
const question = () => screen.findByRole("dialog", { name: "Not everything is saved yet" });

it.each(["Stay", "Escape", "Backdrop", "Leave"])("asks before losing an unsent change and respects %s", async action => {
  const button = await settings();
  const change = JSON.stringify([{ type: "delete", taskId: "one" }]);
  localStorage.setItem(queue, change);
  server.mockResolvedValueOnce(new Response(null, { status: 500 }));
  fireEvent.click(button);
  const dialog = await question();
  expect(dialog).toHaveTextContent("1 change has not been sent yet.");
  expect(dialog).toHaveTextContent("it is removed");
  const stay = screen.getByRole("button", { name: "Stay signed in" });
  expect(stay).toHaveFocus();
  expect(stay).toHaveStyle({ minHeight: "44px" });
  const danger = screen.getByRole("button", { name: "Sign out anyway" });
  expect(danger).toHaveClass("MuiButton-colorError");
  expect(danger).not.toHaveClass("MuiButton-contained");
  expect(danger).toHaveStyle({ minHeight: "44px" });
  expect(localStorage.getItem(queue)).toBe(change);
  if (action === "Leave") {
    logout.resolve(new Response());
    leave();
    await waitFor(() => expect(reload).toHaveBeenCalledOnce());
    expect(localStorage.getItem(queue)).toBeNull();
    return;
  }
  const retry = pendingResponse();
  server.mockReturnValueOnce(retry.promise);
  if (action === "Stay") fireEvent.click(stay);
  if (action === "Escape") fireEvent.keyDown(dialog, { key: "Escape" });
  if (action === "Backdrop") {
    fireEvent.mouseDown(dialog.parentElement!);
    fireEvent.click(dialog.parentElement!);
  }
  await waitFor(() => expect(button).toHaveFocus());
  expect(storage.getUsername()).toBe("ann");
  expect(localStorage.getItem(queue)).toBe(change);
  await act(async () => retry.resolve(new Response()));
  expect(localStorage.getItem(queue)).toBeNull();
});

it.each([400, 404, 413])("keeps a refused update (%i) waiting through Stay and failed logout", async status => {
  const button = await settings();
  storage.enqueueTaskChanges([], [{ id: "one", title: "private", type: "ONCE", createdAt: "", updatedAt: "" }], []);
  const original = localStorage.getItem(queue);
  for (const stay of [true, false]) {
    server.mockResolvedValueOnce(Response.json({ error: "Task not found" }, { status }));
    fireEvent.click(button);
    expect(await question()).toHaveTextContent("1 change has not been sent yet.");
    expect(localStorage.getItem(queue)).toBe(original);
    expect(localStorage.getItem(edits)).toBeNull();
    if (!stay) server.mockReturnValueOnce(logout.promise);
    server.mockResolvedValueOnce(new Response(null, { status: 500 }));
    if (stay) fireEvent.click(screen.getByText("Stay signed in"));
    else {
      logout.resolve(new Response(null, { status: 500 }));
      leave();
      await screen.findByText(failure);
    }
    await waitFor(() => expect(storage.canSend()).toBe(true));
    expect(localStorage.getItem(queue)).toBe(original);
  }
});

const reminder = { id: "r", title: "private", content: "", emergency: 5 as const, done: false, createdAt: "", updatedAt: "" };

it("counts a refused reminder and one given up in memory through Stay and an error", async () => {
  const button = await settings();
  const write = limitStorage(0);
  server.mockRejectedValueOnce(new TypeError("offline"));
  await storage.saveReminder(reminder);
  write.mockRestore();
  const waiting = JSON.stringify([{ ...reminder, id: "other" }]);
  localStorage.setItem(reminders, waiting);
  for (const stay of [true, false]) {
    server.mockResolvedValueOnce(Response.json({ error: "bad" }, { status: 400 }));
    fireEvent.click(button);
    expect(await question()).toHaveTextContent("2 changes have not been sent yet.");
    expect(localStorage.getItem(reminders)).toBe(waiting);
    if (!stay) server.mockReturnValueOnce(logout.promise);
    server.mockResolvedValueOnce(new Response(null, { status: 500 }));
    if (stay) fireEvent.click(screen.getByText("Stay signed in"));
    else {
      logout.resolve(new Response(null, { status: 500 }));
      leave();
      await screen.findByText(failure);
    }
    await waitFor(() => expect(storage.canSend()).toBe(true));
    expect(localStorage.getItem(reminders)).toBe(waiting);
  }
  expect(storage.takeLostReminders()).toEqual([reminder]);
});

it.each([false, true])("asks for an import alone, saving = %s", async saving => {
  const button = await settings();
  const savedAt = Date.now();
  localStorage.setItem(draft, JSON.stringify({ savedAt }));
  await whileSaving(saving ? savedAt : undefined, async () => {
    fireEvent.click(button);
    expect(await question()).toHaveTextContent("An import you have not finished is waiting.");
    expect(screen.queryByText(/not been sent/)).toBeNull();
    logout.resolve(new Response());
    leave();
    await waitFor(() => expect(reload).toHaveBeenCalledOnce());
    expect(localStorage.getItem(draft)).toBeNull();
  });
});

it("asks again for changed work and compares all four lists separately at 200", async () => {
  const button = await settings();
  localStorage.setItem(edits, "[{}]");
  fireEvent.click(button);
  expect(await question()).toHaveTextContent("1 change has not been sent yet.");
  localStorage.setItem(queue, '[{"type":"delete","taskId":"one"}]');
  localStorage.setItem(reminders, JSON.stringify([reminder]));
  localStorage.setItem(draft, JSON.stringify({ savedAt: Date.now() }));
  leave();
  expect(await screen.findByText("3 changes have not been sent yet.")).toBeVisible();
  expect(screen.getByText(/An import/)).toBeVisible();
  localStorage.setItem(draft, JSON.stringify({ savedAt: Date.now() + 123 }));
  await act(async () => leave());
  expect(await question()).toBeVisible();
  expect(screen.getByRole("button", { name: "Stay signed in" })).toHaveFocus();
  leave();
  await screen.findByText("Signing out…");
  const changed = [queue, reminders, edits, draft].map(key => {
    const value = localStorage.getItem(key) + " ";
    localStorage.setItem(key, value);
    return [key, value];
  });
  await act(async () => logout.resolve(new Response()));
  expect(reload).toHaveBeenCalledOnce();
  for (const [key, value] of changed) expect(localStorage.getItem(key)).toBe(value);
});

const advance = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

it.each(["send", "logout", "500", "204"])("recovers from %s without clearing anything", async step => {
  const button = await settings();
  const pending = pendingResponse();
  if (step === "send") {
    localStorage.setItem(queue, '[{"type":"delete","taskId":"slow"}]');
    server.mockReturnValueOnce(pending.promise).mockResolvedValueOnce(new Response(null, { status: 500 }));
  }
  const before = contents();
  vi.useFakeTimers();
  fireEvent.click(button);
  await advance(0);
  if (step === "send" || step === "logout") {
    await advance(step === "send" ? 4999 : 7999);
    expect(screen.queryByText(failure)).toBeNull();
    await advance(1);
  } else await act(async () => logout.resolve(new Response(null, { status: Number(step) })));
  expect(screen.getByRole("alert")).toHaveTextContent(failure);
  expect(storage.canSend()).toBe(true);
  expect({ ...localStorage }).toEqual(before);
  const request = server.mock.calls.find(([url]) => url.endsWith("/logout"));
  if (step === "send") expect(request).toBeUndefined();
  if (step === "logout") {
    expect(request?.[1]?.signal?.aborted).toBe(true);
    expect(request?.[1]?.keepalive).toBeUndefined();
  }
  await act(async () => {
    pending.resolve(new Response(null, { status: 500 }));
    logout.resolve(new Response());
  });
  expect(reload).not.toHaveBeenCalled();
  expect({ ...localStorage }).toEqual(before);
});

it("waits out another tab's stamp without sending or removing it", async () => {
  const button = await settings();
  vi.useFakeTimers();
  const other = JSON.stringify({ id: "other", time: Date.now() });
  localStorage.setItem(stamp, other);
  fireEvent.click(button);
  await advance(9999);
  expect(screen.queryByText(failure)).toBeNull();
  await advance(1);
  expect(screen.getByRole("alert")).toHaveTextContent(failure);
  expect(localStorage.getItem(stamp)).toBe(other);
  expect(server.mock.calls.some(([url]) => url.endsWith("/logout"))).toBe(false);
});

it("blocks the page, submits once and leaves a replacement stamp alone", async () => {
  const button = await settings();
  const plan = screen.getAllByRole("link", { name: "Plan" })[0];
  fireEvent.click(button);
  fireEvent.click(button);
  await screen.findByText("Signing out…");
  expect(screen.getByRole("status")).toHaveTextContent("Signing out…");
  expect(screen.getByRole("progressbar")).toBeVisible();
  const status = screen.getByRole("status");
  expect(status.closest(".MuiDialog-paper")).toBeNull();
  expect(status).toHaveStyle({ alignItems: "center", justifyContent: "center" });
  expect(status).toHaveFocus();
  fireEvent.keyDown(status, { key: "Escape" });
  fireEvent.click(status);
  expect(status).toBeVisible();
  fireEvent.click(plan);
  expect(button).toBeInTheDocument();
  expect(screen.queryByRole("link", { name: "Plan" })).toBeNull();
  expect(server.mock.calls.filter(([url]) => url.endsWith("/logout"))).toHaveLength(1);
  const other = JSON.stringify({ id: "other", time: Date.now() });
  localStorage.setItem(stamp, other);
  await act(async () => logout.resolve(new Response()));
  expect(localStorage.getItem(stamp)).toBe(other);
});

function pushDevice(delay = 0) {
  let subscribed = true;
  const unsubscribe = vi.fn(async () => {
    if (delay) await new Promise(resolve => setTimeout(resolve, delay));
    subscribed = false;
    return true;
  });
  const device = { endpoint: "device", unsubscribe, toJSON: () => ({ keys: {} }) };
  const worker = async () => ({ pushManager: {
    getSubscription: async () => subscribed ? device : null,
    subscribe: async () => { subscribed = true; return device; },
  } });
  vi.stubGlobal("Notification", { permission: "granted" });
  vi.stubGlobal("PushManager", class {});
  Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: { register: worker, getRegistration: worker } });
  return { unsubscribe, subscribed: () => subscribed };
}
afterEach(() => { Reflect.deleteProperty(navigator, "serviceWorker"); });

const pushPosts = () => server.mock.calls.filter(([url, init]) => url.endsWith("/subscriptions") && init?.method === "POST");

it("waits for server removal first and gives both halves three seconds together", async () => {
  const device = pushDevice(10000);
  const button = await settings();
  expect(pushPosts().length).toBeGreaterThan(0);
  server.mockClear();
  vi.useFakeTimers();
  const start = Date.now();
  server.mockImplementationOnce(() => new Promise(resolve => setTimeout(() => resolve(new Response()), 2000)));
  fireEvent.click(button);
  await advance(1999);
  expect(server).toHaveBeenLastCalledWith("/api/notifications/subscriptions", expect.objectContaining({ method: "DELETE" }));
  expect(device.unsubscribe).not.toHaveBeenCalled();
  await advance(1);
  expect(device.unsubscribe).toHaveBeenCalledOnce();
  await advance(999);
  expect(server.mock.calls.some(([url]) => url.endsWith("/logout"))).toBe(false);
  await advance(1);
  expect(server).toHaveBeenLastCalledWith("/api/logout", expect.anything());
  expect(JSON.parse(localStorage.getItem(stamp)!).time).toBe(start + 3000);
  fireEvent(window, new Event("focus"));
  vi.resetModules();
  const otherTab = await import("../src/app/pushNotifications");
  await otherTab.syncPushSubscription("en", "focus");
  await advance(100);
  expect(pushPosts()).toHaveLength(0);
  await act(async () => logout.resolve(new Response()));
  fireEvent(window, new StorageEvent("storage", { key: stamp }));
  await advance(10000);
  expect(device.subscribed()).toBe(false);
  expect(pushPosts()).toHaveLength(0);
});

it("registers again after a failure without needing focus", async () => {
  const device = pushDevice();
  const button = await settings();
  server.mockClear();
  server.mockResolvedValueOnce(new Response()).mockReturnValueOnce(logout.promise)
    .mockResolvedValueOnce(Response.json({ publicKey: "AAAA" }));
  fireEvent.click(button);
  await screen.findByText("Signing out…");
  expect(device.subscribed()).toBe(false);
  await act(async () => logout.resolve(new Response(null, { status: 500 })));
  await waitFor(() => expect(pushPosts()).toHaveLength(1));
  expect(device.subscribed()).toBe(true);
});

it("shows unconfirmed in Notifications when push recovery after failed logout cannot reach the server", async () => {
  const device = pushDevice();
  renderWithProviders(<App />, "/settings/notifications");
  expect(await screen.findByText("This device gets notifications.")).toBeVisible();
  const button = screen.getByRole("button", { name: "Logout" });
  expect(navigator.onLine).toBe(true);
  const unreachable = vi.fn(async (url: string, options?: RequestInit) => {
    if (/\/(logout|notifications\/public-key|notifications\/subscriptions)$/.test(url)) {
      throw new TypeError("Failed to fetch");
    }
    return server(url, options);
  });
  vi.stubGlobal("fetch", unreachable);
  await act(async () => { fireEvent.click(button); });
  expect(device.subscribed()).toBe(false);
  expect(screen.getByRole("alert")).toHaveTextContent(failure);
  expect(unreachable).toHaveBeenCalledWith("/api/notifications/public-key", expect.anything());
  expect(screen.getByText("Could not reach TaskTide. Try again when you are online.")).toBeVisible();
});

it.each(["removed", "old", "marked"])("defers notification registration until a stamp is %s", async outcome => {
  pushDevice();
  vi.useFakeTimers();
  localStorage.setItem(stamp, JSON.stringify({ id: "another", time: Date.now() }));
  await syncPushSubscription("en", "start");
  await advance(9999);
  expect(pushPosts()).toHaveLength(0);
  if (outcome === "marked") localStorage.setItem(mark, "1");
  if (outcome === "removed") {
    localStorage.removeItem(stamp);
    fireEvent(window, new StorageEvent("storage", { key: stamp }));
    await advance(0);
  } else await advance(1);
  expect(pushPosts()).toHaveLength(outcome === "marked" ? 0 : 1);
});

function writeDrafts() {
  saveDraft("Ann", { words: "private", withTasks: false, step: "write", prompt: "", day: "", snapshot: null });
  saveUnfinished("ann", { wizardStep: "upload", pasteText: "private", extractedText: "", studyPreferences: "", drafts: [], savedAt: Date.now() });
}

it("ignores late reads and draft saves without a storage warning, but keeps new waiting changes", async () => {
  const tasks = pendingResponse();
  const notes = pendingResponse();
  server.mockReturnValueOnce(tasks.promise).mockReturnValueOnce(notes.promise);
  const reads = Promise.all([storage.loadTasks(), storage.loadReminders()]);
  await vi.waitFor(() => expect(server).toHaveBeenCalledTimes(2));
  localStorage.setItem(mark, "1");
  const warning = vi.fn();
  const stop = storage.onTaskCacheRefusal(warning);
  try {
    tasks.resolve(Response.json([]));
    notes.resolve(Response.json([reminder]));
    await reads;
    storage.saveCachedTasks([], false);
    writeDrafts();
    expect(warning).not.toHaveBeenCalled();
    expect(storage.enqueueTaskChanges([], [], ["later"])).toBe(true);
    expect(localStorage.getItem(queue)).toContain("later");
    for (const key of [...copies.map(name => name + ":ann"), draft]) expect(localStorage.getItem(key)).toBeNull();
  } finally { stop(); }
});

it("never restores a marked account's legacy copy", async () => {
  localStorage.setItem(mark, "1");
  localStorage.setItem("tasktide_tasks_cache_v1", "[]");
  server.mockResolvedValueOnce(new Response(null, { status: 401 }));
  await storage.loadSession();
  expect(localStorage.getItem(copies[0] + ":ann")).toBeNull();
  expect(localStorage.getItem(mark)).toBe("1");
});

it.each(["login", "switch"])("removes the mark before storing an accepted %s", async method => {
  localStorage.setItem(mark, "1");
  storage.setAuth("bob");
  const write = Storage.prototype.setItem;
  const seen: (string | null)[] = [];
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (this: Storage, key, value) {
    if (key === "tasktide_username" && value === "Ann") seen.push(localStorage.getItem(mark));
    write.call(this, key, value);
  });
  if (method === "switch") storage.saveSwitchedProfile("Ann");
  else storage.setAuth("Ann");
  expect(seen).toEqual([null]);
  writeDrafts();
  expect(localStorage.getItem(draft)).toContain("private");
  expect(localStorage.getItem(copies[3] + ":ann")).toContain("private");
});

it.each([true, false])("clears at full storage only after success with copy = %s", async withCopy => {
  const button = await settings();
  if (!withCopy) localStorage.removeItem(copies[0] + ":ann");
  const before = contents();
  const write = limitStorage(0);
  try {
    logout.resolve(new Response(null, { status: 500 }));
    fireEvent.click(button);
    await screen.findByText(failure);
    expect({ ...localStorage }).toEqual(before);
    logout = pendingResponse();
    logout.resolve(new Response());
    fireEvent.click(button);
    await waitFor(() => expect(reload).toHaveBeenCalledOnce());
    expect(storage.getUsername()).toBeNull();
    expect(localStorage.getItem(mark)).toBeTruthy();
    expect(localStorage.getItem(stamp)).toBeNull();
    for (const name of copies) expect(localStorage.getItem(name + ":ann")).toBeNull();
  } finally { write.mockRestore(); }
});

it("keeps work through a 401 and counts it without sending when already expired", async () => {
  const button = await settings();
  writeDrafts();
  localStorage.setItem(queue, '[{"type":"delete","taskId":"one"}]');
  storage.addSavedAccount("ann", "saved");
  const before = contents();
  server.mockResolvedValueOnce(new Response(null, { status: 401 }));
  await act(async () => { await storage.flushPendingTaskSync(); });
  delete before.tasktide_username;
  delete before.tasktide_user_role;
  expect(contents()).toEqual(before);
  server.mockClear();
  fireEvent.click(button);
  expect(await question()).toHaveTextContent("1 change has not been sent yet.");
  expect(server).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Stay signed in"));
  expect(contents()).toEqual(before);
});

it("keeps the mark on a wrong password and accepts new copies after a successful login", async () => {
  localStorage.setItem(mark, "1");
  server.mockResolvedValueOnce(new Response(null, { status: 401 }));
  renderWithProviders(<App />);
  fireEvent.change(await screen.findByLabelText(/^Username/), { target: { value: "ann" } });
  fireEvent.change(screen.getByLabelText(/^Password/), { target: { value: "password" } });
  const submit = () => fireEvent.submit(screen.getByLabelText(/^Password/).closest("form")!);
  server.mockResolvedValueOnce(Response.json({ error: "Invalid credentials" }, { status: 401 }));
  submit();
  await screen.findByText(i18n.t("login.errors.invalidCredentials"));
  expect(localStorage.getItem(mark)).toBe("1");
  server.mockResolvedValueOnce(Response.json({ username: "ann", role: "USER" }));
  submit();
  await waitFor(() => expect(storage.getUsername()).toBe("ann"));
  expect(localStorage.getItem(mark)).toBeNull();
  await waitFor(() => expect(localStorage.getItem(copies[0] + ":ann")).toBe("[]"));
  expect(screen.queryByText("How should Plan look?")).toBeNull();
});

it("keeps copies, drafts and waiting changes on password changes and switches", () => {
  writeDrafts();
  storage.saveCachedTasks([]);
  storage.enqueueTaskChanges([], [], ["one"]);
  localStorage.setItem(reminders, JSON.stringify([reminder]));
  localStorage.setItem(copies[2] + ":ann", JSON.stringify([reminder]));
  const before = contents();
  storage.passwordChanged("ann", "new");
  storage.saveSwitchedProfile("bob");
  expect(contents()).toEqual({ ...before, tasktide_username: "bob", savedAccounts: JSON.stringify([{ username: "ann", switchToken: "new" }]) });
});

it("does not register on focus while a full store cannot hold the stamp", async () => {
  pushDevice();
  const button = await settings();
  const write = limitStorage(0);
  server.mockClear();
  try {
    fireEvent.click(button);
    await screen.findByText("Signing out…");
    expect(localStorage.getItem(stamp)).toBeNull();
    await act(async () => { fireEvent(window, new Event("focus")); });
    expect(pushPosts()).toHaveLength(0);
    expect(server.mock.calls.some(([url]) => url.endsWith("/public-key"))).toBe(false);
    await act(async () => logout.resolve(new Response()));
    expect(reload).toHaveBeenCalledOnce();
  } finally { write.mockRestore(); }
});

it("preserves another saved account in the older format even when no storage is free", async () => {
  const button = await settings();
  localStorage.setItem("savedAccounts", JSON.stringify(["ann", "bob"]));
  const write = limitStorage(0);
  try {
    logout.resolve(new Response());
    fireEvent.click(button);
    await waitFor(() => expect(reload).toHaveBeenCalledOnce());
    expect(localStorage.getItem("savedAccounts")).toBe('["bob"]');
    expect(localStorage.getItem(mark)).toBeTruthy();
  } finally { write.mockRestore(); }
});

it("preserves only the changed list when all four were confirmed", async () => {
  const button = await settings();
  writeDrafts();
  localStorage.setItem(edits, "[{}]");
  localStorage.setItem(reminders, JSON.stringify([reminder]));
  localStorage.setItem(queue, '[{"type":"delete","taskId":"one"}]');
  server.mockResolvedValueOnce(new Response(null, { status: 401 }));
  await act(async () => { await storage.flushPendingTaskSync(); });
  fireEvent.click(button);
  expect(await question()).toHaveTextContent("3 changes have not been sent yet.");
  leave();
  await screen.findByText("Signing out…");
  const later = JSON.stringify([reminder, { ...reminder, id: "second" }]);
  localStorage.setItem(reminders, later);
  await act(async () => logout.resolve(new Response()));
  expect(localStorage.getItem(reminders)).toBe(later);
  for (const key of [queue, edits, draft]) expect(localStorage.getItem(key)).toBeNull();
  expect(reload).toHaveBeenCalledOnce();
});

it("keeps a refused deletion waiting until the person agrees", async () => {
  const button = await settings();
  localStorage.setItem(queue, '[{"type":"delete","taskId":"one"}]');
  server.mockResolvedValueOnce(Response.json({ error: "Task not found" }, { status: 404 }));
  fireEvent.click(button);
  expect(await question()).toHaveTextContent("1 change has not been sent yet.");
  expect(localStorage.getItem(queue)).toContain("one");
  fireEvent.click(screen.getByText("Stay signed in"));
});

it("does not replace a different fresh stamp during push removal", async () => {
  const button = await settings();
  const device = pushDevice(1000);
  vi.useFakeTimers();
  fireEvent.click(button);
  await advance(0);
  expect(device.unsubscribe).toHaveBeenCalledOnce();
  const other = JSON.stringify({ id: "second", time: Date.now() });
  localStorage.setItem(stamp, other);
  await advance(1000);
  expect(localStorage.getItem(stamp)).toBe(other);
  expect(server.mock.calls.some(([url]) => url.endsWith("/logout"))).toBe(false);
  await advance(10000);
  expect(localStorage.getItem(stamp)).toBe(other);
});

it("counts the same stored bytes it protects when another tab writes during the count", async () => {
  const button = await settings();
  localStorage.setItem(edits, "[{}]");
  const read = Storage.prototype.getItem;
  let changed = false;
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(function (this: Storage, key) {
    const value = read.call(this, key);
    if (key === edits && !changed && !storage.canSend()) {
      changed = true;
      this.setItem(key, "[{},{}]");
    }
    return value;
  });
  fireEvent.click(button);
  expect(await question()).toHaveTextContent("1 change has not been sent yet.");
  leave();
  await screen.findByText("2 changes have not been sent yet.");
  fireEvent.click(screen.getByText("Stay signed in"));
  expect(localStorage.getItem(edits)).toBe("[{},{}]");
});

it.each([queue, reminders, edits, draft].flatMap(key => ["{", "null", "{}"].map(raw => [key, raw])))(
  "clears unreadable %s containing %s without asking", async (key, raw) => {
    const button = await settings();
    localStorage.setItem(key, raw);
    logout.resolve(new Response());
    await act(async () => { fireEvent.click(button); });
    expect(reload).toHaveBeenCalledOnce();
    expect(localStorage.getItem(key)).toBeNull();
    expect(localStorage.getItem(mark)).toBe("1");
  });

it("counts valid edits beside a non-list queue", async () => {
  const button = await settings();
  localStorage.setItem(queue, "{}");
  localStorage.setItem(edits, "[{},{}]");
  fireEvent.click(button);
  expect(await question()).toHaveTextContent("2 changes have not been sent yet.");
  fireEvent.click(screen.getByText("Stay signed in"));
});

it.each(["expired", "bad account", "removal error"])("finishes clearing after 200 with %s", async problem => {
  const button = await settings();
  if (problem === "expired") {
    server.mockResolvedValueOnce(new Response(null, { status: 401 }));
    await act(async () => { await storage.loadReminders().catch(() => {}); });
    expect(storage.getUsername()).toBeNull();
    for (const key of copies) localStorage.removeItem(key + ":ann");
    limitStorage(stamp.length + JSON.stringify({ id: crypto.randomUUID(), time: Date.now() }).length);
  } else {
    localStorage.setItem("savedAccounts", '[{"username":3},"ann","bob"]');
    if (problem === "removal error") {
      const remove = Storage.prototype.removeItem;
      vi.spyOn(Storage.prototype, "removeItem").mockImplementation(function (this: Storage, key) {
        if (key === copies[0] + ":ann") throw new Error("removal failed");
        remove.call(this, key);
      });
    }
  }
  await act(async () => { fireEvent.click(button); });
  expect(localStorage.getItem(stamp)).toBeTruthy();
  await act(async () => logout.resolve(new Response()));
  expect(localStorage.getItem(mark)).toBe("1");
  expect(storage.getUsername()).toBeNull();
  expect(localStorage.getItem(stamp)).toBeNull();
  expect(reload).toHaveBeenCalledOnce();
  if (problem !== "expired") expect(localStorage.getItem("savedAccounts")).toBe('[{"username":3},"bob"]');
});

it("unblocks and retries when the logout request throws synchronously", async () => {
  const button = await settings();
  server.mockImplementationOnce(() => { throw new Error("failed"); });
  await act(async () => { fireEvent.click(button); });
  expect(screen.getByRole("alert")).toHaveTextContent(failure);
  expect(screen.queryByText("Signing out…")).toBeNull();
  expect(button).toBeEnabled();
  logout.resolve(new Response());
  await act(async () => { fireEvent.click(button); });
  expect(reload).toHaveBeenCalledOnce();
});

it("automatically reports a refused retry after a failed logout", async () => {
  const button = await settings();
  storage.enqueueTaskChanges([], [{ id: "one", title: "private", type: "ONCE", createdAt: "", updatedAt: "" }], []);
  server.mockResolvedValueOnce(new Response(null, { status: 500 }));
  fireEvent.click(button);
  await question();
  server.mockReturnValueOnce(logout.promise).mockResolvedValueOnce(Response.json({ error: "bad" }, { status: 400 }));
  leave();
  await act(async () => logout.resolve(new Response(null, { status: 500 })));
  expect(localStorage.getItem(queue)).toBeNull();
  expect(screen.getByText(i18n.t("app.taskChangesRefused"))).toBeVisible();
});

it("leaves an existing pause in place", async () => {
  storage.pauseTaskSync();
  try {
    localStorage.setItem(edits, "[{}]");
    expect(await storage.signOut("ann", async () => false, async () => {})).toBe("stay");
    expect(storage.canSend()).toBe(false);
  } finally { storage.resumeTaskSync(); }
});

it("locks account actions while the first send waits", async () => {
  const button = await settings();
  const slow = pendingResponse();
  localStorage.setItem(queue, '[{"type":"delete","taskId":"one"}]');
  server.mockReturnValueOnce(slow.promise);
  fireEvent.click(button);
  expect.soft(button).toBeDisabled();
  expect.soft(screen.getByText("Switch Account")).toBeDisabled();
  expect.soft(screen.getByText(i18n.t("settings.account.updatePassword"))).toBeDisabled();
  expect.soft(storage.isAccountBusy()).toBe(true);
  await act(async () => slow.resolve(new Response()));
  await act(async () => logout.resolve(new Response()));
  expect(storage.isAccountBusy()).toBe(false);
});

it("asks again about work added while another tab held the stamp", async () => {
  const button = await settings();
  localStorage.setItem(edits, "[{}]");
  fireEvent.click(button);
  await question();
  localStorage.setItem(stamp, JSON.stringify({ id: "other", time: Date.now() }));
  await act(async () => { leave(); });
  localStorage.setItem(edits, "[{},{}]");
  localStorage.removeItem(stamp);
  await act(async () => { fireEvent(window, new StorageEvent("storage", { key: stamp })); });
  expect(screen.getByText("2 changes have not been sent yet.")).toBeVisible();
  expect.soft(server.mock.calls.some(([url]) => url.endsWith("/logout"))).toBe(false);
  await act(async () => { fireEvent.click(screen.getByText("Stay signed in")); });
  expect(button).toHaveFocus();
});

it("ignores future stamps for push registration and logout", async () => {
  pushDevice();
  const button = await settings();
  vi.useFakeTimers();
  server.mockClear();
  localStorage.setItem(stamp, '{"id":"other","time":9999999999999}');
  await syncPushSubscription("en", "sync");
  expect.soft(pushPosts()).toHaveLength(1);
  fireEvent.click(button);
  await advance(0);
  expect.soft(server.mock.calls.some(([url]) => url.endsWith("/logout"))).toBe(true);
  await act(async () => logout.resolve(new Response()));
  await advance(10000);
});

it("restores push after a ten second unsubscribe outlasts a failed logout", async () => {
  const device = pushDevice(10000);
  const button = await settings();
  server.mockClear();
  vi.useFakeTimers();
  fireEvent.click(button);
  await advance(4000);
  expect(server).toHaveBeenLastCalledWith("/api/logout", expect.anything());
  await act(async () => logout.resolve(new Response(null, { status: 500 })));
  expect(screen.getByRole("alert")).toHaveTextContent(failure);
  expect(pushPosts()).toHaveLength(0);
  await advance(6001);
  expect(device.subscribed()).toBe(true);
  expect(pushPosts()).toHaveLength(1);
});

it("keeps the notification choice during deferral and shows the retry result", async () => {
  pushDevice();
  const { result } = renderHook(() => useDeviceNotifications("ann"));
  await waitFor(() => expect(result.current.checked).toBe(true));
  localStorage.setItem(stamp, JSON.stringify({ id: "other", time: Date.now() }));
  server.mockClear();
  await act(async () => { fireEvent(window, new Event("focus")); });
  expect.soft(result.current.checked).toBe(true);
  expect(pushPosts()).toHaveLength(0);
  server.mockResolvedValueOnce(new Response(null, { status: 500 }));
  localStorage.removeItem(stamp);
  await act(async () => { fireEvent(window, new StorageEvent("storage", { key: stamp })); });
  expect(pushPosts()).toHaveLength(1);
  expect(result.current.state).toBe("unconfirmed");
});

it("shows a removal error with the switch on when a postponed notification removal fails", async () => {
  pushDevice();
  localStorage.setItem("tasktide_notifications_off", "1");
  await act(async () => { renderWithProviders(<App />, "/settings/notifications"); });
  const toggle = await screen.findByRole("switch", { name: "On this device" });
  expect(toggle).not.toBeChecked();
  const device = pushDevice();
  device.unsubscribe.mockRejectedValue(new Error("Still subscribed"));

  localStorage.setItem(stamp, JSON.stringify({ id: "other", time: Date.now() }));
  await act(async () => { fireEvent(window, new Event("focus")); });
  expect(device.unsubscribe).not.toHaveBeenCalled();
  localStorage.removeItem(stamp);
  await act(async () => { fireEvent(window, new StorageEvent("storage", { key: stamp })); });

  expect(device.unsubscribe).toHaveBeenCalledOnce();
  expect(device.subscribed()).toBe(true);
  expect(screen.getByText(/Could not turn off notifications/)).toBeVisible();
  expect(toggle).toBeChecked();
});

it("can open Settings and sign out with null kept edits after a reload", async () => {
  localStorage.setItem(edits, "null");
  const button = await settings();
  logout.resolve(new Response());
  await act(async () => { fireEvent.click(button); });
  expect(reload).toHaveBeenCalledOnce();
  expect(localStorage.getItem(edits)).toBeNull();
});

it("reports a reminder refused on the automatic retry after Stay", async () => {
  const button = await settings();
  localStorage.setItem(reminders, JSON.stringify([reminder]));
  server.mockResolvedValueOnce(new Response(null, { status: 500 }));
  fireEvent.click(button);
  await question();
  server.mockResolvedValueOnce(Response.json({ error: "bad" }, { status: 400 }));
  await act(async () => { fireEvent.click(screen.getByText("Stay signed in")); });
  expect(localStorage.getItem(reminders)).toBeNull();
  expect(screen.getByText(i18n.t("reminder.notSaved", { title: reminder.title }))).toBeVisible();
});

it.each(["task", "reminder", "memory reminder"])("retries a protected %s refused after six seconds", async kind => {
  const button = await settings();
  const key = kind === "task" ? queue : reminders;
  if (kind === "task") {
    storage.enqueueTaskChanges([], [{ id: "one", title: "private", type: "ONCE", createdAt: "", updatedAt: "" }], []);
  } else localStorage.setItem(reminders, JSON.stringify([reminder]));
  const slow = pendingResponse();
  server.mockClear().mockReturnValueOnce(slow.promise);
  vi.useFakeTimers();
  fireEvent.click(button);
  await advance(5000);
  expect(screen.getByText(failure)).toBeVisible();
  if (kind === "memory reminder") {
    const write = limitStorage(0);
    void storage.saveReminder({ ...reminder, title: "only in memory" });
    write.mockRestore();
    expect(localStorage.getItem(reminders)).not.toContain("only in memory");
    server.mockResolvedValueOnce(Response.json({ error: "bad" }, { status: 400 }));
  }
  await advance(1000);
  expect(server).toHaveBeenCalledTimes(1);
  server.mockResolvedValueOnce(Response.json({ error: "bad" }, { status: 400 }));
  await act(async () => slow.resolve(Response.json({ error: "bad" }, { status: 400 })));
  expect(localStorage.getItem(key)).toBeNull();
  expect(screen.getByText(kind === "task" ? i18n.t("app.taskChangesRefused")
    : i18n.t("reminder.notSaved", { title: kind === "memory reminder" ? "only in memory" : reminder.title }))).toBeVisible();
});

it.each(["stay", "failure"].flatMap(action => ["refused", "skipped"].map(result => [action, result])))(
  "refreshes tasks after %s when a retry is %s", async (action, result) => {
    const button = await settings();
    const task = { id: "one", title: "private", type: "ONCE" as const, createdAt: "", updatedAt: "" };
    storage.saveCachedTasks([task]);
    storage.enqueueTaskChanges([], [task], []);
    server.mockResolvedValueOnce(new Response(null, { status: 500 }));
    fireEvent.click(button);
    await question();
    server.mockClear();
    if (action === "failure") server.mockResolvedValueOnce(new Response(null, { status: 500 }));
    server.mockResolvedValueOnce(result === "refused" ? Response.json({ error: "bad" }, { status: 400 }) : Response.json({ stored: false }));
    await act(async () => {
      if (action === "failure") leave();
      else fireEvent.click(screen.getByText("Stay signed in"));
    });
    expect(localStorage.getItem(queue)).toBeNull();
    expect(!!screen.queryByText(i18n.t("app.taskChangesRefused"))).toBe(result === "refused");
    expect(server.mock.calls.some(([url]) => url.endsWith("/tasks"))).toBe(true);
    expect(localStorage.getItem(copies[0] + ":ann")).toBe("[]");
  });

it("leaves focus in the email field when a send times out", async () => {
  const button = await settings();
  const email = screen.getByLabelText(i18n.t("settings.email.address"));
  localStorage.setItem(queue, '[{"type":"delete","taskId":"one"}]');
  const slow = pendingResponse();
  server.mockReturnValueOnce(slow.promise);
  vi.useFakeTimers();
  fireEvent.click(button);
  await advance(0);
  email.focus();
  fireEvent.change(email, { target: { value: "draft@example.org" } });
  await advance(5000);
  expect(screen.getByText(failure)).toBeVisible();
  expect.soft(email).toHaveFocus();
  await act(async () => slow.resolve(new Response()));
});

it("does not focus Logout after a password change following an offline press", async () => {
  const button = await settings();
  const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
  fireEvent.click(button);
  expect(screen.getByText(failure)).toBeVisible();
  online.mockReturnValue(true);
  await act(async () => { fireEvent.submit(screen.getByText(i18n.t("settings.account.updatePassword")).closest("form")!); });
  expect(server.mock.calls.some(([url]) => url.endsWith("/user/password"))).toBe(true);
  expect(button).not.toHaveFocus();
});

it.each(["[null]", "[{}]"])("counts and clears an unreadable task entry in %s only after 200", async raw => {
  const button = await settings();
  localStorage.setItem(queue, raw);
  await act(async () => { fireEvent.click(button); });
  expect(screen.getByText("1 change has not been sent yet.")).toBeVisible();
  await act(async () => { leave(); });
  expect(localStorage.getItem(queue)).toBe(raw);
  await act(async () => logout.resolve(new Response()));
  expect(localStorage.getItem(queue)).toBeNull();
  expect(reload).toHaveBeenCalledOnce();
});

it.each([0, 1])("abandons a waiting logout on sign-in with %i pending changes", async count => {
  storage.clearAuth();
  const change = '[{"type":"delete","taskId":"one"}]';
  if (count) localStorage.setItem(queue, change);
  localStorage.setItem(stamp, JSON.stringify({ id: "other", time: Date.now() }));
  const ask = vi.fn(async () => false);
  const block = vi.fn(async () => {});
  const leaving = storage.signOut("ann", ask, block);
  storage.setAuth("bob");
  localStorage.removeItem(stamp);
  fireEvent(window, new StorageEvent("storage", { key: stamp }));
  logout.resolve(new Response());
  expect(await leaving).toBe("stay");
  expect(ask).not.toHaveBeenCalled();
  expect(block).not.toHaveBeenCalled();
  expect(server).not.toHaveBeenCalled();
  expect(storage.getUsername()).toBe("bob");
  expect(localStorage.getItem(queue)).toBe(count ? change : null);
  expect(localStorage.getItem(mark)).toBeNull();
});

it("finishes checking when App registers on focus ahead of the postponed retry", async () => {
  await syncPushSubscription("en", "start");
  pushDevice();
  localStorage.setItem(stamp, JSON.stringify({ id: "other", time: Date.now() }));
  await settings();
  const { result } = renderHook(() => useDeviceNotifications("ann"));
  await act(async () => {});
  expect(result.current.state).toBe("checking");
  expect(pushPosts()).toHaveLength(0);
  localStorage.removeItem(stamp);
  await act(async () => { fireEvent(window, new Event("focus")); });
  await act(async () => { fireEvent(window, new StorageEvent("storage", { key: stamp })); });
  expect(pushPosts()).toHaveLength(1);
  expect(result.current.state).toBe("on");
});

it("does not resume the old send when Ann signs in again during the stamp wait", async () => {
  storage.clearAuth();
  localStorage.setItem(queue, '[{"type":"delete","taskId":"one"}]');
  localStorage.setItem(stamp, JSON.stringify({ id: "other", time: Date.now() }));
  const leaving = storage.signOut("ann", async () => false, async () => {});
  storage.setAuth("ann");
  localStorage.removeItem(stamp);
  fireEvent(window, new StorageEvent("storage", { key: stamp }));
  logout.resolve(new Response());
  expect(await leaving).toBe("stay");
  expect(server).not.toHaveBeenCalled();
  expect(localStorage.getItem(queue)).not.toBeNull();
});

it.each(["empty", "waiting", "open question"])("cancels logout on Sign in again with %s", async phase => {
  const button = await settings();
  server.mockResolvedValueOnce(new Response(null, { status: 401 }));
  await act(async () => { await storage.loadHelpQuestions(); });
  const login = await screen.findByText("Sign in again");
  const change = '[{"type":"delete","taskId":"one"}]';
  if (phase !== "empty") localStorage.setItem(queue, change);
  if (phase !== "open question") localStorage.setItem(stamp, JSON.stringify({ id: "other", time: Date.now() }));
  fireEvent.click(button);
  if (phase === "open question") await question();
  expect(storage.isAccountBusy()).toBe(true);
  await act(async () => { fireEvent.click(login); });
  expect.soft(storage.isAccountBusy()).toBe(false);
  fireEvent.change(await screen.findByLabelText(/^Username/), { target: { value: "bob" } });
  localStorage.removeItem(stamp);
  await act(async () => {
    fireEvent(window, new StorageEvent("storage", { key: stamp }));
    logout.resolve(new Response());
  });
  expect.soft(server.mock.calls.some(([url]) => url.endsWith("/logout"))).toBe(false);
  expect.soft(reload).not.toHaveBeenCalled();
  expect.soft(localStorage.getItem(mark)).toBeNull();
  localStorage.setItem("release-notes-seen:bob", LATEST_RELEASE_ID);
  server.mockResolvedValueOnce(Response.json({ username: "bob", role: "USER" }));
  fireEvent.change(screen.getByLabelText(/^Password/), { target: { value: "password" } });
  fireEvent.submit(screen.getByLabelText(/^Password/).closest("form")!);
  await screen.findByText("Logout");
  expect(storage.getUsername()).toBe("bob");
  expect.soft(screen.queryByText("Not everything is saved yet")).toBeNull();
  expect(screen.queryByText(failure)).toBeNull();
  expect(localStorage.getItem(queue)).toBe(phase === "empty" ? null : change);
  expect(storage.isAccountBusy()).toBe(false);
});

it("closes the question and releases the lock when another tab switches accounts", async () => {
  const button = await settings();
  localStorage.setItem(edits, "[{}]");
  fireEvent.click(button);
  await question();
  localStorage.setItem("tasktide_username", "bob");
  await act(async () => {
    fireEvent(window, new StorageEvent("storage", { key: "tasktide_username", newValue: "bob" }));
  });
  expect(screen.queryByText("Not everything is saved yet")).toBeNull();
  expect(storage.isAccountBusy()).toBe(false);
  expect(server.mock.calls.some(([url]) => url.endsWith("/logout"))).toBe(false);
  expect(localStorage.getItem(edits)).toBe("[{}]");
});

it("keeps the question valid when another tab signs in to Ann again", async () => {
  const button = await settings();
  localStorage.setItem(edits, "[{}]");
  fireEvent.click(button);
  await question();
  fireEvent(window, new StorageEvent("storage", { key: "tasktide_username", newValue: "ann" }));
  await act(async () => { leave(); logout.resolve(new Response()); });
  expect(reload).toHaveBeenCalledOnce();
  expect(localStorage.getItem(mark)).toBe("1");
});

it.each(["removal", "retry", "permission"])("preserves the notification switch and %s error on App focus", async action => {
  const { unsubscribe } = pushDevice();
  if (action !== "removal") {
    localStorage.setItem("tasktide_notifications_off", "1");
    unsubscribe.mockResolvedValue(true);
  }
  if (action === "permission") vi.stubGlobal("Notification", { permission: "default", requestPermission: async () => "default" });
  renderWithProviders(<App />, "/settings/notifications");
  await screen.findByText(action === "removal" ? "This device gets notifications." : "This device gets no notifications.");
  await act(async () => {});
  const toggle = screen.getByRole("switch", { name: "On this device" });
  unsubscribe.mockRejectedValue(new Error("Still subscribed"));
  const message = action === "permission" ? /Could not turn on notifications/ : /Could not turn off notifications/;
  if (action !== "retry") {
    fireEvent.click(toggle);
    await screen.findByText(message);
  }
  unsubscribe.mockClear();
  await act(async () => { fireEvent(window, new Event("focus")); });
  if (action === "retry") expect(unsubscribe).toHaveBeenCalledOnce();
  expect(screen.getByText(message)).toBeVisible();
  if (action === "permission") expect(toggle).not.toBeChecked();
  else expect(toggle).toBeChecked();
});

it("shows on in Notifications when App completes the postponed check first", async () => {
  await syncPushSubscription("en", "start");
  pushDevice();
  localStorage.setItem(stamp, JSON.stringify({ id: "other", time: Date.now() }));
  renderWithProviders(<App />, "/settings/notifications");
  const toggle = await screen.findByRole("switch", { name: "On this device" });
  expect(toggle).toBeDisabled();
  expect(pushPosts()).toHaveLength(0);
  localStorage.removeItem(stamp);
  await act(async () => { fireEvent(window, new Event("focus")); });
  await act(async () => { fireEvent(window, new StorageEvent("storage", { key: stamp })); });
  expect(pushPosts()).toHaveLength(1);
  expect(screen.getByText("This device gets notifications.")).toBeVisible();
  expect(toggle).toBeChecked();
});

it.each(["push", "200", "500"])("finishes blocked logout when the account changes during %s", async phase => {
  storage.saveCachedTasks([]);
  const change = () => storage.setAuth("bob");
  server.mockImplementationOnce(async () => {
    if (phase !== "push") change();
    return new Response(null, { status: phase === "500" ? 500 : 200 });
  });
  const result = await storage.signOut("ann", async () => false, async () => {
    if (phase === "push") change();
  });
  expect(result).toBe(phase === "500" ? "failed" : "done");
  expect(server).toHaveBeenCalledWith("/api/logout", expect.objectContaining({ method: "POST" }));
  expect(localStorage.getItem(copies[0] + ":ann")).toBe(phase === "500" ? "[]" : null);
  expect(storage.getUsername()).toBe("bob");
});

it("waits for the reminder before counting a broken task queue", async () => {
  localStorage.setItem(queue, "[null]");
  localStorage.setItem(reminders, JSON.stringify([reminder]));
  const slow = pendingResponse();
  server.mockReturnValueOnce(slow.promise);
  const ask = vi.fn(async () => true);
  const leaving = storage.signOut("ann", ask, async () => {});
  await waitFor(() => expect(server).toHaveBeenCalled());
  expect.soft(ask).not.toHaveBeenCalled();
  slow.resolve(new Response());
  logout.resolve(new Response());
  expect(await leaving).toBe("done");
  expect(ask).toHaveBeenCalledOnce();
  expect(ask.mock.calls[0]).toEqual([expect.objectContaining({ count: 1 })]);
});

it("reloads quietly on another tab's mark with an AI window open", async () => {
  localStorage.setItem("tasktide_plan_view_v1", "full");
  renderWithProviders(<App />);
  fireEvent.click(await screen.findByRole("button", { name: "Add or change with AI" }));
  fireEvent.click(screen.getByRole("menuitem", { name: "Anything else" }));
  fireEvent.change(screen.getByRole("textbox", { name: "What do you want to add or change?" }), { target: { value: "Private words" } });
  for (const name of copies) localStorage.removeItem(name + ":ann");
  storage.removeStoredProfile();
  localStorage.setItem(mark, "1");
  fireEvent(window, new StorageEvent("storage", { key: mark, newValue: "1" }));
  expect(reload).toHaveBeenCalledOnce();
  fireEvent(window, new StorageEvent("storage", { key: "tasktide_username", oldValue: "ann" }));
  expect(reload).toHaveBeenCalledOnce();
  expect(screen.queryByText(/You have been signed out/)).toBeNull();
  expect(localStorage.getItem(copies[3] + ":ann")).toBeNull();
  storage.saveCachedTasks([]);
  writeDrafts();
  expect(storage.enqueueTaskChanges([], [], ["later"])).toBe(true);
  expect(localStorage.getItem(queue)).toContain("later");
  for (const name of copies) expect(localStorage.getItem(name + ":ann")).toBeNull();
});

it("writes the mark before it removes the profile, so another tab never sees the account without it", async () => {
  const button = await settings();
  const seen: (string | null)[] = [];
  const remove = Storage.prototype.removeItem;
  const spy = vi.spyOn(Storage.prototype, "removeItem").mockImplementation(function (this: Storage, key: string) {
    if (key === "tasktide_username") seen.push(localStorage.getItem(mark));
    remove.call(this, key);
  });
  logout.resolve(new Response());
  fireEvent.click(button);
  await waitFor(() => expect(reload).toHaveBeenCalledOnce(), { timeout: 4000 });
  spy.mockRestore();
  expect(seen.length).toBeGreaterThan(0);
  expect(seen).toEqual(seen.map(() => "1"));
  expect(storage.getUsername()).toBeNull();
});

it("writes the mark before the profile also when the storage had no room until the copy was removed", async () => {
  const button = await settings();
  const write = limitStorage(0);
  const seen: (string | null)[] = [];
  const remove = Storage.prototype.removeItem;
  const spy = vi.spyOn(Storage.prototype, "removeItem").mockImplementation(function (this: Storage, key: string) {
    if (key === "tasktide_username") seen.push(localStorage.getItem(mark));
    remove.call(this, key);
  });
  try {
    logout.resolve(new Response());
    fireEvent.click(button);
    await waitFor(() => expect(reload).toHaveBeenCalledOnce(), { timeout: 4000 });
    expect(seen.length).toBeGreaterThan(0);
    expect(seen).toEqual(seen.map(() => "1"));
  } finally {
    spy.mockRestore();
    write.mockRestore();
  }
});

it.each(["focus", "visibilitychange"])("reloads a sleeping signed-out tab on %s", async event => {
  await settings();
  storage.removeStoredProfile();
  localStorage.setItem(mark, "1");
  fireEvent(event === "focus" ? window : document, new Event(event));
  expect(reload).toHaveBeenCalledOnce();
  expect(screen.queryByText(/You have been signed out/)).toBeNull();
});

it("cleans only exact copies of all marked accounts on a signed-out start", async () => {
  storage.removeStoredProfile();
  for (const owner of ["ann", "bob", "anna"]) {
    storage.addSavedAccount(owner, owner + "-token");
    if (owner !== "anna") localStorage.setItem("tasktide_signed_out:" + owner, "1");
    for (const key of [queue, reminders, edits, draft, ...copies.map(name => name + ":ann")]) {
      localStorage.setItem(key.replace(":ann", ":" + owner), JSON.stringify({ savedAt: Date.now(), chat: [owner] }));
    }
  }
  const kept = contents();
  for (const owner of ["ann", "bob"]) for (const name of copies) delete kept[name + ":" + owner];
  server.mockResolvedValueOnce(new Response(null, { status: 401 }));
  expect(await storage.loadSession()).toBeNull();
  expect(contents()).toEqual(kept);
});

it.each(["same", "different", "401", "offline", "500"])("checks a marked profile against the session on start: %s", async result => {
  storage.addSavedAccount("ann", "linked");
  const saved = localStorage.getItem("savedAccounts");
  localStorage.setItem(mark, "1");
  for (const name of copies) localStorage.setItem(name + ":ann", "old");
  if (result === "different") server.mockResolvedValueOnce(Response.json({ username: "bob", role: "USER" }));
  if (result === "offline") server.mockRejectedValueOnce(new TypeError("offline"));
  if (result === "401" || result === "500") server.mockResolvedValueOnce(new Response(null, { status: Number(result) }));
  renderWithProviders(<App />, "/settings");
  if (result === "same") {
    await screen.findByRole("button", { name: "Logout" }, { timeout: 4000 });
    expect(localStorage.getItem(mark)).toBeNull();
    await waitFor(() => expect(localStorage.getItem(copies[0] + ":ann")).toBe("[]"));
    fireEvent.focus(window);
    expect(reload).not.toHaveBeenCalled();
  } else {
    await screen.findByLabelText(/^Username/);
    expect(storage.getUsername()).toBeNull();
    expect(localStorage.getItem("tasktide_user_role")).toBeNull();
    expect(localStorage.getItem(mark)).toBe("1");
    for (const name of copies) expect(localStorage.getItem(name + ":ann")).toBeNull();
    expect(server.mock.calls.some(([url]) => url.endsWith("/tasks"))).toBe(false);
  }
  expect(localStorage.getItem("savedAccounts")).toBe(saved);
});

it("does not open a marked profile if the session never answers", async () => {
  vi.useFakeTimers();
  localStorage.setItem(mark, "1");
  server.mockReturnValueOnce(pendingResponse().promise);
  renderWithProviders(<App />);
  await advance(10000);
  expect(storage.getUsername()).toBeNull();
  expect(screen.getByLabelText(/^Username/)).toBeInTheDocument();
  expect(localStorage.getItem(mark)).toBe("1");
});

it.each([0, 10001])("restores notifications without focus after starting with a stamp aged %i ms", async age => {
  pushDevice();
  vi.useFakeTimers();
  const raw = JSON.stringify({ id: "interrupted", time: Date.now() - age });
  localStorage.setItem(stamp, raw);
  storage.addSavedAccount("ann", "token");
  storage.saveCachedTasks([]);
  localStorage.setItem(copies[2] + ":ann", JSON.stringify([reminder]));
  vi.stubGlobal("fetch", (url: string, init: RequestInit) =>
    url.endsWith("/reminders") ? Response.json([reminder]) : server(url, init));
  writeDrafts();
  saveDraft("ann", { words: "private", withTasks: false, step: "write", prompt: "", day: "2027-01-02", snapshot: null });
  const before = contents();
  renderWithProviders(<App />);
  await advance(0);
  expect(screen.getAllByRole("link", { name: "Settings" }).length).toBeGreaterThan(0);
  if (!age) {
    await advance(9999);
    expect(pushPosts()).toHaveLength(0);
    await advance(1);
  }
  expect(pushPosts()).toHaveLength(1);
  expect(localStorage.getItem(stamp)).toBe(raw);
  expect(localStorage.getItem(mark)).toBeNull();
  expect(contents()).toMatchObject(before);
});

it("starts another sign-out immediately after the previous stamp expired", async () => {
  const button = await settings();
  vi.useFakeTimers();
  localStorage.setItem(stamp, JSON.stringify({ id: "interrupted", time: Date.now() - 10001 }));
  fireEvent.click(button);
  await advance(0);
  expect(server.mock.calls.filter(([url]) => url.endsWith("/logout"))).toHaveLength(1);
  await act(async () => logout.resolve(new Response()));
  expect(reload).toHaveBeenCalledOnce();
});

it("keeps unmarked account data byte for byte when startup gets a 401", async () => {
  storage.addSavedAccount("ann", "token");
  writeDrafts();
  for (const key of [queue, reminders, edits, ...copies.slice(0, 3).map(name => name + ":ann")]) localStorage.setItem(key, "[]");
  const before = contents();
  delete before.tasktide_username;
  delete before.tasktide_user_role;
  server.mockResolvedValueOnce(new Response(null, { status: 401 }));
  expect(await storage.loadSession()).toBeNull();
  expect(contents()).toEqual(before);
});

it("keeps a new copy and AI draft through focus and the next start after signing back in", async () => {
  storage.removeStoredProfile();
  localStorage.setItem(mark, "1");
  server.mockResolvedValueOnce(new Response(null, { status: 401 }));
  const page = renderWithProviders(<App />);
  fireEvent.change(await screen.findByLabelText(/^Username/), { target: { value: "ann" } });
  fireEvent.change(screen.getByLabelText(/^Password/), { target: { value: "password" } });
  server.mockResolvedValueOnce(Response.json({ username: "ann", role: "USER" }));
  fireEvent.submit(screen.getByLabelText(/^Password/).closest("form")!);
  await waitFor(() => expect(localStorage.getItem(copies[0] + ":ann")).toBe("[]"));
  saveDraft("ann", { words: "new", day: "2027-01-02", withTasks: false, step: "write", prompt: "", snapshot: null });
  await act(async () => { fireEvent.focus(window); });
  expect(reload).not.toHaveBeenCalled();
  page.unmount();
  server.mockRejectedValueOnce(new TypeError("offline"));
  renderWithProviders(<App />);
  await screen.findAllByRole("link", { name: "Settings" });
  expect(localStorage.getItem(mark)).toBeNull();
  expect(localStorage.getItem(copies[0] + ":ann")).toBe("[]");
  expect(localStorage.getItem(copies[3] + ":ann")).toContain("new");
});

it("a linked account can restore the token without restoring copies or clearing the mark", async () => {
  storage.setAuth("bob");
  localStorage.setItem(mark, "1");
  localStorage.setItem("release-notes-seen:bob", LATEST_RELEASE_ID);
  const answer = server.getMockImplementation()!;
  server.mockImplementation(async (url, options) => {
    if (url.endsWith("/session")) return Response.json({ username: "bob", role: "USER" });
    if (url.endsWith("/account-connections")) return Response.json({ connections: [{ username: "ann", switchToken: "linked" }] });
    if (url.endsWith("/account-switch")) return Response.json({ username: "ann", role: "USER" });
    return answer(url, options);
  });
  await settings();
  await waitFor(() => expect(storage.getSwitchToken("ann")).toBe("linked"));
  expect(localStorage.getItem(mark)).toBe("1");
  expect(localStorage.getItem(copies[0] + ":ann")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Switch Account" }));
  fireEvent.click(await screen.findByRole("button", { name: "ann" }));
  await waitFor(() => expect(reload).toHaveBeenCalledOnce());
  expect(storage.getUsername()).toBe("ann");
  expect(localStorage.getItem(mark)).toBeNull();
});

it("keeps a profile that another tab signed in while a marked start was waiting", async () => {
  vi.useFakeTimers();
  localStorage.setItem(mark, "1");
  server.mockReturnValueOnce(pendingResponse().promise);
  const start = storage.loadSession();
  await advance(1000);
  localStorage.removeItem(mark);
  await advance(8000);
  expect(await start).not.toBeNull();
  expect(storage.getUsername()).toBe("ann");
});

it("opens a profile without a mark as before when the session answers null", async () => {
  server.mockResolvedValueOnce(Response.json(null));
  expect(await storage.loadSession()).not.toBeNull();
  expect(storage.getUsername()).toBe("ann");
});

it("asks the server again when a marked start gets a late 401 after another tab signed in", async () => {
  localStorage.setItem(mark, "1");
  const slow = pendingResponse();
  server.mockReturnValueOnce(slow.promise);
  server.mockResolvedValueOnce(Response.json({ username: "ann", role: "USER" }));
  const start = storage.loadSession();
  localStorage.removeItem(mark);
  slow.resolve(new Response(null, { status: 401 }));
  expect(await start).toEqual(expect.objectContaining({ username: "ann" }));
  expect(storage.getUsername()).toBe("ann");
});

it("keeps the profile when a marked start gets an empty answer after another tab signed in", async () => {
  localStorage.setItem(mark, "1");
  const slow = pendingResponse();
  server.mockReturnValueOnce(slow.promise);
  const start = storage.loadSession();
  localStorage.removeItem(mark);
  slow.resolve(Response.json(null));
  expect(await start).not.toBeNull();
  expect(storage.getUsername()).toBe("ann");
});
