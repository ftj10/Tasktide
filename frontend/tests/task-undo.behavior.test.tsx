// INPUT: deletions with and without a connection, against a small server that follows the rules of the real one
// OUTPUT: behavior coverage for Undo after deleting
// EFFECT: Verifies that a deleted task comes back with its last changes, and never in another account
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import dayjs from "dayjs";
import { useRef, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import App from "../src/App";
import { saveCalendarBatch } from "../src/app/ics";
import { LATEST_RELEASE_ID } from "../src/app/releaseNotes";
import { createTask, deleteSyllabusBatch, deleteTask, flushPendingTaskSync, loadCachedTasks, loadTasks, saveCachedTasks, setAuth, updateTask } from "../src/app/storage";
import { putTasksBack } from "../src/app/tasks";
import type { ShowToast } from "../src/app/toast";
import i18n from "../src/i18n";
import { PlanPage } from "../src/pages/PlanPage";
import { TodayPage } from "../src/pages/TodayPage";
import { WeekPage } from "../src/pages/WeekPage";
import type { Task } from "../src/types";
import { setScreenWidth } from "./setup";
import { renderWithProviders } from "./test-utils";

vi.mock("@fullcalendar/react", () => ({
  default: (props: { events: { id: string; title: string; start: string; extendedProps: unknown }[]; eventClick: (info: unknown) => void }) => (
    <div>{props.events.map(event => (
      <button key={event.id} type="button" onClick={() => props.eventClick({ event: { extendedProps: event.extendedProps, startStr: event.start } })}>
        {event.title}
      </button>
    ))}</div>
  ),
}));

type Saved = Task & { deletedAt?: number; deletionId?: string };
const today = dayjs().format("YYYY-MM-DD");
const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
const build = (id: string, fields: Partial<Task> = {}): Task => ({
  id, title: id, type: "ONCE", date: today, beginDate: today, recurrence: { frequency: "NONE" }, completedAt: null, createdAt: ago(600), updatedAt: ago(60), ...fields,
});
let server: Map<string, Saved>, log: string[], online: boolean, clockSkew: number, loseReply: boolean, hold: ((method: string) => Promise<void> | void) | undefined;
let refuse: ((method: string, task?: Task) => number | undefined) | undefined;
let caseNumber = 0;

async function answer(url: string, options: RequestInit = {}) {
  if (!online) throw new TypeError("offline");
  const { pathname, searchParams } = new URL(url, "http://localhost");
  const method = options.method ?? "GET";
  if (pathname === "/api/session" || pathname === "/api/login") return Response.json({ username: localStorage.getItem("tasktide_username") ?? "bob", role: "USER" });
  if (!pathname.startsWith("/api/tasks")) return Response.json(pathname.endsWith("reminders") ? [] : {});
  if (method === "GET") return refuse?.(method) ? Response.json({}, { status: 500 }) : Response.json([...server.values()].filter(task => !task.deletedAt));
  const task: Task | undefined = options.body ? JSON.parse(String(options.body)) : undefined;
  log.push([method, task?.title].filter(Boolean).join(" "));
  await hold?.(method);
  const status = refuse?.(method, task);
  if (status) return Response.json({ error: "Refused" }, { status });
  const now = Date.now() + clockSkew;
  const deletion = { deletedAt: now, deletionId: searchParams.get("deletion") ?? "server" };
  if (method === "DELETE" && pathname.includes("/batch/")) {
    for (const [id, item] of server) if (item.syllabusImportBatchId === pathname.split("/").pop() && !item.deletedAt) server.set(id, { ...item, ...deletion });
    if (loseReply) throw new TypeError("connection lost");
    return Response.json({});
  }
  function store(item: Task, undone?: string | null) {
    const saved = server.get(item.id);
    const named = saved?.deletionId && undone?.split(",").includes(saved.deletionId);
    const stored = !saved?.deletedAt || !!named || Date.parse(item.updatedAt) > saved.deletedAt;
    if (stored) server.set(item.id, item);
    return stored;
  }
  if (method === "POST" && pathname.endsWith("/batch")) {
    const { tasks, undo: undone } = JSON.parse(String(options.body)) as { tasks: Task[]; undo?: string };
    const created = tasks.filter(item => store(item, undone)).length;
    return Response.json({ created, ...(created < tasks.length && { stored: false }) });
  }
  const id = task?.id ?? pathname.split("/").pop()!;
  const saved = server.get(id);
  if (method === "POST") {
    if (!store(task!, searchParams.get("undo"))) return Response.json({ stored: false });
  } else if (!saved || (method === "PUT" && saved.deletedAt)) return Response.json({ error: "Task not found" }, { status: 404 });
  else if (method === "PUT") server.set(id, { ...saved, ...task });
  else if (!saved.deletedAt) server.set(id, { ...saved, ...deletion });
  return Response.json({});
}

beforeEach(async () => {
  localStorage.clear();
  localStorage.setItem("tasktide:onboarding:v1.18.4", "done");
  for (const name of ["ann", "bob"]) localStorage.setItem("release-notes-seen:" + name, LATEST_RELEASE_ID);
  setScreenWidth(1024);
  await i18n.changeLanguage("en");
  vi.spyOn(console, "error").mockImplementation(() => {});
  server = new Map();
  log = [];
  online = true;
  clockSkew = 0;
  loseReply = false;
  hold = refuse = undefined;
  caseNumber++;
  vi.stubGlobal("fetch", vi.fn(answer));
  setAuth("ann");
});
afterEach(() => { vi.restoreAllMocks(); });

const queue = () => localStorage.getItem("tasktide_tasks_sync_queue_v1:ann");
const undo = (task: Task) => createTask(putTasksBack([], [task])[0]);
const listed = async () => (await loadTasks()).map(task => task.title);

describe("the saving queue", () => {
  let task: Task, edited: Task;
  beforeEach(() => {
    task = build("task-" + caseNumber, { title: "First" });
    edited = { ...task, title: "Edited", updatedAt: ago(30) };
    server.set(task.id, task);
  });
  const offline = async (...changes: (() => Promise<unknown>)[]) => {
    online = false;
    for (const change of changes) await change();
    online = true;
    log = [];
    await flushPendingTaskSync();
    expect(queue()).toBeNull();
  };

  it("sends an offline edit before the deletion that followed it", async () => {
    await offline(() => updateTask(edited), () => deleteTask(task.id));
    expect(log).toEqual(["PUT Edited", "DELETE"]);
    expect(server.get(task.id)).toMatchObject({ title: "Edited", deletedAt: expect.any(Number) });
  });

  it("creates an offline task before the deletion that followed it", async () => {
    server.clear();
    await offline(() => createTask(task), () => updateTask(edited), () => deleteTask(task.id));
    expect(log).toEqual(["POST Edited", "DELETE"]);
    expect(server.get(task.id)?.deletedAt).toBeDefined();
  });

  it("keeps an offline edit when its deletion is undone offline", async () => {
    await offline(() => updateTask(edited), () => deleteTask(task.id), () => undo(edited));
    expect(await listed()).toEqual(["Edited"]);
  });

  it("keeps a task that was created, deleted and undone offline", async () => {
    server.clear();
    await offline(() => createTask(task), () => deleteTask(task.id), () => undo(task));
    expect(await listed()).toEqual(["First"]);
  });

  it("brings a task back offline that was deleted online, also when the clock of the device is slow", async () => {
    clockSkew = 5 * 60_000;
    await deleteTask(task.id);
    await offline(() => undo(task));
    expect(await listed()).toEqual(["First"]);
  });

  it("saves the edit and starts a new deletion when an undone task is deleted again offline", async () => {
    clockSkew = 5 * 60_000;
    await deleteTask(task.id);
    const before = server.get(task.id)!.deletionId;
    await offline(() => undo(task), () => updateTask(edited), () => deleteTask(task.id));
    expect(server.get(task.id)).toMatchObject({ title: "Edited", deletedAt: expect.any(Number) });
    expect(server.get(task.id)!.deletionId).not.toBe(before);
    await offline(() => undo(edited));
    expect(await listed()).toEqual(["Edited"]);
  });

  it("still names the deletion after the page was reloaded before the Undo was sent", async () => {
    clockSkew = 5 * 60_000;
    await deleteTask(task.id);
    online = false;
    await undo(task);
    vi.resetModules();
    const reloaded = await import("../src/app/storage");
    reloaded.setAuth("ann");
    await reloaded.updateTask({ ...edited, updatedAt: new Date().toISOString() });
    await reloaded.deleteTask(task.id);
    await reloaded.createTask({ ...edited, updatedAt: new Date().toISOString() });
    online = true;
    await reloaded.flushPendingTaskSync();
    expect(server.get(task.id)?.title).toBe("Edited");
    expect(server.get(task.id)?.deletedAt).toBeUndefined();
  });

  it("puts a task back when Undo is pressed while its deletion is being sent", async () => {
    let finish!: () => void;
    hold = method => method === "DELETE" ? new Promise<void>(resolve => { finish = resolve; }) : undefined;
    const deleting = deleteTask(task.id);
    await vi.waitFor(() => expect(finish).toBeDefined());
    const undoing = undo(task);
    finish();
    await Promise.all([deleting, undoing]);
    expect(log).toEqual(["DELETE", "POST First"]);
    expect(await listed()).toEqual(["First"]);
  });

  it.each([400, 500])("deletes the task although its last edit is answered with %i", async status => {
    refuse = method => method === "PUT" ? status : undefined;
    await offline(() => updateTask(edited), () => deleteTask(task.id));
    expect(server.get(task.id)).toMatchObject({ title: "First", deletedAt: expect.any(Number) });
  });

  it("sends the edit again when the connection is lost between the edit and the deletion", async () => {
    hold = method => { if (method === "DELETE") throw new TypeError("connection lost"); };
    online = false;
    await updateTask(edited);
    await deleteTask(task.id);
    online = true;
    await flushPendingTaskSync();
    expect(queue()).toContain("Edited");
    hold = undefined;
    await flushPendingTaskSync();
    expect(server.get(task.id)).toMatchObject({ title: "Edited", deletedAt: expect.any(Number) });
    expect(queue()).toBeNull();
  });

  it.each([[20, "Elsewhere", true], [-20, "Elsewhere", false]])("compares an edit made elsewhere %i minutes ago with the offline edit and deletion", async (minutes, title, deleted) => {
    server.set(task.id, { ...task, title, updatedAt: ago(minutes) });
    await offline(() => updateTask(edited), () => deleteTask(task.id));
    expect(log).toEqual(deleted ? ["DELETE"] : []);
    expect(server.get(task.id)?.title).toBe(title);
  });

  it("does not send the deletion as the next account", async () => {
    online = false;
    await updateTask(edited);
    await deleteTask(task.id);
    online = true;
    log = [];
    hold = method => { if (method === "PUT") setAuth("bob"); };
    await flushPendingTaskSync();
    expect(log).toEqual(["PUT Edited"]);
    expect(queue()).toContain(task.id);
  });

  it("drops an old new task that was deleted later, and asks for a reload", async () => {
    server.set(task.id, { ...task, deletedAt: Date.now(), deletionId: "elsewhere" });
    expect(await createTask(edited)).toBe(0);
    expect(queue()).toBeNull();
    expect(await listed()).toEqual([]);
  });

  it("still sends a deletion that an older version stored", async () => {
    localStorage.setItem("tasktide_tasks_sync_queue_v1:ann", JSON.stringify([{ type: "delete", taskId: task.id, deletedAt: ago(0) }]));
    await flushPendingTaskSync();
    expect(server.get(task.id)).toMatchObject({ deletionId: "server" });
  });

  it.each(["missing", "partial"])("undoes the whole syllabus from page ids with a %s copy", async state => {
    const lessons = ["Exam", "Essay"].map(id => build(id, { syllabusImportBatchId: "course" }));
    for (const lesson of lessons) server.set(lesson.id, lesson);
    if (state === "partial") saveCachedTasks([lessons[0], task], false);
    clockSkew = 5 * 60_000;
    await deleteSyllabusBatch("course", lessons.map(lesson => lesson.id));
    expect(log).toEqual(["DELETE"]);
    if (state === "missing") {
      expect(localStorage.getItem("tasktide_tasks_cache_v1:ann")).toBeNull();
    } else {
      expect(loadCachedTasks().map(item => item.id)).toEqual([task.id]);
      expect(localStorage.getItem("tasktide_tasks_cache_partial_v1:ann")).toBe("true");
    }
    for (const lesson of lessons) {
      expect(server.get(lesson.id)?.deletedAt).toBeDefined();
      await undo(lesson);
      expect(server.get(lesson.id)?.deletedAt).toBeUndefined();
    }
  });

  it("sends waiting changes before deleting a syllabus, and deletes nothing when one cannot be sent", async () => {
    const lesson = { ...edited, syllabusImportBatchId: "s" };
    server.set(task.id, { ...lesson, title: "First", updatedAt: ago(60) });
    saveCachedTasks([lesson, build("other")]);
    online = false;
    await updateTask(lesson);
    await expect(deleteSyllabusBatch("s", [lesson.id])).rejects.toThrow();
    online = true;
    refuse = method => method === "PUT" ? 500 : undefined;
    await expect(deleteSyllabusBatch("s", [lesson.id])).rejects.toThrow();
    expect(server.get(task.id)?.deletedAt).toBeUndefined();
    refuse = undefined;
    log = [];
    clockSkew = 5 * 60_000;
    await deleteSyllabusBatch("s", [lesson.id]);
    expect(log).toEqual(["PUT Edited", "DELETE"]);
    expect(server.get(task.id)?.deletionId).not.toBe("server");
    expect(loadCachedTasks().map(item => item.id)).toEqual(["other"]);
    await undo(lesson);
    expect(server.get(task.id)?.deletedAt).toBeUndefined();
  });

  it("imports a deleted event again from Settings although the clock is slow, and says when it was not saved", async () => {
    clockSkew = 5 * 60_000;
    await deleteTask(task.id);
    expect(await saveCalendarBatch([edited])).toBe(true);
    expect(server.get(task.id)?.deletedAt).toBeUndefined();
    server.set(task.id, { ...task, deletedAt: Date.now(), deletionId: "elsewhere" });
    expect(await saveCalendarBatch([edited])).toBe(false);
  });
});

describe.each([["Plan", PlanPage], ["Day", TodayPage], ["Week", WeekPage]] as const)("%s", (name, Page) => {
  const toast = vi.fn<ShowToast>();
  let current: Task[], change: (tasks: Task[]) => void, close: () => void;
  function show(tasks: Task[]) {
    toast.mockReset();
    current = tasks;
    function Host() {
      const [shown, update] = useState(tasks);
      const latest = useRef(tasks);
      change = next => { current = latest.current = next; update(next); };
      return <Page tasks={shown} getTasks={() => latest.current} setTasks={change} showToast={toast} reloadTasks={async () => change(await loadTasks())} />;
    }
    close = renderWithProviders(<Host />).unmount;
  }
  async function askToDelete(title: string, scope?: string) {
    if (name === "Plan" || name === "Day") {
      fireEvent.click(await screen.findByRole("button", { name: "Details for " + title }));
      fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    } else fireEvent.click(await screen.findByRole("button", { name: title }));
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Delete" }));
    if (scope) fireEvent.click(await screen.findByRole("button", { name: scope }));
    return within((await screen.findByText(/^Delete ".*"\?$/)).closest<HTMLElement>("[role=dialog]")!);
  }
  const pressUndo = () => act(async () => { await toast.mock.lastCall?.[2]?.onAction(); });
  const full = { description: "- [ ] Pack", parentId: "goal", deadline: today, location: "Lab" };

  it("puts a deleted task back as a new version, also after the page was left", async () => {
    const task = build("Report", full);
    show([task]);
    fireEvent.click((await askToDelete("Report")).getByRole("button", { name: "Delete" }));
    expect(current).toEqual([]);
    expect(toast.mock.lastCall).toEqual(["Task deleted", "info", { actionLabel: "Undo", durationMs: 5000, onAction: expect.any(Function) }]);
    close();
    await pressUndo();
    expect(current).toEqual([{ ...task, updatedAt: expect.any(String) }]);
    expect(Date.parse(current[0].updatedAt)).toBeGreaterThan(Date.parse(task.updatedAt));
    await pressUndo();
    expect(current).toHaveLength(1);
  });

  const series = () => build("Class", { type: "RECURRING", date: undefined, trackCompletion: true, recurrence: { frequency: "DAILY", interval: 1, until: today }, occurrenceOverrides: {
    "2026-01-02": { completedAt: "2026-01-02T10:00:00.000Z" }, [today]: { description: "Bring ID" } } });

  it("puts a whole series back with its changed days", async () => {
    const task = series();
    show([task]);
    fireEvent.click((await askToDelete("Class", "Entire series")).getByRole("button", { name: "Delete" }));
    expect(current).toEqual([]);
    await pressUndo();
    expect(current).toEqual([{ ...task, updatedAt: expect.any(String) }]);
  });

  it("puts one removed day back with its own changes", async () => {
    show([series()]);
    fireEvent.click((await askToDelete("Class", "This day only")).getByRole("button", { name: "Delete" }));
    expect(current[0].occurrenceOverrides?.[today]).toEqual({ description: "Bring ID", deleted: true });
    expect(toast.mock.lastCall?.[0]).toBe("Skipped for today.");
    act(() => change([{ ...current[0], title: "Renamed" }]));
    await pressUndo();
    expect(current[0]).toMatchObject({ title: "Renamed", occurrenceOverrides: series().occurrenceOverrides });
  });

  it.each([[[], "This task was deleted."], [[build("Class")], "This item was changed on another device. Your edit wasn't saved."]])("explains when the day cannot come back", async (tasks, message) => {
    show([series()]);
    fireEvent.click((await askToDelete("Class", "This day only")).getByRole("button", { name: "Delete" }));
    act(() => change(tasks));
    await pressUndo();
    expect(current).toEqual(tasks);
    expect(toast.mock.lastCall?.[0]).toBe(message);
  });

  it("puts a syllabus back", async () => {
    const tasks = ["Exam", "Essay", "Other"].map((title, index) => build(title, { date: index ? "2026-01-05" : today, completedAt: index ? ago(5) : null, syllabusImportBatchId: index < 2 ? "s" + name : undefined }));
    for (const task of tasks) server.set(task.id, task);
    show(tasks);
    const dialog = await askToDelete("Exam");
    await act(async () => { fireEvent.click(dialog.getByRole("button", { name: "Delete all 2 syllabus tasks" })); });
    await waitFor(() => expect(toast.mock.lastCall?.[0]).toBe("All syllabus tasks deleted."));
    expect(current.map(task => task.id)).toEqual(["Other"]);
    await pressUndo();
    expect(current.map(task => [task.id, !!task.completedAt]).sort()).toEqual([["Essay", true], ["Exam", false], ["Other", true]]);
  });

  async function deleteOnlySyllabus() {
    const exam = build("Exam", { syllabusImportBatchId: "s" + name });
    server.set(exam.id, exam);
    show([exam]);
    const dialog = await askToDelete("Exam");
    await act(async () => { fireEvent.click(dialog.getByRole("button", { name: /syllabus task/ })); });
    await waitFor(() => expect(toast).toHaveBeenCalled());
  }

  it.each([["the reload fails", () => { refuse = method => method === "GET" ? 500 : undefined; }], ["the reply was lost", () => { loseReply = true; }]])("offers Undo for a deleted syllabus when %s", async (_, breakIt) => {
    breakIt();
    await deleteOnlySyllabus();
    expect(toast.mock.lastCall?.[0]).toBe("All syllabus tasks deleted.");
    expect(current).toEqual([]);
    await pressUndo();
    expect(current.map(task => task.id)).toEqual(["Exam"]);
  });

  it.each([[200, "All syllabus tasks deleted. ", "warning"], [500, "We couldn't confirm that the syllabus tasks were deleted. Check your connection and try again. ", "error"]])("also says that an edit was refused when the deletion is answered with %i", async (status, message, severity) => {
    const other = build("Other-" + caseNumber);
    server.set(other.id, other);
    online = false;
    await updateTask({ ...other, title: "Renamed", updatedAt: ago(1) });
    online = true;
    refuse = method => method === "PUT" ? 400 : method === "DELETE" && status !== 200 ? status : undefined;
    await deleteOnlySyllabus();
    expect(toast.mock.lastCall?.slice(0, 2)).toEqual([message + "Some task changes could not be saved.", severity]);
    expect(!!toast.mock.lastCall?.[2]?.onAction).toBe(status === 200);
  });

  it.runIf(name !== "Plan")("says that a syllabus is gone when it was deleted while the question was open", async () => {
    show([build("Exam", { syllabusImportBatchId: "s" })]);
    await askToDelete("Exam");
    act(() => change([]));
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /syllabus task/ })); });
    expect(toast.mock.calls).toEqual([["This task was deleted.", "info"]]);
    expect(log).toEqual([]);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it.runIf(name !== "Plan")("keeps the next editor open when a cancelled syllabus deletion ends", async () => {
    let finish: (() => void) | undefined;
    const tasks = [build("Exam", { syllabusImportBatchId: "s" }), build("Other")];
    for (const task of tasks) server.set(task.id, task);
    show([tasks[0]]);
    const dialog = await askToDelete("Exam");
    hold = method => method === "DELETE" ? new Promise<void>(resolve => { finish = resolve; }) : undefined;
    fireEvent.click(dialog.getByRole("button", { name: /syllabus task/ }));
    await waitFor(() => expect(finish).toBeDefined());
    fireEvent.click(dialog.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.getAllByRole("dialog")).toHaveLength(1));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    act(() => change(tasks));
    if (name === "Day") fireEvent.click(screen.getByRole("button", { name: "Details for Other" }));
    fireEvent.click(screen.getByRole("button", { name: name === "Day" ? "Edit" : "Other" }));
    const title = within(await screen.findByRole("dialog")).getByDisplayValue("Other");
    fireEvent.change(title, { target: { value: "Typed" } });
    await act(async () => { finish!(); await new Promise(resolve => setTimeout(resolve, 20)); });
    expect(toast.mock.lastCall?.[0]).toBe("All syllabus tasks deleted.");
    expect(screen.getByDisplayValue("Typed")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save" })).toBeInTheDocument();
  });

  it("says so when a syllabus was not deleted", async () => {
    refuse = method => method === "DELETE" ? 500 : undefined;
    await deleteOnlySyllabus();
    expect(toast.mock.calls).toEqual([[i18n.t("toast.syllabusDeleteFailed"), "error"]]);
    expect(current.map(task => task.id)).toEqual(["Exam"]);
  });
});

describe("the whole app", () => {
  const undoButton = () => screen.findByRole("button", { name: "Undo" });
  async function open(tasks: Task[]) {
    for (const task of tasks) server.set(task.id, task);
    renderWithProviders(<App />, "/");
    fireEvent.click(await screen.findByRole("button", { name: "Details for " + tasks[0].title }));
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    return within(await screen.findByRole("dialog"));
  }

  it("brings a task back from another page and keeps it after a reload", async () => {
    const task = build("App-" + caseNumber);
    fireEvent.click((await open([task])).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(server.get(task.id)?.deletedAt).toBeDefined());
    fireEvent.click((await screen.findAllByRole("link", { name: "Settings" }))[0]);
    fireEvent.click(await undoButton());
    await waitFor(() => expect(server.get(task.id)?.deletedAt).toBeUndefined());
    expect(await listed()).toEqual([task.title]);
  });

  it("deletes everything of one action under one id", async () => {
    const old = [0, 1].map(index => build(`Old-${caseNumber}-${index}`, { date: "2026-01-05", beginDate: "2026-01-05" }));
    for (const task of old) server.set(task.id, task);
    renderWithProviders(<App />, "/");
    fireEvent.click(await screen.findByRole("button", { name: "Old unfinished (2)" }));
    fireEvent.click(screen.getByRole("button", { name: "Clear all" }));
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect([...server.values()].every(task => task.deletedAt)).toBe(true));
    const ids = [...server.values()].map(task => task.deletionId);
    expect(ids[0]).toBeTruthy();
    expect(ids[1]).toBe(ids[0]);
    fireEvent.click(await undoButton());
    await waitFor(() => expect([...server.values()].some(task => task.deletedAt)).toBe(false));
  });

  it.each(["/", "/week"])("shows the next account no Undo when a syllabus deletion on %s ends after logout", async route => {
    let finish: (() => void) | undefined;
    const exam = build("Exam-" + caseNumber, { syllabusImportBatchId: "s" });
    server.set(exam.id, exam);
    renderWithProviders(<App />, route);
    if (route === "/") {
      fireEvent.click(await screen.findByRole("button", { name: "Details for " + exam.title }));
      fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    } else {
      fireEvent.click(await screen.findByRole("button", { name: exam.title }, { timeout: 4000 }));
      fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Delete" }));
    }
    hold = method => method === "DELETE" ? new Promise<void>(resolve => { finish = resolve; }) : undefined;
    fireEvent.click(await screen.findByRole("button", { name: /Delete all .*syllabus task/ }));
    await waitFor(() => expect(finish).toBeDefined());
    fireEvent.click(screen.getAllByRole("link", { name: "Settings", hidden: true })[0]);
    vi.stubGlobal("location", { ...window.location, reload: vi.fn() });
    fireEvent.click(await screen.findByRole("button", { name: "Logout", hidden: true }, { timeout: 4000 }));
    await waitFor(() => expect(window.location.reload).toHaveBeenCalledOnce());
    const own = build("Bob-" + caseNumber);
    server = new Map([[own.id, own]]);
    fireEvent.change(await screen.findByLabelText(/^Username/), { target: { value: "bob" } });
    fireEvent.change(screen.getByLabelText(/^Password/), { target: { value: "synthetic-pass" } });
    fireEvent.submit(screen.getByLabelText(/^Password/).closest("form")!);
    await waitFor(() => expect(screen.queryByLabelText(/^Username/)).not.toBeInTheDocument());
    fireEvent.click(screen.getAllByRole("link", { name: route === "/" ? "Plan" : "Calendar", hidden: true })[0]);
    await screen.findByRole("button", { name: route === "/" ? "Details for " + own.title : own.title }, { timeout: 4000 });
    log = [];
    await act(async () => { finish!(); await new Promise(resolve => setTimeout(resolve, 50)); });
    expect(screen.queryByRole("button", { name: "Undo" })).not.toBeInTheDocument();
    expect(screen.queryByText(/syllabus tasks/)).not.toBeInTheDocument();
    expect(log).toEqual([]);
    expect([...server.keys()]).toEqual([own.id]);
  });
});
