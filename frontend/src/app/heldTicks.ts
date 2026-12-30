import type { Task } from "../types";

export type HeldTick = { id: string; occurrenceDate?: string; completedAt: string; path: string };

export function finishStamp(task: Task, occurrenceDate?: string) {
  if (!occurrenceDate) return task.completedAt;
  const day = task.occurrenceOverrides?.[occurrenceDate];
  return day?.deleted ? null : day?.completedAt;
}

export function isOurs(tasks: Task[], tick: HeldTick) {
  const task = tasks.find(item => item.id === tick.id);
  const stamp = task && finishStamp(task, tick.occurrenceDate);
  return !!stamp && Date.parse(stamp) === Date.parse(tick.completedAt);
}

export function stillOurs(tasks: Task[], held: HeldTick[]) {
  return held.filter(tick => isOurs(tasks, tick));
}

// INPUT: the current collection and finishes made on Plan
// OUTPUT: the same tasks with only matching finishes hidden
// EFFECT: none
export function shownTasks(tasks: Task[], held: HeldTick[]) {
  if (!held.length) return tasks;
  const shown = tasks.slice();
  for (const tick of held) {
    if (!isOurs(tasks, tick)) continue;
    const index = shown.findIndex(task => task.id === tick.id);
    const task = shown[index];
    const day = tick.occurrenceDate;
    shown[index] = day ? { ...task, occurrenceOverrides: {
      ...task.occurrenceOverrides, [day]: { ...task.occurrenceOverrides?.[day], completedAt: null },
    } } : { ...task, completedAt: null };
  }
  return shown;
}
