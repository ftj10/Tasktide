// INPUT: Settings page props and mocked browser state
// OUTPUT: behavior coverage for settings sections and account actions
// EFFECT: Verifies the centralized settings workflows render and call their expected handlers
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useEffect } from "react";

import { useLocation, useNavigate, useNavigationType } from "react-router-dom";
import { setScreenWidth } from "../../tests/setup";
import { getOnboardingSteps } from "../app/helpCenter";
import type { Task } from "../types";
import { LookProvider } from "../components/LookProvider";
import { beginAccountChange, clearAuth, getAuthGeneration, loadReminders, loadSession, setAuth } from "../app/storage";
import i18n from "../i18n";
import { renderWithProviders } from "../../tests/test-utils";
import { SettingsPage } from "./SettingsPage";

const storageMocks = vi.hoisted(() => ({
  isAdminUser: vi.fn(),
  getSavedAccounts: vi.fn(),
  getSwitchToken: vi.fn(),
  addSavedAccount: vi.fn(),
  removeSavedAccount: vi.fn(),
}));

vi.mock("../app/storage", async () => {
  const actual = await vi.importActual<typeof import("../app/storage")>("../app/storage");
  return {
    ...actual,
    beginAccountChange: vi.fn(actual.beginAccountChange),
    isAdminUser: storageMocks.isAdminUser,
    getSavedAccounts: storageMocks.getSavedAccounts,
    getSwitchToken: storageMocks.getSwitchToken,
    addSavedAccount: storageMocks.addSavedAccount,
    removeSavedAccount: storageMocks.removeSavedAccount,
  };
});

let go: ReturnType<typeof useNavigate>;
function Address() {
  const navigate = useNavigate();
  useEffect(() => { go = navigate; }, [navigate]);
  const location = useLocation();
  return <output data-testid="address">{useNavigationType()} {location.pathname}{location.hash}</output>;
}

function renderSettingsPage(overrides: Partial<Parameters<typeof SettingsPage>[0]> = {}, route = "/settings") {
  localStorage.setItem("tasktide_username", "tom");
  const props = {
    tasks: [],
    getTasks: () => [],
    setTasks: vi.fn(),
    ensureTasksLoaded: async () => true,
    onImportSuccess: vi.fn(),
    showToast: vi.fn(),
    installPrompt: null,
    onInstallPromptConsumed: vi.fn(),
    onLogout: vi.fn(),
    onLoginSuccess: vi.fn(),
    avatarUrl: null,
    onAvatarChange: vi.fn(),
    ...overrides,
  } as Parameters<typeof SettingsPage>[0];

  const { unmount } = renderWithProviders(<LookProvider><Address /><SettingsPage {...props} /></LookProvider>, route);
  return { ...props, unmount };
}

function mockAccountFetch(path: string, response: { ok: boolean; status?: number; json: () => Promise<unknown> }) {
  const fetchMock = vi.fn(async (url: string) => {
    if (url.endsWith(path)) return response;
    if (url.endsWith("/user/me")) return Response.json({ email: "", emailNotifications: false });
    return new Response(null, { status: 404 });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

describe("SettingsPage", () => {
  beforeEach(async () => {
    setScreenWidth(1024);
    storageMocks.isAdminUser.mockReset().mockReturnValue(false);
    storageMocks.getSavedAccounts.mockReset().mockReturnValue([]);
    storageMocks.getSwitchToken.mockReset().mockReturnValue(null);
    storageMocks.addSavedAccount.mockReset();
    storageMocks.removeSavedAccount.mockReset();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ email: "", emailNotifications: false, sent: 1 }),
    }));
    await i18n.changeLanguage("en");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("places every setting in exactly one topic", async () => {
    storageMocks.isAdminUser.mockReturnValue(true);
    setAuth("tom", "ADMIN");
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ available: true, key: null, shareTraining: true })));
    renderSettingsPage({ saveRepeatTimes: vi.fn() });
    const topics = {
      account: ["settings.account.avatar.upload", "settings.account.switchAccount", "settings.account.addAccount",
        "settings.account.changePassword", "settings.email.address", "settings.email.receive"],
      notifications: ["settings.notifications.device", "settings.notifications.morningTime", "settings.notifications.eveningTime", "notifications.defaultLead"],
      look: ["settings.appearance.title", "settings.size.title", "settings.language.title"],
      "time-zone": ["notifications.repeatTravel"],
      tasks: ["routineReview.review", "restore.recent", "today.importIcs", "syllabus.importButton", "today.exportIcs"],
      ai: ["aiKey.field", "training.title", "training.remove"],
      install: ["settings.install.action"],
      admin: ["settings.admin.emailBroadcast.send", "restore.admin"],
    };
    await screen.findByLabelText(i18n.t("aiKey.field"));
    const links = screen.getAllByRole("link").filter(link => link.getAttribute("href")?.startsWith("/settings/"));
    expect(links.map(link => link.getAttribute("href"))).toEqual(Object.keys(topics).map(name => "/settings/" + name));
    for (const [index, keys] of Object.values(topics).entries()) {
      fireEvent.click(links[index]);
      expect(links[index]).toHaveAttribute("aria-current", "page");
      for (const key of keys) {
        const label = i18n.t(key);
        const matches = screen.queryAllByLabelText(label);
        const controls = key === "settings.install.action" ? screen.getAllByRole("button", { name: label }) : matches.length ? matches : screen.getAllByText(label);
        expect(controls, key).toHaveLength(1);
        expect(controls[0].closest("[hidden]"), key).toBeNull();
      }
    }
  });

  it.each([["#ai-key", "/ai"], ["#notifications", "/notifications"], ["/unknown", ""], ["/admin", ""]])(
    "replaces %s on entry and while mounted", (suffix, expected) => {
      renderSettingsPage({}, "/settings" + suffix);
      const address = () => screen.getByTestId("address").textContent;
      expect(address()).toBe("REPLACE /settings" + expected);
      act(() => go("/settings/tasks"));
      act(() => go("/settings" + suffix));
      expect(address()).toBe("REPLACE /settings" + expected);
    });

  it("ends the windows of Tasks when the phone goes back", async () => {
    setScreenWidth(390);
    const visible = vi.fn();
    const repeat = { id: "r", type: "RECURRING", title: "Water the plants", beginDate: "2026-01-01", startTime: "08:00",
      recurrence: { frequency: "DAILY" }, createdAt: "", updatedAt: "" } as Task;
    try {
      renderSettingsPage({ tasks: [repeat], getTasks: () => [repeat], onTaskDialogVisibilityChange: visible });
      for (const name of ["Review repeating tasks", "Import Syllabus", "Export ICS"]) {
        fireEvent.click(await screen.findByRole("link", { name: /^Tasks/ }));
        fireEvent.click(screen.getByRole("button", { name }));
        expect(await screen.findByRole("dialog")).toBeVisible();
        if (name.startsWith("Review")) expect(visible).toHaveBeenLastCalledWith(true);
        act(() => go(-1));
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
        expect(visible).toHaveBeenLastCalledWith(false);
        fireEvent.click(await screen.findByRole("link", { name: /^Tasks/ }));
        expect(screen.queryByRole("dialog")).toBeNull();
        act(() => go(-1));
      }
    } finally { setScreenWidth(1024); }
  });

  it("leads the arrow to the list after a wide screen became narrow", async () => {
    setScreenWidth(1024);
    try {
      renderSettingsPage();
      fireEvent.click(await screen.findByRole("link", { name: /^Tasks/ }));
      fireEvent.click(screen.getByRole("link", { name: /^AI/ }));
      act(() => setScreenWidth(800));
      fireEvent.click(await screen.findByRole("button", { name: "Back to Settings" }));
      expect(screen.getByTestId("address")).toHaveTextContent(/ \/settings$/);
      expect(screen.getByRole("link", { name: /^AI/ })).toHaveFocus();
    } finally { setScreenWidth(1024); }
  });

  it("keeps the list entry, restores focus and scroll, and returns to the previous page", () => {
    setScreenWidth(899);
    renderSettingsPage({}, "/day");
    act(() => go("/settings"));
    vi.stubGlobal("scrollY", 144);
    vi.stubGlobal("scrollTo", vi.fn());
    const link = screen.getByRole("link", { name: /^Tasks/ });
    for (const arrow of [true, false]) {
      fireEvent.click(link);
      expect(screen.getByRole("heading", { name: "Tasks", level: 2 })).toHaveFocus();
      expect(window.scrollTo).toHaveBeenLastCalledWith(0, 0);
      if (arrow) fireEvent.click(screen.getByRole("button", { name: "Back to Settings" }));
      else act(() => go(-1));
      expect(link).toHaveFocus();
      expect(window.scrollTo).toHaveBeenLastCalledWith(0, 144);
    }
    act(() => go(-1));
    expect(screen.getByTestId("address")).toHaveTextContent("POP /day");
  });

  it("keeps drafts through topic and width changes, reads once and clears secrets on switch", async () => {
    setAuth("tom", "ADMIN");
    storageMocks.isAdminUser.mockReturnValue(true);
    const request = vi.fn(async () => Response.json({ email: "old@example.org", available: true, key: null }));
    vi.stubGlobal("fetch", request);
    renderSettingsPage();
    const email = await screen.findByDisplayValue("old@example.org");
    fireEvent.change(email, { target: { value: "draft@example.org" } });
    fireEvent.click(screen.getByText("Change Password"));
    const password = screen.getAllByLabelText(/Current password/i)[0];
    fireEvent.change(password, { target: { value: "private" } });
    act(() => go("/settings/admin"));
    const subject = screen.getByRole("textbox", { name: /Subject/ });
    fireEvent.change(subject, { target: { value: "News" } });
    act(() => go("/settings/ai"));
    const key = await screen.findByLabelText("Claude API key");
    fireEvent.change(key, { target: { value: "draft-key" } });
    act(() => setScreenWidth(899));
    expect(screen.getByRole("button", { name: "Back to Settings" })).toBeVisible();
    act(() => setScreenWidth(900));
    expect(screen.getByRole("link", { name: /^AI/ })).toHaveAttribute("aria-current", "page");
    expect(key).toHaveValue("draft-key");
    act(() => go("/settings/admin"));
    expect(subject).toHaveValue("News");
    act(() => go("/settings/account"));
    expect(email).toHaveValue("draft@example.org");
    expect(password).toHaveValue("private");
    expect(request).toHaveBeenCalledTimes(2);
    act(() => { setAuth("bob"); window.dispatchEvent(new Event("storage")); });
    expect(screen.queryByDisplayValue("private")).toBeNull();
    expect(screen.queryByDisplayValue("draft-key")).toBeNull();
  });

  it("keeps a new account draft confined to Account", async () => {
    renderSettingsPage({}, "/settings/account");
    fireEvent.click(screen.getByRole("button", { name: "Add Account" }));
    const dialog = await screen.findByRole("dialog");
    const username = within(dialog).getByRole("textbox");
    const password = dialog.querySelector('input[type="password"]')!;
    fireEvent.change(username, { target: { value: "sam" } });
    fireEvent.change(password, { target: { value: "draft-password" } });
    act(() => go("/settings/tasks"));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByRole("heading", { name: "Tasks" })).toHaveFocus();
    act(() => go("/settings/account"));
    expect(await screen.findByDisplayValue("sam")).toBeVisible();
    expect(screen.getByDisplayValue("draft-password")).toBeVisible();
    act(() => { setAuth("other"); window.dispatchEvent(new Event("storage")); });
    expect(screen.queryByDisplayValue("draft-password")).toBeNull();
  });

  it.each([390, 900])("targets visible tour links or their controls at %i px", width => {
    setScreenWidth(width);
    renderSettingsPage();
    const steps = getOnboardingSteps(i18n.t);
    for (const [id, topic, control] of [["language-switch", "look", "language-switch-settings"], ["download-app", "install", "install-web-app-settings"]]) {
      const selectors = steps.find(step => step.id === id)!.targets;
      const target = () => selectors.map(selector => document.querySelector(selector)).find(node => node && !node.closest("[hidden]"));
      expect(target()?.id).toBe("settings-" + topic);
      fireEvent.click(target()!);
      expect(target()?.id).toBe(control);
      expect(target()).toBeVisible();
      act(() => go("/settings"));
    }
  });

  it("does not open an AI dialog over another topic when a save finishes late", async () => {
    setAuth("tom");
    let finish!: (response: Response) => void;
    const request = vi.fn().mockImplementation(async () => Response.json({ shareTraining: true }));
    vi.stubGlobal("fetch", request);
    renderSettingsPage({}, "/settings/ai");
    const toggle = screen.getByRole("switch", { name: /Help train/ });
    await waitFor(() => expect(toggle).toBeChecked());
    request.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
    fireEvent.click(toggle);
    act(() => go("/settings/tasks"));
    await act(async () => finish(Response.json({})));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("heading", { name: "Tasks" })).toHaveFocus();
    act(() => go("/settings/ai"));
    expect(await screen.findByRole("dialog")).toBeVisible();
  });

  it("gives Settings 24px of space on desktop and keeps the phone padding", async () => {
    renderSettingsPage();
    const page = (await screen.findByRole("heading", { name: "Account", level: 2 })).closest("[hidden], div:has(> nav)")!;
    const rules = [...document.styleSheets].flatMap(sheet => [...sheet.cssRules]);
    const mediaStyles = (query: string) => rules
      .filter((rule): rule is CSSMediaRule => rule instanceof CSSMediaRule && rule.conditionText === query)
      .flatMap(rule => [...rule.cssRules] as CSSStyleRule[])
      .find(rule => page.matches(rule.selectorText))?.style;
    expect(mediaStyles("(min-width:0px)")?.paddingLeft).toBe("16px");
    const desktop = mediaStyles("(min-width:900px)");
    expect([desktop?.paddingTop, desktop?.paddingLeft, desktop?.paddingRight]).toEqual(["24px", "24px", "24px"]);
  });

  it("changes Appearance offline, remembers it after logout and tolerates blocked writes", () => {
    const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    const key = "tasktide_look_v1";
    const radio = (name: string) => screen.getByRole("radio", { name });
    try {
      const first = renderSettingsPage({}, "/settings/look");
      expect(screen.getByRole("radiogroup", { name: "Appearance" })).toBeVisible();
      expect(screen.getByText("Day from 7 a.m. to 7 p.m., night after that")).toBeVisible();
      const auto = "Automatic";
      expect(radio(auto)).toBeChecked();
      fireEvent.click(radio("Day"));
      expect(document.documentElement.dataset.look).toBe("day");
      expect(localStorage.getItem(key)).toBe("day");
      fireEvent.click(radio(auto));
      expect(localStorage.getItem(key)).toBe("auto");
      fireEvent.click(radio("Night"));
      expect(document.documentElement.dataset.look).toBe("night");
      first.unmount();
      clearAuth();
      renderSettingsPage({}, "/settings/look");
      expect(radio("Night")).toBeChecked();
      const write = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("blocked"); });
      try {
        fireEvent.click(radio("Day"));
        expect(radio("Day")).toBeChecked();
        expect(document.documentElement.dataset.look).toBe("day");
      } finally {
        write.mockRestore();
      }
    } finally {
      online.mockRestore();
      localStorage.removeItem(key);
    }
  });

  it.each(["/user/password", "/account-switch"])("locks reopened Settings until %s ends, even offline", async path => {
    setAuth("tom");
    storageMocks.getSavedAccounts.mockReturnValue([{ username: "casey", switchToken: "token" }]);
    let fail!: () => void;
    const pending = new Promise<Response>((_, reject) => { fail = () => reject(new TypeError("offline")); });
    const requests: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      if (!url.endsWith("/user/password") && !url.endsWith("/account-switch")) return Response.json({});
      requests.push(url);
      return pending;
    }));
    const update = () => screen.getByText(i18n.t("settings.account.updatePassword"));
    const first = renderSettingsPage();
    if (path === "/account-switch") {
      fireEvent.click(screen.getByText("Switch Account"));
      fireEvent.click(await screen.findByText("casey"));
    } else {
      fireEvent.submit(update().closest("form")!);
    }
    await waitFor(() => expect(requests).toEqual([expect.stringContaining(path)]));
    first.unmount();
    const { onLogout } = renderSettingsPage();
    const buttons = [update(), screen.getByText("Switch Account"), screen.getByText("Logout")];
    for (const button of buttons) expect.soft(button).toBeDisabled();
    fireEvent.click(buttons[2]);
    expect.soft(onLogout).not.toHaveBeenCalled();
    fireEvent.submit(buttons[0].closest("form")!);
    fireEvent.click(screen.getByText("Add Account"));
    const chip = await screen.findByRole("button", { name: "casey" });
    expect.soft(chip).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(chip);
    await act(async () => fail());
    expect(requests).toHaveLength(1);
    for (const button of buttons) expect(button).toBeEnabled();
    expect(chip).not.toHaveAttribute("aria-disabled", "true");
  });

  it.each([true, false])("waits for the password result before handling refusals, success = %s", async success => {
    setAuth("tom");
    let finish!: (response: Response) => void;
    const change = vi.fn(() => new Promise<Response>(resolve => { finish = resolve; }));
    const reminders = vi.fn().mockResolvedValueOnce(new Response(null, { status: 403 }))
      .mockResolvedValueOnce(Response.json([]));
    const session = vi.fn().mockResolvedValueOnce(new Response(null, { status: 401 }))
      .mockResolvedValueOnce(Response.json({ username: "tom", role: "USER" }));
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      if (url.endsWith("/user/password")) return change();
      if (url.endsWith("/reminders")) return reminders();
      if (url.endsWith("/session")) return session();
      return Response.json({});
    }));
    const { showToast } = renderSettingsPage();
    fireEvent.click(screen.getByText(i18n.t("settings.account.changePassword")));
    const button = screen.getByText(i18n.t("settings.account.updatePassword"));
    fireEvent.submit(button.closest("form")!);
    await waitFor(() => expect(change).toHaveBeenCalledOnce());
    const done = vi.fn();
    const read = loadReminders().then(done, done);
    const check = loadSession();
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });
    expect(localStorage.getItem("tasktide_username")).toBe("tom");
    expect(done).not.toHaveBeenCalled();
    expect(button).toBeDisabled();
    expect(screen.getByText("Switch Account")).toBeDisabled();
    fireEvent.submit(button.closest("form")!);
    await act(async () => {
      finish(Response.json({ switchToken: "fresh" }, { status: success ? 200 : 400 }));
      await Promise.all([read, check]);
    });
    expect(change).toHaveBeenCalledOnce();
    expect(button).toBeEnabled();
    expect(screen.getByText("Logout")).toBeEnabled();
    expect(localStorage.getItem("tasktide_username")).toBe(success ? "tom" : null);
    expect(reminders).toHaveBeenCalledTimes(success ? 2 : 1);
    expect(session).toHaveBeenCalledTimes(success ? 2 : 1);
    if (success) {
      expect(done).toHaveBeenCalledWith([]);
      expect(localStorage.getItem("savedAccounts")).toContain("fresh");
      expect(showToast).toHaveBeenCalledOnce();
    }
  });

  describe.each(["en", "zh"])("device notifications in %s", language => {
    const zh = language === "zh";
    const toggle = () => screen.getByRole("switch", { name: zh ? "在这台设备上" : "On this device" });
    const on = zh ? "这台设备会收到通知。" : "This device gets notifications.";
    const off = zh ? "这台设备不会收到通知。" : "This device gets no notifications.";
    const disableError = zh ? /未能关闭通知/ : /Could not turn off notifications/;
    const unsubscribe = vi.fn();
    const device = { endpoint: "phone", unsubscribe, toJSON: () => ({ keys: {} }) };
    const getSubscription = vi.fn();
    const save = vi.fn();
    const permission = vi.fn();
    beforeEach(async () => {
      localStorage.clear();
      await i18n.changeLanguage(language);
      permission.mockReset();
      unsubscribe.mockReset().mockResolvedValue(true);
      save.mockReset().mockResolvedValue(new Response());
      vi.stubGlobal("fetch", vi.fn(async (url: string) => url.endsWith("/notifications/subscriptions")
        ? save() : Response.json({})));
      vi.stubGlobal("Notification", { permission: "granted", requestPermission: permission });
      vi.stubGlobal("PushManager", class {});
      getSubscription.mockReset().mockResolvedValue(device);
      const worker = async () => ({ pushManager: { getSubscription } });
      Object.defineProperty(navigator, "serviceWorker", { configurable: true,
        value: { register: worker, getRegistration: worker } });
    });
    afterEach(() => {
      Reflect.deleteProperty(navigator, "serviceWorker");
      localStorage.clear();
    });

    it.each([true, false])("changes password with an existing device, new server = %s", async modern => {
      const previous = [{ username: "casey", switchToken: "old" }];
      localStorage.setItem("savedAccounts", JSON.stringify(previous));
      storageMocks.getSavedAccounts.mockReturnValue(previous);
      vi.stubGlobal("fetch", vi.fn(async (url: string) => Response.json(
        modern && url.endsWith("/user/password") ? { switchToken: "fresh" } : {})));
      const { showToast } = renderSettingsPage();
      const generation = getAuthGeneration();
      fireEvent.click(screen.getByText(i18n.t("settings.account.changePassword")));
      const fields = document.querySelectorAll('input[type="password"]');
      fields.forEach((field, i) => fireEvent.change(field, { target: { value: i ? "new-pass" : "old-pass" } }));
      fireEvent.submit(fields[0].closest("form")!);
      await waitFor(() => expect(showToast).toHaveBeenCalled());
      expect(fetch).toHaveBeenCalledWith(expect.stringContaining("/user/password"), expect.objectContaining({
        credentials: "include", body: JSON.stringify({ currentPassword: "old-pass", newPassword: "new-pass", endpoint: "phone" }),
      }));
      expect(permission).not.toHaveBeenCalled();
      act(() => go("/settings/ai"));
      expect(screen.getByRole("switch", { name: i18n.t("training.title") })).toBeInTheDocument();
      expect(getAuthGeneration()).toBeGreaterThan(generation);
      expect(JSON.parse(localStorage.getItem("savedAccounts")!)).toEqual(modern ? [{ username: "tom", switchToken: "fresh" }] : previous);
      const message = zh ? "密码已更新。其他设备需要重新登录，与其他账号的关联已解除。"
        : "Password updated. Other devices have to sign in again, and links to other accounts were removed.";
      expect(showToast).toHaveBeenCalledWith(modern ? message : zh ? "密码已更新" : "Password updated", "success");
    });

    const row = () => document.querySelector('a[href="/settings/notifications"]')!;
    it("keeps an uncommitted time and shares one check across topic visits", async () => {
      renderSettingsPage({}, "/settings/notifications");
      const input = document.querySelector<HTMLInputElement>('input[type="time"]')!;
      fireEvent.change(input, { target: { value: "06:23" } });
      act(() => go("/settings/tasks"));
      act(() => go("/settings/notifications"));
      expect(input).toBeVisible();
      expect(input).toHaveValue("06:23");
      await screen.findByText(on);
      expect(save).toHaveBeenCalledOnce();
      expect(getSubscription).toHaveBeenCalledOnce();
    });

    it("opens the linked topic and waits for confirmation", async () => {
      let finish!: (value: Response) => void;
      save.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
      const scroll = vi.fn();
      const original = Element.prototype.scrollIntoView;
      Element.prototype.scrollIntoView = scroll;
      try {
        renderSettingsPage({}, "/settings#notifications");
        const card = document.getElementById("notifications")!;
        expect(screen.getByRole("heading", { name: zh ? "通知" : "Notifications" })).toHaveFocus();
        expect(card).toBeVisible();
        if (!zh) expect(row()).toHaveTextContent("Notifications on this device");
        expect(scroll).not.toHaveBeenCalled();
        expect(toggle()).toBeDisabled();
        expect(toggle()).not.toBeChecked();
        expect(screen.queryByText(on)).toBeNull();
        expect(screen.queryByText(off)).toBeNull();
        finish(new Response());
        expect(await screen.findByText(on)).toBeVisible();
        if (!zh) expect(row()).toHaveTextContent(/On$/);
        expect(toggle()).toBeChecked();
        await act(async () => { window.dispatchEvent(new StorageEvent("storage", { key: "unrelated" })); });
        expect(save).toHaveBeenCalledOnce();
        localStorage.removeItem("tasktide_username");
        fireEvent(window, new Event("storage"));
        expect(document.getElementById("notifications")).toBeNull();
      } finally {
        Element.prototype.scrollIntoView = original;
      }
    });

    it("offers to turn off a stalled registration only after three seconds", async () => {
      vi.useFakeTimers();
      let finish!: (response: Response) => void;
      try {
        save.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
        await act(async () => { renderSettingsPage({}, "/settings/notifications"); });
        expect(save).toHaveBeenCalledOnce();
        const name = zh ? "关闭通知" : "Turn off notifications";
        await act(async () => { await vi.advanceTimersByTimeAsync(2999); });
        expect(screen.queryByRole("button", { name })).toBeNull();
        await act(async () => { await vi.advanceTimersByTimeAsync(2); });
        await act(async () => { fireEvent.click(screen.getByRole("button", { name })); });
        expect(screen.getByText(off)).toBeVisible();
        expect(unsubscribe).toHaveBeenCalledOnce();
        const calls = vi.mocked(fetch).mock.calls.filter(([url]) => String(url).endsWith("/notifications/subscriptions"));
        expect(calls.map(([, options]) => options?.method)).toEqual(["POST", "DELETE"]);
        expect(calls[0][1]?.signal?.aborted).toBe(true);
      } finally {
        await act(async () => { finish(new Response()); });
        vi.useRealTimers();
      }
    });

    it("picks up permission changes on focus and visibility without re-registering an unchanged device", async () => {
      vi.stubGlobal("Notification", { permission: "denied" });
      renderSettingsPage({}, "/settings/notifications");
      expect(toggle()).toBeDisabled();
      const browser = { permission: "granted" };
      vi.stubGlobal("Notification", browser);
      fireEvent(window, new Event("focus"));
      expect(screen.queryByText(zh ? "正在检查通知设置…" : "Checking notifications…")).toBeNull();
      expect(await screen.findByText(on)).toBeVisible();
      await act(async () => { fireEvent(window, new Event("focus")); });
      expect(save).toHaveBeenCalledOnce();
      browser.permission = "denied";
      fireEvent(document, new Event("visibilitychange"));
      expect(toggle()).toBeDisabled();
      expect(toggle()).not.toBeChecked();
      expect(save).toHaveBeenCalledOnce();
    });

    it("clears a connection error after a successful focus retry", async () => {
      save.mockRejectedValueOnce(Error());
      renderSettingsPage({}, "/settings/notifications");
      const message = zh ? /无法连接到 TaskTide/ : /Could not reach TaskTide/;
      await screen.findByText(message);
      fireEvent(window, new Event("focus"));
      expect(screen.getByText(message)).toBeVisible();
      expect(await screen.findByText(on)).toBeVisible();
      expect(screen.queryByText(message)).toBeNull();
      expect(save).toHaveBeenCalledTimes(2);
    });

    it("leaves an in-progress click and its error alone on focus and visibility", async () => {
      let finish!: (value: NotificationPermission) => void;
      vi.stubGlobal("Notification", { permission: "default", requestPermission: permission });
      permission.mockReturnValue(new Promise(resolve => { finish = resolve; }));
      renderSettingsPage({}, "/settings/notifications");
      fireEvent.click(toggle());
      await act(async () => { fireEvent(window, new Event("focus")); finish("default"); });
      const message = zh ? /未能开启通知/ : /Could not turn on notifications/;
      expect(screen.getByText(message)).toBeVisible();
      await act(async () => { fireEvent(document, new Event("visibilitychange")); });
      expect(screen.getByText(message)).toBeVisible();
      expect(permission).toHaveBeenCalledOnce();
      expect(save).not.toHaveBeenCalled();
    });

    it("explains denied permission", () => {
      vi.stubGlobal("Notification", { permission: "denied" });
      renderSettingsPage({}, "/settings/notifications");
      expect(toggle()).toBeDisabled();
      expect(toggle()).not.toBeChecked();
      if (!zh) expect(row()).toHaveTextContent("Blocked in the browser");
      expect(screen.getByText(zh ? /浏览器已阻止 TaskTide/ : /Your browser blocks notifications/)).toBeVisible();
    });

    it("explains missing support and Home Screen installation", () => {
      vi.stubGlobal("Notification", { permission: "default" });
      Reflect.deleteProperty(navigator, "serviceWorker");
      renderSettingsPage({}, "/settings/notifications");
      expect(toggle()).toBeDisabled();
      if (!zh) expect(row()).toHaveTextContent("Not available here");
      expect(screen.getByText(zh ? /这个浏览器无法接收通知.*主屏幕/ : /This browser cannot get notifications.*Home Screen/)).toBeVisible();
    });

    it("lets a page-only browser turn notifications off and back on", async () => {
      Reflect.deleteProperty(navigator, "serviceWorker");
      renderSettingsPage({}, "/settings/notifications");
      expect(toggle()).toBeChecked();
      fireEvent.click(toggle());
      expect(await screen.findByText(off)).toBeVisible();
      if (!zh) expect(row()).toHaveTextContent(/Off$/);
      fireEvent.click(toggle());
      expect(await screen.findByText(on)).toBeVisible();
      expect(save).not.toHaveBeenCalled();
    });

    it("does not claim confirmation when offline", async () => {
      save.mockRejectedValueOnce(Error());
      renderSettingsPage({}, "/settings/notifications");
      expect(await screen.findByText(zh ? /无法连接到 TaskTide/ : /Could not reach TaskTide/)).toBeVisible();
      expect(toggle()).not.toBeChecked();
      if (!zh) expect(row()).toHaveTextContent("Could not be checked");
      fireEvent.click(screen.getByRole("button", { name: zh ? "关闭通知" : "Turn off notifications" }));
      expect(await screen.findByText(off)).toBeVisible();
      if (!zh) expect(row()).toHaveTextContent(/Off$/);
      expect(unsubscribe).toHaveBeenCalledOnce();
    });

    it("keeps the switch on when the browser cannot unsubscribe", async () => {
      unsubscribe.mockRejectedValueOnce(Error());
      renderSettingsPage({}, "/settings/notifications");
      await screen.findByText(on);
      fireEvent.click(toggle());
      expect(await screen.findByText(zh ? /未能关闭通知/ : /Could not turn off notifications/)).toBeVisible();
      expect(toggle()).toBeChecked();
      if (!zh) expect(row()).toHaveTextContent("Could not be checked");
      await act(async () => { fireEvent(window, new Event("focus")); });
      expect(screen.getByText(zh ? /未能关闭通知/ : /Could not turn off notifications/)).toBeVisible();
    });

    it("finishes turning off an existing subscription when opening the card", async () => {
      localStorage.setItem("tasktide_notifications_off", "1");
      await act(async () => { renderSettingsPage({}, "/settings/notifications"); });
      expect(screen.getByText(off)).toBeVisible();
      expect(toggle()).toBeEnabled();
      expect(toggle()).not.toBeChecked();
      expect(unsubscribe).toHaveBeenCalledOnce();
      expect(fetch).toHaveBeenCalledWith("/api/notifications/subscriptions", expect.objectContaining({
        method: "DELETE", body: '{"endpoint":"phone"}',
      }));
    });

    it("checks for a subscription and retries server removal when off without a subscription", async () => {
      localStorage.setItem("tasktide_notifications_off", "1");
      localStorage.setItem("tasktide_notification_removal", "phone");
      getSubscription.mockResolvedValue(null);
      await act(async () => { renderSettingsPage({}, "/settings/notifications"); });
      expect(screen.getByText(off)).toBeVisible();
      expect(getSubscription).toHaveBeenCalledOnce();
      expect(unsubscribe).not.toHaveBeenCalled();
      expect(fetch).toHaveBeenCalledWith("/api/notifications/subscriptions", expect.objectContaining({
        method: "DELETE", body: '{"endpoint":"phone"}',
      }));
    });

    it.each(["opening", "returning to"])("shows a usable retry after unsubscribe fails when %s the off card", async entry => {
      localStorage.setItem("tasktide_notifications_off", "1");
      let fail!: (error: Error) => void;
      unsubscribe.mockReturnValueOnce(new Promise((_resolve, reject) => { fail = reject; }));
      if (entry === "returning to") getSubscription.mockResolvedValueOnce(null);
      await act(async () => { renderSettingsPage({}, "/settings/notifications"); });
      if (entry === "returning to") {
        await act(async () => { fireEvent(document, new Event("visibilitychange")); });
      }
      expect(screen.getByText(off)).toBeVisible();
      expect(toggle()).toBeEnabled();
      await act(async () => { fireEvent(window, new Event("focus")); });
      expect(unsubscribe).toHaveBeenCalledOnce();
      await act(async () => { fail(Error("Browser unsubscribe failed")); });
      expect(screen.getByText(disableError)).toBeVisible();
      expect(toggle()).toBeEnabled();
      expect(toggle()).toBeChecked();
      if (!zh) expect(row()).toHaveTextContent("Could not be checked");
      await act(async () => { fireEvent(window, new Event("focus")); });
      expect(screen.getByText(disableError)).toBeVisible();
      expect(unsubscribe).toHaveBeenCalledOnce();
      await act(async () => { fireEvent.click(toggle()); });
      expect(screen.getByText(off)).toBeVisible();
      expect(toggle()).not.toBeChecked();
      expect(unsubscribe).toHaveBeenCalledTimes(2);
    });

    it("asks immediately and shows failure when permission is dismissed", async () => {
      vi.stubGlobal("Notification", { permission: "default", requestPermission: permission.mockResolvedValue("default") });
      renderSettingsPage({}, "/settings/notifications");
      fireEvent.click(toggle());
      expect(permission).toHaveBeenCalledOnce();
      expect(await screen.findByText(zh ? /未能开启通知/ : /Could not turn on notifications/)).toBeVisible();
      expect(toggle()).not.toBeChecked();
    });

    it("honors the last of two quick clicks", async () => {
      localStorage.setItem("tasktide_notifications_off", "1");
      renderSettingsPage({}, "/settings/notifications");
      fireEvent.click(toggle());
      fireEvent.click(toggle());
      await waitFor(() => expect(unsubscribe).toHaveBeenCalledOnce());
      expect(toggle()).not.toBeChecked();
      expect(screen.getByText(off)).toBeVisible();
      expect(localStorage.getItem("tasktide_notifications_off")).toBe("1");
    });

    it("follows another tab that turned notifications off", async () => {
      renderSettingsPage({}, "/settings/notifications");
      expect(await screen.findByText(on)).toBeVisible();
      localStorage.setItem("tasktide_notifications_off", "1");
      fireEvent(window, new StorageEvent("storage", { key: "tasktide_notifications_off", newValue: "1" }));
      expect(await screen.findByText(off)).toBeVisible();
      if (!zh) expect(row()).toHaveTextContent(/Off$/);
      expect(toggle()).not.toBeChecked();
    });

    it("can turn back on while removal is pending", async () => {
      renderSettingsPage({}, "/settings/notifications");
      await screen.findByText(on);
      save.mockReturnValueOnce(new Promise(() => {}));
      fireEvent.click(toggle());
      fireEvent.click(toggle());
      await waitFor(() => expect(save).toHaveBeenCalledTimes(3));
      expect(toggle()).toBeChecked();
      expect(screen.getByText(on)).toBeVisible();
    });

    it("ignores a late confirmation after switching accounts", async () => {
      let finish!: (value: Response) => void;
      save.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
      renderSettingsPage({}, "/settings/notifications");
      await waitFor(() => expect(save).toHaveBeenCalled());
      localStorage.setItem("tasktide_username", "bob");
      localStorage.setItem("tasktide_notifications_off", "1");
      fireEvent(window, new Event("storage"));
      await act(async () => { finish(new Response()); });
      expect(toggle()).not.toBeChecked();
      expect(screen.getByText(off)).toBeVisible();
    });
  });

  it("ignores a late profile read after an account switch", async () => {
    let finish!: (response: unknown) => void;
    const pending = new Promise(resolve => { finish = resolve; });
    vi.stubGlobal("fetch", vi.fn().mockReturnValueOnce(pending)
      .mockResolvedValue({ ok: true, json: async () => ({ username: "bob", shareTraining: false }) }));
    renderSettingsPage({}, "/settings/ai");
    localStorage.setItem("tasktide_username", "bob");
    fireEvent(window, new Event("storage"));
    const toggle = screen.getByRole("switch", { name: /Help train/ });
    await waitFor(() => expect(toggle).toBeEnabled());
    await act(async () => { finish({ ok: true, json: async () => ({ username: "tom", shareTraining: true }) }); });
    expect(toggle).not.toBeChecked();
  });

  it("does not show the training setting of another account", async () => {
    const request = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ username: "bob", shareTraining: true }) });
    vi.stubGlobal("fetch", request);
    renderSettingsPage({}, "/settings/ai");
    await waitFor(() => expect(request).toHaveBeenCalled());
    await act(async () => {});
    expect(screen.getByRole("switch", { name: /Help train/ })).toBeDisabled();
    expect(screen.getByRole("switch", { name: /Help train/ })).not.toBeChecked();
  });

  it("leaves the switch disabled on a failed profile read", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error()));
    renderSettingsPage({}, "/settings/ai");
    expect(await screen.findByText(/could not load the training setting/i)).toBeVisible();
    expect(screen.getByRole("switch", { name: /Help train/ })).toBeDisabled();
  });

  it.each(["en", "zh"])("asks for the password only for an email change and translates errors in %s", async language => {
    await i18n.changeLanguage(language);
    const save = vi.fn()
      .mockResolvedValueOnce(Response.json({}))
      .mockResolvedValueOnce(Response.json({ error: "Current password is required to change the email address" }, { status: 400 }))
      .mockResolvedValueOnce(Response.json({ error: "Invalid current password" }, { status: 400 }))
      .mockResolvedValueOnce(Response.json({}));
    vi.stubGlobal("fetch", vi.fn(async (url: string, options: RequestInit) => url.endsWith("/user/email")
      ? save(JSON.parse(String(options.body))) : Response.json({ email: "old@example.com" })));
    renderSettingsPage();
    const address = await screen.findByDisplayValue("old@example.com");
    const form = address.closest("form")!;
    const password = () => within(form).queryByLabelText(new RegExp(i18n.t("settings.account.currentPassword")));
    expect(password()).toBeNull();
    fireEvent.click(within(form).getByLabelText(i18n.t("settings.email.receive")));
    await act(async () => { fireEvent.submit(form); });
    expect(save).toHaveBeenCalledWith({ emailNotifications: true });
    fireEvent.change(address, { target: { value: "" } });
    expect(password()).toBeRequired();
    fireEvent.change(password()!, { target: { value: "secret" } });
    fireEvent.submit(form);
    await screen.findByText(language === "en" ? "Enter your current password to change the email address." : "更改邮箱地址需要输入当前密码。");
    fireEvent.submit(form);
    await screen.findByText(language === "en" ? "The current password is not correct." : "当前密码不正确。");
    await act(async () => { fireEvent.submit(form); });
    expect(save).toHaveBeenLastCalledWith({ email: "", emailNotifications: false, currentPassword: "secret" });
    expect(password()).toBeNull();
    fireEvent.change(address, { target: { value: "new@example.com" } });
    expect(password()).toHaveValue("");
  });

  it("keeps the saved training choice across password renewal and expiry", async () => {
    setAuth("tom");
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ shareTraining: false })));
    const { showToast } = renderSettingsPage({}, "/settings/ai");
    const toggle = () => screen.getByRole("switch", { name: /Help train/ });
    await waitFor(() => expect(toggle()).toBeEnabled());
    fireEvent.click(toggle());
    await waitFor(() => expect(toggle()).toBeEnabled());
    expect(toggle()).toBeChecked();
    fireEvent.click(screen.getByRole("link", { name: /^Account/ }));
    fireEvent.click(screen.getByText(i18n.t("settings.account.changePassword")));
    fireEvent.submit(screen.getByText(i18n.t("settings.account.updatePassword")).closest("form")!);
    await waitFor(() => expect(showToast).toHaveBeenCalled());
    fireEvent.click(screen.getByRole("link", { name: /^AI/ }));
    expect(toggle()).toBeChecked();
    vi.mocked(fetch).mockResolvedValueOnce(new Response(null, { status: 401 }));
    await act(async () => { await loadReminders().catch(() => {}); });
    expect(toggle()).toBeChecked();
    expect(toggle()).toBeDisabled();
  });

  it("keeps the admin label and unfinished broadcast after expiry", async () => {
    setAuth("tom", "ADMIN");
    storageMocks.isAdminUser.mockReturnValue(true);
    renderSettingsPage();
    fireEvent.click(screen.getByRole("link", { name: /^Admin/ }));
    fireEvent.change(await screen.findByRole("textbox", { name: /Subject/ }), { target: { value: "News" } });
    storageMocks.isAdminUser.mockReturnValue(false);
    vi.mocked(fetch).mockResolvedValueOnce(new Response(null, { status: 403 }));
    await act(async () => { await loadReminders().catch(() => {}); });
    expect(screen.getByRole("link", { name: /^Admin/ })).toBeVisible();
    expect(screen.getByRole("textbox", { name: /Subject/ })).toHaveValue("News");
  });

  it("rolls back a failed save and offers deletion only after saving", async () => {
    const request = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ shareTraining: true }) });
    vi.stubGlobal("fetch", request);
    renderSettingsPage({}, "/settings/ai");
    const toggle = screen.getByRole("switch", { name: /Help train/ });
    await waitFor(() => expect(toggle).toBeChecked());
    request.mockRejectedValueOnce(new Error());
    fireEvent.click(toggle);
    expect(await screen.findByText(/could not save the training setting/i)).toBeVisible();
    expect(toggle).toBeChecked();
    expect(screen.queryByText(/Also delete/)).toBeNull();
    fireEvent.click(toggle);
    expect(await screen.findByText("Also delete the examples stored so far?")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Keep" }));
    expect(request.mock.calls.some(([url]) => url.endsWith("/training-examples"))).toBe(false);
    for (const ok of [false, true]) {
      fireEvent.click(await screen.findByRole("button", { name: "Delete stored examples" }));
      request.mockResolvedValueOnce({ ok });
      fireEvent.click(await screen.findByRole("button", { name: "Delete" }));
      expect(await screen.findByText(ok ? "Stored examples deleted." : "Could not delete stored examples.")).toBeVisible();
      expect(request).toHaveBeenLastCalledWith("/api/training-examples", { method: "DELETE", credentials: "include" });
    }
  });

  it.each(["en", "zh"])("loads and saves the training switch in %s", async lang => {
    await i18n.changeLanguage(lang);
    const request = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ username: "tom", shareTraining: true }) });
    vi.stubGlobal("fetch", request);
    renderSettingsPage({}, "/settings/ai");
    const toggle = screen.getByRole("switch", { name: lang === "en" ? "Help train TaskTide's own AI" : "帮助训练 TaskTide 自己的 AI" });
    expect(toggle).toBeDisabled();
    await waitFor(() => expect(toggle).toBeChecked());
    fireEvent.click(toggle);
    expect(toggle).toBeDisabled();
    await waitFor(() => expect(toggle).toBeEnabled());
    expect(toggle).not.toBeChecked();
    expect(request).toHaveBeenCalledWith("/api/user/training", expect.objectContaining({
      method: "PUT", credentials: "include", body: JSON.stringify({ shareTraining: false }),
    }));
  });

  it.each([["en", "No repeating tasks to show.", "Review repeating tasks"], ["zh", "没有可显示的重复任务。", "查看重复任务"]])("describes the empty review list in %s", async (lang, empty, review) => {
    await i18n.changeLanguage(lang);
    renderSettingsPage({}, "/settings/tasks");
    expect(screen.getByText(empty)).toBeVisible();
    expect(screen.getByRole("button", { name: review })).toBeDisabled();
  });

  it("reviews even ended repeating tasks by keyboard and saves the live selection", async () => {
    const user = userEvent.setup();
    const task = { id: "rent", title: "**Rent**", type: "RECURRING" as const, beginDate: "2020-01-01",
      recurrence: { frequency: "MONTHLY" as const, until: "2021-01-01" }, createdAt: "", updatedAt: "" };
    const props = renderSettingsPage({ tasks: [task], getTasks: () => [task] }, "/settings/tasks");
    fireEvent.click(screen.getByRole("button", { name: "Review repeating tasks" }));
    const toggle = screen.getByRole("switch", { name: /Rent/ });
    expect(toggle).not.toBeChecked();
    expect(screen.getByText("Not chosen yet")).toBeVisible();
    toggle.focus();
    await user.keyboard(" ");
    expect(toggle).toBeChecked();
    expect(screen.getByText("I need to tick this off")).toBeVisible();
    await user.tab();
    expect(screen.getByRole("button", { name: "Not now" })).toHaveFocus();
    await user.tab();
    await user.keyboard("{Enter}");
    expect(props.setTasks).toHaveBeenCalledWith([expect.objectContaining({ id: "rent", trackCompletion: true })]);
    expect(props.showToast).toHaveBeenCalledWith("Your choices are saved.", "success");
  });

  it("keeps live decisions unless their switch was touched, even if switched back", async () => {
    const base = { id: "class", title: "Class", type: "RECURRING" as const, beginDate: "2020-01-01",
      recurrence: { frequency: "WEEKLY" as const }, createdAt: "", updatedAt: "" };
    const tasks = [base, { ...base, id: "rent", title: "Rent", trackCompletion: true },
      { ...base, id: "walk", title: "Walk", trackCompletion: false }];
    let live = tasks;
    const props = renderSettingsPage({ tasks, getTasks: () => live }, "/settings/tasks");
    fireEvent.click(screen.getByRole("button", { name: "Review repeating tasks" }));
    const rent = screen.getByRole("switch", { name: /Rent/ });
    expect(rent).toBeChecked();
    fireEvent.click(rent);
    fireEvent.click(rent);
    live = [{ ...base, trackCompletion: true }, { ...tasks[1], trackCompletion: false },
      { ...tasks[2], trackCompletion: true }];
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    expect(props.setTasks).toHaveBeenCalledWith([live[0], expect.objectContaining({ id: "rent", trackCompletion: true }), live[2]]);
    expect(localStorage.getItem("tasktide_routine_review_v1:tom")).toBeNull();
  });

  it("opens the five original sections from the list", () => {
    renderSettingsPage();

    expect(screen.getByRole("heading", { name: "Account" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("link", { name: /^Look and language/ }));
    expect(screen.getByRole("heading", { name: "Language" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("link", { name: /^Install TaskTide/ }));
    expect(screen.getByRole("heading", { name: "Install App" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("link", { name: /^Tasks/ }));
    expect(screen.getByRole("heading", { name: "Import Tasks" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Export Tasks" })).toBeInTheDocument();
  });

  it("language toggle calls i18n.changeLanguage", () => {
    const changeLanguage = vi.spyOn(i18n, "changeLanguage").mockResolvedValue((() => "") as never);
    renderSettingsPage({}, "/settings/look");

    fireEvent.click(screen.getByRole("button", { name: "中文" }));

    expect(changeLanguage).toHaveBeenCalledWith("zh");
    changeLanguage.mockRestore();
  });

  it("logout button calls onLogout", () => {
    const onLogout = vi.fn();
    renderSettingsPage({ onLogout });

    fireEvent.click(screen.getByRole("button", { name: "Logout" }));

    expect(onLogout).toHaveBeenCalledTimes(1);
  });

  it("shows the admin role badge for admin users", () => {
    storageMocks.isAdminUser.mockReturnValue(true);

    renderSettingsPage();

    expect(screen.getByText("Admin", { selector: ".MuiChip-label" })).toBeVisible();
  });

  it("shows the user role badge for non-admin users", () => {
    storageMocks.isAdminUser.mockReturnValue(false);

    renderSettingsPage();

    expect(screen.getByText("User")).toBeVisible();
  });

  it("submits the admin email broadcast form", async () => {
    const user = userEvent.setup();
    storageMocks.isAdminUser.mockReturnValue(true);
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ email: "", emailNotifications: false }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ sent: 1 }),
      });
    vi.stubGlobal("fetch", fetchMock);

    renderSettingsPage();
    await user.click(screen.getByRole("link", { name: /^Admin/ }));
    fireEvent.change(await screen.findByRole("textbox", { name: /Subject/ }), { target: { value: "Schedule update" } });
    fireEvent.change(await screen.findByRole("textbox", { name: /Message \(HTML\)/ }), { target: { value: "<p>Hello subscribers</p>" } });
    fireEvent.click(screen.getByRole("button", { name: "Send to All Subscribers" }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith("/api/admin/email-broadcast", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subject: "Schedule update", html: "<p>Hello subscribers</p>" }),
      });
    });
  });

  it("hides the admin email broadcast form for non-admin users", () => {
    storageMocks.isAdminUser.mockReturnValue(false);

    renderSettingsPage();

    expect(screen.queryByText("Email Broadcast")).not.toBeInTheDocument();
  });

  it("clicking a saved account chip calls /account-switch and reloads session", async () => {
    const user = userEvent.setup();
    storageMocks.getSavedAccounts.mockReturnValue([{ username: "casey", switchToken: "tok-abc" }]);
    storageMocks.getSwitchToken.mockReturnValue("tok-abc");
    const reloadMock = vi.fn();
    vi.stubGlobal("location", { ...window.location, reload: reloadMock });
    const fetchMock = mockAccountFetch("/account-switch", { ok: true, json: async () => ({ username: "casey", role: "USER" }) });

    const { unmount } = renderSettingsPage();
    await user.click(screen.getByRole("button", { name: "Switch Account" }));
    await user.click(screen.getByRole("button", { name: "casey" }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining("/account-switch"),
        expect.objectContaining({ body: JSON.stringify({ username: "casey", switchToken: "tok-abc" }) })
      );
      expect(reloadMock).toHaveBeenCalledTimes(1);
    });
    unmount();
    const lock = vi.mocked(beginAccountChange).mock.results.at(-1);
    if (lock?.type === "return") lock.value?.(false);
  });

  it.each([401, 403])("shows session-expired error with Re-add button on %s", async status => {
    const user = userEvent.setup();
    storageMocks.getSavedAccounts.mockReturnValue([{ username: "casey", switchToken: "expired" }]);
    storageMocks.getSwitchToken.mockReturnValue("expired");
    mockAccountFetch("/account-switch", { ok: false, status, json: async () => ({ error: "Switch token invalid or expired" }) });

    renderSettingsPage();
    await user.click(screen.getByRole("button", { name: "Switch Account" }));
    await user.click(screen.getByRole("button", { name: "casey" }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(/Session expired/);
      expect(screen.getByRole("button", { name: /Re-add/i })).toBeInTheDocument();
    });
    await act(() => i18n.changeLanguage("zh"));
    expect(screen.getByRole("button", { name: "重新添加" })).toBeInTheDocument();
    await act(() => i18n.changeLanguage("en"));
  });

  it("inline add-account form calls /account-token and stores the switch token without logging out", async () => {
    const user = userEvent.setup();
    storageMocks.getSavedAccounts.mockReturnValue([]);
    const fetchMock = mockAccountFetch("/account-token", { ok: true, json: async () => ({ username: "sam", switchToken: "new-tok" }) });
    const onLogout = vi.fn();

    renderSettingsPage({ onLogout });
    await user.click(screen.getByRole("button", { name: "Add Account" }));
    const dialog = await screen.findByRole("dialog");
    await user.type(await within(dialog).findByRole("textbox", { name: /Username/i }), "sam");
    await user.type(within(dialog).getByLabelText(/Current password/i), "password1");
    await user.click(within(dialog).getByRole("button", { name: /Add & Stay/i }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining("/account-token"),
        expect.objectContaining({ body: JSON.stringify({ username: "sam", password: "password1" }) })
      );
      expect(storageMocks.addSavedAccount).toHaveBeenCalledWith("sam", "new-tok");
      expect(onLogout).not.toHaveBeenCalled();
    });
  });

  it("inline add-account stores newConnections returned by /account-token", async () => {
    const user = userEvent.setup();
    storageMocks.getSavedAccounts.mockReturnValue([]);
    mockAccountFetch("/account-token", {
      ok: true,
      json: async () => ({
        username: "sam",
        switchToken: "tok-sam",
        newConnections: [{ username: "carol", switchToken: "tok-carol" }],
      }),
    });

    renderSettingsPage();
    await user.click(screen.getByRole("button", { name: "Add Account" }));
    const dialog = await screen.findByRole("dialog");
    await user.type(await within(dialog).findByRole("textbox", { name: /Username/i }), "sam");
    await user.type(within(dialog).getByLabelText(/Current password/i), "password1");
    await user.click(within(dialog).getByRole("button", { name: /Add & Stay/i }));

    await waitFor(() => {
      expect(storageMocks.addSavedAccount).toHaveBeenCalledWith("sam", "tok-sam");
      expect(storageMocks.addSavedAccount).toHaveBeenCalledWith("carol", "tok-carol");
    });
  });

  it("inline add-account form shows error when credentials are rejected", async () => {
    const user = userEvent.setup();
    storageMocks.getSavedAccounts.mockReturnValue([]);
    mockAccountFetch("/account-token", { ok: false, json: async () => ({ error: "Invalid credentials" }) });

    renderSettingsPage();
    await user.click(screen.getByRole("button", { name: "Add Account" }));
    const dialog = await screen.findByRole("dialog");
    await user.type(await within(dialog).findByRole("textbox", { name: /Username/i }), "nobody");
    await user.type(within(dialog).getByLabelText(/Current password/i), "wrongpass");
    await user.click(within(dialog).getByRole("button", { name: /Add & Stay/i }));

    await waitFor(() => {
      const alerts = screen.getAllByRole("alert");
      expect(alerts.some((a) => a.textContent?.includes("Invalid credentials"))).toBe(true);
    });
  });
});
