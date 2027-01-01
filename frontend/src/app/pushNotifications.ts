// INPUT: browser notification APIs plus authenticated backend endpoints
// OUTPUT: service-worker registration and push-subscription helpers
// EFFECT: Connects the signed-in planner session to background push notifications on desktop browsers and supported mobile installs
import { getAuthGeneration, getUsername } from "./storage";

const API_URL = import.meta.env.VITE_API_URL || "/api";
const PUSH_SW_PATH = "/push-sw.js";

function shouldRegisterPushServiceWorker() {
  return (
    import.meta.env.PROD ||
    import.meta.env.MODE === "test" ||
    import.meta.env.VITE_ENABLE_DEV_SERVICE_WORKER === "true"
  );
}

// INPUT: none
// OUTPUT: push support flag
// EFFECT: Detects whether the current browser can receive background Web Push through a service worker
export function supportsPushNotifications() {
  return (
    typeof window !== "undefined" &&
    shouldRegisterPushServiceWorker() &&
    "Notification" in window &&
    "serviceWorker" in navigator &&
    "PushManager" in window
  );
}

export const NOTIFICATIONS_OFF = "tasktide_notifications_off";
const PENDING = "tasktide_notification_removal";
const fallback = new Map<string, string | null>();
let queue = Promise.resolve();
let removal: { endpoint: string; controller: AbortController } | undefined;
let lastZone: string | undefined;
let lastEndpoint: string | undefined;
let choice = 0;
let registering: AbortController | undefined;

async function registrationRequest<T>(send: (signal: AbortSignal) => Promise<T>) {
  const controller = new AbortController();
  registering = controller;
  const cancelled = new Promise<undefined>(resolve => {
    controller.signal.addEventListener("abort", () => resolve(undefined), { once: true });
  });
  try {
    return await Promise.race([send(controller.signal), cancelled]);
  } catch {
    return undefined;
  } finally {
    registering = undefined;
  }
}

function read(key: string) {
  if (fallback.has(key)) return fallback.get(key);
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function remember(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
    fallback.delete(key);
  } catch {
    fallback.set(key, value);
  }
}

export function notificationsOff() {
  return read(NOTIFICATIONS_OFF) === "1";
}

function enqueue<T>(operation: () => Promise<T>) {
  const result = queue.then(operation);
  queue = result.then(() => {}, () => {});
  return result;
}

function forgetRemoval(endpoint: string) {
  if (removal?.endpoint === endpoint) {
    removal.controller.abort();
    removal = undefined;
  }
  if (read(PENDING) === endpoint) remember(PENDING, null);
}

function removeFromServer(endpoint: string) {
  removal?.controller.abort();
  const controller = new AbortController();
  removal = { endpoint, controller };
  void requestOk("/notifications/subscriptions", {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ endpoint }),
    signal: controller.signal,
  }).then(() => {
    if (!controller.signal.aborted && read(PENDING) === endpoint) remember(PENDING, null);
  }).catch(() => {}).finally(() => {
    if (removal?.controller === controller) removal = undefined;
  });
}

function currentRegistration() {
  return supportsPushNotifications() ? navigator.serviceWorker.getRegistration(PUSH_SW_PATH) : undefined;
}

export async function currentPushEndpoint() {
  const registration = await currentRegistration();
  return (await registration?.pushManager.getSubscription())?.endpoint;
}

async function stopDevice(retry = false, sentEndpoint?: string) {
  lastZone = undefined;
  lastEndpoint = undefined;
  const registration = await currentRegistration();
  const subscription = await registration?.pushManager.getSubscription();
  if (subscription) {
    const { endpoint } = subscription;
    const remove = endpoint !== sentEndpoint;
    if (remove) remember(PENDING, endpoint);
    try {
      if (!await subscription.unsubscribe() && await registration?.pushManager.getSubscription()) {
        throw new Error("Could not stop notifications");
      }
    } finally {
      if (remove) removeFromServer(endpoint);
    }
  } else if (retry) {
    const endpoint = read(PENDING);
    if (endpoint) removeFromServer(endpoint);
  }
}

export function disablePushNotifications(reason: "off" | "logout" = "off") {
  choice++;
  if (reason === "off") remember(NOTIFICATIONS_OFF, "1");
  const endpoint = reason === "logout" ? lastEndpoint : undefined;
  lastEndpoint = undefined;
  if (endpoint) {
    remember(PENDING, endpoint);
    removeFromServer(endpoint);
  }
  registering?.abort();
  return enqueue(() => stopDevice(false, endpoint));
}

export type NotificationState = "checking" | "on" | "off" | "unsupported" | "denied" | "unconfirmed" | "enableError" | "disableError";

export function deviceState(): NotificationState {
  if (typeof Notification === "undefined") return "unsupported";
  if (Notification.permission === "denied") return "denied";
  if (!supportsPushNotifications() && Notification.permission !== "granted") return "unsupported";
  if (notificationsOff() || Notification.permission !== "granted") return "off";
  return supportsPushNotifications() ? "checking" : "on";
}

export function enablePushNotifications(locale: string) {
  const permission = Notification.permission === "granted"
    ? Promise.resolve(Notification.permission) : Notification.requestPermission();
  return syncPushSubscription(locale, "enable", permission);
}

export function syncPushSubscription(locale: string, reason: "start" | "sync" | "focus" | "enable" = "sync",
  permission?: Promise<NotificationPermission>) {
  if (reason !== "start" && !permission && notificationsOff()) return Promise.resolve("off" as const);
  const owner = getUsername();
  const generation = getAuthGeneration();
  const intent = reason === "enable" ? ++choice : choice;
  const current = () => !!owner && generation === getAuthGeneration() && owner === getUsername() && intent === choice;
  const active = () => current() && !notificationsOff();

  return enqueue(async (): Promise<NotificationState> => {
    if (!current()) return "off";
    if (permission) {
      const granted = Notification.permission === "granted" ? "granted" : await permission;
      if (!current()) return "off";
      if (granted !== "granted") return granted === "denied" ? "denied" : "enableError";
      remember(NOTIFICATIONS_OFF, null);
    }
    if (reason === "start" && notificationsOff()) {
      await stopDevice(true);
      return deviceState();
    }
    const pending = reason === "start" ? read(PENDING) : undefined;
    const state = deviceState();
    if (state !== "checking") {
      if (pending) removeFromServer(pending);
      lastZone = undefined;
      return state;
    }
    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
    if (reason === "focus" && timezone === lastZone) return "on";
    lastZone = undefined;
    const registration = await navigator.serviceWorker.register(PUSH_SW_PATH);
    if (!active()) return "off";
    let subscription = await registration.pushManager.getSubscription();
    if (!active()) return "off";
    if (pending && pending !== subscription?.endpoint) removeFromServer(pending);
    if (!subscription) {
      const key = await registrationRequest(loadPushPublicKey);
      if (!active()) return "off";
      if (!key) return "unconfirmed";
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(key),
      });
    }
    if (!active()) {
      if (intent === choice && notificationsOff()) await stopDevice();
      return "off";
    }
    forgetRemoval(subscription.endpoint);
    const { endpoint, expirationTime } = subscription;
    const keys = subscription.toJSON().keys;
    const confirmed = await registrationRequest(signal => requestOk("/notifications/subscriptions", {
      signal,
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        endpoint, expirationTime, keys,
        timezone,
        locale: locale.startsWith("zh") ? "zh" : "en",
        userAgent: navigator.userAgent,
      }),
    }));
    if (!active()) {
      if (intent === choice && notificationsOff()) await stopDevice();
      return "off";
    }
    if (!confirmed) return "unconfirmed";
    lastEndpoint = endpoint;
    lastZone = timezone;
    return "on";
  });
}

async function loadPushPublicKey(signal: AbortSignal) {
  const response = await requestOk("/notifications/public-key", { signal });
  const payload = (await response.json()) as { publicKey: string };
  return payload.publicKey;
}

async function requestOk(path: string, options: RequestInit) {
  const response = await fetch(`${API_URL}${path}`, { ...options, credentials: "include" });
  if (!response.ok) throw new Error("Network response was not ok");
  return response;
}

function urlBase64ToUint8Array(base64String: string) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const safeBase64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(safeBase64);
  return Uint8Array.from(rawData, (char) => char.charCodeAt(0));
}
