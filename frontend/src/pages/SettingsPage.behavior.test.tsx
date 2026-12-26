// INPUT: Settings page props and mocked browser state
// OUTPUT: behavior coverage for settings sections and account actions
// EFFECT: Verifies the centralized settings workflows render and call their expected handlers
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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
    isAdminUser: storageMocks.isAdminUser,
    getSavedAccounts: storageMocks.getSavedAccounts,
    getSwitchToken: storageMocks.getSwitchToken,
    addSavedAccount: storageMocks.addSavedAccount,
    removeSavedAccount: storageMocks.removeSavedAccount,
  };
});

function renderSettingsPage(overrides: Partial<Parameters<typeof SettingsPage>[0]> = {}) {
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

  renderWithProviders(<SettingsPage {...props} />);
  return props;
}

describe("SettingsPage", () => {
  beforeEach(async () => {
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

  it("ignores a late profile read after an account switch", async () => {
    let finish!: (response: unknown) => void;
    const pending = new Promise(resolve => { finish = resolve; });
    vi.stubGlobal("fetch", vi.fn().mockReturnValueOnce(pending)
      .mockResolvedValue({ ok: true, json: async () => ({ username: "bob", shareTraining: false }) }));
    renderSettingsPage();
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
    renderSettingsPage();
    await waitFor(() => expect(request).toHaveBeenCalled());
    await act(async () => {});
    expect(screen.getByRole("switch", { name: /Help train/ })).toBeDisabled();
    expect(screen.getByRole("switch", { name: /Help train/ })).not.toBeChecked();
  });

  it("leaves the switch disabled on a failed profile read", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error()));
    renderSettingsPage();
    expect(await screen.findByText(/could not load the training setting/i)).toBeVisible();
    expect(screen.getByRole("switch", { name: /Help train/ })).toBeDisabled();
  });

  it("rolls back a failed save and offers deletion only after saving", async () => {
    const request = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ shareTraining: true }) });
    vi.stubGlobal("fetch", request);
    renderSettingsPage();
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
    renderSettingsPage();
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
    renderSettingsPage();
    expect(screen.getByText(empty)).toBeVisible();
    expect(screen.getByRole("button", { name: review })).toBeDisabled();
  });

  it("reviews even ended repeating tasks by keyboard and saves the live selection", async () => {
    const user = userEvent.setup();
    const task = { id: "rent", title: "**Rent**", type: "RECURRING" as const, beginDate: "2020-01-01",
      recurrence: { frequency: "MONTHLY" as const, until: "2021-01-01" }, createdAt: "", updatedAt: "" };
    const props = renderSettingsPage({ tasks: [task], getTasks: () => [task] });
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
    const props = renderSettingsPage({ tasks, getTasks: () => live });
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

  it("renders all five sections", () => {
    renderSettingsPage();

    expect(screen.getByRole("heading", { name: "Account" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Language" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Install App" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Import Tasks" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Export Tasks" })).toBeInTheDocument();
  });

  it("language toggle calls i18n.changeLanguage", () => {
    const changeLanguage = vi.spyOn(i18n, "changeLanguage").mockResolvedValue((() => "") as never);
    renderSettingsPage();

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

    expect(screen.getByText("Admin")).toBeVisible();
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
    await user.click(screen.getByRole("button", { name: "Email Broadcast" }));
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

    expect(screen.queryByRole("button", { name: "Email Broadcast" })).not.toBeInTheDocument();
  });

  it("clicking a saved account chip calls /account-switch and reloads session", async () => {
    const user = userEvent.setup();
    storageMocks.getSavedAccounts.mockReturnValue([{ username: "casey", switchToken: "tok-abc" }]);
    storageMocks.getSwitchToken.mockReturnValue("tok-abc");
    const reloadMock = vi.fn();
    vi.stubGlobal("location", { ...window.location, reload: reloadMock });
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ email: "", emailNotifications: false }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ username: "casey", role: "USER" }) });
    vi.stubGlobal("fetch", fetchMock);

    renderSettingsPage();
    await user.click(screen.getByRole("button", { name: "Switch Account" }));
    await user.click(screen.getByRole("button", { name: "casey" }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining("/account-switch"),
        expect.objectContaining({ body: JSON.stringify({ username: "casey", switchToken: "tok-abc" }) })
      );
      expect(reloadMock).toHaveBeenCalledTimes(1);
    });
  });

  it("shows session-expired error with Re-add button when switch token is rejected", async () => {
    const user = userEvent.setup();
    storageMocks.getSavedAccounts.mockReturnValue([{ username: "casey", switchToken: "expired" }]);
    storageMocks.getSwitchToken.mockReturnValue("expired");
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ email: "", emailNotifications: false }) })
      .mockResolvedValueOnce({ ok: false, json: async () => ({ error: "Switch token invalid or expired" }) });
    vi.stubGlobal("fetch", fetchMock);

    renderSettingsPage();
    await user.click(screen.getByRole("button", { name: "Switch Account" }));
    await user.click(screen.getByRole("button", { name: "casey" }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(/Session expired/);
      expect(screen.getByRole("button", { name: /Re-add/i })).toBeInTheDocument();
    });
  });

  it("inline add-account form calls /account-token and stores the switch token without logging out", async () => {
    const user = userEvent.setup();
    storageMocks.getSavedAccounts.mockReturnValue([]);
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ email: "", emailNotifications: false }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ username: "sam", switchToken: "new-tok" }) });
    vi.stubGlobal("fetch", fetchMock);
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
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ email: "", emailNotifications: false }) })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          username: "sam",
          switchToken: "tok-sam",
          newConnections: [{ username: "carol", switchToken: "tok-carol" }],
        }),
      });
    vi.stubGlobal("fetch", fetchMock);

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
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ email: "", emailNotifications: false }) })
      .mockResolvedValueOnce({ ok: false, json: async () => ({ error: "Invalid credentials" }) });
    vi.stubGlobal("fetch", fetchMock);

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
