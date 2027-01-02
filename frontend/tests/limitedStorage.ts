import { expect, vi } from "vitest";

export function limitStorage(room: number, unit: "characters" | "bytes" = "characters") {
  const sizeOf = (text: string) => unit === "bytes" && /[\u0100-\uffff]/.test(text) ? 2 * text.length : text.length;
  const used = () => Object.keys(localStorage).reduce((size, key) => size + sizeOf(key) + sizeOf(localStorage.getItem(key)!), 0);
  const limit = used() + room;
  const write = Storage.prototype.setItem;
  return vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (this: Storage, key, value) {
    const old = this.getItem(key);
    const growth = sizeOf(value) + (old === null ? sizeOf(key) : -sizeOf(old));
    if (this === localStorage && used() + growth > limit) throw new DOMException("Full", "QuotaExceededError");
    write.call(this, key, value);
  });
}

export function expectStorageError(action: () => void, message: string) {
  const errors: DOMException[] = [];
  function handle(event: ErrorEvent) {
    if (event.error?.name === "QuotaExceededError" && event.error.message === message) {
      errors.push(event.error);
      event.preventDefault();
    }
  }
  window.addEventListener("error", handle);
  try {
    action();
  } finally {
    window.removeEventListener("error", handle);
  }
  expect(errors.length).toBeGreaterThan(0);
}
