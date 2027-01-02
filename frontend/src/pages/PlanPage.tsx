import dayjs from "dayjs";
import { useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import AddIcon from "@mui/icons-material/Add";
import AutoAwesomeIcon from "@mui/icons-material/AutoAwesome";
import { useMediaQuery, Box, Stack, IconButton, Button, Dialog, DialogActions, DialogContent, DialogTitle, Menu, MenuItem, Typography } from "@mui/material";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import { useTranslation } from "react-i18next";
import type { Task, TaskHorizon } from "../types";
import { buildPlan, dateChoices, findPlace, listParents, moveRestoreFields, moveTask, type PlanTarget, type PlanGroup, type PlanRowData } from "../app/plan";
import { finishStamp, isOurs, shownTasks, stillOurs, type HeldTick } from "../app/heldTicks";
import { LookContext } from "../app/lookContext";
import { PlanPicture } from "../components/PlanPicture";
import { planProgress } from "../app/planProgress";
import { CaptureField, PlanCapture, type CaptureDraft } from "../components/PlanCapture";
import { formatPlanDate, formatTaskTime, isYmd } from "../app/date";
import { toPlainText } from "../app/noteMarkup";
import { RoutineReviewDialog } from "../components/RoutineReviewDialog";
import { keepMissingEdit } from "../app/storage";
import { isAfterDeadline, isScheduleOnly, listReviewTasks, normalizeTask, newOneTimeTask, getTaskOccurrence, isRecurringTask, completeTaskInCollection, reopenTaskInCollection, saveTaskCollection, type TaskSaveScope } from "../app/tasks";
import { reportStorageFull, type ShowToast } from "../app/toast";
import { PlanRow } from "../components/PlanRow";
import { EditableNote } from "../components/EditableNote";
import { NoteMarkup } from "../components/NoteMarkup";
import { useTaskDeletion } from "../components/useTaskDeletion";
import { useTaskNotes } from "../components/useTaskNotes";
import { RecurringScopeDialog } from "../components/RecurringScopeDialog";
import { ConfirmDeleteDialog } from "../components/ConfirmDeleteDialog";
import { shownTask, storedTask } from "../app/timeZones";
import { TaskDialog } from "../components/TaskDialog";
import { TextChangesDialog } from "../components/TextChangesDialog";
import type { SyllabusImportDialog } from "./SyllabusImportDialog";

const storageKey = "tasktide_plan_open_v2";
const defaults = { next: true, scheduled: false, overdue: true, old: false, done: false, horizon: true, direction: true };
const horizons = { next: "NEXT", horizon: "HORIZON", direction: "DIRECTION" } as const satisfies Record<string, TaskHorizon>;
type Section = keyof typeof horizons;
type Fold = keyof typeof defaults;
const groupHeading = { fontSize: "0.9375rem", fontWeight: 700, letterSpacing: "normal", textTransform: "none", color: "text.secondary" } as const;
const nextGroups = ["today", "overdue", "anytime", "later", "old", "done"] as const;

function readFolds(): typeof defaults {
  for (const key of [storageKey, "tasktide_plan_open_v1"]) {
    try {
      const saved = JSON.parse(localStorage.getItem(key) ?? "null");
      if (!saved || typeof saved !== "object" || Array.isArray(saved)) continue;
      const result = { ...defaults };
      for (const fold of Object.keys(result) as Fold[]) {
        if (key !== storageKey && (fold === "horizon" || fold === "direction")) continue;
        if (typeof saved[fold] === "boolean") result[fold] = saved[fold];
      }
      return result;
    } catch { continue; }
  }
  return defaults;
}

type Place = { row: PlanRowData; group: PlanGroup; path: string; siblings: PlanRowData[]; parentPath?: string };

function rowPath(row: PlanRowData, group: PlanGroup, parentPath?: string) {
  return parentPath ? parentPath + "/" + row.key : (group === "done" ? "done:" : "open:") + row.key;
}
function contains(path: string, detail?: string) { return !!detail && (detail === path || detail.startsWith(path + "/")); }
function sectionOf(group: PlanGroup): Section { return group === "horizon" || group === "direction" ? group : "next"; }

// INPUT: the rows on the page and the path of the opened row
// OUTPUT: the longest part of that path that is still on the page
// EFFECT: none
function openPath(rows: PlanRowData[], detail: string | undefined, group: PlanGroup, parentPath?: string): string | undefined {
  for (const row of rows) {
    const path = rowPath(row, group, parentPath);
    if (contains(path, detail)) return openPath(row.steps ?? [], detail, group, path) ?? path;
  }
}

// INPUT: the rows on the page and the id of a task
// OUTPUT: the path of the first row that shows it
// EFFECT: none
function pathOf(rows: PlanRowData[], id: string, group: PlanGroup, parentPath?: string): string | undefined {
  for (const row of rows) {
    const path = rowPath(row, group, parentPath);
    const found = row.task.id === id ? path : pathOf(row.steps ?? [], id, group, path);
    if (found) return found;
  }
}

function localDay() { return dayjs().format("YYYY-MM-DD"); }
function localMinute() { return dayjs().format("YYYY-MM-DD HH:mm"); }
function useMinute() {
  const [minute, setMinute] = useState(localMinute);
  useEffect(() => {
    const refresh = () => setMinute(localMinute());
    const timer = window.setInterval(refresh, 60000);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);
  return minute;
}

export function PlanDate() {
  const { i18n } = useTranslation();
  const [today] = useMinute().split(" ");
  return new Intl.DateTimeFormat(i18n.resolvedLanguage, { weekday: "long", month: "long", day: "numeric" }).format(dayjs(today).toDate());
}

type Props = {
  tasks: Task[]; getTasks: () => Task[]; setTasks: (next: Task[]) => void; showToast?: ShowToast;
  reviewIsDue?: () => boolean; onReviewClose?: () => void;
  tasksIncomplete?: boolean; ensureTasksLoaded?: () => Promise<boolean>; reloadTasks?: () => Promise<void>; onTaskDialogVisibilityChange?: (open: boolean) => void;
};

export function PlanPage({ tasksIncomplete, tasks, getTasks, setTasks, showToast, ensureTasksLoaded, reloadTasks, reviewIsDue, onReviewClose, onTaskDialogVisibilityChange }: Props) {
  const { t, i18n } = useTranslation();
  const clean = useContext(LookContext).planView === "clean";
  const [today, time] = useMinute().split(" ");
  const reduced = useMediaQuery("(prefers-reduced-motion: reduce)", { noSsr: true });
  const [held, setHeld] = useState<HeldTick[]>([]);
  const timer = useRef<number | undefined>(undefined);
  const afterMove = useRef<string[]>([]);
  const lastActive = useRef<HeldTick[]>([]);
  const focused = document.activeElement;
  const active = useMemo(() => reduced ? [] : stillOurs(tasks, held), [tasks, held, reduced]);
  if (active.length !== held.length) setHeld(active);
  const holding = active.length > 0;
  useEffect(() => {
    if (holding) return () => window.clearTimeout(timer.current);
  }, [holding]);
  const shown = useMemo(() => shownTasks(tasks, active), [tasks, active]);
  const savedGroups = useMemo(() => buildPlan(tasks, today), [tasks, today]);
  const groups = useMemo(() => shown === tasks ? savedGroups : buildPlan(shown, today), [shown, tasks, savedGroups, today]);
  const [folds, setFolds] = useState(readFolds);
  const [inline, setInline] = useState<Section>();
  const [drafts, setDrafts] = useState({ next: "", horizon: "", direction: "" });
  const [detail, setDetail] = useState<string>();
  const [editing, setEditing] = useState<Place & { day: string; open: boolean }>();
  const [deleting, setDeleting] = useState<Place & { scope: TaskSaveScope }>();
  const [clearing, setClearing] = useState<PlanRowData[]>();
  const [menu, setMenu] = useState<Place & { anchor: HTMLElement }>();
  const [picker, setPicker] = useState<Place & { date: string; anchor: HTMLElement }>();
  const focusTargets = useRef<string[]>([]);
  const keepScroll = useRef(false);
  const focusAfterDialog = useRef<string[]>([]);
  function focusFirst(targets: string[], preventScroll = false) {
    for (const id of targets) {
      const element = document.getElementById(id);
      if (element && !element.closest("[inert]")) return element.focus({ preventScroll });
    }
  }
  useLayoutEffect(() => {
    focusFirst(focusTargets.current, keepScroll.current);
    focusTargets.current = [];
    keepScroll.current = false;
  });
  useLayoutEffect(() => {
    const moved = lastActive.current.some(tick => !active.includes(tick));
    lastActive.current = active;
    if (moved && focused && !focused.isConnected && document.activeElement === document.body) focusFirst(afterMove.current, true);
  });
  const shownPath = (Object.keys(groups) as PlanGroup[]).reduce<string | undefined>((found, group) => {
    if (found || (group !== "horizon" && group !== "direction" && !folds.next) || (group in folds && !folds[group as Fold])) return found;
    return openPath(groups[group], detail, group);
  }, undefined);
  const deletion = useTaskDeletion(getTasks, setTasks, showToast, reloadTasks);
  const notes = useTaskNotes(getTasks, setTasks, today, id => !contains(id, shownPath), showToast);
  useEffect(() => { if (shownPath !== detail) setDetail(current => current === detail ? shownPath : current); }, [shownPath, detail]);
  const [stepDrafts, setStepDrafts] = useState<Record<string, CaptureDraft & { title: string }>>({});
  const [aloneFocus, setAloneFocus] = useState<string>();
  const typingStep = useRef<string | undefined>(undefined);
  const drafting = Object.entries(stepDrafts).filter(([, draft]) => draft.text);
  const hasDrafts = drafting.length > 0;
  const parentIds = useMemo(() => new Set(hasDrafts ? listParents(shown, today).map(task => task.id) : []), [shown, today, hasDrafts]);
  const alone = Object.entries(stepDrafts).filter(([id, draft]) => aloneFocus === id || (draft.text && !parentIds.has(id)));
  useLayoutEffect(() => {
    const id = typingStep.current;
    if (!id || document.activeElement !== document.body) return;
    typingStep.current = undefined;
    if (alone.some(([key]) => key === id)) return focusFirst(["alone-" + id + "-input"]);
    if (!stepDrafts[id]?.text) return;
    for (const group of ["horizon", "direction"] as const) {
      const path = pathOf(groups[group], id, group);
      if (!path) continue;
      if (!folds[group]) toggle(group);
      setDetail(path);
      focusTargets.current = ["step-" + path + "-input"];
      return;
    }
  });
  useEffect(() => {
    if (!aloneFocus) return;
    const leave = (event: MouseEvent) => {
      if (!document.getElementById("alone-" + aloneFocus)?.contains(event.target as Node)) setAloneFocus(undefined);
    };
    window.addEventListener("click", leave);
    return () => window.removeEventListener("click", leave);
  }, [aloneFocus]);
  const notesScope = notes.scopeRequest, editorOpen = !!editing?.open;
  const location = useLocation();
  const navigate = useNavigate();
  const [captureBusy, setCaptureBusy] = useState(false);
  const [aiMenu, setAiMenu] = useState<{ anchor: HTMLElement; dismissed?: boolean }>();
  useEffect(() => {
    if (!aiMenu?.dismissed) return;
    aiMenu.anchor.focus();
    if (captureBusy || document.activeElement !== aiMenu.anchor) setAiMenu(undefined);
  }, [aiMenu, captureBusy]);
  const [texting, setTexting] = useState<{ words?: string } | undefined>(() =>
    typeof location.state?.textChanges === "string" ? { words: location.state.textChanges } : undefined);
  const [Syllabus, setSyllabus] = useState<typeof SyllabusImportDialog>();
  const [syllabusOpen, setSyllabusOpen] = useState(false);
  const syllabusVisible = !!Syllabus && syllabusOpen;
  useEffect(() => {
    if (location.state?.textChanges) navigate(location.pathname + location.search, { replace: true, state: null });
  }, [location, navigate]);
  async function openSyllabus() {
    setSyllabusOpen(true);
    try {
      const loaded = (await import("./SyllabusImportDialog")).SyllabusImportDialog;
      setSyllabus(() => loaded);
    } catch {
      setSyllabusOpen(false);
      showToast?.(t("textChanges.syllabusUnavailable"), "error");
      if (clean && document.activeElement === document.body) focusFirst(["ai-changes", "heading-next"]);
    }
  }
  const [review, setReview] = useState<Task[]>();
  const busy = !!(editorOpen || deleting || clearing || menu || picker || notesScope || notes.editor.edit || aiMenu || texting || syllabusOpen ||
    (inline && folds[inline]) || captureBusy || hasDrafts);
  useEffect(() => {
    if (review || busy || !reviewIsDue?.()) return;
    const rows = listReviewTasks(tasks, today, "undecided");
    if (rows.length) setReview(rows);
  }, [reviewIsDue, review, busy, tasks, today]);
  useEffect(() => {
    onTaskDialogVisibilityChange?.(!!review || editorOpen || !!picker || !!deleting || !!notesScope || !!clearing || !!texting || syllabusVisible);
    return () => onTaskDialogVisibilityChange?.(false);
  }, [review, editorOpen, picker, deleting, notesScope, clearing, texting, syllabusVisible, onTaskDialogVisibilityChange]);
  function toggle(key: Fold) {
    typingStep.current = undefined;
    const next = { ...folds, [key]: !folds[key] };
    setFolds(next);
    try { localStorage.setItem(storageKey, JSON.stringify(next)); } catch { return; }
  }
  function missing() { showToast?.(t("toast.taskAlreadyDeleted"), "info"); }
  function stoppedRepeating(source: Task | undefined, scope?: TaskSaveScope) {
    if (scope !== "single" || !source || isRecurringTask(source)) return false;
    showToast?.(t("note.changedElsewhere"), "info");
    return true;
  }
  function reopen(finish: HeldTick, restoreDetails = false) {
    const current = getTasks();
    const source = current.find(item => item.id === finish.id);
    setHeld(previous => previous.includes(finish) ? previous.filter(tick => tick !== finish) : previous);
    if (!source) return missing();
    if (!isOurs(current, finish)) {
      if (finishStamp(source, finish.occurrenceDate)) showToast?.(t("note.changedElsewhere"), "info");
      return;
    }
    setTasks(reopenTaskInCollection(current, finish.id, { occurrenceDateYmd: finish.occurrenceDate }));
    if (restoreDetails) setDetail(finish.path);
  }
  function heldTick(row: PlanRowData) { return active.find(tick => tick.id === row.task.id && tick.occurrenceDate === row.occurrenceDate); }
  function focusAfterRow(place: Place) { focusTargets.current = targetsAfterRow(place); }
  function targetsAfterRow({ row, group, siblings, parentPath }: Place) {
    const disappears = sectionOf(group) === "next" && !(group === "today" && groups.scheduled.length) &&
      groups[group].every(item => item.key === row.key || heldTick(item));
    const index = siblings.findIndex(item => item.key === row.key);
    return [...siblings.slice(index + 1), ...siblings.slice(0, index).reverse()].filter(item => !heldTick(item))
      .map(item => rowPath(item, group, parentPath)).flatMap(path => ["check-" + path, "details-" + path])
      .concat(parentPath ? "details-" + parentPath : [], disappears ? [] : "heading-" + group, "heading-next");
  }
  function move(place: Place, target: PlanTarget) {
    const { row } = place;
    const current = getTasks();
    const source = current.find(task => task.id === row.task.id);
    if (!source) return missing();
    if (source.completedAt || source.done || isRecurringTask(source)) return;
    const day = localDay();
    if (source.deadline && (target === "NEXT" || target === "HORIZON" || target === "DIRECTION")) return;
    const moved = moveTask(source, target, day);
    if (moved === source) return;
    if (isAfterDeadline(moved, source)) {
      showToast?.(t("plan.moveRefused", { date: formatPlanDate(i18n.resolvedLanguage, day, moved.deadline!) }), "warning", {
        durationMs: 5000, actionLabel: t("common.edit"), onAction: () => {
          const task = getTasks().find(item => item.id === source.id);
          if (!task) return missing();
          setEditing({ ...place, row: { ...row, task }, day: localDay(), open: true });
        },
      });
      return;
    }
    const restore = moveRestoreFields(source, moved);
    focusAfterRow(place);
    setDetail(place.parentPath);
    const next = current.map(task => task === source ? { ...moved, updatedAt: new Date().toISOString() } : task);
    setTasks(next);
    const destination = [placeName(next, source.id, day), moved.date && formatPlanDate(i18n.resolvedLanguage, day, moved.date)].filter(Boolean).join(" · ");
    showToast?.(t("plan.moved", { destination }), "success", { durationMs: 5000, actionLabel: t("note.undo"), onAction: () => {
      const latest = getTasks();
      const task = latest.find(item => item.id === source.id);
      if (!task) return missing();
      if (isAfterDeadline({ ...task, ...restore })) return showToast?.(t("note.changedElsewhere"), "info");
      setTasks(latest.map(task => task.id === source.id ? { ...task, ...restore, updatedAt: new Date().toISOString() } : task));
    } });
  }
  function skip(place: Place) {
    const { row } = place;
    const day = row.occurrenceDate;
    if (!day) return;
    const current = getTasks();
    const source = current.find(task => task.id === row.task.id);
    if (!source) return missing();
    if (!getTaskOccurrence(source, day) || !isRecurringTask(source)) return;
    focusAfterRow(place);
    setDetail(place.parentPath);
    deletion.removeDay(source, day);
  }
  function tick(place: Place, pending?: HeldTick, byPointer = false) {
    const { row, group, path, parentPath } = place;
    const current = getTasks();
    if (pending) return reopen(pending);
    const source = current.find(item => item.id === row.task.id);
    if (!source) return missing();
    if (document.getElementById("row-" + path)?.contains(document.activeElement)) {
      focusAfterRow(place);
      keepScroll.current = byPointer && !reduced && group !== "done";
    }
    if (group === "done") return setTasks(reopenTaskInCollection(current, row.task.id, { occurrenceDateYmd: row.occurrenceDate }));
    if (finishStamp(source, row.occurrenceDate)) return;
    const wasOpen = contains(path, detail);
    const completedAt = new Date().toISOString();
    const finish = { id: row.task.id, occurrenceDate: row.occurrenceDate, completedAt, path };
    setTasks(completeTaskInCollection(current, finish.id, { occurrenceDateYmd: finish.occurrenceDate, completedAt }));
    if (reduced) {
      if (wasOpen) setDetail(parentPath);
    } else {
      afterMove.current = targetsAfterRow(place);
      setHeld(previous => [...previous, finish]);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setHeld([]), 900);
    }
    showToast?.(t("toast.taskDone"), "success", { durationMs: 5000, actionLabel: t("note.undo"), onAction: () => reopen(finish, wasOpen) });
  }
  function heading(key: Fold, level: "h2" | "h3", count?: number) {
    const soon = key === "old" ? groups.old.filter(({ task }) => task.cleanupAfter &&
      task.cleanupAfter <= dayjs(today).add(14, "day").format("YYYY-MM-DD")).length : 0;
    return <Typography component={level} sx={level === "h2" ? { fontSize: key === "next" ? "1.5rem" : "1.25rem", fontWeight: 700, minWidth: 0 } :
      { ...groupHeading, mt: 1, color: key === "overdue" ? "warning.dark" : "text.secondary" }}>
      <Button id={"heading-" + key} aria-expanded={folds[key]} onClick={() => toggle(key)} color="inherit"
        startIcon={<ExpandMoreIcon sx={{ transform: folds[key] ? undefined : "rotate(-90deg)" }}/>}
        sx={{ font: "inherit", maxWidth: "calc(100% + 4px)", letterSpacing: "inherit", textTransform: "inherit", textAlign: "left", minHeight: 44, px: 0.5, ml: -0.5 }}>
        <Box component="span" sx={{ minWidth: 0, overflowWrap: "break-word" }}>{t("plan."+key)}{count !== undefined && ' ('+count+')'}
          {soon > 0 && " · " + t("cleanup.soon", { count: soon })}</Box>
      </Button>
    </Typography>;
  }
  function scheduledLine() {
    const next = groups.scheduled.find(({ day, task }) =>
      day === today && /^([01]\d|2[0-3]):[0-5]\d/.test(task.startTime ?? "") && task.startTime!.slice(0, 5) > time)?.task;
    return <Button id="heading-scheduled" aria-expanded={folds.scheduled} onClick={() => toggle("scheduled")} color="inherit"
      startIcon={<ExpandMoreIcon sx={{ transform: folds.scheduled ? undefined : "rotate(-90deg)" }}/>}
      sx={{ minHeight: 44, maxWidth: "100%", px: 0.5, ml: -0.5, mb: 0.75, color: "text.secondary", textTransform: "none", textAlign: "left", overflowWrap: next ? "anywhere" : "break-word" }}>
      {[t("plan.scheduled", { count: groups.scheduled.length }), next && t("plan.scheduledNext", {
        time: formatTaskTime(next.startTime!, i18n.resolvedLanguage), title: toPlainText(next.title) })].filter(Boolean).join(" · ")}
    </Button>;
  }
  function listOld() {
    const listed = new Set(groups.old.map(row => row.task.id));
    const rows = buildPlan(getTasks(), localDay()).old.filter(row => listed.has(row.task.id));
    if (rows.length) setClearing(rows);
    else missing();
  }
  function clearOld() {
    if (!clearing) return;
    const current = getTasks();
    const snapshot = new Map(clearing.map(row => [row.task.id, row.task]));
    const eligible = buildPlan(current, localDay()).old.filter(({ task }) => {
      const before = snapshot.get(task.id);
      return before && before.date === task.date && before.endDate === task.endDate && before.deadline === task.deadline;
    });
    const ids = new Set(eligible.map(row => row.task.id));
    focusTargets.current = ["clear-old", "heading-old", "heading-next"];
    setClearing(undefined);
    if (ids.size) deletion.removeTasks(ids, t("plan.cleared", { count: ids.size }));
    else showToast?.(t("plan.cleared", { count: 0 }), "info");
  }
  function placeName(all: Task[], id: string, day: string) {
    const place = findPlace(all, day, id);
    const section = t("plan." + (place ? sectionOf(place.group) : "next"));
    return place?.parent ? t("plan.under", { section, title: toPlainText(place.parent.title) }) : section;
  }
  function add(title: string, target: PlanTarget, origin: Section = "next", parent?: Task) {
    const day = localDay();
    const current = getTasks();
    if (parent && !listParents(current, day).some(task => task.id === parent.id)) {
      showToast?.(t("plan.stepRefused", { title: toPlainText(parent.title) }), "warning");
      return false;
    }
    const task = { ...storedTask(moveTask(newOneTimeTask(null, title), target, day)), ...(parent && { parentId: parent.id }) };
    const next = [...current, task];
    setTasks(next);
    const group = findPlace(next, day, task.id)?.group ?? "anytime";
    const section = sectionOf(group);
    if (parent || section !== origin || !folds[section] || ((group === "old" || group === "overdue") && !folds[group])) {
      showToast?.(t("plan.added", { section: placeName(next, task.id, day) }), "info");
    }
    return true;
  }
  function sectionHeading(section: Section, count?: number) {
    const label = t("plan.sectionAdd", { section: t("plan." + section) });
    return <>
      <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 1 }}>
        {heading(section, "h2", count)}
        <IconButton id={"add-" + section} aria-label={label} sx={{ width: 44, height: 44, flexShrink: 0, color: "text.secondary" }} onClick={() => {
          if (!folds[section]) toggle(section);
          setInline(section);
          document.getElementById("capture-" + section)?.querySelector("input")?.focus();
        }}><AddIcon/></IconButton>
      </Box>
      {inline === section && folds[section] && <Box id={"capture-" + section}><CaptureField autoFocus label={label}
        text={drafts[section]} change={value => setDrafts(previous => ({ ...previous, [section]: value }))}
        add={title => add(title, horizons[section], section)} close={escape => {
          setInline(current => current === section ? undefined : current);
          if (escape) document.getElementById("add-" + section)?.focus();
        }}/></Box>}
    </>;
  }
  function latestRow({ row, group }: Place) {
    const source = getTasks().find(task => task.id === row.task.id);
    if (row.occurrenceDate) {
      if (!source || !buildPlan([source], today)[group].some(item => item.key === row.key)) return;
      const task = normalizeTask(source);
      return { ...row, task: { ...task, ...task.occurrenceOverrides?.[row.occurrenceDate] } };
    }
    if (!source || isRecurringTask(source)) return;
    const task = normalizeTask(source);
    return isScheduleOnly(task) || !!task.completedAt === (group === "done") ? { ...row, task } : undefined;
  }
  function stepCapture(row: PlanRowData, path: string) {
    const { id, title } = row.task;
    return <Box sx={{ pr: 0.5, pb: 1 }} onFocus={() => { typingStep.current = id; }} onBlur={() => { typingStep.current = undefined; }}><PlanCapture id={"step-" + path} label={t("plan.addStep", { title: toPlainText(title) })} placeholder={t("plan.addStepHint")}
      draft={{ value: stepDrafts[id] ?? { text: "", date: "" }, change: value => setStepDrafts(previous => ({ ...previous, [id]: { ...value, title } })) }}
      add={(name, target) => add(name, target, "next", row.task)}/></Box>;
  }
  function renderRows(group: PlanGroup, siblings = groups[group], parentPath?: string, depth = 0): ReactNode {
    return siblings.map(row => {
      const rowGroup = parentPath ? row.group! : group;
      const path = rowPath(row, group, parentPath);
      const place: Place = { row, group: rowGroup, path, siblings, parentPath };
      const pending = heldTick(row);
      const open = contains(path, detail);
      const day = row.occurrenceDate ?? today;
      const takesSteps = rowGroup === "horizon" || rowGroup === "direction";
      return <PlanRow key={row.key} path={path} nested={!!parentPath} row={row} today={today} date={row.day} endDate={row.occurrenceDate ? undefined : row.task.endDate}
        direction={rowGroup === "direction" && !row.task.date} scheduled={rowGroup === "scheduled"} done={rowGroup === "done"} held={!!pending} burst={pending?.path === path ? pending.completedAt : undefined} open={open}
        onToggle={() => {
          typingStep.current = undefined;
          setDetail(open ? parentPath : path);
        }} onTick={byPointer => tick(place, pending, byPointer)}
        onAddStep={takesSteps ? () => { setDetail(path); focusTargets.current = ["step-" + path + "-input"]; } : undefined}
        steps={(!!row.steps?.length || takesSteps) && <Box sx={depth < 3 ? { pl: 1.5, pr: 0.5 } : { "& > h4, & > :last-child:not(.MuiPaper-root)": { pl: 1.5 } }}>
          {!!row.steps?.length && <><Typography component="h4" sx={{ ...groupHeading, mb: 0.5 }}>{t("plan.steps", { count: row.steps.length })}</Typography>
            {renderRows(group, row.steps, path, depth + 1)}</>}
          {takesSteps && stepCapture(row, path)}
        </Box>}
        onDoubleClick={event => {
          if (open && rowGroup !== "done" && !pending && !notes.scopeRequest) notes.openNote(event, path, row.task, day);
        }}
        actions={rowGroup !== "done" && (row.occurrenceDate ? <Button onClick={() => skip(place)}>{t("plan.skip")}</Button> : rowGroup !== "scheduled" && <Button aria-haspopup="menu" aria-expanded={menu?.path === path}
          onClick={event => {
            const task = getTasks().find(item => item.id === row.task.id);
            if (!task) return missing();
            event.currentTarget.focus();
            setMenu({ ...place, row: { ...row, task }, anchor: event.currentTarget });
          }}>{t("plan.moveTo")}</Button>)}
        onEdit={() => {
          const latest = latestRow(place);
          if (latest) setEditing({ ...place, row: latest, day, open: true }); else missing();
        }}
        onDelete={row.occurrenceDate ? undefined : () => setDeleting({ ...place, scope: "series" })}>
        {rowGroup === "done" ? <NoteMarkup source={row.task.description ?? ""} mode="note"/> :
          <EditableNote id={path} source={row.task.description ?? ""} editor={notes.editor} paused={!!notes.scopeRequest}
            onToggleCheckbox={offset => notes.toggleCheckbox(row.task, offset, day)}/>}
      </PlanRow>;
    });
  }
  const batch = deleting && tasks.find(task => task.id === deleting.row.task.id)?.syllabusImportBatchId;
  return <Box {...notes.noteEvents} sx={{ "--plan-edge": { xs: "16px", md: "max(40px, (100% - 1240px) / 2)" }, pb: { xs: "calc(64px + env(safe-area-inset-bottom))", md: 3 } }}>
    <PlanPicture clean={clean} {...planProgress(savedGroups)} date={new Intl.DateTimeFormat(i18n.resolvedLanguage, { dateStyle: "full" }).format(dayjs(today).toDate())}/>
    <Box sx={{ mx: "var(--plan-edge)", position: "relative", mt: "-30px" }}>
      {review && <RoutineReviewDialog tasks={review} getTasks={getTasks} setTasks={setTasks} mode="undecided"
        showToast={showToast} onClose={onReviewClose} onExited={() => setReview(undefined)}/>}
      <PlanCapture add={add} onBusyChange={setCaptureBusy} permanent menuOpen={!!aiMenu} inline={alone.length > 0}>
        <Button id="ai-changes" aria-haspopup="menu" aria-expanded={!!aiMenu && !aiMenu.dismissed} startIcon={<AutoAwesomeIcon/>} sx={{ minHeight: 44, textTransform: "none" }}
          onClick={event => setAiMenu({ anchor: event.currentTarget })}>{t("textChanges.open")}</Button>
      </PlanCapture>
      {aiMenu && !aiMenu.dismissed && <Menu open disableRestoreFocus={clean} anchorEl={aiMenu.anchor}
        onClose={() => setAiMenu(clean ? { anchor: aiMenu.anchor, dismissed: true } : undefined)} MenuListProps={{ "aria-labelledby": "ai-changes" }}>
        <MenuItem sx={{ minHeight: "44px !important" }} onClick={() => { setAiMenu(undefined); void openSyllabus(); }}>{t("textChanges.syllabus")}</MenuItem>
        <MenuItem sx={{ minHeight: "44px !important" }} onClick={() => { setAiMenu(undefined); setTexting({}); }}>{t("textChanges.anything")}</MenuItem>
      </Menu>}
      {texting && <TextChangesDialog words={texting.words} tasks={tasks} getTasks={getTasks} setTasks={setTasks} today={today}
        ensureTasksLoaded={ensureTasksLoaded} showToast={showToast} onExited={() => {
          setTexting(undefined);
          focusFirst(["ai-changes", "heading-next"]);
        }}/>}
      {Syllabus && <Syllabus stayOnPage open={syllabusOpen} getTasks={getTasks} onClose={() => {
        setSyllabusOpen(false);
        focusTargets.current = ["ai-changes", "heading-next"];
      }} onImportSuccess={() => void reloadTasks?.()} showToast={(...notice) => showToast?.(...notice)}/>}
      {alone.map(([id, { title, ...value }]) => <Box key={id} sx={{ mt: 2 }} onFocus={() => setAloneFocus(id)} onBlur={event => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setAloneFocus(undefined);
      }}>
        <Typography color="text.secondary">{t("plan.stepAlone", { title: toPlainText(title) })}</Typography>
        <PlanCapture id={"alone-" + id} label={t("plan.captureHint")} add={(name, target) => {
          setAloneFocus(undefined);
          focusTargets.current = ["plan-capture-input"];
          return add(name, target);
        }} draft={{ value, change: next => setStepDrafts(previous => ({ ...previous, [id]: { ...next, title } })) }}/>
      </Box>)}
      <Box className="plan-columns" sx={{ display: "grid", gridTemplateColumns: { xs: "minmax(0, 1fr)", lg: "repeat(2, minmax(0, 1fr))" },
        alignItems: "start", columnGap: "48px", rowGap: 2, mt: 2 }}>
        <Box component="section">
          {sectionHeading("next")}
          {folds.next && <>
            {!tasksIncomplete && nextGroups.every(group => !groups[group].length) && <Typography color="text.secondary" sx={{ py: 1 }}>
              {t(groups.scheduled.length || groups.horizon.length || groups.direction.length ? "plan.empty" : "plan.emptyPlan")}
            </Typography>}
            {nextGroups.map(group => !groups[group].length && !(group === "today" && groups.scheduled.length) ? null : <Box key={group}>
              {group === "overdue" || group === "old" || group === "done" ? <>
                {heading(group, "h3", groups[group].length)}{folds[group] && <>
                  {group === "old" && !groups.old.some(row => row.task.cleanupDisabled) &&
                    <Typography variant="body2" color="text.secondary">{t("cleanup.rule")}</Typography>}
                  {group === "old" && <Button id="clear-old" color="error" sx={{ minHeight: 44 }} onClick={listOld}>{t("plan.clear")}</Button>}
                  {renderRows(group)}
                </>}
              </> : <>
                <Typography id={"heading-" + group} component="h3" tabIndex={-1} sx={{ ...groupHeading, mt: 1.5, mb: 1, outline: 0 }}>{t("plan."+group)}</Typography>
                {group === "today" && groups.scheduled.length > 0 && <>{scheduledLine()}{folds.scheduled && renderRows("scheduled")}</>}
                {renderRows(group)}
              </>}
            </Box>)}
          </>}
        </Box>
        <Stack spacing={2} sx={{ minWidth: 0 }}>
          {(["horizon","direction"] as const).map(group => <Box component="section" key={group} sx={{ bgcolor: "panel", borderRadius: 1, p: "10px 14px 16px 18px",
            "& .MuiPaper-root[id^='row-']": { borderBottom: 0 } }}>{sectionHeading(group, groups[group].length)}{folds[group] && renderRows(group)}</Box>)}
        </Stack>
      </Box>
    </Box>
    {clearing && <Dialog open aria-labelledby="clear-old-title" onClose={() => setClearing(undefined)}>
      <DialogTitle id="clear-old-title">{t("plan.confirmClear", { count: clearing.length })}</DialogTitle>
      <DialogActions sx={{ "& button": { minHeight: 44 } }}>
        <Button autoFocus onClick={() => setClearing(undefined)}>{t("common.cancel")}</Button>
        <Button color="error" onClick={clearOld}>{t("common.delete")}</Button>
      </DialogActions>
    </Dialog>}
    {menu && <Menu open sx={{ zIndex: theme => theme.zIndex.snackbar + 1 }} anchorEl={menu.anchor} onClose={() => setMenu(undefined)} MenuListProps={{ "aria-label": t("plan.moveTo") }}>
      {([...dateChoices, ...(menu.row.task.deadline ? (menu.row.task.date ? ["noPlannedDay"] as const : []) : ["anytime", "horizon", "direction"] as const)] as const).map(key => <MenuItem key={key} sx={{ minHeight: "44px !important" }} onClick={() => {
        setMenu(undefined);
        if (key === "pick") {
          const source = getTasks().find(task => task.id === menu.row.task.id);
          if (!source) return missing();
          setPicker({ ...menu, date: shownTask(source).date || localDay() });
        } else {
          const target = key === "anytime" ? "NEXT" : key === "horizon" || key === "direction" ? horizons[key] : key;
          move(menu, target);
        }
      }}>{t("plan." + key)}</MenuItem>)}
    </Menu>}
    {picker && <Dialog open aria-labelledby="move-date-title" onClose={() => { picker.anchor.focus(); setPicker(undefined); }}>
      <DialogTitle id="move-date-title">{t("plan.pick")}</DialogTitle><DialogContent>
        <input autoFocus type="date" style={{ minHeight: 44, fontSize: "1rem" }} aria-label={t("plan.pick")} value={picker.date}
          onChange={event => setPicker({ ...picker, date: event.target.value })}/>
      </DialogContent><DialogActions sx={{ "& button": { minHeight: 44 } }}>
        <Button onClick={() => { picker.anchor.focus(); setPicker(undefined); }}>{t("common.cancel")}</Button>
        <Button disabled={!isYmd(picker.date)} onClick={() => {
          if (!isYmd(picker.date)) return;
          setPicker(undefined);
          picker.anchor.focus();
          move(picker, { date: picker.date });
        }}>{t("plan.move")}</Button>
      </DialogActions>
    </Dialog>}
    <RecurringScopeDialog open={!!notes.scopeRequest} occurrenceDateYmd={notes.scopeRequest?.date}
      onCancel={() => notes.setScopeRequest(undefined)} onChoose={scope => { notes.scopeRequest?.choose(scope); notes.setScopeRequest(undefined); }}/>
    {editing && <TaskDialog open={editing.open} mode="edit" getTasks={getTasks} task={editing.row.task} defaultDateYmd={editing.day} occurrenceDateYmd={editing.row.occurrenceDate}
      onClose={() => setEditing({ ...editing, open: false })} onSave={(task, scope) => {
        const current = getTasks();
        const source = current.find(item => item.id === task.id);
        if (!source) {
          const kept = scope === "single" ? undefined : keepMissingEdit(task);
          if (kept === false) reportStorageFull(t("app.storageFull"), showToast);
          if (!kept) missing();
          else showToast?.(t("app.taskChangesRefused"), "warning");
          return;
        }
        if (stoppedRepeating(source, scope)) return;
        setTasks(saveTaskCollection(current, task, { editingSourceTask: source, scheduleIsStored: true, scope, occurrenceDateYmd: editing.row.occurrenceDate }));
        showToast?.(t("toast.taskUpdated"));
      }} onDelete={(id, scope = "series") => {
        if (!stoppedRepeating(getTasks().find(item => item.id === id), scope)) setDeleting({ ...editing, scope });
      }}/>}
    <ConfirmDeleteDialog open={!!deleting} title={deleting?.row.task.title ?? ""} onCancel={() => {
      focusAfterDialog.current = [];
      setDeleting(undefined);
    }}
      onExited={() => {
        focusFirst(focusAfterDialog.current);
        focusAfterDialog.current = [];
      }}
      onConfirm={() => {
        if (!deleting) return;
        const current = getTasks();
        const source = current.find(item => item.id === deleting.row.task.id);
        focusAfterDialog.current = targetsAfterRow(deleting);
        setDeleting(undefined);
        if (!source) return missing();
        if (stoppedRepeating(source, deleting.scope)) return;
        deletion.remove(source, deleting.scope, deleting.row.occurrenceDate);
      }} stepCount={deleting ? findPlace(tasks, today, deleting.row.task.id)?.steps : undefined}
      syllabusTaskCount={batch ? tasks.filter(task => task.syllabusImportBatchId === batch).length : undefined}
      onDeleteSyllabus={batch ? async () => {
        if (!getTasks().some(task => task.id === deleting?.row.task.id && task.syllabusImportBatchId === batch)) return missing();
        if (!(await deletion.removeSyllabus(batch))) return;
        if (deleting) focusAfterDialog.current = targetsAfterRow(deleting);
        setDeleting(open => open === deleting ? undefined : open);
      } : undefined}/>
  </Box>;
}
