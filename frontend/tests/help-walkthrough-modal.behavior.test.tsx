// INPUT: selected help walkthrough item
// OUTPUT: behavior coverage for walkthrough numbered instructions
// EFFECT: Verifies users can inspect all steps together and close the dialog
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import i18n from "../src/i18n";
import type { HelpCenterItem } from "../src/app/helpCenter";
import { HelpWalkthroughModal } from "../src/components/HelpWalkthroughModal";
import { renderWithProviders } from "./test-utils";
import { setScreenWidth } from "./setup";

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
    expect(screen.getByRole("button")).toHaveAccessibleName(i18n.t("common.close"));
    await userEvent.click(screen.getByRole("button"));
    expect(onClose).toHaveBeenCalledOnce();
  });
});
