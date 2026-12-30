import { expect, it } from "vitest";
import { planProgress } from "../src/app/planProgress";
import { buildPlan } from "../src/app/plan";

it("counts only Done today and Today rows", () => {
  const groups = buildPlan([], "2026-09-30");
  expect(planProgress(groups)).toEqual({ done: 0, open: 0, total: 0 });
  for (const rows of Object.values(groups)) rows.length = 4;
  groups.done.length = 1;
  groups.today.length = 2;
  expect(planProgress(groups)).toEqual({ done: 1, open: 2, total: 3 });
});
