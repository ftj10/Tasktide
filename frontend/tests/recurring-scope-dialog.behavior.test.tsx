import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import i18n from "../src/i18n";
import { RecurringScopeDialog } from "../src/components/RecurringScopeDialog";
import { readQuestion, renderWithProviders } from "./test-utils";

beforeEach(() => i18n.changeLanguage("en").then(() => undefined));

it("applies an edit to this day only", async () => {
  const onChoose = vi.fn();
  renderWithProviders(<RecurringScopeDialog open onChoose={onChoose} onCancel={vi.fn()} />);
  await readQuestion();
  await userEvent.click(screen.getByRole("button", { name: "This day only" }));
  expect(onChoose).toHaveBeenCalledWith("single");
});

it("handles the Entire series choice", async () => {
  const onChoose = vi.fn();
  const onCancel = vi.fn();
  renderWithProviders(<RecurringScopeDialog open onChoose={onChoose} onCancel={onCancel} />);
  await readQuestion();
  await userEvent.click(screen.getByRole("button", { name: "Entire series" }));
  expect(onChoose).toHaveBeenCalledWith("series");
});

it("handles the Cancel choice", async () => {
  const onChoose = vi.fn();
  const onCancel = vi.fn();
  renderWithProviders(<RecurringScopeDialog open onChoose={onChoose} onCancel={onCancel} />);
  await readQuestion();
  await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(onCancel).toHaveBeenCalledOnce();
  expect(onChoose).not.toHaveBeenCalled();
});
