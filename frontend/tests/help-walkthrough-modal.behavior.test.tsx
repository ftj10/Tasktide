// INPUT: selected help walkthrough item
// OUTPUT: behavior coverage for walkthrough numbered instructions
// EFFECT: Verifies users can inspect all steps together and close the dialog
import { fireEvent, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import i18n from "../src/i18n";
import type { HelpCenterItem } from "../src/app/helpCenter";
import { HelpWalkthroughModal } from "../src/components/HelpWalkthroughModal";
import { renderWithProviders } from "./test-utils";
import { setScreenWidth } from "./setup";

afterEach(() => vi.restoreAllMocks());

describe("HelpWalkthroughModal behavior", () => {
  beforeEach(async () => {
    setScreenWidth(1024);
    await i18n.changeLanguage("en");
  });

  it("renders null when item is null", () => {
    renderWithProviders(<HelpWalkthroughModal open item={null} onClose={vi.fn()} />);

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it.each([320, 1024])("shows all numbered instructions and only Close at %i px", async width => {
    setScreenWidth(width);
    const item: HelpCenterItem = {
      id: "add-in-week", title: "Add in Week",
      sections: [
        { device: "phone", heading: "Phone", steps: ["Press", "Hold"] },
        { device: "computer", heading: "Computer", steps: ["Click"] },
      ],
    };
    const onClose = vi.fn();
    renderWithProviders(<HelpWalkthroughModal open item={item} onClose={onClose} />);
    const dialog = screen.getByRole("dialog", { name: item.title });
    expect([...dialog.querySelectorAll("ol")].map(list => list.previousElementSibling?.textContent)).toEqual(["Phone", "Computer"]);
    expect(screen.getAllByRole("listitem").map(step => step.textContent)).toEqual(["Press", "Hold", "Click"]);
    expect(dialog.querySelector("img")).toBeNull();
    expect(dialog.querySelector("video")).toBeNull();
    expect(screen.getByRole("button")).toHaveAccessibleName(i18n.t("common.close"));
    await userEvent.click(screen.getByRole("button"));
    expect(onClose).toHaveBeenCalledOnce();
  });
});

it("plays inline only while open and retries a failed clip on item or language change", () => {
  const media = window.matchMedia;
  vi.spyOn(window, "matchMedia").mockImplementation(query =>
    query.includes("reduced-motion") ? { ...media(query), matches: false } : media(query));
  const modal = (id: string, lang: string, open = true) => <HelpWalkthroughModal open={open} onClose={vi.fn()}
    item={{ id, title: id, video: `/help-walkthroughs/${id}-${lang}.mp4`, sections: [{ device: "steps", steps: ["Read me"] }] }} />;
  const { rerender } = renderWithProviders(modal("move-item", "en"));
  const clip = screen.getByLabelText("move-item", { selector: "video" });
  expect(clip).toHaveAttribute("src", "/help-walkthroughs/move-item-en.mp4#t=0.001");
  expect(clip).toMatchObject({ muted: true, autoplay: true, loop: true, playsInline: true, controls: true });
  fireEvent.error(clip);
  expect(document.querySelector("video")).toBeNull();
  expect(screen.getByText("Read me")).toBeVisible();
  rerender(modal("move-item", "zh"));
  fireEvent.error(screen.getByLabelText("move-item", { selector: "video" }));
  rerender(modal("tick-undo", "zh"));
  expect(screen.getByLabelText("tick-undo", { selector: "video" })).toBeVisible();
  rerender(modal("tick-undo", "zh", false));
  expect(document.querySelector("video")).toBeNull();
});

it("shows the first frame paused under the phone heading with reduced motion", () => {
  const item = { id: "add-in-week", title: "Week", video: "/help-walkthroughs/add-in-week-zh.mp4",
    sections: [{ device: "computer", heading: "Computer", steps: ["Click"] }, { device: "phone", heading: "Phone", steps: ["Hold"] }] };
  renderWithProviders(<HelpWalkthroughModal open item={item} onClose={vi.fn()} />);
  const video = screen.getByLabelText("Week", { selector: "video" });
  expect(video).toHaveAttribute("src", item.video + "#t=0.001");
  expect(video).not.toHaveAttribute("autoplay");
  expect(video.nextElementSibling).toBe(screen.getByText("Hold").closest("ol"));
  expect(screen.getByText("Phone").parentElement).toContainElement(video);
  expect(screen.getByText("Computer").parentElement).not.toContainElement(video);
});
