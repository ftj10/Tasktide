// INPUT: mocked browser storage and network failures
// OUTPUT: behavior coverage for offline task persistence
// EFFECT: Verifies cached tasks and queued writes keep the planner usable without API access
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { limitStorage } from "./limitedStorage";
import type { Task } from "../src/types";
import {
  clearAuth,
  createTask,
  deleteTask,
  enqueueTaskChanges,
  flushPendingTaskSync,
  getUndoneDeletions,
  loadCachedTasks,
  loadSession,
  hasSavedTaskList,
  isTaskCachePartial,
  loadTasks,
  onAccountChangedElsewhere,
  signOut,
  rolloverIfNeeded,
  saveCachedTasks,
  setAuth,
  updateTask,
} from "../src/app/storage";

function buildTask(overrides: Partial<Task> = {}): Task {
  const now = "2026-04-30T12:00:00.000Z";
  return {
    id: "offline-task-1",
    title: "Offline task",
    type: "ONCE",
    beginDate: "2026-04-30",
    date: "2026-04-30",
    recurrence: { frequency: "NONE" },
    completedAt: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

describe("offline storage behavior", () => {
  beforeEach(() => {
    clearAuth();
    localStorage.clear();
    setAuth("tom");
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => { vi.restoreAllMocks(); });

  const queueKey = "tasktide_tasks_sync_queue_v1:tom";
  const cacheKey = "tasktide_tasks_cache_v1:tom";
  const marker = "tasktide_tasks_cache_partial_v1:tom";

  it("retries a refused queue normalization on the next send", async () => {
    const queue = JSON.stringify([{ type: "create", task: { id: "tiny", type: "ONCE", title: "Tiny" } }]);
    localStorage.setItem(queueKey, queue);
    localStorage.setItem("filler", "x".repeat(2000));
    const fetcher = vi.fn(async () => Response.json([]));
    vi.stubGlobal("fetch", fetcher);
    const write = limitStorage(0);
    await flushPendingTaskSync();
    expect(fetcher).not.toHaveBeenCalled();
    expect(localStorage.getItem(queueKey)).toBe(queue);
    expect(write.mock.calls.filter(([key]) => key === queueKey)).toHaveLength(2);
    localStorage.removeItem("filler");
    await flushPendingTaskSync();
    expect(fetcher).toHaveBeenCalledWith("/api/tasks", expect.objectContaining({ method: "POST" }));
    expect(localStorage.getItem(queueKey)).toBeNull();
  });

  it("ends a send when even the smaller queue is refused after a request", async () => {
    const tasks = [buildTask({ id: "one" }), buildTask({ id: "two" })];
    expect(enqueueTaskChanges(tasks, [], [])).toBe(true);
    saveCachedTasks(tasks, false);
    const original = localStorage.getItem(queueKey);
    const sent: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_url, init) => {
      if (init.body) sent.push(JSON.parse(init.body).id);
      return Response.json([]);
    }));
    const setItem = Storage.prototype.setItem;
    let refused = 0;
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (this: Storage, key, value) {
      if (key === queueKey && JSON.parse(value).length === 1 && refused < 2) {
        refused++;
        throw new DOMException("Full", "QuotaExceededError");
      }
      setItem.call(this, key, value);
    });
    await flushPendingTaskSync();
    expect(refused).toBe(2);
    expect(sent).toEqual(["one"]);
    expect(localStorage.getItem(queueKey)).toBe(original);
    expect(localStorage.getItem(cacheKey)).toBeNull();
    expect(localStorage.getItem(marker)).toBeNull();
    await flushPendingTaskSync();
    expect(sent).toEqual(["one", "one", "two"]);
    expect(localStorage.getItem(queueKey)).toBeNull();
  });

  it("returns a good load without acknowledging warnings when the copy is refused", async () => {
    saveCachedTasks([buildTask()], false);
    const task = buildTask({ title: "New", description: "x".repeat(5000), cleanupAfter: "2027-03-01" });
    const fetcher = vi.fn(async () => Response.json([{ ...task, cleanupToken: "receipt" }]));
    vi.stubGlobal("fetch", fetcher);
    const fallback = vi.fn();
    limitStorage(0);
    expect(await loadTasks(undefined, undefined, fallback)).toMatchObject([{ title: "New" }]);
    expect(fallback).not.toHaveBeenCalled();
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem(cacheKey)).toBeNull();
    expect(localStorage.getItem(marker)).toBeNull();
  });

  it("sends account changes while a legacy claim cannot fit and retries the claim next time", async () => {
    const older = buildTask({ description: "x".repeat(1000) });
    const cache = JSON.stringify([older], null, 2);
    const queue = JSON.stringify([{ type: "create", task: older }], null, 2);
    localStorage.setItem("tasktide_tasks_cache_v1", cache);
    localStorage.setItem("tasktide_tasks_sync_queue_v1", queue);
    localStorage.setItem("filler", "x".repeat(2000));
    const edit = buildTask({ id: "current" });
    expect(enqueueTaskChanges([], [edit], [])).toBe(true);
    const sent: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_url, options) => {
      if (!options.method) return Response.json([older]);
      sent.push(JSON.parse(options.body).id);
      return Response.json({});
    }));
    limitStorage(0);
    await flushPendingTaskSync();
    expect(sent).toEqual([edit.id]);
    expect(localStorage.getItem(queueKey)).toBeNull();
    expect(localStorage.getItem("tasktide_tasks_cache_v1")).toBe(cache);
    expect(localStorage.getItem("tasktide_tasks_sync_queue_v1")).toBe(queue);

    localStorage.removeItem("filler");
    await flushPendingTaskSync();
    expect(sent).toEqual([edit.id, older.id]);
    expect(localStorage.getItem("tasktide_tasks_cache_v1")).toBeNull();
    expect(localStorage.getItem("tasktide_tasks_sync_queue_v1")).toBeNull();
    expect(localStorage.getItem(queueKey)).toBeNull();
  });

  it.each([
    ["create", "delete", ["POST T", "DELETE T"]],
    ["create", "update", ["POST T"]],
    ["delete", "update", ["PUT T"]],
    ["create", "update during send", ["POST T"]],
  ] as const)("holds a %s followed by an account %s when the legacy claim cannot fit", async (older, change, writes) => {
    const known = buildTask({ id: "known", description: "x".repeat(600) });
    const task = buildTask({ id: "T" });
    const edited = { ...task, title: "Edited", updatedAt: "2026-05-01T00:00:00.000Z" };
    const cache = JSON.stringify([known, task], null, 2);
    const queue = JSON.stringify([older === "create" ? { type: older, task } : { type: older, taskId: task.id }], null, 2);
    localStorage.setItem("tasktide_tasks_cache_v1", cache);
    localStorage.setItem("tasktide_tasks_sync_queue_v1", queue);
    localStorage.setItem("filler", "x".repeat(2000));
    expect(enqueueTaskChanges([], [known], [])).toBe(true);
    const first = change === "update during send" ? { ...edited, title: "Before" } : edited;
    expect(change === "delete" ? enqueueTaskChanges([], [], [task.id]) : enqueueTaskChanges([], [first], [])).toBe(true);
    const waiting = JSON.parse(localStorage.getItem(queueKey)!)[1];
    if (change === "update during send") waiting.task.title = edited.title;
    const server = new Map([[known.id, known]]);
    if (older === "delete") server.set(task.id, task);
    const sent: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, options: RequestInit = {}) => {
      if (!options.method) return Response.json([...server.values()]);
      const body = options.body && JSON.parse(String(options.body));
      const id = options.method === "POST" ? body.id : url.split("?")[0].split("/").pop()!;
      sent.push(options.method + " " + id);
      if (id === known.id && change === "update during send") enqueueTaskChanges([], [edited], []);
      if (options.method !== "POST" && !server.has(id)) return Response.json({ error: "Task not found" }, { status: 404 });
      if (options.method === "DELETE") server.delete(id);
      else server.set(id, body);
      return new Response();
    }));
    limitStorage(0);
    const refused = await flushPendingTaskSync();
    expect(sent).toEqual(["PUT known"]);
    expect(refused).toBe(0);
    expect(JSON.parse(localStorage.getItem(queueKey)!)).toEqual([waiting]);
    expect(localStorage.getItem("tasktide_tasks_cache_v1")).toBe(cache);
    expect(localStorage.getItem("tasktide_tasks_sync_queue_v1")).toBe(queue);

    localStorage.removeItem("filler");
    await flushPendingTaskSync();
    expect(sent).toEqual(["PUT known", ...writes]);
    expect(server.get(task.id)?.title).toBe(change === "delete" ? undefined : edited.title);
    expect(localStorage.getItem("tasktide_missing_edits_v1:tom")).toBeNull();
    expect(localStorage.getItem(queueKey)).toBeNull();
    expect(localStorage.getItem("tasktide_tasks_cache_v1")).toBeNull();
    expect(localStorage.getItem("tasktide_tasks_sync_queue_v1")).toBeNull();
  });

  it.each([true, false])("finishes checking legacy changes only after storing what belongs here, own=%s", async own => {
    const task = buildTask();
    const oldQueue = JSON.stringify([{ type: "create", task }]);
    localStorage.setItem("tasktide_tasks_cache_v1", JSON.stringify([task]));
    localStorage.setItem("tasktide_tasks_sync_queue_v1", oldQueue);
    localStorage.setItem("filler", "x".repeat(2000));
    const requests: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_url, options) => {
      requests.push(options.method ?? "GET");
      return Response.json(own ? [task] : []);
    }));
    limitStorage(0);
    await flushPendingTaskSync();
    expect(requests).toEqual(["GET"]);
    expect(localStorage.getItem("tasktide_tasks_sync_queue_v1")).toBe(oldQueue);
    localStorage.removeItem("filler");
    await flushPendingTaskSync();
    expect(requests).toEqual(own ? ["GET", "GET", "GET", "POST"] : ["GET"]);
    expect(localStorage.getItem("tasktide_tasks_sync_queue_v1")).toBe(own ? null : oldQueue);
    expect(localStorage.getItem(queueKey)).toBeNull();
  });

  it.each([false, true])("continues past a missing update when full, room from copy=%s", async fits => {
    const first = buildTask({ title: "Keep this edit" });
    const second = buildTask({ id: "later" });
    expect(enqueueTaskChanges([], [first, second], [])).toBe(true);
    if (fits) saveCachedTasks([buildTask({ description: "x".repeat(5000) })], false);
    const sent: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url, options) => {
      if (!options.method) return Response.json([]);
      sent.push(url);
      return url.endsWith(first.id) ? Response.json({ error: "Task not found" }, { status: 404 }) : Response.json({});
    }));
    limitStorage(0);
    expect(await flushPendingTaskSync()).toBe(fits ? 1 : 0);
    expect(sent).toEqual(["/api/tasks/" + first.id, "/api/tasks/later"]);
    expect(JSON.parse(localStorage.getItem(queueKey) ?? "[]")).toMatchObject(fits ? [] : [{ type: "update", task: first }]);
    expect(JSON.parse(localStorage.getItem("tasktide_missing_edits_v1:tom") ?? "[]")).toMatchObject(fits ? [{ title: first.title }] : []);
    expect(localStorage.getItem(cacheKey)).toBeNull();
    expect(localStorage.getItem(marker)).toBeNull();
  });

  it.each([0, 30])("starts with %i characters free during legacy migration", async room => {
    const legacy = JSON.stringify([buildTask()]);
    localStorage.setItem("tasktide_tasks_cache_v1", legacy);
    const fetcher = vi.fn(async () => Response.json({ username: "tom", role: "USER" }));
    vi.stubGlobal("fetch", fetcher);
    limitStorage(room);
    expect(await loadSession()).toEqual({ username: "tom", role: "USER" });
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem("tasktide_tasks_cache_v1")).toBe(legacy);
    expect(localStorage.getItem(cacheKey)).toBeNull();
  });

  it("keeps the loaded list when the week marker does not fit", () => {
    const tasks = [buildTask()];
    limitStorage(0);
    expect(rolloverIfNeeded(tasks)).toBe(tasks);
    expect(localStorage.getItem("tasktide_lastWeekStart_v1")).toBeNull();
  });

  it("leaves no freshness or Undo marks for a refused action", async () => {
    const edit = buildTask({ id: "never-edited" });
    const deleted = buildTask({ id: "never-deleted" });
    const created = buildTask({ id: "never-created" });
    const tasks = [created, edit, deleted];
    const newer = tasks.map(task => ({ ...task, title: "Server", updatedAt: "2099-01-01" }));
    const fetcher = vi.fn(async () => Response.json(newer));
    vi.stubGlobal("fetch", fetcher);
    localStorage.setItem("filler", "x".repeat(5000));
    limitStorage(0);
    expect(enqueueTaskChanges([created], [edit], [deleted.id])).toBe(false);
    expect(getUndoneDeletions(tasks)).toEqual([]);
    expect(localStorage.getItem(queueKey)).toBeNull();
    expect(fetcher).not.toHaveBeenCalled();
    localStorage.removeItem("filler");
    localStorage.setItem(queueKey, JSON.stringify(tasks.map(task => ({ type: "update", task }))));
    expect((await loadTasks()).map(task => task.title)).toEqual(["Server", "Server", "Server"]);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(fetcher).not.toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ method: "PUT" }));
    expect(localStorage.getItem(queueKey)).toBeNull();
  });

  it.each([0, 60])("drops both parts of a refused partial copy with %i characters free", room => {
    saveCachedTasks([buildTask()]);
    limitStorage(room);
    expect(saveCachedTasks([buildTask({ description: "x".repeat(5000) })], false)).toBe(false);
    expect(localStorage.getItem(cacheKey)).toBeNull();
    expect(localStorage.getItem(marker)).toBeNull();
  });

  it.each(["deadline", "once", "series", "single"] as const)("syncs only a reminder edit for %s", async scope => {
    const { areTasksEqual, normalizeTask, saveTaskCollection } = await import("../src/app/tasks");
    const day = "2026-04-30";
    const original = normalizeTask(buildTask({ startTime: "09:00", notifyBefore: 60,
      ...(scope === "deadline" ? { deadline: day, deadlineNotice: 7 } : scope !== "once" && { type: "RECURRING", recurrence: { frequency: "DAILY" } }) }));
    const next = saveTaskCollection([original], { ...original, ...(scope === "deadline" ? { deadlineNotice: 3 } : { notifyBefore: 0 }) }, {
      editingSourceTask: original, scope: scope === "single" ? scope : "series", occurrenceDateYmd: day })[0];
    expect(areTasksEqual(next, original)).toBe(false);
    const expected = scope === "deadline" ? { deadlineNotice: 3 } : scope === "single" ? { notifyBefore: 60, occurrenceOverrides: { [day]: { notifyBefore: 0 } } } : { notifyBefore: 0 };
    expect(next).toMatchObject(expected);
    let online = false;
    const sent: Task[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_url: string, options: RequestInit = {}) => {
      if (!online) throw new TypeError("offline");
      if (options.method === "PUT") sent.push(JSON.parse(String(options.body)));
      return Response.json([original]);
    }));
    await updateTask(next, original);
    online = true;
    await flushPendingTaskSync();
    expect(sent[0]).toMatchObject(expected);
  });

  it("compares and clears a day choice, and undoes a move without a day", async () => {
    const { applySingleOccurrenceEdit, areTasksEqual, normalizeTask } = await import("../src/app/tasks");
    const { moveTask, moveRestoreFields } = await import("../src/app/plan");
    const day = "2026-04-30";
    const once = buildTask({ deadline: day, deadlineNotice: 7, startTime: "08:00", notifyBefore: 0 });
    const moved = moveTask(once, "NEXT", day);
    expect(moved.deadlineNotice).toBe(7);
    expect(normalizeTask({ ...once, deadline: null }).deadlineNotice).toBeNull();
    expect(moved.notifyBefore).toBeNull();
    expect(moveRestoreFields(once, moved)).toMatchObject({ notifyBefore: 0 });
    const series = normalizeTask({ ...once, recurrence: { frequency: "DAILY" }, occurrenceOverrides: { [day]: { notifyBefore: 5 } } });
    expect(series.deadlineNotice).toBeNull();
    expect(areTasksEqual(series, { ...series, occurrenceOverrides: { [day]: { notifyBefore: 0 } } })).toBe(false);
    expect(applySingleOccurrenceEdit(series, day, { ...series, notifyBefore: null }).occurrenceOverrides).toEqual({});
    expect(applySingleOccurrenceEdit(series, day, { ...series, startTime: "" }).occurrenceOverrides?.[day]).toEqual({ startTime: "" });
  });

  it.each([true, false])("keeps stored schedules through edits and ticks, offline=%s", async offline => {
    const { completeTaskInCollection, saveTaskCollection } = await import("../src/app/tasks");
    const { shownTask, refreshTimeZone } = await import("../src/app/timeZones");
    const spy = vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions")
      .mockReturnValue({ ...Intl.DateTimeFormat().resolvedOptions(), timeZone: "America/Toronto" });
    refreshTimeZone();
    try {
      const fields = { timeZone: "America/Vancouver", timeMode: "follow" as const, startTime: "22:00", date: "2026-04-30", deadline: "2026-04-30" };
      const original = buildTask(fields);
      const sent: Task[] = [];
      let connected = !offline;
      vi.stubGlobal("fetch", vi.fn(async (_url: string, options: RequestInit = {}) => {
        if (!connected) throw new TypeError("offline");
        if (options.method === "PUT") sent.push(JSON.parse(String(options.body)));
        return Response.json([original]);
      }));
      const shown = shownTask(original);
      expect(shown.date).toBe("2026-05-01");
      for (const change of [{ title: "Talk" }, { description: "Note" }, { parentId: "p" }, { completedAt: "2026-05-01T06:00Z" }]) {
        const next = change.completedAt ? completeTaskInCollection([original], original.id, change)[0]
          : saveTaskCollection([original], { ...shown, ...change }, { editingSourceTask: shown })[0];
        saveCachedTasks([next]);
        expect(loadCachedTasks()[0]).toMatchObject({ ...fields, ...change });
        connected = !offline;
        await updateTask(next, original);
        connected = true;
        await flushPendingTaskSync();
        expect(sent.at(-1)).toMatchObject({ ...fields, ...change });
      }
      expect(sent).toHaveLength(4);
    } finally {
      spy.mockRestore();
      refreshTimeZone();
    }
  });

  it.each([true, false])("clears newer travel settings from a legacy copy, offline=%s", async offline => {
    const old = buildTask({ startTime: "14:00" });
    const server = { ...old, startTime: "15:00", timeZone: "America/Toronto", timeMode: "keep" };
    let connected = !offline;
    vi.stubGlobal("fetch", vi.fn(async (_url: string, options: RequestInit = {}) => {
      if (!connected) throw new TypeError("offline");
      if (options.method === "PUT") Object.assign(server, JSON.parse(String(options.body)));
      return Response.json([server]);
    }));
    await updateTask({ ...old, title: "Renamed", updatedAt: "2026-04-30T13:00:00.000Z" }, old);
    connected = true;
    await flushPendingTaskSync();
    expect(server).toMatchObject({ title: "Renamed", startTime: "14:00", timeZone: null, timeMode: null });
  });

  it("isolates legacy cached tasks and pending creates across sign-ins", async () => {
    const task = buildTask();
    localStorage.setItem("tasktide_tasks_cache_v1", JSON.stringify([task]));
    localStorage.setItem("tasktide_tasks_sync_queue_v1", JSON.stringify([{ type: "create", task }]));
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("offline")));
    await loadSession();
    expect((await loadTasks()).map(item => item.id)).toEqual([task.id]);
    setAuth("B");
    const fetchMock = vi.fn().mockResolvedValue(new Response());
    vi.stubGlobal("fetch", fetchMock);
    expect(loadCachedTasks()).toEqual([]);
    await flushPendingTaskSync();
    expect(fetchMock.mock.calls.filter(([, options]) => options?.method)).toEqual([]);
    setAuth(" TOM ");
    expect(loadCachedTasks()[0].id).toBe(task.id);
    const known = buildTask({ id: "known" });
    localStorage.setItem("tasktide_tasks_cache_v1", JSON.stringify([known, task]));
    fetchMock.mockImplementation(async (_url: string, options: RequestInit = {}) => options.method ? new Response() : Response.json([known]));
    await loadTasks();
    expect(fetchMock.mock.calls.filter(([, options]) => options?.method === "POST")).toHaveLength(1);
  });

  it("keeps edits made after the session expired for the same account", async () => {
    const first = buildTask({ title: "First" });
    const second = buildTask({ id: "offline-task-2", title: "Second" });
    vi.stubGlobal("fetch", vi.fn().mockImplementation(async () => new Response(null, { status: 401 })));
    await createTask(first);
    await createTask(second);
    await updateTask({ ...second, title: "Second edited" }, second);
    const fetchMock = vi.fn().mockImplementation(async () => Response.json([]));
    vi.stubGlobal("fetch", fetchMock);
    setAuth("bob");
    await loadTasks();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    clearAuth();
    setAuth("tom");
    await loadTasks();
    const posted = fetchMock.mock.calls.filter(([, options]) => options?.method === "POST").map(([, options]) => JSON.parse(options.body).title);
    expect(posted).toEqual(["First", "Second edited"]);
  });

  it("sends the newer edit before logout when the reply to the older one was lost", async () => {
    const older = buildTask({ title: "Older", updatedAt: "2026-05-01T00:00:00.000Z" });
    const newer = { ...older, title: "Newer", updatedAt: "2026-05-01T00:00:01.000Z" };
    let lose!: (error: Error) => void;
    vi.stubGlobal("fetch", vi.fn().mockReturnValueOnce(new Promise((_, reject) => { lose = reject; })).mockResolvedValue(new Response()));
    const saving = [updateTask(older), updateTask(newer, older)];
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
    const leaving = signOut("tom", async () => false, async () => {});
    lose(new TypeError("connection lost"));
    const fetchMock = vi.fn().mockImplementation(async (_url: string, options: RequestInit = {}) => options.method ? new Response() : Response.json([older]));
    vi.stubGlobal("fetch", fetchMock);
    await Promise.all(saving);
    expect(await leaving).toBe("done");
    expect(localStorage.getItem("tasktide_tasks_sync_queue_v1:tom")).toBeNull();
    setAuth("tom");
    await flushPendingTaskSync();
    expect(fetchMock.mock.calls.filter(([, options]) => options?.method === "PUT").map(([, options]) => JSON.parse(options.body).title)).toEqual(["Newer"]);
  });

  it.each([["later", "2026-05-01T00:00:30.000Z", []], ["earlier", "2026-04-30T00:00:00.000Z", ["PUT"]]] as const)("compares an edit that waited behind a failed one with a %s edit from another device", async (_name, updatedAt, sent) => {
    const first = buildTask({ updatedAt: "2026-05-01T00:00:00.000Z" });
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("offline")));
    await Promise.all([updateTask(first), updateTask({ ...first, updatedAt: "2026-05-01T00:00:10.000Z" }, first)]);
    const fetchMock = vi.fn().mockImplementation(async (_url: string, options: RequestInit = {}) => options.method ? new Response() : Response.json([{ ...first, updatedAt }]));
    vi.stubGlobal("fetch", fetchMock);
    await flushPendingTaskSync();
    expect(fetchMock.mock.calls.flatMap(([, options]) => options?.method ?? [])).toEqual(sent);
  });

  it.each([
    ["deletes it when it was deleted here", async (task: Task) => { await deleteTask(task.id); }, 0, ["POST", "DELETE"]],
    ["keeps a later edit from another device", async () => {}, 1, []],
  ] as const)("a new task whose reply was lost: %s", async (_name, change, minutesLater, sent) => {
    const task = buildTask();
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("reply lost")));
    await createTask(task);
    await change(task);
    const saved = { ...task, updatedAt: new Date(Date.parse(task.updatedAt) + minutesLater * 60_000).toISOString() };
    const fetchMock = vi.fn().mockImplementation(async (_url: string, options: RequestInit = {}) => options.method ? new Response() : Response.json([saved]));
    vi.stubGlobal("fetch", fetchMock);
    await flushPendingTaskSync();
    expect(fetchMock.mock.calls.flatMap(([, options]) => options?.method ?? [])).toEqual(sent);
  });

  it.each([["bob", 1], ["tom", 0], [" TOM ", 0], [null, 0]] as const)("notices when another window signs in as %s", (username, calls) => {
    const onChange = vi.fn();
    const stop = onAccountChangedElsewhere(onChange);
    window.dispatchEvent(new StorageEvent("storage", { key: "tasktide_username", newValue: username }));
    stop();
    window.dispatchEvent(new StorageEvent("storage", { key: "tasktide_username", newValue: "bob" }));
    expect(onChange).toHaveBeenCalledTimes(calls);
  });

  it("does not compare a normal online edit with the server first", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response());
    vi.stubGlobal("fetch", fetchMock);
    await updateTask(buildTask());
    expect(fetchMock.mock.calls.map(([, options]) => options?.method)).toEqual(["PUT"]);
  });

  it("answers with the saved list when the login has expired", async () => {
    const task = buildTask();
    saveCachedTasks([task]);
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("offline")));
    await loadSession();
    await updateTask(task);
    vi.stubGlobal("fetch", vi.fn().mockImplementation(async () => new Response(null, { status: 401 })));
    expect((await loadTasks()).map(item => item.id)).toEqual([task.id]);
    expect((await loadTasks()).map(item => item.id)).toEqual([task.id]);
    saveCachedTasks([]);
    expect((await loadTasks()).map(item => item.id)).toEqual([task.id]);
    localStorage.removeItem(cacheKey);
    await expect(loadTasks()).rejects.toThrow();
  });

  it.each([["later", 5, []], ["earlier", -5, ["PUT"]]] as const)("compares an edit made after the login expired with a %s edit from another device", async (_name, minutes, sent) => {
    const task = buildTask();
    vi.stubGlobal("fetch", vi.fn().mockImplementation(async () => new Response(null, { status: 401 })));
    await loadTasks().catch(() => {});
    await updateTask(task);
    const saved = { ...task, updatedAt: new Date(Date.parse(task.updatedAt) + minutes * 60_000).toISOString() };
    const fetchMock = vi.fn().mockImplementation(async (_url: string, options: RequestInit = {}) => options.method ? new Response() : Response.json([saved]));
    vi.stubGlobal("fetch", fetchMock);
    setAuth("tom");
    await flushPendingTaskSync();
    expect(fetchMock.mock.calls.flatMap(([, options]) => options?.method ?? [])).toEqual(sent);
  });

  it.each([
    ["update", "edit", ["PUT Third"]],
    ["create", "edit", ["POST Third"]],
    ["update", "delete", ["PUT Second", "DELETE"]],
  ] as const)("keeps the last change when a slow %s fails and an %s follows", async (first, last, sent) => {
    const at = (title: string, minute: number) => buildTask({ title, updatedAt: `2026-04-30T12:0${minute}:00.000Z` });
    let fail!: (error: Error) => void;
    vi.stubGlobal("fetch", vi.fn().mockReturnValueOnce(new Promise((_, reject) => { fail = reject; })));
    const saving = [first === "create" ? createTask(at("First", 1)) : updateTask(at("First", 1)), updateTask(at("Second", 2))];
    fail(new TypeError("connection lost"));
    await Promise.all(saving);
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("offline")));
    await (last === "delete" ? deleteTask("offline-task-1") : updateTask(at("Third", 3)));
    const fetchMock = vi.fn().mockImplementation(async (_url: string, options: RequestInit = {}) => options.method ? new Response() : Response.json([at("Old", 0)]));
    vi.stubGlobal("fetch", fetchMock);
    await flushPendingTaskSync();
    expect(fetchMock.mock.calls.filter(([, options]) => options?.method).map(([, options]) => [options.method, options.body && JSON.parse(options.body).title].filter(Boolean).join(" "))).toEqual(sent);
  });

  it("removes and reports a task that is too large, then saves the next one", async () => {
    const fetchMock = vi.fn().mockImplementation(async (_url: string, options: RequestInit = {}) => {
      if (!options.method) return Response.json([]);
      return JSON.parse(String(options.body)).id === "big" ? new Response("<html></html>", { status: 413 }) : new Response();
    });
    vi.stubGlobal("fetch", fetchMock);
    expect(await updateTask(buildTask({ id: "big" }))).toBe(1);
    expect(await updateTask(buildTask({ id: "small" }))).toBeUndefined();
    expect(localStorage.getItem("tasktide_tasks_sync_queue_v1:tom")).toBeNull();
  });

  it("keeps a task the server fails on without blocking the others", async () => {
    const saved: string[] = [];
    let broken = true;
    let finish!: () => void;
    const fetchMock = vi.fn().mockImplementation(async (_url: string, options: RequestInit = {}) => {
      if (!options.method) return Response.json([]);
      const task = JSON.parse(String(options.body));
      if (task.id === "slow") await new Promise<void>(resolve => { finish = resolve; });
      if (task.id === "bad" && broken) return Response.json({ error: "Server error" }, { status: 500 });
      saved.push(task.title);
      return new Response();
    });
    vi.stubGlobal("fetch", fetchMock);
    const saving = [updateTask(buildTask({ id: "bad", title: "Bad" })), updateTask(buildTask({ id: "slow", title: "Slow" }))];
    await vi.waitFor(() => expect(finish).toBeDefined());
    saving.push(updateTask(buildTask({ id: "late", title: "Late" })));
    finish();
    await Promise.all(saving);
    expect(saved).toEqual(["Slow", "Late"]);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(localStorage.getItem("tasktide_tasks_sync_queue_v1:tom")).toContain("Bad");
    broken = false;
    await flushPendingTaskSync();
    expect(saved).toEqual(["Slow", "Late", "Bad"]);
    expect(localStorage.getItem("tasktide_tasks_sync_queue_v1:tom")).toBeNull();
  });

  it("sends a newer edit at once when the server failed on the older one", async () => {
    let finish!: () => void;
    const sent: string[] = [];
    vi.stubGlobal("fetch", vi.fn().mockImplementation(async (_url: string, options: RequestInit = {}) => {
      if (!options.method) return Response.json([]);
      const { title } = JSON.parse(String(options.body));
      sent.push(options.method + " " + title);
      if (title !== "Broken") return new Response();
      await new Promise<void>(resolve => { finish = resolve; });
      return new Response(null, { status: 500 });
    }));
    const saving = [createTask(buildTask({ title: "Broken" })), updateTask(buildTask({ title: "Repaired" }))];
    await vi.waitFor(() => expect(finish).toBeDefined());
    finish();
    await Promise.all(saving);
    expect(sent).toEqual(["POST Broken", "POST Repaired"]);
    expect(localStorage.getItem("tasktide_tasks_sync_queue_v1:tom")).toBeNull();
  });

  it.each([413, 400])("sends the corrected version of a new task that was refused with %i", async (status) => {
    let refuse!: () => void;
    const sent: string[] = [];
    vi.stubGlobal("fetch", vi.fn().mockImplementation(async (_url: string, options: RequestInit = {}) => {
      const { title } = JSON.parse(String(options.body));
      sent.push(options.method + " " + title);
      if (title !== "Refused") return new Response();
      await new Promise<void>(resolve => { refuse = resolve; });
      return Response.json({ error: "Invalid task" }, { status });
    }));
    const saving = [createTask(buildTask({ title: "Refused" })), updateTask(buildTask({ title: "Corrected" }))];
    refuse();
    expect(await Promise.all(saving)).toEqual([undefined, undefined]);
    expect(sent).toEqual(["POST Refused", "POST Corrected"]);
    expect(localStorage.getItem("tasktide_tasks_sync_queue_v1:tom")).toBeNull();
  });

  it("deletes a waiting new task that is deleted while it is being sent", async () => {
    const task = buildTask();
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("offline")));
    await createTask(task);
    let finish!: () => void;
    const fetchMock = vi.fn().mockImplementation(async (url: string, options: RequestInit = {}) => {
      if (options.method === "POST" && url.split("?")[0].endsWith("/tasks")) await new Promise<void>(resolve => { finish = resolve; });
      return options.method ? new Response() : Response.json([]);
    });
    vi.stubGlobal("fetch", fetchMock);
    const saving = [flushPendingTaskSync()];
    await vi.waitFor(() => expect(finish).toBeDefined());
    const deleting = deleteTask(task.id);
    finish();
    await Promise.all([...saving, deleting]);
    expect(fetchMock.mock.calls.flatMap(([, options]) => options?.method ?? [])).toEqual(["POST", "DELETE"]);
  });

  it("does not hand old data to the next account when the page is opened again", async () => {
    const task = buildTask();
    clearAuth();
    localStorage.setItem("tasktide_tasks_cache_v1", JSON.stringify([task]));
    localStorage.setItem("tasktide_tasks_sync_queue_v1", JSON.stringify([{ type: "create", task }]));
    const fetchMock = vi.fn().mockImplementation(async (url: string) => url.endsWith("/session") ? new Response(null, { status: 401 }) : Response.json([]));
    vi.stubGlobal("fetch", fetchMock);
    await loadSession();
    setAuth("bob");
    await loadTasks();
    fetchMock.mockImplementation(async (url: string) => Response.json(url.endsWith("/session") ? { username: "bob", role: "USER" } : []));
    vi.resetModules();
    const reopened = await import("../src/app/storage");
    await reopened.loadSession();
    expect(await reopened.loadTasks()).toEqual([]);
    expect(fetchMock.mock.calls.filter(([, options]) => options?.method === "POST")).toEqual([]);
    expect(localStorage.getItem("tasktide_tasks_sync_queue_v1")).toContain(task.id);
  });

  it.each([["is still signed in", true], ["signs in later", false]] as const)("does not send another person's old changes stored next to the list of the person who %s", async (_name, signedIn) => {
    const own = buildTask({ id: "own" });
    clearAuth();
    localStorage.setItem("tasktide_tasks_cache_v1", JSON.stringify([own]));
    localStorage.setItem("tasktide_tasks_sync_queue_v1", JSON.stringify([
      { type: "update", task: buildTask({ id: "other" }) },
      { type: "create", task: buildTask({ id: "other-new" }) },
      { type: "update", task: { ...own, title: "Own edit", updatedAt: "2026-05-01T00:00:00.000Z" } },
    ]));
    if (signedIn) localStorage.setItem("tasktide_username", "bob");
    const fetchMock = vi.fn().mockImplementation(async (url: string, options: RequestInit = {}) => {
      if (url.endsWith("/session")) return Response.json({ username: "bob", role: "USER" }, { status: signedIn ? 200 : 401 });
      return options.method ? new Response() : Response.json([own]);
    });
    vi.stubGlobal("fetch", fetchMock);
    await loadSession();
    if (!signedIn) setAuth("bob");
    await loadTasks();
    await loadTasks();
    expect(fetchMock.mock.calls.filter(([, options]) => options?.body).map(([, options]) => JSON.parse(options.body).title)).toEqual(["Own edit"]);
    expect(JSON.parse(localStorage.getItem("tasktide_tasks_sync_queue_v1")!)).toHaveLength(2);
  });

  it("keeps another person's old changes to the same imported event away from this account", async () => {
    const own = buildTask({ id: "ics-event", title: "Own event" });
    const other = { ...own, title: "Private", createdAt: "2026-04-29T00:00:00.000Z", updatedAt: "2026-05-02T00:00:00.000Z" };
    localStorage.setItem("tasktide_tasks_cache_v1", JSON.stringify([own]));
    localStorage.setItem("tasktide_tasks_sync_queue_v1", JSON.stringify([
      { type: "update", task: other }, { type: "delete", taskId: own.id }, { type: "delete", taskId: "own-deleted" },
    ]));
    const fetchMock = vi.fn().mockImplementation(async (_url: string, options: RequestInit = {}) => options.method ? new Response() : Response.json([own]));
    vi.stubGlobal("fetch", fetchMock);
    expect((await loadTasks()).map(task => task.title)).toEqual(["Own event"]);
    expect(fetchMock.mock.calls.filter(([, options]) => options?.method).map(([url, options]) => options.method + " " + url)).toEqual(["DELETE /api/tasks/own-deleted"]);
    expect(JSON.parse(localStorage.getItem("tasktide_tasks_sync_queue_v1")!)).toHaveLength(2);
  });

  it.each([
    ["delete", ["POST Added", "DELETE"], []],
    ["edit", ["POST Edited"], ["Edited"]],
  ] as const)("applies an %s made before the old new task could be checked", async (change, sent, titles) => {
    const known = buildTask({ id: "known", title: "Known" });
    const added = buildTask({ id: "added", title: "Added" });
    localStorage.setItem("tasktide_tasks_cache_v1", JSON.stringify([known, added]));
    localStorage.setItem("tasktide_tasks_sync_queue_v1", JSON.stringify([{ type: "create", task: added }]));
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("weak signal")));
    await loadSession();
    await loadTasks();
    const server = new Map([[known.id, known]]);
    const fetchMock = vi.fn().mockImplementation(async (url: string, options: RequestInit = {}) => {
      if (!options.method) return Response.json([...server.values()]);
      const id = options.method === "POST" ? added.id : url.split("?")[0].split("/").pop()!;
      if (options.method !== "POST" && !server.has(id)) return Response.json({ error: "Task not found" }, { status: 404 });
      if (options.method === "DELETE") server.delete(id);
      else server.set(id, JSON.parse(String(options.body)));
      return new Response();
    });
    vi.stubGlobal("fetch", fetchMock);
    await (change === "delete" ? deleteTask(added.id) : updateTask({ ...added, title: "Edited", updatedAt: "2026-05-01T00:00:00.000Z" }, added));
    expect((await loadTasks()).map(task => task.title)).toEqual(["Known", ...titles]);
    expect(fetchMock.mock.calls.filter(([, options]) => options?.method).map(([, options]) => [options.method, options.body && JSON.parse(options.body).title].filter(Boolean).join(" "))).toEqual(sent);
  });

  it("sends nothing when the old changes could not be checked", async () => {
    const task = buildTask();
    localStorage.setItem("tasktide_tasks_cache_v1", JSON.stringify([task]));
    const fetchMock = vi.fn().mockImplementation(async (_url: string, options: RequestInit = {}) => new Response(null, { status: options.method ? 200 : 500 }));
    vi.stubGlobal("fetch", fetchMock);
    await updateTask({ ...task, title: "Edited" }, task);
    expect(fetchMock.mock.calls.filter(([, options]) => options?.method)).toEqual([]);
    fetchMock.mockImplementation(async (_url: string, options: RequestInit = {}) => options.method ? new Response() : Response.json([{ ...task, updatedAt: "2026-05-02T00:00:00.000Z" }]));
    await flushPendingTaskSync();
    expect(fetchMock.mock.calls.filter(([, options]) => options?.method)).toEqual([]);
    expect(localStorage.getItem("tasktide_tasks_sync_queue_v1:tom")).toBeNull();
  });

  it("keeps an edit made while the old changes are being checked", async () => {
    const task = buildTask();
    localStorage.setItem("tasktide_tasks_cache_v1", JSON.stringify([task]));
    localStorage.setItem("tasktide_tasks_sync_queue_v1", JSON.stringify([{ type: "update", task: { ...task, title: "Old edit", updatedAt: "2026-05-01T00:00:00.000Z" } }]));
    let answer!: () => void;
    const fetchMock = vi.fn().mockImplementationOnce(async () => {
      await new Promise<void>(resolve => { answer = resolve; });
      return Response.json([task]);
    }).mockImplementation(async (_url: string, options: RequestInit = {}) => options.method ? new Response() : Response.json([task]));
    vi.stubGlobal("fetch", fetchMock);
    const loading = loadTasks();
    const saving = updateTask({ ...task, title: "New edit", updatedAt: "2026-05-01T00:05:00.000Z" }, task);
    await vi.waitFor(() => expect(answer).toBeDefined());
    answer();
    await Promise.all([loading, saving]);
    expect(fetchMock.mock.calls.filter(([, options]) => options?.method).map(([, options]) => JSON.parse(options.body).title)).toEqual(["New edit"]);
  });

  it("sends old changes when the server stored its own creation time", async () => {
    const saved = buildTask({ id: "saved" });
    const added = buildTask({ id: "added", title: "Added" });
    localStorage.setItem("tasktide_tasks_cache_v1", JSON.stringify([saved, added]));
    localStorage.setItem("tasktide_tasks_sync_queue_v1", JSON.stringify([{ type: "create", task: added }]));
    const fetchMock = vi.fn().mockImplementation(async (_url: string, options: RequestInit = {}) => options.method ? new Response() : Response.json([{ ...saved, createdAt: "2026-04-30T12:00:02.000Z" }]));
    vi.stubGlobal("fetch", fetchMock);
    await loadTasks();
    expect(fetchMock.mock.calls.filter(([, options]) => options?.method).map(([, options]) => JSON.parse(options.body).title)).toEqual(["Added"]);
  });

  it("does not show a logged-out user's old list to the next account offline", async () => {
    clearAuth();
    localStorage.setItem("tasktide_tasks_cache_v1", JSON.stringify([buildTask()]));
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("offline")));
    await loadSession();
    setAuth("bob");
    await loadSession();
    await expect(loadTasks()).rejects.toThrow();
    expect(loadCachedTasks()).toEqual([]);
  });

  it("sends an older new task before an edit made to it offline after the update", async () => {
    const known = buildTask({ id: "known" });
    const added = buildTask({ id: "added", title: "Added" });
    localStorage.setItem("tasktide_tasks_cache_v1", JSON.stringify([known, added]));
    localStorage.setItem("tasktide_tasks_sync_queue_v1", JSON.stringify([{ type: "create", task: added }]));
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("offline")));
    await loadSession();
    expect((await loadTasks()).map(task => task.id)).toEqual(["known", "added"]);
    await updateTask({ ...added, title: "Edited", updatedAt: "2026-05-01T00:00:00.000Z" }, added);
    const fetchMock = vi.fn().mockImplementation(async (_url: string, options: RequestInit = {}) => options.method ? new Response() : Response.json([known]));
    vi.stubGlobal("fetch", fetchMock);
    await loadTasks();
    expect(fetchMock.mock.calls.filter(([, options]) => options?.method).map(([, options]) => [options.method, JSON.parse(options.body).title])).toEqual([["POST", "Edited"]]);
  });

  it.each([["answers", 200], ["reports an expired login", 401], ["fails", 0]] as const)("asks for the session again when another window switched accounts before the server %s", async (_name, status) => {
    localStorage.setItem("tasktide_tasks_sync_queue_v1:tom", JSON.stringify([{ type: "create", task: buildTask() }]));
    let reply!: () => void;
    const fetchMock = vi.fn().mockImplementationOnce(async () => {
      await new Promise<void>(resolve => { reply = resolve; });
      if (!status) throw new TypeError("offline");
      return Response.json({ username: "tom", role: "USER" }, { status });
    }).mockImplementation(async (url: string) => Response.json(url.endsWith("/session") ? { username: "bob", role: "USER" } : []));
    vi.stubGlobal("fetch", fetchMock);
    const starting = loadSession();
    localStorage.setItem("tasktide_username", "bob");
    reply();
    expect((await starting)?.username).toBe("bob");
    await loadTasks();
    expect(fetchMock.mock.calls.filter(([, options]) => options?.method === "POST")).toEqual([]);
    expect(localStorage.getItem("tasktide_username")).toBe("bob");
    expect(localStorage.getItem("tasktide_tasks_sync_queue_v1:tom")).not.toBeNull();
  });

  it.each([["someone else", "2026-01-01T00:00:00.000Z", 0], ["the same person", "2026-04-30T12:00:00.000Z", 1]] as const)("handles old data of a logged-out user when %s signs in", async (_name, createdAt, posts) => {
    const shared = buildTask({ id: "ics-shared" });
    const waiting = buildTask({ id: "waiting", title: "Waiting" });
    clearAuth();
    localStorage.setItem("tasktide_tasks_cache_v1", JSON.stringify([shared, waiting]));
    localStorage.setItem("tasktide_tasks_sync_queue_v1", JSON.stringify([{ type: "create", task: waiting }]));
    setAuth("bob");
    const fetchMock = vi.fn().mockImplementation(async (_url: string, options: RequestInit = {}) => options.method ? new Response() : Response.json([{ ...shared, createdAt }]));
    vi.stubGlobal("fetch", fetchMock);
    const tasks = await loadTasks();
    expect(tasks.map(task => task.id)).toEqual(["ics-shared"]);
    expect(fetchMock.mock.calls.filter(([, options]) => options?.method === "POST")).toHaveLength(posts);
    expect(localStorage.getItem("tasktide_tasks_sync_queue_v1") === null).toBe(posts === 1);
  });

  it("keeps a saved browser session available when the session endpoint is offline", async () => {
    setAuth("tom", "USER");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("offline")));

    await expect(loadSession()).resolves.toEqual({ username: "tom", role: "USER" });
  });

  it("loads cached tasks when the task API is offline", async () => {
    const task = buildTask();
    setAuth("tom", "USER");
    saveCachedTasks([task]);
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("offline")));

    await expect(loadTasks()).resolves.toMatchObject([{ id: task.id, title: task.title }]);
  });

  it("does not treat an unreadable copy as an empty plan", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("offline")));
    localStorage.setItem(cacheKey, "[");
    expect(hasSavedTaskList()).toBe(false);
    await expect(loadTasks()).rejects.toThrow();
  });

  it("applies waiting additions and deletions to both direct and fallback reads", async () => {
    const added = buildTask({ id: "new" });
    saveCachedTasks([buildTask({ id: "gone" })]);
    localStorage.setItem(queueKey, JSON.stringify([{ type: "create", task: added }, { type: "delete", taskId: "gone" }]));
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("offline")));
    expect(loadCachedTasks().map(task => task.id)).toEqual(["new"]);
    expect((await loadTasks()).map(task => task.id)).toEqual(["new"]);
  });

  it("requires a stored copy for fallback, including a complete empty one", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("offline")));
    localStorage.setItem(marker, "true");
    localStorage.setItem(queueKey, JSON.stringify([{ type: "create", task: buildTask() }]));
    expect([isTaskCachePartial(), hasSavedTaskList()]).toEqual([false, false]);
    await expect(loadTasks()).rejects.toThrow();
    saveCachedTasks([]);
    expect(loadCachedTasks()).toMatchObject([{ title: "Offline task" }]);
    localStorage.removeItem(queueKey);
    await expect(loadTasks()).resolves.toEqual([]);
  });

  it("tells a saved empty list from one made before any list loaded", () => {
    setAuth("tom", "USER");
    expect(hasSavedTaskList()).toBe(false);
    saveCachedTasks([buildTask()], false);
    expect([isTaskCachePartial(), hasSavedTaskList()]).toEqual([true, false]);
    saveCachedTasks([]);
    expect([isTaskCachePartial(), hasSavedTaskList()]).toEqual([false, true]);
    setAuth("ann", "USER");
    expect([isTaskCachePartial(), hasSavedTaskList()]).toEqual([false, false]);
  });

  it("queues offline task creation and replays it when sync is available", async () => {
    const task = buildTask({ id: "never-deleted" });
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new TypeError("offline"))
      .mockResolvedValueOnce(Response.json([]))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(createTask(task)).resolves.toBeUndefined();
    await expect(flushPendingTaskSync()).resolves.toBe(0);

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(fetchMock.mock.calls[2][0]).toBe("/api/tasks");
    expect(fetchMock.mock.calls[2][1]).toMatchObject({ method: "POST" });
  });

  it("sends a setting-only edit online and replays a later setting-only edit offline", async () => {
    const original = buildTask({ date: "2026-04-30" });
    const tracked = { ...original, trackCompletion: true };
    const fetchMock = vi.fn().mockResolvedValueOnce(new Response())
      .mockRejectedValueOnce(new TypeError("offline"))
      .mockResolvedValueOnce(Response.json([tracked]))
      .mockResolvedValueOnce(new Response());
    vi.stubGlobal("fetch", fetchMock);
    await updateTask(tracked, original);
    await updateTask({ ...tracked, trackCompletion: false }, tracked);
    await flushPendingTaskSync();
    for (const [index, expected] of [[0, true], [3, false]] as const) {
      expect(fetchMock.mock.calls[index][1].method).toBe("PUT");
      expect(JSON.parse(fetchMock.mock.calls[index][1].body).trackCompletion).toBe(expected);
    }
  });

  it("merges repeated offline task updates before replaying the latest task", async () => {
    const originalTask = buildTask({ updatedAt: "2026-04-30T12:00:00.000Z" });
    const firstEdit = buildTask({ title: "First offline edit", updatedAt: "2026-04-30T12:05:00.000Z" });
    const secondEdit = buildTask({ title: "Second offline edit", updatedAt: "2026-04-30T12:10:00.000Z" });
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new TypeError("offline"))
      .mockRejectedValueOnce(new TypeError("offline"))
      .mockResolvedValueOnce(new Response(JSON.stringify([originalTask]), { status: 200 }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(updateTask(firstEdit, originalTask)).resolves.toBeUndefined();
    await expect(updateTask(secondEdit, originalTask)).resolves.toBeUndefined();
    await expect(flushPendingTaskSync()).resolves.toBe(0);

    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(fetchMock.mock.calls[2][0]).toBe("/api/tasks");
    expect(fetchMock.mock.calls[3][0]).toBe("/api/tasks/offline-task-1");
    expect(fetchMock.mock.calls[3][1]).toMatchObject({ method: "PUT" });
    expect(JSON.parse(String(fetchMock.mock.calls[3][1]?.body))).toMatchObject({
      title: "Second offline edit",
      updatedAt: "2026-04-30T12:10:00.000Z",
    });
  });

  it("sends the offline edit made after an online save without reloading", async () => {
    const original = buildTask();
    const edit = { ...original, title: "Offline edit", updatedAt: "2026-04-30T12:01:00Z" };
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response())
      .mockRejectedValueOnce(new TypeError("offline"))
      .mockResolvedValueOnce(Response.json([{ ...original, updatedAt: "2026-04-30T12:00:00.100Z" }]))
      .mockResolvedValueOnce(new Response());
    vi.stubGlobal("fetch", fetchMock);
    await updateTask(original);
    await updateTask(edit, original);
    await flushPendingTaskSync();
    expect(fetchMock.mock.calls[3]?.[1]).toMatchObject({ method: "PUT" });
    expect(JSON.parse(fetchMock.mock.calls[3][1].body).title).toBe(edit.title);
  });

  it("flushes the latest edit as a create when creation is queued", async () => {
    const task = buildTask();
    const fetchMock = vi.fn().mockRejectedValueOnce(new TypeError("offline"))
      .mockResolvedValueOnce(Response.json([]))
      .mockResolvedValueOnce(new Response());
    vi.stubGlobal("fetch", fetchMock);
    await createTask(task);
    await updateTask({ ...task, title: "Edited before flush" }, task);
    expect(fetchMock.mock.calls[2][1].method).toBe("POST");
    expect(JSON.parse(fetchMock.mock.calls[2][1].body).title).toBe("Edited before flush");
    expect(localStorage.getItem("tasktide_tasks_sync_queue_v1:tom")).toBeNull();
  });

  it("shares an in-flight create and sends the edit that arrived during it", async () => {
    const task = buildTask();
    let finish!: (r: Response) => void;
    const fetchMock = vi.fn().mockRejectedValueOnce(new TypeError("offline"))
      .mockResolvedValueOnce(Response.json([]))
      .mockImplementationOnce(() => new Promise<Response>(resolve => { finish = resolve; }))
      .mockResolvedValue(new Response());
    vi.stubGlobal("fetch", fetchMock);
    await createTask(task);
    const first = flushPendingTaskSync();
    await vi.waitFor(() => expect(finish).toBeDefined());
    const second = flushPendingTaskSync();
    const edit = updateTask({ ...task, title: "Edited during POST" }, task);
    finish(new Response());
    await Promise.all([first, second, edit]);
    expect(fetchMock.mock.calls.map(call => call[1].method)).toEqual(["POST", undefined, "POST", "PUT"]);
    expect(JSON.parse(fetchMock.mock.calls[3][1].body).title).toBe("Edited during POST");
    expect(localStorage.getItem("tasktide_tasks_sync_queue_v1:tom")).toBeNull();
  });

  it("keeps a proxy 404 queued and overlays it on the loaded and cached tasks", async () => {
    const task = buildTask();
    const edited = { ...task, title: "Queued title" };
    vi.stubGlobal("fetch", vi.fn().mockRejectedValueOnce(new TypeError("offline"))
      .mockResolvedValueOnce(Response.json([task]))
      .mockResolvedValueOnce(new Response("Page not found", { status: 404 }))
      .mockResolvedValueOnce(Response.json([task])));
    await updateTask(edited, task);
    expect(await loadTasks()).toMatchObject([{ title: edited.title }]);
    expect(loadCachedTasks()).toMatchObject([{ title: edited.title }]);
    expect(localStorage.getItem("tasktide_tasks_sync_queue_v1:tom")).toContain(edited.title);
  });

  it("keeps a missing task update queued when storage cannot keep the edit", async () => {
    const task = buildTask();
    const edited = { ...task, title: "Queued title" };
    const fetchMock = vi.fn().mockResolvedValueOnce(Response.json({ error: "Task not found" }, { status: 404 }));
    vi.stubGlobal("fetch", fetchMock);
    const setItem = Storage.prototype.setItem;
    const write = vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (this: Storage, key, value) {
      if (key.startsWith("tasktide_missing_edits_v1")) throw new DOMException("Full", "QuotaExceededError");
      setItem.call(this, key, value);
    });
    try {
      await updateTask(edited, task);
      expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({ method: "PUT" });
      expect(JSON.parse(localStorage.getItem("tasktide_tasks_sync_queue_v1:tom") ?? "[]"))
        .toMatchObject([{ type: "update", task: { id: task.id, title: edited.title } }]);
      expect(localStorage.getItem("tasktide_missing_edits_v1:tom")).toBeNull();
    } finally {
      write.mockRestore();
    }
  });

  it("drops an API refusal and sends the next queued change", async () => {
    const first = buildTask();
    const second = buildTask({ id: "second" });
    const fetchMock = vi.fn().mockRejectedValueOnce(new TypeError("offline"))
      .mockRejectedValueOnce(new TypeError("offline"))
      .mockResolvedValueOnce(Response.json([]))
      .mockResolvedValueOnce(Response.json({ error: "Task not found" }, { status: 404 }))
      .mockResolvedValueOnce(new Response());
    vi.stubGlobal("fetch", fetchMock);
    await updateTask(first);
    await createTask(second);
    expect(await flushPendingTaskSync()).toBe(1);
    expect(JSON.parse(fetchMock.mock.calls[4][1].body).id).toBe(second.id);
    expect(localStorage.getItem("tasktide_tasks_sync_queue_v1:tom")).toBeNull();
  });

  it.each([
    ["create", 400, { error: "Invalid task" }, true],
    ["update", 400, { error: "Invalid task" }, true],
    ["update", 404, { error: "Task not found" }, true],
    ["update", 404, { error: "Unknown route" }, false],
    ["update", 404, "Missing page", false],
    ["create", 404, { error: "Task not found" }, false],
  ] as const)("classifies %s responses with status %i and body %j", async (type, status, body, refused) => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(
      typeof body === "string" ? body : JSON.stringify(body), { status }
    )));
    const result = await (type === "create" ? createTask : updateTask)(buildTask());
    expect(result).toBe(refused ? 1 : undefined);
    expect(localStorage.getItem("tasktide_tasks_sync_queue_v1:tom") === null).toBe(refused);
  });

  it.each([["2000", true], ["2100", false]] as const)("compares deletion time with a server edit in %s", async (year, sends) => {
    const task = buildTask();
    const fetchMock = vi.fn().mockRejectedValueOnce(new TypeError("offline"))
      .mockResolvedValueOnce(Response.json([{ ...task, updatedAt: year + "-01-01" }]))
      .mockResolvedValueOnce(new Response());
    vi.stubGlobal("fetch", fetchMock);
    await deleteTask(task.id);
    await flushPendingTaskSync();
    expect(fetchMock).toHaveBeenCalledTimes(sends ? 3 : 2);
    if (sends) expect(fetchMock.mock.calls[2][1].method).toBe("DELETE");
  });

  it("sends a queued manual deletion even when cleanup already hid the task", async () => {
    const task = buildTask();
    const fetchMock = vi.fn().mockRejectedValueOnce(new TypeError("offline"))
      .mockResolvedValueOnce(Response.json([])).mockResolvedValueOnce(new Response());
    vi.stubGlobal("fetch", fetchMock);
    await deleteTask(task.id);
    expect(await flushPendingTaskSync()).toBe(0);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(fetchMock.mock.calls[2][1].method).toBe("DELETE");
    expect(localStorage.getItem("tasktide_tasks_sync_queue_v1:tom")).toBeNull();
  });

  it.each([
    ["not a date", "2026-05-03"],
    [undefined, "2026-05-03"],
    ["2026-05-03", "invalid"],
    ["2026-05-03", "2026-05-03"],
  ])("sends a queued edit with local time %s and server time %s", async (local, remote) => {
    const task = buildTask();
    localStorage.setItem("tasktide_tasks_sync_queue_v1:tom", JSON.stringify([
      { type: "update", task: { ...task, updatedAt: local } },
    ]));
    const fetchMock = vi.fn(async (_url: string, options?: RequestInit) => options?.method === "PUT"
      ? new Response() : Response.json([{ ...task, updatedAt: remote }]));
    vi.stubGlobal("fetch", fetchMock);
    expect(await flushPendingTaskSync()).toBe(0);
    expect(fetchMock).toHaveBeenCalledWith("/api/tasks/" + task.id, expect.objectContaining({ method: "PUT" }));
  });

  it("finishes missing-task deletes directly and during legacy replay", async () => {
    const task = buildTask();
    const missing = () => Response.json({ error: "Task not found" }, { status: 404 });
    const fetchMock = vi.fn().mockResolvedValueOnce(missing()).mockResolvedValueOnce(missing())
      .mockResolvedValueOnce(Response.json([])).mockResolvedValueOnce(new Response());
    vi.stubGlobal("fetch", fetchMock);
    await deleteTask("missing");
    expect(localStorage.getItem("tasktide_tasks_sync_queue_v1:tom")).toBeNull();
    localStorage.setItem("tasktide_tasks_sync_queue_v1:tom", JSON.stringify([
      { type: "delete", taskId: "missing", baseUpdatedAt: task.updatedAt }, { type: "create", task },
    ]));
    expect(await flushPendingTaskSync()).toBe(0);
    expect(fetchMock.mock.calls.map(([, options]) => options?.method)).toEqual(["DELETE", "DELETE", undefined, "POST"]);
    expect(localStorage.getItem("tasktide_tasks_sync_queue_v1:tom")).toBeNull();
  });

  it("downloads one comparison snapshot for six offline edits", async () => {
    const tasks = Array.from({ length: 6 }, (_, i) => buildTask({ id: String(i) }));
    localStorage.setItem("tasktide_tasks_sync_queue_v1:tom", JSON.stringify(tasks.map(task => ({ type: "update", task }))));
    const fetchMock = vi.fn(async () => Response.json(tasks));
    vi.stubGlobal("fetch", fetchMock);
    await loadTasks();
    expect(fetchMock).toHaveBeenCalledTimes(8);
  });

  it("sends legacy deletes without a deletion time", async () => {
    const task = buildTask();
    localStorage.setItem("tasktide_tasks_sync_queue_v1:tom", JSON.stringify([
      { type: "delete", taskId: task.id, baseUpdatedAt: task.updatedAt },
    ]));
    const fetchMock = vi.fn().mockResolvedValue(new Response());
    vi.stubGlobal("fetch", fetchMock);
    await flushPendingTaskSync();
    expect(fetchMock).toHaveBeenCalledWith("/api/tasks/" + task.id, expect.objectContaining({ method: "DELETE" }));
  });

  it.each([["12:03", true], ["12:07", false]] as const)("compares a server edit at %s with the offline edit", async (time, sends) => {
    const originalTask = buildTask({ updatedAt: "2026-04-30T12:00:00.000Z" });
    const offlineEdit = buildTask({ title: "Offline edit", updatedAt: "2026-04-30T12:05:00.000Z" });
    const serverEdit = buildTask({ title: "Server edit", updatedAt: `2026-04-30T${time}:00.000Z` });
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new TypeError("offline"))
      .mockResolvedValueOnce(new Response(JSON.stringify([serverEdit]), { status: 200 }))
      .mockResolvedValueOnce(new Response());
    vi.stubGlobal("fetch", fetchMock);

    await expect(updateTask(offlineEdit, originalTask)).resolves.toBeUndefined();
    await expect(flushPendingTaskSync()).resolves.toBe(0);

    expect(fetchMock).toHaveBeenCalledTimes(sends ? 3 : 2);
    if (sends) expect(fetchMock.mock.calls[2][1].method).toBe("PUT");
    expect(fetchMock.mock.calls[1][0]).toBe("/api/tasks");
    expect(localStorage.getItem("tasktide_tasks_sync_queue_v1:tom")).toBeNull();
  });
});

it("does not clear a new login when a previous session check finishes late", async () => {
  setAuth("tom");
  let reply!: (response: Response) => void;
  vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(resolve => { reply = resolve; })));
  const pending = loadSession();
  setAuth("tom", "ADMIN");
  reply(new Response(null, { status: 403 }));
  expect(await pending).toEqual({ username: "tom", role: "ADMIN" });
  expect(localStorage.getItem("tasktide_username")).toBe("tom");
});

it("sends nothing after a successful account switch until the page reloads", async () => {
  vi.resetModules();
  const store = await import("../src/app/storage");
  const fetchMock = vi.fn().mockRejectedValue(new Error("offline"));
  vi.stubGlobal("fetch", fetchMock);
  store.setAuth("ann");
  await store.createTask(buildTask());
  store.pauseTaskSync(true);
  fetchMock.mockClear();

  store.pauseTaskSync();
  store.resumeTaskSync();
  await store.flushPendingTaskSync();
  expect(store.canSend()).toBe(false);
  store.setAuth("ann");
  await store.flushPendingTaskSync();

  expect(store.canSend()).toBe(false);
  expect(fetchMock).not.toHaveBeenCalled();
});

it("acknowledges warnings only on a successful task load and keeps the token out of the cache", async () => {
  clearAuth();
  setAuth("tom");
  const fetcher = vi.fn().mockResolvedValueOnce(Response.json([{ ...buildTask(), cleanupToken: "receipt", cleanupAfter: "2027-03-01" }]))
    .mockResolvedValueOnce(new Response(null, { status: 204 }));
  vi.stubGlobal("fetch", fetcher);
  await loadTasks();
  expect(fetcher.mock.calls[0][1].headers["X-Task-Cleanup"]).toBe("1");
  expect(fetcher.mock.calls[1][0]).toBe("/api/tasks/cleanup-received");
  expect(loadCachedTasks()[0]).not.toHaveProperty("cleanupToken");
  expect(loadCachedTasks()[0].cleanupAfter).toBe("2027-03-01");
});

it("does not acknowledge a server warning hidden by a queued local edit", async () => {
  clearAuth();
  setAuth("tom");
  const task = buildTask({ title: "Pending" });
  localStorage.setItem("tasktide_tasks_sync_queue_v1:tom", JSON.stringify([{ type: "update", task }]));
  const fetcher = vi.fn().mockResolvedValueOnce(Response.json([])).mockResolvedValueOnce(new Response(null, { status: 500 }))
    .mockResolvedValueOnce(Response.json([{ ...task, title: "Server", cleanupToken: "receipt", cleanupAfter: "2027-03-01" }]));
  vi.stubGlobal("fetch", fetcher);
  expect((await loadTasks())[0].title).toBe("Pending");
  expect(fetcher).toHaveBeenCalledTimes(3);
});
