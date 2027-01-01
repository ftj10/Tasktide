import { fireEvent, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { clearAuth, setAuth, updateTask } from "../src/app/storage";
import { newOneTimeTask } from "../src/app/tasks";
import { MissingEdit } from "../src/components/MissingEdit";
import { renderWithProviders } from "./test-utils";
import i18n from "../src/i18n";

const task = { ...newOneTimeTask("2026-12-10", "Bike"), description: "Bring receipt" };
const reload = vi.fn();
const show = () => renderWithProviders(<MissingEdit owner="tom" reload={reload}/>);

beforeEach(async () => {
  clearAuth();
  localStorage.clear();
  setAuth("tom");
  await i18n.changeLanguage("en");
  vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(Response.json({ error: "Task not found" }, { status: 404 })));
  await updateTask(task);
});

it("keeps an unsynced edit through dismissal and reload, isolated by account", async () => {
  const first = show();
  expect(await screen.findByText("Bring receipt")).toBeVisible();
  fireEvent.click(screen.getByText("Later"));
  first.unmount();
  setAuth("sam");
  const other = renderWithProviders(<MissingEdit owner="sam" reload={reload}/>);
  expect(screen.queryByText("Bring receipt")).toBeNull();
  other.unmount();
  setAuth("tom");
  const again = show();
  fireEvent.click(await screen.findByText("Discard"));
  fireEvent.click(screen.getByText("Cancel"));
  expect(screen.getByText("Bring receipt")).toBeVisible();
  fireEvent.click(screen.getByText("Discard"));
  fireEvent.click(screen.getByRole("button", { name: "Discard edit" }));
  again.unmount();
  show();
  expect(screen.queryByText("Bring receipt")).toBeNull();
  expect(fetch).toHaveBeenCalledTimes(1);
});

it("keeps a failed copy and retries with the same new id", async () => {
  vi.mocked(fetch).mockRejectedValueOnce(new TypeError()).mockImplementationOnce(async (_, init) => Response.json({ id: JSON.parse(String(init?.body)).id }));
  show();
  fireEvent.click(await screen.findByText("Save as new task"));
  await screen.findByRole("alert");
  fireEvent.click(screen.getByText("Save as new task"));
  await waitFor(() => expect(reload).toHaveBeenCalled());
  const sent = vi.mocked(fetch).mock.calls.slice(1).map(([, init]) => JSON.parse(String(init?.body)));
  expect(sent[0]).toMatchObject({ title: task.title, description: task.description });
  expect(sent[0].id).not.toBe(task.id);
  expect(sent[1].id).toBe(sent[0].id);
});

it("never loses the draft on an unreadable success response", async () => {
  vi.mocked(fetch).mockResolvedValueOnce(new Response("<html/>"));
  show();
  fireEvent.click(await screen.findByText("Save as new task"));
  expect(await screen.findByRole("alert")).toBeVisible();
  expect(screen.getByText("Bring receipt")).toBeVisible();
});

it("cancels discard confirmation when another tab resolves that edit", async () => {
  vi.mocked(fetch).mockResolvedValueOnce(Response.json({ error: "Task not found" }, { status: 404 }));
  await updateTask({ ...task, id: "second", title: "Next" });
  show();
  fireEvent.click(await screen.findByText("Discard"));
  const key = "tasktide_missing_edits_v1:tom";
  localStorage.setItem(key, JSON.stringify(JSON.parse(localStorage.getItem(key)!).slice(1)));
  fireEvent(window, new StorageEvent("storage", { key }));
  expect(await screen.findByText("Next")).toBeVisible();
  expect(screen.queryByText("Discard edit")).toBeNull();
});
