import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { extname, join } from "node:path";

export const today = "2026-07-15";
export const tomorrow = "2026-07-16";
export const start = Date.parse(today + "T09:00:00Z");
export const username = "Alex";

export function titles(language) {
  return language === "zh"
    ? { water: "给植物浇水", photos: "整理照片", call: "打电话给牙医", rent: "交房租", goal: "计划夏天的旅行", step: "预订酒店" }
    : { water: "Water the plants", photos: "Sort the photos", call: "Call the dentist", rent: "Pay the rent", goal: "Plan the summer trip", step: "Book a room" };
}

function seed(id, language) {
  const text = titles(language);
  const stamp = new Date(start - 3600000).toISOString();
  const task = (key, fields) => ({ id: key, title: text[key], type: "ONCE", trackCompletion: true,
    date: today, createdAt: stamp, updatedAt: stamp, ...fields });
  if (id === "add-step") return [task("goal", { date: null, horizon: "HORIZON" })];
  if (id === "add-in-week") return [];
  if (id === "add-with-ai") return [task("photos")];
  if (id === "choose-routines") return [task("rent", { type: "RECURRING", date: undefined, beginDate: today,
    trackCompletion: false, recurrence: { frequency: "MONTHLY", interval: 1, monthDays: [15] } })];
  const call = task("call", { startTime: "11:00", endTime: "11:30", timeZone: "UTC" });
  return id === "notify-me" ? [call] : [task("water"), task("photos"), call];
}

export function createApi(id, language) {
  const epoch = Date.now();
  const now = () => start + (Date.now() - epoch);
  const deleted = new Map();
  const tasks = new Map(seed(id, language).map(task => [task.id, task]));
  const session = { username, role: "USER" };
  const settings = { notifyBefore: 15, morningTime: "08:00", eveningTime: "17:00" };
  return (method, path, body) => {
    const url = new URL(path, "http://127.0.0.1");
    const route = method + " " + url.pathname;
    const key = url.pathname.match(/^\/api\/tasks\/([^/]+)$/)?.[1];
    if (method === "PUT" && tasks.has(key)) {
      tasks.set(key, { ...tasks.get(key), ...body });
      return { message: "Updated" };
    }
    if (method === "DELETE" && tasks.has(key)) {
      deleted.set(key, { task: tasks.get(key), time: now(), deletionId: url.searchParams.get("deletion") });
      tasks.delete(key);
      return { message: "Deleted" };
    }
    switch (route) {
      case "GET /api/tasks/deleted":
        return { now: new Date(now()).toISOString(), older: 0,
          tasks: [...deleted.values()].map(({ task, time, deletionId }) => ({
            id: task.id, title: task.title, date: task.date, deletionId,
            deletedAt: new Date(time).toISOString(), restorableUntil: new Date(time + 3600000).toISOString(),
          })) };
      case "POST /api/tasks/restore": {
        const before = deleted.size;
        for (const [key, entry] of deleted) {
          if (body.id === key || (body.deletionId && body.deletionId === entry.deletionId)) {
            tasks.set(key, entry.task);
            deleted.delete(key);
          }
        }
        return { restored: before - deleted.size, tooLate: 0 };
      }
      case "GET /api/tasks": return [...tasks.values()];
      case "POST /api/tasks":
        tasks.set(body.id, body);
        return { message: "Created" };
      case "POST /api/tasks/batch":
        for (const task of body.tasks) tasks.set(task.id, task);
        return { created: body.tasks.length };
      case "GET /api/session": return session;
      case "GET /api/user/me": return { ...session, email: null, avatar: null, emailNotifications: false, shareTraining: false, cleanupEnabled: true };
      case "GET /api/account-connections": return { connections: [] };
      case "GET /api/user/time-zone": return { repeatTimes: "keep", repeatTimeZone: null };
      case "GET /api/user/ai-key": return { available: true, key: null };
      case "GET /api/reminders": return [];
      case "PUT /api/user/notifications": return Object.assign(settings, body);
      case "GET /api/user/notifications": return settings;
    }
    throw Error("Unexpected request: " + route);
  };
}

const mime = { ".js": "text/javascript", ".css": "text/css", ".html": "text/html", ".svg": "image/svg+xml",
  ".webmanifest": "application/manifest+json", ".png": "image/png", ".woff2": "font/woff2" };

export function recordingServer(root, id, language) {
  const api = createApi(id, language);
  let failure;
  const http = createServer(async (req, res) => {
    const host = "127.0.0.1:" + http.address()?.port;
    if (req.headers.host !== host || (req.headers.origin !== undefined && req.headers.origin !== "http://" + host)) {
      res.writeHead(403);
      res.end();
      return;
    }
    try {
      const { pathname } = new URL(req.url, "http://127.0.0.1");
      if (pathname === "/api" || pathname.startsWith("/api/")) {
        let data = "";
        for await (const part of req) data += part;
        const result = api(req.method, req.url, data ? JSON.parse(data) : undefined);
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify(result));
        return;
      }
      const file = extname(pathname) ? pathname : "index.html";
      const data = readFileSync(join(root, file));
      res.writeHead(200, { "Content-Type": mime[extname(file)] ?? "application/octet-stream",
        "Content-Security-Policy": "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; object-src 'none'" });
      res.end(data);
    } catch (error) {
      if (error.code !== "ENOENT") failure ??= error;
      res.writeHead(error.code === "ENOENT" ? 404 : 500);
      res.end();
    }
  });
  return { http, api, check() { if (failure) throw failure; } };
}
