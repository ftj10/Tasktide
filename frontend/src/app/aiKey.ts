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
