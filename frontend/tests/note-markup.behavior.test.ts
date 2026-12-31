import { expect, it } from "vitest";
import * as markup from "../src/app/noteMarkup";

it("removes bold markers", () => {
  expect(markup.toPlainText("**a**")).toBe("a");
});

it("removes italic markers", () => {
  expect(markup.toPlainText("*a*")).toBe("a");
});

it("removes strike markers", () => {
  expect(markup.toPlainText("~~a~~")).toBe("a");
});

it("removes a color directive", () => {
  expect(markup.toPlainText(":red[a]")).toBe("a");
});

it("removes nested color and bold markers", () => {
  expect(markup.toPlainText("**:blue[a]**")).toBe("a");
});

it("shows the label of a link", () => {
  expect(markup.toPlainText("[x](https://y)")).toBe("x");
});

it("removes list markers", () => {
  expect(markup.toPlainText("- [ ] a\n* b")).toBe("a\nb");
});

it("keeps unsupported text literal", () => {
  const source = ":pink[a] Note:abc 10:30\n# h\n1. x";
  expect(markup.toPlainText(source)).toBe(source);
});

it("defines the six note colors", () => {
  expect([...markup.NOTE_COLORS].sort()).toEqual(["blue", "gray", "green", "orange", "purple", "red"]);
});

it("handles first checklist line removal", () => {
  expect(markup.removeChecklistLine("- [ ] a\nb", 3)).toBe("b");
});

it("handles middle checklist line removal", () => {
  expect(markup.removeChecklistLine("a\n- [ ] b\nc", 6)).toBe("a\nc");
});

it("handles last checklist line removal", () => {
  expect(markup.removeChecklistLine("a\n- [ ] b", 8)).toBe("a");
});

it("handles CRLF checklist line removal", () => {
  expect(markup.removeChecklistLine("a\r\n- [ ] b\r\nc", 7)).toBe("a\r\nc");
});

it("preserves lines without a checkbox", () => {
  expect(markup.removeChecklistLine("a\nb", 2)).toBe("a\nb");
});

it("wraps selected text", () => {
  expect(markup.wrapSelection("abcd", 1, 3, "**")).toEqual({
    text: "a**bc**d", selectionStart: 3, selectionEnd: 5,
  });
});

it("inserts paired markers at an empty selection", () => {
  expect(markup.wrapSelection("ab", 1, 1, "**")).toEqual({
    text: "a****b", selectionStart: 3, selectionEnd: 3,
  });
});

it("preserves literal constructs containing inline markers", () => {
  const source = ":pink[**x**]\n- [x] *done*\n![picture](https://example.org/a)";
  expect(markup.toPlainText(source)).toBe(source);
});

it("leaves a checklist unchanged when the offset is outside the source", () => {
  const source = "- [ ] keep";
  expect(markup.removeChecklistLine(source, -1)).toBe(source);
  expect(markup.removeChecklistLine(source, source.length + 1)).toBe(source);
});

it("keeps spaced horizontal rules literal beside bullets", () => {
  expect(markup.toPlainText("- a\n- - -\n* * *")).toBe("a\n- - -\n* * *");
});

it("removes a checklist line separated by carriage returns in pasted notes", () => {
  expect(markup.removeChecklistLine("before\r- [ ] pack\rafter", 7)).toBe("before\rafter");
});

it.each(["\n", "\r\n", "\r"])("removes a checklist explanation through its last line with %j", newline => {
  const item = ["- [ ] pack", "> bring", "> **water**"].join(newline);
  const prefix = "keep" + newline;
  expect(markup.removeChecklistLine(item, 0)).toBe("");
  expect(markup.removeChecklistLine(prefix + item, prefix.length)).toBe("keep");
  expect(markup.removeChecklistLine(prefix + item + newline + ">50", prefix.length)).toBe(prefix + ">50");
  expect(markup.removeChecklistLine(item + newline + newline + "> detached", 0)).toBe(newline + "> detached");
  expect(markup.removeChecklistLine("- [ ] " + newline + "> unattached", 0)).toBe("> unattached");
});

it.each(["\n", "\r\n", "\r"])("removes lone quote lines within a checklist explanation with %j", newline => {
  const item = ["- [ ] Pack", "> First", ">", "> Second"].join(newline);
  expect(markup.removeChecklistLine(item, 0)).toBe("");
  for (const literal of [">50 people", ">no space"]) {
    expect(markup.removeChecklistLine(item + newline + literal, 0)).toBe(literal);
  }
  expect(markup.removeChecklistLine(["- [ ] Pack", ">", "> Standalone"].join(newline), 0)).toBe(">" + newline + "> Standalone");
});
