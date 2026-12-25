// INPUT: delete-confirmation dialog props and optional syllabus delete callback
// OUTPUT: behavior coverage for destructive task confirmation options
// EFFECT: Verifies users can cancel, delete one task, or delete a syllabus batch when available
import { fireEvent, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import i18n from "../src/i18n";
import { ConfirmDeleteDialog } from "../src/components/ConfirmDeleteDialog";
import { readQuestion, renderWithProviders } from "./test-utils";
import { setScreenWidth } from "./setup";

describe("ConfirmDeleteDialog behavior", () => {
  beforeEach(async () => {
    setScreenWidth(1024);
    await i18n.changeLanguage("en");
  });

  it("renders the delete message with the task title", () => {
    renderWithProviders(<ConfirmDeleteDialog open title="Old task" onCancel={vi.fn()} onConfirm={vi.fn()} />);

    expect(screen.getByText('Delete "Old task"?')).toBeInTheDocument();
  });

  it("calls onCancel when Cancel is clicked", async () => {
    const user = userEvent.setup();
    const onCancel = vi.fn();

    renderWithProviders(<ConfirmDeleteDialog open title="Old task" onCancel={onCancel} onConfirm={vi.fn()} />);
    await readQuestion();
    await user.click(screen.getByRole("button", { name: "Cancel" }));

    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("calls onConfirm when Delete is clicked", async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();

    renderWithProviders(<ConfirmDeleteDialog open title="Old task" onCancel={vi.fn()} onConfirm={onConfirm} />);
    await readQuestion();
    await user.click(screen.getByRole("button", { name: "Delete" }));

    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("shows and calls the syllabus delete action when provided", async () => {
    const user = userEvent.setup();
    const onDeleteSyllabus = vi.fn();

    renderWithProviders(
      <ConfirmDeleteDialog
        open
        title="Syllabus task"
        syllabusTaskCount={3}
        onCancel={vi.fn()}
        onConfirm={vi.fn()}
        onDeleteSyllabus={onDeleteSyllabus}
      />
    );
    await readQuestion();
    await user.click(screen.getByRole("button", { name: "Delete all 3 syllabus tasks" }));

    expect(onDeleteSyllabus).toHaveBeenCalledTimes(1);
  });

  it("hides the syllabus delete action when no callback is provided", () => {
    renderWithProviders(<ConfirmDeleteDialog open title="Old task" onCancel={vi.fn()} onConfirm={vi.fn()} />);

    expect(screen.queryByRole("button", { name: /delete all \d+ syllabus tasks/i })).not.toBeInTheDocument();
  });
});

it("shows a plain title in the confirmation message", async () => {
  await i18n.changeLanguage("en");
  renderWithProviders(<ConfirmDeleteDialog open title="**Exam** :red[Friday]" onCancel={vi.fn()} onConfirm={vi.fn()} />);
  expect(screen.getByText('Delete "Exam Friday"?')).toBeInTheDocument();
});

it("ignores the second click of the double click that opened it, for both delete buttons", () => {
  const now = vi.spyOn(performance, "now").mockReturnValue(10_000);
  const onConfirm = vi.fn(), onDeleteSyllabus = vi.fn();
  const dialog = (open: boolean) => <ConfirmDeleteDialog open={open} title="Old task" syllabusTaskCount={3}
    onCancel={vi.fn()} onConfirm={onConfirm} onDeleteSyllabus={onDeleteSyllabus} />;
  const view = renderWithProviders(dialog(false));
  for (const start of [20_000, 40_000]) {
    onConfirm.mockClear();
    onDeleteSyllabus.mockClear();
    now.mockReturnValue(start);
    view.rerender(dialog(true));
    const buttons = [screen.getByRole("button", { name: "Delete" }), screen.getByRole("button", { name: "Delete all 3 syllabus tasks" })];
    now.mockReturnValue(start + 300);
    view.rerender(dialog(true));
    now.mockReturnValue(start + 499);
    buttons.forEach(button => fireEvent.click(button, { detail: 1 }));
    expect(onConfirm).not.toHaveBeenCalled();
    expect(onDeleteSyllabus).not.toHaveBeenCalled();
    now.mockReturnValue(start + 500);
    buttons.forEach(button => fireEvent.click(button, { detail: 1 }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onDeleteSyllabus).toHaveBeenCalledTimes(1);
    view.rerender(dialog(false));
  }
  now.mockRestore();
});

it("accepts a key press right after opening", () => {
  const onConfirm = vi.fn();
  renderWithProviders(<ConfirmDeleteDialog open title="Old task" onCancel={vi.fn()} onConfirm={onConfirm} />);
  fireEvent.click(screen.getByRole("button", { name: "Delete" }), { detail: 0 });
  expect(onConfirm).toHaveBeenCalledTimes(1);
});
