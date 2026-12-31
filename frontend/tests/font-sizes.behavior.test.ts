import { readdirSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";

function hasSmallText(source: string) {
  if (/<small\b(?!(?:[^>]*\b(?:fontSize|font-size)\s*[:=]))[^>]*>/.test(source)) return true;
  for (const [, value] of source.matchAll(/\b(?:fontSize|font-size)["']?\s*[:=]\s*(\{[^}]*\}|[^,;}\n>]+)/g)) {
    if (/\bsmaller\b/.test(value)) return true;
    for (const [, number, unit] of value.matchAll(/(?:^|[:\s"'{(,])(\d*\.?\d+)(px|rem|em)?(?=[\s"',;}\x60)]|$)/g)) {
      if (Number(number) < (unit === "rem" ? 0.75 : unit === "em" ? 1 : 12)) return true;
    }
  }
  return false;
}

it.each(["fontSize: 11", "font-size: 11.9px;", 'fontSize: { xs: ".7rem", md: "1rem" }',
  "fontSize: { xs: 12, sm: 9 }", 'fontSize="0.74rem"', '<small>Hint</small>', '<small style={{ color }}>Hint</small>',
  'fontSize: "smaller"', 'font-size: .95em;', 'fontSize: { xs: "1em", sm: ".8em" }'])("detects small text in %s", source => {
  expect(hasSmallText(source)).toBe(true);
});

it("allows the minimum in pixels, rem and em, including styled small text", () => {
  expect(hasSmallText('fontSize: { xs: 12, sm: "0.75rem" }, p: 1')).toBe(false);
  expect(hasSmallText('<small style={{ fontSize: "1em" }}>Hint</small>')).toBe(false);
});

it("keeps small text confined to the remaining chart page", () => {
  const files = readdirSync("src", { recursive: true, withFileTypes: true })
    .filter(file => file.isFile())
    .map(file => `${file.parentPath}/${file.name}`)
    .filter(path => hasSmallText(readFileSync(path, "utf8")));
  expect(files.sort()).toEqual(["src/pages/StatsPage.tsx"]);
});

it("scales calendar text, form fields and task counts with the root font", () => {
  for (const file of ["pages/WeekPage", "pages/MonthPage", "components/DayTimeline", "components/PlanCapture", "pages/PlanPage"]) {
    const source = readFileSync("src/" + file + ".tsx", "utf8").split("\n").filter(line => !line.includes("Icon")).join("\n");
    expect(source, file).not.toMatch(/fontSize: (?:12|16)\b/);
  }
});
