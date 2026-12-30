import type { PlanGroup, PlanRowData } from "./plan";

export function planProgress(groups: Record<PlanGroup, PlanRowData[]>) {
  const done = groups.done.length;
  const open = groups.today.length;
  return { done, total: done + open, open };
}
