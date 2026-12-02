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
    const textarea = document.createElement("textarea");
    textarea.value = text;
    document.body.appendChild(textarea);
    try {
      textarea.select();
      if (!document.execCommand("copy")) throw new Error("Copy failed");
    } finally {
      textarea.remove();
    }
  }
}
