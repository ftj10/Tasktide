import { readFileSync } from "node:fs";
import { loadNoteMarkupParser } from "../src/components/loadNoteMarkupParser";
import "../src/i18n";
import userEvent from "@testing-library/user-event";
import { fireEvent, render } from "@testing-library/react";
import { beforeAll, expect, it, vi } from "vitest";
import { NOTE_COLORS } from "../src/app/noteMarkup";
import { NoteMarkup } from "../src/components/NoteMarkup";

beforeAll(async () => { await loadNoteMarkupParser(); });

it("preserves ordinary note text and single line breaks", () => {
  const source = "# b\n1. c\nline one\nline two\n10:30 Note:abc";
  const { container } = render(<NoteMarkup source={source} mode="note" />);
  expect(container.textContent).toBe(source);
  expect(container.querySelector("ul, h1, ol")).toBeNull();
  expect(getComputedStyle(container.firstElementChild!).whiteSpace).toBe("pre-wrap");
});

it("renders consecutive dash bullets as a list", () => {
  const { container } = render(<NoteMarkup source={"- a\n- b"} mode="note" />);
  expect(Array.from(container.querySelectorAll("ul > li"), (item) => item.textContent)).toEqual(["a", "b"]);
});

it("renders bold, italic and double-tilde strike", () => {
  const { container } = render(<NoteMarkup source="**bold** *italic* ~~strike~~" mode="note" />);
  expect(container.querySelector("strong")).toHaveTextContent("bold");
  expect(container.querySelector("em")).toHaveTextContent("italic");
  expect(container.querySelector("del")).toHaveTextContent("strike");
});

it("renders the six named colors", () => {
  for (const name of NOTE_COLORS) {
    const { getByText, unmount } = render(<NoteMarkup source={`:${name}[sample]`} mode="note" />);
    expect(getByText("sample").closest("[style]")?.getAttribute("style")).toContain(`var(--note-${name})`);
    unmount();
  }
});

it("keeps unknown directives and ordinary colons literal", () => {
  const source = ":pink[**x**] :red Note:abc 10:30 a:b";
  const { container } = render(<NoteMarkup source={source} mode="note" />);
  expect(container.textContent).toBe(source);
  expect(container.querySelector("strong")).toBeNull();
});

it("renders only inline styles in titles", () => {
  const { container } = render(<NoteMarkup source="- **Exam** :red[Friday] [site](https://x.test)" mode="title" />);
  expect(container.querySelector("p, ul, a")).toBeNull();
  expect(container.textContent).toBe("- Exam Friday [site](https://x.test)");
  expect(container.querySelector("strong")).toHaveTextContent("Exam");
});

it("keeps raw HTML and unsupported Markdown literal", () => {
  const source = "<b>x</b>\n\n> quote\n`code`\n---\n![image](https://example.org/img)\n+ item\n&amp;\n_under_\n::unknown[x]";
  const { container } = render(<NoteMarkup source={source} mode="note" />);
  expect(container.textContent).toBe(source);
  expect(container.querySelector("b, blockquote, code, hr, img, a, ul, em")).toBeNull();
});

it("opens allowed links safely and preserves invalid destinations literally", () => {
  const source = "[a](http://example.org) https://example.org [mail](mailto:a@example.org) [x](javascript:alert(1)) [y](/local) www.example.org";
  const { container } = render(<NoteMarkup source={source} mode="note" />);
  const links = Array.from(container.querySelectorAll("a"));
  expect(links.map(link => link.getAttribute("href"))).toEqual(["http://example.org", "https://example.org", "mailto:a@example.org"]);
  for (const link of links) {
    expect(link.target).toBe("_blank");
    expect(link.rel).toBe("noopener noreferrer");
  }
  expect(container.textContent).toContain("[x](javascript:alert(1)) [y](/local) www.example.org");
});

it("renders disabled checkboxes with styled labels and keeps checked items literal", () => {
  const { container, getByRole } = render(<NoteMarkup source={"* bullet\n- [ ] **Pack**\n- [x] *done*"} mode="note" />);
  expect(getByRole("checkbox", { name: "Pack" })).toBeDisabled();
  expect(getByRole("checkbox", { name: "Pack" }).closest("li")?.querySelector("strong")).toHaveTextContent("Pack");
  expect(container.querySelectorAll("li")).toHaveLength(2);
  expect(container.textContent).toContain("- [x] *done*");
});

it("maps every rendered text node to its UTF-16 offset in the stored source", () => {
  const source = " 😀 **one** :blue[*two*]  \r\n\r\n- [ ] [three](https://example.org)\n- :pink[four]\n- [x] *five*";
  const { container } = render(<NoteMarkup source={source} mode="note" />);
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const text = walker.currentNode;
    const start = text.parentElement?.getAttribute("data-src-start");
    expect(start, text.textContent ?? "").toMatch(/^\d+$/);
    const value = text.textContent!;
    expect(source.slice(Number(start), Number(start) + value.length)).toBe(value);
    if (/\w/.test(value)) expect(Number(start)).toBe(source.indexOf(value));
  }
  expect(container.textContent).toContain(" 😀 one two  \r\n");
});

it("preserves punctuation around non-link domains alongside markup", () => {
  const source = "**Read** }www.example.org and :pink[x]";
  const { container } = render(<NoteMarkup source={source} mode="note" />);
  expect(container.textContent).toBe("Read }www.example.org and :pink[x]");
  expect(container.querySelector("a")).toBeNull();
});

it("keeps spaced horizontal rules literal between list items", () => {
  const { container } = render(<NoteMarkup source={"- first\n- - -\n* * *\n* last"} mode="note" />);
  expect(Array.from(container.querySelectorAll("li"), item => item.textContent)).toEqual(["first", "last"]);
  expect(container.textContent).toContain("- - -\n* * *");
});

it("keeps styles that start and end on different lines literal", () => {
  const source = "**first\nsecond**\n:red[third\nfourth]";
  const { container } = render(<NoteMarkup source={source} mode="note" />);
  expect(container.textContent).toBe(source);
  expect(container.querySelector("strong, [style*='color']")).toBeNull();
});

it("folds a bullet explanation until its button is pressed", async () => {
  const { getByRole, container } = render(<NoteMarkup source={"- Lesson\n> Why."} mode="note" />);
  expect(getByRole("listitem")).toHaveTextContent("Lesson");
  expect(container).not.toHaveTextContent("Why.");
  const button = getByRole("button", { name: "Explanation", expanded: false });
  await userEvent.click(button);
  expect(button).toHaveAttribute("aria-expanded", "true");
  expect(container).toHaveTextContent("Why.");
  expect(container).not.toHaveTextContent("> Why.");
});

it("folds a quote directly after literal HTML and opens it by keyboard", async () => {
  const user = userEvent.setup();
  const { container, getByRole } = render(<NoteMarkup source={"<b>x</b>\n> quote"} mode="note" />);
  expect(container.textContent).toBe("<b>x</b>");
  await user.tab();
  expect(getByRole("button", { name: "Explanation" })).toHaveFocus();
  await user.keyboard("{Enter}");
  expect(container).toHaveTextContent("quote");
  await user.keyboard("{Enter}");
  expect(container).not.toHaveTextContent("quote");
});

it("leaves unattached runs, missing spaces, empty labels and titles literal", () => {
  const source = "> start\n> next\ntext\n  \n> detached\n> still detached\ntext\n>50 people\n>no space";
  const { container, rerender } = render(<NoteMarkup source={source} mode="note" />);
  expect(container.textContent).toBe(source);
  rerender(<NoteMarkup source={"- \n> empty\n- [ ] \n> blank"} mode="note" />);
  expect(container).toHaveTextContent("> empty");
  expect(container).toHaveTextContent("> blank");
  rerender(<NoteMarkup source={"name\n> **why**"} mode="title" />);
  expect(container.textContent).toBe("name\n> why");
  expect(container.querySelector("button")).toBeNull();
});

it("keeps explanations inside one list and maps each styled line to its original offset", async () => {
  const source = "😀\r\n* one\r\n> **bold**\r> :blue[blue]\n> [link](https://example.org)\n- [ ] two\n> second\n- three\n- [x] *literal*\n> last\nend";
  const { container, getAllByRole, getByRole, getByText } = render(<NoteMarkup source={source} mode="note" />);
  expect(getAllByRole("list")).toHaveLength(1);
  expect(getAllByRole("listitem")).toHaveLength(3);
  expect(getByText("- [x] *literal*")).toBeVisible();
  const buttons = getAllByRole("button", { name: "Explanation" });
  expect(buttons).toHaveLength(3);
  for (const button of buttons) await userEvent.click(button);
  expect(getByText("bold").closest("strong")).toBeInTheDocument();
  expect(getByText("blue").closest("[style]")?.getAttribute("style")).toContain("var(--note-blue)");
  expect(getByRole("link")).toHaveAttribute("href", "https://example.org");
  expect(getAllByRole("listitem")[0]).toHaveTextContent("bold blue link");
  expect(getAllByRole("listitem")[1]).toHaveTextContent("second");
  expect(getByText("last")).toBeVisible();
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode;
    const start = node.parentElement!.dataset.srcStart;
    expect(start).toMatch(/^\d+$/);
    expect(source.slice(Number(start), Number(start) + node.textContent!.length)).toBe(node.textContent);
  }
});

it("only toggles from the line on touch and leaves selection, links and boxes alone", () => {
  const tick = vi.fn();
  const source = "- [ ] **Read** [here](https://example.org)\n> Reason";
  const { getByRole, getByText } = render(<NoteMarkup source={source} mode="note" onToggleCheckbox={tick} />);
  const label = getByText("Read");
  const button = getByRole("button", { name: "Explanation" });
  fireEvent.click(label);
  expect(button).toHaveAttribute("aria-expanded", "false");
  const original = window.matchMedia;
  const media = vi.spyOn(window, "matchMedia").mockImplementation(query => ({
    ...original(query), matches: query !== "(hover: hover) and (pointer: fine)",
  }));
  const selection = window.getSelection()!;
  try {
    fireEvent.click(label);
    expect(button).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(getByText("Reason"));
    fireEvent.click(getByText("here"));
    expect(button).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(getByRole("checkbox"));
    expect(tick).toHaveBeenCalledWith(0);
    expect(button).toHaveAttribute("aria-expanded", "true");
    selection.selectAllChildren(label);
    fireEvent.click(label);
    expect(button).toHaveAttribute("aria-expanded", "true");
    selection.removeAllRanges();
    fireEvent.click(button);
    expect(button).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(label);
    fireEvent.click(label);
    expect(button).toHaveAttribute("aria-expanded", "false");
  } finally {
    selection.removeAllRanges();
    media.mockRestore();
  }
});

it("defines the arrow, visible focus and coarse pointer targets", () => {
  const style = document.createElement("style");
  style.textContent = readFileSync("src/components/NoteMarkup.css", "utf8");
  document.head.append(style);
  try {
    const rules = Array.from(style.sheet!.cssRules);
    const rule = (selector: string, inRules = rules) => inRules
      .filter((entry): entry is CSSStyleRule => entry.type === CSSRule.STYLE_RULE)
      .find(entry => entry.selectorText === selector)?.style;
    const row = ".note-explained-line";
    const button = row + " button";
    const arrow = rule(button + "::before");
    expect(arrow?.getPropertyValue("content")).toBe('""');
    const outline = rule(button + ":focus-visible")?.getPropertyValue("outline");
    expect(outline).toMatch(/^[1-9]\d*px solid currentColor$/i);
    const coarse = rules
      .filter((entry): entry is CSSMediaRule => entry.type === CSSRule.MEDIA_RULE)
      .filter(entry => entry.media.mediaText === "(pointer: coarse)")
      .flatMap(entry => Array.from(entry.cssRules));
    expect(rule(row)?.getPropertyValue("min-height")).toBe("");
    expect(rule(row, coarse)?.getPropertyValue("min-height")).toBe("44px");
    expect(rule(row, coarse)?.getPropertyValue("align-content")).toBe("center");
    expect(rule(button)?.getPropertyValue("height")).toBe("1lh");
    expect(rule(button)?.getPropertyValue("width")).toBe("var(--arrow-size)");
    expect(rule(button + "::after")).toBeUndefined();
    expect(rule(button + "::after", coarse)).toBeUndefined();
    expect(rule(".note-explanation")?.getPropertyValue("border-inline-start")).toMatch(/currentColor/i);
  } finally {
    style.remove();
  }
});

it("keeps the same explanations open when an earlier checkbox disappears", () => {
  const remaining = "- same\n> first\n- same\n> second\nplain\n> third";
  const { getAllByRole, getByText, queryByText, rerender } = render(
    <NoteMarkup source={"- [ ] tick\n> gone\n" + remaining} mode="note" />
  );
  const buttons = getAllByRole("button");
  for (const index of [0, 2, 3]) fireEvent.click(buttons[index]);
  rerender(<NoteMarkup source={remaining} mode="note" />);
  expect(queryByText("first")).toBeNull();
  expect(getByText("second")).toBeVisible();
  expect(getByText("third")).toBeVisible();
});

it("ignores the second click of a quick tap on the line", () => {
  const original = window.matchMedia;
  const media = vi.spyOn(window, "matchMedia").mockImplementation(query => ({ ...original(query), matches: false }));
  try {
    const { getByText, getByRole } = render(<NoteMarkup source={"Lesson\n> Why"} mode="note" />);
    const text = getByText("Lesson");
    const button = getByRole("button", { name: "Explanation" });
    fireEvent.click(text, { detail: 1 });
    fireEvent.click(text, { detail: 2 });
    expect(button).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(text, { detail: 1 });
    expect(button).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(button, { detail: 2 });
    expect(button).toHaveAttribute("aria-expanded", "true");
  } finally {
    media.mockRestore();
  }
});

it.each([">50 people", ">no space"])("keeps blank quoted lines and leaves %s visible", suffix => {
  const source = "On Monday Ann wrote:\n> Hi\r\n>\r> **Thanks**\n" + suffix;
  const { getByRole, getByText } = render(<NoteMarkup source={source} mode="note" />);
  fireEvent.click(getByRole("button", { name: "Explanation" }));
  const thanks = getByText("Thanks");
  expect(thanks.closest(".note-explanation")?.textContent).toBe("Hi\r\n\rThanks");
  expect(thanks).toHaveAttribute("data-src-start", String(source.indexOf("Thanks")));
  expect(getByText(suffix)).toBeVisible();
});

it("keeps a standalone greater-than sign literal", () => {
  const source = "Lesson\n>\n> Not attached";
  const { container, queryByRole } = render(<NoteMarkup source={source} mode="note" />);
  expect(queryByRole("button")).toBeNull();
  expect(container.textContent).toBe(source);
});

it("starts closed after remount and leaves browser storage untouched", () => {
  const snapshot = () => [JSON.stringify(localStorage), JSON.stringify(sessionStorage)];
  const before = snapshot();
  const note = <NoteMarkup source={"Lesson\n> Why"} mode="note" />;
  const first = render(note);
  fireEvent.click(first.getByRole("button", { name: "Explanation" }));
  expect(first.getByText("Why")).toBeVisible();
  first.unmount();
  const next = render(note);
  expect(next.getByRole("button", { name: "Explanation", expanded: false })).toBeVisible();
  expect(next.queryByText("Why")).toBeNull();
  expect(snapshot()).toEqual(before);
});
