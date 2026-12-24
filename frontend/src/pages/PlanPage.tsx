import dayjs from "dayjs";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import { Box, Button, Typography } from "@mui/material";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import { useTranslation } from "react-i18next";
import type { Task } from "../types";
import { buildPlan, type PlanGroup, type PlanRowData } from "../app/plan";
import { completeTaskInCollection, reopenTaskInCollection, removeTaskFromCollection, saveTaskCollection, type TaskSaveScope } from "../app/tasks";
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
const defaults = { next: true, overdue: true, old: false, done: false, horizon: false, direction: false };
type Fold = keyof typeof defaults;
const groupHeading = { fontSize: "0.8rem", fontWeight: 800, letterSpacing: 1.2, textTransform: "uppercase", color: "text.secondary" } as const;
const nextGroups = ["today", "overdue", "anytime", "later", "old", "done"] as const;

function readFolds(): typeof defaults {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) ?? "null");
    const result = { ...defaults };
    for (const key of Object.keys(result) as Fold[]) {
      if (typeof saved?.[key] !== "boolean") return defaults;
      result[key] = saved[key];
    }
    return result;
  } catch { return defaults; }
}

function localDay() { return dayjs().format("YYYY-MM-DD"); }
function useToday() {
  const [today, setToday] = useState(localDay);
  useEffect(() => {
    const refresh = () => setToday(localDay());
    const timer = window.setInterval(refresh, 60000);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);
  return today;
}

type Props = {
  tasks: Task[]; getTasks: () => Task[]; setTasks: (next: Task[]) => void; showToast?: ShowToast;
  reloadTasks?: () => Promise<void>; onTaskDialogVisibilityChange?: (open: boolean) => void;
};

export function PlanPage({ tasks, getTasks, setTasks, showToast, reloadTasks, onTaskDialogVisibilityChange }: Props) {
  const { t, i18n } = useTranslation();
  const today = useToday();
  const groups = useMemo(() => buildPlan(tasks, today), [tasks, today]);
  const [folds, setFolds] = useState(readFolds);
  const [detail, setDetail] = useState<string>();
  const [editing, setEditing] = useState<{ row: PlanRowData; day: string }>();
  const [deleting, setDeleting] = useState<{ row: PlanRowData; scope: TaskSaveScope }>();
  const focusTargets = useRef<string[]>([]);
  const noteHeld = useRef(false);
  useLayoutEffect(() => {
    for (const id of focusTargets.current) {
      const element = document.getElementById(id);
      if (element) { element.focus(); break; }
    }
    focusTargets.current = [];
  });
  useEffect(() => {
    onTaskDialogVisibilityChange?.(!!editing);
    return () => onTaskDialogVisibilityChange?.(false);
  }, [editing, onTaskDialogVisibilityChange]);
  const detailId = (row: PlanRowData, group: PlanGroup) => (group === "done" ? "done:" : "open:") + row.key;
  const showsDetail = (open: typeof defaults) => (Object.keys(groups) as PlanGroup[]).some(group => {
    if (group !== "horizon" && group !== "direction" && !open.next) return false;
    if (group in open && !open[group as Fold]) return false;
    return groups[group].some(row => detailId(row, group) === detail);
  });
  const visibleDetail = showsDetail(folds);
  const notes = useTaskNotes(getTasks, setTasks, today, id => id !== detail || !visibleDetail, showToast);
  useEffect(() => { if (!visibleDetail) setDetail(undefined); }, [visibleDetail]);
  function holdNoteFocus(event: MouseEvent) {
    const target = event.target as Element;
    noteHeld.current = !!notes.editor.edit && event.currentTarget.contains(target)
      && !!target.closest("button, a, input, label, [role=checkbox]");
    if (noteHeld.current) event.preventDefault();
  }
  function saveHeldNote() {
    if (!noteHeld.current) return;
    noteHeld.current = false;
    if (document.activeElement instanceof HTMLTextAreaElement) document.activeElement.blur();
  }
  function waitForScope(event: MouseEvent) {
    if (!notes.scopeRequest || !event.currentTarget.contains(event.target as Element)) return;
    event.preventDefault();
    event.stopPropagation();
  }
  function toggle(key: Fold) {
    const next = { ...folds, [key]: !folds[key] };
    setFolds(next);
    try { localStorage.setItem(storageKey, JSON.stringify(next)); } catch { return; }
  }
  function missing() { showToast?.(t("toast.taskAlreadyDeleted"), "info"); }
  function reopen(row: PlanRowData) {
    const current = getTasks();
    if (!current.some(item => item.id === row.task.id)) return missing();
    setTasks(reopenTaskInCollection(current, row.task.id, { occurrenceDateYmd: row.occurrenceDate }));
  }
  function tick(row: PlanRowData, group: PlanGroup) {
    const current = getTasks();
    if (!current.some(item => item.id === row.task.id)) return missing();
    const rows = groups[group];
    const index = rows.indexOf(row);
    if (document.activeElement?.id === "check-" + row.key) {
      focusTargets.current = [...rows.slice(index+1), ...rows.slice(0,index).reverse()].map(r => "check-" + r.key)
        .concat("heading-" + group, "heading-next");
    }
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
    return <Typography component={level} sx={level === "h2" ? { mt: 2, fontSize: "1.25rem", fontWeight: 800 } :
      { ...groupHeading, mt: 1, color: key === "overdue" ? "warning.dark" : "text.secondary" }}>
      <Button id={"heading-" + key} aria-expanded={folds[key]} onClick={() => toggle(key)} color="inherit"
        startIcon={<ExpandMoreIcon sx={{ transform: folds[key] ? undefined : "rotate(-90deg)" }}/>}
        sx={{ font: "inherit", letterSpacing: "inherit", textTransform: "inherit", textAlign: "left", minHeight: 44, px: 0.5, ml: -0.5 }}>
        {t("plan."+key)}{count !== undefined && ' ('+count+')'}</Button>
    </Typography>;
  }
  function renderRows(group: PlanGroup) {
    return groups[group].map(row => {
      const id = detailId(row, group);
      const day = row.occurrenceDate ?? today;
      return <PlanRow key={row.key} row={row} today={today} date={row.day} endDate={row.occurrenceDate ? undefined : row.task.endDate}
        direction={group === "direction" && !row.task.date} done={group === "done"} open={id === detail}
        onToggle={() => setDetail(id === detail ? undefined : id)} onTick={() => tick(row, group)}
        onDoubleClick={event => {
          if (id === detail && group !== "done" && !notes.scopeRequest) notes.editor.open(event, id, row.task.description ?? "");
        }}
        onEdit={() => {
          const latest = buildPlan(getTasks(), today)[group].find(item => item.key === row.key);
          if (latest) setEditing({ row: latest, day }); else missing();
        }}
        onDelete={row.occurrenceDate ? undefined : () => setDeleting({ row, scope: "series" })}>
        {group === "done" ? <NoteMarkup source={row.task.description ?? ""} mode="note"/> :
          <EditableNote id={id} source={row.task.description ?? ""} editor={notes.editor} paused={!!notes.scopeRequest}
            onToggleCheckbox={offset => notes.toggleCheckbox(row.task, offset, day)} onSave={text => notes.submitNote(row.task, text, day)}/>}
      </PlanRow>;
    });
  }
  const batch = deleting && tasks.find(task => task.id === deleting.row.task.id)?.syllabusImportBatchId;
  return <Box onMouseDown={holdNoteFocus} onMouseUpCapture={saveHeldNote} onClickCapture={waitForScope} sx={{ maxWidth: "lg", mx: "auto", px: { xs: 1, sm: 2, md: 3 }, pb: { xs: "calc(64px + env(safe-area-inset-bottom))", md: 3 } }}>
    <Typography component="h1" sx={{ fontSize: { xs: "1.5rem", sm: "1.9rem" }, fontWeight: 800, pt: { md: 3 } }}>{t("plan.title")}</Typography>
    <Typography color="text.secondary">{new Intl.DateTimeFormat(i18n.resolvedLanguage, { dateStyle: "full" }).format(dayjs(today).toDate())}</Typography>
    {heading("next", "h2")}
    {folds.next && <>
      {nextGroups.every(group => !groups[group].length) && <Typography color="text.secondary" sx={{ py: 1 }}>{t("plan.empty")}</Typography>}
      {nextGroups.map(group => !groups[group].length ? null : <Box key={group}>
        {group === "overdue" || group === "old" || group === "done" ? <>
          {heading(group, "h3", groups[group].length)}{folds[group] && renderRows(group)}
        </> : <>
          <Typography id={"heading-" + group} component="h3" tabIndex={-1} sx={{ ...groupHeading, mt: 1.5, mb: 1, outline: 0 }}>{t("plan."+group)}</Typography>
          {renderRows(group)}
        </>}
      </Box>)}
    </>}
    {(["horizon","direction"] as const).map(group => <Box key={group}>{heading(group, "h2", groups[group].length)}{folds[group] && renderRows(group)}</Box>)}
    <RecurringScopeDialog open={!!notes.scopeRequest} occurrenceDateYmd={notes.scopeRequest?.date}
      onCancel={() => notes.setScopeRequest(undefined)} onChoose={scope => { notes.scopeRequest?.choose(scope); notes.setScopeRequest(undefined); }}/>
    {editing && <TaskDialog open mode="edit" task={editing.row.task} defaultDateYmd={editing.day} occurrenceDateYmd={editing.row.occurrenceDate}
      onClose={() => setEditing(undefined)} onSave={(task, scope) => {
        const current = getTasks();
        const source = current.find(item => item.id === task.id);
        if (!source) return missing();
        setTasks(saveTaskCollection(current, task, { editingSourceTask: source, scope, occurrenceDateYmd: editing.row.occurrenceDate }));
        showToast?.(t("toast.taskUpdated"));
      }} onDelete={(_, scope = "series") => setDeleting({ row: editing.row, scope })}/>}
    <ConfirmDeleteDialog open={!!deleting} title={deleting?.row.task.title ?? ""} onCancel={() => setDeleting(undefined)}
      onConfirm={() => {
        if (!deleting) return;
        const current = getTasks();
        const source = current.find(item => item.id === deleting.row.task.id);
        setDeleting(undefined);
        if (!source) return missing();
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
