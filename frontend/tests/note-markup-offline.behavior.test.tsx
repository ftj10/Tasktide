import { act, render } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { NoteMarkup } from "../src/components/NoteMarkup";

vi.mock("../src/components/NoteMarkupParser", () => { throw new Error("Offline"); });

it("preserves literal text and offsets after a parser chunk failure", async () => {
  const { container } = render(<NoteMarkup source={"line\n**exam**"} mode="note" />);
  await act(() => vi.dynamicImportSettled());
  expect(container.querySelector('[data-src-start="5"]')).toHaveTextContent("**exam**");
});
