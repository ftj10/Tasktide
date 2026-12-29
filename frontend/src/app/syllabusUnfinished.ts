// INPUT: account name plus the state of an interrupted syllabus import
// OUTPUT: the unfinished import of that account, kept for 24 hours
// EFFECT: Stores one unfinished import per account in the browser and tells an open window when one arrives
import type { SyllabusTaskDraft } from "./syllabusSchema";
import { syllabusDraftKey } from "./storage";

export type UnfinishedImport = {
  wizardStep: "upload" | "review";
  pasteText: string;
  extractedText: string;
  studyPreferences: string;
  drafts: SyllabusTaskDraft[];
  leftOut?: string[];
  paid?: boolean;
  savedAt: number;
};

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
  if (evenSaving) return saved;
  return saved && !saving.has(saved.savedAt) ? saved : null;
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
