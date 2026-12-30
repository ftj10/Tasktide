import type { TFunction } from "i18next";
import type { Task } from "../types";
import { toPlainText } from "./noteMarkup";
import { compareRows, daysBetween, layOut, repeatsDaily, type PlanRowData } from "./plan";
import { isScheduleOnly } from "./tasks";

type Row = PlanRowData & { left?: number };
export type DayNotice = { today: Row[]; ahead: Row[]; allDay: Row[]; overdue: number };

// INPUT: all tasks and today
// OUTPUT: the tasks of today, deadlines ahead, all-day things, and the number overdue
// EFFECT: none; the server has the same rules, and both sides pass backend/tests/fixtures/daily-notices.json
export function collectDay(tasks: Task[], today: string): DayNotice {
  const usable = tasks.filter(task => {
    try {
      return !!task && !!layOut([task], today);
    } catch {
      return false;
    }
  });
  const { groups, open } = layOut(usable, today);
  const withDeadline = [...open.values()].flatMap((row): Row[] => {
    const { deadline, deadlineNotice } = row.task;
    return deadline && deadlineNotice !== -1 && !isScheduleOnly(row.task) ? [{ ...row, left: daysBetween(today, deadline) }] : [];
  });
  const due = withDeadline.filter(row => row.left === 0);
  const listed = new Set(due.map(row => row.key));
  const ahead = withDeadline.filter(({ left, task }) => left === 1 || (left! > 1 && left === task.deadlineNotice));
  return {
    today: [...due.sort(compareRows), ...groups.today.filter(row => !listed.has(row.key))],
    ahead: ahead.sort((a, b) => a.left! - b.left! || compareRows(a, b)),
    allDay: groups.scheduled.filter(({ task }) => !task.startTime && (task.type === "RECURRING" ? !repeatsDaily(task) : task.date === today)),
    overdue: groups.overdue.filter(row => !listed.has(row.key)).length,
  };
}

const segmenter = Intl.Segmenter && new Intl.Segmenter();

function nameOf(t: TFunction, title: unknown) {
  const plain = toPlainText(typeof title === "string" ? title.slice(0, 500) : "").replace(/\s+/g, " ").trim();
  if (!/[\p{L}\p{N}\p{P}\p{S}]/u.test(plain)) return t("notifications.daily.untitled");
  const signs = segmenter ? Array.from(segmenter.segment(plain), item => item.segment) : Array.from(plain);
  let name = "";
  for (const sign of signs.slice(0, 60)) {
    if (name.length + sign.length > 120) break;
    name += sign;
  }
  return name === plain ? plain : name.trimEnd() + "…";
}

// INPUT: the result of collectDay and which message it is for
// OUTPUT: title and body, or null when there is nothing to say
// EFFECT: none
export function writeDay(t: TFunction, day: DayNotice, kind: "morning" | "evening") {
  const text = (key: string, values?: Record<string, unknown>) => t("notifications.daily." + key, values);
  const more = (count: number) => count > 0 ? text("more", { count }) : "";
  const list = (rows: Row[], size: number) => rows.slice(0, size).map(row => {
    const title = nameOf(t, row.task.title);
    return row.left === 0 ? text("due", { title }) : title;
  }).join(text("comma")) + more(rows.length - size);
  const count = day.today.length;
  if (kind === "evening") return count ? { title: text("evening", { count }), body: list(day.today, 3) } : null;

  const waiting = new Set(day.ahead.map(row => row.key));
  const named = day.today.filter(row => !waiting.has(row.key));
  const shown = day.ahead.slice(0, 2);
  const ahead = [...new Set(shown.map(row => row.left!))].map(left => {
    const names = list(shown.filter(row => row.left === left), 2);
    return left === 1 ? text("tomorrow", { names }) : text("ahead", { count: left, names });
  }).join(text("separator")) + more(day.ahead.length - 2);
  const allDay = day.allDay.length ? text("allDay", { names: list(day.allDay, 2) }) : "";
  const title = count ? text("morning", { count }) : ahead || allDay;
  if (!title) return null;
  const last = [(count || ahead) && allDay, day.overdue && text("overdue", { count: day.overdue })].filter(Boolean).join(text("separator"));
  return { title, body: [named.length && list(named, 3), count && ahead, last].filter(Boolean).join("\n") };
}
