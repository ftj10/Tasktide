import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { tmpdir, homedir } from "node:os";
import { setTimeout as sleep } from "node:timers/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { recordingServer, today, tomorrow, titles, start, username } from "./record-help-server.mjs";

const names = ["tick-undo", "move-item", "add-step", "add-in-week", "add-with-ai", "notify-me", "choose-routines", "restore-deleted"];
const languages = ["en", "zh"];

export function select(args) {
  const [id, language] = args;
  if (args.length > 2 || (args.length && !names.includes(id)) || (args.length === 2 && !languages.includes(language))) {
    throw Error(`Invalid arguments: ${args.join(" ")}. Choose ${names.join(", ")} and optionally en or zh.`);
  }
  return (id ? [id] : names).flatMap(name => (language ? [language] : languages).map(lang => name + "-" + lang));
}

const concurrency = 2;

export async function publish(clips, work, output, record) {
  for (let i = 0; i < clips.length; i += concurrency) {
    const results = await Promise.allSettled(clips.slice(i, i + concurrency).map(async name => {
      const bytes = await record(name);
      if (!bytes.length) throw Error(name + ": empty recording");
      writeFileSync(join(work, name + ".mp4"), bytes);
    }));
    const failure = results.find(result => result.status === "rejected");
    if (failure) throw failure.reason;
  }
  mkdirSync(output, { recursive: true });
  const stage = mkdtempSync(join(output, ".recording-"));
  const replaced = [];
  try {
    for (const name of clips) {
      const file = name + ".mp4";
      copyFileSync(join(work, file), join(stage, file));
      if (existsSync(join(output, file))) copyFileSync(join(output, file), join(stage, file + ".old"));
    }
    for (const name of clips) {
      const file = name + ".mp4";
      renameSync(join(stage, file), join(output, file));
      replaced.push(file);
    }
  } catch (error) {
    for (const file of replaced) {
      const backup = join(stage, file + ".old");
      if (existsSync(backup)) renameSync(backup, join(output, file));
      else rmSync(join(output, file));
    }
    throw error;
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
}

export function answer(prompt, text) {
  const list = prompt.match(/"list":\s*"([^"]+)"/)?.[1];
  if (!list || !prompt.includes(JSON.stringify({ task: "T1", title: text.photos }).slice(0, -1))) {
    throw Error("Missing task list in AI prompt");
  }
  return JSON.stringify({ list, changes: [
    { action: "add", title: text.water, date: today },
    { action: "edit", task: "T1", set: { date: tomorrow } },
    { action: "add", title: text.call, date: today },
  ] });
}

function chromePath() {
  const candidates = process.env.CHROME_PATH ? [process.env.CHROME_PATH] : [
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    join(homedir(), "Applications/Google Chrome.app/Contents/MacOS/Google Chrome"),
    "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/opt/google/chrome/chrome",
    ...[process.env.PROGRAMFILES, process.env["PROGRAMFILES(X86)"], process.env.LOCALAPPDATA]
      .filter(Boolean).map(base => join(base, "Google/Chrome/Application/chrome.exe")),
  ];
  const found = candidates.find(path => existsSync(path));
  if (!found) throw Error("Google Chrome not found. Set CHROME_PATH to its executable.");
  return found;
}

async function until(description, read, check = () => {}) {
  const deadline = Date.now() + 7000;
  do {
    check();
    const result = await read();
    if (result) return result;
    const remaining = deadline - Date.now();
    if (remaining <= 0) break;
    await sleep(Math.min(80, remaining));
  } while (Date.now() < deadline);
  throw Error("Timed out waiting for " + description);
}

export async function connect(child) {
  const [, , , input, output] = child.stdio;
  const pending = new Map();
  let id = 0;
  let ready = false;
  let disconnected;
  let parts = [];
  function disconnect(error = Error(ready ? "Chrome disconnected" : "Chrome exited before startup")) {
    disconnected ??= error;
    parts = [];
    for (const finish of pending.values()) finish({ error: disconnected });
  }
  child.on("error", disconnect);
  child.once("exit", () => disconnect());
  input.on("error", () => disconnect());
  output.on("error", () => disconnect());
  output.once("close", () => disconnect());
  output.once("end", () => disconnect());
  output.on("data", chunk => {
    if (disconnected) return;
    let start = 0;
    for (let end = chunk.indexOf(0); end !== -1; end = chunk.indexOf(0, start)) {
      const tail = chunk.subarray(start, end);
      let message;
      try {
        message = JSON.parse((parts.length ? Buffer.concat([...parts, tail]) : tail).toString("utf8"));
      } catch (error) {
        disconnect(error);
        return;
      }
      parts = [];
      pending.get(message.id)?.(message);
      start = end + 1;
    }
    if (start < chunk.length) parts.push(chunk.subarray(start));
  });
  function send(method, params = {}, sessionId) {
    return new Promise((resolve, reject) => {
      if (disconnected) return reject(disconnected);
      const number = ++id;
      const timer = setTimeout(() => finish({ error: { message: "timeout" } }), 7000);
      function finish({ result, error }) {
        clearTimeout(timer);
        pending.delete(number);
        if (error) reject(Error(method + ": " + error.message));
        else resolve(result);
      }
      pending.set(number, finish);
      input.write(JSON.stringify({ id: number, method, params, sessionId }) + "\0");
    });
  }
  await send("Browser.getVersion");
  ready = true;
  return send;
}

function prepare(language, user, release, clock) {
  const RealDate = Date;
  const offset = clock - RealDate.now();
  window.Date = class extends RealDate {
    constructor(...args) { super(...(args.length ? args : [RealDate.now() + offset])); }
    static now() { return RealDate.now() + offset; }
  };
  delete Navigator.prototype.serviceWorker;
  localStorage.setItem("tasktide_look_v1", "day");
  localStorage.setItem("i18nextLng", language);
  localStorage.setItem("tasktide:onboarding:v1.18.4", "done");
  localStorage.setItem("tasktide_routine_review_v1:" + user.toLowerCase(), "1");
  localStorage.setItem("release-notes-seen:" + user, release);
  localStorage.setItem("tasktide_calendar_view_v1", "day");
}

async function openPage(send, browserContextId, origin, language) {
  const { targetId } = await send("Target.createTarget", { browserContextId, url: "about:blank" });
  const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
  let turn = Promise.resolve();
  const cmd = (method, params) => {
    if (method !== "Page.captureScreenshot" && !method.startsWith("Input.")) return send(method, params, sessionId);
    const result = turn.then(() => send(method, params, sessionId));
    turn = result.catch(() => {});
    return result;
  };
  const run = async (fn, ...args) => {
    const expression = "(" + fn + ")(..." + JSON.stringify(args) + ")";
    const { result, exceptionDetails } = await cmd("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (exceptionDetails) throw Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  };
  await send("Browser.grantPermissions", { origin, browserContextId, permissions: ["clipboardReadWrite", "clipboardSanitizedWrite"] });
  await cmd("Page.enable");
  await cmd("Emulation.setDeviceMetricsOverride", { width: 390, height: 640, deviceScaleFactor: 2, mobile: true });
  await cmd("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
  await cmd("Emulation.setTimezoneOverride", { timezoneId: "UTC" });
  await cmd("Emulation.setFocusEmulationEnabled", { enabled: true });
  const release = readFileSync("src/app/releaseNotes.ts", "utf8").match(/\bid: "([^"]+)"/)[1];
  await cmd("Page.addScriptToEvaluateOnNewDocument", {
    source: `(${prepare})(...${JSON.stringify([language, username, release, start])})`,
  });
  await cmd("Page.navigate", { url: origin });
  return { cmd, run };
}

function startVideo() {
  const dot = document.createElement("div");
  dot.id = "rec-dot";
  dot.style.cssText = "position:fixed;left:0;top:0;width:32px;height:32px;margin:-16px;border:2px solid #0a5a74;border-radius:50%;background:#0a5a7444;pointer-events:none;z-index:99999;transform:translate(340px,540px);transition:transform .48s ease-in-out";
  document.body.append(dot);
  const canvas = document.createElement("canvas");
  canvas.width = 780;
  canvas.height = 1280;
  const context = canvas.getContext("2d");
  const mimeType = "video/mp4;codecs=avc1.640028";
  if (!MediaRecorder.isTypeSupported(mimeType)) throw Error("Chrome cannot record H.264 MP4");
  const recorder = new MediaRecorder(canvas.captureStream(30), { mimeType, videoBitsPerSecond: 600000 });
  const parts = [];
  recorder.ondataavailable = event => parts.push(event.data);
  let began;
  window.drawFrame = async data => {
    const image = new Image();
    image.src = "data:image/jpeg;base64," + data;
    await image.decode();
    if (image.width !== 780 || image.height !== 1280) throw Error("Unexpected screenshot dimensions");
    if (!began) {
      recorder.start();
      began = performance.now();
    }
    context.drawImage(image, 0, 0);
  };
  window.finishVideo = async () => {
    const seconds = (performance.now() - began) / 1000;
    await new Promise(resolve => { recorder.onstop = resolve; recorder.stop(); });
    const reader = new FileReader();
    const data = await new Promise((resolve, reject) => {
      reader.onload = () => resolve(reader.result.split(",")[1]);
      reader.onerror = reject;
      reader.readAsDataURL(new Blob(parts));
    });
    return { seconds, data };
  };
}

async function capture({ cmd, run }, story, check) {
  await until("Plan", () => run(() => !!document.querySelector("#plan-capture-input")), check);
  await sleep(500);
  await run(startVideo);
  let stopped = false;
  const frame = async () => {
    const { data } = await cmd("Page.captureScreenshot", { format: "jpeg", quality: 90, optimizeForSpeed: true });
    await run(data => window.drawFrame(data), data);
  };
  await frame();
  const began = Date.now();
  const loop = async () => {
    while (!stopped) {
      const time = Date.now();
      check();
      await frame();
      await sleep(Math.max(0, 33 - (Date.now() - time)));
    }
  };
  const actions = async () => {
    await sleep(800);
    await story();
    await sleep(Math.max(1500, 6200 - (Date.now() - began)));
    stopped = true;
  };
  try {
    await Promise.all([loop(), actions()]);
    return await run(() => window.finishVideo());
  } finally {
    stopped = true;
  }
}

export function target({ selector, text, label, day, counted }) {
  let element = [...document.querySelectorAll(selector)].find(node => {
    if ((!day && node.closest('[aria-hidden="true"]')) || node.matches(':disabled,[aria-disabled="true"]')) return false;
    if (text && (counted ? node.textContent.replace(/ \(\d+\)$/, "") : node.textContent).trim() !== text) return false;
    if (label && ![node.getAttribute("aria-label"), node.placeholder, node.labels?.[0]?.textContent.trim()].includes(label)) return false;
    return node.checkVisibility({ visibilityProperty: true });
  });
  if (!element) return;
  if (element.matches('input[type="checkbox"]')) element = element.parentElement;
  if (!element.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return;
  const rect = element.getBoundingClientRect();
  const column = day && element.closest(".fc-timegrid-body")?.querySelector('.fc-timegrid-col[data-date="' + day + '"]');
  if (day && !column) return;
  const horizontal = column ? column.getBoundingClientRect() : rect;
  const x = horizontal.left + horizontal.width / 2;
  const y = rect.top + rect.height / 2;
  const hit = document.elementFromPoint(x, y);
  if (!rect.width || !rect.height || !element.contains(hit) || hit?.closest(".fc-event") && day) {
    element.scrollIntoView({ behavior: "smooth", block: "center", inline: "nearest" });
    return;
  }
  return { x, y };
}

export function controls({ run, cmd }, language, check) {
  const locale = JSON.parse(readFileSync("src/locales/" + language + ".json", "utf8"));
  function t(key, title) {
    const value = key.split(".").reduce((object, part) => object?.[part], locale);
    if (!value) throw Error("Missing translation " + key);
    return value.replace("{{title}}", title).replace("{{count}}", "2");
  }
  const wait = (description, read) => until(description, read, check);
  const button = (key, selector = 'button,a,[role="menuitem"]', counted = false) => ({ selector, text: t(key), counted });
  async function tap(request, hold = 150) {
    const spec = typeof request === "string" ? button(request) : request;
    let last;
    const point = await wait(JSON.stringify(spec), async () => {
      const at = await run(target, spec);
      if (!at) return;
      if (last && Math.hypot(last.x - at.x, last.y - at.y) < 1) return at;
      last = at;
      await run(({ x, y }) => {
        document.getElementById("rec-dot").style.transform = "translate(" + x + "px," + y + "px)";
      }, at);
      await sleep(520);
    });
    await run(() => {
      document.getElementById("rec-dot").style.boxShadow = "0 0 0 12px #0a5a7444, inset 0 0 0 20px #0a5a7488";
    });
    await cmd("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point] });
    await sleep(hold);
    await cmd("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await run(() => { document.getElementById("rec-dot").style.boxShadow = ""; });
    await sleep(800);
  }
  async function key(key, windowsVirtualKeyCode) {
    for (const type of ["keyDown", "keyUp"]) {
      await cmd("Input.dispatchKeyEvent", { type, key, code: key, windowsVirtualKeyCode,
        text: type === "keyDown" && key === "Enter" ? "\r" : undefined });
    }
  }
  async function type(label, value, paste = false) {
    await tap({ selector: "input,textarea", label: t(label) });
    for (const text of paste ? [value] : value.match(/.{1,2}/gu)) {
      await cmd("Input.insertText", { text });
      await sleep(95);
    }
  }
  async function choose(label, minutes) {
    const spec = { selector: "select", label: t(label) };
    await tap(spec);
    const count = await run(minutes => {
      const select = document.activeElement;
      if (!(select instanceof HTMLSelectElement)) throw Error("Notification selector lost focus");
      return [...select.options].findIndex(option => option.value === String(minutes)) - select.selectedIndex;
    }, minutes);
    for (let i = 0; i < Math.abs(count); i++) {
      if (count > 0) await key("ArrowDown", 40);
      else await key("ArrowUp", 38);
      await sleep(150);
    }
    await wait(label + " " + minutes, () => run(value => document.activeElement.value === value, String(minutes)));
  }
  const unwanted = () => ({ selector: '[role="dialog"] input[type="checkbox"]:checked', label: t("textChanges.include", titles(language).call) });
  const week = button("nav.weekShort", 'nav a[href="/week"], nav a[href^="/week?"]');
  const weekMenu = { selector: 'button[aria-haspopup="menu"]', label: t("today.menu") };
  const timeGrid = button("week.timeGridView", '[role="menuitemradio"]');
  const saveTask = button("common.save", '[data-task-dialog] button[type="submit"]');
  return { wait, tap, key, type, choose, button, t, unwanted, week, weekMenu, timeGrid, saveTask };
}

async function play(id, language, page, { api, check }) {
  const { run } = page;
  const { wait, tap, key, type, choose, button, t, unwanted, week, weekMenu, timeGrid, saveTask } = controls(page, language, check);
  const text = titles(language);
  const tasks = () => api("GET", "/api/tasks");
  const task = id => tasks().find(item => item.id === id);
  const open = title => tap({ selector: 'button[id^="details-"]', label: t("plan.details", title) });
  const tick = { selector: 'input[id^="check-open:"]:not(:checked)', label: text.water };
  const settings = async topic => {
    await tap(button("nav.settings", "#nav-settings-mobile"));
    await tap({ selector: `a[href="/settings/${topic}"]` });
  };
  const show = async (selector, title) => {
    await wait(title, () => run((selector, title) => {
      const row = [...document.querySelectorAll(selector)].find(node => node.textContent.includes(title) && node.checkVisibility());
      if (!row) return false;
      const rect = row.getBoundingClientRect();
      if (rect.top < 65 || rect.bottom > innerHeight - 145) row.scrollIntoView({ behavior: "smooth", block: "center" });
      return true;
    }, selector, title));
    await sleep(450);
  };
  switch (id) {
    case "tick-undo":
      await tap(tick);
      await tap("note.undo");
      await tap(tick);
      await tap(button("plan.done", "#heading-done", true));
      await tap({ selector: 'input[id^="check-done:"]:checked', label: text.water });
      await wait("unchecked task on Plan", () => run(target, tick));
      break;
    case "move-item":
      await open(text.photos);
      await tap("plan.moveTo");
      await tap("plan.tomorrow");
      await wait("task dated tomorrow", () => task("photos")?.date === tomorrow);
      await show('#heading-later ~ [id^="row-"]', text.photos);
      break;
    case "add-step":
      await open(text.goal);
      await type("plan.addStepHint", text.step);
      await key("Enter", 13);
      await wait("linked step", () => tasks().some(item => item.title === text.step && item.parentId === "goal"));
      await show('[id^="row-"] [id^="row-"]', text.step);
      break;
    case "add-in-week":
      await tap(button("nav.calendar", "#nav-calendar-mobile"));
      await tap(week);
      await tap(weekMenu);
      await tap(timeGrid);
      await tap({ selector: '[data-testid="mobile-week-pager"] > :nth-child(2) .fc-timegrid-slot-lane[data-time="10:00:00"]', day: today }, 850);
      await type("dialog.taskName", text.water);
      await tap(saveTask);
      await wait("10:00 task", () => tasks().some(item => item.startTime === "10:00" && item.date === today && item.title === text.water));
      await show(".fc-timegrid-event", text.water);
      break;
    case "add-with-ai": {
      await tap("textChanges.open");
      await tap("textChanges.anything");
      await type("textChanges.words", language === "zh" ? "今天给植物浇水，把整理照片移到明天。" : "Water the plants today. Move sorting photos to tomorrow.");
      await tap({ selector: '[role="dialog"] input[type="checkbox"]', label: t("textChanges.withTasks") });
      await tap("common.next");
      await tap("textChanges.copy");
      await wait("copied prompt", () => run(target, button("textChanges.copied")));
      const json = answer(await run(() => document.querySelector('[role="dialog"] pre').textContent), text);
      await tap("textChanges.havePrompt");
      await type("textChanges.answer", json, true);
      await tap("textChanges.check");
      await tap(unwanted());
      await tap("textChanges.apply_other");
      await wait("only selected AI changes", () => tasks().length === 2 && task("photos")?.date === tomorrow &&
        tasks().some(item => item.title === text.water && item.date === today));
      await show('#heading-later ~ [id^="row-"]', text.photos);
      break;
    }
    case "notify-me":
      await open(text.call);
      await tap("common.edit");
      await choose("notifications.notify", 10);
      await tap(saveTask);
      await wait("task reminder", () => task("call")?.notifyBefore === 10);
      await settings("notifications");
      await choose("notifications.defaultLead", 30);
      await wait("default reminder", () => api("GET", "/api/user/notifications").notifyBefore === 30);
      break;
    case "choose-routines":
      await settings("tasks");
      await tap("routineReview.review");
      await tap({ selector: '[role="switch"]', label: t("dialog.trackCompletion") + ": " + text.rent });
      await tap(button("common.confirm", '[role="dialog"] button'));
      await wait("rent needs ticking", () => task("rent")?.trackCompletion);
      break;
    case "restore-deleted":
      await open(text.water);
      await tap("common.delete");
      await tap(button("common.delete", '[role="dialog"] button'));
      await wait("deleted task", () => !task("water"));
      await wait("Undo message to close", () => run(() => !document.querySelector(".MuiSnackbar-root")));
      await settings("tasks");
      await tap("restore.recent");
      await tap("restore.single");
      await wait("restored task", () => task("water"));
      await tap(button("plan.title", "#nav-plan-mobile"));
      await show('[id^="row-"]', text.water);
      break;
  }
}

const blockedProxy = "http://blocked.invalid:1";

export function contextOptions(origin) {
  return { disposeOnDetach: true, proxyServer: blockedProxy, proxyBypassList: "<-loopback>;" + origin };
}

async function record(name, root, send) {
  const id = name.slice(0, -3);
  const language = name.slice(-2);
  const server = recordingServer(root, id, language);
  const { http, check } = server;
  let context;
  try {
    http.listen(0, "127.0.0.1");
    await once(http, "listening");
    const origin = "http://127.0.0.1:" + http.address().port;
    context = await send("Target.createBrowserContext", contextOptions(origin));
    const page = await openPage(send, context.browserContextId, origin, language);
    const { seconds, data } = await capture(page, () => play(id, language, page, server), check);
    check();
    if (!(seconds >= 6 && seconds <= 30)) throw Error("Invalid duration " + seconds + "s");
    const bytes = Buffer.from(data, "base64");
    console.log(`${name} ${seconds.toFixed(1)}s ${Math.ceil(bytes.length / 1024)} KB`);
    return bytes;
  } catch (error) {
    throw Error(name + ": " + error.message);
  } finally {
    http.close();
    http.closeAllConnections();
    if (context) await send("Target.disposeBrowserContext", { browserContextId: context.browserContextId });
  }
}

async function main(clips) {
  const executable = chromePath();
  const work = mkdtempSync(join(tmpdir(), "tasktide-help-"));
  const profile = join(work, "profile");
  const root = join(work, "app");
  let child, send;
  let interrupted = false;
  function stop() {
    interrupted = true;
    child?.kill();
  }
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  try {
    process.env.TZ = "UTC";
    process.env.VITE_API_URL = "/api";
    const { build } = await import("vite");
    await build({ logLevel: "error", build: { outDir: root }, define: { "import.meta.env.VITE_API_URL": '"/api"' } });
    if (interrupted) throw Error("Interrupted");
    child = spawn(executable, [
      "--headless=new", "--remote-debugging-pipe", "--user-data-dir=" + profile, "--no-first-run",
      "--no-default-browser-check", "--disable-background-networking", "--disable-sync", "--disable-component-update",
      "--disable-default-apps", "--disable-extensions", "--disable-background-timer-throttling",
      "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows",
      "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1", "--disable-quic",
      "--proxy-server=" + blockedProxy, "--proxy-bypass-list=<-loopback>", "about:blank",
    ], { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] });
    send = await connect(child);
    await publish(clips, work, "public/help-walkthroughs", name => record(name, root, send));
  } finally {
    if (child?.pid && child.exitCode === null && !child.signalCode) {
      const exited = once(child, "exit");
      const force = setTimeout(() => child.kill("SIGKILL"), 2000);
      if (send) await send("Browser.close").catch(() => {});
      else child.kill();
      await exited;
      clearTimeout(force);
    }
    process.off("SIGINT", stop);
    process.off("SIGTERM", stop);
    rmSync(work, { recursive: true, force: true, maxRetries: 5 });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    await main(select(process.argv.slice(2)));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
