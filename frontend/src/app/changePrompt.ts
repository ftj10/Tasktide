import dayjs from "dayjs";
import type { Task } from "../types";
import { isYmd } from "./date";
import { toPlainText } from "./noteMarkup";
import { listParents } from "./plan";
import { textChangesKey } from "./storage";
import { isRecurringTask, isScheduleOnly, normalizeTask } from "./tasks";

export type ListSnapshot = { code: string; tasks: { id: string; updatedAt: string }[] };
export type TextStep = "write" | "prompt" | "paste";
export type TextDraft = { words: string; withTasks: boolean; step: TextStep; prompt: string; day: string; snapshot: ListSnapshot | null };

const KEEP_MS = 7 * 24 * 60 * 60 * 1000;
const KEY_PREFIX = textChangesKey("");
const EVERY = { DAILY: "day", WEEKLY: "week", MONTHLY: "month", YEARLY: "year", NONE: undefined } as const;
const dayOf = (task: Task) => task.beginDate ?? task.deadline ?? "9999-99-99";

function listOpenTasks(tasks: Task[], today: string) {
  return tasks.map(normalizeTask).filter(task => isRecurringTask(task) ? !task.recurrence?.until || task.recurrence.until >= today
    : !task.completedAt && !(isScheduleOnly(task) && (task.endDate ?? "") < today))
    .sort((a, b) => dayOf(a).localeCompare(dayOf(b)) || a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
}

// INPUT: the current tasks, today, and what was copied before
// OUTPUT: the open tasks in the order of their short names T1, T2, … and the code of this list
// EFFECT: none; the code stays the same while the list does, so that an answer to it still fits
export function buildSnapshot(tasks: Task[], today: string, last?: ListSnapshot | null): ListSnapshot {
  const listed = listOpenTasks(tasks, today).map(({ id, updatedAt }) => ({ id, updatedAt }));
  if (last && JSON.stringify(last.tasks) === JSON.stringify(listed)) return last;
  const code = [...crypto.getRandomValues(new Uint8Array(2))].map(byte => byte.toString(16).padStart(2, "0")).join("");
  return { code, tasks: listed };
}

function describeTasks(tasks: Task[], today: string, snapshot: ListSnapshot) {
  const byId = new Map(tasks.map(task => [task.id, normalizeTask(task)]));
  const names = new Map(snapshot.tasks.map(({ id }, index) => [id, "T" + (index + 1)]));
  const bigger = new Set(listParents(tasks, today).map(task => task.id));
  return snapshot.tasks.map(({ id }) => {
    const task = byId.get(id)!;
    const { frequency = "NONE", interval = 1, weekdays, monthDays, until } = task.recurrence ?? {};
    return JSON.stringify({
      task: names.get(id), title: toPlainText(task.title).replace(/\s+/g, " ").trim(),
      date: task.beginDate, endDate: task.endDate !== task.beginDate ? task.endDate : undefined, deadline: task.deadline ?? undefined,
      repeat: frequency === "NONE" ? undefined : { every: EVERY[frequency], interval: interval > 1 ? interval : undefined, weekdays, monthDays, until: until ?? undefined },
      parent: task.parentId ? names.get(task.parentId) : undefined,
      canHaveSteps: bigger.has(id) || undefined,
    });
  }).join("\n");
}

// INPUT: the user's words, today, and the open tasks if the AI may see them
// OUTPUT: the text to paste into any AI
// EFFECT: none
export function buildPrompt(words: string, today: string, list?: { snapshot: ListSnapshot; tasks: Task[] }) {
  const code = list ? `  "list": "${list.snapshot.code}",\n` : "";
  const parent = list
    ? "the \"ref\" of another task in this answer, or the name (T1, T2, …) of a task below that says \"canHaveSteps\""
    : "the \"ref\" of another task in this answer";
  return `Turn what I say below into tasks for my planner, TaskTide. Today is ${dayjs(today).locale("en").format("dddd")}, ${today}.

Answer with one JSON object and nothing else:
{
${code}  "changes": [
    { "action": "add", "ref": "N1", "title": "…", "section": "horizon" },
    { "action": "add", "title": "…", "date": "YYYY-MM-DD", "startTime": "HH:MM", "parent": "N1" }
  ]
}

Fields of a task. Only "action" and "title" are required. Leave out what does not apply.
- title: short text
- date: the day it is planned for. endDate: its last day, only if it takes several days
- startTime, endTime: 24-hour HH:MM, only together with date
- deadline: the day it must be finished. It is never before date or endDate
- repeat: { "every": "day" | "week" | "month" | "year", "interval": 1 to 10, "weekdays": [1 to 7, Monday is 1], "monthDays": [1 to 31], "until": "YYYY-MM-DD" }. Needs date, the first day. Use weekdays only with "week" and monthDays only with "month". A repeating task has no endDate, deadline, section or parent
- needsTicking: true or false. Only for tasks with a date. false means it is an event that is only shown, such as a class. Repeating tasks are not ticked unless you set true
- section: only for tasks without date and deadline. "next" for soon, "horizon" for the coming weeks, "direction" for a long-term goal
- ref: a name you give to a task, such as "N1", so that others can point to it
- parent: the bigger task this is a step of: ${parent}. A bigger task must be in the section "horizon" or "direction", or be planned for at least 7 days from today
- priority: 1 (most urgent) to 5. Suggest one
- location: text. note: text. For a checklist, start each line of the note with "- [ ] "

Rules
- At most 100 changes. Use no other actions and no other fields.
- Never invent dates or times. If I did not give one, leave it out.
- Put my reasons and details in note.
- Write titles and notes in the language I use.
${list ? `- Do not add a task that is already in my list.

My open tasks:
${describeTasks(list.tasks, today, list.snapshot) || "(none)"}
` : ""}
What I say:
${words.trim()}`;
}

function isDraft(value: TextDraft) {
  return typeof value.words === "string" && typeof value.withTasks === "boolean" && ["write", "prompt", "paste"].includes(value.step)
    && typeof value.prompt === "string" && isYmd(value.day)
    && (value.snapshot === null || (typeof value.snapshot.code === "string" && Array.isArray(value.snapshot.tasks)));
}

// INPUT: none
// OUTPUT: none
// EFFECT: Removes what any account left more than seven days ago, and what cannot be read
export function clearExpiredDrafts() {
  for (const key of Object.keys(localStorage).filter(key => key.startsWith(KEY_PREFIX))) {
    try {
      const { savedAt, ...draft } = JSON.parse(localStorage.getItem(key)!);
      if (!(Date.now() - savedAt <= KEEP_MS) || !isDraft(draft)) localStorage.removeItem(key);
    } catch {
      localStorage.removeItem(key);
    }
  }
}

export function loadDraft(owner: string): TextDraft | null {
  clearExpiredDrafts();
  const saved = localStorage.getItem(textChangesKey(owner));
  if (!saved) return null;
  const { words, withTasks, step, prompt, day, snapshot } = JSON.parse(saved) as TextDraft;
  return { words, withTasks, step, prompt, day, snapshot };
}

export function saveDraft(owner: string, draft: TextDraft) {
  try {
    localStorage.setItem(textChangesKey(owner), JSON.stringify({ ...draft, savedAt: Date.now() }));
  } catch {
    return;
  }
}

export function clearDraft(owner: string) {
  localStorage.removeItem(textChangesKey(owner));
}
