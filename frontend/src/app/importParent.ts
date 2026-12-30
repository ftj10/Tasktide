import type { Task } from "../types";

import { listParents } from "./plan";

export type ParentChoice = { kind: "none" } | { kind: "existing"; id: string } | { kind: "new"; parent: Task; title: string };

export function applyImportParent(imported: Task[], current: Task[], choice: ParentChoice, today: string): Task[] | null {
  if (choice.kind === "existing") {
    if (!listParents(current, today).some(item => item.id === choice.id)) return null;
    const parents = new Map(current.map(item => [item.id, item.parentId]));
    const ancestors = new Set<string>();
    let id: string | null | undefined = choice.id;
    while (id && !ancestors.has(id)) {
      ancestors.add(id);
      id = parents.get(id);
    }
    return imported.map(item => item.type === "ONCE" && !ancestors.has(item.id) ? { ...item, parentId: choice.id } : item);
  }
  if (choice.kind !== "new" || !imported.some(item => item.type === "ONCE")) return imported;
  const parent: Task = { ...choice.parent, title: choice.title.trim(), horizon: "HORIZON" };
  return [parent, ...imported.map(item => item.type === "ONCE" ? { ...item, parentId: parent.id } : item)];
}

export function hasParentChoice(choice: ParentChoice) {
  return choice.kind === "none" || (choice.kind === "existing" ? Boolean(choice.id) : Boolean(choice.title.trim()));
}
