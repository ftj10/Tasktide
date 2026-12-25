import { expect, it } from "vitest";
import { applyReviewChoices, listReviewTasks } from "../src/app/tasks";
import type { Task } from "../src/types";

const weekly: Task = { id: "weekly", title: "Weekly", type: "RECURRING", beginDate: "2026-01-01",
  recurrence: { frequency: "WEEKLY", interval: 1 }, createdAt: "", updatedAt: "" };
const ended = { ...weekly, id: "ended", recurrence: { ...weekly.recurrence!, until: "2026-11-23" } };
const once: Task = { ...weekly, type: "ONCE", recurrence: undefined };
it("lists only undecided repeating tasks that have not ended more than 30 days ago", () => {
  const tasks = [weekly, { ...weekly, id: "decided", trackCompletion: false }, once, ended];
  expect(listReviewTasks(tasks, "2026-12-24", "undecided")).toEqual([weekly]);
});
it("includes the 30th day and null decisions, and all ended tasks in Settings", () => {
  const edge = { ...ended, trackCompletion: null, recurrence: { ...ended.recurrence, until: "2026-11-24" } };
  const decided = { ...weekly, trackCompletion: true };
  expect(listReviewTasks([ended, edge, decided], "2026-12-24", "undecided")).toEqual([edge]);
  expect(listReviewTasks([ended, edge, decided, once], "2026-12-24", "all")).toEqual([ended, edge, decided]);
});

it("applies choices to the live repeating tasks and preserves concurrent edits", () => {
  const live = { ...weekly, title: "Renamed", occurrenceOverrides: { "2026-12-01": { deleted: true } } };
  const decided = { ...weekly, id: "decided", trackCompletion: false };
  const untouched = { ...decided, id: "untouched", trackCompletion: true };
  const converted = { ...once, id: "converted" };
  const current = [live, decided, untouched, converted];
  const choices = new Map([
    [weekly.id, { value: true, touched: false }], ["decided", { value: true, touched: true }],
    ["untouched", { value: false, touched: false }], ["converted", { value: true, touched: true }],
    ["gone", { value: false, touched: true }],
  ]);
  for (const mode of ["undecided", "all"] as const) {
    const result = applyReviewChoices(current, choices, mode, "now");
    expect(result).toHaveLength(4);
    expect(result[0]).toEqual({ ...live, trackCompletion: true, updatedAt: "now" });
    if (mode === "all") expect(result[1]).toEqual({ ...decided, trackCompletion: true, updatedAt: "now" });
    else expect(result[1]).toBe(decided);
    expect(result[2]).toBe(untouched);
    expect(result[3]).toBe(converted);
    expect(applyReviewChoices(result, choices, mode, "later")).toBe(result);
  }
});
