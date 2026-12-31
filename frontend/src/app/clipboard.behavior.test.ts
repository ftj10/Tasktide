import { createElement } from "react";
import Dialog from "@mui/material/Dialog";
import { render, screen } from "@testing-library/react";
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

it.each([true, false])("copies without the Clipboard API and restores focus (dialog %s)", async inDialog => {
  vi.stubGlobal("navigator", {});
  const button = createElement("button", null, "Copy");
  render(inDialog ? createElement(Dialog, { open: true }, button) : button);
  const trigger = screen.getByRole("button", { name: "Copy" });
  trigger.focus();
  expect(trigger).toHaveFocus();

  const select = HTMLTextAreaElement.prototype.select;
  vi.spyOn(HTMLTextAreaElement.prototype, "select").mockImplementation(function (this: HTMLTextAreaElement) {
    if (document.activeElement !== this) this.focus();
    select.call(this);
  });
  const focus = vi.spyOn(HTMLElement.prototype, "focus");
  const text = "Call dentist\n\nAsk about Friday";
  const execCommand = vi.fn(() => {
    const textarea = document.querySelector("textarea");
    if (!textarea || document.activeElement !== textarea || textarea.value !== text ||
      textarea.selectionStart !== 0 || textarea.selectionEnd !== text.length) return false;
    expect(textarea).toHaveAttribute("readonly");
    expect(textarea.style.position).toBe("fixed");
    return true;
  });
  Object.defineProperty(document, "execCommand", { configurable: true, value: execCommand });

  await copyToClipboard(text);

  expect(execCommand).toHaveBeenCalledWith("copy");
  expect(focus.mock.calls).toEqual([[{ preventScroll: true }], [{ preventScroll: true }]]);
  expect(trigger).toHaveFocus();
  expect(document.querySelector("textarea")).toBeNull();
});

it("rejects and removes the textarea when the fallback fails", async () => {
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  writeText.mockRejectedValue(new Error("Denied"));
  const execCommand = vi.fn().mockReturnValueOnce(false).mockImplementationOnce(() => {
    throw new Error("Denied");
  });
  Object.defineProperty(document, "execCommand", { configurable: true, value: execCommand });
  render(createElement("button", null, "Copy"));
  const trigger = screen.getByRole("button", { name: "Copy" });
  trigger.focus();
  for (const message of ["Copy failed", "Denied"]) {
    await expect(copyToClipboard("Call dentist")).rejects.toThrow(message);
    expect(document.querySelector("textarea")).toBeNull();
    expect(trigger).toHaveFocus();
  }
});
