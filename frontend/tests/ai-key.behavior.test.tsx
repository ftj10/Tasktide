import { MemoryRouter } from "react-router-dom";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AiKeyCard } from "../src/components/AiKeyCard";
import { SettingsPage } from "../src/pages/SettingsPage";
import { addSavedAccount, clearAuth, passwordChanged, pauseTaskSync, setAuth } from "../src/app/storage";
import i18n from "../src/i18n";
import { renderWithProviders } from "./test-utils";

const owner = "小Tom";
const parts = ["test-start", "test-middle", "test-end"];
const key = ["sk", "ant", ...parts, "1234"].join("-");
const path = "/api/user/ai-key";
const stored = { company: "claude", revision: "first", last4: "1234", savedAt: "2026-12-28T12:00:00Z", usable: true };
const reply = (data: unknown, status = 200) => ({ status, ok: status === 200, json: async () => data });
const empty = reply({ available: true, key: null });
const request = vi.fn();
const button = (name: string) => screen.getByRole("button", { name });
const click = (name: string) => fireEvent.click(button(name));
const field = () => screen.getByLabelText("Claude API key");
const enter = () => fireEvent.change(field(), { target: { value: key } });
function privateStorage() {
  for (const part of [...parts, stored.last4]) {
    expect(JSON.stringify([localStorage, sessionStorage])).not.toContain(part);
  }
}

beforeEach(async () => {
  localStorage.clear();
  sessionStorage.clear();
  setAuth(owner);
  await i18n.changeLanguage("en");
  request.mockReset().mockResolvedValue(empty);
  vi.stubGlobal("fetch", (url: string, init: RequestInit) => url.startsWith(path) ? request(url, init) : Promise.resolve(reply({})));
});
afterEach(() => { vi.unstubAllGlobals(); clearAuth(); });

it("Settings loads the owner’s masked entry after Notifications without persisting it", async () => {
  addSavedAccount(owner.toLowerCase(), "link");
  const view = renderWithProviders(<SettingsPage tasks={[]} setTasks={vi.fn()} getTasks={() => []} ensureTasksLoaded={async () => true}
    onImportSuccess={vi.fn()} showToast={vi.fn()} installPrompt={null} onInstallPromptConsumed={vi.fn()}
    onLogout={vi.fn()} avatarUrl={null} onAvatarChange={vi.fn()}/>);
  const title = await screen.findByText("Your AI key");
  expect(document.getElementById("notifications")?.compareDocumentPosition(title)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  expect(request).toHaveBeenCalledWith(path, expect.objectContaining({ credentials: "include", method: "GET",
    headers: expect.objectContaining({ "x-tasktide-account": encodeURIComponent(owner) }) }));
  expect(screen.queryByText(/Your linked accounts/)).toBeNull();
  expect(screen.getByText(/With your own Claude API key/)).toBeVisible();
  expect(screen.getByText(/A Claude plan is not an API key/)).toBeVisible();
  const link = screen.getByRole("link", { name: "Create a key at Anthropic" });
  expect(link).toHaveAttribute("href", "https://platform.claude.com/keys/api-keys");
  expect(link).toHaveAttribute("rel", "noopener noreferrer");
  expect(link).toHaveAttribute("target", "_blank");
  for (const [name, value] of Object.entries({ type: "password", autocomplete: "off", spellcheck: "false", autocapitalize: "off" })) {
    expect(field()).toHaveAttribute(name, value);
  }
  enter();
  privateStorage();
  view.unmount();
});

it("has both languages for every prompt, label and result", () => {
  for (const name of ["title", "intro", "hint", "create", "linked", "field", "checking", "stored", "test", "replace",
    "saved", "works", "deleted", "ask", "askDetails", "open", "keep", "no_credit", "wrong_key", "workspace", "no_model",
    "format", "admin", "enter_again", "often", "running", "changed", "failed", "deleteError"]) {
    expect(i18n.getResource("en", "translation", "aiKey." + name)).toMatch(/[A-Za-z]/);
    expect(i18n.getResource("zh", "translation", "aiKey." + name)).toMatch(/[\u4e00-\u9fff]/);
  }
});


function deferred() {
  let resolve!: (value: ReturnType<typeof reply>) => void;
  const promise = new Promise<ReturnType<typeof reply>>(done => { resolve = done; });
  return { promise, resolve };
}

const show = () => render(<AiKeyCard key={owner} owner={owner}/>, { wrapper: MemoryRouter });
const loaded = reply({ available: true, key: stored });
const status = () => screen.getByRole("status");

it.each([reply({}, 404), reply({}, 503), reply({ available: false }), reply({ available: true, key: {} }), reply(null), null])("silently hides for GET failure %j", async response => {
  if (response) request.mockResolvedValue(response);
  else request.mockRejectedValue(new Error("offline"));
  await act(async () => { show(); });
  expect(request).toHaveBeenCalledOnce();
  expect(document.body.textContent).toBe("");
});

it("saves, tests and replaces without redisplaying or persisting a key", async () => {
  addSavedAccount("other", "link");
  const view = show();
  expect(await screen.findByText(/Your linked accounts/)).toBeVisible();
  expect(button("Save")).toHaveClass("MuiButton-contained");
  enter();
  const pending = deferred();
  request.mockReturnValueOnce(pending.promise);
  click("Save");
  expect(button("Checking…")).toBeDisabled();
  expect(field()).toBeDisabled();
  expect(request.mock.lastCall?.[1]).toMatchObject({ credentials: "include", method: "PUT" });
  expect(JSON.parse(request.mock.lastCall?.[1].body)).toEqual({ key, revision: null });
  await act(async () => pending.resolve(reply({ key: stored, reason: "no_credit" })));
  expect(status()).toHaveTextContent("Key saved. Your key is right");
  expect(screen.getByText(/key ending in 1234 · saved on Dec 28, 2026/)).toBeVisible();
  expect(screen.queryByLabelText("Claude API key")).toBeNull();
  expect(screen.queryByText(/A Claude plan is not an API key/)).toBeNull();
  expect(screen.queryByRole("link", { name: "Create a key at Anthropic" })).toBeNull();
  for (const label of ["Test", "Replace", "Delete"]) expect(button(label)).toHaveClass("MuiButton-outlined");
  privateStorage();
  request.mockResolvedValueOnce(reply({ reason: null }));
  click("Test");
  await waitFor(() => expect(status()).toHaveTextContent("Works"));
  expect(request.mock.lastCall?.[0]).toBe(path + "/test");
  expect(request.mock.lastCall?.[1].method).toBe("POST");
  expect(JSON.parse(request.mock.lastCall?.[1].body)).toEqual({ revision: "first" });
  click("Replace");
  expect(field()).toHaveValue("");
  expect(screen.getByText(/A Claude plan is not an API key/)).toBeVisible();
  expect(screen.getByRole("link", { name: "Create a key at Anthropic" })).toBeVisible();
  expect(button("Cancel")).toHaveClass("MuiButton-outlined");
  enter();
  click("Cancel");
  expect(screen.queryByText(/A Claude plan is not an API key/)).toBeNull();
  expect(screen.queryByRole("link", { name: "Create a key at Anthropic" })).toBeNull();
  click("Replace");
  expect(field()).toHaveValue("");
  enter();
  request.mockResolvedValueOnce(reply({ key: { ...stored, revision: "second" }, reason: null }));
  click("Save");
  await waitFor(() => expect(status().textContent).toBe("Key saved."));
  expect(JSON.parse(request.mock.lastCall?.[1].body)).toEqual({ key, revision: "first" });
  click("Replace");
  expect(field()).toHaveValue("");
  enter();
  view.unmount();
  show();
  expect(await screen.findByLabelText("Claude API key")).toHaveValue("");
  privateStorage();
  for (const [, init] of request.mock.calls) {
    expect(init.credentials).toBe("include");
    expect(init.headers["x-tasktide-account"]).toBe(encodeURIComponent(owner));
  }
});

it("saves with Enter in the key field and ignores Enter while saving", async () => {
  const user = userEvent.setup();
  show();
  const input = await screen.findByLabelText("Claude API key");
  enter();
  const pending = deferred();
  request.mockReturnValueOnce(pending.promise);
  await user.click(input);
  await user.keyboard("{Enter}");
  expect(request.mock.lastCall?.[1].method).toBe("PUT");
  expect(JSON.parse(request.mock.lastCall?.[1].body)).toEqual({ key, revision: null });
  expect(input).toBeDisabled();
  await user.keyboard("{Enter}");
  expect(request).toHaveBeenCalledTimes(2);
  await act(async () => pending.resolve(reply({ key: stored, reason: null })));
  expect(status()).toHaveTextContent("Key saved.");
});

it.each(["en", "zh"])("reports every failed check in %s while keeping the field editable", async language => {
  await i18n.changeLanguage(language);
  show();
  const input = await screen.findByLabelText(i18n.t("aiKey.field"));
  fireEvent.change(input, { target: { value: key } });
  for (const reason of ["wrong_key", "workspace", "no_model", "format", "admin", "enter_again", "often", "running", "busy", "no_answer", key]) {
    request.mockResolvedValueOnce(reply({ reason }, 422));
    await act(async () => click(i18n.t("common.save")));
    const message = ["busy", "no_answer", key].includes(reason) ? "failed" : reason;
    expect(status().textContent).toBe(i18n.t("aiKey." + message));
    expect(input).toHaveValue(key);
    expect(input).toBeEnabled();
  }
  privateStorage();
});

it("shows the reason a stored key needs replacing in Chinese", async () => {
  await i18n.changeLanguage("zh");
  request.mockResolvedValueOnce(reply({ available: true, key: { ...stored, usable: false } }));
  show();
  expect(await screen.findByText(/Claude · 密钥末四位 1234 · 保存于 2026年12月28日/)).toBeVisible();
  expect(status()).toHaveTextContent("已保存的密钥无法再打开。请重新输入。");
  expect(button("更换")).toBeEnabled();
  expect(button("删除")).toBeEnabled();
});

it.each(["en", "zh"])("confirms deletion with Keep focused and handles failure and success in %s", async language => {
  await i18n.changeLanguage(language);
  request.mockResolvedValueOnce(loaded);
  show();
  const remove = i18n.t("common.delete");
  const keep = i18n.t("aiKey.keep");
  await screen.findByRole("button", { name: remove });
  click(remove);
  const dialog = screen.getByRole("dialog", { name: i18n.t("aiKey.ask") });
  expect(dialog).toHaveTextContent(i18n.t("aiKey.askDetails"));
  expect(within(dialog).getByRole("button", { name: remove })).toHaveClass("MuiButton-outlined");
  expect(button(keep)).toHaveFocus();
  const link = within(dialog).getByRole("link", { name: i18n.t("aiKey.open") });
  expect(link).toHaveAttribute("href", "https://platform.claude.com/keys/api-keys");
  expect(link).toHaveAttribute("target", "_blank");
  expect(link).toHaveAttribute("rel", "noopener noreferrer");
  click(keep);
  expect(request).toHaveBeenCalledOnce();
  for (const ok of [false, true]) {
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    click(remove);
    request.mockResolvedValueOnce(ok ? reply({ key: null }) : reply({}, 503));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: remove }));
    await waitFor(() => expect(status().textContent).toBe(i18n.t(ok ? "aiKey.deleted" : "aiKey.deleteError")));
    expect(request.mock.lastCall?.[1].method).toBe("DELETE");
    expect(JSON.parse(request.mock.lastCall?.[1].body)).toEqual({ revision: "first" });
  }
  expect(screen.getByLabelText(i18n.t("aiKey.field"))).toHaveValue("");
});

it("reloads a conflict, keeps the failed draft, and retries with the revision just shown", async () => {
  show();
  await screen.findByText("Your AI key");
  enter();
  const pending = deferred();
  request.mockResolvedValueOnce(reply({ reason: "changed" }, 409)).mockReturnValueOnce(pending.promise);
  await act(async () => click("Save"));
  expect(status()).toHaveTextContent("Your key or account has changed");
  expect(request.mock.lastCall?.[1].method).toBe("GET");
  expect(screen.getAllByRole("button").every(b => b.hasAttribute("disabled"))).toBe(true);
  await act(async () => pending.resolve(loaded));
  expect(screen.getByText(/key ending in 1234/)).toBeVisible();
  expect(field()).toHaveValue(key);
  request.mockRejectedValueOnce(new Error("offline"));
  await act(async () => click("Save"));
  expect(JSON.parse(request.mock.lastCall?.[1].body)).toEqual({ revision: "first", key });
  expect(status()).toHaveTextContent("Could not check it");
  expect(field()).toHaveValue(key);
});

it.each(["offline", "different account"])("keeps the stored key and draft when a conflict reload fails (%s)", async failure => {
  request.mockResolvedValueOnce(loaded);
  show();
  fireEvent.click(await screen.findByRole("button", { name: "Replace" }));
  enter();
  request.mockResolvedValueOnce(reply({ reason: "changed" }, 409));
  if (failure === "offline") request.mockRejectedValueOnce(new Error("offline"));
  else request.mockResolvedValueOnce(reply({ reason: "changed" }, 409));
  await act(async () => click("Save"));
  expect(request.mock.lastCall?.[1].method).toBe("GET");
  expect(status()).toHaveTextContent(i18n.t("aiKey.changed"));
  expect(screen.getByText(/key ending in 1234/)).toBeVisible();
  expect(field()).toHaveValue(key);
  expect(button("Save")).toBeEnabled();
});

it("discards old account requests and input and ignores late answers after a password change", async () => {
  const view = show();
  await screen.findByText("Your AI key");
  enter();
  const first = deferred();
  request.mockReturnValueOnce(first.promise);
  click("Save");
  setAuth("other");
  view.rerender(<AiKeyCard key="other" owner="other"/>);
  expect(await screen.findByLabelText("Claude API key")).toHaveValue("");
  await act(async () => first.resolve(reply({ key: stored, reason: null })));
  expect(screen.queryByRole("status")).toBeNull();
  enter();
  const second = deferred();
  request.mockReturnValueOnce(second.promise);
  click("Save");
  passwordChanged("other");
  await act(async () => second.resolve(reply({ key: stored, reason: null })));
  expect(screen.queryByRole("status")).toBeNull();
  view.rerender(<AiKeyCard key="other" owner="other"/>);
  await waitFor(() => expect(button("Save")).toBeEnabled());
  expect(field()).toHaveValue("");
  privateStorage();
});

it("disables all actions when the owner cannot send", async () => {
  request.mockResolvedValue(loaded);
  const view = show();
  await screen.findByText("Test");
  pauseTaskSync();
  view.rerender(<AiKeyCard key={owner} owner={owner}/>);
  for (const label of ["Test", "Replace", "Delete"]) expect(button(label)).toBeDisabled();
  expect(request).toHaveBeenCalledOnce();
});

it.each(["en", "zh"])("announces a saved key, credit warning, test result and refreshed revision in %s", async language => {
  await i18n.changeLanguage(language);
  show();
  const input = await screen.findByLabelText(i18n.t("aiKey.field"));
  fireEvent.change(input, { target: { value: key } });
  request.mockResolvedValueOnce(reply({ key: stored, reason: "no_credit" }));
  await act(async () => click(i18n.t("common.save")));
  expect(status().textContent).toBe(i18n.t("aiKey.saved") + " " + i18n.t("aiKey.no_credit"));
  request.mockResolvedValueOnce(reply({ reason: null }));
  await act(async () => click(i18n.t("aiKey.test")));
  expect(status().textContent).toBe(i18n.t("aiKey.works"));
  request.mockResolvedValueOnce(reply({ reason: "changed" }, 409)).mockResolvedValueOnce(empty);
  await act(async () => click(i18n.t("aiKey.test")));
  expect(status().textContent).toBe(i18n.t("aiKey.changed"));
  expect(screen.getByLabelText(i18n.t("aiKey.field"))).toHaveValue("");
});

it("ignores late state loads and blocks writes from an outdated session", async () => {
  const pending = deferred();
  request.mockReturnValueOnce(pending.promise);
  const view = show();
  passwordChanged(owner);
  await act(async () => pending.resolve(loaded));
  expect(document.body.textContent).toBe("");
  view.rerender(<AiKeyCard key={owner} owner={owner}/>);
  await screen.findByText("Save");
  enter();
  passwordChanged(owner);
  click("Save");
  expect(request).toHaveBeenCalledTimes(2);
});

it("scrolls to the linked key card only once it is visible", async () => {
  const scroll = vi.fn();
  const original = HTMLElement.prototype.scrollIntoView;
  HTMLElement.prototype.scrollIntoView = scroll;
  try {
    renderWithProviders(<AiKeyCard owner={owner}/>, "/settings#ai-key");
    expect(scroll).not.toHaveBeenCalled();
    await screen.findByText("Your AI key");
    expect(scroll.mock.contexts).toEqual([document.getElementById("ai-key")]);
    expect(scroll).toHaveBeenCalledWith({ block: "center" });
  } finally {
    HTMLElement.prototype.scrollIntoView = original;
  }
});
