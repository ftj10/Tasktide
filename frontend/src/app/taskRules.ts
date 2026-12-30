import dayjs from "dayjs";
import type { Task } from "../types";
import { isYmd } from "./date";
import { isAfterDeadline } from "./tasks";

export type TaskProblem = keyof typeof taskProblemText;

export const taskProblemText = {
  title: "textChanges.problem.title",
  deadline: "plan.badDeadline",
  afterDeadline: "plan.afterDeadline",
  beginDate: "textChanges.problem.beginDate",
  endDate: "textChanges.problem.endDate",
  endBeforeBegin: "dialog.endDateError",
  endBeforeStart: "dialog.endTimeError",
  time: "textChanges.problem.time",
  timeWithoutDay: "textChanges.problem.timeWithoutDay",
  until: "textChanges.problem.until",
} as const;

export function isTime(value: string) {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

// INPUT: a task as it would be saved, and whether it comes from a text instead of the editor
// OUTPUT: every rule it breaks
// EFFECT: none; the strict rules are left out for the editor, so that older tasks stay editable
export function listTaskProblems(task: Task, strict = false, stored?: Task): TaskProblem[] {
  const repeats = !!task.recurrence && task.recurrence.frequency !== "NONE";
  const undated = !repeats && task.date === null;
  const { beginDate = "", endDate = "", startTime = "", endTime = "" } = task;
  const until = repeats ? task.recurrence!.until ?? null : null;
  const times = [startTime, endTime];
  const broken: Record<TaskProblem, boolean> = {
    title: !task.title.trim(),
    deadline: !repeats && !!task.deadline && !isYmd(task.deadline),
    afterDeadline: isAfterDeadline(task, stored),
    beginDate: !undated && !isYmd(beginDate),
    endDate: !undated && !repeats && !isYmd(endDate),
    endBeforeBegin: !undated && !repeats && !!beginDate && !!endDate && dayjs(endDate).isBefore(dayjs(beginDate), "day"),
    endBeforeStart: !undated && (repeats || endDate === beginDate) && times.every(time => /^\d\d:\d\d(:\d\d)?$/.test(time)) && endTime < startTime,
    time: strict && times.some(time => time && !isTime(time)),
    timeWithoutDay: strict && undated && times.some(Boolean),
    until: strict && until !== null && (!isYmd(until) || until < beginDate),
  };
  return (Object.keys(broken) as TaskProblem[]).filter(problem => broken[problem]);
}
