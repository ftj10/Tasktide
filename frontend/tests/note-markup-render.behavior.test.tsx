import { loadNoteMarkupParser } from "../src/components/loadNoteMarkupParser";
import { render } from "@testing-library/react";
import { beforeAll, expect, it } from "vitest";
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
  const source = "<b>x</b>\n> quote\n`code`\n---\n![image](https://example.org/img)\n+ item\n&amp;\n_under_\n::unknown[x]";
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
