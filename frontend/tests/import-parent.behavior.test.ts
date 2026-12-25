import { expect, it } from "vitest";
import { applyImportParent } from "../src/app/importParent";
import { newOneTimeTask } from "../src/app/tasks";
import type { Task } from "../src/types";

const today = "2026-12-25";
const task = (id: string): Task => ({ ...newOneTimeTask(today, id), id });
it("puts a new undated parent first and links only one-time items", () => {
  const weekly: Task = { ...task("lecture"), type: "RECURRING", recurrence: { frequency: "WEEKLY", interval: 1 } };
  const parent = newOneTimeTask(null);
  const result = applyImportParent([task("essay"), weekly, task("exam")], [],
    { kind: "new", parent, title: "  Course work " }, today);
  expect(result).toEqual([
    { ...parent, title: "Course work", horizon: "HORIZON" },
    expect.objectContaining({ id: "essay", parentId: parent.id }), weekly,
    expect.objectContaining({ id: "exam", parentId: parent.id }),
  ]);
});

it("leaves the chosen parent and its ancestors linked as before, including through finished items", () => {
  const grand = { ...task("grand"), parentId: "root" };
  const finished = { ...task("finished"), parentId: grand.id, completedAt: today };
  const parent = { ...newOneTimeTask(null), horizon: "HORIZON" as const, parentId: finished.id };
  const step = { ...task("step"), trackCompletion: false, parentId: "old" };
  const imported = [grand, parent, step];
  const choice = { kind: "existing" as const, id: parent.id };
  expect(applyImportParent(imported, [...imported, finished], choice, today)).toEqual([grand, parent, { ...step, parentId: parent.id }]);
  expect(applyImportParent([{ ...step, type: "RECURRING", recurrence: { frequency: "WEEKLY", interval: 1 } }], imported, choice, today)?.[0].parentId).toBe("old");
  expect(applyImportParent(imported, [], choice, today)).toBeNull();
  expect(applyImportParent(imported, [], { kind: "none" }, today)).toBe(imported);
  expect(applyImportParent([], [], { kind: "new", parent, title: "Course" }, today)).toEqual([]);
});
