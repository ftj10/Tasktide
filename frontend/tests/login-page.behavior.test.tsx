// INPUT: login page UI with i18n state
// OUTPUT: behavior coverage for pre-login localization
// EFFECT: Verifies users can switch the authentication screen between English and Chinese before signing in
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ThemeProvider } from "@mui/material";
import { lookThemes } from "../src/app/theme";
import { ResetPasswordPage } from "../src/pages/ResetPasswordPage";
import { saveSwitchedProfile } from "../src/app/storage";
import i18n from "../src/i18n";
import { LookProvider } from "../src/components/LookProvider";
import { LoginPage } from "../src/pages/LoginPage";
import { renderWithProviders } from "./test-utils";

const storageMocks = vi.hoisted(() => ({
  setAuth: vi.fn(),
}));

vi.mock("../src/app/storage", async () => {
  const actual = await vi.importActual<typeof import("../src/app/storage")>("../src/app/storage");
  return {
    ...actual,
    setAuth: storageMocks.setAuth,
  };
});

describe("LoginPage behavior", () => {
  beforeEach(async () => {
    localStorage.removeItem("tasktide_signing_out");
    storageMocks.setAuth.mockReset();
    vi.unstubAllGlobals();
    await i18n.changeLanguage("en");
  });

  function expectFrame(title: string) {
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("TaskTide");
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent(title);
    expect(screen.getByRole("banner").querySelector(".plan-boat")).toBeInTheDocument();
  }

  function startLogout(register = false) {
    const key = "tasktide_signing_out";
    localStorage.setItem(key, JSON.stringify({ time: Date.now(), id: "other" }));
    const finish = () => {
      localStorage.removeItem(key);
      fireEvent(window, new StorageEvent("storage", { key }));
    };
    const request = vi.fn<(url: string) => Promise<Response>>(async () => Response.json({ username: "tom", role: "USER" }));
    vi.stubGlobal("fetch", request);
    const success = vi.fn();
    renderWithProviders(<LoginPage onLoginSuccess={success} />);
    const toggle = screen.getByRole("button", { name: "New here? Create an account" });
    if (register) fireEvent.click(toggle);
    const name = screen.getByRole("textbox");
    fireEvent.change(name, { target: { value: "tom" } });
    fireEvent.change(screen.getByLabelText(/Password/, { selector: "input" }), { target: { value: "password" } });
    const submit = () => fireEvent.submit(name.closest("form")!);
    return { finish, request, success, toggle, submit };
  }

  it("waits for sign-out and ignores another submit and mode switch before one login", async () => {
    const { finish, request, success, toggle, submit } = startLogout();
    submit();
    expect(screen.getByRole("button", { name: "Please wait..." })).toBeDisabled();
    fireEvent.click(toggle);
    expectFrame("Welcome back");
    submit();
    expect(request.mock.calls.map(([url]) => url)).toEqual([]);
    await act(async () => { finish(); });
    expect(request.mock.calls.map(([url]) => url)).toEqual(["/api/login"]);
    expect(request).toHaveBeenLastCalledWith("/api/login", expect.objectContaining({ method: "POST", credentials: "include" }));
    expect(success).toHaveBeenCalledTimes(1);
  });

  it("returns from forgot password while sign-in waits for sign-out", async () => {
    const { finish, request, submit } = startLogout();
    submit();
    fireEvent.click(screen.getByRole("button", { name: "Forgot password?" }));
    expectFrame("Forgot password?");
    fireEvent.click(screen.getByRole("button", { name: i18n.t("login.actions.switchToLogin") }));
    expectFrame("Welcome back");
    expect(request.mock.calls.map(([url]) => url)).toEqual([]);
    await act(async () => { finish(); });
    expect(request.mock.calls.map(([url]) => url)).toEqual(["/api/login"]);
  });

  it("waits ten seconds only once for a stalled sign-out", async () => {
    vi.useFakeTimers();
    try {
      const { request, submit, success } = startLogout();
      submit();
      await act(async () => { await vi.advanceTimersByTimeAsync(9999); });
      expect(request).not.toHaveBeenCalled();
      await act(async () => { await vi.advanceTimersByTimeAsync(1); });
      expect(success).toHaveBeenCalledTimes(1);
      await act(async () => { submit(); });
      expect(request.mock.calls.map(([url]) => url)).toEqual(["/api/login", "/api/login"]);
      expect(success).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("waits ten seconds from the last stamp writing and leaves it alone", async () => {
    vi.useFakeTimers();
    try {
      const { request, submit } = startLogout();
      submit();
      await act(async () => { await vi.advanceTimersByTimeAsync(3000); });
      const key = "tasktide_signing_out";
      const next = JSON.stringify({ time: Date.now(), id: "other" });
      localStorage.setItem(key, next);
      fireEvent(window, new StorageEvent("storage", { key, newValue: next }));
      await act(async () => { await vi.advanceTimersByTimeAsync(9999); });
      expect(request).not.toHaveBeenCalled();
      await act(async () => { await vi.advanceTimersByTimeAsync(1); });
      expect(request).toHaveBeenCalledOnce();
      expect(localStorage.getItem(key)).toBe(next);
    } finally {
      vi.useRealTimers();
    }
  });

  it.each(["missing", "old"])("posts login synchronously with a %s stamp", async state => {
    const { request, submit } = startLogout();
    const key = "tasktide_signing_out";
    if (state === "missing") localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify({ time: Date.now() - 10001, id: "other" }));
    const before = localStorage.getItem(key);
    await act(async () => {
      submit();
      expect(request.mock.calls.map(([url]) => url)).toEqual(["/api/login"]);
    });
    expect(localStorage.getItem(key)).toBe(before);
  });

  it("registers immediately during sign-out", async () => {
    const { request, finish, submit } = startLogout(true);
    await act(async () => { submit(); });
    expect(request.mock.calls.map(([url]) => url)).toEqual(["/api/register"]);
    finish();
  });

  it("keeps the full login picture when this device uses Clean on Plan", () => {
    localStorage.setItem("tasktide_plan_view_v1", "clean");
    try {
      renderWithProviders(<LookProvider><LoginPage onLoginSuccess={vi.fn()} /></LookProvider>);
      expectFrame("Welcome back");
      expect(screen.getByText("Your day and your big plans in one calm place.")).toBeVisible();
      expect(screen.getByRole("banner").querySelector(".plan-flag")).toBeNull();
    } finally {
      localStorage.removeItem("tasktide_plan_view_v1");
    }
  });

  it.each(["day", "night"] as const)("shows the %s sea without any progress", look => {
    const theme = lookThemes[look];
    renderWithProviders(<ThemeProvider theme={theme}><LoginPage onLoginSuccess={vi.fn()} /></ThemeProvider>);
    expectFrame("Welcome back");
    const sea = screen.getByRole("banner");
    expect(screen.getByText("Your day and your big plans in one calm place.")).toBeVisible();
    expect(sea.querySelector(".plan-lamp") !== null).toBe(look === "night");
    expect(sea.querySelector("[data-lit], .plan-flag")).toBeNull();
    expect(sea.querySelector<HTMLElement>(".plan-water")!.style.transform).toBe("");
    const boat = sea.querySelector(".plan-boat")!;
    const moves = (rule: CSSRule) => rule instanceof CSSStyleRule && rule.style.getPropertyValue("animation") && boat.matches(rule.selectorText);
    const rules = [...document.styleSheets].flatMap(sheet => [...sheet.cssRules]);
    expect(rules.some(moves)).toBe(false);
    expect(rules.filter((rule): rule is CSSMediaRule => rule instanceof CSSMediaRule && [...rule.cssRules].some(moves))
      .map(rule => rule.conditionText)).toEqual(["(prefers-reduced-motion: no-preference)"]);
  });

  it.each(["en", "zh"])("keeps register and recovery in the same frame in %s", async language => {
    await i18n.changeLanguage(language);
    const fetchMock = vi.fn().mockResolvedValue(Response.json({}, { status: 503 }));
    vi.stubGlobal("fetch", fetchMock);
    renderWithProviders(<LoginPage onLoginSuccess={vi.fn()} />);
    expectFrame(i18n.t("login.title.login"));
    const button = (key: string) => screen.getByRole("button", { name: i18n.t(key) });
    fireEvent.click(button("login.actions.switchToRegister"));
    expectFrame(i18n.t("login.title.register"));
    fireEvent.click(button("login.actions.switchToLogin"));
    fireEvent.click(button("login.forgot.link"));
    expectFrame(i18n.t("login.forgot.link"));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "test@example.com" } });
    fireEvent.click(button("login.forgot.send"));
    expect(await screen.findByText(i18n.t("login.forgot.emailNotConfigured"))).toBeVisible();
    expect(fetchMock).toHaveBeenCalledWith("/api/auth/forgot-password", expect.objectContaining({
      method: "POST", credentials: "include", body: JSON.stringify({ email: "test@example.com" }),
    }));
    fireEvent.click(button("login.actions.switchToLogin"));
    expectFrame(i18n.t("login.title.login"));
  });

  it.each(["en", "zh"])("validates and submits a new password in %s", async language => {
    await i18n.changeLanguage(language);
    const fetchMock = vi.fn().mockResolvedValue(Response.json({}));
    vi.stubGlobal("fetch", fetchMock);
    const url = location.href;
    history.replaceState(null, "", "/reset-password?email=test%40example.com&token=example");
    try {
      const { container } = renderWithProviders(<ResetPasswordPage />);
      expectFrame(i18n.t("resetPassword.title"));
      const fields = container.querySelectorAll("input");
      fireEvent.change(fields[0], { target: { value: "new test password" } });
      fireEvent.change(fields[1], { target: { value: "different" } });
      const submit = screen.getByRole("button", { name: i18n.t("resetPassword.submit") });
      fireEvent.click(submit);
      expect(screen.getByText(i18n.t("resetPassword.mismatch"))).toBeVisible();
      expect(fetchMock).not.toHaveBeenCalled();
      fireEvent.change(fields[1], { target: { value: "new test password" } });
      fireEvent.click(submit);
      expect(await screen.findByText(i18n.t("resetPassword.success"))).toBeVisible();
      expect(fetchMock).toHaveBeenCalledWith("/api/auth/reset-password", expect.objectContaining({
        method: "POST", credentials: "include",
        body: JSON.stringify({ email: "test@example.com", token: "example", newPassword: "new test password" }),
      }));
      expect(screen.getByRole("link", { name: i18n.t("resetPassword.loginLink") })).toHaveAttribute("href", "/");
    } finally {
      history.replaceState(null, "", url);
    }
  });

  it("hides only the picture when the keyboard shrinks the viewport", () => {
    const viewport = Object.assign(new EventTarget(), { height: innerHeight - 300, scale: 1 });
    vi.stubGlobal("visualViewport", viewport);
    renderWithProviders(<LoginPage onLoginSuccess={vi.fn()} />);
    const picture = screen.getByRole("banner");
    expect(picture).toBeVisible();
    const field = screen.getByLabelText(/Username/);
    act(() => field.focus());
    expect(picture).not.toBeVisible();
    expect(field).toHaveFocus();
    viewport.height = innerHeight - 20;
    act(() => { viewport.dispatchEvent(new Event("resize")); });
    expect(picture).toBeVisible();
    expect(field).toHaveFocus();
  });

  it("keeps the picture while the page is zoomed with two fingers", () => {
    const viewport = Object.assign(new EventTarget(), { height: innerHeight, scale: 1 });
    vi.stubGlobal("visualViewport", viewport);
    renderWithProviders(<LoginPage onLoginSuccess={vi.fn()} />);
    const picture = screen.getByRole("banner");
    act(() => screen.getByLabelText(/Username/).focus());
    Object.assign(viewport, { height: innerHeight / 1.5, scale: 1.5 });
    act(() => { viewport.dispatchEvent(new Event("resize")); });
    expect(picture).toBeVisible();
    viewport.height = (innerHeight - 300) / 1.5;
    act(() => { viewport.dispatchEvent(new Event("resize")); });
    expect(picture).not.toBeVisible();
  });

  it("moves the focus to the email field for a forgotten password", async () => {
    const user = userEvent.setup();
    renderWithProviders(<LoginPage onLoginSuccess={vi.fn()} />);
    screen.getByRole("button", { name: "Forgot password?" }).focus();
    await user.keyboard("{Enter}");
    expect(screen.getByLabelText(/Email/)).toHaveFocus();
  });

  it("focuses an empty field by its label", async () => {
    const user = userEvent.setup();
    renderWithProviders(<LoginPage onLoginSuccess={vi.fn()} />);
    await user.click(screen.getByText("Username"));
    expect(screen.getByLabelText(/Username/)).toHaveFocus();
  });

  it("works without visualViewport", () => {
    vi.stubGlobal("visualViewport", undefined);
    renderWithProviders(<LoginPage onLoginSuccess={vi.fn()} />);
    act(() => screen.getByLabelText(/Username/).focus());
    expect(screen.getByRole("banner")).toBeVisible();
    expect(screen.getByRole("button", { name: "Log in" })).toBeVisible();
  });

  it("switches the login screen copy to Chinese from the language button", async () => {
    const user = userEvent.setup();

    renderWithProviders(<LoginPage onLoginSuccess={vi.fn()} />);

    expect(screen.getByRole("heading", { level: 2, name: "Welcome back" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Show password" }));
    await user.click(screen.getByRole("button", { name: "Hide password" }));
    expect(screen.getByRole("button", { name: "中文" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "中文" }));

    expect(await screen.findByRole("heading", { name: "欢迎回来" })).toBeInTheDocument();
    expect(screen.getByText("用户名")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "登录" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "English" })).toBeInTheDocument();
  });

  it("keeps the language switch active when moving to registration mode", async () => {
    const user = userEvent.setup();

    renderWithProviders(<LoginPage onLoginSuccess={vi.fn()} />);

    await user.click(screen.getByRole("button", { name: "中文" }));
    await user.click(await screen.findByRole("button", { name: "第一次来？创建账号" }));

    expect(screen.getByRole("heading", { name: "创建账号" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "注册" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "已有账号？去登录" })).toBeInTheDocument();
  });

  it.each(["en", "zh"])("keeps the username and clears a rejected password in %s", async language => {
    await i18n.changeLanguage(language);
    const fetchMock = vi.fn().mockResolvedValue(Response.json({ error: "Invalid credentials" }, { status: 401 }));
    vi.stubGlobal("fetch", fetchMock);
    renderWithProviders(<LoginPage onLoginSuccess={vi.fn()} />);
    const user = screen.getByRole("textbox");
    const password = screen.getByLabelText(new RegExp(i18n.t("login.fields.password")), { selector: "input" });
    fireEvent.change(user, { target: { value: "tom" } });
    fireEvent.change(password, { target: { value: "incorrect" } });
    fireEvent.click(screen.getByRole("button", { name: i18n.t("login.actions.login") }));
    expect(await screen.findByRole("alert")).toHaveTextContent(i18n.t("login.errors.invalidCredentials"));
    expect(user).toHaveValue("tom");
    expect(password).toHaveValue("");
    expect(storageMocks.setAuth).not.toHaveBeenCalled();
  });

  it("ignores a login response that arrives after a switch", async () => {
    const user = userEvent.setup();
    let finish!: (response: Response) => void;
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(resolve => { finish = resolve; })));
    const success = vi.fn();
    renderWithProviders(<LoginPage onLoginSuccess={success} />);
    await user.type(screen.getByLabelText(/Username/i), "tom");
    await user.type(screen.getByLabelText(/Password/i, { selector: "input" }), "secret");
    await user.click(screen.getByRole("button", { name: "Log in" }));
    saveSwitchedProfile("sam");
    await act(async () => finish(Response.json({ username: "tom", role: "USER" })));
    expect(storageMocks.setAuth).not.toHaveBeenCalled();
    expect(success).not.toHaveBeenCalled();
  });

  it("stores the returned role when login succeeds", async () => {
    const user = userEvent.setup();
    const onLoginSuccess = vi.fn();
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ username: "tom", role: "ADMIN" }),
    });

    vi.stubGlobal("fetch", fetchMock);

    renderWithProviders(<LoginPage onLoginSuccess={onLoginSuccess} />);

    await user.type(screen.getByLabelText(/Username/i), "tom");
    await user.type(screen.getByLabelText(/Password/i, { selector: "input" }), "secret");
    await user.click(screen.getByRole("button", { name: "Log in" }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith("/api/login", expect.objectContaining({
        method: "POST",
        credentials: "include",
      }));
      expect(storageMocks.setAuth).toHaveBeenCalledWith("tom", "ADMIN");
      expect(onLoginSuccess).toHaveBeenCalledTimes(1);
    });
  });

  it("trims the username before submitting auth requests", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      json: async () => ({ error: "Password must be at least 8 characters" }),
    });

    vi.stubGlobal("fetch", fetchMock);

    renderWithProviders(<LoginPage onLoginSuccess={vi.fn()} />);

    await user.click(screen.getByRole("button", { name: "New here? Create an account" }));
    await user.type(screen.getByLabelText(/Username/i), " FTJ ");
    await user.type(screen.getByLabelText(/Password/i, { selector: "input" }), "123");
    await user.click(screen.getByRole("button", { name: "Register" }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith("/api/register", expect.objectContaining({
        body: JSON.stringify({ username: "FTJ", password: "123" }),
      }));
      expect(screen.getByText("Password must be at least 8 characters")).toBeInTheDocument();
    });
  });
});
