import { render, screen } from "@testing-library/react";
import { ThemeProvider } from "@mui/material";
import { expect, it } from "vitest";
import { lookThemes } from "../src/app/theme";
import { PlanPicture } from "../src/components/PlanPicture";
import i18n from "../src/i18n";

it("reserves desktop space for the date and waits for a wide layout to show the cloud", () => {
  const date = "Wednesday, September 30, 2026";
  const { container } = render(<ThemeProvider theme={lookThemes.day}>
    <PlanPicture date={date} done={0} total={1} open={1}/>
  </ThemeProvider>);
  const dateLine = screen.getByText(date);
  const cloud = container.querySelector("rect")!.parentElement!;
  const rules = [...document.styleSheets].flatMap(sheet => [...sheet.cssRules])
    .filter((rule): rule is CSSMediaRule => rule instanceof CSSMediaRule);
  function desktopStyles(element: Element, width: number, property: string) {
    return rules.filter(rule => rule.conditionText === `(min-width:${width}px)`)
      .flatMap(rule => [...rule.cssRules]).filter((rule): rule is CSSStyleRule => rule instanceof CSSStyleRule && element.matches(rule.selectorText))
      .map(rule => rule.style.getPropertyValue(property)).filter(Boolean);
  }
  expect(desktopStyles(dateLine, 900, "max-width")).toContain("60%");
  expect(desktopStyles(dateLine, 900, "white-space")).not.toContain("nowrap");
  expect(desktopStyles(cloud, 900, "display")).not.toContain("block");
  expect(desktopStyles(cloud, 1200, "display")).toContain("block");
});

it("enables the boat animation, water movement and star fades only with no motion preference", () => {
  const { container } = render(<ThemeProvider theme={lookThemes.night}>
    <PlanPicture date="Wednesday, September 30, 2026" done={1} total={2} open={1}/>
  </ThemeProvider>);
  const rules = [...document.styleSheets].flatMap(sheet => [...sheet.cssRules]);
  for (const [selector, property] of [[".plan-boat", "animation"], [".plan-water", "transition"], ["[data-lit] circle", "transition"], [".plan-flag", "transition"]]) {
    const target = container.querySelector(selector)!;
    const moves = (rule: CSSRule) => rule instanceof CSSStyleRule && target.matches(rule.selectorText) &&
      rule.style.getPropertyValue(property);
    expect(rules.some(moves)).toBe(false);
    const media = rules.filter((rule): rule is CSSMediaRule => rule instanceof CSSMediaRule && [...rule.cssRules].some(moves));
    expect(media.map(rule => rule.conditionText)).toEqual(["(prefers-reduced-motion: no-preference)"]);
  }
});

it.each([0, 1, 5, 12])("shows each finish for %i tasks without remounting the boat", async total => {
  await i18n.changeLanguage("en");
  const date = "Wednesday, September 30, 2026";
  const picture = (done: number, look: "day" | "night") => <ThemeProvider theme={lookThemes[look]}>
    <PlanPicture date={date} done={done} total={total} open={total - done}/>
  </ThemeProvider>;
  const { container, rerender } = render(picture(0, "night"));
  const boat = container.querySelector(".plan-boat");
  expect(boat).toBeInTheDocument();
  expect(screen.getByRole("heading", { level: 1, name: "Plan" })).toBeVisible();
  expect(screen.getByText(date)).toBeVisible();
  for (let done = 0; done <= total; done++) {
    const stars = Math.min(total, 8);
    const lit = total ? Math.floor(done / total * stars) : 0;
    for (const look of ["night", "day"] as const) {
      rerender(picture(done, look));
      expect(container.querySelector(".plan-boat")).toBe(boat);
      expect(container.querySelector<HTMLElement>(".plan-water")!.style.transform)
        .toBe(`translateY(calc(-1 * var(--rise) * ${total ? done / total : 0}))`);
      expect(container.querySelectorAll("svg:not([aria-hidden=true])")).toHaveLength(0);
      expect(container.querySelectorAll("[data-lit]")).toHaveLength(look === "night" ? stars : 0);
      expect(container.querySelectorAll("[data-lit=true]")).toHaveLength(look === "night" ? lit : 0);
      expect(container.querySelectorAll("line")).toHaveLength(look === "night" ? Math.max(0, lit - 1) : 0);
      expect(container.querySelectorAll(".plan-lamp")).toHaveLength(look === "night" ? 1 : 0);
      expect(container.querySelector<SVGElement>(".plan-flag")!.style.opacity).toBe(done && done === total ? "" : "0");
      if (total) expect(screen.getByText(done === total ? "All done for today!" : `${done} of ${total} done today`).closest("[aria-live]")).toBeNull();
      else expect(screen.queryByText(/done/i)).toBeNull();
    }
  }
});
