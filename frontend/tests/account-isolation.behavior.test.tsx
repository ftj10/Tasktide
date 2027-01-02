// INPUT: unsent changes, two accounts, one browser
// OUTPUT: behavior coverage for changing the signed-in account
// EFFECT: Verifies one account's changes are never sent, stored or shown under another account
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import dayjs from "dayjs";
import { beforeEach, expect, it, vi } from "vitest";

let App: typeof import("../src/App").default;
let TextChangesDialog: typeof import("../src/components/TextChangesDialog").TextChangesDialog;
import { loadDraft } from "../src/app/changePrompt";
import { loadUnfinished, saveUnfinished } from "../src/app/syllabusUnfinished";
import { LATEST_RELEASE_ID } from "../src/app/releaseNotes";
let { addSavedAccount, canSend, createTask, saveReminder, passwordChanged, loadCachedReminders, loadReminders, resumeTaskSync, setAuth } = await import("../src/app/storage");
import i18n from "../src/i18n";
import type { ShowToast } from "../src/app/toast";
import type { Reminder, Task } from "../src/types";
import { renderWithProviders } from "./test-utils";
import { limitStorage } from "./limitedStorage";
import { setScreenWidth } from "./setup";

const QUEUE = "tasktide_tasks_sync_queue_v1";
const CACHE = "tasktide_tasks_cache_v1";
const now = new Date().toISOString();
const buildTask = (title: string): Task => ({ id: title, title, type: "ONCE", date: dayjs().format("YYYY-MM-DD"), createdAt: now, updatedAt: now });
const buildReminder = (title: string): Reminder => ({ id: title, title, content: "", emergency: 5, done: false, createdAt: now, updatedAt: now });

let week: { tasks: Task[]; setTasks: (tasks: Task[]) => void; reloadTasks?: () => Promise<void> };
let reminderPage: { setReminders: (reminders: Reminder[]) => void; showToast: ShowToast };
let cookie = "ann";
let switchStatus = 200;
let stored: Task[] = [];
let sent: string[] = [];
let finishFirst: (() => void) | undefined;
let holdSwitch: Promise<void> | undefined;

vi.mock("../src/pages/WeekPage", () => ({ WeekPage: (props: typeof week) => { week = props; return <p>Week page</p>; } }));
vi.mock("../src/pages/ReminderPage", () => ({ ReminderPage: (props: typeof reminderPage) => { reminderPage = props; return <p>Reminder page</p>; } }));

beforeEach(async () => {
  vi.resetModules();
  ({ default: App } = await import("../src/App"));
  ({ TextChangesDialog } = await import("../src/components/TextChangesDialog"));
  ({ addSavedAccount, canSend, createTask, saveReminder, passwordChanged, loadCachedReminders, loadReminders, resumeTaskSync, setAuth } = await import("../src/app/storage"));
  localStorage.clear();
  resumeTaskSync();
  localStorage.setItem("tasktide:onboarding:v1.18.4", "done");
  for (const name of ["ann", "bob"]) localStorage.setItem("release-notes-seen:" + name, LATEST_RELEASE_ID);
  setScreenWidth(1024);
  await i18n.changeLanguage("en");
  cookie = "ann";
  switchStatus = 200;
  stored = [buildTask("Saved")];
  sent = [];
  finishFirst = undefined;
  holdSwitch = undefined;
  setAuth("ann");
  vi.stubGlobal("fetch", vi.fn(async (url: string, options: RequestInit = {}) => {
    if (url.endsWith("/session")) return Response.json({ username: cookie, role: "USER" });
    if (url.endsWith("/login")) return Response.json({ username: cookie, role: "USER" });
    if (url.endsWith("/account-switch")) {
      if (switchStatus !== 200) return Response.json({}, { status: switchStatus });
      cookie = "bob";
      await holdSwitch;
      return Response.json({ username: "bob", role: "USER" });
    }
    if (options.method === "POST" && /\/(tasks|reminders)(\?|$)/.test(url)) {
      sent.push(cookie + ":" + JSON.parse(String(options.body)).title);
      if (sent.length === 1) await new Promise<void>(resolve => { finishFirst = resolve; });
      return Response.json({});
    }
    if (url.endsWith("/tasks")) return Response.json(cookie === "ann" ? stored : []);
    return Response.json(url.endsWith("/reminders") ? [] : {});
  }));
});

const settle = () => act(async () => { finishFirst?.(); await new Promise(resolve => setTimeout(resolve, 50)); });

async function openWeekWithTwoWaitingTasks() {
  renderWithProviders(<App />, "/week");
  await screen.findByText("Week page");
  await waitFor(() => expect(week.tasks).toHaveLength(1));
  act(() => week.setTasks([...week.tasks, buildTask("First")]));
  await waitFor(() => expect(finishFirst).toBeDefined());
  act(() => week.setTasks([...week.tasks, buildTask("Second")]));
}

async function switchToBob() {
  addSavedAccount("bob", "token");
  fireEvent.click(screen.getAllByRole("link", { name: "Settings" })[0]);
  fireEvent.click(await screen.findByRole("button", { name: "Switch Account" }, { timeout: 4000 }));
  fireEvent.click(await screen.findByRole("button", { name: "bob" }));
}

it("sends both tabs' additions after one tab evicts the copy without warning the other tab", async () => {
  stored[0].description = "x".repeat(5000);
  const first = renderWithProviders(<App />, "/week");
  await screen.findByText("Week page");
  const a = week;
  vi.resetModules();
  const { default: SecondApp } = await import("../src/App");
  const second = renderWithProviders(<SecondApp />, "/week");
  await waitFor(() => expect(screen.getAllByText("Week page")).toHaveLength(2));
  const b = week;
  expect(b.setTasks).not.toBe(a.setTasks);
  const refused = "This device's storage is full. TaskTide can't keep your tasks for offline use right now.";
  const offline = vi.fn().mockRejectedValue(new TypeError("offline"));
  const online = fetch;
  vi.stubGlobal("fetch", offline);
  const write = limitStorage(0);
  try {
    await act(async () => { a.setTasks([...a.tasks, buildTask("First")]); });
    expect(localStorage.getItem(CACHE + ":ann")).toBeNull();
    expect(first.container).toHaveTextContent(refused);
    expect(second.container).not.toHaveTextContent(refused);
    await act(async () => { b.setTasks([...b.tasks, buildTask("Second")]); });
    expect(JSON.parse(localStorage.getItem(QUEUE + ":ann")!)).toMatchObject([
      { task: { title: "First" } }, { task: { title: "Second" } },
    ]);
    expect(localStorage.getItem(CACHE + ":ann")).toBeNull();
    first.unmount();
    vi.stubGlobal("fetch", async (url: string, options?: RequestInit) => {
      const response = await online(url, options);
      if (url === "/api/tasks" && options?.method === "POST") stored.push(JSON.parse(String(options.body)));
      return response;
    });
    fireEvent(window, new Event("online"));
    await waitFor(() => expect(finishFirst).toBeDefined());
    await settle();
    expect(sent).toEqual(["ann:First", "ann:Second"]);
    expect(week.tasks.map(task => task.title)).toEqual(["Saved", "First", "Second"]);
    expect(localStorage.getItem(QUEUE + ":ann")).toBeNull();
    expect(localStorage.getItem(CACHE + ":ann")).toBeNull();
    second.unmount();
    vi.stubGlobal("fetch", offline);
    renderWithProviders(<SecondApp />, "/week");
    expect(await screen.findByText("Not all of your tasks could be loaded. Check your connection.")).toBeVisible();
    expect(screen.queryByText(refused)).toBeNull();
    await screen.findByText("Week page");
    expect(week.tasks).toEqual([]);
  } finally {
    write.mockRestore();
  }
});

it("keeps a waiting task for its account when switching accounts", async () => {
  await openWeekWithTwoWaitingTasks();
  await switchToBob();
  await waitFor(() => expect(cookie).toBe("bob"));
  await settle();
  expect(sent).toEqual(["ann:First"]);
  expect(localStorage.getItem(QUEUE + ":ann")).toContain("Second");
  expect(localStorage.getItem(QUEUE + ":bob")).toBeNull();
});

it("keeps Settings locked without notifying listeners after a successful switch", async () => {
  const { isAccountBusy, subscribeToAccountChanges } = await import("../src/app/storage");
  let finish!: () => void;
  holdSwitch = new Promise(resolve => { finish = resolve; });
  const reload = vi.fn();
  vi.stubGlobal("location", { ...window.location, reload });
  renderWithProviders(<App />, "/week");
  await screen.findByText("Week page");
  await switchToBob();
  await waitFor(() => expect(cookie).toBe("bob"));
  const listener = vi.fn();
  const unsubscribe = subscribeToAccountChanges(listener);
  vi.mocked(fetch).mockClear();
  await act(async () => finish());
  unsubscribe();
  expect(reload).toHaveBeenCalledOnce();
  expect(isAccountBusy()).toBe(true);
  expect(listener).not.toHaveBeenCalled();
  expect(fetch).not.toHaveBeenCalled();
});

it("sends nothing while an account switch is waiting for its answer", async () => {
  let answerSwitch!: () => void;
  holdSwitch = new Promise(resolve => { answerSwitch = resolve; });
  await openWeekWithTwoWaitingTasks();
  await switchToBob();
  await waitFor(() => expect(cookie).toBe("bob"));
  await settle();
  expect(sent).toEqual(["ann:First"]);
  await act(async () => answerSwitch());
});

it("stores an edit made between the switch and the page reload under the old account", async () => {
  await openWeekWithTwoWaitingTasks();
  const setTasks = week.setTasks;
  await switchToBob();
  await waitFor(() => expect(localStorage.getItem("tasktide_username")).toBe("bob"));
  await act(async () => setTasks([buildTask("Saved"), buildTask("Last moment")]));
  await settle();
  expect(sent).toEqual(["ann:First"]);
  expect(localStorage.getItem(QUEUE + ":ann")).toContain("Last moment");
  expect(localStorage.getItem(QUEUE + ":bob")).toBeNull();
  expect(localStorage.getItem(CACHE + ":bob")).toBeNull();
});

it("shows the saved tasks when the login turns out to be expired while starting", async () => {
  localStorage.setItem(CACHE + ":ann", JSON.stringify([buildTask("Saved")]));
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    if (url.endsWith("/session")) throw new TypeError("offline");
    return Response.json({}, { status: 401 });
  }));
  renderWithProviders(<App />, "/week");
  await screen.findByText("Week page");
  await waitFor(() => expect(week.tasks.map(task => task.title)).toEqual(["Saved"]));
});

it("sends the waiting task when the account switch is refused", async () => {
  switchStatus = 401;
  await openWeekWithTwoWaitingTasks();
  await switchToBob();
  await waitFor(() => expect(fetch).toHaveBeenCalledWith(expect.stringContaining("/account-switch"), expect.anything()));
  await settle();
  await waitFor(() => expect(sent).toEqual(["ann:First", "ann:Second"]));
});

it("does not use another account that signed in from a second window", async () => {
  renderWithProviders(<App />, "/week");
  await screen.findByText("Week page");
  await waitFor(() => expect(week.tasks).toHaveLength(1));
  cookie = "bob";
  localStorage.setItem("tasktide_username", "bob");
  act(() => week.setTasks([...week.tasks, buildTask("Late edit")]));
  await settle();
  expect(sent).toEqual([]);
  expect(localStorage.getItem(QUEUE + ":ann")).toContain("Late edit");
  expect(localStorage.getItem(CACHE + ":bob")).toBeNull();
});

it.each(["logout", "expiry"])("does not send a waiting reminder as the next account after %s", async ending => {
  renderWithProviders(<App />, "/reminders");
  await screen.findByText("Reminder page");
  act(() => reminderPage.setReminders([buildReminder("One")]));
  await waitFor(() => expect(finishFirst).toBeDefined());
  act(() => reminderPage.setReminders([buildReminder("One"), buildReminder("Two")]));
  if (ending === "expiry") {
    vi.mocked(fetch).mockResolvedValueOnce(new Response(null, { status: 401 }));
    await act(async () => { await (await import("../src/app/storage")).loadHelpQuestions(); });
    expect(canSend()).toBe(false);
    await settle();
    expect(sent).toEqual(["ann:One"]);
  } else {
    fireEvent.click(screen.getAllByRole("link", { name: "Settings" })[0]);
    vi.stubGlobal("location", { ...window.location, reload: vi.fn() });
    fireEvent.click(await screen.findByRole("button", { name: "Logout" }, { timeout: 4000 }));
    expect(sent).toEqual(["ann:One"]);
    await settle();
    expect(sent).toEqual(["ann:One", "ann:Two"]);
    await waitFor(() => expect(window.location.reload).toHaveBeenCalledOnce());
  }
  cookie = "bob";
  setAuth("bob");
  await settle();
  await loadReminders();
  expect(sent).toEqual(ending === "expiry" ? ["ann:One"] : ["ann:One", "ann:Two"]);
  expect(loadCachedReminders()).toEqual([]);
  cookie = "ann";
  setAuth("ann");
  expect(loadCachedReminders()).toEqual(ending === "expiry" ? [buildReminder("One"), buildReminder("Two")] : []);
  await loadReminders();
  await loadReminders();
  expect(sent).toEqual(ending === "expiry" ? ["ann:One", "ann:One", "ann:Two"] : ["ann:One", "ann:Two"]);
});

it("reads the tasks again when they changed during a reload", async () => {
  renderWithProviders(<App />, "/week");
  await screen.findByText("Week page");
  await waitFor(() => expect(week.tasks).toHaveLength(1));
  const answer = vi.mocked(fetch).getMockImplementation()!;
  let finishRead: (() => void) | undefined;
  vi.stubGlobal("fetch", vi.fn(async (url: string, options: RequestInit = {}) => {
    const response = await answer(url, options);
    if (url.endsWith("/tasks") && !finishRead) await new Promise<void>(resolve => { finishRead = resolve; });
    return response;
  }));
  fireEvent(window, new Event("focus"));
  await waitFor(() => expect(finishRead).toBeDefined());
  stored = [...stored, buildTask("Imported")];
  await act(async () => { const reloading = week.reloadTasks!(); finishRead!(); await reloading; });
  expect(week.tasks.map(task => task.title)).toContain("Imported");
});

const CALENDAR = ["BEGIN:VCALENDAR", "BEGIN:VEVENT", "UID:x", "DTSTART:20260420T090000", "SUMMARY:Imported", "END:VEVENT", "END:VCALENDAR"].join("\r\n");
const NOT_LOADED = "Your tasks could not be loaded, so nothing was imported. Try again.";
const pickCalendar = async () => fireEvent.change(await screen.findByLabelText("Import ICS file", undefined, { timeout: 4000 }),
  { target: { files: [new File([CALENDAR], "x.ics")] } });

function intercept(reads: () => Response | undefined) {
  const answer = globalThis.fetch;
  const batches: Task[][] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, options: RequestInit = {}) => {
    if (url.endsWith("/tasks/batch")) batches.push(JSON.parse(String(options.body)).tasks);
    const read = url.endsWith("/tasks") && !options.method ? reads() : undefined;
    return read ?? answer(url, options);
  }));
  return batches;
}

it.each(["Settings", "Day"])("does not import on %s against a list that holds only a task added before any load", async page => {
  let failing = true;
  const tick = "2026-04-20T12:00:00.000Z";
  stored = [{ ...buildTask("Exam"), id: "ics-x", trackCompletion: false, completedAt: tick }];
  const batches = intercept(() => failing ? new Response(null, { status: 500 }) : undefined);
  renderWithProviders(<App />, "/week");
  await screen.findByText("Week page");
  act(() => week.setTasks([buildTask("Milk")]));
  await settle();
  act(() => { window.dispatchEvent(new Event("focus")); });
  await settle();
  fireEvent.click(screen.getAllByRole("link", { name: page })[0]);
  if (page === "Settings") fireEvent.click(await screen.findByRole("link", { name: /^Tasks/ }));
  await pickCalendar();
  expect(await screen.findByText(NOT_LOADED)).toBeInTheDocument();
  expect(batches).toEqual([]);
  expect(sent).toEqual(["ann:Milk"]);
  expect(JSON.parse(localStorage.getItem(CACHE + ":ann")!).map((task: Task) => task.title)).toEqual(["Milk"]);

  failing = false;
  await pickCalendar();
  fireEvent.click(await screen.findByRole("button", { name: "Import" }));
  const imported = () => batches.flat().concat(JSON.parse(localStorage.getItem(CACHE + ":ann")!)).find(task => task.title === "Imported");
  await waitFor(() => expect(imported()).toMatchObject({ id: "ics-x", trackCompletion: false, completedAt: tick }));
});

it("sends no write from Settings when the only event would pass its deadline, and names the task", async () => {
  stored = [{ ...buildTask("Exam"), id: "ics-x", date: "2026-04-01", beginDate: "2026-04-01", endDate: "2026-04-01", deadline: "2026-04-10" }];
  const batches = intercept(() => undefined);
  renderWithProviders(<App />, "/settings/tasks");
  await pickCalendar();
  fireEvent.click(await screen.findByRole("button", { name: "Import" }));
  expect(await screen.findByText(/Imported 0 tasks.*Not changed.*: Exam\./)).toBeInTheDocument();
  expect(batches).toEqual([]);
});

async function logOutAndSignInAsBob() {
  vi.stubGlobal("location", { ...window.location, reload: vi.fn() });
  fireEvent.click(await screen.findByRole("button", { name: "Logout", hidden: true }, { timeout: 4000 }));
  await settle();
  await waitFor(() => expect(window.location.reload).toHaveBeenCalledOnce());
  expect(screen.queryByText("Sign in again")).toBeNull();
  cookie = "bob";
  fireEvent.change(await screen.findByLabelText(/^Username/), { target: { value: "bob" } });
  fireEvent.change(screen.getByLabelText(/^Password/), { target: { value: "synthetic-pass" } });
  fireEvent.submit(screen.getByLabelText(/^Password/).closest("form")!);
  await waitFor(() => expect(screen.queryByLabelText(/^Username/)).not.toBeInTheDocument());
}

it("clears the offline copy warning when another account signs in after logout", async () => {
  const { saveCachedTasks } = await import("../src/app/storage");
  renderWithProviders(<App />, "/settings");
  await waitFor(() => expect(localStorage.getItem(CACHE + ":ann")).not.toBeNull());
  const write = limitStorage(0);
  try {
    act(() => { expect(saveCachedTasks([{ ...stored[0], description: "x".repeat(5000) }])).toBe(false); });
  } finally {
    write.mockRestore();
  }
  const refused = "This device's storage is full. TaskTide can't keep your tasks for offline use right now.";
  expect(screen.getByText(refused)).toBeVisible();
  localStorage.setItem(CACHE + ":bob", "[]");
  const answer = fetch;
  const readBobTasks = vi.fn().mockRejectedValue(new TypeError("offline"));
  vi.stubGlobal("fetch", (url: string, options?: RequestInit) =>
    cookie === "bob" && url === "/api/tasks" ? readBobTasks() : answer(url, options));
  await logOutAndSignInAsBob();
  fireEvent.click(screen.getAllByRole("link", { name: "Reminders" })[0]);
  expect(await screen.findByText("Reminder page")).toBeVisible();
  expect(readBobTasks).toHaveBeenCalledOnce();
  expect(localStorage.getItem("tasktide_username")).toBe("bob");
  expect(screen.queryByText(refused)).toBeNull();
});

it("does not import a waiting calendar file into the next account or show its message there", async () => {
  const batches = intercept(() => cookie === "ann" ? new Response(null, { status: 500 }) : undefined);
  renderWithProviders(<App />, "/week");
  await screen.findByText("Week page");
  act(() => week.setTasks([buildTask("Milk")]));
  await waitFor(() => expect(finishFirst).toBeDefined());
  fireEvent.click(screen.getAllByRole("link", { name: "Settings" })[0]);
  fireEvent.click(await screen.findByRole("link", { name: /^Tasks/ }));
  await pickCalendar();
  await logOutAndSignInAsBob();
  await settle();
  await settle();
  expect(batches).toEqual([]);
  expect(screen.queryByText(NOT_LOADED)).not.toBeInTheDocument();
});

it("ignores a late change of the first account after the next one signed in", async () => {
  intercept(() => undefined);
  renderWithProviders(<App />, "/week");
  await screen.findByText("Week page");
  await settle();
  const setTasksOfAnn = week.setTasks;
  fireEvent.click(screen.getAllByRole("link", { name: "Settings" })[0]);
  await logOutAndSignInAsBob();
  await settle();
  sent.length = 0;
  act(() => setTasksOfAnn([buildTask("Private")]));
  await settle();
  expect(sent).toEqual([]);
  expect(localStorage.getItem(CACHE + ":bob") ?? "").not.toContain("Private");
});

it.each([200, 500])("does not show the next account the result of an import answered with %i after logout", async status => {
  let answerImport: (() => void) | undefined;
  const answer = globalThis.fetch;
  vi.stubGlobal("fetch", vi.fn(async (url: string, options: RequestInit = {}) => {
    if (!url.endsWith("/tasks/batch")) return answer(url, options);
    await new Promise<void>(resolve => { answerImport = resolve; });
    return Response.json({}, { status });
  }));
  renderWithProviders(<App />, "/settings/tasks");
  await pickCalendar();
  fireEvent.click(await screen.findByRole("button", { name: "Import" }));
  await waitFor(() => expect(answerImport).toBeDefined());
  await logOutAndSignInAsBob();
  await act(async () => { answerImport!(); await new Promise(resolve => setTimeout(resolve, 50)); });
  expect(screen.queryByText(/x\.ics/)).not.toBeInTheDocument();
});

it.each(["/day", "/settings/tasks"])("drops an import on %s whose file was still being read at logout", async route => {
  const batches = intercept(() => undefined);
  renderWithProviders(<App />, route);
  let finishReading: ((text: string) => void) | undefined;
  const file = new File([CALENDAR], "x.ics");
  file.text = () => new Promise<string>(resolve => { finishReading = resolve; });
  fireEvent.change(await screen.findByLabelText("Import ICS file", undefined, { timeout: 4000 }), { target: { files: [file] } });
  if (route === "/day") fireEvent.click(screen.getAllByRole("link", { name: "Settings" })[0]);
  await logOutAndSignInAsBob();
  await settle();
  await act(async () => { finishReading!(CALENDAR); await new Promise(resolve => setTimeout(resolve, 50)); });
  expect(batches).toEqual([]);
  expect(sent).toEqual([]);
  expect(localStorage.getItem(CACHE + ":bob") ?? "[]").toBe("[]");
  expect(screen.queryByText(NOT_LOADED)).not.toBeInTheDocument();
});

it("lets the next account import and see its own message", async () => {
  const batches = intercept(() => undefined);
  renderWithProviders(<App />, "/settings/tasks");
  await logOutAndSignInAsBob();
  await pickCalendar();
  fireEvent.click(await screen.findByRole("button", { name: "Import" }));
  expect(await screen.findByText(/x\.ics/)).toBeInTheDocument();
  expect(batches).toHaveLength(1);
});

it.each(["file", "answer"])("loads no tasks on the sign-in page when the %s of an earlier import arrives there", async late => {
  let finish: (() => void) | undefined;
  let reads = 0;
  const answer = globalThis.fetch;
  vi.stubGlobal("fetch", vi.fn(async (url: string, options: RequestInit = {}) => {
    if (url.endsWith("/tasks") && !options.method) reads++;
    if (url.endsWith("/tasks/batch")) await new Promise<void>(resolve => { finish = resolve; });
    return answer(url, options);
  }));
  renderWithProviders(<App />, "/settings/tasks");
  const file = new File([CALENDAR], "x.ics");
  if (late === "file") file.text = () => new Promise<string>(resolve => { finish = () => resolve(CALENDAR); });
  fireEvent.change(await screen.findByLabelText("Import ICS file", undefined, { timeout: 4000 }), { target: { files: [file] } });
  if (late === "answer") fireEvent.click(await screen.findByRole("button", { name: "Import" }));
  await waitFor(() => expect(finish).toBeDefined());
  vi.stubGlobal("location", { ...window.location, reload: vi.fn() });
  fireEvent.click(await screen.findByRole("button", { name: "Logout", hidden: true }, { timeout: 4000 }));
  await settle();
  await waitFor(() => expect(window.location.reload).toHaveBeenCalledOnce());
  await screen.findByLabelText(/^Username/);
  reads = 0;
  await act(async () => { finish!(); await new Promise(resolve => setTimeout(resolve, 50)); });
  expect(reads).toBe(0);
});

it("sends no import once an account switch has started", async () => {
  addSavedAccount("bob", "token");
  let release: (() => void) | undefined;
  let hold = false;
  const batches = intercept(() => undefined);
  const answer = globalThis.fetch;
  vi.stubGlobal("fetch", vi.fn(async (url: string, options: RequestInit = {}) => {
    if (hold && url.endsWith("/tasks") && !options.method) await new Promise<void>(resolve => { release = resolve; });
    return answer(url, options);
  }));
  renderWithProviders(<App />, "/settings/tasks");
  await screen.findByLabelText("Import ICS file", undefined, { timeout: 4000 });
  await settle();
  hold = true;
  await pickCalendar();
  await waitFor(() => expect(release).toBeDefined());
  await switchToBob();
  await waitFor(() => expect(cookie).toBe("bob"));
  await act(async () => { release!(); await new Promise(resolve => setTimeout(resolve, 50)); });
  expect(batches).toEqual([]);
});

it("still imports while offline into an account whose saved list is empty", async () => {
  localStorage.setItem(CACHE + ":ann", "[]");
  intercept(() => new Response(null, { status: 500 }));
  renderWithProviders(<App />, "/day");
  await pickCalendar();
  fireEvent.click(await screen.findByRole("button", { name: "Import" }));
  await waitFor(() => expect(sent).toEqual(["ann:Imported"]));
  await settle();
});

it("keeps the saved account on a temporary switch failure", async () => {
  switchStatus = 503;
  renderWithProviders(<App />, "/week");
  await screen.findByText("Week page");
  await switchToBob();
  expect(await screen.findByText("Account switch failed")).toBeVisible();
  expect(screen.queryByRole("button", { name: /Re-add/ })).toBeNull();
  expect(localStorage.getItem("savedAccounts")).toContain("bob");
});

it("ignores late connections and a late refusal after signing in as the same user", async () => {
  const answer = vi.mocked(fetch).getMockImplementation()!;
  let connections!: (response: Response) => void;
  let refuse!: (response: Response) => void;
  vi.stubGlobal("fetch", vi.fn(async (url: string, options: RequestInit) => {
    if (url.endsWith("/account-connections")) return new Promise(resolve => { connections = resolve; });
    if (url.endsWith("/reminders")) return new Promise(resolve => { refuse = resolve; });
    return answer(url, options);
  }));
  renderWithProviders(<App />, "/week");
  await screen.findByText("Week page");
  setAuth("ann");
  await act(async () => {
    connections(Response.json({ connections: [{ username: "bob", switchToken: "old" }] }));
    refuse(new Response(null, { status: 403 }));
  });
  expect(localStorage.getItem("tasktide_username")).toBe("ann");
  expect(localStorage.getItem("savedAccounts")).toBeNull();
});

async function signIn(name: string) {
  cookie = name;
  fireEvent.change(await screen.findByLabelText(/^Username/), { target: { value: name } });
  fireEvent.change(screen.getByLabelText(/^Password/), { target: { value: "synthetic-pass" } });
  fireEvent.submit(screen.getByLabelText(/^Password/).closest("form")!);
  await screen.findByText("Week page");
}

it.each(["en", "zh"])("keeps the current page and offers sign-in after refusal in %s", async language => {
  await i18n.changeLanguage(language);
  setScreenWidth(320);
  renderWithProviders(<App />, "/week");
  await screen.findByText("Week page");
  vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 403 })));
  await act(async () => { await loadReminders().catch(() => {}); });
  expect(screen.getByText("Week page")).toBeVisible();
  expect(week.tasks.map(task => task.title)).toEqual(["Saved"]);
  expect(screen.getByText(language === "en" ? "You have been signed out. Your changes are kept on this device."
    : "你已退出登录。你的改动保存在这台设备上。")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: language === "en" ? "Sign in again" : "重新登录" }));
  expect(await screen.findByRole("textbox")).toBeVisible();
  expect(fetch).not.toHaveBeenCalledWith(expect.stringMatching(/logout|subscriptions/), expect.anything());
});

it.each([false, true])("replays waiting edits once for their owner, another login and reload = %s", async other => {
  const answer = globalThis.fetch;
  const view = renderWithProviders(<App />, "/week");
  await screen.findByText("Week page");
  vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("offline"); }));
  act(() => week.setTasks([...week.tasks, buildTask("Offline")]));
  fireEvent.click(screen.getAllByRole("link", { name: "Reminders" })[0]);
  await screen.findByText("Reminder page");
  act(() => reminderPage.setReminders([buildReminder("Note")]));
  await settle();
  fireEvent.click(screen.getAllByRole("link", { name: "Calendar" })[0]);
  await screen.findByText("Week page");
  saveUnfinished("ann", { wizardStep: "upload", pasteText: "Exam", extractedText: "Exam",
    studyPreferences: "", drafts: [], savedAt: Date.now() });
  const dialog = renderWithProviders(<TextChangesDialog tasks={week.tasks} getTasks={() => week.tasks}
    setTasks={week.setTasks} today={dayjs().format("YYYY-MM-DD")} onExited={vi.fn()} />);
  const words = screen.getByRole("textbox", { name: "What do you want to add or change?" });
  fireEvent.change(words, { target: { value: "Study" } });
  vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 401 })));
  await act(async () => { await loadReminders().catch(() => {}); });
  fireEvent.change(words, { target: { value: "Study on Friday" } });
  dialog.unmount();
  expect(week.tasks.map(task => task.title)).toContain("Offline");
  if (other) {
    view.unmount();
    renderWithProviders(<App />, "/week");
    await screen.findByLabelText(/^Username/);
    vi.stubGlobal("fetch", answer);
    await signIn("bob");
    expect(week.tasks).toEqual([]);
    expect(loadUnfinished("bob")).toBeNull();
    expect(loadDraft("bob")).toBeNull();
    expect(loadCachedReminders()).toEqual([]);
    expect(sent).toEqual([]);
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 403 })));
    await act(async () => { await loadReminders().catch(() => {}); });
  }
  fireEvent.click(screen.getByRole("button", { name: "Sign in again" }));
  vi.stubGlobal("fetch", answer);
  const login = signIn("ann");
  await waitFor(() => expect(finishFirst).toBeDefined());
  await settle();
  await login;
  fireEvent(window, new Event("focus"));
  await settle();
  expect(sent.sort()).toEqual(["ann:Note", "ann:Offline"]);
  expect(loadDraft("ann")?.words).toBe("Study on Friday");
  expect(loadUnfinished("ann")?.pasteText).toBe("Exam");
  expect(screen.queryByText("Sign in again")).toBeNull();
});

it("shows nothing of a reminder left open by the account before", async () => {
  renderWithProviders(<App />, "/week");
  await screen.findByText("Week page");
  fireEvent.click(screen.getAllByRole("link", { name: "Reminders" })[0]);
  await screen.findByText("Reminder page");
  const { showToast } = reminderPage;
  const draft = () => act(() => showToast("Not saved", "warning",
    { copyFallbackText: "Private text", actionLabel: "Copy my text", onAction: vi.fn() }));
  draft();
  expect(await screen.findByText("Not saved")).toBeVisible();
  const answer = globalThis.fetch;
  vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 403 })));
  await act(async () => { await loadReminders().catch(() => {}); });
  fireEvent.click(screen.getByRole("button", { name: "Sign in again" }));
  await screen.findByLabelText(/^Username/);
  draft();
  vi.stubGlobal("fetch", answer);
  cookie = "bob";
  fireEvent.change(screen.getByLabelText(/^Username/), { target: { value: "bob" } });
  fireEvent.change(screen.getByLabelText(/^Password/), { target: { value: "synthetic-pass" } });
  fireEvent.submit(screen.getByLabelText(/^Password/).closest("form")!);
  await screen.findByText("Reminder page");
  await settle();
  expect(screen.queryByText("Not saved")).toBeNull();
});

it("ignores a switch response after another sign-in", async () => {
  let finish!: () => void;
  holdSwitch = new Promise(resolve => { finish = resolve; });
  const reload = vi.fn();
  vi.stubGlobal("location", { ...window.location, reload });
  const view = renderWithProviders(<App />, "/week");
  await screen.findByText("Week page");
  await switchToBob();
  await waitFor(() => expect(cookie).toBe("bob"));
  await createTask(buildTask("Waiting"));
  await saveReminder(buildReminder("Waiting reminder"));
  expect(localStorage.getItem(QUEUE + ":ann")).toContain("Waiting");
  expect(loadCachedReminders().map(row => row.title)).toContain("Waiting reminder");
  setAuth("ann");
  vi.mocked(fetch).mockClear();
  await act(async () => finish());
  expect(fetch).not.toHaveBeenCalled();
  resumeTaskSync();
  await settle();
  expect(fetch).not.toHaveBeenCalled();
  expect(canSend()).toBe(false);
  expect(localStorage.getItem("tasktide_username")).toBeNull();
  expect(localStorage.getItem("tasktide_user_role")).toBeNull();
  expect(reload).toHaveBeenCalledOnce();
  view.unmount();
  vi.resetModules();
  const { default: RestartedApp } = await import("../src/App");
  vi.mocked(fetch).mockRejectedValueOnce(new TypeError("offline"));
  renderWithProviders(<RestartedApp />, "/week");
  expect(await screen.findByRole("textbox")).toBeVisible();
  await settle();
  expect(fetch).toHaveBeenCalledWith(expect.stringContaining("/session"), expect.anything());
  expect(sent).toEqual([]);
  expect(localStorage.getItem(QUEUE + ":ann")).toContain("Waiting");
  expect(localStorage.getItem("tasktide_reminders_sync_queue_v1:ann")).toContain("Waiting reminder");
});

it("keeps open Settings fields on screen until the sign-in button is used", async () => {
  renderWithProviders(<App />, "/settings");
  await screen.findByText("Username: ann");
  const email = screen.getByLabelText(i18n.t("settings.email.address"));
  fireEvent.change(email, { target: { value: "ann@example.org" } });
  vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 401 })));
  await act(async () => { await loadReminders().catch(() => {}); });
  expect(screen.getByText("Username: ann")).toBeVisible();
  expect(screen.getByLabelText(i18n.t("settings.email.address"))).toHaveValue("ann@example.org");
  fireEvent.click(screen.getByRole("link", { name: /^Notifications/ }));
  expect(screen.getByText("On this device")).toBeVisible();
  fireEvent.click(screen.getByRole("link", { name: /^AI/ }));
  expect(screen.getByText(i18n.t("training.title"))).toBeVisible();
  expect(screen.getByRole("button", { name: "Sign in again" })).toBeVisible();
});

it("keeps drafts when another tab signs out and sends waiting edits on its return", async () => {
  renderWithProviders(<App />, "/week");
  await screen.findByText("Week page");
  const dialog = renderWithProviders(<TextChangesDialog tasks={week.tasks} getTasks={() => week.tasks}
    setTasks={week.setTasks} today={dayjs().format("YYYY-MM-DD")} onExited={vi.fn()} />);
  const key = "tasktide_username";
  localStorage.removeItem(key);
  fireEvent(window, new StorageEvent("storage", { key, oldValue: "ann" }));
  fireEvent.change(screen.getByRole("textbox", { name: "What do you want to add or change?" }),
    { target: { value: "Friday" } });
  dialog.unmount();
  expect(loadDraft("ann")?.words).toBe("Friday");
  expect(screen.getByText("Sign in again")).toBeVisible();
  act(() => week.setTasks([...week.tasks, buildTask("Waiting")]));
  await settle();
  expect(sent).toEqual([]);
  localStorage.setItem(key, "ann");
  fireEvent(window, new StorageEvent("storage", { key, newValue: "ann" }));
  await waitFor(() => expect(sent).toEqual(["ann:Waiting"]));
  await settle();
  expect(screen.queryByText("Sign in again")).toBeNull();
});

it.each(["refusal", "password", "failure"])("finishes a switch during a concurrent %s", async event => {
  let finish!: () => void;
  holdSwitch = new Promise(resolve => { finish = resolve; });
  const reload = vi.fn();
  vi.stubGlobal("location", { ...window.location, reload });
  renderWithProviders(<App />, "/week");
  await screen.findByText("Week page");
  let refuse!: (response: Response) => void;
  vi.mocked(fetch).mockImplementationOnce(() => new Promise(resolve => { refuse = resolve; }));
  const read = loadReminders().catch(() => {});
  await waitFor(() => expect(refuse).toBeDefined());
  if (event === "failure") vi.mocked(fetch).mockImplementation(async url => {
    if (String(url).endsWith("/account-switch")) {
      await holdSwitch;
      throw new TypeError("offline");
    }
    return Response.json({});
  });
  await switchToBob();
  await act(async () => {
    refuse(new Response(null, { status: event === "refusal" ? 403 : 200 }));
    await read;
    if (event !== "refusal") passwordChanged("ann");
    finish();
  });
  if (event === "failure") {
    expect(canSend()).toBe(true);
    expect(screen.getByRole("button", { name: "bob" })).not.toHaveAttribute("aria-disabled", "true");
  } else {
    expect(reload).toHaveBeenCalledOnce();
    expect(localStorage.getItem("tasktide_username")).toBe(event === "refusal" ? "bob" : null);
  }
});

it.each([320, 1200])("pins the sign-out message above the app bar at %i px", async width => {
  setScreenWidth(width);
  renderWithProviders(<App />, "/week");
  await screen.findByText("Week page");
  vi.mocked(fetch).mockResolvedValueOnce(new Response(null, { status: 401 }));
  await act(async () => { await loadReminders().catch(() => {}); });
  const alert = screen.getByText("Sign in again").closest('[role="alert"]')!;
  const header = alert.parentElement!;
  expect(header).toHaveStyle({ position: "sticky", top: "0px" });
  expect(header.firstElementChild).toBe(alert);
  expect(header.querySelector("header")).toBeTruthy();
  expect(getComputedStyle(header.parentElement!).overflowX).not.toBe("hidden");
});

it("can still switch to a second saved account after signing out of the first", async () => {
  addSavedAccount("ann", "first");
  addSavedAccount("bob", "second");
  const other = { [CACHE + ":bob"]: JSON.stringify([buildTask("Saved by Bob")]),
    [QUEUE + ":bob"]: JSON.stringify([{ type: "create", task: buildTask("Waiting for Bob") }]),
    "tasktide_text_changes_v1:bob": JSON.stringify({ savedAt: Date.now(), words: "Private" }) };
  const reload = vi.fn();
  vi.stubGlobal("location", { ...window.location, reload });
  renderWithProviders(<App />, "/settings");
  const button = await screen.findByRole("button", { name: "Logout" }, { timeout: 4000 });
  for (const [key, value] of Object.entries(other)) localStorage.setItem(key, value);
  fireEvent.click(button);
  await waitFor(() => expect(reload).toHaveBeenCalledOnce());
  expect(JSON.parse(localStorage.getItem("savedAccounts")!)).toEqual([{ username: "bob", switchToken: "second" }]);
  cookie = "eve";
  fireEvent.change(await screen.findByLabelText(/^Username/), { target: { value: "eve" } });
  fireEvent.change(screen.getByLabelText(/^Password/), { target: { value: "synthetic-pass" } });
  fireEvent.submit(screen.getByLabelText(/^Password/).closest("form")!);
  fireEvent.click(await screen.findByRole("button", { name: "Switch Account" }));
  fireEvent.click(await screen.findByRole("button", { name: "bob" }));
  await waitFor(() => expect(reload).toHaveBeenCalledTimes(2));
  expect(fetch).toHaveBeenCalledWith("/api/account-switch", expect.objectContaining({
    body: JSON.stringify({ username: "bob", switchToken: "second" }),
  }));
  expect(localStorage.getItem("tasktide_username")).toBe("bob");
  for (const [key, value] of Object.entries(other)) expect(localStorage.getItem(key)).toBe(value);
});

it.each(["success", "failure", "stale"])("settles a switch during another tab's sign-out on %s", async outcome => {
  const reload = vi.fn();
  vi.stubGlobal("location", { ...window.location, reload });
  renderWithProviders(<App />, "/week");
  await screen.findByText("Week page");
  const stamp = "tasktide_signing_out";
  const raw = JSON.stringify({ id: "other", time: Date.now() - (outcome === "stale" ? 10001 : 0) });
  localStorage.setItem(stamp, raw);
  await switchToBob();
  const switches = () => vi.mocked(fetch).mock.calls.filter(([url]) => url === "/api/account-switch");
  if (outcome !== "stale") {
    expect(switches()).toHaveLength(0);
    if (outcome === "success") {
      localStorage.removeItem("tasktide_username");
      localStorage.removeItem("tasktide_user_role");
      localStorage.setItem("tasktide_signed_out:ann", "1");
      fireEvent(window, new StorageEvent("storage", { key: "tasktide_username", oldValue: "ann" }));
      fireEvent(window, new StorageEvent("storage", { key: "tasktide_signed_out:ann", newValue: "1" }));
      expect(reload).toHaveBeenCalledOnce();
      expect(screen.queryByText(/You have been signed out/)).toBeNull();
    }
    localStorage.removeItem(stamp);
    await act(async () => { fireEvent(window, new StorageEvent("storage", { key: stamp })); });
  } else expect(localStorage.getItem(stamp)).toBe(raw);
  await waitFor(() => expect(reload).toHaveBeenCalledOnce());
  expect(switches()).toHaveLength(outcome === "success" ? 0 : 1);
  expect(localStorage.getItem("tasktide_username")).toBe(outcome === "success" ? null : "bob");
});

it("restores a linked switch token without restoring copies until the switch succeeds", async () => {
  const reload = vi.fn();
  vi.stubGlobal("location", { ...window.location, reload });
  const mark = "tasktide_signed_out:bob";
  const draft = "tasktide_text_changes_v1:bob";
  localStorage.setItem(mark, "1");
  localStorage.setItem(CACHE + ":bob", "old");
  localStorage.removeItem("tasktide_username");
  localStorage.removeItem("tasktide_user_role");
  const api = fetch;
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) =>
    url.endsWith("/account-connections") ? Response.json({ connections: [{ username: "bob", switchToken: "linked" }] }) : api(url, init))
    .mockResolvedValueOnce(new Response(null, { status: 401 })));
  const page = renderWithProviders(<App />, "/week");
  fireEvent.change(await screen.findByLabelText(/^Username/), { target: { value: "ann" } });
  fireEvent.change(screen.getByLabelText(/^Password/), { target: { value: "synthetic-pass" } });
  fireEvent.submit(screen.getByLabelText(/^Password/).closest("form")!);
  await screen.findByText("Week page");
  await waitFor(() => expect(localStorage.getItem("savedAccounts")).toContain("linked"));
  expect(localStorage.getItem(mark)).toBe("1");
  expect(localStorage.getItem(CACHE + ":bob")).toBeNull();
  fireEvent.click(screen.getAllByRole("link", { name: "Settings" })[0]);
  fireEvent.click(await screen.findByRole("button", { name: "Switch Account" }, { timeout: 4000 }));
  fireEvent.click(await screen.findByRole("button", { name: "bob" }));
  await waitFor(() => expect(reload).toHaveBeenCalledOnce());
  expect(fetch).toHaveBeenCalledWith("/api/account-switch", expect.objectContaining({
    body: JSON.stringify({ username: "bob", switchToken: "linked" }),
  }));
  expect(localStorage.getItem(mark)).toBeNull();
  page.unmount();
  vi.resetModules();
  const { default: Reopened } = await import("../src/App");
  renderWithProviders(<Reopened />, "/week");
  await screen.findByText("Week page");
  const { saveDraft } = await import("../src/app/changePrompt");
  saveDraft("bob", { words: "new", day: "2027-01-02", withTasks: false, step: "write", prompt: "", snapshot: null });
  fireEvent.focus(window);
  expect(reload).toHaveBeenCalledOnce();
  const storage = await import("../src/app/storage");
  await waitFor(() => expect(localStorage.getItem(CACHE + ":bob")).toBe("[]"));
  await storage.loadSession();
  expect(localStorage.getItem(CACHE + ":bob")).toBe("[]");
  expect(localStorage.getItem(draft)).toContain("new");
});
