// INPUT: account name plus the state of an interrupted syllabus import
// OUTPUT: the unfinished import of that account, kept for 24 hours
// EFFECT: Stores one unfinished import per account in the browser and tells an open window when one arrives
import { z } from "zod";
import type { Task } from "../types";
import type { ParentChoice } from "./importParent";
import { SyllabusTaskDraftSchema, type SyllabusTaskDraft } from "./syllabusSchema";
import { hasSignOutMark, syllabusDraftKey } from "./storage";

export type UnfinishedImport = {
  wizardStep: "upload" | "review";
  pasteText: string;
  extractedText: string;
  studyPreferences: string;
  drafts: SyllabusTaskDraft[];
  review?: {
    items: { task: Task; deleted: boolean }[];
    choice: ParentChoice;
    batchId: string;
  };
  leftOut?: string[];
  paid?: boolean;
  savedAt: number;
};

const storedImport = z.object({
  wizardStep: z.enum(["upload", "review"]),
  pasteText: z.string(),
  extractedText: z.string(),
  studyPreferences: z.string().optional(),
  drafts: z.array(SyllabusTaskDraftSchema),
  savedAt: z.number(),
});

const storedTask = z.object({
  id: z.string().min(1),
  title: z.string(),
  type: z.enum(["ONCE", "RECURRING"]),
  createdAt: z.string(),
  updatedAt: z.string(),
  location: z.string().optional(),
  description: z.string().optional(),
  mapProvider: z.string().optional(),
  startTime: z.string().optional(),
  endTime: z.string().optional(),
  date: z.string().nullish(),
  beginDate: z.string().optional(),
  endDate: z.string().optional(),
  deadline: z.string().nullish(),
  deadlineNotice: z.number().nullish(),
  parentId: z.string().nullish(),
  horizon: z.enum(["NEXT", "HORIZON", "DIRECTION"]).nullish(),
  timeZone: z.string().nullish(),
  timeMode: z.enum(["follow", "keep"]).nullish(),
  trackCompletion: z.boolean().nullish(),
  completedAt: z.string().nullish(),
  done: z.boolean().optional(),
  emergency: z.number().optional(),
  weekday: z.number().optional(),
  notifyBefore: z.number().nullish(),
  recurrence: z.object({
    frequency: z.enum(["NONE", "DAILY", "WEEKLY", "MONTHLY", "YEARLY"]),
    interval: z.number().optional(),
    weekdays: z.array(z.number()).optional(),
    monthDays: z.array(z.number()).optional(),
    until: z.string().nullish(),
  }).optional(),
  occurrenceOverrides: z.record(z.string(), z.object({
    title: z.string().optional(),
    location: z.string().optional(),
    description: z.string().optional(),
    mapProvider: z.string().optional(),
    startTime: z.string().optional(),
    endTime: z.string().optional(),
    completedAt: z.string().nullish(),
    deleted: z.boolean().optional(),
    emergency: z.number().optional(),
    notifyBefore: z.number().nullish(),
  })).optional(),
});

const storedReview = z.object({
  batchId: z.string().min(1),
  items: z.array(z.object({ task: storedTask, deleted: z.boolean() })),
  choice: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("none") }),
    z.object({ kind: z.literal("existing"), id: z.string() }),
    z.object({ kind: z.literal("new"), title: z.string(), parent: storedTask }),
  ]),
});

const KEY_PREFIX = "syllabus_wizard_draft";
const TTL_MS = 24 * 60 * 60 * 1000;
const listeners = new Set<() => void>();
const saving = new Set<number | undefined>();

export function clearExpiredImports() {
  for (const key of Object.keys(localStorage).filter(key => key.startsWith(KEY_PREFIX))) {
    let savedAt = 0;
    try {
      if (key !== KEY_PREFIX) savedAt = JSON.parse(localStorage.getItem(key)!).savedAt;
    } catch {
      savedAt = 0;
    }
    if (!(Date.now() - savedAt <= TTL_MS)) localStorage.removeItem(key);
  }
}

export function loadUnfinished(owner: string, evenSaving = false): UnfinishedImport | null {
  clearExpiredImports();
  const saved = JSON.parse(localStorage.getItem(syllabusDraftKey(owner)) ?? "null") as UnfinishedImport | null;
  if (!saved || (!evenSaving && saving.has(saved.savedAt))) return null;
  if (!storedImport.safeParse(saved).success) return null;
  if (saved.leftOut !== undefined && !z.array(z.string()).safeParse(saved.leftOut).success) delete saved.leftOut;
  if (saved.review !== undefined && (!storedReview.safeParse(saved.review).success || saved.review.items.length !== saved.drafts.length)) {
    delete saved.review;
  }
  return saved;
}

// INPUT: time stamp of the unfinished import that is being added, and the request that adds it
// OUTPUT: the result of the request
// EFFECT: Keeps the import stored but does not offer it again until the request has ended
export async function whileSaving<T>(savedAt: number | undefined, save: () => Promise<T>) {
  saving.add(savedAt);
  try {
    return await save();
  } finally {
    saving.delete(savedAt);
  }
}

export function saveUnfinished(owner: string, unfinished: UnfinishedImport) {
  try {
    if (hasSignOutMark(owner)) return;
    localStorage.setItem(syllabusDraftKey(owner), JSON.stringify(unfinished));
  } catch {
    return;
  }
  listeners.forEach(listener => listener());
}

export function clearUnfinished(owner: string) {
  localStorage.removeItem(syllabusDraftKey(owner));
}

export function onUnfinishedSaved(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
