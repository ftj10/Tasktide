// INPUT: mocked current-user profile responses
// OUTPUT: behavior coverage for admin email page role rendering
// EFFECT: Verifies URL-only broadcast access is limited to admin users
import { screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { renderWithProviders } from "../../tests/test-utils";
import { AdminEmailPage } from "./AdminEmailPage";

function mockProfile(role: "USER" | "ADMIN") {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ role }),
    })
  );
}

describe("AdminEmailPage", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("shows access denied for non-admin", async () => {
    mockProfile("USER");

    renderWithProviders(<AdminEmailPage />);

    expect(await screen.findByText("Access denied")).toBeInTheDocument();
  });

  it.each(["USER", "ADMIN"] as const)("gives the %s page 24px of space on desktop and keeps the phone padding", async role => {
    mockProfile(role);
    const { container } = renderWithProviders(<AdminEmailPage />);
    await screen.findByText(role === "ADMIN" ? "Admin Email Broadcast" : "Access denied");
    const page = container.firstElementChild!;
    const rules = [...document.styleSheets].flatMap(sheet => [...sheet.cssRules]);
    const mediaStyles = (query: string) => rules
      .filter((rule): rule is CSSMediaRule => rule instanceof CSSMediaRule && rule.conditionText === query)
      .flatMap(rule => [...rule.cssRules] as CSSStyleRule[])
      .find(rule => page.matches(rule.selectorText))?.style;
    expect(mediaStyles("(min-width:0px)")?.paddingLeft).toBe("16px");
    const desktop = mediaStyles("(min-width:900px)");
    expect([desktop?.paddingTop, desktop?.paddingLeft, desktop?.paddingRight]).toEqual(["24px", "24px", "24px"]);
  });

  it("renders form for admin", async () => {
    mockProfile("ADMIN");

    renderWithProviders(<AdminEmailPage />);

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Admin Email Broadcast" })).toBeInTheDocument();
    });
    expect(screen.getByRole("textbox", { name: /Subject/ })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: /HTML body/ })).toBeInTheDocument();
  });
});
