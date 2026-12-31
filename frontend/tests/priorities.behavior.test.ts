// INPUT: priority levels and optional completed planner items
// OUTPUT: behavior coverage for shared priority color helpers
// EFFECT: Verifies active and completed task styling stays consistent across planner surfaces
import { describe, expect, it } from "vitest";

import i18n from "../src/i18n";
import { priorityName, getPriorityAccent, getPriorityColors } from "../src/app/priorities";

import { lookThemes } from "../src/app/theme";

describe("priority color behavior", () => {
  it("uses night fills, dark ink and the quiet finished pair", () => {
    const theme = lookThemes.night;
    const { urgency, urgencyText, pastFill, pastInk } = theme.palette;
    expect(getPriorityColors(theme, { emergency: 2, completedAt: null })).toEqual({
      bg: urgency[2].fill, border: urgency[2].fill, text: urgencyText,
    });
    expect(getPriorityColors(theme, { emergency: 1, completedAt: "2026-05-05T10:00:00.000Z" })).toEqual({
      bg: pastFill, border: pastFill, text: pastInk,
    });
  });

  it.each(Object.values(lookThemes))("returns each accent and defaults to level five", theme => {
    for (const level of [1, 2, 3, 4, 5] as const) {
      expect(getPriorityAccent(theme, level)).toBe(theme.palette.urgency[level].line);
    }
    const { urgency, urgencyText } = theme.palette;
    expect(getPriorityAccent(theme)).toBe(urgency[5].line);
    expect(getPriorityColors(theme)).toEqual({
      bg: urgency[5].fill, border: urgency[5].fill, text: urgencyText,
    });
  });
});

it("names priorities and treats missing or unknown levels as None", () => {
  const t = i18n.getFixedT("en");
  expect([1, 2, 3, 4, 5, undefined, 0, 6, 1.5].map(value => priorityName(t, value)))
    .toEqual(["Urgent", "High", "Normal", "Low", "None", "None", "None", "None", "None"]);
});
