import dayjs from "dayjs";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import AddIcon from "@mui/icons-material/Add";
import { Box, IconButton, Button, Dialog, DialogActions, DialogContent, DialogTitle, Menu, MenuItem, Typography } from "@mui/material";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import { useTranslation } from "react-i18next";
import type { Task, TaskHorizon } from "../types";
import { buildPlan, dateChoices, moveTask, type PlanTarget, type PlanGroup, type PlanRowData } from "../app/plan";
import { CaptureField, PlanCapture } from "../components/PlanCapture";
import { formatPlanDate, formatTaskTime, isYmd } from "../app/date";
import { toPlainText } from "../app/noteMarkup";
import { RoutineReviewDialog } from "../components/RoutineReviewDialog";
import { isAfterDeadline, listReviewTasks, newOneTimeTask, getTaskOccurrence, isRecurringTask, completeTaskInCollection, reopenTaskInCollection, removeTaskFromCollection, saveTaskCollection, type TaskSaveScope } from "../app/tasks";
import type { ShowToast } from "../app/toast";
import { deleteSyllabusBatch } from "../app/storage";
import { PlanRow } from "../components/PlanRow";
import { EditableNote } from "../components/EditableNote";
import { NoteMarkup } from "../components/NoteMarkup";
import { useTaskNotes } from "../components/useTaskNotes";
import { RecurringScopeDialog } from "../components/RecurringScopeDialog";
import { ConfirmDeleteDialog } from "../components/ConfirmDeleteDialog";
import { TaskDialog } from "../components/TaskDialog";

const storageKey = "tasktide_plan_open_v1";
const defaults = { next: true, scheduled: false, overdue: true, old: false, done: false, horizon: false, direction: false };
const horizons = { next: "NEXT", horizon: "HORIZON", direction: "DIRECTION" } as const satisfies Record<string, TaskHorizon>;
type Section = keyof typeof horizons;
type Fold = keyof typeof defaults;
const groupHeading = { fontSize: "0.8rem", fontWeight: 800, letterSpacing: 1.2, textTransform: "uppercase", color: "text.secondary" } as const;
const nextGroups = ["today", "overdue", "anytime", "later", "old", "done"] as const;

function readFolds(): typeof defaults {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) ?? "null");
    const result = { ...defaults };
    for (const key of Object.keys(result) as Fold[]) {
      if (typeof saved?.[key] === "boolean") result[key] = saved[key];
    }
    return result;
  } catch { return defaults; }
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

type Props = {
  tasks: Task[]; getTasks: () => Task[]; setTasks: (next: Task[]) => void; showToast?: ShowToast;
  reviewIsDue?: () => boolean; onReviewClose?: () => void;
  reloadTasks?: () => Promise<void>; onTaskDialogVisibilityChange?: (open: boolean) => void;
};

export function PlanPage({ tasks, getTasks, setTasks, showToast, reloadTasks, reviewIsDue, onReviewClose, onTaskDialogVisibilityChange }: Props) {
  const { t, i18n } = useTranslation();
  const [today, time] = useMinute().split(" ");
  const groups = useMemo(() => buildPlan(tasks, today), [tasks, today]);
  const [folds, setFolds] = useState(readFolds);
  const [inline, setInline] = useState<Section>();
  const [drafts, setDrafts] = useState({ next: "", horizon: "", direction: "" });
  const [detail, setDetail] = useState<string>();
  const [editing, setEditing] = useState<{ row: PlanRowData; day: string; open: boolean }>();
  const [deleting, setDeleting] = useState<{ row: PlanRowData; scope: TaskSaveScope }>();
  const [clearing, setClearing] = useState<PlanRowData[]>();
  const [menu, setMenu] = useState<{ row: PlanRowData; group: PlanGroup; anchor: HTMLElement }>();
  const [picker, setPicker] = useState<{ row: PlanRowData; group: PlanGroup; date: string; anchor: HTMLElement }>();
  const focusTargets = useRef<string[]>([]);
  useLayoutEffect(() => {
    for (const id of focusTargets.current) {
      const element = document.getElementById(id);
      if (element) { element.focus(); break; }
    }
    focusTargets.current = [];
  });
  const detailId = (row: PlanRowData, group: PlanGroup) => (group === "done" ? "done:" : "open:") + row.key;
  const showsDetail = (open: typeof defaults) => (Object.keys(groups) as PlanGroup[]).some(group => {
    if (group !== "horizon" && group !== "direction" && !open.next) return false;
    if (group in open && !open[group as Fold]) return false;
    return groups[group].some(row => detailId(row, group) === detail);
  });
  const visibleDetail = showsDetail(folds);
  const notes = useTaskNotes(getTasks, setTasks, today, id => id !== detail || !visibleDetail, showToast);
  useEffect(() => { if (!visibleDetail) setDetail(undefined); }, [visibleDetail]);
  const notesScope = notes.scopeRequest, editorOpen = !!editing?.open;
  const [review, setReview] = useState<Task[]>();
  const [captureBusy, setCaptureBusy] = useState(false);
  const busy = !!(editorOpen || deleting || clearing || menu || picker || notesScope || notes.editor.edit ||
    (inline && folds[inline]) || captureBusy);
  useEffect(() => {
    if (review || busy || !reviewIsDue?.()) return;
    const rows = listReviewTasks(tasks, today, "undecided");
    if (rows.length) setReview(rows);
  }, [reviewIsDue, review, busy, tasks, today]);
  useEffect(() => {
    onTaskDialogVisibilityChange?.(!!review || editorOpen || !!picker || !!deleting || !!notesScope || !!clearing);
    return () => onTaskDialogVisibilityChange?.(false);
  }, [review, editorOpen, picker, deleting, notesScope, clearing, onTaskDialogVisibilityChange]);
  function toggle(key: Fold) {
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
  function reopen(row: PlanRowData) {
    const current = getTasks();
    if (!current.some(item => item.id === row.task.id)) return missing();
    setTasks(reopenTaskInCollection(current, row.task.id, { occurrenceDateYmd: row.occurrenceDate }));
  }
  function focusAfterRow(row: PlanRowData, group: PlanGroup) {
    const rows = groups[group];
    const index = rows.findIndex(item => item.key === row.key);
    focusTargets.current = [...rows.slice(index + 1), ...rows.slice(0, index).reverse()]
      .flatMap(item => ["check-" + item.key, "details-" + item.key])
      .concat("heading-" + group, "heading-next");
  }
  function move(row: PlanRowData, group: PlanGroup, target: PlanTarget) {
    const current = getTasks();
    const source = current.find(task => task.id === row.task.id);
    if (!source) return missing();
    if (source.completedAt || source.done || isRecurringTask(source)) return;
    const day = localDay();
    if (source.deadline && (target === "NEXT" || target === "HORIZON" || target === "DIRECTION")) return;
    const moved = moveTask(source, target, day);
    if (moved === source) return;
    if (isAfterDeadline(moved)) {
      showToast?.(t("plan.moveRefused", { date: formatPlanDate(i18n.resolvedLanguage, day, moved.deadline!) }), "warning", {
        durationMs: 5000, actionLabel: t("common.edit"), onAction: () => {
          const task = getTasks().find(item => item.id === source.id);
          if (!task) return missing();
          setEditing({ row: { ...row, task }, day: localDay(), open: true });
        },
      });
      return;
    }
    const scheduleFields = ["date", "beginDate", "endDate", "startTime", "endTime", "horizon", "trackCompletion"] as const;
    const restore = Object.fromEntries(scheduleFields.filter(key => source[key] !== moved[key]).map(key => [key, source[key]]));
    if ("horizon" in restore) restore.horizon ??= null;
    focusAfterRow(row, group);
    setDetail(undefined);
    setTasks(current.map(task => task === source ? { ...moved, updatedAt: new Date().toISOString() } : task));
    const destination = [t("plan." + sectionFor(buildPlan([moved], day))), moved.date && formatPlanDate(i18n.resolvedLanguage, day, moved.date)].filter(Boolean).join(" · ");
    showToast?.(t("plan.moved", { destination }), "success", { durationMs: 5000, actionLabel: t("note.undo"), onAction: () => {
      const latest = getTasks();
      const task = latest.find(item => item.id === source.id);
      if (!task) return missing();
      if (isAfterDeadline({ ...task, ...restore })) return showToast?.(t("note.changedElsewhere"), "info");
      setTasks(latest.map(task => task.id === source.id ? { ...task, ...restore, updatedAt: new Date().toISOString() } : task));
    } });
  }
  function skip(row: PlanRowData, group: PlanGroup) {
    const day = row.occurrenceDate;
    if (!day) return;
    const current = getTasks();
    const source = current.find(task => task.id === row.task.id);
    if (!source) return missing();
    if (!getTaskOccurrence(source, day) || !isRecurringTask(source)) return;
    const original = source.occurrenceOverrides?.[day];
    focusAfterRow(row, group);
    setDetail(undefined);
    setTasks(removeTaskFromCollection(current, source.id, { editingSourceTask: source, scope: "single", occurrenceDateYmd: day }));
    showToast?.(t(day === localDay() ? "plan.skippedToday" : "plan.skipped"), "info", { durationMs: 5000, actionLabel: t("note.undo"), onAction: () => {
      const latest = getTasks();
      const series = latest.find(task => task.id === source.id);
      if (!series) return missing();
      const overrides = { ...series.occurrenceOverrides };
      if (original) overrides[day] = original;
      else delete overrides[day];
      setTasks(latest.map(task => task === series ? { ...task, occurrenceOverrides: overrides, updatedAt: new Date().toISOString() } : task));
    } });
  }
  function tick(row: PlanRowData, group: PlanGroup) {
    const current = getTasks();
    if (!current.some(item => item.id === row.task.id)) return missing();
    if (document.activeElement?.id === "check-" + row.key) focusAfterRow(row, group);
    if (group === "done") return reopen(row);
    const wasOpen = detail === detailId(row, group);
    setTasks(completeTaskInCollection(current, row.task.id, { occurrenceDateYmd: row.occurrenceDate }));
    if (wasOpen) setDetail(undefined);
    showToast?.(t("toast.taskDone"), "success", { durationMs: 5000, actionLabel: t("note.undo"), onAction: () => {
      reopen(row);
      if (wasOpen) setDetail(detailId(row, group));
    } });
  }
  function heading(key: Fold, level: "h2" | "h3", count?: number) {
    return <Typography component={level} sx={level === "h2" ? { fontSize: "1.25rem", fontWeight: 800 } :
      { ...groupHeading, mt: 1, color: key === "overdue" ? "warning.dark" : "text.secondary" }}>
      <Button id={"heading-" + key} aria-expanded={folds[key]} onClick={() => toggle(key)} color="inherit"
        startIcon={<ExpandMoreIcon sx={{ transform: folds[key] ? undefined : "rotate(-90deg)" }}/>}
        sx={{ font: "inherit", letterSpacing: "inherit", textTransform: "inherit", textAlign: "left", minHeight: 44, px: 0.5, ml: -0.5 }}>
        {t("plan."+key)}{count !== undefined && ' ('+count+')'}</Button>
    </Typography>;
  }
  function scheduledLine() {
    const next = groups.scheduled.find(({ day, task }) =>
      day === today && /^([01]\d|2[0-3]):[0-5]\d/.test(task.startTime ?? "") && task.startTime!.slice(0, 5) > time)?.task;
    return <Button id="heading-scheduled" aria-expanded={folds.scheduled} onClick={() => toggle("scheduled")} color="inherit"
      startIcon={<ExpandMoreIcon sx={{ transform: folds.scheduled ? undefined : "rotate(-90deg)" }}/>}
      sx={{ minHeight: 44, maxWidth: "100%", px: 0.5, ml: -0.5, mb: 0.75, color: "text.secondary", textTransform: "none", textAlign: "left", overflowWrap: "anywhere" }}>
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
    if (ids.size) setTasks(current.filter(task => !ids.has(task.id)));
    focusTargets.current = ["clear-old", "heading-old", "heading-next"];
    setClearing(undefined);
    showToast?.(t("plan.cleared", { count: ids.size }), "info");
  }
  function sectionFor(plan: ReturnType<typeof buildPlan>): Section {
    return plan.direction.length ? "direction" : plan.horizon.length ? "horizon" : "next";
  }
  function add(title: string, target: PlanTarget, origin: Section = "next") {
    const day = localDay();
    const task = moveTask(newOneTimeTask(null, title), target, day);
    setTasks([...getTasks(), task]);
    const plan = buildPlan([task], day);
    const section = sectionFor(plan);
    if (section !== origin || !folds[section] || (plan.old.length && !folds.old) || (plan.overdue.length && !folds.overdue)) {
      showToast?.(t("plan.added", { section: t("plan." + section) }), "info");
    }
  }
  function sectionHeading(section: Section, count?: number) {
    const label = t("plan.sectionAdd", { section: t("plan." + section) });
    return <>
      <Box sx={{ display: "flex", alignItems: "center", mt: 2, gap: 1 }}>
        {heading(section, "h2", count)}
        <IconButton id={"add-" + section} aria-label={label} sx={{ width: 44, height: 44, color: "text.secondary" }} onClick={() => {
          if (!folds[section]) toggle(section);
          setInline(section);
          document.getElementById("capture-" + section)?.querySelector("input")?.focus();
        }}><AddIcon/></IconButton>
      </Box>
      {inline === section && folds[section] && <Box id={"capture-" + section}><CaptureField autoFocus label={label}
        text={drafts[section]} change={value => setDrafts(previous => ({ ...previous, [section]: value }))}
        add={title => { add(title, horizons[section], section); return true; }} close={escape => {
          setInline(current => current === section ? undefined : current);
          if (escape) document.getElementById("add-" + section)?.focus();
        }}/></Box>}
    </>;
  }
  function renderRows(group: PlanGroup) {
    return groups[group].map(row => {
      const id = detailId(row, group);
      const day = row.occurrenceDate ?? today;
      return <PlanRow key={row.key} row={row} today={today} date={row.day} endDate={row.occurrenceDate ? undefined : row.task.endDate}
        direction={group === "direction" && !row.task.date} scheduled={group === "scheduled"} done={group === "done"} open={id === detail}
        onToggle={() => setDetail(id === detail ? undefined : id)} onTick={() => tick(row, group)}
        onDoubleClick={event => {
          if (id === detail && group !== "done" && !notes.scopeRequest) notes.editor.open(event, id, row.task.description ?? "");
        }}
        actions={group !== "done" && (row.occurrenceDate ? <Button onClick={() => skip(row, group)}>{t("plan.skip")}</Button> : group !== "scheduled" && <Button aria-haspopup="menu" aria-expanded={menu?.row.key === row.key}
          onClick={event => {
            const task = getTasks().find(item => item.id === row.task.id);
            if (!task) return missing();
            event.currentTarget.focus();
            setMenu({ row: { ...row, task }, group, anchor: event.currentTarget });
          }}>{t("plan.moveTo")}</Button>)}
        onEdit={() => {
          const latest = buildPlan(getTasks(), today)[group].find(item => item.key === row.key);
          if (latest) setEditing({ row: latest, day, open: true }); else missing();
        }}
        onDelete={row.occurrenceDate ? undefined : () => setDeleting({ row, scope: "series" })}>
        {group === "done" ? <NoteMarkup source={row.task.description ?? ""} mode="note"/> :
          <EditableNote id={id} source={row.task.description ?? ""} editor={notes.editor} paused={!!notes.scopeRequest}
            onToggleCheckbox={offset => notes.toggleCheckbox(row.task, offset, day)} onSave={text => notes.submitNote(row.task, text, day)}/>}
      </PlanRow>;
    });
  }
  const batch = deleting && tasks.find(task => task.id === deleting.row.task.id)?.syllabusImportBatchId;
  return <Box {...notes.noteEvents} sx={{ maxWidth: "lg", mx: "auto", px: { xs: 1, sm: 2, md: 3 }, pb: { xs: "calc(64px + env(safe-area-inset-bottom))", md: 3 } }}>
    <Typography component="h1" sx={{ fontSize: { xs: "1.5rem", sm: "1.9rem" }, fontWeight: 800, pt: { md: 3 } }}>{t("plan.title")}</Typography>
    <Typography color="text.secondary">{new Intl.DateTimeFormat(i18n.resolvedLanguage, { dateStyle: "full" }).format(dayjs(today).toDate())}</Typography>
    {review && <RoutineReviewDialog tasks={review} getTasks={getTasks} setTasks={setTasks} mode="undecided"
      showToast={showToast} onClose={onReviewClose} onExited={() => setReview(undefined)}/>}
    <PlanCapture add={add} onBusyChange={setCaptureBusy}/>
    {sectionHeading("next")}
    {folds.next && <>
      {nextGroups.every(group => !groups[group].length) && <Typography color="text.secondary" sx={{ py: 1 }}>{t("plan.empty")}</Typography>}
      {nextGroups.map(group => !groups[group].length && !(group === "today" && groups.scheduled.length) ? null : <Box key={group}>
        {group === "overdue" || group === "old" || group === "done" ? <>
          {heading(group, "h3", groups[group].length)}{folds[group] && <>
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
    {(["horizon","direction"] as const).map(group => <Box key={group}>{sectionHeading(group, groups[group].length)}{folds[group] && renderRows(group)}</Box>)}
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
          setPicker({ ...menu, date: source.date || localDay() });
        } else {
          const target = key === "anytime" ? "NEXT" : key === "horizon" || key === "direction" ? horizons[key] : key;
          move(menu.row, menu.group, target);
        }
      }}>{t("plan." + key)}</MenuItem>)}
    </Menu>}
    {picker && <Dialog open aria-labelledby="move-date-title" onClose={() => { picker.anchor.focus(); setPicker(undefined); }}>
      <DialogTitle id="move-date-title">{t("plan.pick")}</DialogTitle><DialogContent>
        <input autoFocus type="date" style={{ minHeight: 44, fontSize: 16 }} aria-label={t("plan.pick")} value={picker.date}
          onChange={event => setPicker({ ...picker, date: event.target.value })}/>
      </DialogContent><DialogActions sx={{ "& button": { minHeight: 44 } }}>
        <Button onClick={() => { picker.anchor.focus(); setPicker(undefined); }}>{t("common.cancel")}</Button>
        <Button disabled={!isYmd(picker.date)} onClick={() => {
          if (!isYmd(picker.date)) return;
          setPicker(undefined);
          picker.anchor.focus();
          move(picker.row, picker.group, { date: picker.date });
        }}>{t("plan.move")}</Button>
      </DialogActions>
    </Dialog>}
    <RecurringScopeDialog open={!!notes.scopeRequest} occurrenceDateYmd={notes.scopeRequest?.date}
      onCancel={() => notes.setScopeRequest(undefined)} onChoose={scope => { notes.scopeRequest?.choose(scope); notes.setScopeRequest(undefined); }}/>
    {editing && <TaskDialog open={editing.open} mode="edit" task={editing.row.task} defaultDateYmd={editing.day} occurrenceDateYmd={editing.row.occurrenceDate}
      onClose={() => setEditing({ ...editing, open: false })} onSave={(task, scope) => {
        const current = getTasks();
        const source = current.find(item => item.id === task.id);
        if (!source) return missing();
        if (stoppedRepeating(source, scope)) return;
        setTasks(saveTaskCollection(current, task, { editingSourceTask: source, scope, occurrenceDateYmd: editing.row.occurrenceDate }));
        showToast?.(t("toast.taskUpdated"));
      }} onDelete={(id, scope = "series") => {
        if (!stoppedRepeating(getTasks().find(item => item.id === id), scope)) setDeleting({ row: editing.row, scope });
      }}/>}
    <ConfirmDeleteDialog open={!!deleting} title={deleting?.row.task.title ?? ""} onCancel={() => setDeleting(undefined)}
      onConfirm={() => {
        if (!deleting) return;
        const current = getTasks();
        const source = current.find(item => item.id === deleting.row.task.id);
        setDeleting(undefined);
        if (!source) return missing();
        if (stoppedRepeating(source, deleting.scope)) return;
        setTasks(removeTaskFromCollection(current, source.id, { editingSourceTask: source, scope: deleting.scope, occurrenceDateYmd: deleting.row.occurrenceDate }));
        showToast?.(t("toast.taskDeleted"), "info");
      }} syllabusTaskCount={batch ? tasks.filter(task => task.syllabusImportBatchId === batch).length : undefined}
      onDeleteSyllabus={batch ? async () => {
        if (!getTasks().some(task => task.id === deleting?.row.task.id && task.syllabusImportBatchId === batch)) return missing();
        try {
          await deleteSyllabusBatch(batch);
          await reloadTasks?.();
          setDeleting(undefined);
          showToast?.(t("toast.syllabusDeleted"), "success");
        } catch { showToast?.(t("toast.syllabusDeleteFailed"), "error"); }
      } : undefined}/>
  </Box>;
}
