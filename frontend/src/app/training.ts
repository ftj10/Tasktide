import { NO_NOTIFICATION } from "./startNotices";
import { EVERY, type TextDraft } from "./changePrompt";
import { values, type Patch } from "./taskEdits";
import { normalizeTask, shownRepetition } from "./tasks";
import type { ChangeRow } from "./textChanges";
import type { Task } from "../types";

const API_URL = import.meta.env.VITE_API_URL || "/api";
const uploads = new Set<{ owner: string; controller: AbortController; finished: Promise<void> }>();

type Example = NonNullable<ReturnType<typeof exampleContent>> & { answer: string; source?: string; language: "en" | "zh" };

export function sendTrainingExample(owner: string, example: Example) {
  const controller = new AbortController();
  const finished = (async () => {
    try {
      await fetch(`${API_URL}/training-examples`, {
        method: "POST", credentials: "include", headers: { "Content-Type": "application/json" },
        signal: controller.signal, body: JSON.stringify(example),
      });
    } catch {
      return;
    }
  })();
  const upload = { owner, controller, finished };
  uploads.add(upload);
  void finished.then(() => uploads.delete(upload));
}

export async function waitForTrainingUploads(owner: string) {
  const pending = [...uploads].filter(upload => upload.owner === owner);
  if (!pending.length) return;
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([
    Promise.all(pending.map(upload => upload.finished)),
    new Promise<void>(resolve => {
      timer = setTimeout(() => {
        for (const upload of pending) if (uploads.has(upload)) upload.controller.abort();
        resolve();
      }, 10_000);
    }),
  ]);
  clearTimeout(timer);
}

export async function saveTrainingPreference(shareTraining: boolean) {
  const response = await fetch(`${API_URL}/user/training`, {
    method: "PUT", credentials: "include", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ shareTraining }),
  });
  return response.ok;
}

export function reviewedChanges(draft: TextDraft, selected: ChangeRow[], before: Task[], saved: Task[]) {
  let omitted = false;
  const names = new Map(draft.snapshot?.tasks.map(({ id }, index) => [id, "T" + (index + 1)]));
  const parents = new Set(selected.map(row => row.task?.parentId ?? row.change?.set.parent));
  selected.forEach(({ task }, index) => {
    if (task && parents.has(task.id)) names.set(task.id, "N" + (index + 1));
  });
  function fields({ section, parent, repeat, ...rest }: Patch) {
    delete rest.mapProvider;
    return {
      ...rest, deadlineNotice: rest.deadlineNotice === -1 ? "none" : rest.deadlineNotice,
      notify: rest.notify === NO_NOTIFICATION ? "none" : rest.notify, section: section ? section.toLowerCase() : section,
      parent: parent ? names.get(parent) : parent,
      repeat: repeat ? { every: EVERY[repeat.frequency], interval: repeat.interval, weekdays: repeat.weekdays,
        monthDays: repeat.monthDays, until: repeat.until ?? undefined } : repeat,
    };
  }
  const changes = selected.map(({ task, change, correction }) => {
    if (task) {
      const confirmed = saved.find(item => item.id === task.id);
      if (!confirmed || (confirmed.parentId && !names.has(confirmed.parentId))) return;
      const data: Patch = { ...values(confirmed), travel: confirmed.timeMode };
      const add = fields(data);
      if (!add.date) delete add.needsTicking;
      if (add.date === add.endDate) delete add.endDate;
      return { action: "add", ref: names.get(task.id), ...Object.fromEntries(Object.entries(add).filter(([, v]) => v != null && v !== "")) };
    }
    const { action, id, day, set, reset, addNote } = change!;
    const target = names.get(id);
    if (!target || (set.parent && !names.has(set.parent))) return;
    const patch = fields(set);
    for (const field of reset ?? []) {
      if (action === "editDay" || (Object.hasOwn(set, field) && (addNote !== undefined || set[field as keyof Patch] === ""))) {
        Object.assign(patch, { [field]: null });
      }
    }
    let appended = addNote;
    if (action === "edit") {
      const original = before.find(task => task.id === id);
      for (const field of ["note", "location"] as const) {
        const value = set[field]?.trim();
        if (value === undefined || !correction) continue;
        const old = correction[field] ?? "";
        const proposal = correction.proposal;
        if (value === old.trim()) delete patch[field];
        else if (!value || value === proposal.set[field]?.trim()) continue;
        else if (field === "note" && proposal.addNote && value === [old, proposal.addNote].filter(Boolean).join("\n").trim()) {
          delete patch.note;
          appended = proposal.addNote;
        } else {
          delete patch[field];
          omitted = true;
        }
      }
      const wasMultiDay = original?.beginDate && original.endDate && original.endDate > original.beginDate;
      if (patch.endDate === patch.date && !wasMultiDay) delete patch.endDate;
      if (patch.section === null && (patch.date || patch.deadline)) delete patch.section;
      for (const field of ["note", "location", "startTime", "endTime"] as const) {
        if (patch[field] === "") Object.assign(patch, { [field]: null });
      }
    }
    const hasFields = Object.values(patch).some(value => value !== undefined);
    if ((action === "edit" || action === "editDay") && !hasFields && !appended) return;
    const source = before.find(task => task.id === id);
    const shownDay = day && source?.type === "RECURRING" ? shownRepetition(normalizeTask(source), day).shownDay : day;
    return { action, task: target, day: shownDay, set: hasFields ? patch : undefined, addNote: appended || undefined };
  });
  return { changes: changes.filter(change => change !== undefined), omitted: omitted || changes.some(change => !change) };
}

export function exampleContent(draft: TextDraft, selected: ChangeRow[], before: Task[], saved: Task[]) {
  const { changes, omitted } = reviewedChanges(draft, selected, before, saved);
  if (omitted) return;
  const marker = "\nMy open tasks:\n";
  const start = draft.prompt.indexOf(marker);
  const wordsMarker = "\nWhat I say:\n";
  const wordsStart = draft.prompt.indexOf(wordsMarker);
  if (wordsStart < 0) return;
  const end = wordsStart - 1;
  const taskList = draft.snapshot && start >= 0 && end > start ? draft.prompt.slice(start + marker.length, end).replace(/,"timeZone":"[^"]*"/g, "") : "";
  const words = draft.chat?.map(message => message.role + ": " + (message.text || message.content)).join("\n")
    ?? draft.prompt.slice(wordsStart + wordsMarker.length);
  return { changes, taskList, words };
}
