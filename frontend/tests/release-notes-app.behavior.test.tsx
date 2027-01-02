import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useLocation } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { limitStorage } from "./limitedStorage";
import App from "../src/App";
import { ONBOARDING_STORAGE_KEY } from "../src/app/helpCenter";
import { TEXT_SIZE_KEY } from "../src/app/look";
import { getReleaseNotesSeenKey, LATEST_RELEASE_ID, RELEASE_NOTES } from "../src/app/releaseNotes";
import { saveCachedTasks, setAuth } from "../src/app/storage";
import { LookProvider } from "../src/components/LookProvider";
import { setScreenWidth } from "./setup";
import { renderWithProviders } from "./test-utils";

const seenKey = getReleaseNotesSeenKey("Tom");
const task = { id: "rent", title: "Rent", type: "RECURRING" as const, beginDate: "2026-01-01",
  recurrence: { frequency: "MONTHLY" as const }, createdAt: "", updatedAt: "" };
const readTasks = vi.fn<() => Promise<Response>>();
const news = () => screen.queryByRole("dialog", { name: "What's New" });
const review = "Which repeating tasks do you need to tick off?";

beforeEach(() => {
  setScreenWidth(1280);
  localStorage.clear();
  localStorage.setItem(ONBOARDING_STORAGE_KEY, "done");
  readTasks.mockReset().mockImplementation(async () => Response.json([task]));
  vi.stubGlobal("fetch", vi.fn((url: string, options?: RequestInit) => {
    if (url.endsWith("/tasks") && (!options?.method || options.method === "GET")) return readTasks();
    if (url.endsWith("/session")) return Promise.resolve(Response.json({ username: "Tom", role: "USER" }));
    if (url.endsWith("/login")) return Promise.resolve(Response.json({ username: "Bob", role: "USER" }));
    return Promise.resolve(Response.json([]));
  }));
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("waits for tasks, shows one announcement outside Plan across the breakpoint, and remembers dismissal", async () => {
  let finish!: (response: Response) => void;
  readTasks.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  setScreenWidth(899);
  const view = renderWithProviders(<App />, "/reminders");
  await screen.findByRole("heading", { name: "Reminders" });
  expect(news()).toBeNull();
  expect(localStorage.getItem(seenKey)).toBeNull();

  await act(async () => finish(Response.json([task])));
  const dialog = await screen.findByRole("dialog", { name: "What's New" });
  act(() => setScreenWidth(900));
  expect(screen.getAllByRole("dialog", { name: "What's New" })).toEqual([dialog]);
  expect(screen.getAllByText("What's New")).toHaveLength(1);
  for (const button of within(dialog).getAllByRole("button")) expect(button).toHaveStyle({ minHeight: "44px" });

  fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
  expect(localStorage.getItem(seenKey)).toBe(LATEST_RELEASE_ID);
  view.unmount();
  renderWithProviders(<App />, "/reminders");
  await waitFor(() => expect(readTasks).toHaveBeenCalledTimes(2));
  expect(news()).toBeNull();
});

it.each([false, true])("waits for the reminder window to close (focus on a button: %s)", async focusButton => {
  let finish!: (response: Response) => void;
  readTasks.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  const user = userEvent.setup();
  renderWithProviders(<App />, "/reminders");
  await user.click(await screen.findByRole("button", { name: "Add" }));
  const reminder = await screen.findByRole("dialog", { name: "Create Reminder" });
  const title = within(reminder).getByRole("textbox", { name: "Title" });
  const cancel = within(reminder).getByRole("button", { name: "Cancel" });
  await user.type(title, "Call den");
  if (focusButton) act(() => cancel.focus());
  const focused = focusButton ? cancel : title;
  expect(focused).toHaveFocus();

  await act(async () => finish(Response.json([task])));
  expect(news()).toBeNull();
  expect(localStorage.getItem(seenKey)).toBeNull();
  expect(focused).toHaveFocus();
  await user.type(title, "tist");
  expect(title).toHaveValue("Call dentist");

  await user.click(cancel);
  expect(await screen.findByRole("dialog", { name: "What's New" })).toBeVisible();
  expect(localStorage.getItem(seenKey)).toBeNull();
});

it("waits for the inline reminder field to lose focus and then keeps focus in the news", async () => {
  let finish!: (response: Response) => void;
  readTasks.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  const user = userEvent.setup();
  renderWithProviders(<App />, "/reminders");
  const capture = await screen.findByRole("textbox", { name: "Add a reminder" });
  await user.type(capture, "Water the");

  await act(async () => finish(Response.json([task])));
  expect(news()).toBeNull();
  expect(localStorage.getItem(seenKey)).toBeNull();
  expect(capture).toHaveFocus();
  await user.type(capture, " plants");
  await user.tab();

  const dialog = await screen.findByRole("dialog", { name: "What's New" });
  expect(capture).toHaveValue("Water the plants");
  await user.tab();
  expect(within(dialog).getByRole("button", { name: "Close" })).toHaveFocus();
  await user.tab();
  expect(within(dialog).getByRole("button", { name: "View History" })).toHaveFocus();
  expect(news()).toBe(dialog);
  expect(localStorage.getItem(seenKey)).toBeNull();
});

it("offers the news with tasks from the saved list when the server is unavailable", async () => {
  setAuth("Tom", "USER");
  saveCachedTasks([task]);
  readTasks.mockResolvedValueOnce(new Response(null, { status: 503 }));
  renderWithProviders(<App />, "/reminders");
  expect(await screen.findByRole("dialog", { name: "What's New" })).toBeVisible();
  expect(localStorage.getItem(seenKey)).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "View History" }));
  expect(await screen.findByText("Release History")).toBeVisible();
  expect(localStorage.getItem(seenKey)).toBe(LATEST_RELEASE_ID);
  expect(news()).toBeNull();
});

it("does not offer news for the first task added after an unsuccessful load", async () => {
  readTasks.mockResolvedValueOnce(new Response(null, { status: 503 }));
  vi.spyOn(console, "error").mockImplementation(() => {});
  const user = userEvent.setup();
  renderWithProviders(<App />);
  const capture = await screen.findByRole("textbox", { name: "Quick capture" });
  await user.type(capture, "First task{Enter}");
  expect(await screen.findByText("First task")).toBeVisible();
  await user.tab();
  expect(news()).toBeNull();
  expect(localStorage.getItem(seenKey)).toBeNull();
});

it.each([false, true])("waits for the server when the saved tasks are partial (server empty: %s)", async empty => {
  setAuth("Tom", "USER");
  saveCachedTasks([task], false);
  const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
  readTasks.mockRejectedValueOnce(new TypeError("Offline"));
  renderWithProviders(<App />);
  expect(await screen.findByText("Rent")).toBeVisible();
  expect(news()).toBeNull();
  expect(localStorage.getItem(seenKey)).toBeNull();

  readTasks.mockResolvedValueOnce(Response.json(empty ? [] : [task]));
  online.mockReturnValue(true);
  fireEvent(window, new Event("online"));

  if (!empty) {
    const dialog = await screen.findByRole("dialog", { name: "What's New" });
    expect(localStorage.getItem(seenKey)).toBeNull();
    fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    fireEvent(window, new Event("online"));
    await waitFor(() => expect(readTasks).toHaveBeenCalledTimes(3));
  }
  await waitFor(() => expect(localStorage.getItem(seenKey)).toBe(LATEST_RELEASE_ID));
  expect(news()).toBeNull();
});

it("marks a confirmed empty account as seen while the first window is open and lets routine review run later", async () => {
  localStorage.removeItem(ONBOARDING_STORAGE_KEY);
  readTasks.mockResolvedValueOnce(Response.json([]));
  renderWithProviders(<App />);
  expect(await screen.findByRole("dialog", { name: "How should Plan look?" })).toBeVisible();
  expect(localStorage.getItem(seenKey)).toBe(LATEST_RELEASE_ID);
  expect(screen.queryByText("What's New")).toBeNull();

  fireEvent.click(screen.getByRole("button", { name: "Skip" }));
  fireEvent(window, new Event("online"));
  expect(await screen.findByRole("dialog", { name: review })).toBeVisible();
  expect(screen.queryByText("What's New")).toBeNull();
});

it.each([false, true])("waits for a complete answer with an empty cache (partial: %s)", async partial => {
  setAuth("Tom", "USER");
  saveCachedTasks([], !partial);
  const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(!partial);
  readTasks.mockResolvedValueOnce(new Response(null, { status: 503 }));
  renderWithProviders(<App />);
  await screen.findByRole("heading", { name: "Plan" });
  expect(news()).toBeNull();
  expect(localStorage.getItem(seenKey)).toBeNull();

  if (partial) readTasks.mockResolvedValueOnce(Response.json([]));
  online.mockReturnValue(true);
  fireEvent(window, new Event("online"));
  if (partial) {
    await waitFor(() => expect(localStorage.getItem(seenKey)).toBe(LATEST_RELEASE_ID));
    expect(news()).toBeNull();
  } else {
    expect(await screen.findByRole("dialog", { name: "What's New" })).toBeVisible();
    expect(localStorage.getItem(seenKey)).toBeNull();
  }
});

it("does not apply the previous account's result while the next account is loading", async () => {
  readTasks.mockResolvedValueOnce(Response.json([]));
  let finish!: (response: Response) => void;
  readTasks.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  renderWithProviders(<App />, "/reminders");
  await waitFor(() => expect(localStorage.getItem(seenKey)).toBe(LATEST_RELEASE_ID));
  fireEvent.click(within(document.querySelector("aside")!).getByRole("link", { name: "Settings" }));
  vi.stubGlobal("location", { ...window.location, reload: vi.fn() });
  fireEvent.click(await screen.findByRole("button", { name: "Logout" }));
  await waitFor(() => expect(window.location.reload).toHaveBeenCalledOnce());
  fireEvent.change(await screen.findByLabelText(/Username/), { target: { value: "Bob" } });
  fireEvent.change(screen.getByLabelText(/^Password/), { target: { value: "password" } });
  fireEvent.click(screen.getByRole("button", { name: /^Log ?in$/i }));
  await waitFor(() => expect(readTasks).toHaveBeenCalledTimes(2));
  expect(news()).toBeNull();
  expect(localStorage.getItem(getReleaseNotesSeenKey("Bob"))).toBeNull();

  await act(async () => finish(Response.json([task])));
  const dialog = await screen.findByRole("dialog", { name: "What's New" });
  fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
  expect(localStorage.getItem(getReleaseNotesSeenKey("Bob"))).toBe(LATEST_RELEASE_ID);
});

it("puts the Updates button last in phone Settings and opens history in place at 320 px with extra-large text", async () => {
  setScreenWidth(320);
  localStorage.setItem(TEXT_SIZE_KEY, "xlarge");
  localStorage.setItem(seenKey, LATEST_RELEASE_ID);
  const user = userEvent.setup();
  function Address() { return <output aria-label="Address">{useLocation().pathname}</output>; }
  renderWithProviders(<LookProvider><Address /><App /></LookProvider>, "/settings/updates");
  await waitFor(() => expect(screen.getByLabelText("Address")).toHaveTextContent(/^\/settings$/));
  const settings = screen.getByRole("navigation", { name: "Settings" });
  const updates = within(settings).getByRole("button", { name: /^Updates/ });
  expect(updates).toHaveTextContent(RELEASE_NOTES[0].version);
  expect(updates.tagName).toBe("BUTTON");
  expect(updates).not.toHaveAttribute("href");
  expect(updates.parentElement!.lastElementChild).toBe(updates);
  expect(updates.querySelectorAll("svg")).toHaveLength(1);
  expect(updates).toHaveStyle({ minHeight: "56px" });
  const header = document.querySelector(".MuiAppBar-root")!;
  expect(within(header as HTMLElement).queryByText("Updates")).toBeNull();
  const help = within(header as HTMLElement).getByRole("link", { name: "Help" });
  expect(help.parentElement!.lastElementChild).toBe(help);
  expect(help).toHaveStyle({ minHeight: "44px" });

  await user.click(updates);
  const history = await screen.findByRole("dialog", { name: "Release History" });
  expect(history).toHaveStyle({ maxWidth: "100%" });
  expect(screen.getByLabelText("Address")).toHaveTextContent(/^\/settings$/);
  const close = screen.getByRole("button", { name: "Close" });
  expect(close).toHaveStyle({ minHeight: "44px" });
  await user.click(close);
  expect(updates).toHaveFocus();

  await user.click(updates);
  const reopened = await screen.findByRole("heading", { name: "Release History" });
  act(() => setScreenWidth(900));
  expect(screen.getAllByRole("heading", { name: "Release History" })).toEqual([reopened]);
  await user.keyboard("{Escape}");
  await waitFor(() => expect(screen.queryByText("Release History")).toBeNull());
  expect(within(settings).queryByText("Updates")).toBeNull();
  const desktop = screen.getByRole("button", { name: "Updates" });
  expect(desktop).toHaveStyle({ minHeight: "44px" });
  expect(desktop).toHaveFocus();

  await user.click(desktop);
  await screen.findByRole("heading", { name: "Release History" });
  await user.keyboard("{Escape}");
  expect(desktop).toHaveFocus();
});

it.each([true, false])("keeps news closed with full storage after more activity, initially empty=%s", async empty => {
  const username = empty ? "new-reader" : "returning-reader";
  setAuth(username);
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    if (url.endsWith("/session")) return Response.json({ username, role: "USER" });
    if (url.endsWith("/tasks")) return readTasks();
    return Response.json([]);
  }));
  if (empty) readTasks.mockImplementationOnce(async () => Response.json([]));
  const write = limitStorage(0);
  renderWithProviders(<App />, "/reminders");
  await screen.findByRole("heading", { name: "Reminders" });
  if (!empty) {
    const dialog = await screen.findByRole("dialog", { name: "What's New" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(news()).toBeNull());
  }
  const key = getReleaseNotesSeenKey(username);
  await waitFor(() => expect(write).toHaveBeenCalledWith(key, LATEST_RELEASE_ID));
  expect(localStorage.getItem(key)).toBeNull();
  await act(async () => { window.dispatchEvent(new Event("focus")); });
  await waitFor(() => expect(readTasks).toHaveBeenCalledTimes(2));
  fireEvent.click(screen.getByRole("button", { name: "Add" }));
  fireEvent.click(await screen.findByRole("button", { name: "Cancel" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(screen.getByRole("heading", { name: "Reminders" })).toBeVisible();
});
