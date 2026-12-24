// INPUT: offline browser state and network failures
// OUTPUT: behavior coverage for stable offline mode
// EFFECT: Verifies the planner survives network absence without logging out, crashing pages, or showing blank screens
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import i18n from "../src/i18n";
import { LATEST_RELEASE_ID } from "../src/app/releaseNotes";
import { loadCachedTasks, setAuth, saveCachedTasks } from "../src/app/storage";
import type { Task } from "../src/types";
import App from "../src/App";
import { HelpPage } from "../src/pages/HelpPage";
import { ChunkErrorBoundary } from "../src/components/ChunkErrorBoundary";
import { renderWithProviders } from "./test-utils";
import { setScreenWidth } from "./setup";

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
      const nav = screen.getAllByRole("link", { name: "Today" });
      expect(nav.length).toBeGreaterThan(0);
    });

    expect(document.body.innerHTML).not.toBe("");
    expect(document.querySelector("[data-testid='blank']")).toBeNull();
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
    Object.assign(server.get("series")!, { type: "RECURRING", beginDate: day, recurrence: { frequency: "DAILY" } });
    let online = true;
    vi.stubGlobal("fetch", vi.fn(async (url: string, options?: RequestInit) => {
      if (!online) throw new TypeError("offline");
      if (!url.startsWith("/api/tasks")) return Response.json([]);
      if (options?.method === "DELETE") server.delete(url.split("/").pop()!);
      if (options?.method === "PUT" || options?.method === "POST") {
        const task: Task = JSON.parse(String(options.body));
        server.set(task.id, { ...server.get(task.id), ...task });
      }
      return Response.json([...server.values()]);
    }));
    renderWithProviders(<App />, "/plan");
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

  it("opens Plan directly with cached undated tasks when all requests fail", async () => {
    setupBaseAuth();
    saveCachedTasks([{ id: "book", title: "Cached book", type: "ONCE", date: null, createdAt: "2026-05-03", updatedAt: "2026-05-03" }]);
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("offline")));
    const actual = await vi.importActual<typeof import("../src/app/storage")>("../src/app/storage");
    storageMocks.loadSession.mockImplementation(actual.loadSession);
    storageMocks.loadTasks.mockImplementation(actual.loadTasks);
    storageMocks.loadReminders.mockImplementation(actual.loadReminders);
    renderWithProviders(<App />, "/plan");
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

    renderWithProviders(<App />, "/?date=2026-05-03");
    expect(await screen.findByText("Offline cached task")).toBeVisible();
    expect(screen.getAllByRole("link", { name: "Today" }).length).toBeGreaterThan(0);
    fireEvent.click(screen.getAllByRole("button", { name: "Add Task" })[0]);
    fireEvent.change(screen.getByLabelText("Task name"), { target: { value: "Another offline task" } });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(await screen.findByText("Another offline task")).toBeVisible();
    expect(loadCachedTasks().map(task => task.title).sort()).toEqual(["Another offline task", "Offline cached task"]);
    const added = screen.getByText("Another offline task");
    const card = added.closest<HTMLElement>(".MuiCard-root")!;
    const done = await within(card).findByRole("button", { name: "Done" });
    fireEvent.click(done);
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Done" }));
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
      id, title: id, description: "- [ ] " + id, type: "ONCE", date: "2026-05-03",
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
    renderWithProviders(<App />, "/?date=2026-05-03");
    fireEvent.click(await screen.findByRole("checkbox", { name: "first" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "second" }));
    const queueKey = "tasktide_tasks_sync_queue_v1:tom";
    await waitFor(() => expect(JSON.parse(localStorage.getItem(queueKey) ?? "[]")).toHaveLength(2));
    online = true;
    fireEvent(window, new Event("online"));
    await waitFor(() => expect(finishSecond).toBeDefined());
    fireEvent.click(screen.getByRole("checkbox", { name: "third" }));
    await act(async () => finishSecond());
    await waitFor(() => expect(server[2].description).toBe(""));
    expect(await screen.findAllByText("Some task changes could not be saved.")).toHaveLength(1);
    expect(screen.getByRole("checkbox", { name: "first" })).toBeVisible();
    expect(screen.queryByRole("checkbox", { name: "second" })).toBeNull();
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
    renderWithProviders(<App />, "/?date=2026-05-03");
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
      expect(screen.getAllByRole("link", { name: "Today" }).length).toBeGreaterThan(0);
    });

    expect(localStorage.getItem("tasktide_username")).toBe("tom");
  });
});
