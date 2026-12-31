import { afterEach, beforeEach, expect, it, vi } from "vitest";

type Store = typeof import("../src/app/storage");
let clearAuth: Store["clearAuth"], loadCachedReminders: Store["loadCachedReminders"], loadReminders: Store["loadReminders"],
  pauseTaskSync: Store["pauseTaskSync"], resumeTaskSync: Store["resumeTaskSync"], saveReminder: Store["saveReminder"],
  setAuth: Store["setAuth"], takeLostReminders: Store["takeLostReminders"];

async function restart() {
  vi.resetModules();
  ({ clearAuth, loadCachedReminders, loadReminders, pauseTaskSync, resumeTaskSync, saveReminder,
    setAuth, takeLostReminders } = await import("../src/app/storage"));
}

const first = { id: "r", title: "Pack", content: "- [ ] ID", emergency: 2, done: false,
  createdAt: "2026-01-01", updatedAt: "2026-01-01" };
const edited = { ...first, title: "Trip" };
const other = { ...first, id: "s" };
const offline = new TypeError("offline");
const request = vi.fn();
const posts = () => request.mock.calls.filter(([, init]) => init.method === "POST").map(([, init]) => JSON.parse(init.body));

beforeEach(async () => {
  localStorage.clear();
  await restart();
  setAuth("Tom");
  vi.stubGlobal("fetch", request.mockReset().mockRejectedValue(offline));
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("keeps only the last offline state through a restart and retries a lost reply", async () => {
  const ticked = { ...edited, content: "- [x] ID" };
  const done = { ...ticked, done: true };
  for (const item of [first, edited, ticked, done]) {
    const saving = saveReminder(item);
    expect(loadCachedReminders()).toEqual([item]);
    await saving;
    expect(await loadReminders()).toEqual([item]);
  }
  await restart();
  request.mockClear();
  expect(await loadReminders()).toEqual([done]);
  expect(posts()).toEqual([done]);
  request.mockResolvedValueOnce(Response.json({ message: "Created" }));
  expect(await loadReminders()).toEqual([done]);
  expect(posts()).toEqual([done, done]);
  expect(await loadReminders()).toEqual([done]);
  expect(posts()).toHaveLength(2);
});

it("keeps a pending edit above the server list until the server reports a newer version", async () => {
  await saveReminder(edited);
  request.mockRejectedValueOnce(offline).mockResolvedValueOnce(Response.json([first, other]));
  expect(await loadReminders()).toEqual([edited, other]);
  request.mockResolvedValueOnce(Response.json({ stored: false })).mockResolvedValueOnce(Response.json([first]));
  expect(await loadReminders()).toEqual([first]);
  expect(loadCachedReminders()).toEqual([first]);
  expect(takeLostReminders()).toEqual([]);
});

it("ignores broken cache and queue data", async () => {
  await saveReminder(first);
  request.mockRejectedValueOnce(offline).mockResolvedValueOnce(Response.json([other]));
  await loadReminders();
  const keys = Object.keys(localStorage).filter(key => key.endsWith(":tom") && key.includes("reminder"));
  expect(keys).toHaveLength(2);
  for (const bad of ["[", "null", "{}", "[null]", '[{"id":"r"}]']) {
    keys.forEach(key => localStorage.setItem(key, bad));
    await restart();
    expect(loadCachedReminders()).toEqual([]);
    expect(await loadReminders()).toEqual([]);
  }
});

function holdRequest() {
  let reply!: (response: Response) => void;
  request.mockReturnValueOnce(new Promise<Response>(resolve => { reply = resolve; }));
  return reply;
}

it("serializes a second edit while the first is sending and keeps only the latest", async () => {
  const reply = holdRequest();
  const saving = saveReminder(first);
  const last = { ...edited, done: true };
  const edits = [saveReminder(edited), saveReminder(last)];
  expect(posts()).toEqual([first]);
  expect(loadCachedReminders()).toEqual([last]);
  reply(Response.json({ stored: false }));
  await Promise.all([saving, ...edits]);
  expect(posts()).toEqual([first, last]);
  expect(loadCachedReminders()).toEqual([last]);
});

it("never goes back to an older version after an edit lost against another device", async () => {
  const now = { ...first, title: "Mine", updatedAt: "2026-02-01T00:00:00.000Z" };
  request.mockResolvedValueOnce(Response.json([first]));
  await loadReminders();
  request.mockResolvedValueOnce(Response.json({ stored: false }));
  await saveReminder(now);
  expect(await loadReminders()).toEqual([now]);

  const newer = { ...first, title: "Phone", updatedAt: "2026-03-01T00:00:00.000Z" };
  await saveReminder({ ...now, title: "Offline" });
  request.mockRejectedValueOnce(offline).mockResolvedValueOnce(Response.json([newer]));
  await loadReminders();
  request.mockResolvedValueOnce(Response.json({ stored: false }));
  expect(await loadReminders()).toEqual([newer]);
});

it("shows what another tab saved when the next read fails", async () => {
  request.mockResolvedValueOnce(Response.json([first, other]));
  await loadReminders();
  const tab = { loadReminders, saveReminder };
  await restart();
  request.mockResolvedValueOnce(Response.json({}));
  await saveReminder(edited);
  expect(await tab.loadReminders()).toEqual([edited, other]);
  const done = { ...other, done: true };
  request.mockResolvedValueOnce(Response.json({}));
  await tab.saveReminder(done);
  expect(loadCachedReminders()).toEqual([edited, done]);
});

it("does not store a late list over what another tab saved meanwhile", async () => {
  await loadReminders();
  let answer!: (response: Response) => void;
  request.mockImplementationOnce(() => new Promise(resolve => { answer = resolve; }));
  const tab = loadReminders();
  await vi.waitFor(() => expect(answer).toBeDefined());
  await restart();
  request.mockResolvedValueOnce(Response.json({}));
  await saveReminder(edited);
  answer(Response.json([first]));
  await tab;
  expect(loadCachedReminders()).toEqual([edited]);
});

it("discards a list read across a successful save", async () => {
  const reply = holdRequest();
  const reading = loadReminders();
  await vi.waitFor(() => expect(request).toHaveBeenCalled());
  request.mockResolvedValueOnce(Response.json({})).mockResolvedValueOnce(Response.json([edited, other]));
  await saveReminder(edited);
  reply(Response.json([first]));
  expect(await reading).toEqual([edited, other]);
  expect(loadCachedReminders()).toEqual([edited, other]);
});

it("skips a 500 for this run and retries only that change next time", async () => {
  await saveReminder(first);
  await saveReminder(other);
  request.mockClear().mockResolvedValueOnce(Response.json({}, { status: 500 }))
    .mockResolvedValueOnce(Response.json({})).mockResolvedValueOnce(Response.json([other]));
  expect(await loadReminders()).toEqual([other, first]);
  expect(posts()).toEqual([first, other]);
  await loadReminders();
  expect(posts()).toEqual([first, other, first]);
});

it.each([400, 413])("reports a permanent %i refusal once to its owner", async status => {
  request.mockResolvedValueOnce(Response.json(status === 400 ? { error: "bad" } : {}, { status }));
  await saveReminder(first);
  setAuth("Sam");
  expect(takeLostReminders()).toEqual([]);
  setAuth("Tom");
  expect(takeLostReminders()).toEqual([first]);
  expect(takeLostReminders()).toEqual([]);
  expect(await loadReminders()).toEqual([]);
  expect(posts()).toEqual([first]);
});

it.each([true, false])("tries a full-storage save once with connectivity %s", async online => {
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("full"); });
  if (online) request.mockResolvedValueOnce(Response.json({}));
  await saveReminder(first);
  expect(takeLostReminders()).toEqual(online ? [] : [first]);
  expect(takeLostReminders()).toEqual([]);
  await loadReminders();
  expect(posts()).toEqual([first]);
});

it.each(["Tom", "Sam"])("keeps pending changes on late replies after signing back in as %s", async name => {
  const reply = holdRequest();
  const saving = saveReminder(first);
  clearAuth();
  setAuth(name);
  reply(Response.json({}));
  await saving;
  if (name === "Sam") {
    expect(await loadReminders()).toEqual([]);
    expect(posts()).toEqual([first]);
    setAuth("Tom");
  }
  expect(await loadReminders()).toEqual([first]);
  expect(posts()).toEqual([first, first]);
  request.mockResolvedValueOnce(Response.json({}));
  await loadReminders();
  const finish = holdRequest();
  request.mockClear();
  const loading = loadReminders();
  await vi.waitFor(() => expect(request).toHaveBeenCalled());
  clearAuth();
  setAuth(name);
  finish(Response.json([]));
  await expect(loading).rejects.toThrow("Account changed");
});

it("stops on session expiry and resumes pending changes only for the owning account", async () => {
  pauseTaskSync();
  await saveReminder(first);
  await saveReminder(other);
  expect(posts()).toEqual([]);
  request.mockResolvedValueOnce(Response.json({}, { status: 401 }));
  resumeTaskSync();
  await vi.waitFor(() => expect(posts()).toEqual([first]));
  setAuth("Sam");
  expect(await loadReminders()).toEqual([]);
  setAuth("Tom");
  request.mockResolvedValueOnce(Response.json({})).mockResolvedValueOnce(Response.json({}));
  expect(await loadReminders()).toEqual([first, other]);
  expect(posts()).toEqual([first, first, other]);
});

it("falls back to the known list on a damaged server response and leaves out only damaged entries", async () => {
  const old = { ...other, content: null, emergency: null };
  request.mockResolvedValueOnce(Response.json([first])).mockResolvedValueOnce(Response.json({}))
    .mockResolvedValueOnce(Response.json([null, first, { id: "x" }, old]));
  expect(await loadReminders()).toEqual([first]);
  expect(await loadReminders()).toEqual([first]);
  expect(await loadReminders()).toEqual([first, old]);
});

it("keeps the other waiting changes when one entry is damaged", async () => {
  await saveReminder(first);
  const key = Object.keys(localStorage).find(name => name.includes("reminders_sync_queue"))!;
  localStorage.setItem(key, JSON.stringify([null, { id: "x" }, first]));
  request.mockClear();
  await saveReminder(other);
  expect(loadCachedReminders()).toEqual([first, other]);
  request.mockClear().mockImplementation(async () => Response.json({}));
  await saveReminder(edited);
  expect(posts()).toEqual([edited, other]);
});

it("keeps the newest list on screen when the device cannot store it and the next read fails", async () => {
  request.mockResolvedValueOnce(Response.json([first]));
  await loadReminders();
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("full"); });
  request.mockResolvedValueOnce(Response.json([edited, other]));
  expect(await loadReminders()).toEqual([edited, other]);
  expect(await loadReminders()).toEqual([edited, other]);
  const last = { ...other, title: "Sent" };
  request.mockResolvedValueOnce(Response.json({}));
  await saveReminder(last);
  expect(await loadReminders()).toEqual([edited, last]);
});

it("reports an unsent edit when access to local storage throws", async () => {
  const read = Storage.prototype.getItem;
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(function (this: Storage, key) {
    if (key.includes("reminder")) throw new Error("blocked");
    return read.call(this, key);
  });
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("blocked"); });
  await saveReminder(first);
  expect(loadCachedReminders()).toEqual([]);
  expect(takeLostReminders()).toEqual([first]);
});

it("never replays an older waiting edit after a larger replacement was sent from memory", async () => {
  await saveReminder(first);
  const write = Storage.prototype.setItem;
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (this: Storage, key, value) {
    if (value.includes("Trip")) throw new Error("full");
    write.call(this, key, value);
  });
  request.mockClear().mockResolvedValueOnce(Response.json({}));
  await saveReminder(edited);
  await loadReminders();
  expect(posts()).toEqual([edited]);
  expect(takeLostReminders()).toEqual([]);
});

it("does not replay a permanent refusal if storage stops accepting writes", async () => {
  await saveReminder(first);
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("full"); });
  request.mockResolvedValueOnce(Response.json({}, { status: 413 }));
  expect(await loadReminders()).toEqual([]);
  expect(takeLostReminders()).toEqual([first]);
  await loadReminders();
  expect(posts()).toEqual([first, first]);
});

it("sends only the equal-time Undo after finishing offline and restarting", async () => {
  const finished = { ...first, done: true, updatedAt: "2026-12-30T12:00:00.000Z" };
  const undone = { ...finished, done: false };
  await saveReminder(finished);
  expect(loadCachedReminders()).toEqual([finished]);
  await saveReminder(undone);
  await restart();
  expect(await loadReminders()).toEqual([undone]);
  request.mockClear().mockResolvedValueOnce(Response.json({})).mockResolvedValueOnce(Response.json([undone]));
  expect(await loadReminders()).toEqual([undone]);
  expect(posts()).toEqual([undone]);
});
