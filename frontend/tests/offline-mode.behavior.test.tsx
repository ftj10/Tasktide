// INPUT: offline browser state and network failures
// OUTPUT: behavior coverage for stable offline mode
// EFFECT: Verifies the planner survives network absence without logging out, crashing pages, or showing blank screens
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import i18n from "../src/i18n";
import { LATEST_RELEASE_ID } from "../src/app/releaseNotes";
import { firstMissingEdit, loadCachedTasks, setAuth, saveCachedTasks } from "../src/app/storage";
import type { Task } from "../src/types";
import App from "../src/App";
import { HelpPage } from "../src/pages/HelpPage";
import { ChunkErrorBoundary } from "../src/components/ChunkErrorBoundary";
import { renderWithProviders } from "./test-utils";
import { setScreenWidth } from "./setup";
import { expectStorageError, limitStorage } from "./limitedStorage";

const storageMocks = vi.hoisted(() => ({
  loadSession: vi.fn(),
  loadTasks: vi.fn(),
  loadReminders: vi.fn(),
  flushPendingTaskSync: vi.fn(),
}));

vi.mock("../src/app/storage", async () => {
  const actual = await vi.importActual<typeof import("../src/app/storage")>("../src/app/storage");
  return {
    ...actual,
    loadSession: storageMocks.loadSession,
    loadTasks: storageMocks.loadTasks,
    loadReminders: storageMocks.loadReminders,
    flushPendingTaskSync: storageMocks.flushPendingTaskSync,
    rolloverIfNeeded: (tasks: unknown) => tasks,
  };
});

function setupBaseAuth() {
  localStorage.setItem("release-notes-seen:tom", LATEST_RELEASE_ID);
  localStorage.setItem("tasktide:onboarding:v1.18.4", "done");
  setAuth("tom", "USER");
  setScreenWidth(1024);
}

describe("offline mode behavior", () => {
  beforeEach(async () => {
    localStorage.clear();
    await i18n.changeLanguage("en");
    storageMocks.loadSession.mockReset();
    storageMocks.loadTasks.mockReset();
    storageMocks.loadReminders.mockReset();
    storageMocks.flushPendingTaskSync.mockReset().mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const full = "This device's storage is full. This change could not be saved.";
  const cacheKey = "tasktide_tasks_cache_v1:tom";
  const queueKey = "tasktide_tasks_sync_queue_v1:tom";

  function refusedSave(action: () => void) {
    function handle(event: ErrorEvent) {
      if (event.error?.name === "QuotaExceededError" && event.error.message === full) event.preventDefault();
    }
    window.addEventListener("error", handle);
    try {
      action();
    } finally {
      window.removeEventListener("error", handle);
    }
    expect(screen.getByText(full)).toBeVisible();
  }

  async function openDay(secondNote?: string) {
    setupBaseAuth();
    const book: Task = { id: "book", title: "Read", description: "First chapter", type: "ONCE",
      date: "2026-05-03", createdAt: "2026-05-01", updatedAt: "2026-05-01" };
    saveCachedTasks(secondNote ? [book, { ...book, id: "two", title: "Write", description: secondNote }] : [book]);
    storageMocks.loadSession.mockResolvedValue({ username: "tom", role: "USER" });
    storageMocks.loadTasks.mockResolvedValue(loadCachedTasks());
    storageMocks.loadReminders.mockResolvedValue([]);
    const writes: RequestInit[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
      if (url.startsWith("/api/tasks") && init.method && init.method !== "GET") writes.push(init);
      return Response.json([]);
    }));
    await act(async () => { renderWithProviders(<App />, "/day?date=2026-05-03"); });
    fireEvent.click(screen.getByRole("button", { name: "Details for Read" }));
    return writes;
  }

  const marker = "tasktide_tasks_cache_partial_v1:tom";

  async function setupTaskServer() {
    setupBaseAuth();
    const actual = await vi.importActual<typeof import("../src/app/storage")>("../src/app/storage");
    storageMocks.loadTasks.mockImplementation(actual.loadTasks);
    storageMocks.loadSession.mockResolvedValue({ username: "tom", role: "USER" });
    storageMocks.loadReminders.mockResolvedValue([]);
  }

  it("shows the waiting title over a stale copy and sends it together with the next tick", async () => {
    await setupTaskServer();
    const old: Task = { id: "book", title: "Old title", type: "ONCE", date: "2026-05-03", createdAt: "2026-05-01", updatedAt: "2026-05-01" };
    saveCachedTasks([old]);
    localStorage.setItem(queueKey, JSON.stringify([
      { type: "update", task: { ...old, title: "New title" } },
    ]));
    let online = false;
    vi.spyOn(navigator, "onLine", "get").mockImplementation(() => online);
    const sent: Task[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url, init) => {
      if (!online) throw new TypeError("Offline");
      if (init?.method === "PUT") sent.push(JSON.parse(init.body));
      return Response.json(url === "/api/tasks" ? sent : {});
    }));
    renderWithProviders(<App />, "/day?date=2026-05-03");
    fireEvent.click(await screen.findByRole("checkbox", { name: "New title" }));
    expect(sent).toEqual([]);
    online = true;
    await act(async () => { window.dispatchEvent(new Event("online")); });
    expect(sent).toEqual([expect.objectContaining({ title: "New title", completedAt: expect.any(String) })]);
    expect(localStorage.getItem(queueKey)).toBeNull();
  });

  const noCopy = "This device's storage is full. TaskTide can't keep your tasks for offline use right now.";
  const incomplete = "Not all of your tasks could be loaded. Check your connection.";
  const emptyPlan = "Nothing coming up. Type a task at the top and press +.";

  it("retries a failed first load without a copy after reconnecting during the request", async () => {
    await setupTaskServer();
    vi.spyOn(console, "error").mockImplementation(() => {});
    const connection = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    let failFirst!: (error: Error) => void;
    const first = new Promise<Response>((_, reject) => { failFirst = reject; });
    const readTasks = vi.fn()
      .mockReturnValueOnce(first)
      .mockResolvedValueOnce(Response.json([{ id: "reconnected", title: "Reconnected task", type: "ONCE" }]));
    vi.stubGlobal("fetch", vi.fn(async url => url === "/api/tasks" ? readTasks() : Response.json([])));
    renderWithProviders(<App />);
    await waitFor(() => expect(readTasks).toHaveBeenCalledOnce());
    expect(localStorage.getItem(cacheKey)).toBeNull();
    connection.mockReturnValue(true);
    fireEvent(window, new Event("online"));
    expect(readTasks).toHaveBeenCalledOnce();
    await act(async () => { failFirst(new TypeError("offline")); });
    expect(readTasks).toHaveBeenCalledTimes(2);
    expect(screen.getByText("Reconnected task")).toBeVisible();
    expect(screen.queryByText(incomplete)).toBeNull();
  });

  it("hides both empty messages when the partial copy contains only a horizon task", async () => {
    await setupTaskServer();
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    saveCachedTasks([{ id: "horizon", title: "Future project", type: "ONCE", horizon: "HORIZON",
      createdAt: "2026-05-01", updatedAt: "2026-05-01" }], false);
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("offline")));
    renderWithProviders(<App />);
    expect(await screen.findByText(incomplete)).toBeVisible();
    const horizon = screen.getByRole("button", { name: "On the Horizon (1)" }).closest("section")!;
    expect(within(horizon).getByText("Future project")).toBeVisible();
    expect(screen.queryByText("Nothing coming up.")).toBeNull();
    expect(screen.queryByText(emptyPlan)).toBeNull();
  });

  it.each(["/", "/day", "/week", "/month", "/reminders", "/stats", "/help", "/settings"])(
    "shows one passive task status on %s and clears it after a successful load", async route => {
      await setupTaskServer();
      vi.spyOn(console, "error").mockImplementation(() => {});
      let available = false;
      vi.stubGlobal("fetch", vi.fn(async url => {
        if (url !== "/api/tasks") return Response.json([]);
        if (!available) throw new TypeError("offline");
        return Response.json([{ id: "one", title: "Reading", type: "ONCE", description: "x".repeat(5000) }]);
      }));
      localStorage.setItem("filler", "x".repeat(10000));
      limitStorage(0);
      renderWithProviders(<App />, route);
      async function checkStatus(message: string) {
        const status = (await screen.findByText(message)).closest<HTMLElement>('[role="status"]')!;
        expect(status).toBeVisible();
        expect(status).not.toHaveFocus();
        expect(status.querySelector("svg")).toBeTruthy();
        expect(within(status).queryByRole("button")).toBeNull();
        expect(screen.queryByText(message === incomplete ? noCopy : incomplete)).toBeNull();
      }
      await checkStatus(incomplete);
      act(() => { expect(saveCachedTasks([], false)).toBe(false); });
      await checkStatus(incomplete);
      available = true;
      await act(async () => { window.dispatchEvent(new Event("online")); });
      await checkStatus(noCopy);
      localStorage.removeItem("filler");
      await act(async () => { window.dispatchEvent(new Event("focus")); });
      expect(screen.queryByText(noCopy)).toBeNull();
      expect(screen.queryByText(incomplete)).toBeNull();
    },
  );

  it("keeps an offline addition partial across visits until the server list loads", async () => {
    await setupTaskServer();
    let online = false;
    vi.spyOn(navigator, "onLine", "get").mockImplementation(() => online);
    vi.spyOn(console, "error").mockImplementation(() => {});
    const saved: Task[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url, init) => {
      if (!online) throw new TypeError("offline");
      if (url === "/api/tasks" && init?.method === "POST") saved.push(JSON.parse(init.body));
      return Response.json(saved);
    }));
    const first = renderWithProviders(<App />);
    expect(await screen.findByText(incomplete)).toBeVisible();
    expect(screen.queryByText(emptyPlan)).toBeNull();
    const input = screen.getByRole("textbox", { name: "Quick capture" });
    fireEvent.change(input, { target: { value: "New offline task" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(localStorage.getItem(marker)).toBe("true");
    expect(JSON.parse(localStorage.getItem(queueKey)!)).toMatchObject([{ type: "create", task: { title: "New offline task" } }]);
    first.unmount();
    renderWithProviders(<App />);
    expect(await screen.findByText("New offline task")).toBeVisible();
    expect(screen.getByText(incomplete)).toBeVisible();
    expect(screen.queryByText(noCopy)).toBeNull();
    online = true;
    await act(async () => { window.dispatchEvent(new Event("online")); });
    expect(screen.queryByText(incomplete)).toBeNull();
    expect(screen.queryByText(noCopy)).toBeNull();
    expect(localStorage.getItem(marker)).toBeNull();
    expect(saved).toMatchObject([{ title: "New offline task" }]);
  });

  it("shows the empty plan offline with a complete empty copy", async () => {
    await setupTaskServer();
    saveCachedTasks([]);
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("offline")));
    renderWithProviders(<App />);
    expect(await screen.findByText(emptyPlan)).toBeVisible();
    expect(screen.queryByText(incomplete)).toBeNull();
  });

  it("treats the server list as complete when the old partial copy cannot be replaced", async () => {
    setupBaseAuth();
    const actual = await vi.importActual<typeof import("../src/app/storage")>("../src/app/storage");
    storageMocks.loadTasks.mockImplementation(actual.loadTasks);
    storageMocks.loadSession.mockResolvedValue({ username: "tom", role: "USER" });
    storageMocks.loadReminders.mockResolvedValue([]);
    const task: Task = { id: "load", title: "Old", type: "ONCE", date: "2026-05-03", createdAt: "2026-05-01", updatedAt: "2026-05-01" };
    saveCachedTasks([task], false);
    const server = { ...task, title: "Current", description: "x".repeat(5000), cleanupToken: "receipt" };
    let available = true;
    const fetcher = vi.fn(async (url: string) => {
      if (!available && url === "/api/tasks") throw new TypeError("Offline");
      return Response.json(url === "/api/tasks" ? [server] : []);
    });
    vi.stubGlobal("fetch", fetcher);
    localStorage.setItem("filler", "x".repeat(20000));
    limitStorage(0);
    renderWithProviders(<App />, "/day?date=2026-05-03");
    const box = await screen.findByRole("checkbox", { name: "Current" });
    expect(screen.queryByText("Old")).toBeNull();
    expect(localStorage.getItem(cacheKey)).toBeNull();
    expect(localStorage.getItem(marker)).toBeNull();
    expect(fetcher.mock.calls.map(([url]) => url)).not.toContain("/api/tasks/cleanup-received");
    expect(screen.getByText(noCopy)).toBeVisible();
    available = false;
    vi.spyOn(console, "error").mockImplementation(() => {});
    await act(async () => { window.dispatchEvent(new Event("focus")); });
    expect(screen.getByText("Current")).toBeVisible();
    expect(screen.queryByText(incomplete)).toBeNull();
    localStorage.removeItem("filler");
    saveCachedTasks([task], false);
    await act(async () => { window.dispatchEvent(new Event("focus")); });
    expect(screen.getByText("Current")).toBeVisible();
    expect(screen.queryByText("Old")).toBeNull();
    expect(screen.queryByText(incomplete)).toBeNull();
    expect(screen.getByText(noCopy)).toBeVisible();
    fireEvent.click(box);
    await waitFor(() => expect(localStorage.getItem(queueKey)).toBeNull());
    expect(loadCachedTasks()).toMatchObject([{ title: "Current", completedAt: expect.any(String) }]);
    expect(localStorage.getItem(marker)).toBeNull();
  });

  it("preserves healthy keys, queue contents and requests through add, edit, delete, Undo and reload", async () => {
    await openDay();
    const actual = await vi.importActual<typeof import("../src/app/storage")>("../src/app/storage");
    storageMocks.loadTasks.mockImplementation(actual.loadTasks);
    localStorage.setItem("defaultMapProvider", "google");
    const before = { ...localStorage };
    const requests: string[] = [];
    const queues: unknown[] = [];
    const copies: Task[][] = [];
    const bodies: Task[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
      if (!url.startsWith("/api/tasks")) return Response.json([]);
      requests.push((init.method ?? "GET") + " " + url);
      queues.push(JSON.parse(localStorage.getItem(queueKey) ?? "null"));
      copies.push(JSON.parse(localStorage.getItem(cacheKey)!));
      if (init.body) bodies.push(JSON.parse(String(init.body)));
      return Response.json(init.method ? {} : copies[3]);
    }));
    const write = limitStorage(100000);
    const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
    const settled = () => waitFor(() => {
      expect(localStorage.getItem(queueKey)).toBeNull();
      expect(screen.queryByText(noCopy)).toBeNull();
      expect(screen.queryByText(incomplete)).toBeNull();
    });
    fireEvent.click(screen.getAllByRole("button", { name: "Add Task" })[0]);
    fireEvent.change(screen.getByLabelText("Task name"), { target: { value: "Added" } });
    click("Save");
    await settled();
    fireEvent.click(await screen.findByRole("checkbox", { name: "Added" }));
    await settled();
    click("Details for Added");
    click("Edit");
    click("Delete");
    fireEvent.click(within(screen.getByRole("dialog", { name: "Confirm" })).getByRole("button", { name: "Delete" }));
    await settled();
    fireEvent.click(await screen.findByText("Undo"));
    await settled();
    await act(async () => { window.dispatchEvent(new Event("focus")); });
    const [added, edited, restored] = bodies;
    const deletionId = requests[2].split("?deletion=")[1];
    expect(deletionId).toBeTruthy();
    expect(requests).toEqual(["POST /api/tasks", "PUT /api/tasks/" + added.id,
      "DELETE /api/tasks/" + added.id + "?deletion=" + deletionId, "POST /api/tasks?undo=" + deletionId, "GET /api/tasks"]);
    expect(queues).toEqual([[{ type: "create", task: added }], [{ type: "update", task: edited }],
      [{ type: "delete", taskId: added.id, deletionId, deletedAt: expect.any(String) }],
      [{ type: "create", task: restored, undo: [deletionId] }], null]);
    const original = JSON.parse(before[cacheKey]);
    expect(copies).toEqual([[...original, added], [...original, edited], original, [...original, restored], [...original, restored]]);
    expect({ ...localStorage }).toEqual({ ...before, [cacheKey]: JSON.stringify([...original, restored]) });
    expect(write.mock.calls.filter(([key]) => key === queueKey)).toHaveLength(4);
    expect(screen.queryByText(noCopy)).toBeNull();
    expect(screen.queryByText(full)).toBeNull();
  });

  it("makes room for an online edit in this account before sending once", async () => {
    await openDay("x".repeat(5000));
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(screen.getByLabelText("Task name"), { target: { value: "Read more" } });
    const protectedKeys = {
      "tasktide_tasks_cache_v1:sam": localStorage.getItem(cacheKey)!,
      "tasktide_tasks_sync_queue_v1:sam": '[{ "type":"delete","taskId":"old" }]',
      tasktide_tasks_sync_queue_v1: '[{ "type":"delete","taskId":"legacy" }]',
    };
    for (const [key, value] of Object.entries(protectedKeys)) localStorage.setItem(key, value);
    localStorage.setItem(marker, "true");
    const sent: unknown[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url, init) => {
      sent.push([url, init.method, JSON.parse(localStorage.getItem(queueKey)!)]);
      return Response.json({});
    }));
    const write = limitStorage(0);
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Task updated")).toBeVisible();
    expect(sent).toEqual([["/api/tasks/book", "PUT", [{ type: "update", task: expect.objectContaining({ title: "Read more" }) }]]]);
    expect(localStorage.getItem(cacheKey)).toBeNull();
    expect(localStorage.getItem(marker)).toBeNull();
    expect(screen.getByText(noCopy)).toBeVisible();
    expect({ ...localStorage }).toMatchObject(protectedKeys);
    expect(write.mock.calls.map(([key]) => key)).not.toContain("tasktide_save_probe");
    localStorage.setItem(marker, "true");
    localStorage.setItem(cacheKey, "[]");
    fireEvent(window, new StorageEvent("storage", { key: cacheKey, newValue: "[]" }));
    expect(screen.getByText(noCopy)).toBeVisible();
    localStorage.removeItem(marker);
    fireEvent(window, new StorageEvent("storage", { key: marker, newValue: null }));
    expect(screen.queryByText(noCopy)).toBeNull();
  });

  it.each(["full", "evict", "healthy"])("stores a Day import in one write or leaves it untouched, storage=%s", async mode => {
    const writes = await openDay(mode === "evict" ? "x".repeat(5000) : undefined);
    const file = { name: "books.ics", text: async () =>
      ["BEGIN:VCALENDAR", ...["Books", "Notes"].flatMap(title => ["BEGIN:VEVENT", "UID:" + title,
        "SUMMARY:" + title, "DTSTART;VALUE=DATE:20260503", "END:VEVENT"]), "END:VCALENDAR"].join("\r\n") };
    await act(async () => { fireEvent.change(screen.getByLabelText("Import ICS file"), { target: { files: [file] } }); });
    const before = { ...localStorage };
    const write = limitStorage(mode === "healthy" ? 100000 : 0);
    fireEvent.click(await screen.findByRole("button", { name: "Import" }));
    const saves = write.mock.calls.filter(([key]) => key === queueKey);
    expect(saves).toHaveLength(mode === "healthy" ? 1 : 2);
    if (mode !== "healthy") expect(saves[0]).toEqual(saves[1]);
    expect(JSON.parse(saves[0][1])).toMatchObject(["Books", "Notes"].map(title => ({ type: "create", task: { title } })));
    expect(screen.getByText("Read")).toBeInTheDocument();
    if (mode === "full") {
      expect(screen.getByText(full)).toBeVisible();
      expect(localStorage.getItem(queueKey)).toBeNull();
      expect(writes).toEqual([]);
      expect(screen.queryByRole("button", { name: "Details for Books" })).toBeNull();
      return;
    }
    expect(localStorage.getItem(queueKey)).toBe(saves[0][1]);
    await waitFor(() => expect(localStorage.getItem(queueKey)).toBeNull());
    expect(writes.map(write => write.method)).toEqual(["POST", "POST"]);
    const imported = writes.map(write => JSON.parse(String(write.body)));
    expect(JSON.parse(saves[0][1])).toEqual(imported.map(task => ({ type: "create", task })));
    if (mode === "healthy") {
      expect(screen.queryByText(noCopy)).toBeNull();
      expect({ ...localStorage }).toEqual({ ...before, [cacheKey]: JSON.stringify([...JSON.parse(before[cacheKey]), ...imported]) });
    }
  });

  it("keeps a full-storage edit across an offline restart and sends it on reconnect", async () => {
    setupBaseAuth();
    const actual = await vi.importActual<typeof import("../src/app/storage")>("../src/app/storage");
    storageMocks.loadTasks.mockImplementation(actual.loadTasks);
    storageMocks.loadSession.mockResolvedValue({ username: "tom", role: "USER" });
    storageMocks.loadReminders.mockResolvedValue([]);
    vi.spyOn(console, "error").mockImplementation(() => {});
    let online = false;
    const sent: Task[] = [];
    const book: Task = { id: "restart", title: "Read", type: "ONCE", date: "2026-05-03", createdAt: "2026-05-01", updatedAt: "2026-05-01" };
    saveCachedTasks([book, { ...book, id: "two", title: "Other", description: "x".repeat(5000) }]);
    vi.spyOn(navigator, "onLine", "get").mockImplementation(() => online);
    vi.stubGlobal("fetch", vi.fn(async (url, init) => {
      if (!online) throw new TypeError("Offline");
      if (init?.method === "PUT") sent.push(JSON.parse(init.body));
      return Response.json(url === "/api/tasks" ? sent : {});
    }));
    const mount = () => renderWithProviders(<App />, "/day?date=2026-05-03");
    const view = mount();
    fireEvent.click(await screen.findByRole("button", { name: "Details for Read" }));
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(screen.getByLabelText("Task name"), { target: { value: "Read more" } });
    limitStorage(0);
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Task updated")).toBeVisible();
    const waiting = localStorage.getItem(queueKey)!;
    expect(JSON.parse(waiting)).toMatchObject([{ type: "update", task: { title: "Read more" } }]);
    expect(localStorage.getItem(cacheKey)).toBeNull();
    view.unmount();
    await act(async () => { mount(); });
    expect(storageMocks.loadTasks).toHaveBeenCalledTimes(2);
    expect(localStorage.getItem(queueKey)).toBe(waiting);
    expect(sent).toEqual([]);
    online = true;
    fireEvent(window, new Event("online"));
    expect(await screen.findByText("Read more")).toBeVisible();
    expect(sent).toEqual([JSON.parse(waiting)[0].task]);
    expect(localStorage.getItem(queueKey)).toBeNull();
  });

  it.each(["en", "zh"])("keeps the exact occurrence draft after the scope choice in %s", async language => {
    await i18n.changeLanguage(language);
    setupBaseAuth();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-05-03T12:00"));
    setScreenWidth(390);
    storageMocks.loadTasks.mockResolvedValue([{ id: "series", title: "Read", type: "RECURRING", trackCompletion: true, beginDate: "2026-05-01",
      recurrence: { frequency: "DAILY" }, createdAt: "2026-05-01", updatedAt: "2026-05-01" }]);
    storageMocks.loadSession.mockResolvedValue({ username: "tom", role: "USER" });
    storageMocks.loadReminders.mockResolvedValue([]);
    const fetcher = vi.fn(async () => Response.json([]));
    vi.stubGlobal("fetch", fetcher);
    renderWithProviders(<App />, "/day?date=2026-05-03");
    fireEvent.click(await screen.findByRole("button", { name: i18n.t("plan.details", { title: "Read" }) }));
    fireEvent.click(screen.getByRole("button", { name: i18n.t("common.edit") }));
    const title = screen.getByLabelText(i18n.t("dialog.taskName"));
    fireEvent.change(title, { target: { value: "Read 一 more chapter" } });
    fireEvent.click(screen.getByRole("button", { name: i18n.t("common.save") }));
    fetcher.mockClear();
    limitStorage(0);
    expectStorageError(() => fireEvent.click(screen.getByRole("button", { name: i18n.t("dialog.thisDayOnly") })), i18n.t("app.storageFull"));
    expect(screen.getByText(i18n.t("app.storageFull"))).toBeVisible();
    expect(title).toBeInTheDocument();
    expect(title).toHaveValue("Read 一 more chapter");
    expect(screen.getByText("Read")).toBeInTheDocument();
    expect(screen.queryByText(i18n.t("toast.taskUpdated"))).toBeNull();
    expect(localStorage.getItem(queueKey)).toBeNull();
    expect(fetcher).not.toHaveBeenCalled();
  });

  it.each([false, true])("stores the whole AI change list or none, room from copy=%s", async fits => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-05-03T12:00"));
    localStorage.setItem("tasktide_plan_view_v1", "full");
    const writes = await openDay("Chapter two");
    fireEvent.click(screen.getAllByRole("link", { name: "Plan" })[0]);
    const clipboard = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { ...navigator, onLine: true, clipboard: { writeText: clipboard } });
    const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
    click("Add or change with AI");
    fireEvent.click(screen.getByRole("menuitem", { name: "Anything else" }));
    fireEvent.change(screen.getByRole("textbox", { name: "What do you want to add or change?" }), { target: { value: "Plan my week" } });
    fireEvent.click(await screen.findByRole("checkbox", { name: "Let the AI see my open tasks" }));
    click("Next");
    click("Copy");
    await screen.findByRole("button", { name: "Copied" });
    const list = /"list": "(\w+)"/.exec(clipboard.mock.lastCall![0])![1];
    click("I have the answer");
    const changes = [{ action: "add", title: "Study" }, { action: "edit", task: "T1", set: { title: "Changed" } },
      { action: "delete", task: "T2" }];
    fireEvent.change(screen.getByRole("textbox", { name: "The AI's last answer" }), { target: { value: JSON.stringify({ list, changes }) } });
    click("Check the answer");
    click("Apply 3 changes");
    if (fits) saveCachedTasks([...loadCachedTasks(), { ...loadCachedTasks()[0], id: "extra", description: "x".repeat(5000) }]);
    else localStorage.removeItem(cacheKey);
    const write = limitStorage(0);
    click("Delete and apply");
    const saves = write.mock.calls.filter(([key]) => key === queueKey);
    expect(saves).toHaveLength(2);
    expect(saves[0]).toEqual(saves[1]);
    expect(JSON.parse(saves[0][1])).toMatchObject([{ type: "create", task: { title: "Study" } },
      { type: "update", task: { title: "Changed" } }, { type: "delete", taskId: expect.any(String) }]);
    if (fits) {
      expect(localStorage.getItem(queueKey)).toBe(saves[1][1]);
      await waitFor(() => expect(localStorage.getItem(queueKey)).toBeNull());
      expect(writes.map(write => write.method)).toEqual(["POST", "PUT", "DELETE"]);
    } else {
      expect(screen.getByText(full)).toBeInTheDocument();
      expect(localStorage.getItem(queueKey)).toBeNull();
      expect(writes).toEqual([]);
      expect(screen.getByRole("button", { name: "Details for Read", hidden: true })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Details for Write", hidden: true })).toBeInTheDocument();
    }
  });

  it.each([1, 200])("keeps the typed edit and the original list and queue with only %i characters free", async room => {
    const writes = await openDay();
    localStorage.setItem("defaultMapProvider", "google");
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(screen.getByLabelText("Task name"), { target: { value: "Read another chapter" } });
    localStorage.removeItem(cacheKey);
    const queue = '[{ "type": "delete", "taskId": "waiting" }]';
    localStorage.setItem(queueKey, queue);
    localStorage.setItem("junk", "x".repeat(5000));
    limitStorage(room);
    refusedSave(() => fireEvent.click(screen.getByRole("button", { name: "Save" })));
    expect(screen.getByLabelText("Task name")).toHaveValue("Read another chapter");
    expect(screen.getByText("Read")).toBeInTheDocument();
    expect(screen.queryByText("Task updated")).toBeNull();
    expect(writes).toEqual([]);
    expect(localStorage.getItem(cacheKey)).toBeNull();
    expect(localStorage.getItem(queueKey)).toBe(queue);
    expect(screen.queryByText(noCopy)).toBeNull();
    localStorage.removeItem(queueKey);
    localStorage.removeItem("junk");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Task updated")).toBeVisible();
    await waitFor(() => expect(localStorage.getItem(queueKey)).toBeNull());
    expect(writes.map(write => JSON.parse(String(write.body)).title)).toEqual(["Read another chapter"]);
    expect(loadCachedTasks()[0].title).toBe("Read another chapter");
  });

  it("refuses a new Chinese note when the waiting change exceeds the byte limit", async () => {
    const writes = await openDay();
    localStorage.setItem("defaultMapProvider", "google");
    fireEvent.click(screen.getAllByRole("button", { name: "Add Task" })[0]);
    fireEvent.change(screen.getByLabelText("Task name"), { target: { value: "New book" } });
    fireEvent.click(screen.getByRole("button", { name: i18n.t("dialog.more") }));
    const note = screen.getByLabelText("Description (Optional)");
    const text = "书".repeat(10000);
    fireEvent.change(note, { target: { value: text } });
    const before = { ...localStorage };
    delete before[cacheKey];
    limitStorage(15000, "bytes");
    refusedSave(() => fireEvent.click(screen.getByRole("button", { name: "Save" })));
    expect(note).toHaveValue(text);
    expect({ ...localStorage }).toEqual(before);
    expect(writes).toEqual([]);
  });

  it("sends a Chinese edit when only the widened copy is refused and caches the next edit", async () => {
    const writes = await openDay("a".repeat(10000));
    const field = editNote();
    fireEvent.change(field, { target: { value: "First chapter一" } });
    localStorage.setItem(marker, "true");
    localStorage.setItem("filler", "x".repeat(20000));
    const write = limitStorage(5000, "bytes");
    act(() => field.blur());
    await waitFor(() => expect(localStorage.getItem(queueKey)).toBeNull());
    expect(screen.queryByText(full)).toBeNull();
    expect(writes.map(write => JSON.parse(String(write.body)).description)).toEqual(["First chapter一"]);
    expect(write.mock.calls.filter(([key]) => key === queueKey)).toHaveLength(1);
    expect(localStorage.getItem(cacheKey)).toBeNull();
    expect(localStorage.getItem(marker)).toBeNull();
    expect(screen.getByText(noCopy)).toBeVisible();
    localStorage.removeItem("filler");
    fireEvent.click(screen.getByRole("checkbox", { name: "Read" }));
    await waitFor(() => expect(localStorage.getItem(queueKey)).toBeNull());
    expect(screen.queryByText(noCopy)).toBeNull();
    expect(loadCachedTasks()[0]).toMatchObject({ description: "First chapter一", completedAt: expect.any(String) });
  });

  it("refuses the first Chinese character when the English waiting queue would widen", async () => {
    const writes = await openDay("a".repeat(10000));
    const queue = JSON.stringify(loadCachedTasks().map(task => ({ type: "create", task })));
    localStorage.setItem(queueKey, queue);
    localStorage.removeItem(cacheKey);
    const field = editNote();
    fireEvent.change(field, { target: { value: "First chapter一" } });
    limitStorage(5000, "bytes");
    act(() => field.blur());
    expect(screen.getByText(full)).toBeVisible();
    expect(field).toHaveValue("First chapter一");
    fireEvent.keyDown(field, { key: "Escape" });
    expect(localStorage.getItem(cacheKey)).toBeNull();
    expect(localStorage.getItem(queueKey)).toBe(queue);
    expect(writes).toEqual([]);
  });

  it("reaches the storage warning even without a saved map preference", async () => {
    const writes = await openDay();
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(screen.getByLabelText("Task name"), { target: { value: "Read more" } });
    expect(localStorage.getItem("defaultMapProvider")).toBeNull();
    expect(localStorage.getItem(cacheKey)).not.toBeNull();
    localStorage.setItem("filler", "x".repeat(5000));
    limitStorage(0);
    refusedSave(() => fireEvent.click(screen.getByRole("button", { name: "Save" })));
    expect(screen.getByLabelText("Task name")).toHaveValue("Read more");
    expect(writes).toEqual([]);
    expect(localStorage.getItem(cacheKey)).toBeNull();
    expect(screen.getByText(noCopy)).toBeVisible();
    localStorage.removeItem("filler");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Task updated")).toBeVisible();
    expect(loadCachedTasks()).toMatchObject([{ title: "Read more" }]);
    expect(localStorage.getItem(marker)).toBeNull();
    expect(screen.queryByText(noCopy)).toBeNull();
  });

  it("warns when keeping an edit to a deleted Plan task evicts the copy, until the next save", async () => {
    await setupTaskServer();
    localStorage.setItem("defaultMapProvider", "google");
    const task: Task = { id: "report", title: "Report", type: "ONCE", createdAt: "2026-05-01", updatedAt: "2026-05-01" };
    const remaining = { ...task, id: "read", title: "Read", description: "x".repeat(5000) };
    let server = [task, remaining];
    vi.stubGlobal("fetch", vi.fn(async (url, options) => {
      if (url === "/api/tasks" && options?.method === "POST") server = [...server, JSON.parse(options.body)];
      return Response.json(url === "/api/tasks" ? server : []);
    }));
    renderWithProviders(<App />);
    fireEvent.click(await screen.findByRole("button", { name: "Details for Report" }));
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    server = [remaining];
    await act(async () => { window.dispatchEvent(new Event("focus")); });
    expect(loadCachedTasks()).toMatchObject([{ title: "Read" }]);
    fireEvent.change(screen.getByLabelText("Task name"), { target: { value: "Edited report" } });
    localStorage.setItem("filler", "x".repeat(10000));
    limitStorage(0);
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(firstMissingEdit("tom")).toMatchObject({ title: "Edited report" });
    expect(localStorage.getItem(cacheKey)).toBeNull();
    expect(screen.getByText(noCopy)).toBeVisible();
    const unsynced = await screen.findByRole("dialog", { name: "Unsynced edit" });
    fireEvent.click(within(unsynced).getByRole("button", { name: "Later" }));
    localStorage.removeItem("filler");
    const input = await screen.findByRole("textbox", { name: "Quick capture" });
    fireEvent.change(input, { target: { value: "Next task" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(JSON.parse(localStorage.getItem(cacheKey)!)).toMatchObject([{ title: "Read" }, { title: "Next task" }]);
    expect(localStorage.getItem(marker)).toBeNull();
    expect(screen.queryByText(noCopy)).toBeNull();
    await waitFor(() => expect(localStorage.getItem(queueKey)).toBeNull());
  });

  it("keeps the task unticked when storage is full", async () => {
    const writes = await openDay();
    const checkbox = screen.getByRole("checkbox", { name: "Read" });
    const before = { ...localStorage };
    delete before[cacheKey];
    limitStorage(0);
    refusedSave(() => fireEvent.click(checkbox));
    expect(checkbox).not.toBeChecked();
    expect({ ...localStorage }).toEqual(before);
    expect(writes).toEqual([]);
  });

  it.each(["exact", "ample"])("sends one tick with %s room and leaves only the updated copy", async room => {
    const writes = await openDay();
    const stamp = new Date().toISOString();
    vi.setSystemTime(new Date(stamp));
    const task = { ...loadCachedTasks()[0], completedAt: stamp, updatedAt: stamp };
    const copy = JSON.stringify([task]);
    const growth = copy.length - localStorage.getItem(cacheKey)!.length;
    const before = { ...localStorage };
    limitStorage(room === "exact" ? queueKey.length + growth + JSON.stringify([{ type: "update", task }]).length : 100000);
    fireEvent.click(screen.getByRole("checkbox", { name: "Read" }));
    await waitFor(() => expect(localStorage.getItem(queueKey)).toBeNull());
    expect(writes).toEqual([expect.objectContaining({ method: "PUT", body: JSON.stringify(task) })]);
    expect({ ...localStorage }).toEqual({ ...before, [cacheKey]: copy });
    expect(screen.queryByText(full)).toBeNull();
  });

  it("reports a refused deletion and keeps the task on the page and after refresh", async () => {
    const writes = await openDay();
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    const confirm = within(screen.getByRole("dialog", { name: "Confirm" }));
    localStorage.removeItem(cacheKey);
    limitStorage(0);
    refusedSave(() => fireEvent.click(confirm.getByRole("button", { name: "Delete" })));
    expect(screen.getByText("Read")).toBeInTheDocument();
    expect(localStorage.getItem(queueKey)).toBeNull();
    expect(writes).toEqual([]);
    await act(async () => { window.dispatchEvent(new Event("focus")); });
    expect(screen.getByText("Read")).toBeInTheDocument();
  });

  it("deletes and sends a short task even when storage is full", async () => {
    const writes = await openDay();
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    const confirm = within(screen.getByRole("dialog", { name: "Confirm" }));
    limitStorage(0);
    fireEvent.click(confirm.getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(localStorage.getItem(queueKey)).toBeNull());
    expect(writes.map(write => write.method)).toEqual(["DELETE"]);
    expect(loadCachedTasks()).toEqual([]);
    storageMocks.loadTasks.mockResolvedValue([]);
    await act(async () => { window.dispatchEvent(new Event("focus")); });
    expect(screen.queryByText("Read")).toBeNull();
    expect(writes).toHaveLength(1);
    expect(screen.queryByText(full)).toBeNull();
  });

  it.each(["once", "weekly"])("keeps the storage warning instead of the Day calendar import error for %s", async kind => {
    const writes = await openDay();
    const rule = kind === "weekly" ? "RRULE:FREQ=WEEKLY\r\n" : "";
    const file = { name: "read.ics", text: async () =>
      `BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:x\r\nSUMMARY:Imported\r\nDTSTART;VALUE=DATE:20260503\r\n${rule}END:VEVENT\r\nEND:VCALENDAR` };
    limitStorage(0);
    await act(async () => { fireEvent.change(screen.getByLabelText("Import ICS file"), { target: { files: [file] } }); });
    if (kind === "once") fireEvent.click(await screen.findByRole("button", { name: "Import" }));
    expect(screen.getByText(full)).toBeVisible();
    expect(screen.queryByText("We couldn't import read.ics.")).toBeNull();
    expect(localStorage.getItem(cacheKey)).toBeNull();
    expect(screen.getByText("Read")).toBeInTheDocument();
    expect(writes).toEqual([]);
  });

  function editNote() {
    fireEvent.doubleClick(screen.getByText("First chapter"));
    const field = screen.getByRole("textbox", { name: "Note" });
    fireEvent.change(field, { target: { value: "Keep this draft" } });
    return field;
  }

  it.each(["pagehide", "navigation"])("offers the unsaved note for copying on %s with full storage", async event => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-05-03T12:00"));
    localStorage.setItem("tasktide_plan_view_v1", "full");
    const writes = await openDay();
    editNote();
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    limitStorage(0);
    if (event === "pagehide") fireEvent(window, new Event("pagehide"));
    else fireEvent.click(screen.getAllByRole("link", { name: "Plan" })[0]);
    const copy = await screen.findByRole("button", { name: "Copy my text" });
    expect(copy.closest("[role=alert]")).toHaveTextContent(full);
    fireEvent.click(copy);
    expect(writeText).toHaveBeenCalledWith("Keep this draft");
    expect(localStorage.getItem(cacheKey)).toBeNull();
    expect(localStorage.getItem(queueKey)).toBeNull();
    if (event === "navigation") fireEvent.click(screen.getByRole("button", { name: "Details for Read" }));
    expect(screen.getByText("First chapter")).toBeVisible();
    expect(screen.queryByText("Keep this draft")).toBeNull();
    expect(writes).toEqual([]);
  });

  it("names full storage when opening another task's details hides a refused Plan note", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-05-03T12:00"));
    localStorage.setItem("tasktide_plan_view_v1", "full");
    const writes = await openDay("Second chapter");
    fireEvent.click(screen.getAllByRole("link", { name: "Plan" })[0]);
    fireEvent.click(screen.getByRole("button", { name: "Details for Read" }));
    localStorage.removeItem(cacheKey);
    limitStorage(0);
    const field = editNote();
    const other = screen.getByRole("button", { name: "Details for Write" });
    refusedSave(() => act(() => other.focus()));
    fireEvent.click(other);
    const notice = screen.getByRole("button", { name: "Copy my text" }).closest("[role=alert]");
    expect(notice).toHaveTextContent(full);
    expect(notice).not.toHaveTextContent(i18n.t("note.changedElsewhere"));
    expect(field).not.toBeInTheDocument();
    expect(writes).toEqual([]);
  });

  it("offers a refused draft for copying when another note opens", async () => {
    const writes = await openDay("Second chapter");
    const field = editNote();
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    localStorage.removeItem(cacheKey);
    limitStorage(0);
    refusedSave(() => act(() => field.blur()));
    fireEvent.doubleClick(screen.getByText("Write"));
    expect(screen.getByRole("textbox", { name: "Note" })).toHaveValue("Second chapter");
    expect(screen.getByRole("button", { name: "Copy my text" }).closest("[role=alert]")).toHaveTextContent(full);
    fireEvent.click(screen.getByRole("button", { name: "Copy my text" }));
    expect(writeText).toHaveBeenCalledWith("Keep this draft");
    expect(localStorage.getItem(cacheKey)).toBeNull();
    expect(localStorage.getItem(queueKey)).toBeNull();
    fireEvent.keyDown(screen.getByRole("textbox", { name: "Note" }), { key: "Escape" });
    expect(screen.getByText("Second chapter")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Details for Read" }));
    expect(screen.getByText("First chapter")).toBeVisible();
    expect(screen.queryByText("Keep this draft")).toBeNull();
    expect(writes).toEqual([]);
  });

  it("allows another inline note save after freeing room", async () => {
    const writes = await openDay();
    const field = editNote();
    const save = () => fireEvent.keyDown(field, { key: "Enter", ctrlKey: true });
    localStorage.setItem("junk", "x".repeat(5000));
    limitStorage(0);
    refusedSave(save);
    expect(field).toHaveValue("Keep this draft");
    expect(writes).toEqual([]);
    localStorage.removeItem("junk");
    save();
    await waitFor(() => expect(localStorage.getItem(queueKey)).toBeNull());
    expect(writes.map(write => JSON.parse(String(write.body)).description)).toEqual(["Keep this draft"]);
    expect(loadCachedTasks()[0].description).toBe("Keep this draft");
  });

  it("shows the offline fallback message when a page chunk fails to load", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});

    function BrokenPage(): ReactNode {
      throw new TypeError("Failed to fetch dynamically imported module");
      return null;
    }

    renderWithProviders(
      <ChunkErrorBoundary resetKey="/">
        <BrokenPage />
      </ChunkErrorBoundary>
    );

    expect(screen.getByText("This page isn't available offline. Go back online to load it.")).toBeInTheDocument();
  });

  it("resets the chunk error boundary when the route changes", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    let shouldThrow = true;

    function MaybeBreakPage() {
      if (shouldThrow) throw new TypeError("chunk load failed");
      return <div>Page loaded</div>;
    }

    const { rerender } = renderWithProviders(
      <ChunkErrorBoundary resetKey="/week">
        <MaybeBreakPage />
      </ChunkErrorBoundary>
    );

    expect(screen.getByText("This page isn't available offline. Go back online to load it.")).toBeInTheDocument();

    expect(screen.getByText(/This page isn't available offline/).parentElement).toHaveStyle({ padding: "16px", textAlign: "center" });

    shouldThrow = false;
    rerender(
      <ChunkErrorBoundary resetKey="/month">
        <MaybeBreakPage />
      </ChunkErrorBoundary>
    );

    expect(screen.getByText("Page loaded")).toBeInTheDocument();
  });

  // Cycle 3: Help Center works offline — shows content, not blank
  it("renders Help Center guide content when question loading fails offline", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));

    renderWithProviders(<HelpPage />);

    await waitFor(() => {
      expect(screen.getByText("How To Use This Website")).toBeInTheDocument();
    });
  });

  // Cycle 5: switching pages offline shows fallback, not blank screen
  it("shows the offline fallback instead of a blank page when a lazy page chunk fails to load", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    setupBaseAuth();
    saveCachedTasks([]);
    storageMocks.loadSession.mockResolvedValue({ username: "tom", role: "USER" });
    storageMocks.loadTasks.mockResolvedValue([]);
    storageMocks.loadReminders.mockResolvedValue([]);

    await act(async () => {
      renderWithProviders(<App />, "/week");
    });

    await waitFor(() => {
      const nav = screen.getAllByRole("link", { name: "Plan" });
      expect(nav.length).toBeGreaterThan(0);
    });

    expect(document.body.innerHTML).not.toBe("");
    expect(document.querySelector("[data-testid='blank']")).toBeNull();
  });

  it.each([["/day", true], ["/day", false], ["/settings/tasks", true], ["/settings/tasks", false]] as const)(
    "retries a failed initial task read before importing on %s, recovery=%s", async (route, recovers) => {
      setupBaseAuth();
      storageMocks.loadSession.mockResolvedValue({ username: "tom", role: "USER" });
      storageMocks.loadReminders.mockResolvedValue([]);
      const tick = "2026-04-20T12:00:00Z";
      storageMocks.loadTasks.mockRejectedValueOnce(new Error("offline"));
      if (recovers) storageMocks.loadTasks.mockResolvedValue([{ id: "ics-x", title: "Old", type: "ONCE",
        date: "2026-04-20", trackCompletion: false, completedAt: tick, createdAt: tick, updatedAt: tick }]);
      else storageMocks.loadTasks.mockRejectedValue(new Error("offline"));
      const writes: Task[] = [];
      vi.stubGlobal("fetch", vi.fn(async (_url, options) => {
        if (options?.body) {
          const body = JSON.parse(options.body);
          writes.push(...(body.tasks ?? [body]));
        }
        return Response.json([]);
      }));
      renderWithProviders(<App />, route);
      const input = await screen.findByLabelText("Import ICS file");
      fireEvent.change(input, { target: { files: [new File(["BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:x\r\nDTSTART:20260420T090000\r\nSUMMARY:Imported\r\nEND:VEVENT\r\nEND:VCALENDAR"], "x.ics")] } });
      if (recovers) fireEvent.click(await screen.findByRole("button", { name: "Import" }));
      if (recovers) await waitFor(() => expect(writes[0]).toMatchObject({ trackCompletion: false, completedAt: tick }));
      else {
        expect(await screen.findByText("Your tasks could not be loaded, so nothing was imported. Try again.")).toBeVisible();
        expect(writes).toEqual([]);
        expect(localStorage.getItem("tasktide_tasks_sync_queue_v1:tom")).toBeNull();
        expect(storageMocks.loadTasks).toHaveBeenCalledTimes(2);
      }
    });

  it.each(["/day", "/settings/tasks"])("reads the newest ticks before importing on %s", async route => {
    setupBaseAuth();
    storageMocks.loadSession.mockResolvedValue({ username: "tom", role: "USER" });
    storageMocks.loadReminders.mockResolvedValue([]);
    const tick = "2026-04-20T12:00:00Z";
    const saved = { id: "ics-x", title: "Old", type: "ONCE", date: "2026-04-20", createdAt: tick, updatedAt: tick };
    storageMocks.loadTasks.mockResolvedValueOnce([saved]).mockResolvedValue([{ ...saved, completedAt: tick, trackCompletion: false }]);
    const writes: Task[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_url, options) => {
      if (options?.body) {
        const body = JSON.parse(options.body);
        writes.push(...(body.tasks ?? [body]));
      }
      return Response.json([]);
    }));
    renderWithProviders(<App />, route);
    fireEvent.change(await screen.findByLabelText("Import ICS file"), { target: { files: [new File(["BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:x\r\nDTSTART:20260420T090000\r\nSUMMARY:Imported\r\nEND:VEVENT\r\nEND:VCALENDAR"], "x.ics")] } });
    fireEvent.click(await screen.findByRole("button", { name: "Import" }));
    await waitFor(() => expect(writes[0]).toMatchObject({ title: "Imported", trackCompletion: false, completedAt: tick }));
  });

  it.each(["/day", "/settings/tasks"])("reimports calendar tasks from %s and reloads the saved decisions and ticks", async route => {
    setupBaseAuth();
    const actual = await vi.importActual<typeof import("../src/app/storage")>("../src/app/storage");
    storageMocks.loadTasks.mockImplementation(actual.loadTasks);
    storageMocks.loadSession.mockResolvedValue({ username: "tom", role: "USER" });
    storageMocks.loadReminders.mockResolvedValue([]);
    const day = "2026-04-20";
    const tick = day + "T12:00:00Z";
    const events = ["once", "lecture", "undecided", "new"];
    const calendar = ["BEGIN:VCALENDAR", ...events.flatMap(uid => [
      "BEGIN:VEVENT", "UID:" + uid, "DTSTART:20260420T090000", "SUMMARY:Imported " + uid,
      ...(uid === "once" ? [] : ["RRULE:FREQ=DAILY"]), "END:VEVENT",
    ]), "END:VCALENDAR"].join("\r\n");
    const server = new Map<string, Task>();
    for (const name of events.slice(0, 3)) {
      const task: Task = { id: "ics-" + name, title: name, createdAt: day, updatedAt: day, beginDate: day,
        type: name === "once" ? "ONCE" : "RECURRING" };
      if (name === "once") Object.assign(task, { date: day, completedAt: tick });
      else task.recurrence = { frequency: "DAILY" };
      server.set(task.id, task);
    }
    const written: Task[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, options?: RequestInit) => {
      if (!url.startsWith("/api/tasks")) return Response.json([]);
      if (options?.body) {
        const payload = JSON.parse(String(options.body));
        for (const task of (payload.tasks ?? [payload]) as Task[]) {
          written.push(task);
          server.set(task.id, { ...server.get(task.id), ...task });
        }
      }
      return Response.json([...server.values()]);
    }));
    const view = renderWithProviders(<App />, route);
    const input = await screen.findByLabelText("Import ICS file");
    await waitFor(() => expect(loadCachedTasks()).toHaveLength(3));
    expect(written).toEqual([]);
    let finish!: (text: string) => void;
    const file = new File([""], "plan.ics", { type: "text/calendar" });
    Object.defineProperty(file, "text", { value: () => new Promise<string>(resolve => { finish = resolve; }) });
    fireEvent.change(input, { target: { files: [file] } });
    Object.assign(server.get("ics-lecture")!, { trackCompletion: true,
      occurrenceOverrides: { [day]: { description: "Personal note", completedAt: tick } } });
    fireEvent(window, new Event("online"));
    await waitFor(() => expect(loadCachedTasks().find(task => task.id === "ics-lecture")?.trackCompletion).toBe(true));
    await act(async () => finish(calendar));
    fireEvent.click(await screen.findByRole("button", { name: "Import" }));
    await waitFor(() => expect(written).toHaveLength(4));
    expect(written.find(task => task.id === "ics-undecided")).not.toHaveProperty("trackCompletion");
    expect(written.find(task => task.id === "ics-new")?.trackCompletion).toBe(false);
    expect(written.find(task => task.id === "ics-once")?.completedAt).toBe(tick);
    expect(written.find(task => task.id === "ics-lecture")).toMatchObject({
      trackCompletion: true, occurrenceOverrides: { [day]: { completedAt: tick } },
    });
    view.unmount();
    await actual.loadTasks();
    expect(loadCachedTasks().find(task => task.id === "ics-lecture")?.occurrenceOverrides?.[day]?.completedAt).toBe(tick);
  });

  it("queues a new calendar parent with its assignment on Day and replays both after reconnect", async () => {
    setupBaseAuth();
    saveCachedTasks([], true);
    const actual = await vi.importActual<typeof import("../src/app/storage")>("../src/app/storage");
    storageMocks.loadTasks.mockImplementation(actual.loadTasks);
    storageMocks.loadSession.mockResolvedValue({ username: "tom", role: "USER" });
    storageMocks.loadReminders.mockResolvedValue([]);
    let online = false;
    const saved: Task[] = [];
    vi.spyOn(navigator, "onLine", "get").mockImplementation(() => online);
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      if (!online) throw new TypeError("offline");
      if (url.endsWith("/tasks") && init?.method === "POST") saved.push(JSON.parse(String(init.body)));
      return Response.json(saved);
    }));
    renderWithProviders(<App />, "/day");
    const file = new File([["BEGIN:VCALENDAR", "BEGIN:VEVENT", "UID:exam", "SUMMARY:Exam",
      "DTSTART;VALUE=DATE:20261230", "END:VEVENT", "END:VCALENDAR"].join("\r\n")], "course.ics");
    fireEvent.change(await screen.findByLabelText("Import ICS file"), { target: { files: [file] } });
    fireEvent.click(await screen.findByRole("radio", { name: "A new one" }));
    fireEvent.change(screen.getByLabelText("Name of the new item"), { target: { value: "Course" } });
    fireEvent.click(screen.getByRole("button", { name: "Import" }));
    const queue = "tasktide_tasks_sync_queue_v1:tom";
    await waitFor(() => expect(JSON.parse(localStorage.getItem(queue) ?? "[]")).toHaveLength(2));
    const cached = loadCachedTasks();
    expect(cached[1].parentId).toBe(cached[0].id);
    expect(saved).toHaveLength(0);
    online = true;
    fireEvent(window, new Event("online"));
    await waitFor(() => expect(localStorage.getItem(queue)).toBeNull());
    expect(saved.map(item => [item.id, item.parentId])).toEqual(cached.map(item => [item.id, item.parentId]));
  });

  it("replays Plan capture, move, tick, clear and skip after reconnect and persists skip Undo", async () => {
    setupBaseAuth();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-05-04T12:00"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    const actual = await vi.importActual<typeof import("../src/app/storage")>("../src/app/storage");
    storageMocks.loadTasks.mockImplementation(actual.loadTasks);
    storageMocks.loadSession.mockResolvedValue({ username: "tom", role: "USER" });
    storageMocks.loadReminders.mockResolvedValue([]);
    const day = "2026-05-04";
    const server = new Map<string, Task>();
    for (const id of ["move", "tick", "old", "series"]) server.set(id, {
      id, title: id, date: id === "old" ? "2026-04-03" : day, description: "- [ ] Read", type: "ONCE",
      createdAt: "2026-01-01", updatedAt: "2026-01-01",
    });
    Object.assign(server.get("series")!, { trackCompletion: true, type: "RECURRING", beginDate: day, recurrence: { frequency: "DAILY" } });
    let online = true;
    vi.stubGlobal("fetch", vi.fn(async (url: string, options?: RequestInit) => {
      if (!online) throw new TypeError("offline");
      if (!url.startsWith("/api/tasks")) return Response.json([]);
      if (options?.method === "DELETE") server.delete(url.split("?")[0].split("/").pop()!);
      if (options?.method === "PUT" || options?.method === "POST") {
        const task: Task = JSON.parse(String(options.body));
        server.set(task.id, { ...server.get(task.id), ...task });
      }
      return Response.json([...server.values()]);
    }));
    renderWithProviders(<App />, "/");
    const button = (name: string) => screen.getByRole("button", { name });
    fireEvent.click(await screen.findByRole("button", { name: "Details for move" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Read" }));
    await waitFor(() => expect(server.get("move")?.description).toBe(""));
    online = false;
    fireEvent.click(screen.getByRole("checkbox", { name: "tick" }));
    fireEvent.click(button("Move to"));
    fireEvent.click(screen.getByRole("menuitem", { name: "Tomorrow" }));
    const input = screen.getByRole("textbox", { name: "Quick capture" });
    fireEvent.change(input, { target: { value: "Captured offline" } });
    fireEvent.keyDown(input, { key: "Enter" });
    fireEvent.click(button("Old unfinished (1)"));
    fireEvent.click(button("Clear all"));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Delete" }));
    fireEvent.click(button("Details for series"));
    fireEvent.click(button("Skip this one"));
    const queueKey = "tasktide_tasks_sync_queue_v1:tom";
    await waitFor(() => expect(JSON.parse(localStorage.getItem(queueKey) ?? "[]")).toHaveLength(5));
    online = true;
    fireEvent(window, new Event("online"));
    await waitFor(() => expect(localStorage.getItem(queueKey)).toBeNull());
    expect(server.get("tick")?.completedAt).toBeTruthy();
    expect(server.get("move")).toMatchObject({ description: "", date: "2026-05-05" });
    expect(server.get("series")?.occurrenceOverrides?.[day]?.deleted).toBe(true);
    expect(server.has("old")).toBe(false);
    expect([...server.values()].find(task => task.title === "Captured offline")).toMatchObject({ date: null, horizon: "NEXT" });
    online = false;
    fireEvent.click(button("Undo"));
    await waitFor(() => expect(localStorage.getItem(queueKey)).toContain("series"));
    online = true;
    fireEvent(window, new Event("online"));
    await waitFor(() => expect(localStorage.getItem(queueKey)).toBeNull());
    expect(server.get("series")?.occurrenceOverrides).toEqual({});
    expect((await actual.loadTasks()).find(task => task.id === "series")?.occurrenceOverrides).toEqual({});
  });

  it("waits for a complete list, saves the review offline, and syncs decisions for another browser", async () => {
    setupBaseAuth();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-05-04T12:00"));
    const actual = await vi.importActual<typeof import("../src/app/storage")>("../src/app/storage");
    storageMocks.loadTasks.mockImplementation(actual.loadTasks);
    storageMocks.loadSession.mockResolvedValue({ username: "tom", role: "USER" });
    storageMocks.loadReminders.mockResolvedValue([]);
    let server: Task = { id: "weekly", title: "Lesson", type: "RECURRING", beginDate: "2026-01-01",
      recurrence: { frequency: "WEEKLY" }, createdAt: "2026-01-01", updatedAt: "2026-01-01" };
    let online = false;
    vi.spyOn(navigator, "onLine", "get").mockImplementation(() => online);
    let readsFail = true;
    vi.stubGlobal("fetch", vi.fn(async (url: string, options?: RequestInit) => {
      if (!online || (readsFail && url.endsWith("/tasks"))) throw new TypeError("offline");
      if (options?.method === "PUT") server = { ...server, ...JSON.parse(String(options.body)) };
      return Response.json(url.endsWith("/tasks") ? [server] : []);
    }));
    saveCachedTasks([server], false);
    const partial = renderWithProviders(<App />);
    await screen.findByRole("heading", { name: "Plan" });
    expect(screen.queryByRole("switch")).toBeNull();
    partial.unmount();
    saveCachedTasks([server]);
    const complete = renderWithProviders(<App />);
    await screen.findByRole("heading", { name: "Plan" });
    expect(screen.queryByRole("switch")).toBeNull();
    fireEvent.click(screen.getAllByRole("link", { name: "Settings" })[0]);
    fireEvent.click(await screen.findByRole("link", { name: /^Tasks/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Review repeating tasks" }));
    expect(await screen.findByRole("dialog", { name: "Which repeating tasks do you need to tick off?" })).toBeVisible();
    expect(screen.getByRole("switch", { name: "I need to tick this off: Lesson" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Not now" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    fireEvent.click(screen.getAllByRole("link", { name: "Plan" })[0]);
    await screen.findByRole("heading", { name: "Plan" });
    online = true;
    await act(async () => { fireEvent(window, new Event("online")); });
    expect(screen.queryByRole("switch")).toBeNull();
    readsFail = false;
    server = { ...server, title: "New lesson", occurrenceOverrides: { "2026-04-27": { completedAt: "2026-04-27T12:00:00Z" } } };
    fireEvent(window, new Event("focus"));
    await screen.findByRole("switch", { name: /New lesson/ });
    online = false;
    fireEvent(window, new Event("offline"));
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    await waitFor(() => expect(localStorage.getItem("tasktide_tasks_sync_queue_v1:tom")).toContain("weekly"));
    expect(loadCachedTasks()[0].trackCompletion).toBe(false);
    complete.unmount();
    const reloaded = renderWithProviders(<App />);
    await screen.findByRole("heading", { name: "Plan" });
    expect(screen.queryByRole("dialog")).toBeNull();
    online = true;
    fireEvent(window, new Event("online"));
    await waitFor(() => expect(server.trackCompletion).toBe(false));
    expect(server.occurrenceOverrides?.["2026-04-27"]?.completedAt).toBe("2026-04-27T12:00:00Z");
    reloaded.unmount();
    localStorage.clear();
    setupBaseAuth();
    renderWithProviders(<App />);
    await screen.findByRole("heading", { name: "Plan" });
    expect(loadCachedTasks()[0].trackCompletion).toBe(false);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it.each(["save", "list", "both"].flatMap(hanging => ["online", "focus"].map(event => [hanging, event])))("sends a waiting reminder while a %s is still failing, on %s", async (hanging, event) => {
    setupBaseAuth();
    localStorage.setItem("release-notes-seen:" + hanging, LATEST_RELEASE_ID);
    setAuth(hanging);
    const actual = await vi.importActual<typeof import("../src/app/storage")>("../src/app/storage");
    storageMocks.loadSession.mockResolvedValue({ username: hanging, role: "USER" });
    storageMocks.loadTasks.mockResolvedValue([]);
    storageMocks.loadReminders.mockImplementation(actual.loadReminders);
    const row = { id: "r", title: "Travel", content: "", emergency: 5, done: false, createdAt: "2026", updatedAt: "2026" };
    let online = true;
    const fail: (() => void)[] = [];
    const stored: { done: boolean }[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
      if (!url.endsWith("/reminders")) return Response.json([]);
      const isSave = init.method === "POST";
      if (!online) {
        if (hanging !== "both" && isSave !== (hanging === "save")) throw new TypeError("offline");
        return new Promise<Response>((_, reject) => { fail.push(() => reject(new TypeError("offline"))); });
      }
      if (isSave) stored.push(JSON.parse(String(init.body)));
      return Response.json(isSave ? {} : [stored.at(-1) ?? row]);
    }));
    renderWithProviders(<App />, "/reminders");
    await screen.findByText("Travel");
    online = false;
    if (hanging === "both") await act(async () => { fireEvent(window, new Event("focus")); });
    fireEvent.click(screen.getByRole("button", { name: "Actions for Travel" }));
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    await waitFor(() => expect(fail).toHaveLength(hanging === "both" ? 2 : 1));
    online = true;
    await act(async () => { fireEvent(window, new Event(event)); });
    for (const reject of fail.reverse()) {
      await act(async () => reject());
      await act(async () => {});
    }
    await waitFor(() => expect(stored.map(item => item.done)).toEqual([true]));
    expect(screen.queryByText("Travel")).toBeNull();
  });

  it("opens Reminders offline, saves the latest state and sends it on focus and reconnect", async () => {
    setupBaseAuth();
    const actual = await vi.importActual<typeof import("../src/app/storage")>("../src/app/storage");
    storageMocks.loadSession.mockImplementation(actual.loadSession);
    storageMocks.loadTasks.mockImplementation(actual.loadTasks);
    storageMocks.loadReminders.mockImplementation(actual.loadReminders);
    let online = false;
    const sent: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
      if (!online) throw new TypeError("offline");
      if (url.endsWith("/reminders")) {
        if (init.method === "POST") sent.push(String(init.body));
        return Response.json(init.method === "POST" ? {} : sent.slice(-1).map(item => JSON.parse(item)));
      }
      return Response.json([]);
    }));
    const app = renderWithProviders(<App />, "/reminders");
    fireEvent.click(await screen.findByRole("button", { name: "Add" }));
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Travel" } });
    fireEvent.change(screen.getByLabelText("Notes (Optional)"), { target: { value: "- [ ] ID" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    fireEvent.click(await screen.findByRole("checkbox", { name: "ID" }));
    fireEvent.doubleClick(screen.getByText("Travel"));
    const field = screen.getByRole("textbox", { name: "Note" });
    fireEvent.change(field, { target: { value: "Packed" } });
    act(() => field.blur());
    await waitFor(() => expect(actual.loadCachedReminders()[0]?.content).toBe("Packed"));
    app.unmount();
    renderWithProviders(<App />, "/reminders");
    expect(await screen.findByText("Packed")).toBeVisible();
    online = true;
    await act(async () => { fireEvent(window, new Event("focus")); });
    await waitFor(() => expect(sent.map(item => JSON.parse(item).content)).toEqual(["Packed"]));
    online = false;
    fireEvent.click(screen.getByRole("button", { name: "Actions for Travel" }));
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Done" })); });
    expect(actual.loadCachedReminders()[0].done).toBe(true);
    online = true;
    await act(async () => { fireEvent(window, new Event("online")); });
    await waitFor(() => expect(sent.map(item => JSON.parse(item).done)).toEqual([false, true]));
  });

  it("opens Plan directly with cached undated tasks when all requests fail", async () => {
    setupBaseAuth();
    saveCachedTasks([{ id: "book", title: "Cached book", type: "ONCE", date: null, createdAt: "2026-05-03", updatedAt: "2026-05-03" }]);
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("offline")));
    const actual = await vi.importActual<typeof import("../src/app/storage")>("../src/app/storage");
    storageMocks.loadSession.mockImplementation(actual.loadSession);
    storageMocks.loadTasks.mockImplementation(actual.loadTasks);
    storageMocks.loadReminders.mockImplementation(actual.loadReminders);
    renderWithProviders(<App />, "/");
    expect(await screen.findByRole("checkbox", { name: "Cached book" })).toBeEnabled();
    expect(screen.getByText("Cached book")).toBeVisible();
  });

  // Cycle 2: app renders when navigator.onLine is false
  it("renders the today page using cached tasks when the browser is offline", async () => {
    setupBaseAuth();
    saveCachedTasks([
      {
        id: "cached-1",
        title: "Offline cached task",
        type: "ONCE",
        beginDate: "2026-05-03",
        date: "2026-05-03",
        recurrence: { frequency: "NONE" },
        completedAt: null,
        createdAt: "2026-05-03T08:00:00.000Z",
        updatedAt: "2026-05-03T08:00:00.000Z",
      },
    ]);

    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("offline")));
    vi.stubGlobal("navigator", { ...navigator, onLine: false });
    const actual = await vi.importActual<typeof import("../src/app/storage")>("../src/app/storage");
    storageMocks.loadSession.mockImplementation(actual.loadSession);
    storageMocks.loadTasks.mockImplementation(actual.loadTasks);
    storageMocks.loadReminders.mockImplementation(actual.loadReminders);

    renderWithProviders(<App />, "/day?date=2026-05-03");
    expect(await screen.findByText("Offline cached task")).toBeVisible();
    expect(screen.getAllByRole("link", { name: "Plan" }).length).toBeGreaterThan(0);
    fireEvent.click(screen.getAllByRole("button", { name: "Add Task" })[0]);
    fireEvent.change(screen.getByLabelText("Task name"), { target: { value: "Another offline task" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Another offline task")).toBeVisible();
    expect(loadCachedTasks().map(task => task.title).sort()).toEqual(["Another offline task", "Offline cached task"]);
    const added = screen.getByText("Another offline task");
    const card = added.closest<HTMLElement>(".MuiCard-root")!;
    const done = await within(card).findByRole("checkbox", { name: "Another offline task" });
    fireEvent.click(done);
    await waitFor(() => expect(loadCachedTasks().find(task => task.title === "Another offline task")?.completedAt).toBeTruthy());
    const old = loadCachedTasks().find(task => task.id === "cached-1")!;
    const server = [old];
    vi.stubGlobal("fetch", vi.fn(async (_url: string, options?: RequestInit) => {
      if (options?.method === "POST") server.push(JSON.parse(String(options.body)));
      return Response.json(server);
    }));
    fireEvent(window, new Event("online"));
    await waitFor(() => expect(localStorage.getItem("tasktide_tasks_sync_queue_v1:tom")).toBeNull());
    expect(server).toMatchObject([{ id: old.id }, { title: "Another offline task", completedAt: expect.any(String) }]);
  });

  it("restores a refused edit and saves both valid edits during a slow reconnect", async () => {
    setupBaseAuth();
    vi.spyOn(console, "error").mockImplementation(() => {});
    const actual = await vi.importActual<typeof import("../src/app/storage")>("../src/app/storage");
    storageMocks.loadSession.mockImplementation(actual.loadSession);
    storageMocks.loadTasks.mockImplementation(actual.loadTasks);
    storageMocks.loadReminders.mockImplementation(actual.loadReminders);
    const server: Task[] = ["first", "second", "third"].map(id => ({
      id, title: "Task " + id, description: "- [ ] " + id, type: "ONCE", date: "2026-05-03",
      createdAt: "2026-05-01", updatedAt: "2026-05-01",
    }));
    saveCachedTasks(server);
    let online = false;
    let finishSecond!: () => void;
    vi.stubGlobal("fetch", vi.fn(async (url: string, options?: RequestInit) => {
      if (!online) throw new TypeError("offline");
      if (url === "/api/tasks") return Response.json(server);
      if (options?.method !== "PUT") return Response.json([]);
      const task: Task = JSON.parse(String(options.body));
      if (task.id === "first") return Response.json({ error: "Invalid task" }, { status: 400 });
      if (task.id === "second") await new Promise<void>(resolve => { finishSecond = resolve; });
      Object.assign(server.find(row => row.id === task.id)!, task);
      return new Response();
    }));
    renderWithProviders(<App />, "/day?date=2026-05-03");
    fireEvent.click(await screen.findByRole("button", { name: "Details for Task first" }));
    fireEvent.click(await screen.findByRole("checkbox", { name: "first" }));
    fireEvent.click(screen.getByRole("button", { name: "Details for Task second" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "second" }));
    const queueKey = "tasktide_tasks_sync_queue_v1:tom";
    await waitFor(() => expect(JSON.parse(localStorage.getItem(queueKey) ?? "[]")).toHaveLength(2));
    online = true;
    fireEvent(window, new Event("online"));
    await waitFor(() => expect(finishSecond).toBeDefined());
    fireEvent.click(screen.getByRole("button", { name: "Details for Task third" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "third" }));
    await act(async () => finishSecond());
    await waitFor(() => expect(server[2].description).toBe(""));
    expect(await screen.findAllByText("Some task changes could not be saved.")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Details for Task first" }));
    expect(screen.getByRole("checkbox", { name: "first" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Details for Task second" }));
    expect(screen.queryByRole("checkbox", { name: "second" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Details for Task third" }));
    expect(screen.queryByRole("checkbox", { name: "third" })).toBeNull();
    expect(server.map(row => row.description)).toEqual(["- [ ] first", "", ""]);
    expect(localStorage.getItem(queueKey)).toBeNull();
  });

  it("shows the newer server task when editing again starts the queued sync", async () => {
    setupBaseAuth();
    vi.spyOn(console, "error").mockImplementation(() => {});
    const actual = await vi.importActual<typeof import("../src/app/storage")>("../src/app/storage");
    storageMocks.loadTasks.mockImplementation(actual.loadTasks);
    storageMocks.loadSession.mockResolvedValue({ username: "tom", role: "USER" });
    storageMocks.loadReminders.mockResolvedValue([]);
    const task: Task = { id: "task", title: "Cached title", description: "- [ ] One\n- [ ] Two",
      type: "ONCE", date: "2026-05-03", createdAt: "2026-05-01", updatedAt: "2026-05-01" };
    saveCachedTasks([task]);
    let online = false;
    vi.stubGlobal("fetch", vi.fn(async () => {
      if (!online) throw new TypeError("offline");
      return Response.json([{ ...task, title: "Remote title", updatedAt: "2100-01-01" }]);
    }));
    renderWithProviders(<App />, "/day?date=2026-05-03");
    fireEvent.click(await screen.findByRole("button", { name: "Details for Cached title" }));
    fireEvent.click(await screen.findByRole("checkbox", { name: "One" }));
    await waitFor(() => expect(localStorage.getItem("tasktide_tasks_sync_queue_v1:tom")).toContain(task.id));
    online = true;
    fireEvent.click(screen.getByRole("checkbox", { name: "Two" }));
    expect(await screen.findByText("Remote title")).toBeVisible();
    expect(screen.queryByText("Some task changes could not be saved.")).toBeNull();
  });

  // Cycle 1: network TypeError must not clear auth (i.e. not trigger logout)
  it("a network TypeError from a task fetch does not clear the saved session", async () => {
    setAuth("tom", "USER");

    storageMocks.loadSession.mockResolvedValue({ username: "tom", role: "USER" });
    storageMocks.loadTasks.mockRejectedValue(new TypeError("Failed to fetch"));
    storageMocks.loadReminders.mockResolvedValue([]);

    setupBaseAuth();
    saveCachedTasks([]);

    await act(async () => {
      renderWithProviders(<App />);
    });

    await waitFor(() => {
      expect(screen.getAllByRole("link", { name: "Plan" }).length).toBeGreaterThan(0);
    });

    expect(localStorage.getItem("tasktide_username")).toBe("tom");
  });
});
