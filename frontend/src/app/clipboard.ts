// INPUT: reminder title and note or text to copy
// OUTPUT: formatted reminder text or completion of a clipboard write
// EFFECT: Writes text to the system clipboard when requested
import type { Reminder } from "../types";

export function formatReminderForCopy({ title, content }: Pick<Reminder, "title" | "content">) {
  return content.trim() ? title + "\n\n" + content : title;
}

export async function copyToClipboard(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const previouslyFocused = document.activeElement;
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.readOnly = true;
    textarea.style.cssText = "position: fixed; top: 0; left: 0; opacity: 0";
    textarea.addEventListener("focusin", event => event.stopPropagation());
    document.body.appendChild(textarea);
    try {
      textarea.focus({ preventScroll: true });
      textarea.select();
      if (!document.execCommand("copy")) throw new Error("Copy failed");
    } finally {
      textarea.remove();
      if (previouslyFocused instanceof HTMLElement || previouslyFocused instanceof SVGElement) {
        previouslyFocused.focus({ preventScroll: true });
      }
    }
  }
}
