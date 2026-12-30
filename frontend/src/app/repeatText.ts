import type { TFunction } from "i18next";
import type { Task } from "../types";

const weekdays = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];

// INPUT: the text function and a normalized repeating task
// OUTPUT: how often it repeats and on which days
// EFFECT: none
export function describeRepeat(t: TFunction, task: Task) {
  const recurrence = task.recurrence!;
  const frequency = recurrence.frequency.toLowerCase();
  const separator = t("routineReview.listSeparator");
  return [(recurrence.interval ?? 1) > 1 ? t("dialog.repeatIntervalValue", {
    value: recurrence.interval, unit: t("dialog.repeatUnits." + frequency),
  }) : t("dialog.repeatOptions." + frequency), recurrence.monthDays?.length ? t("routineReview.monthDays", {
    count: recurrence.monthDays.length,
    days: recurrence.monthDays.map(day => t("routineReview.monthDay", { day })).join(separator),
  }) : recurrence.weekdays?.map(day => t("month.weekdays." + weekdays[day - 1])).join(separator)].filter(Boolean).join(" · ");
}
