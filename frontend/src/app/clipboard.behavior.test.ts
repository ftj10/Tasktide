import { expect, it, vi, afterEach } from "vitest";
import { copyToClipboard, formatReminderForCopy } from "./clipboard";

it("copies the title and note separated by a blank line", () => {
  expect(formatReminderForCopy({ title: "Call dentist", content: "Ask about **Friday**" }))
    .toBe("Call dentist\n\nAsk about **Friday**");
});

it("copies only the title for an empty note", () => {
  expect(formatReminderForCopy({ title: "Call dentist", content: "" })).toBe("Call dentist");
});

it("copies only the title for a whitespace-only note", () => {
  expect(formatReminderForCopy({ title: "Call dentist", content: "  \n " })).toBe("Call dentist");
});

it("preserves style marks and surrounding whitespace exactly", () => {
  for (const content of [":red[due] *soon*", "  :red[due] *soon*\n"]) {
    expect(formatReminderForCopy({ title: "Call dentist", content })).toBe("Call dentist\n\n" + content);
  }
});

const writeText = vi.fn<(text: string) => Promise<void>>();

afterEach(() => {
  Reflect.deleteProperty(document, "execCommand");
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  writeText.mockReset();
});

it("writes through the Clipboard API", async () => {
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  writeText.mockResolvedValue(undefined);
  await copyToClipboard("Call dentist");
  expect(writeText).toHaveBeenCalledWith("Call dentist");
});

it("selects the text and uses the copy command when the Clipboard API rejects", async () => {
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  writeText.mockRejectedValue(new Error("Denied"));
  const select = vi.spyOn(HTMLTextAreaElement.prototype, "select");
  const execCommand = vi.fn(() => {
    expect(document.querySelector("textarea")?.value).toBe("Call dentist");
    expect(select).toHaveBeenCalled();
    return true;
  });
  Object.defineProperty(document, "execCommand", { configurable: true, value: execCommand });
  await copyToClipboard("Call dentist");
  expect(execCommand).toHaveBeenCalledWith("copy");
  expect(document.querySelector("textarea")).toBeNull();
});

it("rejects and removes the textarea when the fallback fails", async () => {
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  writeText.mockRejectedValue(new Error("Denied"));
  const execCommand = vi.fn().mockReturnValueOnce(false).mockImplementationOnce(() => {
    throw new Error("Denied");
  });
  Object.defineProperty(document, "execCommand", { configurable: true, value: execCommand });
  for (const message of ["Copy failed", "Denied"]) {
    await expect(copyToClipboard("Call dentist")).rejects.toThrow(message);
    expect(document.querySelector("textarea")).toBeNull();
  }
});
