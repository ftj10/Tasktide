const url = (import.meta.env.VITE_API_URL || "/api") + "/user/ai-key";

export type StoredKey = { revision: string; last4: string; savedAt: string; usable: boolean };

export async function loadAiKey(owner: string): Promise<StoredKey | null | undefined> {
  try {
    const response = await fetch(url, {
      method: "GET", credentials: "include", headers: { "x-tasktide-account": encodeURIComponent(owner) },
    });
    if (!response.ok) return;
    const { available, key } = await response.json();
    if (available !== true) return;
    if (key === null || (typeof key?.revision === "string" && typeof key.usable === "boolean" &&
        typeof key.last4 === "string" && key.last4.length === 4 && Number.isFinite(Date.parse(key.savedAt)))) return key;
  } catch {
    return undefined;
  }
}

export async function changeAiKey(owner: string, method: "PUT" | "POST" | "DELETE", revision: string | null, key?: string) {
  try {
    const response = await fetch(url + (method === "POST" ? "/test" : ""), {
      method, credentials: "include",
      headers: { "x-tasktide-account": encodeURIComponent(owner), "Content-Type": "application/json" },
      body: JSON.stringify({ revision, key }),
    });
    if (response.status === 409) return { ok: false, reason: "changed" };
    const data: { key?: StoredKey | null; reason: string | null } = await response.json();
    return { ok: response.ok, reason: data.reason, key: data.key };
  } catch {
    return { ok: false, reason: null };
  }
}

const askReasons = new Set(["wrong_key", "enter_again", "workspace", "no_credit", "busy", "often", "running", "no_model", "declined", "too_long"]);

export async function askClaude(owner: string, revision: string, prompt: string | { role: "user" | "assistant"; content: string }[], signal: AbortSignal): Promise<{ text: string } | { reason: string }> {
  const controller = new AbortController();
  const abort = () => controller.abort();
  const timer = setTimeout(abort, 150000);
  signal.addEventListener("abort", abort);
  try {
    if (signal.aborted) return { reason: "no_answer" };
    const response = await fetch((import.meta.env.VITE_API_URL || "/api") + "/ai/ask", {
      method: "POST", credentials: "include", signal: controller.signal,
      headers: { "x-tasktide-account": encodeURIComponent(owner), "Content-Type": "application/json" },
      body: JSON.stringify(typeof prompt === "string" ? { revision, prompt } : { revision, messages: prompt }),
    });
    if ([401, 403, 409].includes(response.status)) return { reason: "changed" };
    const data = await response.json();
    if (response.status === 200 && typeof data.text === "string" && data.text.trim()) return { text: data.text };
    if ([422, 429].includes(response.status) && askReasons.has(data.reason)) return { reason: data.reason };
    return { reason: "no_answer" };
  } catch {
    return { reason: "no_answer" };
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", abort);
  }
}
