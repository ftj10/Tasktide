import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { expect, it, vi } from "vitest";

vi.mock("node:timers/promises", () => ({
  default: { setTimeout: ms => new Promise(resolve => setTimeout(resolve, ms)) },
}));

const script = "../scripts/record-help.mjs";

function fakeChrome() {
  const child = new EventEmitter();
  const input = new PassThrough();
  const output = new PassThrough();
  const requests = [];
  child.stdio = [null, null, null, input, output];
  input.on("data", bytes => {
    expect(bytes.at(-1)).toBe(0);
    requests.push(JSON.parse(bytes.subarray(0, -1).toString()));
  });
  return { child, output, requests };
}

const reply = (id, result) => Buffer.from(JSON.stringify({ id, result }) + "\0");

it("uses Chrome's pipes for split and coalesced replies, including large UTF-8 payloads", async () => {
  const { connect } = await import(script);
  const { child, output, requests } = fakeChrome();
  const connecting = connect(child);
  expect(requests[0]).toMatchObject({ method: "Browser.getVersion" });
  output.write(reply(requests[0].id, {}));
  const send = await connecting;
  const first = send("Runtime.evaluate", { expression: "1" }, "session");
  const second = send("Page.captureScreenshot");
  expect(requests[1]).toMatchObject({ method: "Runtime.evaluate", params: { expression: "1" }, sessionId: "session" });
  expect(requests[2]).toMatchObject({ method: "Page.captureScreenshot", params: {} });

  const data = "a".repeat(3 * 1024 * 1024) + "浇水";
  const frame = reply(requests[2].id, { data });
  const split = frame.indexOf(Buffer.from("浇")) + 1;
  for (let i = 0; i < split; i += 8192) {
    output.write(frame.subarray(i, Math.min(i + 8192, split)));
  }
  output.write(Buffer.concat([frame.subarray(split), Buffer.from('{"method":"Page.loadEventFired"}\0'),
    reply(requests[1].id, { value: 1 }).subarray(0, -1)]));
  output.write(Buffer.from([0]));
  expect(await first).toEqual({ value: 1 });
  expect(await second).toEqual({ data });
});

it("reports Chrome startup errors and early exit", async () => {
  const { connect } = await import(script);
  const failed = fakeChrome();
  const startupError = expect(connect(failed.child)).rejects.toThrow("spawn failed");
  failed.child.emit("error", Error("spawn failed"));
  await startupError;

  const exited = fakeChrome();
  const earlyExit = expect(connect(exited.child)).rejects.toThrow("Chrome exited before startup");
  exited.child.emit("exit", 1);
  await earlyExit;
});

it("times out when Chrome does not reply and rejects pending commands on disconnect", async () => {
  const { connect } = await import(script);
  vi.useFakeTimers();
  try {
    const silent = fakeChrome();
    const startupTimeout = expect(connect(silent.child)).rejects.toThrow(/timeout/i);
    await vi.advanceTimersByTimeAsync(7000);
    await startupTimeout;

    const { child, output, requests } = fakeChrome();
    const connecting = connect(child);
    output.write(reply(requests[0].id, {}));
    const send = await connecting;
    const timeout = expect(send("Page.captureScreenshot")).rejects.toThrow("Page.captureScreenshot: timeout");
    await vi.advanceTimersByTimeAsync(7000);
    await timeout;
    const disconnected = expect(send("Runtime.evaluate")).rejects.toThrow("Chrome disconnected");
    child.emit("exit", 1);
    await disconnected;
    await expect(send("Browser.close")).rejects.toThrow("Chrome disconnected");
  } finally {
    vi.useRealTimers();
  }
});

it("rejects bad arguments with all story names and selects one, two or sixteen clips without launching Chrome", async () => {
  for (const args of [["missing"], ["move-item", "fr"], ["move-item", "zh", "extra"]]) {
    const result = spawnSync(process.execPath, ["scripts/record-help.mjs", ...args], { encoding: "utf8" });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(args.at(-1));
    for (const id of ["tick-undo", "move-item", "add-step", "add-in-week", "add-with-ai", "notify-me", "choose-routines", "restore-deleted"]) {
      expect(result.stderr).toContain(id);
    }
  }
  const { select } = await import(script);
  expect(select([])).toHaveLength(16);
  expect(select(["move-item"])).toEqual(["move-item-en", "move-item-zh"]);
  expect(select(["move-item", "zh"])).toEqual(["move-item-zh"]);
});

const server = "../scripts/record-help-server.mjs";

it("serves only recognized session and settings requests with isolated data", async () => {
  const { createApi } = await import(server);
  const api = createApi("notify-me", "zh");
  expect(api("GET", "/api/session")).toMatchObject({ role: "USER" });
  expect(api("GET", "/api/user/me")).toMatchObject(api("GET", "/api/session"));
  expect(api("GET", "/api/user/time-zone")).toMatchObject({ repeatTimes: "keep" });
  expect(api("GET", "/api/user/ai-key")).toEqual({ available: true, key: null });
  expect(api("GET", "/api/account-connections")).toEqual({ connections: [] });
  expect(api("GET", "/api/reminders")).toEqual([]);
  api("PUT", "/api/user/notifications", { notifyBefore: 30 });
  expect(api("GET", "/api/user/notifications").notifyBefore).toBe(30);
  expect(createApi("notify-me", "zh")("GET", "/api/user/notifications").notifyBefore).toBe(15);
  expect(() => api("POST", "/api/user/me")).toThrow("POST /api/user/me");
  expect(() => api("GET", "/api/unknown")).toThrow("GET /api/unknown");
});

it("persists ticks, moves, steps, grid and AI additions, reminders and routine choices only in their recording", async () => {
  const { createApi, tomorrow } = await import(server);
  for (const id of ["tick-undo", "move-item", "add-step", "add-in-week", "add-with-ai", "notify-me", "choose-routines"]) {
    const api = createApi(id, "en");
    const tasks = () => api("GET", "/api/tasks");
    const [task] = tasks();
    if (id === "add-step") expect(task.horizon).toBe("HORIZON");
    if (id === "notify-me") expect(task.startTime).toBeTruthy();
    if (id === "choose-routines") expect(task).toMatchObject({ title: "Pay the rent", trackCompletion: false, type: "RECURRING" });
    if (id !== "add-in-week") {
      const change = { ...task, trackCompletion: true, notifyBefore: 30, date: tomorrow, completedAt: "2026-07-15T09:00:03Z" };
      api("PUT", "/api/tasks/" + task.id, change);
      expect(tasks()).toContainEqual(change);
      expect(createApi(id, "en")("GET", "/api/tasks")[0]).toEqual(task);
    }
    const step = { id: "step", parentId: task?.id, title: "Book a room" };
    api("POST", "/api/tasks", step);
    expect(tasks()).toContainEqual(step);
    expect(api("POST", "/api/tasks/batch", { tasks: [{ id: "grid" }] })).toEqual({ created: 1 });
    expect(tasks()).toContainEqual({ id: "grid" });
  }
});

it("restores a deleted task using the recording clock and deletion ID", async () => {
  const { createApi, today } = await import(server);
  const api = createApi("restore-deleted", "zh");
  const [task] = api("GET", "/api/tasks");
  api("DELETE", "/api/tasks/" + task.id + "?deletion=group");
  expect(api("GET", "/api/tasks")).not.toContainEqual(task);
  const { tasks, now } = api("GET", "/api/tasks/deleted");
  expect(now).toContain(today + "T09:00");
  expect(tasks[0]).toMatchObject({ id: task.id, deletionId: "group", title: "给植物浇水" });
  expect(Date.parse(tasks[0].restorableUntil) - Date.parse(tasks[0].deletedAt)).toBe(3600000);
  expect(api("POST", "/api/tasks/restore", { id: task.id })).toEqual({ restored: 1, tooLate: 0 });
  expect(api("GET", "/api/tasks")).toContainEqual(task);
  expect(api("GET", "/api/tasks/deleted").tasks).toEqual([]);
});

it("keeps every old clip if one recording fails or is empty and publishes the complete successful batch", async () => {
  const { publish, select } = await import(script);
  const root = mkdtempSync(join(tmpdir(), "help-test-"));
  const output = join(root, "public");
  mkdirSync(output);
  const clips = select(["move-item"]);
  const read = () => clips.map(name => readFileSync(join(output, name + ".mp4"), "utf8"));
  try {
    for (const name of clips) writeFileSync(join(output, name + ".mp4"), "old");
    await expect(publish(clips, root, output, async name => {
      if (name.endsWith("zh")) throw Error("missing button");
      return Buffer.from(name);
    })).rejects.toThrow("missing button");
    expect(read()).toEqual(["old", "old"]);
    await expect(publish(clips, root, output, async () => Buffer.alloc(0))).rejects.toThrow(/empty/i);
    expect(read()).toEqual(["old", "old"]);
    await publish(clips, root, output, async name => Buffer.from(name));
    expect(read()).toEqual(clips);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

it("uses the prompt's list and task reference for an answer the real review can apply", async () => {
  const { buildPrompt, buildSnapshot } = await import("../src/app/changePrompt");
  const { parseAnswer, applyChanges } = await import("../src/app/textChanges");
  const { createApi, today, tomorrow, titles } = await import(server);
  const { answer } = await import(script);
  for (const language of ["en", "zh"]) {
    const tasks = createApi("add-with-ai", language)("GET", "/api/tasks");
    const snapshot = buildSnapshot(tasks, today);
    const prompt = buildPrompt("Plan", today, { tasks, snapshot });
    const text = titles(language);
    const { rows } = parseAnswer(answer(prompt, text), snapshot, tasks, today);
    expect(rows.map(row => row.ticked)).toEqual([true, true, true]);
    rows[2].ticked = false;
    expect(applyChanges(tasks, rows, today)).toEqual(expect.arrayContaining([
      expect.objectContaining({ title: text.photos, date: tomorrow }),
      expect.objectContaining({ title: text.water, date: today }),
    ]));
    expect(applyChanges(tasks, rows, today)).toHaveLength(2);
  }
});

it("falls back to the built page only outside the API and reports unexpected requests to the recording", async () => {
  const { recordingServer } = await import(server);
  const root = mkdtempSync(join(tmpdir(), "help-server-"));
  try {
    writeFileSync(join(root, "index.html"), "Plan");
    const { http, check } = recordingServer(root, "move-item", "en");
    const host = "127.0.0.1:45001";
    vi.spyOn(http, "address").mockReturnValue({ port: 45001 });
    const request = (method, url, requestHeaders = { host }) => new Promise(resolve => {
      let status, headers;
      http.emit("request", { method, url, headers: requestHeaders, async *[Symbol.asyncIterator]() { yield ""; } },
        { writeHead(code, fields) { status = code; headers = fields; },
          end: bytes => resolve({ status, headers, body: String(bytes) }) });
    });
    for (const headers of [{ host: "localhost:45001" }, { host: "127.0.0.1:45002" }, {},
      { host, origin: "https://example.invalid" }, { host, origin: "" }]) {
      expect.soft((await request("PUT", "/api/unexpected", headers)).status).toBe(403);
    }
    expect.soft(check).not.toThrow();
    const page = await request("GET", "/week");
    expect(page).toMatchObject({ status: 200, body: "Plan" });
    const directives = page.headers["Content-Security-Policy"].split(";").map(value => value.trim());
    expect(directives.filter(value => value.startsWith("default-src"))).toEqual(["default-src 'self'"]);
    for (const value of directives.filter(value => value.startsWith("connect-src"))) expect(value).toBe("connect-src 'self'");
    const tasks = await request("GET", "/api/tasks", { host, origin: "http://" + host });
    expect(tasks.status).toBe(200);
    expect(JSON.parse(tasks.body)).toHaveLength(3);
    await request("PUT", "/api/unexpected");
    expect(check).toThrow("PUT /api/unexpected");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

it("finds the translated control only when visible, enabled and uncovered", async () => {
  const { target } = await import(script);
  const button = document.createElement("button");
  button.textContent = "移到";
  document.body.append(button);
  button.getBoundingClientRect = () => new DOMRect(10, 100, 80, 40);
  button.checkVisibility = () => !button.hidden;
  button.scrollIntoView = () => {};
  document.elementFromPoint = () => document.body;
  try {
    const find = () => target({ selector: "button", text: "移到" });
    expect(find()).toBeFalsy();
    document.elementFromPoint = () => button;
    button.disabled = true;
    expect(find()).toBeFalsy();
    button.disabled = false;
    button.hidden = true;
    expect(find()).toBeFalsy();
    button.hidden = false;
    expect(target({ selector: "button", text: "Move to" })).toBeFalsy();
    expect(find()).toEqual({ x: 50, y: 120 });
  } finally {
    button.remove();
    delete document.elementFromPoint;
  }
});

it("resolves the unwanted AI checkbox from the complete localized label including Chinese punctuation", async () => {
  const { controls } = await import(script);
  const { titles } = await import(server);
  for (const language of ["en", "zh"]) {
    const text = titles(language);
    const locale = JSON.parse(readFileSync("src/locales/" + language + ".json", "utf8"));
    expect(controls({}, language).unwanted().label).toBe(locale.textChanges.include.replace("{{title}}", text.call));
  }
});

it("stops after seven seconds and names the missing button without sending input", async () => {
  const { controls } = await import(script);
  const cmd = vi.fn();
  const settled = vi.fn();
  vi.useFakeTimers();
  try {
    controls({ run: async () => undefined, cmd }, "en").tap("plan.moveTo").then(settled, settled);
    await vi.advanceTimersByTimeAsync(6999);
    expect(settled).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(settled).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      message: expect.stringMatching(/Timed out waiting for .*Move to/),
    }));
    expect(cmd).not.toHaveBeenCalled();
  } finally {
    vi.useRealTimers();
  }
});

it("aims at the intersection of a visible FullCalendar time lane and date column even when the layout table is aria-hidden", async () => {
  const { target } = await import(script);
  const grid = document.createElement("div");
  grid.className = "fc-timegrid-body";
  grid.innerHTML = '<table aria-hidden="true"><tbody><tr><td class="fc-timegrid-slot-lane"></td></tr></tbody></table><div class="fc-timegrid-col" data-date="2026-07-15"></div>';
  document.body.append(grid);
  const slot = grid.querySelector("td");
  slot.checkVisibility = () => true;
  slot.getBoundingClientRect = () => new DOMRect(40, 200, 320, 40);
  grid.lastElementChild.getBoundingClientRect = () => new DOMRect(200, 0, 80, 600);
  document.elementFromPoint = () => slot;
  try {
    expect(target({ selector: ".fc-timegrid-slot-lane", day: "2026-07-15" })).toEqual({ x: 240, y: 220 });
  } finally {
    grid.remove();
    delete document.elementFromPoint;
  }
});

it("limits Chrome's proxy bypass to the exact recording origin", async () => {
  const { contextOptions } = await import(script);
  const options = contextOptions("http://127.0.0.1:45001");
  expect(options.proxyBypassList).toBe("<-loopback>;http://127.0.0.1:45001");
  expect(options.proxyServer).toContain(".invalid");
});

it.each(["en", "zh"])("finds Week in the joined calendar navigation with a date in %s", async language => {
  const { controls } = await import(script);
  const { week, weekMenu, timeGrid, t } = controls({}, language);
  const main = document.createElement("main");
  main.innerHTML = '<nav><a href="/day"></a><a href="/week?date=2026-12-30"></a><a href="/month"></a></nav>';
  expect(main.querySelector(week.selector)).toBe(main.querySelectorAll("a")[1]);
  expect(week.text).toBe(t("nav.weekShort"));
  expect(weekMenu).toEqual({ selector: 'button[aria-haspopup="menu"]', label: t("today.menu") });
  expect(timeGrid).toMatchObject({ selector: '[role="menuitemradio"]', text: t("week.timeGridView") });
});

it.each(["en", "zh"])("uses Save for Week and the timed task whose travel setting opens More in %s", async language => {
  const { controls } = await import(script);
  const { createApi } = await import(server);
  const { saveTask, t } = controls({}, language);
  expect(saveTask).toEqual({ selector: '[data-task-dialog] button[type="submit"]', text: t("common.save"), counted: false });
  expect(createApi("notify-me", language)("GET", "/api/tasks")[0]).toMatchObject({ startTime: "11:00", timeMode: "keep" });
});

it.each([["notify-me", "notifications"], ["choose-routines", "tasks"], ["restore-deleted", "tasks"]])(
  "opens the Settings topic before recording %s", (id, topic) => {
    const source = readFileSync("scripts/record-help.mjs", "utf8");
    const actions = source.split('case "' + id + '":').at(-1).split("break;")[0];
    expect(actions).toContain('await settings("' + topic + '")');
    expect(source).toContain('a[href="/settings/${topic}"]');
  });
