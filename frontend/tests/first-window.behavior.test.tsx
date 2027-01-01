import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import dayjs from "dayjs";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import App from "../src/App";
import { ONBOARDING_STORAGE_KEY } from "../src/app/helpCenter";
import { LOOK_STORAGE_KEY, PLAN_VIEW_KEY, TEXT_SIZE_KEY } from "../src/app/look";
import { getReleaseNotesSeenKey, LATEST_RELEASE_ID } from "../src/app/releaseNotes";
import { saveCachedTasks, setAuth } from "../src/app/storage";
import { lookThemes } from "../src/app/theme";
import { LookProvider } from "../src/components/LookProvider";
import i18n from "../src/i18n";
import { setScreenWidth } from "./setup";
import { renderWithProviders } from "./test-utils";

const titles = ["How should Plan look?", "Colors and text size", "Should TaskTide notify you?"];
const review = "Which repeating tasks do you need to tick off?";
const task = { id: "rent", title: "Rent", type: "RECURRING", beginDate: "2020-01-01", recurrence: { frequency: "MONTHLY" } };
const read = vi.fn<() => Promise<Response>>();
const save = vi.fn<(body: string) => Promise<Response>>();
let lead: number;
const mount = (path = "/") => renderWithProviders(<LookProvider><App /></LookProvider>, path);
const dialog = (step = 1) => screen.findByRole("dialog", { name: titles[step - 1] });
let stepTime: number;
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }), { detail: 0 });
const click = (name: string) => {
  stepTime += 400;
  press(name);
};
const radio = (name: string) => screen.getByRole("radio", { name });
async function lastStep() {
  await dialog();
  click("Next");
  click("Next");
  return dialog(3);
}

beforeEach(async () => {
  stepTime = 0;
  lead = 37;
  vi.spyOn(performance, "now").mockImplementation(() => stepTime);
  localStorage.clear();
  await i18n.changeLanguage("en");
  setScreenWidth(1024);
  read.mockReset().mockImplementation(async () => Response.json([]));
  save.mockReset().mockImplementation(async body => Response.json(JSON.parse(body)));
  vi.stubGlobal("fetch", vi.fn(async (url: string, options?: RequestInit) => {
    if (url.endsWith("/session")) return Response.json({ username: "Tom", role: "USER" });
    if (url.endsWith("/login")) return Response.json({ username: "Bob", role: "USER" });
    if (url.endsWith("/tasks")) return read();
    if (url.endsWith("/user/notifications")) return options?.method === "PUT"
      ? save(String(options.body)) : Response.json({ notifyBefore: lead });
    return Response.json([]);
  }));
});

afterEach(() => {
  for (const key of ["maxTouchPoints", "standalone", "serviceWorker"]) Reflect.deleteProperty(navigator, key);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.documentElement.style.removeProperty("font-size");
});

it.each([1, 2, 3])("saves Clean for a new account and stays on Reminders when skipping step %i", async step => {
  const view = mount("/reminders");
  const first = await dialog();
  expect(radio("Clean")).toBeChecked();
  expect(localStorage.getItem(PLAN_VIEW_KEY)).toBeNull();
  expect(within(first).getAllByRole("radio")).toHaveLength(2);
  for (const card of within(first).getAllByRole("radio")) {
    expect(card.closest("label")?.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
  }
  expect(screen.queryByRole("button", { name: "Back" })).toBeNull();
  for (let index = 1; index < step; index++) click("Next");
  expect(await dialog(step)).toBeVisible();
  expect(screen.getByRole("button", { name: "English" })).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByRole("button", { name: "中文" })).toBeVisible();
  click("Skip");
  expect(localStorage.getItem(PLAN_VIEW_KEY)).toBe("clean");
  expect(localStorage.getItem(ONBOARDING_STORAGE_KEY)).toBe("done");
  expect(localStorage.getItem(getReleaseNotesSeenKey("Tom"))).toBe(LATEST_RELEASE_ID);
  expect(screen.getByRole("heading", { name: "Reminders" })).toBeVisible();
  view.unmount();
  mount();
  expect(await screen.findByText("Nothing coming up. Type a task at the top and press +.")).toBeVisible();
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("uses Clean and marks news seen after a complete empty response despite the offline flag", async () => {
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
  mount();
  await dialog();
  expect(radio("Clean")).toBeChecked();
  click("Skip");
  expect(localStorage.getItem(getReleaseNotesSeenKey("Tom"))).toBe(LATEST_RELEASE_ID);
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("waits for the first window, then news, then review for an account with tasks", async () => {
  read.mockResolvedValueOnce(Response.json([task]));
  mount();
  await dialog();
  expect(radio("Full")).toBeChecked();
  expect(screen.queryByText("What's New")).toBeNull();
  expect(screen.queryByText(review)).toBeNull();
  click("Skip");
  expect(localStorage.getItem(PLAN_VIEW_KEY)).toBe("full");
  await screen.findByRole("dialog", { name: "What's New" });
  expect(screen.queryByText(review)).toBeNull();
  click("Close");
  expect(await screen.findByRole("dialog", { name: review })).toBeVisible();
});

it("keeps the short empty line when another section has tasks and respects old completion", async () => {
  localStorage.setItem(ONBOARDING_STORAGE_KEY, "done");
  localStorage.setItem(getReleaseNotesSeenKey("Tom"), LATEST_RELEASE_ID);
  read.mockResolvedValueOnce(Response.json([{ id: "trip", title: "Trip", type: "ONCE", date: "2099-09-09" }]));
  mount();
  expect(await screen.findByText("Trip")).toBeVisible();
  expect(screen.getByText("Nothing coming up.")).toBeVisible();
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(localStorage.getItem(PLAN_VIEW_KEY)).toBeNull();
});

it("omits the first-task hint when the only task is 30 days ahead on the Horizon", async () => {
  localStorage.setItem(ONBOARDING_STORAGE_KEY, "done");
  localStorage.setItem(getReleaseNotesSeenKey("Tom"), LATEST_RELEASE_ID);
  read.mockResolvedValueOnce(Response.json([{ id: "trip", title: "Trip", type: "ONCE", date: dayjs().add(30, "day").format("YYYY-MM-DD") }]));
  mount();
  expect(await screen.findByRole("button", { name: "On the Horizon (1)" })).toBeVisible();
  expect(screen.getByText("Nothing coming up.")).toBeVisible();
  expect(screen.queryByText("Nothing coming up. Type a task at the top and press +.")).toBeNull();
});

it.each(["failed", "partial", "offline"])("uses Full for a %s read and disables notification choices offline", async source => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  setAuth("Tom", "USER");
  if (source !== "failed") saveCachedTasks([], source !== "partial");
  vi.stubGlobal("Notification", { permission: "granted" });
  const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(source === "failed");
  read.mockResolvedValueOnce(new Response(null, { status: 503 }));
  mount();
  await dialog();
  expect(radio("Full")).toBeChecked();
  online.mockReturnValue(false);
  fireEvent(window, new Event("offline"));
  await lastStep();
  expect(screen.getByText("Notifications need the internet. You can turn them on later in Settings.")).toBeVisible();
  expect(screen.getByRole("switch")).toBeDisabled();
  for (const option of screen.getAllByRole("radio")) expect(option).toBeDisabled();
  expect(save).not.toHaveBeenCalled();
  online.mockReturnValue(true);
  fireEvent(window, new Event("online"));
  expect(screen.getByRole("switch")).toBeEnabled();
  expect(radio("15 minutes")).toBeEnabled();
});

it.each([true, false])("waits for the task read and the active reminder control (dialog %s)", async modal => {
  let finish!: (response: Response) => void;
  read.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  mount("/reminders");
  const field = await screen.findByRole("textbox", { name: "Add a reminder" });
  expect(screen.queryByText(titles[0])).toBeNull();
  if (modal) click("Add");
  else act(() => field.focus());
  await act(async () => finish(Response.json([])));
  expect(screen.queryByText(titles[0])).toBeNull();
  if (modal) click("Cancel");
  else act(() => field.blur());
  expect(await dialog()).toBeVisible();
});

function storeInAnotherTab(key: string, newValue: string) {
  localStorage.setItem(key, newValue);
  fireEvent(window, new StorageEvent("storage", { key, newValue, storageArea: localStorage }));
}

it.each(["day", "night"] as const)("draws rounded Plan pictures with waves, round ticks and the %s sky object", async look => {
  localStorage.setItem(LOOK_STORAGE_KEY, look);
  mount();
  await dialog();
  const palette = lookThemes[look].palette;
  for (const [view, rows] of [["Clean", 5], ["Full", 2]] as const) {
    const picture = radio(view).closest("label")!.querySelector("svg")!;
    expect(picture).toHaveAttribute("aria-hidden", "true");
    expect(getComputedStyle(picture).borderRadius).toMatch(/^[1-9]/);
    expect(picture.querySelectorAll('circle[fill="none"]')).toHaveLength(rows);
    const field = picture.querySelector(`rect[y][fill="${palette.field}"]`)!;
    const middle = Number(field.getAttribute("y")) + Number(field.getAttribute("height")) / 2;
    const waves = [...picture.querySelectorAll("path")].filter(path => palette.sea.includes(path.getAttribute("fill") ?? ""));
    expect(waves).toHaveLength(2);
    expect(waves[0]).not.toHaveAttribute("fill", waves[1].getAttribute("fill"));
    for (const wave of waves) {
      const shape = wave.getAttribute("d")!;
      expect(shape).toMatch(/[CQ]/);
      const [start, end] = [Number(shape.match(/^M0 (-?[\d.]+)/)?.[1]), Number(shape.match(/V([\d.]+)H0Z$/)?.[1])];
      expect(end).toBe(middle);
      if (view === "Clean" && wave === waves[0]) expect(end - start).toBeGreaterThanOrEqual(140 / 5);
    }
    expect(picture.firstElementChild).toHaveAttribute("fill", palette.background.paper);
    if (look === "day") expect(picture.querySelector(`circle[fill="${palette.picture.sun}"]`)).toBeInTheDocument();
    else expect(picture.querySelector("path[d^='M62 4a48 48']")).toHaveAttribute("fill", palette.add.main);
  }
});

it("follows a Plan view chosen in another tab and keeps it on Skip", async () => {
  mount();
  await dialog();
  expect(radio("Clean")).toBeChecked();
  storeInAnotherTab(PLAN_VIEW_KEY, "full");
  expect(radio("Full")).toBeChecked();
  click("Skip");
  expect(localStorage.getItem(PLAN_VIEW_KEY)).toBe("full");
});

it("closes automatic setup when another tab finishes without saving any choices", async () => {
  mount("/reminders");
  await dialog();
  expect(radio("Clean")).toBeChecked();
  storeInAnotherTab(ONBOARDING_STORAGE_KEY, "done");
  expect(screen.queryByRole("dialog", { name: titles[0] })).toBeNull();
  expect(localStorage.getItem(PLAN_VIEW_KEY)).toBeNull();
  expect(save).not.toHaveBeenCalled();
  expect(screen.getByRole("heading", { name: "Reminders" })).toBeVisible();
});

it("ignores another navigation press within 400 ms of changing steps", async () => {
  const user = userEvent.setup();
  mount();
  await dialog();
  press("Next");
  stepTime += 399;
  press("Next");
  expect(screen.getByRole("heading", { name: titles[1] })).toHaveFocus();
  press("Back");
  expect(screen.getByRole("heading", { name: titles[1] })).toHaveFocus();
  stepTime += 1;
  press("Back");
  expect(screen.getByRole("heading", { name: titles[0] })).toHaveFocus();
  press("Next");
  expect(screen.getByRole("heading", { name: titles[0] })).toHaveFocus();
  click("Next");
  click("Next");
  press("Start planning");
  expect(screen.getByRole("heading", { name: titles[2] })).toHaveFocus();
  expect(localStorage.getItem(ONBOARDING_STORAGE_KEY)).toBeNull();
  stepTime += 400;
  screen.getByRole("button", { name: "Start planning" }).focus();
  await user.keyboard("{Enter}");
  expect(localStorage.getItem(ONBOARDING_STORAGE_KEY)).toBe("done");
});

it("keeps choices across Back, reload and Start planning, including a stored Full on an empty account", async () => {
  const view = mount("/day");
  await dialog();
  fireEvent.click(radio("Full"));
  expect(localStorage.getItem(PLAN_VIEW_KEY)).toBe("full");
  click("Next");
  fireEvent.click(radio("Night"));
  fireEvent.click(radio("Extra large"));
  expect(document.documentElement.dataset.look).toBe("night");
  expect(localStorage.getItem(LOOK_STORAGE_KEY)).toBe("night");
  expect(localStorage.getItem(TEXT_SIZE_KEY)).toBe("xlarge");
  expect(await dialog(2)).toBeVisible();
  click("Back");
  expect(radio("Full")).toBeChecked();
  click("Next");
  expect(localStorage.getItem(ONBOARDING_STORAGE_KEY)).toBeNull();
  view.unmount();
  mount("/day");
  await dialog();
  expect(radio("Full")).toBeChecked();
  click("Next");
  expect(radio("Night")).toBeChecked();
  expect(radio("Extra large")).toBeChecked();
  click("Next");
  click("Start planning");
  expect(await screen.findByRole("heading", { name: "Plan" })).toBeVisible();
  expect(localStorage.getItem(ONBOARDING_STORAGE_KEY)).toBe("done");
});

it("gives the top, content and bottom rows the same side padding from 600 px", async () => {
  setScreenWidth(600);
  mount();
  const first = await dialog();
  const rows = [screen.getByRole("button", { name: "Skip" }).parentElement!,
    first.querySelector(".MuiDialogContent-root")!, screen.getByRole("button", { name: "Next" }).parentElement!];
  const styles = [...document.styleSheets].flatMap(sheet => [...sheet.cssRules])
    .filter((rule): rule is CSSMediaRule => rule instanceof CSSMediaRule && rule.conditionText === "(min-width:600px)")
    .flatMap(rule => [...rule.cssRules] as CSSStyleRule[]);
  for (const row of rows) {
    expect(styles.some(rule => row.matches(rule.selectorText) &&
      rule.style.paddingLeft === "24px" && rule.style.paddingRight === "24px")).toBe(true);
  }
});

it("uses pills and lets the navigation row wrap at 320 px with extra large text", async () => {
  setScreenWidth(320);
  localStorage.setItem(TEXT_SIZE_KEY, "xlarge");
  mount();
  await dialog();
  const next = screen.getByRole("button", { name: "Next" });
  expect(next).toHaveStyle({ borderRadius: "72px", paddingLeft: "24px", paddingRight: "24px" });
  click("Next");
  click("Next");
  const start = screen.getByRole("button", { name: "Start planning" });
  expect(start).toHaveStyle({ borderRadius: "72px", paddingLeft: "24px", paddingRight: "24px" });
  expect(screen.getByRole("button", { name: "Back" })).toHaveStyle({ borderRadius: "72px" });
  expect(start.parentElement).toHaveStyle({ flexWrap: "wrap" });
});

it("puts the mobile first window above the page bar", async () => {
  setScreenWidth(390);
  mount();
  const modal = (await dialog()).closest(".MuiModal-root")!;
  expect(Number(getComputedStyle(modal).zIndex)).toBeGreaterThan(1700);
});

it("keeps focus inside, names each step, ignores the backdrop and treats Escape as Skip", async () => {
  const user = userEvent.setup();
  setScreenWidth(320);
  localStorage.setItem(TEXT_SIZE_KEY, "xlarge");
  mount();
  const first = await dialog();
  expect(first).toHaveClass("MuiDialog-paperFullScreen");
  const container = first.parentElement!;
  fireEvent.mouseDown(container);
  fireEvent.click(container);
  for (const [index, name] of titles.entries()) {
    if (index) click("Next");
    const step = await dialog(index + 1);
    expect(within(step).getByRole("heading", { name })).toHaveFocus();
    expect(within(step).getByLabelText(`Step ${index + 1} of 3`).children).toHaveLength(3);
    for (const button of within(step).getAllByRole("button")) expect(button).toHaveStyle({ minHeight: "44px" });
  }
  expect(screen.getByText("Questions later? Tap ? at the top.")).toBeVisible();
  act(() => setScreenWidth(900));
  expect(await dialog(3)).not.toHaveClass("MuiDialog-paperFullScreen");
  expect(screen.getByText("Questions later? Open Help on the left.")).toBeVisible();
  for (let i = 0; i < 10; i++) {
    await user.tab();
    expect(first).toContainElement(document.activeElement as HTMLElement);
  }
  await user.keyboard("{Escape}");
  expect(localStorage.getItem(ONBOARDING_STORAGE_KEY)).toBe("done");
});

it("reopens with current choices, shares Settings state, and restores focus", async () => {
  localStorage.setItem(ONBOARDING_STORAGE_KEY, "done");
  vi.stubGlobal("Notification", { permission: "granted" });
  mount("/settings/look");
  const again = await screen.findByRole("button", { name: "Choose everything again" });
  fireEvent.click(again);
  await dialog();
  expect(radio("Full")).toBeChecked();
  fireEvent.click(radio("Clean"));
  click("Next");
  expect(screen.getAllByRole("radiogroup")).toHaveLength(2);
  const ids = [...document.querySelectorAll("[id]")].map(node => node.id).filter(Boolean);
  expect(new Set(ids).size).toBe(ids.length);
  fireEvent.click(radio("Night"));
  click("Next");
  const device = screen.getByRole("switch", { name: "On this device" });
  expect(device).toBeChecked();
  fireEvent.click(device);
  await waitFor(() => expect(device).not.toBeChecked());
  fireEvent.click(radio("1 hour"));
  await waitFor(() => expect(save).toHaveBeenCalledWith('{"notifyBefore":60}'));
  click("Skip");
  await waitFor(() => expect(again).toHaveFocus());
  expect(radio("Clean")).toBeChecked();
  expect(radio("Night")).toBeChecked();
  fireEvent.click(screen.getByRole("link", { name: /^Notifications/ }));
  expect(screen.getByRole("switch", { name: "On this device" })).not.toBeChecked();
  expect(screen.getByText("1 hour before")).toBeVisible();
});

it.each([["", true], ["1500", true], ["1500", false]])(
  "updates an unfinished Settings lead of %j when the window saves (success %s)", async (minutes, success) => {
    lead = 30;
    if (!success) save.mockResolvedValueOnce(new Response(null, { status: 503 }));
    localStorage.setItem(ONBOARDING_STORAGE_KEY, "done");
    mount("/settings/notifications");
    const name = "Before a start, for tasks without their own choice";
    const select = await screen.findByRole("combobox", { name });
    await waitFor(() => expect(select).toHaveValue("30"));
    fireEvent.change(select, { target: { value: "other" } });
    fireEvent.change(screen.getByRole("spinbutton", { name: "Minutes before" }), { target: { value: minutes } });
    expect(save).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("link", { name: /^Look and language/ }));
    click("Choose everything again");
    await lastStep();
    fireEvent.click(radio("1 hour"));
    await waitFor(() => expect(save).toHaveBeenCalledWith('{"notifyBefore":60}'));
    if (!success) await within(await dialog(3)).findByText("Couldn’t save. Your previous choice is still in use.");
    click("Skip");
    fireEvent.click(screen.getByRole("link", { name: /^Notifications/ }));
    expect(screen.getByRole("combobox", { name })).toHaveValue(success ? "60" : "30");
    expect(screen.queryByRole("spinbutton", { name: "Minutes before" })).toBeNull();
  });

it("keeps the opening lead as a choice after saving another lead and revisiting the step", async () => {
  mount();
  await lastStep();
  expect(radio("37 minutes before")).toBeChecked();
  fireEvent.click(radio("1 hour"));
  await waitFor(() => expect(save).toHaveBeenCalledWith('{"notifyBefore":60}'));
  expect(radio("37 minutes before")).not.toBeChecked();
  click("Back");
  click("Next");
  expect(radio("1 hour")).toBeChecked();
  fireEvent.click(radio("37 minutes before"));
  await waitFor(() => expect(save).toHaveBeenLastCalledWith('{"notifyBefore":37}'));
});

it("shows a custom lead, saves only the new time and restores it after failure", async () => {
  save.mockResolvedValueOnce(new Response(null, { status: 503 }));
  mount();
  await lastStep();
  expect(screen.getByRole("radiogroup", { name: "Before a task starts" })).toBeVisible();
  expect(screen.getAllByRole("radio")).toHaveLength(5);
  expect(radio("37 minutes before")).toBeChecked();
  for (const name of ["At the start", "15 minutes", "1 hour", "Not at all"]) expect(radio(name)).toBeEnabled();
  fireEvent.click(radio("Not at all"));
  expect(radio("Not at all")).toBeChecked();
  expect(await screen.findByText("Couldn’t save. Your previous choice is still in use.")).toBeVisible();
  expect(save).toHaveBeenCalledWith('{"notifyBefore":-1}');
  expect(radio("37 minutes before")).toBeChecked();
});

it("shows the completed device state in Settings after skipping a pending permission prompt", async () => {
  let allow!: (permission: NotificationPermission) => void;
  const notification = {
    permission: "default",
    requestPermission: vi.fn(() => new Promise<NotificationPermission>(resolve => { allow = resolve; })),
  };
  const worker = async () => ({ pushManager: { getSubscription: async () => ({
    endpoint: "first-window-permission", toJSON: () => ({ keys: {} }),
  }) } });
  vi.stubGlobal("Notification", notification);
  vi.stubGlobal("PushManager", class {});
  Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: { register: worker, getRegistration: worker } });
  const request = vi.mocked(fetch);
  mount("/settings/look");
  await lastStep();
  fireEvent.click(screen.getByRole("switch", { name: "On this device" }));
  expect(notification.requestPermission).toHaveBeenCalledOnce();
  click("Skip");
  fireEvent.click(await screen.findByRole("link", { name: /^Notifications/ }));
  const device = screen.getByRole("switch", { name: "On this device" });
  expect(device).not.toBeChecked();
  await act(async () => {
    notification.permission = "granted";
    allow("granted");
  });
  expect(request).toHaveBeenCalledWith(expect.stringMatching(/\/notifications\/subscriptions$/),
    expect.objectContaining({ method: "POST" }));
  expect(device).toBeChecked();
  expect(screen.getByText("This device gets notifications.")).toBeVisible();
});

it("only requests permission on the switch and explains denial", async () => {
  const requestPermission = vi.fn().mockResolvedValue("denied");
  vi.stubGlobal("Notification", { permission: "default", requestPermission });
  vi.stubGlobal("PushManager", class {});
  Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: {} });
  mount();
  await lastStep();
  expect(requestPermission).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("switch"));
  expect(requestPermission).toHaveBeenCalledOnce();
  expect(await screen.findByText(/Your browser blocks notifications/)).toBeVisible();
  expect(screen.getByRole("switch")).toBeDisabled();
});

function mockBrowserTab() {
  const media = window.matchMedia;
  vi.spyOn(window, "matchMedia").mockImplementation(query => query.includes("display-mode")
    ? { ...media(query), matches: false } : media(query));
}

it.each([true, false])("puts Home Screen help directly after the hint and before lead choices (supported %s)", async supported => {
  mockBrowserTab();
  vi.spyOn(navigator, "userAgent", "get").mockReturnValue("iPhone");
  Object.defineProperty(navigator, "standalone", { configurable: true, value: false });
  if (supported) vi.stubGlobal("Notification", { permission: "granted" });
  mount();
  await lastStep();
  const hint = screen.getByText(/add TaskTide to the Home Screen first/);
  const help = screen.getByRole("button", { name: "Show me how" });
  const choices = screen.getByText("Before a task starts");
  expect(hint.nextElementSibling).toBe(help);
  expect(help.compareDocumentPosition(choices) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(help).toHaveStyle({ paddingLeft: "0px" });
});

it.each(["iPhone", "iPad", "MacIntel", "standalone"])("offers Home Screen steps on %s only outside the installed app", async platform => {
  mockBrowserTab();
  vi.spyOn(navigator, "platform", "get").mockReturnValue(platform);
  vi.spyOn(navigator, "userAgent", "get").mockReturnValue(platform === "MacIntel" ? "Macintosh" : platform === "iPad" ? "iPad" : "iPhone");
  Object.defineProperty(navigator, "maxTouchPoints", { configurable: true, value: 5 });
  Object.defineProperty(navigator, "standalone", { configurable: true, value: platform === "standalone" });
  mount();
  await lastStep();
  expect(screen.getByRole("switch")).toBeDisabled();
  expect(screen.getByText(/This browser cannot get notifications/)).toBeVisible();
  expect(screen.queryByText(/Tap the Share button/)).toBeNull();
  if (platform === "standalone") expect(screen.queryByText("Show me how")).toBeNull();
  else {
    click("Show me how");
    expect(screen.getByText(/Tap the Share button/)).toBeVisible();
  }
});

it("omits the Home Screen hint on a Mac without touch in a browser tab", async () => {
  mockBrowserTab();
  vi.spyOn(navigator, "platform", "get").mockReturnValue("MacIntel");
  vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Macintosh");
  Object.defineProperty(navigator, "maxTouchPoints", { configurable: true, value: 0 });
  vi.stubGlobal("Notification", { permission: "default" });
  vi.stubGlobal("PushManager", class {});
  Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: {} });
  mount();
  const notifications = within(await lastStep());
  expect(notifications.getByRole("switch", { name: "On this device" })).toBeEnabled();
  expect(notifications.queryByRole("button", { name: "Show me how" })).toBeNull();
  expect(notifications.queryByText(/Home Screen/)).toBeNull();
});

it("consumes an install prompt once", async () => {
  mount();
  await dialog();
  const prompt = vi.fn();
  fireEvent(window, Object.assign(new Event("beforeinstallprompt"), { prompt }));
  await lastStep();
  click("Install TaskTide");
  expect(prompt).toHaveBeenCalledOnce();
  expect(screen.queryByRole("button", { name: "Install TaskTide" })).toBeNull();
});

it.each([false, true])("closes on logout and shows the next account only unfinished setup (finished %s)", async finished => {
  mount("/settings");
  await dialog();
  if (finished) click("Skip");
  fireEvent.click(screen.getByText("Logout"));
  const username = await screen.findByLabelText(/Username/);
  expect(screen.queryByText(titles[0])).toBeNull();
  expect(localStorage.getItem(ONBOARDING_STORAGE_KEY)).toBe(finished ? "done" : null);
  fireEvent.change(username, { target: { value: "Bob" } });
  fireEvent.change(screen.getByLabelText(/^Password/), { target: { value: "password" } });
  fireEvent.click(screen.getByRole("button", { name: /^Log ?in$/i }));
  await waitFor(() => expect(read).toHaveBeenCalledTimes(2));
  if (finished) expect(screen.queryByText(titles[0])).toBeNull();
  else expect(await dialog()).toBeVisible();
});

it("can finish with blocked storage", async () => {
  const get = Storage.prototype.getItem;
  const set = Storage.prototype.setItem;
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(function(this: Storage, key) {
    if (key === ONBOARDING_STORAGE_KEY || key === PLAN_VIEW_KEY) throw new Error("blocked");
    return get.call(this, key);
  });
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(function(this: Storage, key, value) {
    if (key === ONBOARDING_STORAGE_KEY || key === PLAN_VIEW_KEY) throw new Error("blocked");
    set.call(this, key, value);
  });
  mount();
  await dialog();
  click("Skip");
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.getByRole("textbox", { name: "Quick capture" })).toBeEnabled();
});


it("keeps the saved Clean view with tasks, switches language in place and saves on Escape", async () => {
  localStorage.setItem(PLAN_VIEW_KEY, "clean");
  read.mockResolvedValueOnce(Response.json([task]));
  mount("/reminders");
  const first = await dialog();
  expect(radio("Clean")).toBeChecked();
  click("中文");
  await waitFor(() => expect(screen.getByRole("button", { name: "中文" })).toHaveAttribute("aria-pressed", "true"));
  expect(localStorage.getItem("i18nextLng")).toBe("zh");
  click("English");
  await waitFor(() => expect(radio("Clean")).toBeChecked());
  fireEvent.keyDown(first, { key: "Escape" });
  expect(localStorage.getItem(ONBOARDING_STORAGE_KEY)).toBe("done");
  expect(localStorage.getItem(PLAN_VIEW_KEY)).toBe("clean");
});

it("saves the initially selected card when tapped and keeps it without finishing", async () => {
  mount();
  await dialog();
  fireEvent.click(radio("Clean"));
  expect(localStorage.getItem(PLAN_VIEW_KEY)).toBe("clean");
  expect(localStorage.getItem(ONBOARDING_STORAGE_KEY)).toBeNull();
});

it("allows turning off during a slow check without asking permission", async () => {
  const requestPermission = vi.fn();
  const unsubscribe = vi.fn().mockResolvedValue(true);
  const worker = async () => ({ pushManager: { getSubscription: async () => ({
    endpoint: "pending", unsubscribe, toJSON: () => ({ keys: {} }),
  }) } });
  vi.stubGlobal("Notification", { permission: "granted", requestPermission });
  vi.stubGlobal("PushManager", class {});
  Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: { register: worker, getRegistration: worker } });
  const request = fetch;
  vi.stubGlobal("fetch", (url: string, options?: RequestInit) =>
    url.endsWith("/notifications/subscriptions") && options?.method === "POST" ? new Promise(() => {}) : request(url, options));
  mount();
  await lastStep();
  expect(screen.getByRole("switch")).toBeDisabled();
  expect(screen.getByText("Checking notifications…")).toBeVisible();
  expect(screen.queryByText("Turn off notifications")).toBeNull();
  fireEvent.click(await screen.findByRole("button", { name: "Turn off notifications" }, { timeout: 4500 }));
  expect(await screen.findByText("This device gets no notifications.")).toBeVisible();
  expect(unsubscribe).toHaveBeenCalledOnce();
  expect(requestPermission).not.toHaveBeenCalled();
});

it("keeps navigation outside the scroll area in landscape and supports changing the lead by keyboard", async () => {
  setScreenWidth(667);
  vi.stubGlobal("innerHeight", 375);
  localStorage.setItem(TEXT_SIZE_KEY, "xlarge");
  const user = userEvent.setup();
  mount();
  const first = await dialog();
  for (const step of [1, 2, 3]) {
    const current = await dialog(step);
    expect(current).toBe(first);
    expect(current).toHaveClass("MuiDialog-paperFullScreen");
    const content = current.querySelector(".MuiDialogContent-root");
    expect(content).toHaveStyle({ overflowY: "auto" });
    const next = screen.getByRole("button", { name: step === 3 ? "Start planning" : "Next" });
    expect(content).not.toContainElement(next);
    expect(content).not.toContainElement(screen.getByRole("button", { name: "Skip" }));
    if (step < 3) click("Next");
  }
  await user.click(radio("At the start"));
  await waitFor(() => expect(save).toHaveBeenCalledWith('{"notifyBefore":0}'));
  expect(screen.getAllByRole("radio")).toHaveLength(5);
  await user.keyboard("{ArrowRight}");
  expect(radio("15 minutes")).toBeChecked();
  await waitFor(() => expect(save).toHaveBeenLastCalledWith('{"notifyBefore":15}'));
});

it("restarts the slow check in Settings after a long Plan visit and on a fresh check", async () => {
  localStorage.setItem(ONBOARDING_STORAGE_KEY, "done");
  vi.stubGlobal("Notification", { permission: "granted" });
  vi.stubGlobal("PushManager", class {});
  let finish!: (response: Response) => void;
  const pending = new Promise<Response>(resolve => { finish = resolve; });
  const worker = async () => ({ pushManager: { getSubscription: async () => ({
    endpoint: "slow", toJSON: () => ({ keys: {} }),
  }) } });
  Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: { register: worker } });
  const request = fetch;
  vi.stubGlobal("fetch", (url: string, options?: RequestInit) =>
    url.endsWith("/notifications/subscriptions") ? pending : request(url, options));
  await import("../src/pages/SettingsPage");
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  try {
    await act(async () => { mount(); });
    act(() => vi.advanceTimersByTime(3100));
    await act(async () => { fireEvent.click(document.getElementById("nav-settings-desktop")!); });
    fireEvent.click(screen.getByRole("link", { name: /^Notifications/ }));
    for (let i = 0; i < 2; i++) {
      expect(screen.getByText("Checking notifications…")).toBeVisible();
      act(() => vi.advanceTimersByTime(2999));
      expect(screen.queryByText("Turn off notifications")).toBeNull();
      act(() => vi.advanceTimersByTime(1));
      expect(screen.queryByText("Turn off notifications")).toBeVisible();
      fireEvent(window, new StorageEvent("storage", { key: "tasktide_notifications_off" }));
    }
  } finally {
    await act(async () => finish(new Response()));
    vi.useRealTimers();
  }
});

it("asks again after leaving Settings with permission pending and accepts the first grant", async () => {
  localStorage.setItem(ONBOARDING_STORAGE_KEY, "done");
  let allow!: (permission: NotificationPermission) => void;
  const pending = new Promise<NotificationPermission>(resolve => { allow = resolve; });
  const notification = { permission: "default", requestPermission: vi.fn(() => new Promise<NotificationPermission>(() => {})).mockReturnValueOnce(pending) };
  vi.stubGlobal("Notification", notification);
  vi.stubGlobal("PushManager", class {});
  const worker = async () => ({ pushManager: { getSubscription: async () => ({
    endpoint: "reopen", toJSON: () => ({ keys: {} }),
  }) } });
  Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: { register: worker, getRegistration: worker } });
  mount("/settings/notifications");
  const device = () => screen.getByRole("switch", { name: "On this device" });
  fireEvent.click(await screen.findByRole("switch", { name: "On this device" }));
  fireEvent.click(document.getElementById("nav-plan-desktop")!);
  await screen.findByRole("heading", { name: "Plan" });
  fireEvent.click(document.getElementById("nav-settings-desktop")!);
  fireEvent.click(await screen.findByRole("link", { name: /^Notifications/ }));
  expect(device()).not.toBeChecked();
  fireEvent.click(device());
  await act(async () => {
    notification.permission = "granted";
    allow("granted");
  });
  expect(notification.requestPermission).toHaveBeenCalledTimes(2);
  expect(device()).toBeChecked();
});

it.each(["initial read", "earlier save"])("keeps typed minutes through a late %s", async source => {
  localStorage.setItem(ONBOARDING_STORAGE_KEY, "done");
  let finish!: (response: Response) => void;
  const pending = new Promise<Response>(resolve => { finish = resolve; });
  const request = fetch;
  lead = 15;
  if (source === "initial read") vi.stubGlobal("fetch", (url: string, options?: RequestInit) =>
    url.endsWith("/user/notifications") ? pending : request(url, options));
  else save.mockReturnValueOnce(pending);
  mount("/settings/notifications");
  const select = await screen.findByRole("combobox", { name: /Before a start/ });
  if (source === "earlier save") {
    fireEvent.change(select, { target: { value: "30" } });
    await waitFor(() => expect(save).toHaveBeenCalledOnce());
  }
  fireEvent.change(select, { target: { value: "other" } });
  const input = screen.getByRole("spinbutton", { name: "Minutes before" });
  fireEvent.change(input, { target: { value: "47" } });
  await act(async () => finish(Response.json({ notifyBefore: 30 })));
  expect(screen.queryByRole("spinbutton", { name: "Minutes before" })).toHaveValue(47);
});

it.each(["Skip", "Start planning"])("blocks pointer presses inside the closed window for 400 ms after %s", async action => {
  setScreenWidth(390);
  mount();
  const paper = action === "Skip" ? await dialog() : await lastStep();
  vi.spyOn(paper, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 390, 800));
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  try {
    click(action);
    const link = document.getElementById(action === "Skip" ? "nav-help-mobile" : "nav-settings-mobile")!;
    const hit = vi.fn((event: Event) => event.preventDefault());
    link.addEventListener("click", hit);
    const tap = (after: number) => {
      const event = new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1, clientX: 350,
        clientY: action === "Skip" ? 32 : 760 });
      Object.defineProperty(event, "timeStamp", { value: stepTime + after });
      link.dispatchEvent(event);
    };
    link.focus();
    expect(link).toHaveFocus();
    fireEvent.click(link, { detail: 0 });
    expect(hit).toHaveBeenCalledOnce();
    tap(399);
    expect(hit).toHaveBeenCalledOnce();
    tap(400);
    expect(hit).toHaveBeenCalledTimes(2);
    act(() => vi.advanceTimersByTime(400));
    tap(0);
    expect(hit).toHaveBeenCalledTimes(3);
  } finally {
    vi.useRealTimers();
  }
});

it("keeps the stored lead from a late first read after a new choice", async () => {
  let finish!: (response: Response) => void;
  const pending = new Promise<Response>(resolve => { finish = resolve; });
  const request = fetch;
  vi.stubGlobal("fetch", (url: string, options?: RequestInit) =>
    url.endsWith("/user/notifications") && options?.method !== "PUT" ? pending : request(url, options));
  mount();
  await lastStep();
  expect(radio("15 minutes")).toBeChecked();
  await act(async () => finish(Response.json({ notifyBefore: 37 })));
  expect(radio("37 minutes before")).toBeChecked();
  await act(async () => { fireEvent.click(radio("1 hour")); });
  expect(radio("37 minutes before")).not.toBeChecked();
  expect(radio("1 hour")).toBeChecked();
});

it("refreshes Settings when closing setup without touching the switch", async () => {
  localStorage.setItem(ONBOARDING_STORAGE_KEY, "done");
  const notification = { permission: "default" };
  vi.stubGlobal("Notification", notification);
  mount("/settings/look");
  fireEvent.click(await screen.findByRole("button", { name: "Choose everything again" }));
  await dialog();
  notification.permission = "granted";
  click("Skip");
  fireEvent.click(screen.getByRole("link", { name: /^Notifications/ }));
  expect(screen.getByRole("switch", { name: "On this device" })).toBeChecked();
});
