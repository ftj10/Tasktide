import { act, render } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { NoteMarkup } from "../src/components/NoteMarkup";

const { loaded } = vi.hoisted(() => ({ loaded: vi.fn() }));
vi.mock("react-markdown", async (original) => {
  loaded();
  return original();
});

it("renders ordinary text without loading the parser", async () => {
  const source = "Meet at 10:30\nNote:abc\n3 * 4 = 12";
  const { container } = render(<NoteMarkup source={source} mode="note" />);
  expect(container.textContent).toBe(source);
  await act(() => vi.dynamicImportSettled());
  expect(loaded).not.toHaveBeenCalled();
});

it("shows literal marked text at its source offset until the parser loads", async () => {
  const { container, findByText } = render(<NoteMarkup source={"plain\n**exam**"} mode="note" />);
  expect(container.querySelector('[data-src-start="6"]')).toHaveTextContent("**exam**");
  expect((await findByText("exam")).closest("strong")).toBeInTheDocument();
});
