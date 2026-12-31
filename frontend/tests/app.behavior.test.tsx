// INPUT: app shell with mocked storage and release-note state
// OUTPUT: behavior coverage for shell-level interactions
// EFFECT: Verifies top-level planner features such as localization continue to work after shell updates
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import dayjs from "dayjs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ts from "typescript";

import { ThemeProvider } from "@mui/material/styles";
import { lookThemes } from "../src/app/theme";
import i18n from "../src/i18n";
import { NOTIFICATION_HISTORY_KEY } from "../src/app/notificationHistory";
import { LATEST_RELEASE_ID } from "../src/app/releaseNotes";
import { useNavigate, useLocation, useNavigationType } from "react-router-dom";
import { WeekPage } from "../src/pages/WeekPage";
import { LookProvider } from "../src/components/LookProvider";
import App from "../src/App";
import appSource from "../src/App.tsx?raw";
import { renderWithProviders } from "./test-utils";
import { setScreenWidth } from "./setup";

const storageMocks = vi.hoisted(() => ({
  loadSession: vi.fn(),
  loadTasks: vi.fn(),
  loadReminders: vi.fn(),
  createTask: vi.fn(),
  updateTask: vi.fn(),
  deleteTask: vi.fn(),
  loadCachedReminders: vi.fn().mockReturnValue([]),
  saveReminder: vi.fn(),
  takeLostReminders: vi.fn().mockReturnValue([]),
  logoutUser: vi.fn(),
  addSavedAccount: vi.fn(),
}));

vi.mock("../src/app/storage", async () => {
  const actual = await vi.importActual<typeof import("../src/app/storage")>("../src/app/storage");
  return {
    ...actual,
    getUsername: () => "tom",
    loadSession: storageMocks.loadSession,
    loadTasks: storageMocks.loadTasks,
    loadReminders: storageMocks.loadReminders,
    createTask: storageMocks.createTask,
    updateTask: storageMocks.updateTask,
    deleteTask: storageMocks.deleteTask,
    loadCachedReminders: storageMocks.loadCachedReminders,
    saveReminder: storageMocks.saveReminder,
    takeLostReminders: storageMocks.takeLostReminders,
    logoutUser: storageMocks.logoutUser,
    addSavedAccount: storageMocks.addSavedAccount,
    rolloverIfNeeded: (tasks: unknown) => tasks,
  };
});

vi.mock("../src/pages/WeekPage", async importOriginal => {
  const actual = await importOriginal<typeof import("../src/pages/WeekPage")>();
  return { WeekPage: vi.fn(actual.WeekPage) };
});

const milk = { id: "milk", title: "Milk", type: "ONCE", date: "2026-04-26", createdAt: "2026-04-26T06:00:00.000Z", updatedAt: "2026-04-26T06:00:00.000Z" };

function storedLead() {
  return JSON.parse(localStorage.getItem("tasktide_notify:tom") ?? "{}").notifyBefore;
}

it("renders lazy components inside a chunk error boundary", () => {
  const source = ts.createSourceFile("App.tsx", appSource, ts.ScriptTarget.Latest, true);
  const lazyComponents = new Set<string>();
  const unprotected: string[] = [];

  function visit(node: ts.Node, insideBoundary = false) {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer &&
      ts.isCallExpression(node.initializer) && node.initializer.expression.getText(source) === "lazy") {
      lazyComponents.add(node.name.text);
    }
    if (ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node)) {
      const tag = (ts.isJsxElement(node) ? node.openingElement : node).tagName.getText(source);
      insideBoundary ||= tag === "ChunkErrorBoundary";
      if (!insideBoundary && lazyComponents.has(tag)) unprotected.push(tag);
    }
    ts.forEachChild(node, child => visit(child, insideBoundary));
  }

  visit(source);
  expect(unprotected).toEqual([]);
});

describe("App behavior", () => {
  beforeEach(async () => {
    localStorage.clear();
    localStorage.setItem("release-notes-seen:tom", LATEST_RELEASE_ID);
    setScreenWidth(1024);
    storageMocks.loadSession.mockReset().mockResolvedValue({ username: "tom", role: "USER" });
    storageMocks.loadTasks.mockReset().mockResolvedValue([]);
    storageMocks.loadReminders.mockReset().mockResolvedValue([]);
    storageMocks.createTask.mockReset().mockResolvedValue(undefined);
    storageMocks.updateTask.mockReset().mockResolvedValue(undefined);
    storageMocks.deleteTask.mockReset().mockResolvedValue(undefined);
    storageMocks.loadCachedReminders.mockReset().mockReturnValue([]);
    storageMocks.saveReminder.mockReset().mockResolvedValue(undefined);
    storageMocks.takeLostReminders.mockReset().mockReturnValue([]);
    storageMocks.logoutUser.mockReset();
    storageMocks.addSavedAccount.mockReset();
    await i18n.changeLanguage("en");
  });

  it.each([true, false])("waits for the admin role on a direct link, online = %s", async online => {
    let finish!: (profile: object) => void;
    storageMocks.loadSession.mockReturnValue(new Promise(resolve => { finish = resolve; }));
    const connection = vi.spyOn(navigator, "onLine", "get").mockReturnValue(online);
    if (!online) localStorage.setItem("tasktide_user_role", "ADMIN");
    function Address() { return <output data-testid="path">{useLocation().pathname}</output>; }
    try {
      renderWithProviders(<><Address /><App /></>, "/settings/admin");
      expect(screen.getByTestId("path")).toHaveTextContent("/settings/admin");
      expect(screen.queryByRole("heading", { name: "Admin" })).toBeNull();
      localStorage.setItem("tasktide_user_role", "ADMIN");
      await act(async () => finish({ username: "tom", role: "ADMIN" }));
      expect(await screen.findByRole("heading", { name: "Admin", level: 2 })).toBeVisible();
      expect(screen.getByTestId("path")).toHaveTextContent("/settings/admin");
    } finally {
      connection.mockRestore();
    }
  });

  it("opens Notifications directly and returns to just the Settings list", async () => {
    setScreenWidth(390);
    renderWithProviders(<App />, "/settings/notifications");
    expect(await screen.findByRole("heading", { level: 2, name: "Notifications" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Switch Account" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Back to Settings" }));
    expect(screen.getByRole("link", { name: /^Notifications/ })).toHaveFocus();
    expect(screen.queryByRole("heading", { level: 2 })).toBeNull();
    expect(screen.getByRole("button", { name: "Logout" })).toBeVisible();
  });

  it.each([
    [899, "/settings/notifications", "Settings", "settings"],
    [900, "/help", "Help Center", null],
    [390, "/stats", "Stats", "stats"],
    [320, "/day", "Calendar", "calendar"],
    [390, "/week", "Calendar", "calendar"],
    [390, "/month", "Calendar", "calendar"],
    [390, "/help", "Help Center", null],
    [390, "/reminders", "Reminders", "reminders"],
    [1024, "/reminders", "Reminders", "reminders"],
    [1024, "/admin/email", "Admin Email Broadcast", null],
    [390, "/unknown", "TaskTide", null],
  ] as const)("marks the right page and shows one heading at %i on %s", async (width, path, title, active) => {
    setScreenWidth(width);
    renderWithProviders(<App />, path);
    await waitFor(() => expect(document.querySelector("main")).toBeInTheDocument());
    for (const device of ["desktop", "mobile"]) {
      expect(Array.from(document.querySelectorAll(`[id^="nav-"][id$="-${device}"][aria-current="page"]`), el => el.id))
        .toEqual(active ? [`nav-${active}-${device}`] : []);
      expect(document.getElementById(`nav-help-${device}`)).toHaveAttribute("data-onboarding", "help-center-button");
    }
    expect(document.querySelectorAll("h1")).toHaveLength(1);
    expect(document.querySelector(width < 900 ? "header h1" : "main h1")).toHaveTextContent(title);
    expect(document.querySelectorAll(".mobile-bottom-navigation a")).toHaveLength(5);
    if (width <= 390 && path !== "/unknown") {
      await waitFor(() => expect(document.querySelector("main .MuiPaper-root")).toBeInTheDocument());
      const page = path === "/day" || path === "/week"
        ? document.getElementById(path === "/day" ? "today-add-task-button" : "week-add-task-button")!.parentElement!.parentElement!
        : document.querySelector("main .MuiPaper-root")!.parentElement!;
      const rules = [...document.styleSheets].flatMap(sheet => [...sheet.cssRules])
        .filter((rule): rule is CSSMediaRule => rule instanceof CSSMediaRule && rule.conditionText === "(min-width:0px)")
        .flatMap(rule => [...rule.cssRules] as CSSStyleRule[]);
      expect(rules.some(rule => page.matches(rule.selectorText) && rule.style.paddingLeft === "16px" && rule.style.paddingRight === "16px")).toBe(true);
    }
    if (active === "stats") expect(screen.getByText("The last 30 days")).toBeVisible();
    if (active === "reminders") expect(screen.getByText("0 open reminders")).toBeVisible();
  });

  it("shows one main heading outside the frame on reset", async () => {
    renderWithProviders(<App />, "/reset-password");
    expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent("TaskTide");
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("Reset Password");
    expect(document.querySelectorAll("h1")).toHaveLength(1);
  });

  it.each(["day", "night"] as const)("keeps the %s desktop menu at the window edge and centers the page", async look => {
    const theme = lookThemes[look];
    renderWithProviders(<ThemeProvider theme={theme}><App /></ThemeProvider>, "/reminders");
    await waitFor(() => expect(document.getElementById("nav-reminders-desktop")).toHaveAttribute("aria-current", "page"));
    const entry = document.getElementById("nav-reminders-desktop")!;
    expect(entry).toHaveStyle({ backgroundColor: theme.palette.menuSelected.main, color: theme.palette.menuSelected.contrastText });
    const menu = entry.closest("aside")!;
    expect(menu).toHaveStyle({ backgroundColor: theme.palette.menu, overflowY: "auto", left: "0px", height: "calc(100dvh - 100%)" });
    expect(menu.parentElement).toHaveStyle({ position: "sticky", top: "0px" });
    expect(document.querySelector("main")).toHaveStyle({ maxWidth: "956px" });
  });

  it.each([320, 899, 900, 1280])("gives Clean one Plan heading and date at %i px", async width => {
    setScreenWidth(width);
    localStorage.setItem("tasktide_plan_view_v1", "clean");
    renderWithProviders(<LookProvider><App/></LookProvider>);
    await screen.findByRole("textbox", { name: "Quick capture" });
    const header = document.querySelector(".MuiAppBar-root")!;
    const strip = document.querySelector("main header")!;
    const title = width < 900 ? header : strip;
    expect(document.querySelectorAll("h1")).toHaveLength(1);
    expect(title.querySelector("h1")).toHaveTextContent("Plan");
    expect(title).toHaveTextContent(new Intl.DateTimeFormat("en", { weekday: "long", month: "long", day: "numeric" }).format(new Date()));
    expect(header.querySelector(".MuiAvatar-root")).toBeNull();
    expect(header).not.toHaveTextContent("Hi, tom!");
    expect(header).not.toHaveTextContent("Updates");
    expect(strip.querySelector(".plan-boat")).toBeInTheDocument();
    expect(strip.querySelector("rect")).toBeNull();
    localStorage.setItem("tasktide_plan_view_v1", "full");
    fireEvent(window, new StorageEvent("storage", { key: "tasktide_plan_view_v1" }));
    expect(header.querySelector(".MuiAvatar-root")).toBeInTheDocument();
    expect(strip.querySelector("h1")).toHaveTextContent("Plan");
    expect(screen.getByRole("button", { name: "Tomorrow" })).toBeVisible();
  });

  it("leaves Plan uncapped and the phone greeting on a plain sky background", async () => {
    setScreenWidth(390);
    renderWithProviders(<App />);
    await waitFor(() => expect(document.getElementById("nav-plan-desktop")).toHaveAttribute("aria-current", "page"));
    expect(document.querySelector("main")).toHaveStyle({ maxWidth: "none" });
    const header = document.querySelector(".MuiAppBar-root")!;
    expect(header).toHaveStyle({ backgroundColor: lookThemes.day.palette.sky, boxShadow: "none" });
    expect(document.querySelector("main")!.parentElement).toHaveStyle({ paddingLeft: "0px", paddingRight: "0px" });
    expect(header.querySelector(".MuiTypography-body2")).toHaveStyle({ color: lookThemes.day.palette.text.secondary });
    expect(document.querySelector(".mobile-bottom-navigation")).toBeInTheDocument();
  });

  it("saves the account reminder independently, commits Other on blur or Enter and restores failures", async () => {
    const network = vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
    const saves: number[] = [];
    let stored = 0;
    let fail = false;
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      if (!url.endsWith("/user/notifications")) return Response.json({});
      if (!init?.method) return Response.json({ notifyBefore: stored });
      expect(init).toMatchObject({ method: "PUT", credentials: "include" });
      const body = JSON.parse(String(init?.body));
      saves.push(body.notifyBefore);
      if (fail) return new Response(null, { status: 500 });
      stored = body.notifyBefore;
      return Response.json(body);
    }));
    try {
      renderWithProviders(<App/>, "/settings/notifications");
      const select = await screen.findByLabelText(/Before a start, for tasks/);
      await waitFor(() => expect(select).toHaveDisplayValue("At the start"));
      expect(select).toBeEnabled();
      fireEvent.change(select, { target: { value: "other" } });
      const input = screen.getByLabelText(/Minutes before/);
      fireEvent.change(input, { target: { value: "23" } });
      expect(saves).toEqual([]);
      fireEvent.blur(input);
      await waitFor(() => expect(storedLead()).toBe(23));
      fireEvent.change(input, { target: { value: "31" } });
      fireEvent.keyDown(input, { key: "Enter" });
      await waitFor(() => expect(saves).toEqual([23, 31]));
      fireEvent.change(input, { target: { value: "031" } });
      fireEvent.blur(input);
      expect(saves).toEqual([23, 31]);
      fail = true;
      fireEvent.change(select, { target: { value: "-1" } });
      expect(await screen.findByText(/previous choice/i)).toBeVisible();
      expect(screen.getByLabelText(/Minutes before/)).toHaveValue(31);
      network.mockReturnValue(false);
      fireEvent(window, new Event("offline"));
      expect(select).toBeDisabled();
      expect(screen.getByLabelText(/Minutes before/)).toBeDisabled();
    } finally { network.mockRestore(); }
  });

  it("keeps a new reminder over a late answer and loads it offline", async () => {
    let finish!: (response: Response) => void;
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith("/user/notifications") && !init?.method) return new Promise<Response>(resolve => { finish = resolve; });
      if (url.endsWith("/user/notifications")) return Response.json(JSON.parse(String(init?.body)));
      return Response.json({});
    }));
    const view = renderWithProviders(<App/>, "/settings/notifications");
    const select = await screen.findByLabelText(/Before a start, for tasks/);
    expect(select).toHaveDisplayValue("15 minutes before");
    fireEvent.change(select, { target: { value: "-1" } });
    await waitFor(() => expect(storedLead()).toBe(-1));
    await act(async () => finish(Response.json({ notifyBefore: 60 })));
    expect(select).toHaveDisplayValue("Don't notify me");
    view.unmount();
    const network = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    try {
      renderWithProviders(<App/>, "/settings/notifications");
      await waitFor(() => expect(screen.getByLabelText(/Before a start, for tasks/)).toHaveDisplayValue("Don't notify me"));
    } finally { network.mockRestore(); }
  });

  it("refreshes the reminder on reconnect and focus and ignores stale reads during a save", async () => {
    const network = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    let finishRead!: (response: Response) => void;
    let finishSave!: (response: Response) => void;
    let connections = 0;
    let profiles = 0;
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith("/account-connections")) connections++;
      if (url.endsWith("/user/me")) profiles++;
      if (url.endsWith("/user/notifications") && init?.method) return new Promise<Response>(resolve => { finishSave = resolve; });
      if (url.endsWith("/user/notifications") && navigator.onLine) return new Promise<Response>(resolve => { finishRead = resolve; });
      return new Response(null, { status: 503 });
    }));
    try {
      renderWithProviders(<App/>, "/settings/notifications");
      const select = await screen.findByLabelText(/Before a start, for tasks/);
      expect(select).toHaveDisplayValue("15 minutes before");
      network.mockReturnValue(true);
      const loaded = profiles;
      await act(async () => window.dispatchEvent(new Event("online")));
      await act(async () => finishRead(new Response(null, { status: 503 })));
      await act(async () => window.dispatchEvent(new Event("focus")));
      const older = finishRead;
      await act(async () => window.dispatchEvent(new Event("focus")));
      await act(async () => finishRead(Response.json({ notifyBefore: 60 })));
      await act(async () => older(Response.json({ notifyBefore: 30 })));
      expect(select).toHaveDisplayValue("1 hour before");
      expect(storageMocks.loadTasks).toHaveBeenCalledTimes(4);
      expect([connections, profiles]).toEqual([1, loaded]);
      await act(async () => window.dispatchEvent(new Event("focus")));
      const beforeSave = finishRead;
      fireEvent.change(select, { target: { value: "0" } });
      await act(async () => window.dispatchEvent(new Event("focus")));
      await act(async () => beforeSave(Response.json({ notifyBefore: 5 })));
      expect(storedLead()).toBe(60);
      await act(async () => finishSave(Response.json({ notifyBefore: 0 })));
      await act(async () => finishRead(Response.json({ notifyBefore: 30 })));
      expect(select).toHaveDisplayValue("At the start");
    } finally { network.mockRestore(); }
  });

  it("reads the account choice again when a save fails before it was known", async () => {
    const reads: ((response: Response) => void)[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      if (!url.endsWith("/user/notifications")) return Response.json({});
      return init?.method ? new Response(null, { status: 500 }) : new Promise<Response>(resolve => reads.push(resolve));
    }));
    renderWithProviders(<App/>, "/settings/notifications");
    const select = await screen.findByLabelText(/Before a start, for tasks/);
    const known = reads.length;
    fireEvent.change(select, { target: { value: "0" } });
    expect(await screen.findByText(/previous choice/i)).toBeVisible();
    await act(async () => reads.slice(0, known).forEach(resolve => resolve(Response.json({ notifyBefore: 30 }))));
    await act(async () => reads.slice(known).forEach(resolve => resolve(Response.json({ notifyBefore: -1 }))));
    expect(select).toHaveDisplayValue("Don't notify me");
  });

  it("keeps the last reminder choice when the login expires", async () => {
    const storage = await import("../src/app/storage");
    const owner = vi.spyOn(storage, "getUsername").mockReturnValue("tom");
    vi.stubGlobal("fetch", vi.fn(async (url: string) => Response.json(url.endsWith("/user/notifications") ? { notifyBefore: 60 } : {})));
    const now = new Date();
    const date = [now.getFullYear(), String(now.getMonth() + 1).padStart(2, "0"), String(now.getDate()).padStart(2, "0")].join("-");
    storageMocks.loadTasks.mockResolvedValue([{ id: "m", type: "ONCE", title: "Call", date, startTime: "14:00" }]);
    try {
      renderWithProviders(<App/>);
      await waitFor(() => expect(storedLead()).toBe(60));
      owner.mockReturnValue(null);
      await act(async () => window.dispatchEvent(new Event("focus")));
      fireEvent.click(screen.getAllByRole("link", { name: "Settings" })[0]);
      await waitFor(() => expect(screen.queryByRole("button", { name: "Details for Call" })).toBeNull());
      fireEvent.click(screen.getAllByRole("link", { name: "Plan" })[0]);
      fireEvent.click(await screen.findByRole("button", { name: "Details for Call" }));
      fireEvent.click(await screen.findByRole("button", { name: "Edit" }));
      fireEvent.click(await screen.findByRole("button", { name: "More" }));
      expect(await screen.findByLabelText("Notify me")).toHaveDisplayValue("As in Settings (1 hour before)");
    } finally { owner.mockRestore(); }
  });

  it("waits for an uncached account choice before sending a start and uses later settings immediately", async () => {
    const notify = vi.fn(function () {});
    vi.stubGlobal("Notification", Object.assign(notify, { permission: "granted" }));
    const pending: ((response: Response) => void)[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith("/user/notifications") && !init?.method) return new Promise<Response>(resolve => pending.push(resolve));
      if (url.endsWith("/user/notifications")) return Response.json(JSON.parse(String(init?.body)));
      return Response.json({});
    }));
    storageMocks.loadTasks.mockResolvedValue([{ id: "m", type: "ONCE", title: "Call", date: "2026-01-10", startTime: "14:00" }]);
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-10T13:45:10"));
    await act(async () => { renderWithProviders(<App/>, "/settings/notifications"); });
    expect(notify).not.toHaveBeenCalled();
    await act(async () => pending.forEach(resolve => resolve(Response.json({ notifyBefore: -1 }))));
    expect(notify).not.toHaveBeenCalled();
    const select = screen.getByLabelText(/Before a start, for tasks/);
    for (const minutes of [10, 0]) {
      await act(async () => { fireEvent.change(select, { target: { value: String(minutes) } }); });
      vi.setSystemTime(new Date(minutes ? "2026-01-10T13:49:10" : "2026-01-10T13:59:10"));
      await act(async () => { await vi.advanceTimersByTimeAsync(60000); });
      expect(notify).toHaveBeenCalledWith("Task Starting Soon: Call", expect.objectContaining({ tag: "task:m:2026-01-10:14:00:" + minutes }));
    }
    expect(notify).toHaveBeenCalledTimes(2);
  });

  it("loads repeat clocks from cache offline, then syncs on focus without replacing an editor", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-01-10T12:00"));
    const options = Intl.DateTimeFormat().resolvedOptions();
    const zone = vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockReturnValue({ ...options, timeZone: "America/Toronto" });
    const network = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    localStorage.setItem("tasktide:onboarding:v1.18.4", "done");
    const setting = { repeatTimes: "follow", repeatTimeZone: "America/Vancouver" };
    localStorage.setItem("tasktide_repeat:tom", JSON.stringify(setting));
    storageMocks.loadTasks.mockResolvedValue([{ id: "r", title: "Lab", beginDate: "2026-01-10", type: "RECURRING",
      recurrence: { frequency: "DAILY" }, startTime: "09:00" }]);
    const request = vi.fn(async (url: string) => Response.json(url.endsWith("/time-zone") ? { ...setting, repeatTimes: "keep" } : {}));
    vi.stubGlobal("fetch", request);
    try {
      renderWithProviders(<App/>);
      fireEvent.click(await screen.findByRole("button", { name: "Details for Lab" }));
      expect(screen.getByText("12:00 PM")).toBeVisible();
      fireEvent.click(screen.getByRole("button", { name: "Edit" }));
      const title = screen.getByLabelText("Task name");
      fireEvent.change(title, { target: { value: "Draft" } });
      expect(screen.getByText(/Here it is 12:00/)).toBeVisible();
      zone.mockReturnValue({ ...options, timeZone: "UTC" });
      await act(async () => window.dispatchEvent(new Event("focus")));
      expect(screen.getByText(/Here it is 17:00/)).toBeVisible();
      network.mockReturnValue(true);
      await act(async () => window.dispatchEvent(new Event("focus")));
      expect(request).toHaveBeenCalledWith("/api/user/time-zone", { credentials: "include" });
      expect(screen.queryByText(/Here it is/)).toBeNull();
      expect(screen.getByLabelText("Task name")).toBe(title);
      expect(title).toHaveValue("Draft");
      expect(JSON.parse(localStorage.getItem("tasktide_repeat:tom")!).repeatTimes).toBe("keep");
    } finally { zone.mockRestore(); network.mockRestore(); }
  });

  it("saves account clocks without a task read, disables offline and rolls back a failed save", async () => {
    localStorage.setItem("tasktide:onboarding:v1.18.4", "done");
    const zone = vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions")
      .mockReturnValue({ ...Intl.DateTimeFormat().resolvedOptions(), timeZone: "America/Toronto" });
    const network = vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
    let finish!: (response: Response) => void;
    const request = vi.fn(async (url: string, init?: RequestInit) => {
      if (!url.endsWith("/time-zone")) return Response.json({});
      if (init?.method === "PUT") return new Promise<Response>(resolve => { finish = resolve; });
      return Response.json({ repeatTimes: "keep", repeatTimeZone: null });
    });
    vi.stubGlobal("fetch", request);
    try {
      renderWithProviders(<App/>, "/settings/time-zone");
      const follow = await screen.findByRole("radio", { name: "Follow my time zone" });
      const keep = screen.getByRole("radio", { name: "Keep the same clock time" });
      expect(keep).toBeChecked();
      expect(screen.getByText("Now: Eastern Time")).toBeVisible();
      fireEvent.click(follow);
      expect(follow).toBeDisabled();
      expect(request).toHaveBeenCalledWith("/api/user/time-zone", expect.objectContaining({ method: "PUT", credentials: "include",
        body: JSON.stringify({ repeatTimes: "follow", timeZone: "America/Toronto" }) }));
      await act(async () => finish(Response.json({ repeatTimes: "follow", repeatTimeZone: "America/Toronto" })));
      expect(screen.getByText("Older repeating tasks count as made in Eastern Time.")).toBeVisible();
      fireEvent.click(keep);
      await act(async () => finish(new Response("", { status: 500 })));
      expect(follow).toBeChecked();
      expect(screen.getByText(/previous choice/i)).toBeVisible();
      expect(storageMocks.loadTasks).toHaveBeenCalledOnce();
      network.mockReturnValue(false);
      fireEvent(window, new Event("offline"));
      expect(follow).toBeDisabled();
      expect(keep).toBeDisabled();
    } finally { zone.mockRestore(); network.mockRestore(); }
  });

  it("ignores account preferences arriving after logout and a new login", async () => {
    localStorage.setItem("tasktide:onboarding:v1.18.4", "done");
    const storage = await import("../src/app/storage");
    const owner = vi.spyOn(storage, "getUsername").mockReturnValue("tom");
    let finish!: (response: Response) => void;
    let finishRead!: (response: Response) => void;
    let finishLead!: (response: Response) => void;
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith("/user/notifications") && init?.method) return new Promise<Response>(resolve => { finishLead = resolve; });
      if (url.endsWith("/user/notifications") && storage.getUsername() === "tom") return new Promise<Response>(resolve => { finishRead = resolve; });
      if (url.endsWith("/time-zone") && storage.getUsername() === "tom") return new Promise<Response>(resolve => { finish = resolve; });
      if (url.endsWith("/login")) {
        owner.mockReturnValue("bob");
        return Response.json({ username: "bob", role: "USER" });
      }
      return Response.json({});
    }));
    localStorage.setItem("tasktide_repeat:tom", JSON.stringify({ repeatTimes: "follow", repeatTimeZone: "UTC" }));
    try {
      renderWithProviders(<App/>, "/settings/time-zone");
      expect(await screen.findByRole("radio", { name: "Follow my time zone" })).toBeChecked();
      await act(async () => window.dispatchEvent(new Event("focus")));
      fireEvent.click(screen.getByRole("link", { name: /^Notifications/ }));
      fireEvent.change(screen.getByLabelText(/Before a start, for tasks/), { target: { value: "0" } });
      fireEvent.click(screen.getByRole("button", { name: "Logout" }));
      fireEvent.change(await screen.findByLabelText(/Username/), { target: { value: "bob" } });
      fireEvent.change(screen.getByLabelText(/^Password/), { target: { value: "password" } });
      fireEvent.click(screen.getByRole("button", { name: /^Log ?in$/i }));
      await waitFor(() => expect(storageMocks.loadTasks).toHaveBeenCalledTimes(3));
      await act(async () => finish(Response.json({ repeatTimes: "follow", repeatTimeZone: "Asia/Shanghai" })));
      const { repeatSettings } = await import("../src/app/timeZones");
      expect(repeatSettings).toEqual({ repeatTimes: "keep", repeatTimeZone: null });
      expect(localStorage.getItem("tasktide_repeat:bob")).toBeNull();
      await act(async () => finishRead(Response.json({ notifyBefore: 5 })));
      await act(async () => finishLead(Response.json({ notifyBefore: 0 })));
      expect(localStorage.getItem("tasktide_notify:bob")).toBeNull();
      expect(localStorage.getItem("tasktide_notify:tom")).toBeNull();
    } finally { owner.mockRestore(); }
  });

  it.each(["America/Toronto", "America/Vancouver"])("fires following repeat overrides once around midnight in %s", async timeZone => {
    const options = Intl.DateTimeFormat().resolvedOptions();
    const spy = vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockReturnValue({ ...options, timeZone });
    const notify = vi.fn(function () {});
    vi.stubGlobal("Notification", Object.assign(notify, { permission: "granted" }));
    const setting = { repeatTimes: "follow", repeatTimeZone: "America/Toronto" };
    vi.stubGlobal("fetch", vi.fn(async (url: string) => Response.json(url.endsWith("/time-zone") ? setting : {})));
    const date = "2026-01-11";
    const task = { id: "r", title: "Call", type: "RECURRING", beginDate: date, recurrence: { frequency: "DAILY" }, startTime: "10:00" };
    const series = (override: object) => ({ ...task, occurrenceOverrides: { [date]: { startTime: "00:05", ...override } } });
    storageMocks.loadTasks.mockResolvedValue([series({}), { ...series({ deleted: true }), id: "gone" }, { ...series({ completedAt: date }), id: "done" }]);
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-11T04:49:30Z"));
    try {
      await act(async () => { renderWithProviders(<App/>); });
      const tick = () => act(async () => { await vi.advanceTimersByTimeAsync(60000); });
      await tick();
      expect(notify).toHaveBeenCalledWith("Task Starting Soon: Call", expect.objectContaining({ body: timeZone === "America/Toronto" ? "Starts tomorrow at 12:05 AM" : "Starts at 9:05 PM" }));
      expect(localStorage.getItem(NOTIFICATION_HISTORY_KEY)).toContain("task:r:2026-01-11:00:05:America/Toronto");
      spy.mockReturnValue({ ...options, timeZone: "UTC" });
      await act(async () => window.dispatchEvent(new Event("focus")));
      await tick();
      expect(notify).toHaveBeenCalledOnce();
      storageMocks.loadTasks.mockResolvedValue([series({ startTime: "00:07" })]);
      await act(async () => window.dispatchEvent(new Event("focus")));
      await tick();
      expect(notify).toHaveBeenCalledTimes(2);
      expect(localStorage.getItem(NOTIFICATION_HISTORY_KEY)).toContain("task:r:2026-01-11:00:07:America/Toronto");
    } finally { spy.mockRestore(); }
  });

  describe("repeat clocks", () => {
    const options = Intl.DateTimeFormat().resolvedOptions();
    const follow = { repeatTimes: "follow", repeatTimeZone: "America/Vancouver" };
    const keep = { ...follow, repeatTimes: "keep" };
    const lab = { id: "r", title: "Lab", beginDate: "2026-01-01", type: "RECURRING", recurrence: { frequency: "DAILY" }, startTime: "09:00", trackCompletion: true };
    let zone: ReturnType<typeof vi.spyOn>;
    let calls: { method: string; answer: (value: object, status?: number) => Promise<void> }[];
    const focus = () => act(async () => { window.dispatchEvent(new Event("focus")); });
    const radio = (name: string) => screen.findByRole("radio", { name });
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date("2026-01-10T12:00"));
      zone = vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockReturnValue({ ...options, timeZone: "America/Toronto" });
      localStorage.setItem("tasktide:onboarding:v1.18.4", "done");
      storageMocks.loadTasks.mockResolvedValue([lab]);
      calls = [];
      vi.stubGlobal("fetch", vi.fn((url: string, init?: RequestInit) => url.endsWith("/time-zone")
        ? new Promise<Response>(resolve => calls.push({ method: init?.method ?? "GET",
          answer: (value, status = 200) => act(async () => resolve(Response.json(value, { status }))) }))
        : Promise.resolve(Response.json({}))));
    });
    afterEach(() => { zone.mockRestore(); });

    it("keeps the last choice when the login expires", async () => {
      const storage = await import("../src/app/storage");
      const owner = vi.spyOn(storage, "getUsername").mockReturnValue("tom");
      try {
        renderWithProviders(<App/>);
        await screen.findByRole("button", { name: "Details for Lab" });
        await calls[0].answer(follow);
        expect(screen.getByText("12:00 PM")).toBeVisible();
        owner.mockReturnValue("");
        await focus();
        fireEvent.click(screen.getAllByRole("link", { name: "Settings" })[0]);
        await waitFor(() => expect(screen.queryByRole("button", { name: "Details for Lab" })).toBeNull());
        fireEvent.click(screen.getAllByRole("link", { name: "Plan" })[0]);
        expect(await screen.findByText("12:00 PM")).toBeVisible();
      } finally { owner.mockRestore(); }
    });

    it("sends no choice once another window has switched the account", async () => {
      const storage = await import("../src/app/storage");
      const owner = vi.spyOn(storage, "getUsername").mockReturnValue("tom");
      try {
        renderWithProviders(<App/>, "/settings/time-zone");
        await radio("Follow my time zone");
        await calls[0].answer(keep);
        owner.mockReturnValue("bob");
        await act(async () => fireEvent.click(await radio("Follow my time zone")));
        expect(calls.filter(call => call.method === "PUT")).toEqual([]);
      } finally { owner.mockRestore(); }
    });

    it("lets a new choice win over older answers and refreshes, on, off and on again", async () => {
      renderWithProviders(<App/>, "/settings/time-zone");
      fireEvent.click(await radio("Follow my time zone"));
      await focus();
      expect(calls.map(call => call.method)).toEqual(["GET", "PUT"]);
      await calls[1].answer(follow);
      await calls[0].answer(keep);
      expect(await radio("Follow my time zone")).toBeChecked();
      for (const [name, value, time] of [["Keep the same clock time", keep, "9:00 AM"], ["Follow my time zone", follow, "12:00 PM"]] as const) {
        fireEvent.click(await radio(name));
        await calls.at(-1)!.answer(value);
        fireEvent.click(screen.getAllByRole("link", { name: "Plan" })[0]);
        expect(await screen.findByText(time)).toBeVisible();
        fireEvent.click(screen.getAllByRole("link", { name: "Settings" })[0]);
        fireEvent.click(await screen.findByRole("link", { name: /^Time zone/ }));
      }
    });

    it("stays disabled while saving, also after leaving Settings", async () => {
      renderWithProviders(<App/>, "/settings/time-zone");
      await radio("Follow my time zone");
      await calls[0].answer(keep);
      fireEvent.click(await radio("Follow my time zone"));
      fireEvent.click(screen.getAllByRole("link", { name: "Plan" })[0]);
      await screen.findByRole("button", { name: "Details for Lab" });
      fireEvent.click(screen.getAllByRole("link", { name: "Settings" })[0]);
      fireEvent.click(await screen.findByRole("link", { name: /^Time zone/ }));
      expect(await radio("Follow my time zone")).toBeChecked();
      expect(await radio("Follow my time zone")).toBeDisabled();
      await calls[1].answer({}, 500);
      expect(await radio("Keep the same clock time")).toBeChecked();
      expect(screen.getByText(/previous choice/)).toBeVisible();
      fireEvent.click(await radio("Follow my time zone"));
      expect(screen.queryByText(/previous choice/)).toBeNull();
      await calls[2].answer(follow);
      expect(await radio("Follow my time zone")).toBeEnabled();
      expect(screen.queryByText(/previous choice/)).toBeNull();
    });

    it("takes the message away once the setting was read again", async () => {
      renderWithProviders(<App/>, "/settings/time-zone");
      await radio("Follow my time zone");
      await calls[0].answer(keep);
      fireEvent.click(await radio("Follow my time zone"));
      await calls[1].answer({}, 500);
      expect(screen.getByText(/previous choice/)).toBeVisible();
      await focus();
      await calls[2].answer(follow);
      expect(await radio("Follow my time zone")).toBeChecked();
      expect(screen.queryByText(/previous choice/)).toBeNull();
    });

    it("waits for the setting of another device before saying that times changed", async () => {
      zone.mockReturnValue({ ...options, timeZone: "America/Vancouver" });
      renderWithProviders(<App/>);
      await screen.findByRole("button", { name: "Details for Lab" });
      await calls[0].answer(keep);
      zone.mockReturnValue({ ...options, timeZone: "America/Toronto" });
      await focus();
      expect(screen.queryByText(/another time zone/)).toBeNull();
      await calls.at(-1)!.answer(follow);
      expect(await screen.findByText(/another time zone now: Eastern Time/)).toBeInTheDocument();
    });

    it("skips expired starts after a long sleep", async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date("2026-01-09T20:00Z"));
      const notify = vi.fn(function () {});
      vi.stubGlobal("Notification", Object.assign(notify, { permission: "granted" }));
      storageMocks.loadTasks.mockResolvedValue([{ ...lab, timeZone: "America/Toronto", timeMode: "follow" },
        { ...lab, id: "o", type: "ONCE", date: "2026-01-10", timeZone: "America/Toronto", recurrence: undefined }]);
      await act(async () => { renderWithProviders(<App/>); });
      vi.setSystemTime(new Date("2026-01-12T15:00Z"));
      await act(async () => { await vi.advanceTimersByTimeAsync(60000); });
      const sent = notify.mock.calls.filter(call => /Lab/.test(String((call as unknown[])[0])));
      expect(sent).toHaveLength(0);
      expect(localStorage.getItem(NOTIFICATION_HISTORY_KEY) ?? "").not.toContain("task:r:2026-01-12:");
    });
  });

  it("refreshes the visible time and syncs on return without losing typed edits", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-01-10T12:00:00"));
    localStorage.setItem("tasktide:onboarding:v1.18.4", "done");
    const options = Intl.DateTimeFormat().resolvedOptions();
    const zone = vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockReturnValue({ ...options, timeZone: "America/Vancouver" });
    const task = { id: "travel", title: "Travel", date: dayjs().format("YYYY-MM-DD"), type: "ONCE", startTime: "14:00", timeZone: "America/Vancouver" };
    storageMocks.loadTasks.mockResolvedValue([task]);
    renderWithProviders(<App />);
    fireEvent.click(await screen.findByRole("button", { name: "Details for Travel" }));
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    const title = screen.getByLabelText("Task name");
    fireEvent.change(title, { target: { value: "Draft" } });
    expect(screen.getByDisplayValue("14:00")).toBeVisible();
    expect(screen.queryByText(/another time zone/)).toBeNull();
    zone.mockReturnValue({ ...options, timeZone: "America/Toronto" });
    await act(async () => window.dispatchEvent(new Event("focus")));
    expect(await screen.findByDisplayValue("17:00")).toBeVisible();
    expect(screen.getByLabelText("Task name")).toBe(title);
    expect(title).toHaveValue("Draft");
    expect(screen.getByText(/You are in another time zone now: Eastern Time/)).toBeInTheDocument();
    expect(storageMocks.loadTasks).toHaveBeenCalledTimes(2);
    expect(storageMocks.updateTask).not.toHaveBeenCalled();
    fireEvent.change(screen.getByDisplayValue("17:00"), { target: { value: "18:00" } });
    zone.mockReturnValue({ ...options, timeZone: "Asia/Shanghai" });
    await act(async () => fireEvent(document, new Event("visibilitychange")));
    expect(storageMocks.loadTasks).toHaveBeenCalledTimes(3);
    expect(screen.getByDisplayValue("18:00")).toBeVisible();
    zone.mockRestore();
  });

  it("writes the open editor schedule after another device changes the start", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-01-10T12:00:00"));
    localStorage.setItem("tasktide:onboarding:v1.18.4", "done");
    const options = Intl.DateTimeFormat().resolvedOptions();
    const mockZone = vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions")
      .mockReturnValue({ ...options, timeZone: "America/Toronto" });
    const task = { id: "travel", title: "Travel", date: dayjs().format("YYYY-MM-DD"),
      type: "ONCE", startTime: "14:00", timeZone: "America/Vancouver" };
    storageMocks.loadTasks.mockResolvedValueOnce([task]).mockResolvedValue([{ ...task, startTime: "15:00" }]);
    try {
      renderWithProviders(<App />);
      fireEvent.click(await screen.findByRole("button", { name: "Details for Travel" }));
      fireEvent.click(screen.getByRole("button", { name: "Edit" }));
      expect(screen.getByDisplayValue("17:00")).toBeVisible();
      await act(async () => window.dispatchEvent(new Event("focus")));
      expect(storageMocks.loadTasks).toHaveBeenCalledTimes(2);
      expect(screen.getByDisplayValue("17:00")).toBeVisible();
      fireEvent.change(screen.getByLabelText("Task name"), { target: { value: "Renamed" } });
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
      await waitFor(() => expect(storageMocks.updateTask).toHaveBeenCalledWith(
        expect.objectContaining({ ...task, title: "Renamed" }), expect.objectContaining({ startTime: "15:00" }),
      ));
    } finally {
      mockZone.mockRestore();
    }
  });

  it.each([["America/Toronto", "12:05 AM"], ["America/Vancouver", "9:05 PM"]])("fires by stored start across midnight in %s", async (timeZone, label) => {
    const options = Intl.DateTimeFormat().resolvedOptions();
    const spy = vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockReturnValue({ ...options, timeZone });
    const notify = vi.fn(function () {});
    vi.stubGlobal("Notification", Object.assign(notify, { permission: "granted" }));
    storageMocks.loadTasks.mockResolvedValue([{ id: "m", type: "ONCE", title: "Call", date: "2026-01-11", startTime: "00:05", timeZone: "America/Toronto" }]);
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-11T04:49:30Z"));
    const mount = async () => { await act(async () => { renderWithProviders(<App />); }); };
    await mount();
    await act(async () => { await vi.advanceTimersByTimeAsync(60000); });
    expect(notify).toHaveBeenCalledWith("Task Starting Soon: Call", expect.objectContaining({ tag: "task:m:2026-01-11:00:05:America/Toronto:15", body: (timeZone === "America/Toronto" ? "Starts tomorrow at " : "Starts at ") + label }));
    expect(localStorage.getItem(NOTIFICATION_HISTORY_KEY)).toContain("task:m:2026-01-11:00:05:America/Toronto");
    spy.mockReturnValue({ ...options, timeZone: "UTC" });
    fireEvent(window, new Event("focus"));
    await act(async () => { await vi.advanceTimersByTimeAsync(60000); });
    expect(notify).toHaveBeenCalledOnce();
    spy.mockRestore();
  });

  it("reminds again after a device moves a stored start later", async () => {
    const notify = vi.fn<(title: string) => void>(function () {});
    vi.stubGlobal("Notification", Object.assign(notify, { permission: "granted" }));
    const task = { id: "m", type: "ONCE", title: "Call", date: "2026-01-10",
      startTime: "14:00", timeZone: "America/Vancouver" };
    storageMocks.loadTasks.mockResolvedValueOnce([task]).mockResolvedValue([{ ...task, startTime: "16:00" }]);
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-10T21:44:30Z"));
    const taskCalls = () => notify.mock.calls.filter(call => String(call[0]).includes("Call"));
    await act(async () => { renderWithProviders(<App />); });
    await act(async () => { await vi.advanceTimersByTimeAsync(60000); });
    expect(taskCalls()).toHaveLength(1);
    await act(async () => window.dispatchEvent(new Event("focus")));
    vi.setSystemTime(new Date("2026-01-10T23:44:30Z"));
    await act(async () => { await vi.advanceTimersByTimeAsync(60000); });
    expect(taskCalls()).toHaveLength(2);
    const history = JSON.parse(localStorage.getItem(NOTIFICATION_HISTORY_KEY)!);
    expect(history.map(({ id }: { id: string }) => id)).toEqual(expect.arrayContaining([
      "task:m:2026-01-10:14:00:America/Vancouver:15", "task:m:2026-01-10:16:00:America/Vancouver:15",
    ]));
  });

  it("reminds again when a synced edit sets the same start time in a different zone", async () => {
    const options = Intl.DateTimeFormat().resolvedOptions();
    const mockZone = vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions")
      .mockReturnValue({ ...options, timeZone: "America/Vancouver" });
    const notify = vi.fn(function () {});
    vi.stubGlobal("Notification", Object.assign(notify, { permission: "granted" }));
    const task = { id: "m", type: "ONCE", title: "Call", date: "2026-01-10",
      startTime: "14:00", timeZone: "America/Toronto" };
    storageMocks.loadTasks.mockResolvedValueOnce([task])
      .mockResolvedValue([{ ...task, timeZone: "America/Vancouver" }]);
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-10T18:44:30Z"));
    try {
      await act(async () => { renderWithProviders(<App />); });
      await act(async () => { await vi.advanceTimersByTimeAsync(60000); });
      expect(notify).toHaveBeenCalledWith("Task Starting Soon: Call", expect.objectContaining({ body: "Starts at 11:00 AM" }));
      await act(async () => window.dispatchEvent(new Event("focus")));
      vi.setSystemTime(new Date("2026-01-10T21:44:30Z"));
      await act(async () => { await vi.advanceTimersByTimeAsync(60000); });
      expect(notify).toHaveBeenCalledWith("Task Starting Soon: Call", expect.objectContaining({ body: "Starts at 2:00 PM" }));
    } finally {
      mockZone.mockRestore();
    }
  });

  it("uses stored clock times for reminders when the device has no usable zone", async () => {
    const options = Intl.DateTimeFormat().resolvedOptions();
    const mockZone = vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions")
      .mockReturnValue({ ...options, timeZone: "Etc/Unknown" });
    const notify = vi.fn<(title: string) => void>(function () {});
    vi.stubGlobal("Notification", Object.assign(notify, { permission: "granted" }));
    storageMocks.loadTasks.mockResolvedValue([{ id: "m", type: "ONCE", title: "Call", date: "2026-01-10",
      startTime: "14:00", timeZone: "Pacific/Kiritimati" }]);
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-10T13:44:30"));
    try {
      await act(async () => { renderWithProviders(<App />); });
      await act(async () => { await vi.advanceTimersByTimeAsync(60000); });
      expect(notify).toHaveBeenCalledWith("Task Starting Soon: Call", expect.objectContaining({ body: "Starts at 2:00 PM" }));
    } finally {
      mockZone.mockRestore();
    }
  });

  it("keeps a Day draft when the local day and zone change at the minute check", async () => {
    localStorage.setItem("tasktide:onboarding:v1.18.4", "done");
    const options = Intl.DateTimeFormat().resolvedOptions();
    const spy = vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockReturnValue({ ...options, timeZone: "America/Vancouver" });
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-10T23:59:30"));
    storageMocks.loadTasks.mockResolvedValue([{ id: "m", type: "ONCE", title: "Call", date: "2026-01-10", startTime: "22:00", timeZone: "America/Vancouver" }]);
    try {
      await act(async () => { renderWithProviders(<App />, "/day"); });
      fireEvent.click(screen.getByRole("button", { name: "Details for Call" }));
      fireEvent.click(screen.getByRole("button", { name: "Edit" }));
      fireEvent.change(screen.getByLabelText("Task name"), { target: { value: "Draft" } });
      spy.mockReturnValue({ ...options, timeZone: "America/Toronto" });
      await act(async () => { await vi.advanceTimersByTimeAsync(60000); });
      expect(screen.getByLabelText("Task name")).toHaveValue("Draft");
      expect(screen.getByDisplayValue("01:00")).toBeVisible();
      expect(storageMocks.loadTasks).toHaveBeenCalledOnce();
      expect(storageMocks.updateTask).not.toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }
  });

  it("waits for the tour, release announcement and history before asking once", async () => {
    localStorage.removeItem("release-notes-seen:tom");
    storageMocks.loadTasks.mockResolvedValue([{ id: "class", title: "Class", type: "RECURRING",
      beginDate: "2020-01-01", recurrence: { frequency: "WEEKLY" } }]);
    const view = renderWithProviders(<App />);
    const title = "Which repeating tasks do you need to tick off?";
    const skip = await screen.findByRole("button", { name: "Skip" });
    expect(screen.queryByText(title)).toBeNull();
    fireEvent.click(skip);
    const history = (await screen.findAllByRole("button", { name: /view.*history/i }))[0];
    expect(screen.queryByText(title)).toBeNull();
    fireEvent.click(history);
    const close = await screen.findByRole("button", { name: "Close" });
    expect(screen.queryByText(title)).toBeNull();
    fireEvent.click(close);
    const dialog = await screen.findByRole("dialog", { name: title });
    fireEvent.keyDown(dialog, { key: "Escape" });
    expect(localStorage.getItem("tasktide_routine_review_v1:tom")).toBe("1");
    expect(storageMocks.updateTask).not.toHaveBeenCalled();
    view.unmount();
    renderWithProviders(<App />);
    await screen.findByRole("heading", { name: "Plan" });
    expect(screen.queryByText(title)).toBeNull();
  });

  it("supplies Week with access to the live task collection", async () => {
    const task = { id: "live", type: "ONCE", title: "Live task", date: dayjs().format("YYYY-MM-DD") };
    storageMocks.loadTasks.mockResolvedValue([task]);
    renderWithProviders(<App />, "/week");
    await waitFor(() => expect(vi.mocked(WeekPage).mock.lastCall?.[0].getTasks?.()).toEqual([
      expect.objectContaining({ id: "live" }),
    ]));
  });

  it.each([
    ["/?date=2026-12-25", "/day?date=2026-12-25", "Friday, Dec 25", "REPLACE"],
    ["/", "/", "Plan", "POP"],
    ["/plan", "/", "Plan", "REPLACE"],
    ["/?date=", "/?date=", "Plan", "POP"],
  ])("opens %s at the expected address", async (route, address, title, action) => {
    function Address() {
      const location = useLocation();
      return <output>{location.pathname + location.search + " " + useNavigationType()}</output>;
    }
    renderWithProviders(<><App /><Address /></>, route);
    expect(await screen.findByText(title, { exact: false, selector: "h1,h2,h3,h4,h5,h6" })).toBeVisible();
    expect(screen.getByRole("status")).toHaveTextContent(address + " " + action);
  }, 15000);

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it.each(["Undo", "Copy my text"])("removes a leftover %s notice when the account logs out", async action => {
    localStorage.setItem("tasktide:onboarding:v1.18.4", "done");
    const day = dayjs().format("YYYY-MM-DD");
    const task = { id: "ics-1", title: "Shared", description: "Private to A", type: "ONCE", date: day, createdAt: day, updatedAt: day };
    storageMocks.loadTasks.mockResolvedValue([task]);
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ username: "bob", role: "USER" })));
    renderWithProviders(<App />, "/");
    const box = await screen.findByRole("checkbox", { name: "Shared" });
    if (action === "Undo") fireEvent.click(box);
    else {
      fireEvent.click(screen.getByRole("button", { name: "Details for Shared" }));
      fireEvent.doubleClick(screen.getByText("Private to A"));
      fireEvent.change(screen.getByRole("textbox", { name: "Note" }), { target: { value: "Private draft" } });
      storageMocks.loadTasks.mockResolvedValue([]);
      fireEvent(window, new Event("focus"));
    }
    expect(await screen.findByRole("button", { name: action })).toBeVisible();
    fireEvent.click(screen.getAllByRole("link", { name: "Settings" })[0]);
    fireEvent.click(await screen.findByRole("button", { name: "Logout" }));
    fireEvent.change(await screen.findByLabelText(/Username/), { target: { value: "bob" } });
    fireEvent.change(screen.getByLabelText(/^Password/), { target: { value: "password" } });
    fireEvent.click(screen.getByRole("button", { name: /^Log ?in$/i }));
    await screen.findAllByRole("link", { name: "Settings" });
    expect(screen.queryByRole("button", { name: action })).toBeNull();
  });

  it("starts B's own task read and invalidates A's pending read on logout", async () => {
    localStorage.setItem("tasktide:onboarding:v1.18.4", "done");
    const actual = await vi.importActual<typeof import("../src/app/storage")>("../src/app/storage");
    actual.setAuth("tom");
    storageMocks.logoutUser.mockImplementation(actual.logoutUser);
    storageMocks.loadTasks.mockImplementation(actual.loadTasks);
    storageMocks.loadReminders.mockImplementation(actual.loadReminders);
    let finish!: (response: Response) => void;
    let finishReminders!: (response: Response) => void;
    let reads = 0;
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      if (url.endsWith("/tasks") && ++reads === 2) return new Promise(resolve => { finish = resolve; });
      if (url.endsWith("/reminders") && actual.getUsername() === "tom") return new Promise(resolve => { finishReminders = resolve; });
      if (url.endsWith("/login")) return Response.json({ username: "bob", role: "USER" });
      return Response.json([]);
    }));
    renderWithProviders(<App />, "/settings");
    const logout = await screen.findByRole("button", { name: "Logout" });
    fireEvent(window, new Event("focus"));
    await waitFor(() => expect(finish).toBeDefined());
    fireEvent.click(logout);
    fireEvent.change(await screen.findByLabelText(/Username/), { target: { value: "bob" } });
    fireEvent.change(screen.getByLabelText(/^Password/), { target: { value: "password" } });
    fireEvent.click(screen.getByRole("button", { name: /^Log ?in$/i }));
    await waitFor(() => expect(reads).toBe(3));
    await act(async () => {
      finish(Response.json([{ id: "a", title: "Private to A", type: "ONCE", date: dayjs().format("YYYY-MM-DD") }]));
      finishReminders(Response.json([{ id: "r", title: "Private reminder", content: "A" }]));
    });
    expect(actual.loadCachedTasks()).toEqual([]);
    fireEvent.click(screen.getAllByRole("link", { name: "Plan" })[0]);
    expect(screen.queryByText("Private to A")).toBeNull();
    fireEvent.click(screen.getAllByRole("link", { name: "Reminders" })[0]);
    await screen.findByRole("heading", { name: "Reminders", level: 1 });
    expect(screen.queryByText("Private reminder")).toBeNull();
  });

  it("keeps an edit waiting behind a slow save when its account logs out", async () => {
    localStorage.setItem("tasktide:onboarding:v1.18.4", "done");
    const actual = await vi.importActual<typeof import("../src/app/storage")>("../src/app/storage");
    actual.setAuth("tom");
    storageMocks.logoutUser.mockImplementation(actual.logoutUser);
    storageMocks.loadTasks.mockImplementation(actual.loadTasks);
    storageMocks.createTask.mockImplementation(actual.createTask);
    const posted: { user: string | null; title: string }[] = [];
    let finishFirst!: (response: Response) => void;
    vi.stubGlobal("fetch", vi.fn(async (url: string, options: RequestInit = {}) => {
      if (url.endsWith("/tasks") && options.method === "POST") {
        posted.push({ user: actual.getUsername(), title: JSON.parse(String(options.body)).title });
        if (posted.length === 1) return new Promise(resolve => { finishFirst = resolve; });
      }
      if (url.endsWith("/login")) return Response.json({ username: signingIn, role: "USER" });
      return Response.json([]);
    }));
    let signingIn = "bob";
    async function signIn(username: string) {
      signingIn = username;
      fireEvent.change(await screen.findByLabelText(/Username/), { target: { value: username } });
      fireEvent.change(screen.getByLabelText(/^Password/), { target: { value: "password" } });
      fireEvent.click(screen.getByRole("button", { name: /^Log ?in$/i }));
    }
    async function logOut() {
      fireEvent.click((await screen.findAllByRole("link", { name: "Settings" }))[0]);
      fireEvent.click(await screen.findByRole("button", { name: "Logout" }));
    }
    renderWithProviders(<App />, "/day");
    for (const title of ["First", "Second"]) {
      fireEvent.click((await screen.findAllByRole("button", { name: "Add Task" }))[0]);
      fireEvent.change(screen.getByLabelText("Task name"), { target: { value: title } });
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
      expect(await screen.findByText(title)).toBeVisible();
    }
    await waitFor(() => expect(posted).toHaveLength(1));
    await logOut();
    await act(async () => finishFirst(Response.json({})));
    await signIn("bob");
    await screen.findAllByRole("link", { name: "Settings" });
    await logOut();
    expect(posted).toHaveLength(1);
    await signIn("tom");
    await waitFor(() => expect(posted).toHaveLength(2));
    expect(posted[1]).toEqual({ user: "tom", title: "Second" });
  });

  it("shows cached reminders before either read finishes and coalesces refresh events", async () => {
    localStorage.setItem("tasktide:onboarding:v1.18.4", "done");
    const cached = { id: "r", title: "Cached", content: "", emergency: 1, done: false,
      createdAt: "2025-01-01", updatedAt: "2025-01-01" };
    storageMocks.loadCachedReminders.mockReturnValue([cached, { ...cached, id: "old", done: true }]);
    storageMocks.loadTasks.mockReturnValue(new Promise(() => {}));
    let finish!: () => void;
    storageMocks.loadReminders.mockReturnValueOnce(new Promise(resolve => { finish = () => resolve([cached]); }));
    renderWithProviders(<App />, "/reminders");
    expect(await screen.findByText("Cached")).toBeVisible();
    expect(screen.getByText("1 open reminder")).toBeVisible();
    fireEvent(window, new Event("focus"));
    fireEvent(window, new Event("focus"));
    expect(storageMocks.loadReminders).toHaveBeenCalledTimes(1);
    await act(async () => finish());
    expect(storageMocks.loadReminders).toHaveBeenCalledTimes(2);
    for (const event of ["online", "focus", "visibilitychange"]) {
      storageMocks.loadReminders.mockClear();
      await act(async () => { fireEvent(event === "visibilitychange" ? document : window, new Event(event)); });
      expect(storageMocks.loadReminders).toHaveBeenCalledTimes(1);
    }
  });

  it("keeps a newer edit time and offers a lost reminder once with its original title and note", async () => {
    localStorage.setItem("tasktide:onboarding:v1.18.4", "done");
    const row = { id: "r", title: "**Trip**", content: "Tickets", emergency: 2, done: false,
      createdAt: "2025-01-01", updatedAt: "2999-01-01T00:00:00.000Z" };
    storageMocks.loadReminders.mockResolvedValue([row]);
    storageMocks.saveReminder.mockImplementation(async item => {
      storageMocks.takeLostReminders.mockReturnValueOnce([item]);
    });
    const writeText = vi.fn().mockResolvedValue(undefined);
    const clipboard = Object.getOwnPropertyDescriptor(navigator, "clipboard");
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    try {
      renderWithProviders(<App />, "/reminders");
      fireEvent.click(await screen.findByRole("button", { name: "Actions for Trip" }));
      fireEvent.click(screen.getByRole("button", { name: "Done" }));
      expect(storageMocks.saveReminder).toHaveBeenCalledWith({ ...row, done: true });
      const warning = "“Trip” could not be saved. Copy it to keep it.";
      expect(await screen.findByText(warning)).toBeVisible();
      await waitFor(() => expect(screen.queryByText("Reminder completed")).toBeNull());
      fireEvent.click(screen.getByRole("button", { name: "Actions for Trip" }));
      expect(screen.getByRole("button", { name: "Done" })).toBeEnabled();
      fireEvent.click(screen.getByRole("button", { name: "Copy my text" }));
      expect(writeText).toHaveBeenCalledWith("**Trip**\n\nTickets");
      await waitFor(() => expect(screen.queryByText(warning)).toBeNull());
      await act(async () => { fireEvent(window, new Event("focus")); });
      expect(screen.queryByText(warning)).toBeNull();
    } finally {
      if (clipboard) Object.defineProperty(navigator, "clipboard", clipboard);
      else Reflect.deleteProperty(navigator, "clipboard");
    }
  });

  it("shows checklist Undo and clears the action for the next normal toast", async () => {
    localStorage.setItem("tasktide:onboarding:v1.18.4", "done");
    storageMocks.loadReminders.mockResolvedValue([{
      id: "packing", title: "Pack", content: "- [ ] ID", emergency: 2, done: false,
      createdAt: "2026-12-02", updatedAt: "2026-12-02",
    }]);
    renderWithProviders(<App />, "/reminders");
    fireEvent.click(await screen.findByRole("checkbox", { name: "ID" }));
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    fireEvent.click(await screen.findByRole("checkbox", { name: "ID" }));
    expect(screen.getByRole("button", { name: "Undo" })).toBeInTheDocument();
    fireEvent.doubleClick(screen.getByText("Pack"));
    const input = screen.getByRole("textbox", { name: "Note" });
    fireEvent.change(input, { target: { value: "Finished" } });
    act(() => input.blur());
    expect(screen.getByText("Reminder updated")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
  });

  it("keeps Undo available for five seconds and ordinary updates for three", async () => {
    localStorage.setItem("tasktide:onboarding:v1.18.4", "done");
    storageMocks.loadReminders.mockResolvedValue([{
      id: "pack", title: "Packing", content: "- [ ] Ticket", emergency: 2, done: false,
      createdAt: "2026-12-02", updatedAt: "2026-12-02",
    }]);
    renderWithProviders(<App />, "/reminders");
    const box = await screen.findByRole("checkbox", { name: "Ticket" });
    vi.useFakeTimers();
    fireEvent.click(box);
    await act(() => vi.advanceTimersByTimeAsync(10));
    fireEvent.click(document.body);
    await act(() => vi.advanceTimersByTimeAsync(4989));
    expect(screen.getByRole("button", { name: "Undo" })).toBeInTheDocument();
    await act(() => vi.advanceTimersByTimeAsync(1));
    await act(() => vi.advanceTimersByTimeAsync(300));
    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
    fireEvent.doubleClick(screen.getByText("Packing"));
    const field = screen.getByRole("textbox", { name: "Note" });
    fireEvent.change(field, { target: { value: "Packed" } });
    act(() => field.blur());
    await act(() => vi.advanceTimersByTimeAsync(2999));
    expect(screen.getByText("Reminder updated")).toBeInTheDocument();
    await act(() => vi.advanceTimersByTimeAsync(1));
    await act(() => vi.advanceTimersByTimeAsync(300));
    expect(screen.queryByText("Reminder updated")).toBeNull();
  });

  it("keeps the full draft available for manual copying if both clipboard methods fail", async () => {
    localStorage.setItem("tasktide:onboarding:v1.18.4", "done");
    const reminder = { id: "packing", title: "Pack", content: "- [ ] ID", emergency: 2,
      done: false, createdAt: "2026-12-02", updatedAt: "2026-12-02" };
    storageMocks.loadReminders.mockResolvedValueOnce([reminder]).mockResolvedValue([{ ...reminder, id: "second", title: "Travel" }]);
    let conflict!: () => void;
    storageMocks.saveReminder.mockImplementation(() => new Promise<void>(resolve => {
      conflict = resolve;
    }));
    storageMocks.loadTasks.mockResolvedValue([{ id: "class", title: "Class", type: "RECURRING",
      beginDate: "2020-01-01", recurrence: { frequency: "WEEKLY" } }]);
    let navigate!: ReturnType<typeof useNavigate>;
    function History() { navigate = useNavigate(); return null; }
    renderWithProviders(<><History/><App/></>, "/reminders");
    fireEvent.click(await screen.findByRole("checkbox", { name: "ID" }));
    fireEvent.doubleClick(screen.getByText("Pack"));
    const text = "带证件\n**Bring ID**";
    fireEvent.change(screen.getByRole("textbox", { name: "Note" }), { target: { value: text } });
    await waitFor(() => expect(storageMocks.saveReminder).toHaveBeenCalled());
    vi.useFakeTimers();
    await act(async () => conflict());
    await act(() => vi.advanceTimersByTimeAsync(10));
    fireEvent.click(document.body);
    await act(() => vi.advanceTimersByTimeAsync(10000));
    await act(() => vi.advanceTimersByTimeAsync(300));
    vi.useRealTimers();
    expect(await screen.findByRole("button", { name: "Copy my text" })).toBeVisible();
    fireEvent.click(screen.getByRole("checkbox", { name: "ID" }));
    expect(screen.getByRole("button", { name: "Undo" })).toBeVisible();
    const copy = screen.getByRole("button", { name: "Copy my text" });
    const clipboard = Object.getOwnPropertyDescriptor(navigator, "clipboard");
    const fallback = Object.getOwnPropertyDescriptor(document, "execCommand");
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: vi.fn().mockRejectedValue(new Error("Denied")) } });
    Object.defineProperty(document, "execCommand", { configurable: true, value: () => false });
    try {
      fireEvent.click(copy);
      const recovery = await screen.findByRole("textbox", { name: "Unsaved note" });
      expect(recovery).toHaveValue(text);
      expect(recovery).toHaveAttribute("readonly");
      expect(screen.getByText("Copy failed. Select your text and copy it manually.")).toBeVisible();
      act(() => navigate("/"));
      await screen.findByRole("heading", { name: "Plan", hidden: true });
      expect(screen.queryByText("Which repeating tasks do you need to tick off?")).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: "Close" }));
      await waitFor(() => expect(recovery).not.toBeInTheDocument());
      expect(await screen.findByRole("dialog", { name: "Which repeating tasks do you need to tick off?" })).toBeVisible();
      expect(screen.getByRole("switch", { name: "I need to tick this off: Class" })).toBeEnabled();
    } finally {
      if (clipboard) Object.defineProperty(navigator, "clipboard", clipboard);
      else Reflect.deleteProperty(navigator, "clipboard");
      if (fallback) Object.defineProperty(document, "execCommand", fallback);
      else Reflect.deleteProperty(document, "execCommand");
    }
  });

  it("can close Undo and dismiss one interrupted draft without losing the next draft", async () => {
    localStorage.setItem("tasktide:onboarding:v1.18.4", "done");
    const items = ["First", "Second"].map(title => ({
      id: title, title, content: "- [ ] " + title, emergency: 2, done: false,
      createdAt: "2026-12-02", updatedAt: "2026-12-02",
    }));
    storageMocks.loadReminders.mockResolvedValueOnce(items).mockResolvedValueOnce(items.slice(1)).mockResolvedValue([]);
    const conflicts: Array<() => void> = [];
    storageMocks.saveReminder.mockImplementation(() => new Promise<void>(resolve => {
      conflicts.push(resolve);
    }));
    renderWithProviders(<App />, "/reminders");
    for (const [index, item] of items.entries()) {
      fireEvent.click(await screen.findByRole("checkbox", { name: item.title }));
      const undoAlert = screen.getByRole("button", { name: "Undo" }).closest('[role="alert"]') as HTMLElement;
      fireEvent.click(within(undoAlert).getByRole("button", { name: "Close" }));
      fireEvent.doubleClick(screen.getByRole("heading", { name: item.title }));
      fireEvent.change(screen.getByRole("textbox", { name: "Note" }), { target: { value: item.title + " draft" } });
      await waitFor(() => expect(conflicts).toHaveLength(index + 1));
      await act(async () => conflicts[index]());
    }
    const draftAlert = screen.getByRole("button", { name: "Copy my text" }).closest('[role="alert"]') as HTMLElement;
    fireEvent.click(within(draftAlert).getByRole("button", { name: "Close" }));
    const clipboard = Object.getOwnPropertyDescriptor(navigator, "clipboard");
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    try {
      fireEvent.click(screen.getByRole("button", { name: "Copy my text" }));
      expect(writeText).toHaveBeenCalledWith("Second draft");
      await waitFor(() => expect(screen.queryByRole("button", { name: "Copy my text" })).toBeNull());
    } finally {
      if (clipboard) Object.defineProperty(navigator, "clipboard", clipboard);
      else Reflect.deleteProperty(navigator, "clipboard");
    }
  });

  it("switches navigation labels when the language toggle is used", async () => {
    const user = userEvent.setup();
    localStorage.setItem("tasktide:onboarding:v1.18.4", "done");

    renderWithProviders(<App />);

    await waitFor(() => {
      expect(screen.getAllByRole("link", { name: "Plan" }).length).toBeGreaterThan(0);
    });
    await user.click(screen.getAllByRole("link", { name: "Settings" })[0]);
    expect(await screen.findByRole("heading", { name: "Settings" })).toBeInTheDocument();
    await user.click(await screen.findByRole("link", { name: /^Look and language/ }));
    await user.click(screen.getByRole("button", { name: "中文" }));

    await waitFor(() => {
      expect(screen.getAllByRole("link", { name: "计划" }).length).toBeGreaterThan(0);
    });
    expect(screen.getByRole("heading", { name: "设置" })).toBeInTheDocument();
  });

  it("shows onboarding once and stores completion after the user finishes it", async () => {
    const user = userEvent.setup();

    renderWithProviders(<App />);

    expect(screen.queryByText("What's New")).not.toBeInTheDocument();
    expect(await screen.findByRole("dialog", { name: "Quick tour" })).toBeInTheDocument();
    expect(screen.getByText("Type a task here and press Enter. It does not need a date.")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByText("Up Next shows today first, then the days that follow. Tick a task when it is done.")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByText("Change the app language between English and Chinese.")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByText("Install TaskTide for quicker access from your home screen.")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Next" }));
    await user.click(screen.getAllByRole("link", { name: "Calendar" })[0]);
    await screen.findByText("6 / 7");
    await user.click(screen.getAllByRole("link", { name: "Help" })[0]);
    await user.click(await screen.findByRole("button", { name: "Done" }, { timeout: 4000 }));

    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: "Quick tour" })).not.toBeInTheDocument();
    });
    expect(localStorage.getItem("tasktide:onboarding:v1.18.4")).toBe("done");
  }, 15000);

  it("does not finish the tour when opening Settings early, and still allows Skip", async () => {
    renderWithProviders(<App />);
    await screen.findByText("1 / 7");
    fireEvent.click(screen.getAllByRole("link", { name: "Settings" })[0]);
    await screen.findByRole("heading", { name: "Settings" });
    expect(localStorage.getItem("tasktide:onboarding:v1.18.4")).toBeNull();
    fireEvent.click(screen.getAllByRole("link", { name: "Plan" })[0]);
    await screen.findByText("1 / 7");
    fireEvent.click(screen.getByRole("button", { name: "Skip" }));
    expect(localStorage.getItem("tasktide:onboarding:v1.18.4")).toBe("done");
  });

  describe("Calendar navigation", () => {
    const viewKey = "tasktide_calendar_view_v1";
    const entries = () => [...screen.getByLabelText("Mobile navigation").querySelectorAll("a")];
    const calendar = () => entries()[1];
    const views = () => screen.getByRole("navigation", { name: "Calendar views" });
    beforeEach(() => localStorage.setItem("tasktide:onboarding:v1.18.4", "done"));
    afterEach(() => vi.restoreAllMocks());

    it.each([
      ["en", ["Plan", "Calendar", "Reminders", "Stats", "Settings"], "Help"],
      ["zh", ["计划", "日历", "提醒", "统计", "设置"], "帮助"],
    ] as const)("shows five entries and separate Help in %s", async (language, names, help) => {
      await i18n.changeLanguage(language);
      renderWithProviders(<App />);
      await screen.findByRole("heading", { level: 1 });
      expect([...document.querySelectorAll(".mobile-bottom-navigation a")].map(link => link.textContent)).toEqual(names);
      expect([...document.querySelectorAll("a[id$=-desktop]")].map(link => link.textContent)).toEqual([...names, help]);
      expect(document.querySelector("header #nav-help-mobile")).toHaveAccessibleName(String(help));
      expect(document.querySelector("aside hr + * #nav-help-desktop")).toHaveAccessibleName(String(help));
      for (const label of document.querySelectorAll(".mobile-bottom-navigation .MuiBottomNavigationAction-label")) {
        const style = getComputedStyle(label);
        expect(style.fontSize).toBe("var(--nav-label-size)");
        expect(style.getPropertyValue("--nav-label-size").replaceAll(" ", "")).toBe("clamp(13px,0.8125rem,4.0625vw)");
      }
    });

    it.each([[320, "en"], [900, "zh"]] as const)("caps the Calendar heading at %i in %s", async (width, language) => {
      setScreenWidth(width);
      await i18n.changeLanguage(language);
      renderWithProviders(<App />, "/day");
      const heading = await screen.findByRole("heading", { level: 1, name: i18n.t("nav.calendar") });
      const style = getComputedStyle(heading);
      expect(style.overflowWrap).toBe("normal");
      expect(style.fontSize).toBe("var(--page-heading-size)");
      expect(style.getPropertyValue("--page-heading-size").replaceAll(" ", ""))
        .toBe(width === 320 ? "min(1.25rem,5.5vw)" : "min(2.125rem,3vw)");
    });

    it("aligns Updates below Help in the desktop sidebar and leaves Help at the right of the phone header", async () => {
      renderWithProviders(<App />);
      await screen.findByRole("heading", { level: 1 });
      const help = document.getElementById("nav-help-desktop");
      const desktop = within(document.querySelector("aside")!).getByRole("button", { name: "Updates" });
      const mobileHelp = document.getElementById("nav-help-mobile")!;
      const helpIcon = help!.querySelector(".MuiButton-startIcon")!;
      const helpTextInset = parseFloat(getComputedStyle(help!).paddingLeft)
        + parseFloat(getComputedStyle(helpIcon.firstElementChild!).fontSize)
        + parseFloat(getComputedStyle(helpIcon).marginRight)
        + parseFloat(getComputedStyle(helpIcon).marginLeft);
      expect(desktop).toHaveStyle({ justifyContent: "flex-start", paddingLeft: helpTextInset + "px" });
      expect(help!.nextElementSibling).toBe(desktop);
      expect(mobileHelp.parentElement!.lastElementChild).toBe(mobileHelp);
    });

    it.each([["/", "Plan"], ["/day", "Calendar"], ["/week", "Calendar"], ["/month", "Calendar"], ["/reminders", "Reminders"]])("marks the entry for %s", async (route, name) => {
      renderWithProviders(<App />, route);
      await screen.findByLabelText("Mobile navigation");
      expect(entries().filter(link => link.getAttribute("aria-current") === "page").map(link => link.textContent)).toEqual([name]);
      expect([...document.querySelectorAll("a[id$=-desktop][aria-current=page]")].map(link => link.textContent)).toEqual([name]);
    });

    it.each([[null, "/week"], ["year", "/week"], ["day", "/day"], ["month", "/month"]])("opens Calendar with %s stored", async (stored, href) => {
      if (stored) localStorage.setItem(viewKey, stored);
      renderWithProviders(<App />);
      await screen.findByLabelText("Mobile navigation");
      expect(calendar()).toHaveAttribute("href", href);
    });

    it("replaces an impossible Month date before switching to Day", async () => {
      setScreenWidth(390);
      renderWithProviders(<App />, "/month?date=2026-02-30");
      const today = dayjs().format("YYYY-MM-DD");
      const chosen = await screen.findByRole("button", { pressed: true, name: new RegExp("^" + today) });
      expect(chosen).toHaveAttribute("aria-current", "date");
      await waitFor(() => expect(within(views()).getByRole("link", { name: "Day" })).toHaveAttribute("href", "/day?date=" + today));
    });

    it("keeps live arrivals while adding on the selected Month day", async () => {
      setScreenWidth(390);
      const date = dayjs().add(2, "day").format("YYYY-MM-DD");
      storageMocks.loadTasks.mockResolvedValueOnce([]).mockResolvedValue([{ ...milk, date }]);
      renderWithProviders(<App />, "/month?date=" + date);
      fireEvent.click((await screen.findAllByRole("button", { name: "Add Task" }))[0]);
      expect(screen.getByLabelText("Begin date")).toHaveValue(date);
      fireEvent.change(screen.getByLabelText("Task name"), { target: { value: "Bread" } });
      fireEvent(window, new Event("focus"));
      await screen.findByText("Milk");
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
      expect(await screen.findByText("Bread")).toBeVisible();
      expect(screen.getByText("Milk")).toBeVisible();
      expect(storageMocks.deleteTask).not.toHaveBeenCalled();
    });

    it("ticks a chosen phone Month day and carries it into Day", async () => {
      setScreenWidth(390);
      const date = dayjs().add(1, "month").date(10).format("YYYY-MM-DD");
      storageMocks.loadTasks.mockResolvedValue([{ ...milk, date }]);
      function Navigation() {
        return <output>{useNavigationType()}</output>;
      }
      renderWithProviders(<><App /><Navigation /></>, "/month?date=" + date.slice(0, 8) + "01");
      fireEvent.click(await screen.findByRole("button", { name: new RegExp("^" + date) }));
      expect(screen.getByText("REPLACE")).toBeInTheDocument();
      expect(within(views()).getByRole("link", { name: "Month" })).toHaveAttribute("aria-current", "page");
      const box = await screen.findByRole("checkbox", { name: "Milk" });
      box.focus();
      fireEvent.click(box);
      await waitFor(() => expect(document.activeElement).toHaveAccessibleName("Add Task"));
      await waitFor(() => expect(storageMocks.updateTask).toHaveBeenCalledWith(expect.objectContaining({ id: "milk", completedAt: expect.any(String) }), expect.objectContaining({ id: "milk" })));
      const day = within(views()).getByRole("link", { name: "Day" });
      expect(day).toHaveAttribute("href", "/day?date=" + date);
      fireEvent.click(day);
      expect(await screen.findByText(dayjs(date).format("MMM D"))).toBeVisible();
      fireEvent.click(screen.getByText("Undo"));
      expect(await screen.findByRole("checkbox", { name: "Milk" })).not.toBeChecked();
    });

    it("remembers the last view and keeps the day when switching", async () => {
      renderWithProviders(<App />, "/day?date=2026-02-10");
      await screen.findByText("Tuesday, Feb 10");
      expect(calendar()).toHaveAttribute("href", "/day");
      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Calendar");
      expect(within(views()).getAllByRole("link").map(link => link.getAttribute("href")))
        .toEqual(["/day?date=2026-02-10", "/week?date=2026-02-10", "/month?date=2026-02-10"]);
      expect(within(views()).getByRole("link", { name: "Week" })).toHaveStyle({ borderRadius: "0" });
      fireEvent.click(within(views()).getByRole("link", { name: "Month" }));
      expect(await screen.findByText(/February 2026/)).toBeVisible();
      expect(within(views()).getByRole("link", { name: "Month" })).toHaveAttribute("aria-current", "page");
      fireEvent.click(entries()[0]);
      expect(localStorage.getItem(viewKey)).toBe("month");
      expect(calendar()).toHaveAttribute("href", "/month");
      expect(screen.queryByRole("navigation", { name: "Calendar views" })).toBeNull();
    });

    it("opens Week when the browser refuses to store the view", async () => {
      const read = Storage.prototype.getItem, write = Storage.prototype.setItem;
      vi.spyOn(Storage.prototype, "getItem").mockImplementation(function (this: Storage, key) {
        if (key === viewKey) throw new Error("blocked");
        return read.call(this, key);
      });
      vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (this: Storage, key, value) {
        if (key === viewKey) throw new Error("blocked");
        write.call(this, key, value);
      });
      renderWithProviders(<App />, "/month");
      fireEvent.click((await screen.findAllByRole("link", { name: "Plan" }))[0]);
      expect(calendar()).toHaveAttribute("href", "/week");
    });
  });

  it.each([
    [1024, false, "day", "en"], [1024, true, "week", "zh"], [390, false, "month", "en"], [390, true, "week", "zh"],
  ] as const)("points the tour at visible targets at %i px, with tasks: %s, through %s, in %s", async (width, withTasks, view, language) => {
    await i18n.changeLanguage(language);
    setScreenWidth(width);
    localStorage.setItem("tasktide_calendar_view_v1", view);
    const phone = width < 900;
    const device = phone ? "mobile" : "desktop";
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      return this.closest(phone ? "[id$=-desktop]" : "[id$=-mobile]") ? new DOMRect(0, 0, 0, 0) : new DOMRect(20, 20, 100, 40);
    });
    const seen: string[] = [];
    const original = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function (this: Element) { seen.push(this.id || this.getAttribute("data-onboarding")!); };
    const day = dayjs().format("YYYY-MM-DD");
    if (withTasks) storageMocks.loadTasks.mockResolvedValue([{ id: "a", title: "Item", type: "ONCE", date: day, createdAt: day, updatedAt: day }]);
    try {
      renderWithProviders(<App />);
      const target = (id: string) => waitFor(() => expect(seen[seen.length - 1]).toBe(id));
      const next = () => fireEvent.click(screen.getByRole("button", { name: language === "zh" ? "下一步" : "Next" }));
      for (const id of ["plan-capture", "heading-next", "nav-settings-" + device, "nav-settings-" + device]) { await target(id); next(); }
      await target("nav-calendar-" + device);
      fireEvent.click(document.getElementById("nav-calendar-" + device)!);
      await target("nav-help-" + device);
      fireEvent.click(document.getElementById("nav-help-" + device)!);
      await screen.findByText("7 / 7", {}, { timeout: 4000 });
      await target("notification-toggle-button");
      expect(document.querySelector("[data-onboarding='notification-toggle-button']")).toHaveAttribute("href", "/settings/notifications");
      if (language === "en") {
        fireEvent.click(screen.getByRole("link", { name: "Open notification settings" }));
        await screen.findByRole("heading", { name: "Settings" });
        expect(screen.queryByRole("dialog", { name: "Quick tour" })).toBeNull();
      } else {
        fireEvent.click(await screen.findByRole("button", { name: "完成" }));
      }
      expect(localStorage.getItem("tasktide:onboarding:v1.18.4")).toBe("done");
    } finally {
      Element.prototype.scrollIntoView = original;
      vi.restoreAllMocks();
      setScreenWidth(1024);
    }
  }, 15000);

  it("starts the tour once Plan opens when another page was opened first", async () => {
    renderWithProviders(<App />, "/settings");
    await screen.findByRole("heading", { name: "Settings" });
    expect(screen.queryByRole("dialog", { name: "Quick tour" })).toBeNull();
    fireEvent.click(document.getElementById("nav-plan-mobile")!);
    expect(await screen.findByText("1 / 7")).toBeVisible();
  });

  it("does not auto-open release notes for first-time users", async () => {
    renderWithProviders(<App />);

    expect(await screen.findByRole("dialog", { name: "Quick tour" })).toBeInTheDocument();
    expect(screen.queryByText("What's New")).not.toBeInTheDocument();
  });

  it("renders mobile bottom navigation on small screens", async () => {
    setScreenWidth(390);

    renderWithProviders(<App />, "/day");

    await waitFor(() => {
      expect(screen.getByLabelText("Mobile navigation")).toBeInTheDocument();
    });

    expect(screen.getAllByRole("link", { name: "Plan" }).length).toBeGreaterThan(0);
  });

  it("applies the bottom inset once on the mobile navigation paper, capped at 12 px", async () => {
    setScreenWidth(390);
    renderWithProviders(<App />);
    const bar = await screen.findByLabelText("Mobile navigation");
    const main = screen.getByRole("main");
    const styles = [...document.querySelectorAll("style")].map(style => style.textContent ?? "");
    const insets = (element: Element) => styles
      .filter(css => [...element.classList].some(name => css.includes(`.${name}{`)))
      .flatMap(css => css.replace(/\s/g, "").match(/padding-bottom:[^;]*safe-area-inset-bottom[^;]*/g) ?? []);
    const inset = "min(env(safe-area-inset-bottom),12px)";
    expect([insets(bar.parentElement!), insets(bar), insets(main)]).toEqual([
      [`padding-bottom:${inset}`], [], [`padding-bottom:calc(64px+${inset})`],
    ]);
  });

  it("keeps mobile bottom navigation above overlapping page content", async () => {
    setScreenWidth(390);

    renderWithProviders(<App />);

    const mobileNavigation = await screen.findByLabelText("Mobile navigation");
    const mobileNavigationPaper = mobileNavigation.parentElement;

    expect(mobileNavigationPaper).toHaveStyle({ zIndex: "1700" });
  });

  it("hides mobile bottom navigation while the task dialog is open", async () => {
    const user = userEvent.setup();
    setScreenWidth(390);

    renderWithProviders(<App />, "/day");

    await waitFor(() => {
      expect(screen.getByLabelText("Mobile navigation")).toBeInTheDocument();
    });

    await user.click(screen.getAllByRole("button", { name: "Add Task" })[0]);

    await waitFor(() => {
      expect(screen.getByLabelText("Mobile navigation")).not.toBeVisible();
    });

    await user.click(screen.getByRole("button", { name: "Cancel" }));

    await waitFor(() => {
      expect(screen.getByLabelText("Mobile navigation")).toBeVisible();
    });
  });

  it("refreshes on visibility and focus while keeping open drafts", async () => {
    localStorage.setItem("tasktide:onboarding:v1.18.4", "done");
    const task = { id: "one", type: "ONCE", date: "2026-12-23", title: "First title", description: "Note" };
    storageMocks.loadTasks.mockResolvedValueOnce([task])
      .mockResolvedValueOnce([{ ...task, title: "Remote title" }])
      .mockResolvedValueOnce([{ ...task, title: "Latest title" }]);
    renderWithProviders(<App />, "/day?date=2026-12-23");
    fireEvent.doubleClick(await screen.findByText("First title"));
    const note = screen.getByRole("textbox", { name: "Note" });
    fireEvent.change(note, { target: { value: "My draft" } });
    fireEvent(document, new Event("visibilitychange"));
    expect(await screen.findByText("Remote title")).toBeVisible();
    expect(note).toHaveValue("My draft");
    fireEvent.keyDown(note, { key: "Escape" });
    fireEvent.click(screen.getAllByRole("button", { name: "Add Task" })[0]);
    fireEvent.change(screen.getByLabelText("Task name"), { target: { value: "Draft task" } });
    fireEvent(window, new Event("focus"));
    await waitFor(() => expect(storageMocks.loadTasks).toHaveBeenCalledTimes(3));
    expect(screen.getByLabelText("Task name")).toHaveValue("Draft task");
  });

  it("waits for saves and retries a refresh when another edit arrives during the read", async () => {
    localStorage.setItem("tasktide:onboarding:v1.18.4", "done");
    let finishSave!: () => void;
    let finishRead!: (tasks: unknown[]) => void;
    storageMocks.createTask.mockImplementationOnce(() => new Promise<void>(resolve => { finishSave = resolve; }));
    storageMocks.loadTasks.mockResolvedValueOnce([])
      .mockImplementationOnce(() => new Promise(resolve => { finishRead = resolve; }))
      .mockImplementation(async () => storageMocks.createTask.mock.calls.map(([task]) => task));
    renderWithProviders(<App />, "/day");
    async function add(title: string) {
      fireEvent.click((await screen.findAllByRole("button", { name: "Add Task" }))[0]);
      fireEvent.change(screen.getByLabelText("Task name"), { target: { value: title } });
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
      expect(await screen.findByText(title)).toBeVisible();
    }
    await add("First save");
    await act(async () => { window.dispatchEvent(new Event("focus")); });
    expect(storageMocks.loadTasks).toHaveBeenCalledTimes(1);
    await act(async () => finishSave());
    await waitFor(() => expect(finishRead).toBeDefined());
    await add("Second save");
    await act(async () => finishRead([]));
    expect(screen.getByText("Second save")).toBeVisible();
    expect(screen.getByText("First save")).toBeVisible();
    expect(storageMocks.loadTasks).toHaveBeenCalledTimes(3);
  });

  it.each(["en", "zh"])("restores saved tasks and shows one refusal in %s", async (language) => {
    localStorage.setItem("tasktide:onboarding:v1.18.4", "done");
    storageMocks.createTask.mockResolvedValue(1);
    renderWithProviders(<App />, "/day");
    fireEvent.click((await screen.findAllByRole("button", { name: "Add Task" }))[0]);
    fireEvent.change(screen.getByLabelText("Task name"), { target: { value: "Refused task" } });
    const submit = screen.getByRole("button", { name: "Save" });
    await act(async () => { await i18n.changeLanguage(language); });
    fireEvent.click(submit);
    const message = language === "en" ? "Some task changes could not be saved." : "部分任务更改未能保存。";
    expect(await screen.findAllByText(message)).toHaveLength(1);
    expect(screen.queryByText("Refused task")).toBeNull();
    expect(storageMocks.loadTasks).toHaveBeenCalledTimes(2);
  });

  it("keeps a new task visible when storage accepts it for offline sync", async () => {
    const user = userEvent.setup();

    renderWithProviders(<App />, "/day");

    await waitFor(() => {
      expect(screen.getAllByRole("button", { name: "Add Task" }).length).toBeGreaterThan(0);
    });

    await user.click(screen.getAllByRole("button", { name: "Add Task" })[0]);
    await user.type(screen.getByLabelText("Task name"), "Unsaved task");
    await user.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => {
      expect(screen.getByText("Unsaved task")).toBeInTheDocument();
    });

    expect(storageMocks.loadTasks).toHaveBeenCalledTimes(1);
  });

  it("loads account connections after login and merges them into saved accounts", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ avatar: null }) })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ connections: [{ username: "sam", switchToken: "tok-sam" }] }),
      });
    vi.stubGlobal("fetch", fetchMock);

    renderWithProviders(<App />);

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith("/api/account-connections", { credentials: "include" });
      expect(storageMocks.addSavedAccount).toHaveBeenCalledWith("sam", "tok-sam");
    });
  });

  it.each(["off", "signed out"])("suppresses page notifications while %s", async state => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-04-26T07:59:20"));
    storageMocks.loadTasks.mockResolvedValue([milk]);
    const notify = vi.fn(function Notification() {});
    vi.stubGlobal("Notification", Object.assign(notify, { permission: "granted" }));
    if (state === "signed out") storageMocks.loadSession.mockResolvedValue(null);
    else localStorage.setItem("tasktide_notifications_off", "1");
    await act(async () => { renderWithProviders(<App />); });
    await act(async () => { await vi.advanceTimersByTimeAsync(60000); });
    expect(notify).not.toHaveBeenCalled();
  });

  it("finishes turning off at login and leaves the device alone on language changes", async () => {
    localStorage.setItem("tasktide_notifications_off", "1");
    vi.stubGlobal("Notification", { permission: "granted" });
    vi.stubGlobal("PushManager", class {});
    const getRegistration = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: { getRegistration } });
    try {
      renderWithProviders(<App />);
      await waitFor(() => expect(getRegistration).toHaveBeenCalledOnce());
      await act(async () => { await i18n.changeLanguage("zh"); });
      expect(getRegistration).toHaveBeenCalledOnce();
    } finally {
      Reflect.deleteProperty(navigator, "serviceWorker");
    }
  });

  it("registers once per time zone change on focus or return to the page", async () => {
    const zones: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url, options) => {
      if (url.endsWith("/notifications/subscriptions")) zones.push(JSON.parse(options.body).timezone);
      return Response.json({});
    }));
    vi.stubGlobal("Notification", { permission: "granted" });
    vi.stubGlobal("PushManager", class {});
    const device = { endpoint: "phone", toJSON: () => ({ keys: {} }) };
    Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: {
      register: async () => ({ pushManager: { getSubscription: async () => device } }),
    } });
    const options = Intl.DateTimeFormat().resolvedOptions();
    const zone = vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockReturnValue({ ...options, timeZone: "UTC" });
    try {
      renderWithProviders(<App />);
      await waitFor(() => expect(zones).toEqual(["UTC"]));
      await act(async () => { window.dispatchEvent(new Event("focus")); });
      expect(zones).toEqual(["UTC"]);
      zone.mockReturnValue({ ...options, timeZone: "Asia/Shanghai" });
      await act(async () => { window.dispatchEvent(new Event("focus")); });
      zone.mockReturnValue({ ...options, timeZone: "America/Vancouver" });
      await act(async () => { document.dispatchEvent(new Event("visibilitychange")); });
      expect(zones).toEqual(["UTC", "Asia/Shanghai", "America/Vancouver"]);
    } finally {
      zone.mockRestore();
      Reflect.deleteProperty(navigator, "serviceWorker");
    }
  });

  it("turns off an unanswered App registration and discards the queued card registration", async () => {
    localStorage.setItem("tasktide:onboarding:v1.18.4", "done");
    const requests = vi.fn();
    const unsubscribe = vi.fn().mockResolvedValue(true);
    const device = { endpoint: "stalled-app", unsubscribe, toJSON: () => ({ keys: {} }) };
    const worker = async () => ({ pushManager: { getSubscription: async () => device } });
    vi.stubGlobal("PushManager", class {});
    vi.stubGlobal("Notification", { permission: "granted" });
    vi.stubGlobal("fetch", vi.fn((url: string, options?: RequestInit) => {
      if (url.endsWith("/notifications/subscriptions")) {
        requests(options);
        if (options?.method === "POST") return new Promise(() => {});
      }
      return Promise.resolve(Response.json({}));
    }));
    Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: { register: worker, getRegistration: worker } });
    try {
      renderWithProviders(<App />);
      await waitFor(() => expect(requests).toHaveBeenCalledOnce());
      fireEvent.click(screen.getAllByRole("link", { name: "Settings" })[0]);
      fireEvent.click(await screen.findByRole("link", { name: /^Notifications/ }));
      const toggle = await screen.findByRole("switch", { name: "On this device" });
      expect(toggle).toBeDisabled();
      fireEvent.click(await screen.findByRole("button", { name: "Turn off notifications" }, { timeout: 4500 }));
      expect(await screen.findByText("This device gets no notifications.")).toBeVisible();
      expect(requests.mock.calls.map(([options]) => options.method)).toEqual(["POST", "DELETE"]);
      expect(requests.mock.calls[0][0].signal.aborted).toBe(true);
      expect(unsubscribe).toHaveBeenCalledOnce();
    } finally {
      Reflect.deleteProperty(navigator, "serviceWorker");
    }
  });

  it("sends the device DELETE before POST /logout even if the DELETE never answers", async () => {
    localStorage.setItem("tasktide:onboarding:v1.18.4", "done");
    const actual = await vi.importActual<typeof import("../src/app/storage")>("../src/app/storage");
    actual.setAuth("tom");
    storageMocks.logoutUser.mockImplementation(actual.logoutUser);
    const requests: string[] = [];
    const unsubscribe = vi.fn().mockRejectedValue(new Error("Browser unsubscribe failed"));
    const device = { endpoint: "logout-device", unsubscribe, toJSON: () => ({ keys: {} }) };
    const worker = async () => ({ pushManager: { getSubscription: async () => device } });
    vi.stubGlobal("Notification", { permission: "granted" });
    vi.stubGlobal("PushManager", class {});
    vi.stubGlobal("fetch", vi.fn((url: string, options?: RequestInit) => {
      if (url.endsWith("/notifications/subscriptions") || url.endsWith("/logout")) {
        requests.push(`${options?.method} ${url}`);
        if (options?.method === "DELETE") return new Promise<Response>(() => {});
      }
      return Promise.resolve(Response.json({}));
    }));
    Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: { register: worker, getRegistration: worker } });
    const reportError = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      renderWithProviders(<App />, "/settings/notifications");
      await screen.findByText("This device gets notifications.");
      const logout = screen.getByRole("button", { name: "Logout" });
      await act(async () => { fireEvent.click(logout); });
      expect(requests.slice(-2)).toEqual(["DELETE /api/notifications/subscriptions", "POST /api/logout"]);
      expect(unsubscribe).toHaveBeenCalledOnce();
    } finally {
      reportError.mockRestore();
      Reflect.deleteProperty(navigator, "serviceWorker");
    }
  });

  it("forgets the page reminder window on logout before signing back in", async () => {
    localStorage.setItem("tasktide:onboarding:v1.18.4", "done");
    const notify = vi.fn(function () {});
    vi.stubGlobal("Notification", Object.assign(notify, { permission: "granted" }));
    vi.stubGlobal("fetch", vi.fn(async (url: string) =>
      Response.json(url.endsWith("/login") ? { username: "tom", role: "USER" } : {})));
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-04-26T07:50:00"));
    storageMocks.loadTasks.mockResolvedValue([milk]);
    renderWithProviders(<App />, "/settings");
    fireEvent.click(await screen.findByRole("button", { name: "Logout" }));
    await screen.findByLabelText(/Username/);
    vi.setSystemTime(new Date("2026-04-26T08:30:00"));
    fireEvent.change(screen.getByLabelText(/Username/), { target: { value: "tom" } });
    fireEvent.change(screen.getByLabelText(/^Password/), { target: { value: "password" } });
    fireEvent.click(screen.getByRole("button", { name: /^Log ?in$/i }));
    await screen.findAllByRole("link", { name: "Settings" });
    expect(notify).not.toHaveBeenCalled();
  });

  it("preserves the page reminder window when the language changes", async () => {
    localStorage.setItem("tasktide:onboarding:v1.18.4", "done");
    const notify = vi.fn(function () {});
    vi.stubGlobal("Notification", Object.assign(notify, { permission: "granted" }));
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-04-26T07:59:55"));
    storageMocks.loadTasks.mockResolvedValue([milk]);
    renderWithProviders(<App />);
    await screen.findByRole("heading", { name: "Plan" });
    vi.setSystemTime(new Date("2026-04-26T08:01:01"));
    await act(async () => { await i18n.changeLanguage("zh"); });
    expect(notify).toHaveBeenCalledOnce();
  });

  it("stores daily notification dedupe state in the retained history key", async () => {
    const notificationMock = vi.fn(function notificationConstructor(this: { close: ReturnType<typeof vi.fn>; onclick: null }) {
      this.close = vi.fn();
      this.onclick = null;
    });
    const notificationApi = Object.assign(notificationMock, {
      permission: "granted",
      requestPermission: vi.fn(),
    });

    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-04-26T07:59:20"));
    storageMocks.loadTasks.mockResolvedValue([milk]);
    vi.stubGlobal("Notification", notificationApi);
    Object.defineProperty(window, "Notification", {
      configurable: true,
      writable: true,
      value: notificationApi,
    });

    await act(async () => {
      renderWithProviders(<App />);
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60000);
    });

    expect(notificationMock).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem(NOTIFICATION_HISTORY_KEY)).toContain("daily:tom:2026-04-26:morning");
    expect(localStorage.getItem("notified-Sun Apr 26 2026-10")).toBeNull();
  });

  function stubPage(settings: object, time: string, tasks: object[] = [milk]) {
    const shown: { title: string; body: string; tag: string; onclick: () => void }[] = [];
    vi.stubGlobal("Notification", Object.assign(vi.fn(function (this: { close: () => void }, title: string, options: { body: string; tag: string }) {
      this.close = vi.fn();
      shown.push(Object.assign(this, { title, ...options, onclick: () => {} }));
    }), { permission: "granted" }));
    vi.stubGlobal("fetch", vi.fn(async (url: string) => Response.json(url.endsWith("/user/notifications") ? settings : {})));
    storageMocks.loadTasks.mockResolvedValue(tasks);
    vi.useFakeTimers();
    vi.setSystemTime(new Date(time));
    return shown;
  }
  const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

  it("shows the daily messages of the page at the account's times and opens Plan on a click", async () => {
    const essay = { ...milk, id: "essay", title: "**Essay**", deadline: "2026-04-26" };
    const shown = stubPage({ notifyBefore: 15, morningTime: "06:30", eveningTime: "06:32" }, "2026-04-26T06:29:20",
      [milk, essay, { ...milk, id: "tax", title: "Tax form", date: null, deadline: "2026-04-27" }]);
    await act(async () => { renderWithProviders(<App />, "/settings/notifications"); });
    expect(shown).toEqual([]);
    await wait(60000);
    expect(shown.map(({ title, body, tag }) => ({ title, body, tag }))).toEqual([
      { title: "2 tasks today", body: "Essay (due today), Milk\nDue tomorrow: Tax form", tag: "daily:tom:2026-04-26:morning" }]);
    await wait(120000);
    expect(shown.slice(1).map(({ title, body, tag }) => ({ title, body, tag }))).toEqual([
      { title: "2 tasks still open today", body: "Essay (due today), Milk", tag: "daily:tom:2026-04-26:evening" }]);
    await wait(180000);
    expect(shown).toHaveLength(2);
    expect(screen.queryByRole("heading", { name: "Plan" })).toBeNull();
    await act(async () => shown[0].onclick());
    expect(screen.getByRole("heading", { name: "Plan" })).toBeVisible();
  });

  it.each([
    ["is off", { notifyBefore: 15, morningTime: "off", eveningTime: "off" }, "2026-04-26T07:59:20", [milk]],
    ["has nothing to say", { notifyBefore: 15 }, "2026-04-26T07:59:20", [{ ...milk, date: "2026-04-20" }]],
    ["was due just before the page was opened", { notifyBefore: 15 }, "2026-04-26T08:00:20", [milk]],
  ])("shows no daily message that %s", async (_, settings, time, tasks) => {
    const shown = stubPage(settings, time, tasks);
    await act(async () => { renderWithProviders(<App />); });
    await wait(120000);
    expect(shown).toEqual([]);
  });

  it("shows the morning message once tasks and settings are there, and after the computer slept", async () => {
    const shown = stubPage({}, "2026-04-26T07:59:50");
    let settle!: (response: Response) => void;
    let load!: (tasks: object[]) => void;
    vi.stubGlobal("fetch", vi.fn(async (url: string) => url.endsWith("/user/notifications")
      ? new Promise<Response>(resolve => { settle = resolve; }) : Response.json({})));
    storageMocks.loadTasks.mockReturnValue(new Promise(resolve => { load = resolve; }));
    await act(async () => { renderWithProviders(<App />); });
    await wait(30000);
    await act(async () => load([milk]));
    await wait(60000);
    expect(shown).toEqual([]);
    await act(async () => settle(Response.json({ notifyBefore: 15 })));
    expect(shown.map(item => item.title)).toEqual(["1 task today"]);
    vi.setSystemTime(new Date("2026-04-26T19:00:00"));
    await wait(60000);
    expect(shown.map(item => item.title)).toEqual(["1 task today", "1 task still open today"]);
  });

  it("shows a message set for the last minute of the day after midnight, but none of yesterday after a night asleep", async () => {
    const shown = stubPage({ notifyBefore: 15, morningTime: "off", eveningTime: "23:59" }, "2026-04-26T23:58:30",
      [milk, { ...milk, id: "next", date: "2026-04-27" }]);
    await act(async () => { renderWithProviders(<App />); });
    vi.setSystemTime(new Date("2026-04-26T23:59:10"));
    await wait(60000);
    expect(shown.map(item => item.tag)).toEqual(["daily:tom:2026-04-26:evening"]);
    localStorage.removeItem(NOTIFICATION_HISTORY_KEY);
    vi.setSystemTime(new Date("2026-04-28T07:00:00"));
    await wait(60000);
    expect(shown).toHaveLength(1);
  });

  it("changes the daily messages in Settings, one field at a time", async () => {
    const saves: object[] = [];
    let stored = { notifyBefore: 15, morningTime: "08:00", eveningTime: "off" };
    let fail = false;
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      if (!url.endsWith("/user/notifications")) return Response.json({});
      if (init?.method) {
        const change = JSON.parse(String(init.body));
        saves.push(change);
        if (fail) return new Response(null, { status: 500 });
        stored = { ...stored, ...change };
      }
      return Response.json(stored);
    }));
    renderWithProviders(<App />, "/settings/notifications");
    const evening = await screen.findByRole("switch", { name: "Evening message" });
    await waitFor(() => expect(evening).not.toBeChecked());
    expect(screen.queryByLabelText("Evening message: time")).toBeNull();
    fireEvent.click(evening);
    expect(await screen.findByLabelText("Evening message: time")).toHaveValue("17:00");
    await waitFor(() => expect(evening).toBeEnabled());
    const time = screen.getByLabelText("Morning message: time");
    fireEvent.change(time, { target: { value: "" } });
    fireEvent.blur(time);
    expect(time).toHaveValue("08:00");
    fireEvent.change(time, { target: { value: "06:45" } });
    expect(saves).toEqual([{ eveningTime: "17:00" }]);
    fireEvent.keyDown(time, { key: "Enter" });
    fireEvent.blur(time);
    await waitFor(() => expect(time).toBeEnabled());
    expect(time).toHaveValue("06:45");
    fail = true;
    fireEvent.click(screen.getByRole("switch", { name: "Morning message" }));
    expect(await screen.findByText(/previous choice/i)).toBeVisible();
    expect(screen.getByRole("switch", { name: "Morning message" })).toBeChecked();
    expect(saves).toEqual([{ eveningTime: "17:00" }, { morningTime: "06:45" }, { morningTime: "off" }]);
    expect(JSON.parse(localStorage.getItem("tasktide_notify:tom")!)).toEqual({ notifyBefore: 15, morningTime: "06:45", eveningTime: "17:00" });
  });

  it("keeps every click while an earlier choice is still being saved", async () => {
    const saves: object[] = [];
    const answers: (() => void)[] = [];
    let stored: Record<string, unknown> = { notifyBefore: 15, morningTime: "08:00", eveningTime: "17:00" };
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      if (!url.endsWith("/user/notifications")) return Response.json({});
      if (!init?.method) return Response.json(stored);
      const change = JSON.parse(String(init.body));
      saves.push(change);
      return new Promise<Response>(resolve => answers.push(() => {
        if ("notifyBefore" in change) return resolve(new Response(null, { status: 500 }));
        stored = { ...stored, ...change };
        resolve(Response.json(stored));
      }));
    }));
    renderWithProviders(<App />, "/settings/notifications");
    const time = await screen.findByLabelText("Morning message: time");
    const evening = screen.getByRole("switch", { name: "Evening message" });
    await waitFor(() => expect(localStorage.getItem("tasktide_notify:tom")).toContain("08:00"));
    fireEvent.change(time, { target: { value: "06:45" } });
    fireEvent.blur(time);
    expect(evening).toBeEnabled();
    fireEvent.change(screen.getByLabelText(/Before a start, for tasks/), { target: { value: "30" } });
    fireEvent.click(evening);
    expect(evening).not.toBeChecked();
    await act(async () => {});
    expect(saves).toEqual([{ morningTime: "06:45" }]);
    await act(async () => answers[0]());
    await waitFor(() => expect(saves).toHaveLength(2));
    expect([evening.matches(":checked"), (time as HTMLInputElement).value]).toEqual([false, "06:45"]);
    await act(async () => answers[1]());
    await waitFor(() => expect(saves).toHaveLength(3));
    await act(async () => answers[2]());
    await waitFor(() => expect(screen.getByLabelText(/Before a start, for tasks/)).toHaveDisplayValue("15 minutes before"));
    expect(screen.getByText(/previous choice/i)).toBeVisible();
    expect(evening).not.toBeChecked();
    expect(JSON.parse(localStorage.getItem("tasktide_notify:tom")!)).toEqual({ notifyBefore: 15, morningTime: "06:45", eveningTime: "off" });
  });

  it("lets the last notification choice win after leaving Settings and names only its own failure", async () => {
    const saves: object[] = [];
    const answers: ((ok?: boolean) => Promise<void>)[] = [];
    let stored: Record<string, unknown> = { notifyBefore: 15, morningTime: "08:00", eveningTime: "17:00" };
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      if (!url.endsWith("/user/notifications")) return Response.json({});
      if (!init?.method) return Response.json(stored);
      const change = JSON.parse(String(init.body));
      saves.push(change);
      return new Promise<Response>(resolve => answers.push(async (ok = true) => {
        if (ok) stored = { ...stored, ...change };
        await act(async () => resolve(ok ? Response.json(stored) : new Response(null, { status: 500 })));
      }));
    }));
    renderWithProviders(<App />, "/settings/notifications");
    await screen.findByLabelText("Morning message: time");
    const type = (name: string, value: string) => {
      fireEvent.change(screen.getByLabelText(name), { target: { value } });
      fireEvent.blur(screen.getByLabelText(name));
    };
    type("Morning message: time", "06:45");
    fireEvent.click(screen.getByRole("switch", { name: "Evening message" }));
    fireEvent.click(screen.getAllByRole("link", { name: "Plan" })[0]);
    await waitFor(() => expect(screen.queryByLabelText("Morning message: time")).toBeNull());
    fireEvent.click(screen.getAllByRole("link", { name: "Settings" })[0]);
    fireEvent.click(await screen.findByRole("link", { name: /^Notifications/ }));
    expect(await screen.findByLabelText("Morning message: time")).toHaveValue("06:45");
    expect(screen.getByRole("switch", { name: "Evening message" })).not.toBeChecked();
    fireEvent.click(screen.getByRole("switch", { name: "Evening message" }));
    type("Evening message: time", "18:00");
    for (let index = 0; index < 4; index++) {
      await waitFor(() => expect(answers).toHaveLength(index + 1));
      await answers[index]();
    }
    expect(saves).toEqual([{ morningTime: "06:45" }, { eveningTime: "off" }, { eveningTime: "17:00" }, { eveningTime: "18:00" }]);
    expect(stored).toEqual({ notifyBefore: 15, morningTime: "06:45", eveningTime: "18:00" });
    expect(screen.getByLabelText("Evening message: time")).toHaveValue("18:00");
    expect(screen.queryByText(/previous choice/i)).toBeNull();

    const lead = screen.getByLabelText(/Before a start, for tasks/);
    fireEvent.change(lead, { target: { value: "30" } });
    fireEvent.change(lead, { target: { value: "60" } });
    await waitFor(() => expect(answers).toHaveLength(5));
    await answers[4](false);
    await waitFor(() => expect(answers).toHaveLength(6));
    expect(lead).toHaveDisplayValue("1 hour before");
    await answers[5]();
    expect(screen.queryByText(/previous choice/i)).toBeNull();

    fireEvent.change(lead, { target: { value: "30" } });
    fireEvent.click(screen.getByRole("switch", { name: "Evening message" }));
    await waitFor(() => expect(answers).toHaveLength(7));
    await answers[6](false);
    expect(lead).toHaveDisplayValue("1 hour before");
    fireEvent.click(screen.getByRole("switch", { name: "Morning message" }));
    await waitFor(() => expect(answers).toHaveLength(8));
    await answers[7]();
    await waitFor(() => expect(answers).toHaveLength(9));
    await answers[8]();
    expect(screen.getByText(/previous choice/i)).toBeVisible();
    expect(stored).toEqual({ notifyBefore: 60, morningTime: "off", eveningTime: "off" });
  });

  it("shows a failed choice after leaving Settings and sends nothing chosen before a logout", async () => {
    const saves: object[] = [];
    const answers: ((response: Response) => void)[] = [];
    const stored = { notifyBefore: 15, morningTime: "08:00", eveningTime: "17:00" };
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith("/login")) return Response.json({ username: "tom", role: "USER" });
      if (!url.endsWith("/user/notifications")) return Response.json({});
      if (!init?.method) return Response.json(stored);
      saves.push(JSON.parse(String(init.body)));
      return new Promise<Response>(resolve => answers.push(resolve));
    }));
    renderWithProviders(<App />, "/settings/notifications");
    fireEvent.click(await screen.findByRole("switch", { name: "Morning message" }));
    fireEvent.click(screen.getAllByRole("link", { name: "Plan" })[0]);
    await waitFor(() => expect(answers).toHaveLength(1));
    await act(async () => answers[0](new Response(null, { status: 500 })));
    fireEvent.click(screen.getAllByRole("link", { name: "Settings" })[0]);
    fireEvent.click(await screen.findByRole("link", { name: /^Notifications/ }));
    expect(await screen.findByText(/previous choice/i)).toBeVisible();
    expect(screen.getByRole("switch", { name: "Morning message" })).toBeChecked();

    fireEvent.click(screen.getByRole("switch", { name: "Morning message" }));
    expect(screen.queryByText(/previous choice/i)).toBeNull();
    fireEvent.click(screen.getByRole("switch", { name: "Evening message" }));
    await waitFor(() => expect(answers).toHaveLength(2));
    const storage = await import("../src/app/storage");
    const generation = storage.getAuthGeneration();
    fireEvent.click(screen.getByRole("button", { name: "Logout" }));
    fireEvent.change(await screen.findByLabelText(/Username/), { target: { value: "tom" } });
    fireEvent.change(screen.getByLabelText(/^Password/), { target: { value: "password" } });
    fireEvent.click(screen.getByRole("button", { name: /^Log ?in$/i }));
    await screen.findAllByRole("link", { name: "Settings" });
    expect(storage.getAuthGeneration()).not.toBe(generation);
    await act(async () => answers[1](Response.json({ ...stored, morningTime: "off" })));
    await act(async () => {});
    expect(saves).toEqual([{ morningTime: "off" }, { morningTime: "off" }]);
    fireEvent.click(screen.getAllByRole("link", { name: "Settings" })[0]);
    fireEvent.click(await screen.findByRole("link", { name: /^Notifications/ }));
    expect(await screen.findByRole("switch", { name: "Evening message" })).toBeChecked();
    expect(screen.getByRole("switch", { name: "Morning message" })).toBeChecked();
    expect(screen.queryByText(/previous choice/i)).toBeNull();
  });

  it("does not request notification permission on startup or generic app interactions", async () => {
    const requestPermission = vi.fn().mockResolvedValue("granted");
    const notificationApi = function notificationConstructor() {};
    Object.assign(notificationApi, {
      permission: "default",
      requestPermission,
    });

    vi.stubGlobal("Notification", notificationApi);
    Object.defineProperty(window, "Notification", {
      configurable: true,
      writable: true,
      value: notificationApi,
    });

    renderWithProviders(<App />);
    await waitFor(() => {
      expect(screen.getAllByRole("link", { name: "Plan" }).length).toBeGreaterThan(0);
    });

    expect(requestPermission).not.toHaveBeenCalled();

    await act(async () => {
      window.dispatchEvent(new PointerEvent("pointerdown"));
      window.dispatchEvent(new KeyboardEvent("keydown"));
    });

    expect(requestPermission).not.toHaveBeenCalled();
  });

  it("prunes stale notification history before writing the next reminder", async () => {
    const notificationMock = vi.fn(function notificationConstructor(this: { close: ReturnType<typeof vi.fn>; onclick: null }) {
      this.close = vi.fn();
      this.onclick = null;
    });
    const notificationApi = Object.assign(notificationMock, {
      permission: "granted",
      requestPermission: vi.fn(),
    });

    localStorage.setItem(NOTIFICATION_HISTORY_KEY, JSON.stringify([
      {
        id: "daily:2026-04-22:10",
        firedAt: "2026-04-22T09:59:59.000Z",
      },
    ]));

    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-04-26T16:59:20"));
    storageMocks.loadTasks.mockResolvedValue([milk]);
    vi.stubGlobal("Notification", notificationApi);
    Object.defineProperty(window, "Notification", {
      configurable: true,
      writable: true,
      value: notificationApi,
    });

    await act(async () => {
      renderWithProviders(<App />);
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60000);
    });

    expect(notificationMock).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem(NOTIFICATION_HISTORY_KEY)).toBe(JSON.stringify([
      {
        id: "daily:tom:2026-04-26:evening",
        firedAt: new Date("2026-04-26T17:00:20").toISOString(),
      },
    ]));
  });

  it.each([
    ["one-time", {}, 1],
    ["finished one-time", { completedAt: "2026-04-26T09:00:00Z" }, 0],
    ["finished occurrence", { recurrence: { frequency: "DAILY" },
      occurrenceOverrides: { "2026-04-26": { completedAt: "2026-04-26T09:00:00Z" } } }, 0],
    ["scheduled", { trackCompletion: false, recurrence: { frequency: "DAILY" } }, 1],
    ["ticked", { trackCompletion: false, recurrence: { frequency: "DAILY" },
      occurrenceOverrides: { "2026-04-26": { completedAt: "2026-04-26T09:00:00Z" } } }, 1],
    ["skipped", { trackCompletion: false, recurrence: { frequency: "DAILY" },
      occurrenceOverrides: { "2026-04-26": { deleted: true } } }, 0],
  ] as const)("fires the expected %s task reminders when the interval crosses the 15-minute window late", async (_, schedule, count) => {
    const notificationMock = vi.fn(function notificationConstructor(this: { close: ReturnType<typeof vi.fn>; onclick: null }) {
      this.close = vi.fn();
      this.onclick = null;
    });
    const notificationApi = Object.assign(notificationMock, {
      permission: "granted",
      requestPermission: vi.fn(),
    });

    storageMocks.loadTasks.mockResolvedValue([
      {
        id: "task-1",
        title: "**Standup** :blue[Friday]",
        type: "ONCE",
        date: "2026-04-26",
        startTime: "14:15",
        completedAt: null,
        ...schedule,
        createdAt: "2026-04-26T08:00:00.000Z",
        updatedAt: "2026-04-26T08:00:00.000Z",
      },
    ]);
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-04-26T13:59:20"));
    vi.stubGlobal("Notification", notificationApi);
    Object.defineProperty(window, "Notification", {
      configurable: true,
      writable: true,
      value: notificationApi,
    });

    await act(async () => {
      renderWithProviders(<App />);
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60000);
    });

    expect(notificationMock).toHaveBeenCalledTimes(count);
    if (!count) return;
    expect(notificationMock).toHaveBeenCalledWith("Task Starting Soon: Standup Friday", expect.anything());
    expect(localStorage.getItem(NOTIFICATION_HISTORY_KEY)).toContain("task:task-1:2026-04-26:14:15");
  });
});

it("keeps horizontal clipping on the app root and off the document during scroll lock", async () => {
  const { default: source } = await import("../src/app/theme.ts?raw");
  for (const selector of ["html", "body"]) {
    expect(source.match(new RegExp(selector + ": \\{([^}]*)\\}"))?.[1]).not.toContain("overflowX");
  }
  expect(source).toMatch(/"#root": \{[^}]*overflowX: "clip"/);
});
