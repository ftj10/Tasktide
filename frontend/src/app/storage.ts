// INPUT: localStorage profile fields and frontend payloads
// OUTPUT: session-profile helpers plus backend persistence functions for tasks, reminders, and help questions
// EFFECT: Connects browser state to the authenticated planner API and keeps week rollover metadata current
import type { AuthRole, HelpQuestion, Reminder, Task } from "../types";
import dayjs from "dayjs";
import { weekStartMonday } from "./date";
import { normalizeTasks } from "./tasks";

export type SavedAccount = { username: string; switchToken: string };

const WEEK_KEY = "tasktide_lastWeekStart_v1";
const USERNAME_KEY = "tasktide_username";
const ROLE_KEY = "tasktide_user_role";
const SAVED_ACCOUNTS_KEY = "savedAccounts";
const TASK_CACHE_KEY = "tasktide_tasks_cache_v1";
const PARTIAL_CACHE_KEY = "tasktide_tasks_cache_partial_v1";
const TASK_SYNC_QUEUE_KEY = "tasktide_tasks_sync_queue_v1";
const LEGACY_SEEN_KEY = "tasktide_tasks_legacy_seen";

const API_URL = import.meta.env.VITE_API_URL || "/api";

type PendingTaskWrite = { type: "create" | "update"; task: Task; undo?: string[] };

type PendingTaskSync =
  | PendingTaskWrite
  | { type: "delete"; taskId: string; deletedAt?: string; deletionId?: string; replaced?: PendingTaskWrite };

function getSavedSessionProfile(): SessionProfile | null {
  const username = getUsername();
  if (!username) return null;
  return {
    username,
    role: getUserRole(),
  };
}

function readJsonStorage<T>(key: string, fallback: T): T {
  try {
    const stored = localStorage.getItem(key);
    return stored ? (JSON.parse(stored) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJsonStorage<T>(key: string, value: T) {
  localStorage.setItem(key, JSON.stringify(value));
}

function migrateSavedAccounts(raw: unknown): SavedAccount[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((entry): SavedAccount | null => {
      if (typeof entry === 'string' && entry.trim()) {
        return { username: entry.trim(), switchToken: '' };
      }
      if (
        entry &&
        typeof entry === 'object' &&
        typeof (entry as SavedAccount).username === 'string' &&
        (entry as SavedAccount).username.trim()
      ) {
        return {
          username: (entry as SavedAccount).username.trim(),
          switchToken: typeof (entry as SavedAccount).switchToken === 'string'
            ? (entry as SavedAccount).switchToken
            : '',
        };
      }
      return null;
    })
    .filter((entry): entry is SavedAccount => entry !== null);
}

let activeAccount = "";
let authGeneration = 0;
let profileGeneration = 0;
let lastSignIn = 0;
export function getLastSignInGeneration() { return lastSignIn; }
let passwordChange: Promise<number | null> | undefined;

let accountBusy = false;
const accountListeners = new Set<() => void>();

export function isAccountBusy() { return accountBusy; }

export function subscribeToAccountChanges(listener: () => void) {
  accountListeners.add(listener);
  return () => { accountListeners.delete(listener); };
}

export function beginAccountChange(kind: "password" | "switch" | "logout") {
  if (accountBusy) return;
  accountBusy = true;
  let finish: ((generation: number | null) => void) | undefined;
  if (kind === "password") passwordChange = new Promise(resolve => { finish = resolve; });
  accountListeners.forEach(listener => listener());
  return (success: boolean) => {
    accountBusy = false;
    passwordChange = undefined;
    finish?.(success ? authGeneration : null);
    accountListeners.forEach(listener => listener());
  };
}

let expiredUsername: string | null = null;

export function getRecoveryUsername() {
  const username = getUsername();
  if (username) expiredUsername = null;
  return username || expiredUsername;
}
export function getAuthGeneration() { return authGeneration; }
let syncPaused: boolean | "reload" | "logout" = false;
let legacyCheckedFor = "";

function normalizeAccount(username: string | null) {
  return username?.trim().toLowerCase() ?? "";
}

function account() {
  return activeAccount || normalizeAccount(getUsername());
}

export function canSend() {
  return !syncPaused && Boolean(account()) && normalizeAccount(getUsername()) === account();
}

function accountKey(key: string, owner: string) {
  return key + ":" + owner;
}

export function routineReviewKey(username: string) {
  return accountKey("tasktide_routine_review_v1", normalizeAccount(username));
}

export function syllabusDraftKey(username: string) {
  return accountKey("syllabus_wizard_draft", normalizeAccount(username));
}

export function textChangesKey(username: string) {
  return accountKey("tasktide_text_changes_v1", normalizeAccount(username));
}

function showLegacyCache(owner: string) {
  if (hasSignOutMark(owner)) return;
  const cache = localStorage.getItem(TASK_CACHE_KEY);
  if (cache === null || localStorage.getItem(LEGACY_SEEN_KEY) !== null) return;
  try {
    localStorage.setItem(LEGACY_SEEN_KEY, "1");
    const key = accountKey(TASK_CACHE_KEY, owner);
    if (owner && localStorage.getItem(key) === null) localStorage.setItem(key, cache);
  } catch {
    return;
  }
}

function needsLegacyCheck(owner: string) {
  return localStorage.getItem(TASK_CACHE_KEY) !== null && legacyCheckedFor !== owner;
}

function isSharedId(id: string) {
  return id.startsWith("ics-");
}

async function claimLegacyChanges(owner: string) {
  const serverTasks = await requestJson<Task[]>("/tasks");
  if (account() !== owner) return;
  const cache = readJsonStorage<Task[]>(TASK_CACHE_KEY, []);
  const has = (createdById: Map<string, number>, task: Task) => createdById.has(task.id)
    && (!isSharedId(task.id) || createdById.get(task.id) === Date.parse(task.createdAt));
  const savedById = new Map(serverTasks.map(task => [task.id, Date.parse(task.createdAt)]));
  if (!cache.some(task => has(savedById, task))) {
    legacyCheckedFor = owner;
    return;
  }
  const cachedById = new Map(cache.map(task => [task.id, Date.parse(task.createdAt)]));
  const queue = readJsonStorage<PendingTaskSync[]>(TASK_SYNC_QUEUE_KEY, []);
  const isOwn = (entry: PendingTaskSync) => entry.type === "delete"
    ? !isSharedId(entry.taskId) || !cachedById.has(entry.taskId) : has(cachedById, entry.task);
  const own = queue.filter(isOwn);
  if (!setPendingTaskSyncQueue([...own, ...getPendingTaskSyncQueue(owner)], owner)) {
    return new Set(own.map(getPendingTaskId));
  }
  legacyCheckedFor = owner;
  const unproven = queue.filter(entry => !isOwn(entry));
  if (unproven.length) writeWithRoom(owner, TASK_SYNC_QUEUE_KEY, unproven);
  else localStorage.removeItem(TASK_SYNC_QUEUE_KEY);
  localStorage.removeItem(TASK_CACHE_KEY);
}

const MISSING_EDITS = "tasktide_missing_edits_v1";

export function keepMissingEdit(task: Task, owner = account()) {
  if (!owner) return;
  const key = accountKey(MISSING_EDITS, owner);
  const edits = readJsonStorage<Task[]>(key, []);
  const now = new Date().toISOString();
  if (!writeWithRoom(owner, key, [...edits, { ...task, id: newDeletionId(), createdAt: now, updatedAt: now,
    parentId: null, syllabusImportBatchId: undefined }])) return false;
  window.dispatchEvent(new Event("missing-task-edit"));
  return true;
}

export function firstMissingEdit(username: string) {
  if (!canSend() || account() !== normalizeAccount(username)) return undefined;
  const edits = readJsonStorage<Task[]>(accountKey(MISSING_EDITS, account()), []);
  return Array.isArray(edits) ? edits[0] : undefined;
}

export async function resolveMissingEdit(username: string, edit: Task, save: boolean) {
  if (firstMissingEdit(username)?.id !== edit.id) throw new Error("Edit changed");
  const key = accountKey(MISSING_EDITS, account());
  if (save) {
    const response = await requestOk("/tasks/recover-copy", { method: "POST",
      headers: { "Content-Type": "application/json" }, body: JSON.stringify(edit) });
    if ((await response.json()).id !== edit.id) throw new Error("Copy refused");
  }
  const remaining = readJsonStorage<Task[]>(key, []).filter(item => item.id !== edit.id);
  if (remaining.length) writeJsonStorage(key, remaining);
  else localStorage.removeItem(key);
  window.dispatchEvent(new Event("missing-task-edit"));
}

function getPendingTaskSyncQueue(owner = account()) {
  const queue = readJsonStorage<PendingTaskSync[]>(accountKey(TASK_SYNC_QUEUE_KEY, owner), []);
  return Array.isArray(queue) ? queue : [];
}

function removeTaskCache(owner: string) {
  localStorage.removeItem(accountKey(TASK_CACHE_KEY, owner));
  localStorage.removeItem(accountKey(PARTIAL_CACHE_KEY, owner));
}

function writeWithRoom(owner: string, key: string, value: unknown) {
  const data = JSON.stringify(value);
  try {
    localStorage.setItem(key, data);
  } catch {
    const hadCopy = localStorage.getItem(accountKey(TASK_CACHE_KEY, owner)) !== null;
    removeTaskCache(owner);
    if (hadCopy && owner === account() && !hasSignOutMark(owner)) for (const listener of taskCacheListeners) listener(true);
    try {
      localStorage.setItem(key, data);
    } catch {
      return false;
    }
  }
  return true;
}

function setPendingTaskSyncQueue(queue: PendingTaskSync[], owner: string) {
  const key = accountKey(TASK_SYNC_QUEUE_KEY, owner);
  if (queue.length) return writeWithRoom(owner, key, queue);
  localStorage.removeItem(key);
  return true;
}

export function enqueueTaskChanges(created: Task[], updated: Task[], deleted: string[], deletionId = newDeletionId()) {
  const owner = account();
  const entries: PendingTaskSync[] = [
    ...created.map(task => {
      const undo = deletions.get(accountKey(task.id, owner));
      return { type: "create" as const, task, ...(undo && { undo }) };
    }),
    ...updated.map(task => ({ type: "update" as const, task })),
    ...deleted.map(taskId => ({ type: "delete" as const, taskId, deletedAt: new Date().toISOString(), deletionId })),
  ];
  const queue = getPendingTaskSyncQueue(owner);
  const active = sending.get(owner);
  const isActive = (item: PendingTaskSync) => active !== undefined && sameEntry(item, active);
  const waiting = mergePendingTaskSyncQueue([...queue.filter(item => !isActive(item)), ...entries]);
  if (!setPendingTaskSyncQueue([...queue.filter(isActive), ...waiting], owner)) return false;

  if (canSend()) {
    const pending = new Set(queue.map(getPendingTaskId));
    for (const id of entries.map(getPendingTaskId)) if (!pending.has(id)) freshChanges.add(id);
  }
  for (const id of deleted) rememberDeletion(id, deletionId, owner);
  return true;
}

// INPUT: whether sending must stay paused until the page reloads
// OUTPUT: none
// EFFECT: Stops task saving and all planner requests while the signed-in account is being switched
export function pauseTaskSync(untilReload = false) {
  if (syncPaused !== "reload") syncPaused = untilReload ? "reload" : true;
}

// INPUT: none
// OUTPUT: none
// EFFECT: Restarts task saving after an account switch did not happen
export function resumeTaskSync() {
  if (syncPaused === "reload") return;
  syncPaused = false;
  void flushPendingTaskSync();
  void flushReminders(account());
}

// INPUT: change callback
// OUTPUT: unsubscribe function
// EFFECT: Reports when another window signs in to a different account
export function onAccountChangedElsewhere(onChange: () => void, onSession?: (expired: string | null) => void) {
  let reloading = false;
  function checkMark() {
    if (!account() || !hasSignOutMark(account())) return false;
    if (!reloading) {
      reloading = true;
      cancelWaitingSignOut();
      onChange();
    }
    return true;
  }
  function handleStorage(event: StorageEvent) {
    if (event.key !== USERNAME_KEY && event.key !== accountKey("tasktide_signed_out", account())) return;
    if (checkMark() || event.key !== USERNAME_KEY) return;
    if (event.newValue && normalizeAccount(event.newValue) !== account()) {
      cancelWaitingSignOut();
      return onChange();
    }
    if (event.newValue !== getUsername()) return;
    profileGeneration = ++authGeneration;
    if (event.newValue) lastSignIn = authGeneration;
    expiredUsername = event.newValue ? null : event.oldValue || activeAccount;
    onSession?.(expiredUsername);
  }
  window.addEventListener("storage", handleStorage, true);
  const visible = () => { if (document.visibilityState === "visible") checkMark(); };
  window.addEventListener("focus", checkMark, true);
  document.addEventListener("visibilitychange", visible, true);
  return () => {
    window.removeEventListener("storage", handleStorage, true);
    window.removeEventListener("focus", checkMark, true);
    document.removeEventListener("visibilitychange", visible, true);
  };
}

function getPendingTaskId(entry: PendingTaskSync) {
  return entry.type === "delete" ? entry.taskId : entry.task.id;
}

function normalizePendingTaskSync(entry: PendingTaskSync): PendingTaskSync {
  if (entry.type === "delete") {
    return entry;
  }

  return {
    ...entry,
    task: normalizeTasks([entry.task])[0],
  };
}

function mergePendingTaskSync(queue: PendingTaskSync[], nextEntry: PendingTaskSync) {
  const normalizedEntry = normalizePendingTaskSync(nextEntry);
  const taskId = getPendingTaskId(normalizedEntry);
  const existingIndex = queue.findIndex((entry) => getPendingTaskId(entry) === taskId);

  if (existingIndex === -1) {
    return [...queue, normalizedEntry];
  }

  const existing = queue[existingIndex];
  const write = existing.type === "delete" ? existing.replaced : existing;
  const mergedQueue = [...queue];
  mergedQueue[existingIndex] = normalizedEntry.type !== "delete" ? mergeTaskWrites(write, normalizedEntry)
    : { ...normalizedEntry, replaced: normalizedEntry.replaced ? mergeTaskWrites(write, normalizedEntry.replaced) : write };
  return mergedQueue;
}

// INPUT: a waiting save and the later save of the same task
// OUTPUT: one save with the later task
// EFFECT: Keeps that the task may still have to be created, and which deletions it undoes
function mergeTaskWrites(earlier: PendingTaskWrite | undefined, later: PendingTaskWrite): PendingTaskWrite {
  const undo = [...new Set([...(earlier?.undo ?? []), ...(later.undo ?? [])])];
  return { type: earlier?.type === "create" ? "create" : later.type, task: later.task, ...(undo.length && { undo }) };
}

function mergePendingTaskSyncQueue(queue: PendingTaskSync[]) {
  return queue.reduce<PendingTaskSync[]>(
    (mergedQueue, entry) => mergePendingTaskSync(mergedQueue, entry),
    []
  );
}

async function isOutdated(entry: PendingTaskSync, readServerTasks: () => Promise<Map<string, Task>>) {
  const time = Date.parse((entry.type === "delete" ? entry.deletedAt : entry.task.updatedAt) ?? "");
  if (!Number.isFinite(time)) return false;
  const serverTask = (await readServerTasks()).get(getPendingTaskId(entry));
  if (serverTask) return Date.parse(serverTask.updatedAt) > time;
  return false;
}

function sameEntry(first: PendingTaskSync | undefined, second: PendingTaskSync) {
  return JSON.stringify(first) === JSON.stringify(second);
}

const freshChanges = new Set<string>();
const deletions = new Map<string, string[]>();
const sending = new Map<string, PendingTaskSync>();
const flushing = new Map<string, Promise<QueueResult>>();

type QueueResult = { refused: number; skipped: number };

const taskCacheListeners = new Set<(refused: boolean) => void>();

export function onTaskCacheRefusal(change: (refused: boolean) => void) {
  function onStorage(event: StorageEvent) {
    if ((event.key === accountKey(TASK_CACHE_KEY, account()) || event.key === accountKey(PARTIAL_CACHE_KEY, account())) &&
      hasSavedTaskList()) change(false);
  }
  taskCacheListeners.add(change);
  window.addEventListener("storage", onStorage);
  return () => {
    taskCacheListeners.delete(change);
    window.removeEventListener("storage", onStorage);
  };
}

// INPUT: task list, and whether it is based on a list that really loaded
// OUTPUT: persisted browser task cache
// EFFECT: Keeps the most recent planner tasks available when the app is opened without a network connection
export function saveCachedTasks(tasks: Task[], complete = true) {
  const owner = account();
  if (!owner || hasSignOutMark(owner)) return false;
  try {
    if (!complete) writeJsonStorage(accountKey(PARTIAL_CACHE_KEY, owner), true);
    writeJsonStorage(accountKey(TASK_CACHE_KEY, owner), normalizeTasks(tasks));
    if (complete) localStorage.removeItem(accountKey(PARTIAL_CACHE_KEY, owner));
  } catch {
    removeTaskCache(owner);
    for (const listener of taskCacheListeners) listener(true);
    return false;
  }
  if (complete) for (const listener of taskCacheListeners) listener(false);
  return true;
}

function readTaskCopy() {
  const owner = account();
  const tasks = readJsonStorage<Task[] | null>(accountKey(TASK_CACHE_KEY, owner), null);
  if (!Array.isArray(tasks)) return;
  const complete = localStorage.getItem(accountKey(PARTIAL_CACHE_KEY, owner)) === null;
  return { tasks: [...withWaitingChanges(normalizeTasks(tasks)).values()], complete };
}

export function isTaskCachePartial() {
  return readTaskCopy()?.complete === false;
}

export function hasSavedTaskList() {
  return readTaskCopy()?.complete === true;
}

function withWaitingChanges(tasks: Task[]) {
  const byId = new Map(tasks.map(task => [task.id, task]));
  for (const entry of getPendingTaskSyncQueue()) {
    if (entry.type === "delete") byId.delete(entry.taskId);
    else byId.set(entry.task.id, entry.task);
  }
  return byId;
}

// INPUT: none
// OUTPUT: cached task list
// EFFECT: Restores planner tasks from browser storage when the backend cannot be reached
export function loadCachedTasks(): Task[] {
  return readTaskCopy()?.tasks ?? [];
}

// INPUT: pending task mutations
// OUTPUT: backend sync completion
// EFFECT: Replays offline task changes when the browser regains API access
export async function flushPendingTaskSync(): Promise<number> {
  return (await sendTaskQueue()).refused;
}

function sendTaskQueue(protect = false): Promise<QueueResult> {
  const owner = account();
  if (!canSend()) return Promise.resolve({ refused: 0, skipped: 0 });
  const active = flushing.get(owner);
  if (active) return active;
  if (!getPendingTaskSyncQueue(owner).length && !needsLegacyCheck(owner)) return Promise.resolve({ refused: 0, skipped: 0 });
  const run = drainTaskQueue(owner, protect).finally(() => {
    freshChanges.clear();
    flushing.delete(owner);
  });
  flushing.set(owner, run);
  return run;
}

async function drainTaskQueue(owner: string, protect: boolean) {
  const result: QueueResult = { refused: 0, skipped: 0 };
  let unclaimedIds: Set<string> | undefined;
  if (!protect && needsLegacyCheck(owner)) {
    try {
      unclaimedIds = await claimLegacyChanges(owner);
    } catch (error) {
      console.error("Failed to check older saved changes", error);
      return result;
    }
  }
  let serverTasks: Promise<Map<string, Task>> | undefined;
  const readServerTasks = () => serverTasks ??= requestJson<Task[]>("/tasks").then(tasks => new Map(tasks.map(task => [task.id, task])));
  const isStillOwner = () => canSend() && account() === owner;
  const failed: PendingTaskSync[] = [];
  const nextEntry = () => getPendingTaskSyncQueue(owner).find(item =>
    !unclaimedIds?.has(getPendingTaskId(item)) && !failed.some(entry => sameEntry(item, entry)));
  const initial = getPendingTaskSyncQueue(owner);
  const merged = mergePendingTaskSyncQueue(initial);
  if ((!protect || initial.length !== merged.length) && JSON.stringify(initial) !== JSON.stringify(merged)
      && !setPendingTaskSyncQueue(merged, owner)) return result;
  for (let entry = nextEntry(); entry && isStillOwner(); entry = nextEntry()) {
    const id = getPendingTaskId(entry);
    try {
      if (!freshChanges.has(id) && await isOutdated(entry, readServerTasks)) {
        if (protect) {
          failed.push(entry);
          continue;
        }
        result.skipped++;
      } else {
        const replaced = entry.type === "delete" ? entry.replaced : undefined;
        const sendsReplaced = replaced && (freshChanges.has(id) || !(await isOutdated(replaced, readServerTasks)));
        if (!isStillOwner()) break;
        if (!sameEntry(nextEntry(), entry)) continue;
        sending.set(owner, entry);
        if (sendsReplaced) {
          if (protect) {
            if (!await sendTaskWrite(replaced)) {
              failed.push(entry);
              continue;
            }
          } else await sendReplacedWrite(replaced);
          if (!isStillOwner()) break;
        }
        if (!(await sendTaskWrite(entry, protect))) {
          if (protect) {
            failed.push(entry);
            continue;
          }
          result.skipped++;
        }
        freshChanges.add(id);
      }
    } catch (error) {
      const refused = refusedTaskWrite(entry.type, error);
      if (protect) {
        if (!(error instanceof RequestError)) break;
        failed.push(entry);
        continue;
      }
      if (!refused) console.error("Failed to save task change", error);
      if (!refused && !(error instanceof RequestError && error.status === 500)) break;
      const queue = getPendingTaskSyncQueue(owner);
      if (queue.filter(item => getPendingTaskId(item) === id).length > 1) {
        if (!setPendingTaskSyncQueue(mergePendingTaskSyncQueue(queue), owner)) break;
        continue;
      }
      if (!refused) {
        failed.push(entry);
        continue;
      }
      if (entry.type === "update" && error instanceof RequestError && (error.status === 404 || error.apiError === "Invalid deadline")) {
        if (!keepMissingEdit(entry.task, owner)) {
          failed.push(entry);
          continue;
        }
      }
      result.refused++;
    } finally {
      sending.delete(owner);
    }
    if (!setPendingTaskSyncQueue(getPendingTaskSyncQueue(owner).filter(item => !sameEntry(item, entry)), owner)) break;
  }
  return result;
}

// INPUT: the change that a waiting deletion replaced
// OUTPUT: send completion
// EFFECT: Gives the server the last version before the task is deleted; a version it cannot save never stops the deletion
async function sendReplacedWrite(entry: PendingTaskWrite) {
  try {
    await sendTaskWrite(entry);
  } catch (error) {
    if (!refusedTaskWrite(entry.type, error) && !(error instanceof RequestError && error.status === 500)) throw error;
  }
}

// INPUT: queued task change
// OUTPUT: false when the server kept a later deletion instead
// EFFECT: Sends one task change to the server
async function sendTaskWrite(entry: PendingTaskSync, protect = false) {
  if (entry.type === "delete") {
    try {
      await requestOk(`/tasks/${entry.taskId}${entry.deletionId ? "?deletion=" + entry.deletionId : ""}`, { method: "DELETE" });
    } catch (error) {
      if (protect || !(error instanceof RequestError && error.status === 404 && error.apiError === "Task not found")) throw error;
    }
    return true;
  }
  const path = entry.type === "create" ? "/tasks" + (entry.undo?.length ? "?undo=" + entry.undo.join(",") : "") : `/tasks/${entry.task.id}`;
  const response = await requestOk(path, {
    method: entry.type === "create" ? "POST" : "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(entry.task),
  });
  const answer: { stored?: boolean } | null = await response.json().catch(() => null);
  return answer?.stored !== false;
}

export type SessionProfile = {
  username: string;
  role: AuthRole;
};

async function authorizedRequest(path: string, options: RequestInit = {}): Promise<Response | null> {
  if (syncPaused || (activeAccount && !canSend())) return null;
  const owner = account();
  const generation = authGeneration;
  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    credentials: "include",
    headers: {
      ...(options.headers ?? {}),
    },
  });

  if (response.status === 401 || response.status === 403) {
    const pending = generation === authGeneration ? passwordChange : undefined;
    if (response.status === 403 && path.startsWith("/help-questions/") &&
        await readErrorMessage(response, "") === "Admin access required") return response;
    if (pending) {
      const renewed = await pending;
      if (renewed === authGeneration && owner === account() && canSend()) return authorizedRequest(path, options);
    }
    if (generation === authGeneration && account() === owner && normalizeAccount(getUsername()) === owner) {
      clearSessionProfile(getUsername());
    }
    return null;
  }

  return response;
}

async function readErrorMessage(response: Response, fallbackMessage: string) {
  try {
    const payload = await response.clone().json();
    if (payload && typeof payload.error === "string" && payload.error.trim()) {
      return payload.error;
    }
  } catch {
    return fallbackMessage;
  }

  return fallbackMessage;
}

async function requestJson<T>(path: string, options: RequestInit = {}, fallbackMessage = "Network response was not ok") {
  const response = await authorizedRequest(path, options);
  if (!response) throw new Error("Authorized request unavailable");
  if (!response.ok) throw new Error(await readErrorMessage(response, fallbackMessage));
  return response.json() as Promise<T>;
}

export class RequestError extends Error {
  readonly status: number;
  readonly apiError: string;

  constructor(status: number, apiError: string, fallback: string) {
    super(apiError || fallback);
    this.status = status;
    this.apiError = apiError;
  }
}

function refusedTaskWrite(type: PendingTaskSync["type"], error: unknown) {
  if (!(error instanceof RequestError) || type === "delete") return false;
  return error.status === 413 || (error.status === 400 && Boolean(error.apiError))
    || (type === "update" && error.status === 404 && error.apiError === "Task not found");
}

async function requestOk(path: string, options: RequestInit = {}, fallbackMessage = "Network response was not ok") {
  const response = await authorizedRequest(path, options);
  if (!response) throw new Error("Authorized request unavailable");
  if (!response.ok) throw new RequestError(response.status, await readErrorMessage(response, ""), fallbackMessage);
  return response;
}

export async function readRecoveryResponse(response: Response) {
  if (!response.ok) throw new RequestError(response.status, "", response.statusText);
  try {
    return await response.json();
  } catch {
    throw new RequestError(response.status, "", "Unreadable response");
  }
}

export async function deletedTaskRequest(
  path: "/tasks/deleted" | "/tasks/restore",
  selector?: { id: string } | { deletionId: string },
  onRefused?: (count: number) => void,
  onSend?: () => void,
) {
  const owner = account();
  const generation = profileGeneration;
  const checkSession = () => {
    if (!getUsername() && expiredUsername) throw new RequestError(401, "", "Session expired");
    if (!canSend() || generation !== profileGeneration || account() !== owner) throw new Error("Account changed");
  };
  checkSession();
  const refused = await flushPendingTaskSync();
  checkSession();
  if (refused) onRefused?.(refused);
  if (needsLegacyCheck(owner) || getPendingTaskSyncQueue(owner).length) throw new Error("Unsent changes");
  onSend?.();
  const response = await authorizedRequest(path, selector ? {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(selector),
  } : {});
  checkSession();
  if (!response) throw new Error("Request unavailable");
  return readRecoveryResponse(response);
}

// INPUT: none
// OUTPUT: saved username
// EFFECT: Supplies the shell and release-notes features with the signed-in display name
export function getUsername() { return localStorage.getItem(USERNAME_KEY); }

// INPUT: none
// OUTPUT: saved session role
// EFFECT: Supplies role-aware frontend features with the signed-in privilege level
export function getUserRole(): AuthRole {
  return localStorage.getItem(ROLE_KEY) === "ADMIN" ? "ADMIN" : "USER";
}

// INPUT: none
// OUTPUT: admin privilege flag
// EFFECT: Lets frontend features switch between owner-only and admin-wide help views
export function isAdminUser() { return getUserRole() === "ADMIN"; }

// INPUT: session profile fields
// OUTPUT: persisted session profile
// EFFECT: Stores the signed-in browser profile alongside the server-managed session cookie
export function setAuth(username: string, role: AuthRole = "USER") {
  if (syncPaused !== "reload") syncPaused = false;
  cancelWaitingSignOut();
  activeAccount = normalizeAccount(username);
  legacyCheckedFor = "";
  saveSwitchedProfile(username, role);
}

// INPUT: profile of the account that was switched to
// OUTPUT: persisted session profile
// EFFECT: Signs in the next page load while changes made on the current page still belong to the previous account
export function saveSwitchedProfile(username: string, role: AuthRole = "USER") {
  localStorage.removeItem(accountKey("tasktide_signed_out", normalizeAccount(username)));
  expiredUsername = null;
  lastSignIn = profileGeneration = ++authGeneration;
  localStorage.setItem(USERNAME_KEY, username);
  localStorage.setItem(ROLE_KEY, role);
}

// INPUT: none
// OUTPUT: saved account list with switch tokens
// EFFECT: Lists saved accounts and migrates old string-only entries to the new shape
export function getSavedAccounts(): SavedAccount[] {
  return migrateSavedAccounts(readJsonStorage(SAVED_ACCOUNTS_KEY, []));
}

// INPUT: username and switch token
// OUTPUT: updated saved account list
// EFFECT: Stores up to ten accounts; re-adding an existing username refreshes its switch token
export function addSavedAccount(username: string, switchToken: string) {
  const normalizedUsername = username.trim();
  if (!normalizedUsername) return;
  const accounts = getSavedAccounts().filter(
    (a) => a.username.toLowerCase() !== normalizedUsername.toLowerCase()
  );
  writeJsonStorage(SAVED_ACCOUNTS_KEY, [{ username: normalizedUsername, switchToken }, ...accounts].slice(0, 10));
}

// INPUT: username
// OUTPUT: updated saved account list
// EFFECT: Removes one saved account from the switcher
export function removeSavedAccount(username: string) {
  const normalizedUsername = username.trim().toLowerCase();
  writeJsonStorage(
    SAVED_ACCOUNTS_KEY,
    getSavedAccounts().filter((a) => a.username.toLowerCase() !== normalizedUsername)
  );
}

// INPUT: username
// OUTPUT: stored switch token or null
// EFFECT: Supplies the account switcher with the credential needed for one-click switching
export function getSwitchToken(username: string): string | null {
  const normalizedUsername = username.trim().toLowerCase();
  const account = getSavedAccounts().find((a) => a.username.toLowerCase() === normalizedUsername);
  return account?.switchToken || null;
}

export function passwordChanged(username: string, switchToken?: string) {
  lastSignIn = ++authGeneration;
  if (switchToken) writeJsonStorage(SAVED_ACCOUNTS_KEY, [{ username, switchToken }]);
}

export function removeStoredProfile() {
  localStorage.removeItem(USERNAME_KEY);
  localStorage.removeItem(ROLE_KEY);
}

function clearSessionProfile(recoveryUsername: string | null) {
  expiredUsername = recoveryUsername;
  profileGeneration = ++authGeneration;
  removeStoredProfile();
  window.dispatchEvent(new Event("tasktide-profile-cleared"));
}

// INPUT: none
// OUTPUT: cleared auth keys
// EFFECT: Removes the local browser profile used by protected API features
export function clearAuth() {
  clearSessionProfile(null);
}

// INPUT: none
// OUTPUT: current session profile or null
// EFFECT: Restores the current browser session from the HttpOnly auth cookie
export async function loadSession(renewedSession = false): Promise<SessionProfile | null> {
  activeAccount = normalizeAccount(getUsername());
  for (const key of Object.keys(localStorage)) {
    if (!key.startsWith("tasktide_signed_out:")) continue;
    const owner = key.slice("tasktide_signed_out:".length);
    if (owner && hasSignOutMark(owner)) clearAccountCopies(owner);
  }
  const marked = activeAccount && hasSignOutMark(activeAccount);
  const stillMarked = () => marked && hasSignOutMark(activeAccount);
  const deadline = Date.now() + 8000;
  showLegacyCache(activeAccount);
  const generation = authGeneration;
  const hasSwitchedElsewhere = () => normalizeAccount(getUsername()) !== activeAccount;
  try {
    const request = fetch(`${API_URL}/session`, { credentials: "include" });
    const response = marked ? await withinLimit(request, 8000) : await request;
    if (!response) throw new Error("Session timed out");
    if (generation !== authGeneration) return getSavedSessionProfile();
    if (hasSwitchedElsewhere()) return loadSession();

    if (response.status === 401 || response.status === 403) {
      if (marked && !hasSignOutMark(activeAccount)) return loadSession();
      if (passwordChange) {
        const renewed = await passwordChange;
        if (renewed === authGeneration && !hasSwitchedElsewhere()) return loadSession(true);
        if (generation !== authGeneration) return getSavedSessionProfile();
      }
      clearAuth();
      activeAccount = "";
      return null;
    }

    if (!response.ok) {
      throw new Error("Failed to load session");
    }

    const body: Promise<SessionProfile> = response.json();
    const session = marked ? await withinLimit(body, deadline - Date.now()) : await body;
    if (generation !== authGeneration) return getSavedSessionProfile();
    if (hasSwitchedElsewhere()) return loadSession();
    if (stillMarked() && (!session || normalizeAccount(session.username) !== activeAccount)) {
      clearAuth();
      activeAccount = "";
      return null;
    }
    if (!session) throw new Error("Failed to load session");
    if (!renewedSession || session.username !== getUsername() || session.role !== getUserRole()) {
      setAuth(session.username, session.role);
    }
    return session;
  } catch (error) {
    if (generation !== authGeneration) return getSavedSessionProfile();
    if (hasSwitchedElsewhere()) return loadSession();
    const savedProfile = getSavedSessionProfile();
    if (stillMarked()) {
      clearAuth();
      activeAccount = "";
      return null;
    }
    if (savedProfile) {
      return savedProfile;
    }
    clearAuth();
    console.error("Failed to load session", error);
    return null;
  }
}

async function withinLimit<T>(work: Promise<T>, ms: number, abort?: () => void) {
  let timer: number;
  const timeout = new Promise<false>(resolve => {
    timer = window.setTimeout(() => { abort?.(); resolve(false); }, ms);
  });
  return Promise.race([work, timeout]).finally(() => window.clearTimeout(timer));
}

export function logoutUser() {
  const controller = new AbortController();
  return withinLimit(fetch(`${API_URL}/logout`, {
    method: "POST", credentials: "include", signal: controller.signal,
  }).then(answer => answer.status === 200, () => false), 8000, () => controller.abort());
}

const SIGNING_OUT = "tasktide_signing_out";
let signingOut = false;
let cancelSignOut: (() => void) | undefined;

export function cancelWaitingSignOut() {
  cancelSignOut?.();
}

export function isSigningOut() { return signingOut; }

function signOutStamp() {
  return readJsonStorage<{ time: number; id: string } | null>(SIGNING_OUT, null);
}

export function stampRemaining() {
  const time = signOutStamp()?.time;
  const now = Date.now();
  return typeof time === "number" && time <= now ? Math.max(0, time + 10000 - now) : 0;
}

export function hasSignOutMark(username: string) {
  return localStorage.getItem(accountKey("tasktide_signed_out", normalizeAccount(username))) !== null;
}

export async function waitForOtherLogout() {
  const until = Date.now() + 10000;
  while (stampRemaining()) {
    const delay = Math.min(stampRemaining(), until - Date.now());
    if (delay <= 0) return false;
    await new Promise<void>(resolve => {
      const finish = () => {
        window.removeEventListener("storage", changed);
        window.clearTimeout(timer);
        resolve();
      };
      const changed = (event: StorageEvent) => { if (event.key === SIGNING_OUT) finish(); };
      const timer = window.setTimeout(finish, delay);
      window.addEventListener("storage", changed);
    });
    if (localStorage.getItem(SIGNING_OUT) !== null && !stampRemaining()) return false;
  }
  return true;
}

export type SignOutQuestion = { count: number; hasImport: boolean };

function signOutSnapshot(owner: string) {
  const keys = [TASK_SYNC_QUEUE_KEY, REMINDER_QUEUE, MISSING_EDITS].map(key => accountKey(key, owner));
  const values = [...keys, syllabusDraftKey(owner)].map(key => [key, localStorage.getItem(key)] as const);
  const [tasks, reminders, edits, unfinished] = values;
  const state = reminderState(owner);
  const parse = (raw: string | null) => {
    try { return raw ? JSON.parse(raw) : null; } catch { return null; }
  };
  const length = (raw: string | null) => {
    const rows = parse(raw);
    return Array.isArray(rows) ? rows.length : 0;
  };
  const waiting = overlayReminders(readableReminders(parse(reminders[1])), state.temporary);
  const count = length(tasks[1]) + waiting.length + state.lost.length + length(edits[1]);
  const hasImport = typeof parse(unfinished[1])?.savedAt === "number";
  return { values, count, hasImport, memory: JSON.stringify([state.temporary, state.lost]) };
}

function attemptClear(clear: () => void) {
  try { clear(); } catch (error) { console.error(error); }
}

function clearAccountCopies(owner: string) {
  for (const key of [accountKey(TASK_CACHE_KEY, owner), accountKey(PARTIAL_CACHE_KEY, owner),
    accountKey(REMINDER_CACHE, owner), textChangesKey(owner)]) {
    attemptClear(() => localStorage.removeItem(key));
  }
}

function clearSignedOutAccount(owner: string, shown: ReturnType<typeof signOutSnapshot>, removeStamp: () => void) {
  const mark = () => localStorage.setItem(accountKey("tasktide_signed_out", owner), "1");
  const tryMark = () => {
    try { mark(); return true; } catch { return false; }
  };
  let marked = tryMark();
  clearAccountCopies(owner);
  marked = marked || tryMark();
  for (const [key, value] of shown.values) {
    attemptClear(() => {
      if (value !== null && localStorage.getItem(key) === value) localStorage.removeItem(key);
    });
  }
  reminderSync.delete(owner);
  attemptClear(() => {
    const saved = readJsonStorage<(SavedAccount | string)[]>(SAVED_ACCOUNTS_KEY, []);
    if (!Array.isArray(saved)) return;
    const kept = saved.filter(entry => {
      const name = typeof entry === "string" ? entry : entry?.username;
      return typeof name !== "string" || normalizeAccount(name) !== owner;
    });
    if (saved.length !== kept.length) writeJsonStorage(SAVED_ACCOUNTS_KEY, kept);
  });
  attemptClear(() => {
    if (normalizeAccount(getUsername()) !== owner) return;
    for (const key of [USERNAME_KEY, ROLE_KEY]) attemptClear(() => localStorage.removeItem(key));
  });
  profileGeneration = ++authGeneration;
  if (marked) return;
  try { mark(); } catch {
    removeStamp();
    attemptClear(mark);
  }
}

export async function signOut(username: string, ask: (question: SignOutQuestion) => Promise<boolean>,
  removePush: () => Promise<void>, onRetry?: (kind: "refused" | "skipped" | "reminder") => void): Promise<"done" | "stay" | "failed"> {
  const owner = normalizeAccount(username);
  let cancelled = false;
  const cancellation = new Promise<false>(resolve => {
    cancelSignOut = () => { cancelled = true; resolve(false); };
  });
  const current = () => !cancelled && owner === account();
  const id = newDeletionId();
  const stamp = () => {
    try { writeJsonStorage(SIGNING_OUT, { id, time: Date.now() }); } catch { return; }
  };
  const removeStamp = () => attemptClear(() => {
    if (signOutStamp()?.id === id) localStorage.removeItem(SIGNING_OUT);
  });
  let accepted = false;
  try {
    const ready = !stampRemaining() || await Promise.race([waitForOtherLogout(), cancellation]);
    if (!current()) return "stay";
    if (!ready) return "failed";
    if (canSend()) {
      let expired = false;
      const send = async () => {
        await Promise.allSettled([flushing.get(owner), reminderState(owner).running]);
        if (expired || !canSend() || !current()) return;
        await Promise.allSettled([sendTaskQueue(true), flushReminders(owner, true)]);
      };
      const sent = await withinLimit(Promise.race([send().catch(console.error), cancellation]), 5000, () => { expired = true; });
      if (!current()) return "stay";
      if (sent === false) return "failed";
    }
    if (!syncPaused) syncPaused = "logout";
    let shown = signOutSnapshot(owner);
    for (;;) {
      if (shown.count || shown.hasImport) {
        const leave = await Promise.race([ask(shown), cancellation]);
        if (!current() || !leave) return "stay";
      }
      if (stampRemaining()) {
        const ready = await Promise.race([waitForOtherLogout(), cancellation]);
        if (!current()) return "stay";
        if (!ready) return "failed";
      }
      const latest = signOutSnapshot(owner);
      if (JSON.stringify(latest) === JSON.stringify(shown)) break;
      shown = latest;
    }
    if (!current()) return "stay";
    cancelSignOut = undefined;
    signingOut = true;
    stamp();
    await removePush().catch(console.error);
    if (stampRemaining() && signOutStamp()?.id !== id) return "failed";
    stamp();
    const loggedOut = await logoutUser();
    if (!loggedOut) return "failed";
    accepted = true;
    clearSignedOutAccount(owner, shown, removeStamp);
    return "done";
  } finally {
    cancelSignOut = undefined;
    signingOut = false;
    removeStamp();
    if (syncPaused === "logout") syncPaused = false;
    if (!accepted && current() && canSend()) {
      const state = reminderState(owner);
      const lost = state.lost.length;
      void (async () => {
        const active = flushing.get(owner);
        if (active) await active.catch(console.error);
        if (!current() || !canSend()) return;
        const result = await sendTaskChanges();
        if (current() && result !== undefined) onRetry?.(result ? "refused" : "skipped");
      })().catch(console.error);
      void (async () => {
        if (state.running) await state.running.catch(console.error);
        if (!current() || !canSend()) return;
        await flushReminders(owner);
        if (current() && state.lost.length > lost) onRetry?.("reminder");
      })().catch(console.error);
    }
  }
}

// INPUT: none
// OUTPUT: task list from the backend
// EFFECT: Hydrates the signed-in planner with the user's saved tasks
export async function loadTasks(onRefused?: (count: number) => void, shouldCache = () => true, onCacheFallback?: (complete: boolean) => void): Promise<Task[]> {
  const owner = account();
  const refused = await flushPendingTaskSync();
  if (account() !== owner) throw new Error("Account changed");
  if (refused) onRefused?.(refused);
  try {
    const rows = await requestJson<(Task & { cleanupToken?: string })[]>("/tasks", { headers: { "X-Task-Cleanup": "1" } });
    const token = rows.find(row => row.cleanupToken)?.cleanupToken;
    for (const row of rows) delete row.cleanupToken;
    const serverTasks = normalizeTasks(rows);
    if (account() !== owner) throw new Error("Account changed");
    const byId = withWaitingChanges(serverTasks);
    const tasks = [...byId.values()];
    if (shouldCache() && saveCachedTasks(tasks)) {
      if (token && canSend() && serverTasks.every(row => !row.cleanupAfter || byId.get(row.id) === row)) void requestOk("/tasks/cleanup-received", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }),
      }).catch(() => {});
    }
    return tasks;
  } catch (error) {
    const copy = account() === owner && readTaskCopy();
    if (copy) {
      onCacheFallback?.(copy.complete);
      return copy.tasks;
    }
    console.error("Failed to load from server", error);
    throw error;
  }
}

// INPUT: one task
// OUTPUT: persisted task record
// EFFECT: Creates a task via the task CRUD API; one that was deleted on this page names those deletions, so it comes back
export function createTask(task: Task) {
  return persistTaskWrite(enqueueTaskChanges([task], [], []));
}

// INPUT: none
// OUTPUT: id for the tasks that are deleted together
// EFFECT: none
export function newDeletionId() {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${String(Math.random()).slice(2)}`;
}

function rememberDeletion(taskId: string, deletionId: string, owner: string) {
  const key = accountKey(taskId, owner);
  deletions.set(key, [...(deletions.get(key) ?? []), deletionId]);
}

// INPUT: tasks that are saved as new
// OUTPUT: ids of the deletions made on this page that these tasks undo
// EFFECT: none
export function getUndoneDeletions(tasks: Task[]) {
  return [...new Set(tasks.flatMap(task => deletions.get(accountKey(task.id, account())) ?? []))];
}

async function persistTaskWrite(stored: boolean) {
  if (!stored) throw new DOMException("Storage full", "QuotaExceededError");
  return sendTaskChanges();
}

export async function sendTaskChanges(): Promise<number | void> {
  const { refused, skipped } = await sendTaskQueue();
  if (refused || skipped) return refused;
}

// INPUT: one task
// OUTPUT: updated task record
// EFFECT: Updates a task via the task CRUD API
export const updateTask: (task: Task, previousTask?: Task) => Promise<number | void> =
  task => persistTaskWrite(enqueueTaskChanges([], [task], []));

// INPUT: syllabus import batch id, task ids from the page, and what to do when a waiting change was refused
// OUTPUT: delete completion
// EFFECT: Sends the waiting changes, then deletes all tasks of one syllabus import; deletes nothing while such a change cannot be sent
export async function deleteSyllabusBatch(batchId: string, taskIds: string[], onRefused?: () => void): Promise<void> {
  const owner = account();
  const isIncluded = (task?: Task) => task?.syllabusImportBatchId === batchId;
  if (await flushPendingTaskSync()) onRefused?.();
  if (account() !== owner) throw new Error("Account changed");
  if (getPendingTaskSyncQueue(owner).some(entry => isIncluded(entry.type === "delete" ? entry.replaced?.task : entry.task))) {
    throw new Error("Unsent changes");
  }
  const deletionId = newDeletionId();
  for (const id of taskIds) rememberDeletion(id, deletionId, owner);
  await requestOk(`/tasks/batch/${encodeURIComponent(batchId)}?deletion=${deletionId}`, { method: 'DELETE' });
  if (account() !== owner) return;
  const copy = readTaskCopy();
  if (copy) saveCachedTasks(copy.tasks.filter(task => !isIncluded(task)), copy.complete);
}

// INPUT: task id, and the id shared by all tasks deleted together
// OUTPUT: delete completion
// EFFECT: Deletes a task via the task CRUD API
export function deleteTask(taskId: string, deletionId = newDeletionId()) {
  return persistTaskWrite(enqueueTaskChanges([], [], [taskId], deletionId));
}

const REMINDER_CACHE = "tasktide_reminders_cache_v1";
const REMINDER_QUEUE = "tasktide_reminders_sync_queue_v1";

function readableReminders(rows: unknown): Reminder[] {
  return Array.isArray(rows) ? rows.filter(row => typeof row?.id === "string" && typeof row.title === "string") : [];
}

function readReminders(key: string, owner: string) {
  return readableReminders(readJsonStorage<unknown>(accountKey(key, owner), []));
}

function writeReminders(key: string, owner: string, rows: Reminder[]) {
  if (key === REMINDER_CACHE && hasSignOutMark(owner)) return false;
  try {
    if (rows.length) writeJsonStorage(accountKey(key, owner), rows);
    else localStorage.removeItem(accountKey(key, owner));
    return true;
  } catch {
    return false;
  }
}

function overlayReminders(rows: Reminder[], changes: Reminder[]) {
  return [...new Map([...rows, ...changes].map(row => [row.id, row])).values()];
}

type ReminderSync = {
  version: number;
  running?: Promise<void>;
  generation?: number;
  known?: Reminder[];
  temporary: Reminder[];
  lost: Reminder[];
};
const reminderSync = new Map<string, ReminderSync>();

function reminderState(owner: string): ReminderSync {
  if (!reminderSync.has(owner)) reminderSync.set(owner, { version: 0, temporary: [], lost: [] });
  return reminderSync.get(owner)!;
}

function knownReminders(owner: string) {
  return reminderState(owner).known ?? readReminders(REMINDER_CACHE, owner);
}

function rememberReminders(owner: string, rows: Reminder[]) {
  reminderState(owner).known = writeReminders(REMINDER_CACHE, owner, rows) ? undefined : rows;
}

function waitingReminders(owner: string) {
  return overlayReminders(readReminders(REMINDER_QUEUE, owner), reminderState(owner).temporary);
}

// INPUT: none
// OUTPUT: the last known reminders with the unsent changes on top
// EFFECT: Shows the Reminders page without asking the server
export function loadCachedReminders() {
  const owner = account();
  return overlayReminders(knownReminders(owner), waitingReminders(owner));
}

// INPUT: none
// OUTPUT: reminders that could neither be stored nor sent
// EFFECT: Forgets them, so each one is reported once
export function takeLostReminders() {
  return reminderState(account()).lost.splice(0);
}

// INPUT: one new or changed reminder
// OUTPUT: completion of the attempt to send it
// EFFECT: Keeps the change on the device first and then sends everything that waits
export function saveReminder(reminder: Reminder) {
  const owner = account();
  const state = reminderState(owner);
  state.version++;
  state.temporary = state.temporary.filter(row => row.id !== reminder.id);
  const queue = overlayReminders(readReminders(REMINDER_QUEUE, owner), [reminder]);
  if (!writeReminders(REMINDER_QUEUE, owner, queue)) state.temporary.push(reminder);
  return flushReminders(owner);
}

// INPUT: account whose changes wait
// OUTPUT: completion of the one run for this account
// EFFECT: Sends one change after the other; without a connection or after an account change they keep waiting
function flushReminders(owner: string, protect = false): Promise<void> {
  const state = reminderState(owner);
  const generation = profileGeneration;
  const current = () => canSend() && account() === owner && generation === profileGeneration;
  if (state.running) {
    if (state.generation === generation) return state.running;
    return state.running.then(() => { if (current()) return flushReminders(owner, protect); });
  }
  if (!waitingReminders(owner).length) return Promise.resolve();

  async function send() {
    const attempted = new Set<string>();
    while (current()) {
      const item = waitingReminders(owner).find(row => !attempted.has(JSON.stringify(row)));
      if (!item) break;
      const body = JSON.stringify(item);
      attempted.add(body);
      let lost = false;
      try {
        await requestOk("/reminders", {
          method: "POST", headers: { "Content-Type": "application/json" }, body,
        });
      } catch (error) {
        if (!(error instanceof RequestError)) break;
        if (protect || !refusedTaskWrite("create", error)) continue;
        lost = true;
      }
      if (!current()) break;
      if (!waitingReminders(owner).some(row => JSON.stringify(row) === body)) continue;
      state.version++;
      if (lost) state.lost.push(item);
      state.temporary = state.temporary.filter(row => row.id !== item.id);
      writeReminders(REMINDER_QUEUE, owner, readReminders(REMINDER_QUEUE, owner).filter(row => row.id !== item.id));
      const known = knownReminders(owner);
      const isNewerKnown = known.some(row => row.id === item.id && Date.parse(row.updatedAt) > Date.parse(item.updatedAt));
      if (!lost && !isNewerKnown) rememberReminders(owner, overlayReminders(known, [item]));
    }
    if (!protect && state.temporary.length) {
      state.version++;
      state.lost.push(...state.temporary.splice(0));
    }
  }

  state.generation = generation;
  state.running = send().finally(() => { state.running = undefined; });
  return state.running;
}

// INPUT: none
// OUTPUT: reminder list of the server with the unsent changes on top, or the known list when it cannot be read
// EFFECT: Sends waiting changes, and reads again if a reminder changed here or in another tab while the list was on its way
export async function loadReminders(): Promise<Reminder[]> {
  const owner = account();
  const generation = profileGeneration;
  const state = reminderState(owner);
  const stored = () => JSON.stringify([state.version, readReminders(REMINDER_CACHE, owner), readReminders(REMINDER_QUEUE, owner)]);
  await flushReminders(owner);
  while (owner === account() && generation === profileGeneration) {
    if (!canSend()) return loadCachedReminders();
    const before = stored();
    const rows = await requestJson<unknown>("/reminders").catch(() => null);
    if (owner !== account() || generation !== profileGeneration) break;
    if (before !== stored()) continue;
    if (Array.isArray(rows) && canSend()) rememberReminders(owner, readableReminders(rows));
    return loadCachedReminders();
  }
  throw new Error("Account changed");
}

// INPUT: none
// OUTPUT: role-scoped help-question list
// EFFECT: Loads either the signed-in user's questions or the admin review board
export async function loadHelpQuestions(): Promise<HelpQuestion[]> {
  try {
    return await requestJson<HelpQuestion[]>('/help-questions');
  } catch (error) {
    console.error("Failed to load help questions", error);
    return [];
  }
}

// INPUT: new help question payload
// OUTPUT: persisted help question record
// EFFECT: Publishes a signed-in user's question to the help board for admin review
export async function createHelpQuestion(question: { question: string }): Promise<HelpQuestion> {
  try {
    return await requestJson<HelpQuestion>('/help-questions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(question),
    });
  } catch (error) {
    console.error("Failed to save help question", error);
    throw error;
  }
}

// INPUT: help question id
// OUTPUT: delete completion
// EFFECT: Removes one help question from the admin review board
export async function deleteHelpQuestion(questionId: string): Promise<void> {
  try {
    await requestOk(`/help-questions/${questionId}`, {
      method: 'DELETE',
    });
  } catch (error) {
    console.error("Failed to delete help question", error);
    throw error;
  }
}

// INPUT: loaded task list
// OUTPUT: same task list with refreshed week marker
// EFFECT: Keeps the current week reference aligned with the recurrence feature
export function rolloverIfNeeded(tasks: Task[]): Task[] {
  const now = dayjs();
  const currentWeekStart = weekStartMonday(now);

  const lastWeekStart = localStorage.getItem(WEEK_KEY);
  if (!lastWeekStart || lastWeekStart !== currentWeekStart) {
    try { localStorage.setItem(WEEK_KEY, currentWeekStart); } catch { return tasks; }
  }
  return tasks;
}
