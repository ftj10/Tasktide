// INPUT: push notification helpers plus mocked browser APIs
// OUTPUT: behavior coverage for service-worker registration and backend subscription sync
// EFFECT: Verifies the planner can register and remove browser push subscriptions for desktop and mobile clients
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  disablePushNotifications,
  enablePushNotifications,
  supportsPushNotifications,
  syncPushSubscription,
} from "../src/app/pushNotifications";

describe("pushNotifications behavior", () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem("tasktide_username", "tom");
    vi.stubGlobal("fetch", vi.fn());
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    Reflect.deleteProperty(window, "PushManager");
    Reflect.deleteProperty(navigator, "serviceWorker");
  });

  it("detects push support only when notification, service worker, and push manager APIs exist", () => {
    expect(supportsPushNotifications()).toBe(false);

    vi.stubGlobal("Notification", function Notification() {});
    Object.defineProperty(navigator, "serviceWorker", {
      configurable: true,
      value: {},
    });
    Object.defineProperty(window, "PushManager", {
      configurable: true,
      value: function PushManager() {},
    });

    expect(supportsPushNotifications()).toBe(true);
  });

  it("syncs a granted subscription to the backend through the service worker", async () => {
    const subscribe = vi.fn().mockResolvedValue({
      endpoint: "https://push.example/sub-1",
      expirationTime: null,
      toJSON: () => ({
        keys: {
          p256dh: "p256dh-key",
          auth: "auth-key",
        },
      }),
    });
    const getSubscription = vi.fn().mockResolvedValue(null);
    const register = vi.fn().mockResolvedValue({
      pushManager: {
        getSubscription,
        subscribe,
      },
    });
    const fetchMock = vi.mocked(fetch);

    vi.stubGlobal("Notification", Object.assign(function Notification() {}, {
      permission: "granted",
      requestPermission: vi.fn(),
    }));
    Object.defineProperty(navigator, "serviceWorker", {
      configurable: true,
      value: {
        register,
      },
    });
    Object.defineProperty(window, "PushManager", {
      configurable: true,
      value: function PushManager() {},
    });
    fetchMock
      .mockResolvedValueOnce(new Response(JSON.stringify({ publicKey: "BElx9y8Pmw4" }), { status: 200 }))
      .mockResolvedValueOnce(new Response(null, { status: 200 }));

    await syncPushSubscription("en");

    expect(register).toHaveBeenCalledWith("/push-sw.js");
    expect(getSubscription).toHaveBeenCalledTimes(1);
    expect(subscribe).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock).toHaveBeenNthCalledWith(1, "/api/notifications/public-key", expect.objectContaining({
      credentials: "include",
    }));
    expect(fetchMock).toHaveBeenNthCalledWith(2, "/api/notifications/subscriptions", expect.objectContaining({
      credentials: "include",
      method: "POST",
    }));
  });

  it("reuses an existing granted subscription without creating another PushManager subscription", async () => {
    const existingSubscription = {
      endpoint: "https://push.example/sub-existing",
      expirationTime: null,
      toJSON: () => ({
        keys: {
          p256dh: "existing-p256dh-key",
          auth: "existing-auth-key",
        },
      }),
    };
    const subscribe = vi.fn();
    const fetchMock = vi.mocked(fetch);

    vi.stubGlobal("Notification", Object.assign(function Notification() {}, {
      permission: "granted",
      requestPermission: vi.fn(),
    }));
    Object.defineProperty(navigator, "serviceWorker", {
      configurable: true,
      value: {
        register: vi.fn().mockResolvedValue({
          pushManager: {
            getSubscription: vi.fn().mockResolvedValue(existingSubscription),
            subscribe,
          },
        }),
      },
    });
    Object.defineProperty(window, "PushManager", {
      configurable: true,
      value: function PushManager() {},
    });
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 200 }));

    await syncPushSubscription("en");

    expect(subscribe).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith("/api/notifications/subscriptions", expect.objectContaining({
      credentials: "include",
      method: "POST",
      body: expect.stringContaining("https://push.example/sub-existing"),
    }));
  });

  it("requests permission before subscribing a new device", async () => {
    const notificationApi = Object.assign(function Notification() {}, {
      permission: "default",
      requestPermission: vi.fn().mockImplementation(async () => {
        notificationApi.permission = "granted";
        return "granted";
      }),
    });
    const subscribe = vi.fn().mockResolvedValue({
      endpoint: "https://push.example/sub-1",
      expirationTime: null,
      toJSON: () => ({
        keys: {
          p256dh: "p256dh-key",
          auth: "auth-key",
        },
      }),
    });
    const fetchMock = vi.mocked(fetch);

    vi.stubGlobal("Notification", notificationApi);
    Object.defineProperty(navigator, "serviceWorker", {
      configurable: true,
      value: {
        register: vi.fn().mockResolvedValue({
          pushManager: {
            getSubscription: vi.fn().mockResolvedValue(null),
            subscribe,
          },
        }),
      },
    });
    Object.defineProperty(window, "PushManager", {
      configurable: true,
      value: function PushManager() {},
    });
    fetchMock
      .mockResolvedValueOnce(new Response(JSON.stringify({ publicKey: "BElx9y8Pmw4" }), { status: 200 }))
      .mockResolvedValueOnce(new Response(null, { status: 200 }));

    await enablePushNotifications("en");

    expect(notificationApi.requestPermission).toHaveBeenCalledTimes(1);
    expect(subscribe).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenNthCalledWith(1, "/api/notifications/public-key", expect.objectContaining({
      credentials: "include",
    }));
  });

  it("removes the current subscription from the backend and unsubscribes locally", async () => {
    const unsubscribe = vi.fn().mockResolvedValue(true);
    const fetchMock = vi.mocked(fetch);

    vi.stubGlobal("Notification", Object.assign(function Notification() {}, {
      permission: "granted",
      requestPermission: vi.fn(),
    }));
    Object.defineProperty(navigator, "serviceWorker", {
      configurable: true,
      value: {
        getRegistration: vi.fn().mockResolvedValue({
          pushManager: {
            getSubscription: vi.fn().mockResolvedValue({
              endpoint: "https://push.example/sub-1",
              unsubscribe,
            }),
          },
        }),
      },
    });
    Object.defineProperty(window, "PushManager", {
      configurable: true,
      value: function PushManager() {},
    });
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 200 }));

    await disablePushNotifications();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith("/api/notifications/subscriptions", expect.objectContaining({
      credentials: "include",
      method: "DELETE",
      body: JSON.stringify({ endpoint: "https://push.example/sub-1" }),
    }));
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });
});

describe("device choices", () => {
  const unsubscribe = vi.fn();
  const device = { endpoint: "phone", unsubscribe, toJSON: () => ({ keys: {} }) };
  const getSubscription = vi.fn();
  const register = vi.fn();
  const request = vi.fn();
  const load = () => import("../src/app/pushNotifications");

  beforeEach(() => {
    vi.resetModules();
    localStorage.clear();
    localStorage.setItem("tasktide_username", "tom");
    unsubscribe.mockReset().mockResolvedValue(true);
    getSubscription.mockReset().mockResolvedValue(device);
    const registration = { pushManager: { getSubscription, subscribe: vi.fn().mockResolvedValue(device) } };
    register.mockReset().mockResolvedValue(registration);
    Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: {
      register, getRegistration: async () => registration,
    } });
    vi.stubGlobal("Notification", { permission: "granted" });
    vi.stubGlobal("PushManager", class {});
    vi.stubGlobal("fetch", request.mockReset().mockResolvedValue(new Response()));
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    Reflect.deleteProperty(navigator, "serviceWorker");
  });

  it.each(["offline", "hanging"])("finishes locally before a %s removal and retries on another account", async mode => {
    request.mockImplementationOnce(() => mode === "offline" ? Promise.reject(Error()) : new Promise(() => {}));
    const push = await load();
    const done = vi.fn();
    void push.disablePushNotifications().then(done, () => {});
    await vi.waitFor(() => expect(done).toHaveBeenCalled());
    expect(unsubscribe.mock.invocationCallOrder[0]).toBeLessThan(request.mock.invocationCallOrder[0]);
    getSubscription.mockResolvedValue(null);
    await push.disablePushNotifications("logout");
    localStorage.setItem("tasktide_username", "bob");
    vi.resetModules();
    const next = await load();
    await next.syncPushSubscription("en", "start");
    expect(request).toHaveBeenLastCalledWith(expect.anything(), expect.objectContaining({ method: "DELETE", body: '{"endpoint":"phone"}' }));
    expect(request).toHaveBeenCalledTimes(2);
    await next.syncPushSubscription("zh");
    expect(request).toHaveBeenCalledTimes(2);
    expect(register).not.toHaveBeenCalled();
  });

  it.each(["rejects", "returns false"])("removes the endpoint and retries the browser when unsubscribe %s", async outcome => {
    if (outcome === "rejects") unsubscribe.mockRejectedValueOnce(Error());
    else unsubscribe.mockResolvedValueOnce(false);
    const push = await load();
    await expect(push.disablePushNotifications()).rejects.toThrow();
    expect(request.mock.calls.map(call => call[1].method)).toEqual(["DELETE"]);
    vi.resetModules();
    await (await load()).syncPushSubscription("en", "start");
    expect(unsubscribe).toHaveBeenCalledTimes(2);
    expect(register).not.toHaveBeenCalled();
  });

  it("treats a false unsubscribe as successful when the subscription is already gone", async () => {
    unsubscribe.mockResolvedValueOnce(false);
    getSubscription.mockResolvedValueOnce(device).mockResolvedValueOnce(null);
    const push = await load();
    await expect(push.disablePushNotifications()).resolves.toBeUndefined();
    expect(request.mock.calls.map(call => call[1].method)).toEqual(["DELETE"]);
  });

  it.each(["off", "logout"] as const)("removes the device again after %s and an unconfirmed registration", async reason => {
    const push = await load();
    unsubscribe.mockRejectedValue(Error("Browser unsubscribe failed"));
    if (reason === "logout") request.mockRejectedValueOnce(Error("Removal failed"));
    await expect(push.disablePushNotifications(reason)).rejects.toThrow();
    if (reason === "logout") localStorage.setItem("tasktide_username", "bob");

    request.mockRejectedValueOnce(Error("Registration response lost"));
    const result = reason === "off" ? push.enablePushNotifications("en") : push.syncPushSubscription("en");
    await expect(result).resolves.toBe("unconfirmed");

    request.mockRejectedValueOnce(Error("Removal response lost"));
    await expect(push.disablePushNotifications(reason)).rejects.toThrow();
    expect(request.mock.calls.map(call => call[1].method)).toEqual(["DELETE", "POST", "DELETE"]);
    expect(localStorage.getItem("tasktide_notification_removal")).toBe(device.endpoint);
  });

  it.each(["success", "failure", "hanging"])("sends a known logout removal synchronously and handles %s", async outcome => {
    const push = await load();
    await push.syncPushSubscription("en");
    request.mockImplementationOnce(() => outcome === "hanging" ? new Promise(() => {})
      : outcome === "failure" ? Promise.reject(Error()) : Promise.resolve(new Response()));
    if (outcome === "failure") unsubscribe.mockRejectedValueOnce(Error());
    const stopped = push.disablePushNotifications("logout");
    expect(request.mock.calls.map(call => call[1].method)).toEqual(["POST", "DELETE"]);
    if (outcome === "failure") await expect(stopped).rejects.toThrow();
    else await stopped;
    expect(request).toHaveBeenCalledTimes(2);
    expect(push.notificationsOff()).toBe(false);
    getSubscription.mockResolvedValue(null);
    localStorage.setItem("tasktide_username", "bob");
    if (outcome === "hanging") {
      getSubscription.mockResolvedValue(device);
      await push.syncPushSubscription("en");
      expect(request.mock.calls[1][1].signal.aborted).toBe(true);
      expect(request.mock.calls.map(call => call[1].method)).toEqual(["POST", "DELETE", "POST"]);
    } else {
      vi.stubGlobal("Notification", { permission: "default" });
      await push.syncPushSubscription("en", "start");
      expect(request.mock.calls.map(call => call[1].method)).toEqual(
        outcome === "failure" ? ["POST", "DELETE", "DELETE"] : ["POST", "DELETE"],
      );
    }
  });

  it.each(["removed", "same endpoint", "other endpoint"])(
    "registers the existing subscription at startup after failed logout unsubscribe with %s",
    async pending => {
      const push = await load();
      await push.syncPushSubscription("en");
      unsubscribe.mockRejectedValue(Error("Browser unsubscribe failed"));
      if (pending !== "removed") request.mockRejectedValueOnce(Error("Removal failed"));
      await expect(push.disablePushNotifications("logout")).rejects.toThrow();
      localStorage.setItem("tasktide_username", "bob");
      if (pending === "other endpoint") {
        getSubscription.mockResolvedValue({ ...device, endpoint: "replacement" });
      }
      vi.resetModules();
      const next = await load();
      let pendingAtPost: string | null | undefined;
      request.mockImplementation(async (_url, options) => {
        if (options.method === "POST") pendingAtPost = localStorage.getItem("tasktide_notification_removal");
        return new Response();
      });
      await expect(next.syncPushSubscription("en", "start")).resolves.toBe("on");
      expect(unsubscribe).toHaveBeenCalledOnce();
      if (pending !== "other endpoint") expect(pendingAtPost).toBeNull();
      expect(request.mock.calls.slice(2).map(([, options]) => [options.method, JSON.parse(options.body).endpoint]))
        .toEqual(pending === "other endpoint"
          ? [["DELETE", "phone"], ["POST", "replacement"]]
          : [["POST", "phone"]]);
    },
  );

  it("still stops the browser when storage throws", async () => {
    const push = await load();
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw Error(); });
    await push.disablePushNotifications();
    await push.syncPushSubscription("en");
    expect(unsubscribe).toHaveBeenCalled();
    expect(register).not.toHaveBeenCalled();
  });

  it("cancels pending removal before registering the same endpoint again", async () => {
    const push = await load();
    request.mockReturnValueOnce(new Promise(() => {}));
    await push.disablePushNotifications();
    await push.enablePushNotifications("en");
    expect(request.mock.calls[0][1].signal.aborted).toBe(true);
    expect(request.mock.calls[1][1].method).toBe("POST");
    vi.resetModules();
    await (await load()).syncPushSubscription("en", "start");
    expect(request.mock.calls.map(call => call[1].method)).toEqual(["DELETE", "POST", "POST"]);
  }, 1500);

  it("does not remove a newly created subscription that reuses a remembered endpoint", async () => {
    const push = await load();
    request.mockRejectedValueOnce(Error());
    await push.disablePushNotifications();
    getSubscription.mockResolvedValueOnce(null);
    request.mockResolvedValueOnce(Response.json({ publicKey: "BElx9y8Pmw4" }));
    await push.enablePushNotifications("en");
    vi.resetModules();
    await (await load()).syncPushSubscription("en", "start");
    expect(request.mock.calls.map(call => call[1].method)).toEqual(["DELETE", undefined, "POST", "POST"]);
  });

  it("does not retry browser cleanup just because the language changed", async () => {
    const push = await load();
    await push.disablePushNotifications();
    await push.syncPushSubscription("zh");
    expect(unsubscribe).toHaveBeenCalledOnce();
  });

  it("logs out without opting out", async () => {
    const push = await load();
    await push.disablePushNotifications("logout");
    localStorage.setItem("tasktide_username", "bob");
    await push.syncPushSubscription("en");
    expect(request.mock.calls.map(call => call[1].method)).toEqual(["DELETE", "POST"]);
  });

  it.each(["off", "account"])("stops before posting when %s changes during registration", async change => {
    const push = await load();
    let finish!: () => void;
    getSubscription.mockReturnValueOnce(new Promise(resolve => { finish = () => resolve(device); }));
    const pending = push.syncPushSubscription("en");
    await vi.waitFor(() => expect(getSubscription).toHaveBeenCalled());
    if (change === "account") localStorage.setItem("tasktide_username", "bob");
    const off = change === "off" && push.disablePushNotifications();
    finish();
    await Promise.all([pending, off]);
    expect(request.mock.calls.some(call => call[1].method === "POST")).toBe(false);
  });

  it("does not wait for a stalled automatic POST before stopping the browser", async () => {
    const push = await load();
    request.mockReturnValueOnce(new Promise(() => {}));
    const pending = push.syncPushSubscription("en");
    await vi.waitFor(() => expect(request).toHaveBeenCalled());
    const stopped = push.disablePushNotifications();
    await vi.waitFor(() => expect(unsubscribe).toHaveBeenCalledOnce());
    await Promise.all([pending, stopped]);
    expect(request.mock.calls.map(call => call[1].method)).toEqual(["POST", "DELETE"]);
  });

  it("does not register a signed-out device", async () => {
    localStorage.removeItem("tasktide_username");
    await (await load()).syncPushSubscription("en");
    expect(register).not.toHaveBeenCalled();
  });

  it("can stop locally when all storage access is blocked", async () => {
    const push = await load();
    vi.spyOn(window, "localStorage", "get").mockImplementation(() => { throw Error(); });
    await push.disablePushNotifications();
    expect(unsubscribe).toHaveBeenCalledOnce();
    await push.syncPushSubscription("en");
    expect(register).not.toHaveBeenCalled();
  });

  it("undoes a POST if another tab turned off while it was pending", async () => {
    const push = await load();
    request.mockImplementationOnce(async () => {
      localStorage.setItem("tasktide_notifications_off", "1");
      return new Response();
    });
    await push.syncPushSubscription("en");
    expect(unsubscribe).toHaveBeenCalled();
    expect(request.mock.calls.map(call => call[1].method)).toEqual(["POST", "DELETE"]);
  });
});
