// INPUT: mocked browser service-worker APIs
// OUTPUT: development cleanup coverage for stale app-shell workers
// EFFECT: Verifies Vite development does not keep serving cached module graphs
import { runInNewContext } from "node:vm";
import worker from "../public/push-sw.js?raw";
import { afterEach, describe, expect, it, vi } from "vitest";

import { registerTaskTideServiceWorker } from "../src/app/serviceWorker";

describe("service worker behavior", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    Reflect.deleteProperty(navigator, "serviceWorker");
  });

  it("installs the entry script, module preloads and styles even when one asset fails", async () => {
    const html = '<script type="module" src="/entry.js"></script><link href="/vendor.js" rel="modulepreload"><link rel="stylesheet" href="/main.css">';
    const cache = {
      addAll: vi.fn().mockResolvedValue(undefined),
      match: vi.fn().mockResolvedValue(new Response(html)),
      add: vi.fn(async (url: string) => { if (url === "/vendor.js") throw new Error("offline"); }),
    };
    const listeners = new Map();
    runInNewContext(worker, {
      URL, self: { location: { origin: "https://example.org" }, addEventListener: (name: string, handler: unknown) => listeners.set(name, handler), skipWaiting: vi.fn() },
      caches: { open: async () => cache },
    });
    const waitUntil = vi.fn();
    listeners.get("install")({ waitUntil });
    await waitUntil.mock.calls[0][0];
    expect(cache.add.mock.calls.map(([url]) => url).sort()).toEqual(["/entry.js", "/main.css", "/vendor.js"]);
  });

  it("requires look.js and caches local stylesheet fonts even if one fails", async () => {
    const origin = "https://example.org";
    const html = '<script src="/look.js"></script><link rel="stylesheet" href="/assets/css/main.css?v=1">';
    const css = `@font-face {src:url('../bad.woff2'), url( "./local.woff2?v=2" ), url(/other.woff),
      url(https://elsewhere.org/external.woff2)} body {background:url(image.png)}`;
    const cache = {
      addAll: vi.fn(),
      match: async (path: string) => new Response(path === "/index.html" ? html : css),
      add: vi.fn(async (path: string) => { if (path.endsWith("bad.woff2")) throw new Error("offline"); }),
    };
    const open = vi.fn(async () => cache);
    const listeners = new Map();
    runInNewContext(worker, {
      URL, self: { location: { origin }, addEventListener: (name: string, handler: unknown) => listeners.set(name, handler), skipWaiting: vi.fn() },
      caches: { open },
    });
    const waitUntil = vi.fn();
    listeners.get("install")({ waitUntil });
    await waitUntil.mock.calls[0][0];
    expect(open).toHaveBeenCalledWith("tasktide-app-shell-v4");
    expect(cache.addAll).toHaveBeenCalledWith(expect.arrayContaining(["/", "/index.html", "/look.js", "/manifest.webmanifest", "/tasktide.svg"]));
    expect(cache.add.mock.calls.map(([url]) => url).sort()).toEqual([
      "/assets/css/main.css?v=1", origin + "/assets/bad.woff2", origin + "/assets/css/local.woff2?v=2", origin + "/other.woff",
    ]);
  });

  it("unregisters the app service worker during development builds", async () => {
    const unregister = vi.fn().mockResolvedValue(true);
    const getRegistration = vi.fn().mockResolvedValue({ unregister });

    Object.defineProperty(navigator, "serviceWorker", {
      configurable: true,
      value: {
        getRegistration,
      },
    });

    registerTaskTideServiceWorker();
    await Promise.resolve();
    await Promise.resolve();

    expect(getRegistration).toHaveBeenCalledWith("/push-sw.js");
    expect(unregister).toHaveBeenCalledTimes(1);
  });
});

it("bypasses walkthroughs, serves app files and retires the GIF cache", async () => {
  const listeners = new Map();
  const origin = "https://example.org";
  const remove = vi.fn();
  runInNewContext(worker, {
    URL, self: { location: { origin }, clients: { claim: vi.fn() }, addEventListener: (name: string, handler: unknown) => listeners.set(name, handler) },
    caches: { match: async () => true, keys: async () => ["tasktide-app-shell-v2", "tasktide-app-shell-v3", "tasktide-app-shell-v4"], delete: remove },
  });
  const respondWith = vi.fn();
  const get = (path: string) => listeners.get("fetch")({ request: new Request(origin + path), respondWith });
  get("/help-walkthroughs/x.mp4");
  expect.soft(respondWith).not.toHaveBeenCalled();
  respondWith.mockClear();
  get("/tasktide.svg");
  expect(respondWith).toHaveBeenCalledOnce();
  const waitUntil = vi.fn();
  listeners.get("activate")({ waitUntil });
  await waitUntil.mock.calls[0][0];
  expect(remove.mock.calls).toEqual([["tasktide-app-shell-v2"], ["tasktide-app-shell-v3"]]);
});
