import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { useEffect, useState, type ComponentProps } from "react";
import { useNavigate } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import App from "../src/App";
import { getReleaseNotesSeenKey, LATEST_RELEASE_ID } from "../src/app/releaseNotes";
import { loadCachedTasks, saveCachedTasks, setAuth } from "../src/app/storage";
import { ONBOARDING_STORAGE_KEY } from "../src/app/helpCenter";
import { renderWithProviders } from "./test-utils";
import { setScreenWidth } from "./setup";

const release = vi.hoisted(() => ({ pending: null as Promise<void> | null }));
vi.mock("../src/components/ReleaseNotesCenter", async importOriginal => {
  const { ReleaseNotesCenter } = await importOriginal<typeof import("../src/components/ReleaseNotesCenter")>();
  return {
    ReleaseNotesCenter: function DelayedReleaseNotes(props: ComponentProps<typeof ReleaseNotesCenter>) {
      const [pending] = useState(() => release.pending);
      const [ready, setReady] = useState(!pending);
      useEffect(() => { void pending?.then(() => setReady(true)); }, [pending]);
      return ready ? <ReleaseNotesCenter {...props} /> : null;
    },
  };
});

const title = "Which repeating tasks do you need to tick off?";
let tasksAvailable = true;
beforeEach(() => {
  release.pending = null;
  localStorage.clear();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-24T12:00"));
  localStorage.setItem(ONBOARDING_STORAGE_KEY, "done");
  const task = { id: "rent", title: "Rent", type: "RECURRING", beginDate: "2020-01-01",
    recurrence: { frequency: "MONTHLY" }, createdAt: "", updatedAt: "" };
  tasksAvailable = true;
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    if (url.endsWith("/session")) return Response.json({ username: " Tom ", role: "USER" });
    if (url.endsWith("/login")) return Response.json({ username: "Bob", role: "USER" });
    if (url.endsWith("/tasks") && !tasksAvailable) throw new TypeError("offline");
    return Response.json(url.endsWith("/tasks") ? [task] : []);
  }));
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.useRealTimers(); });

it("reserves the first dialog for the release announcement while it is pending", async () => {
  let showAnnouncement!: () => void;
  release.pending = new Promise<void>(resolve => { showAnnouncement = resolve; });
  renderWithProviders(<App/>);
  await screen.findByRole("heading", { name: "Plan" });
  expect(screen.queryByRole("dialog")).toBeNull();
  await act(async () => showAnnouncement());
  expect((await screen.findAllByRole("dialog", { name: "What's New" }))[0]).toBeVisible();
  fireEvent.click((await screen.findAllByRole("button", { name: "Close" }))[0]);
  expect(await screen.findByRole("dialog", { name: title })).toBeVisible();
});

it("retries on return to Plan, remembers dismissal if storage fails and asks the next account", async () => {
  setScreenWidth(390);
  localStorage.setItem(getReleaseNotesSeenKey(" Tom "), LATEST_RELEASE_ID);
  localStorage.setItem(getReleaseNotesSeenKey("Bob"), LATEST_RELEASE_ID);
  let go!: ReturnType<typeof useNavigate>;
  function History() { go = useNavigate(); return null; }
  renderWithProviders(<><History/><App/></>, "/settings/tasks");
  expect(await screen.findByRole("button", { name: "Review repeating tasks" })).toBeEnabled();
  fireEvent.click(screen.getByRole("button", { name: "Review repeating tasks" }));
  await screen.findByRole("dialog", { name: title });
  expect(document.querySelector(".mobile-bottom-navigation")).toHaveStyle({ display: "none" });
  fireEvent.click(screen.getByRole("button", { name: "Not now" }));
  await waitFor(() => expect(screen.queryByText(title)).toBeNull());
  expect(localStorage.getItem("tasktide_routine_review_v1:tom")).toBeNull();
  act(() => go("/"));
  await screen.findByRole("dialog", { name: title });
  expect(document.querySelector(".mobile-bottom-navigation")).toHaveStyle({ display: "none" });
  act(() => go(-1));
  expect(await screen.findByRole("button", { name: "Review repeating tasks" })).toBeEnabled();
  expect(localStorage.getItem("tasktide_routine_review_v1:tom")).toBeNull();
  act(() => go(1));
  await screen.findByRole("dialog", { name: title });
  const write = Storage.prototype.setItem;
  const attempted: string[] = [];
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(function(this: Storage, key, value) {
    if (key.startsWith("tasktide_routine_review")) { attempted.push(key); throw new Error("storage full"); }
    write.call(this, key, value);
  });
  fireEvent.click(screen.getByRole("button", { name: "Not now" }));
  await waitFor(() => expect(screen.queryByText(title)).toBeNull());
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 100)); });
  expect(screen.queryByText(title)).toBeNull();
  expect(attempted).toEqual(["tasktide_routine_review_v1:tom"]);
  act(() => go("/settings"));
  vi.stubGlobal("location", { ...window.location, reload: vi.fn() });
  fireEvent.click(await screen.findByRole("button", { name: "Logout" }));
  await waitFor(() => expect(window.location.reload).toHaveBeenCalledOnce());
  fireEvent.change(await screen.findByLabelText(/Username/), { target: { value: "Bob" } });
  fireEvent.change(screen.getByLabelText(/^Password/), { target: { value: "password" } });
  fireEvent.click(screen.getByRole("button", { name: /^Log ?in$/i }));
  fireEvent.click(await screen.findByRole("link", { name: /^Tasks/ }));
  await screen.findByRole("button", { name: "Review repeating tasks" });
  act(() => go("/"));
  expect(await screen.findByRole("dialog", { name: title })).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Not now" }));
  expect(attempted.at(-1)).toBe("tasktide_routine_review_v1:bob");
});

it("waits for a successful first task load and retries after reconnect", async () => {
  tasksAvailable = false;
  localStorage.setItem(getReleaseNotesSeenKey(" Tom "), LATEST_RELEASE_ID);
  setAuth(" Tom ");
  const cached = { id: "known", title: "Known rental", type: "RECURRING" as const, beginDate: "2026-01-01",
    recurrence: { frequency: "DAILY" as const }, createdAt: "", updatedAt: "" };
  saveCachedTasks([cached], false);
  renderWithProviders(<App/>, "/settings/tasks");
  expect(await screen.findByRole("button", { name: "Review repeating tasks" })).toBeEnabled();
  saveCachedTasks([cached]);
  fireEvent.click(screen.getAllByRole("link", { name: "Plan" })[0]);
  await screen.findByRole("heading", { name: "Plan", hidden: true });
  expect(screen.queryByText(title)).toBeNull();
  tasksAvailable = true;
  fireEvent(window, new Event("online"));
  expect(await screen.findByRole("dialog", { name: title })).toBeVisible();
});

it.each([[1280, "/"], [390, "/settings"]] as const)(
  "waits for release history on a %i px screen at %s", async (width, route) => {
    setScreenWidth(width);
    localStorage.setItem(getReleaseNotesSeenKey(" Tom "), LATEST_RELEASE_ID);
    tasksAvailable = false;
    let go!: ReturnType<typeof useNavigate>;
    function History() { go = useNavigate(); return null; }
    renderWithProviders(<><History/><App/></>, route);
    const updates = width < 900
      ? await screen.findByRole("button", { name: /^Updates/ })
      : await screen.findByRole("button", { name: "Updates" });
    fireEvent.click(updates);
    expect(await screen.findByText("Release History")).toBeVisible();
    if (route !== "/") act(() => go("/"));
    tasksAvailable = true;
    await act(async () => { fireEvent(window, new Event("focus")); });
    expect(screen.queryByText(title)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(await screen.findByRole("dialog", { name: title })).toBeVisible();
  },
);

it.each(["server", "cache"] as const)("uses the %s outcome of a task read spanning reconnect", async source => {
  localStorage.setItem(getReleaseNotesSeenKey(" Tom "), LATEST_RELEASE_ID);
  const task = { id: "rent", title: "Fresh rent", type: "RECURRING" as const, beginDate: "2026-12-24",
    recurrence: { frequency: "DAILY" as const }, createdAt: "", updatedAt: "" };
  setAuth(" Tom ");
  if (source === "cache") saveCachedTasks([{ ...task, title: "Cached rent" }]);
  expect(loadCachedTasks()).toHaveLength(source === "cache" ? 1 : 0);

  let finish!: (response: Response) => void;
  const first = new Promise<Response>(resolve => { finish = resolve; });
  const read = vi.fn().mockReturnValueOnce(first);
  if (source === "cache") read.mockResolvedValueOnce(Response.json([task]));
  read.mockRejectedValue(new TypeError("Task read failed"));
  const defaultFetch = fetch;
  vi.stubGlobal("fetch", (url: string, options?: RequestInit) =>
    url.endsWith("/tasks") ? read() : defaultFetch(url, options));
  const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
  renderWithProviders(<App/>);
  await waitFor(() => expect(read).toHaveBeenCalledTimes(1));
  online.mockReturnValue(true);
  fireEvent(window, new Event("online"));
  await act(async () => { finish(source === "cache" ? new Response(null, { status: 503 }) : Response.json([task])); });

  expect(read).toHaveBeenCalledTimes(source === "cache" ? 2 : 1);
  expect(loadCachedTasks()).toMatchObject([{ id: "rent", title: "Fresh rent" }]);
  expect(await screen.findByRole("switch", { name: "I need to tick this off: Fresh rent" })).toBeEnabled();
  fireEvent.click(screen.getByRole("button", { name: "Not now" }));
  expect(await screen.findByRole("checkbox", { name: "Fresh rent" })).toBeEnabled();
});

it("shows What's New then review when another tab finished the first window before login", async () => {
  localStorage.removeItem(ONBOARDING_STORAGE_KEY);
  vi.mocked(fetch).mockResolvedValueOnce(new Response(null, { status: 401 }));
  renderWithProviders(<App/>);
  const username = await screen.findByLabelText(/Username/);
  localStorage.setItem(ONBOARDING_STORAGE_KEY, "done");
  fireEvent.change(username, { target: { value: "Bob" } });
  fireEvent.change(screen.getByLabelText(/^Password/), { target: { value: "password" } });
  fireEvent.click(screen.getByRole("button", { name: /^Log ?in$/i }));
  await screen.findAllByRole("dialog", { name: "What's New" });
  expect(screen.queryByText(title)).toBeNull();
  expect(screen.queryByRole("dialog", { name: "How should Plan look?" })).toBeNull();
  fireEvent.click(screen.getAllByRole("button", { name: "Close" })[0]);
  expect(await screen.findByRole("dialog", { name: title })).toBeVisible();
});
