import { useMemo, useState } from "react";
import { Alert, Box, Button, Checkbox, Stack, Typography } from "@mui/material";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import { useTranslation } from "react-i18next";
import { formatPlanDate, formatTaskTime } from "../app/date";
import { toPlainText } from "../app/noteMarkup";
import { describeRepeat } from "../app/repeatText";
import { getTaskOccurrenceSnapshotFromNormalizedTask, isRecurringTask, isScheduleOnly, normalizeTask } from "../app/tasks";
import { difference, values, type Patch } from "../app/taskEdits";
import { reviewedTasks, type ChangeRow, type Problem, type RowCheck } from "../app/textChanges";
import type { Task } from "../types";
import { NoteMarkup } from "./NoteMarkup";
import { TaskDialog } from "./TaskDialog";

const SHOWN = 5;

type Props = {
  rows: ChangeRow[]; checks: Map<string, RowCheck>; tasks: Task[]; today: string; otherList: boolean; noList: boolean; summary: string;
  onChange: (key: string, change: Partial<ChangeRow>) => void;
};

export function TextChangesReview({ rows, checks, tasks, today, otherList, noList, summary, onChange }: Props) {
  const { t, i18n } = useTranslation();
  const language = i18n.resolvedLanguage;
  const [attention, setAttention] = useState<ReadonlySet<string>>(new Set());
  const newlyFlagged = rows.filter(row => {
    const check = checks.get(row.key)!;
    return !attention.has(row.key) && (check.problems.length || check.duplicate || check.changed);
  });
  if (newlyFlagged.length) setAttention(new Set([...attention, ...newlyFlagged.map(row => row.key)]));
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const [detail, setDetail] = useState<string>();
  const [editing, setEditing] = useState<{ row: ChangeRow; open: boolean; before?: Task; version?: string; task: Task }>();
  const allTasks = useMemo(() => [...tasks, ...rows.flatMap(row => row.task ? [row.task] : [])], [tasks, rows]);
  const finalTasks = useMemo(() => reviewedTasks(tasks, rows, checks), [tasks, rows, checks]);
  const editorTasks = useMemo(() => {
    const current = new Map(finalTasks);
    if (editing) current.set(editing.task.id, editing.task);
    return [...current.values()];
  }, [finalTasks, editing]);

  function saveEdit(task: Task) {
    if (!editing) return;
    const { row, before, version } = editing;
    if (!row.change || !before) return onChange(row.key, { task, problems: [], ticked: true });
    const set = difference(before, normalizeTask(task));
    if (isRecurringTask(before) !== isRecurringTask(task)) set.needsTicking = task.trackCompletion !== false;
    if (set.repeat === null) set.date = task.date ?? null;
    if (set.date && task.endDate) set.endDate = task.endDate;
    onChange(row.key, { change: { ...row.change, set, addNote: undefined }, accepted: version, problems: [], ticked: true,
      correction: { note: before.description, location: before.location, proposal: row.correction?.proposal ?? row.change } });
  }

  function explain({ key, field, value }: Problem) {
    return t(key, { value, field: field && t("textChanges.field." + field) });
  }
  function describe(task: Task) {
    const parent = task.parentId && allTasks.find(item => item.id === task.parentId);
    const repeats = isRecurringTask(task);
    return [
      task.beginDate && formatPlanDate(language, today, task.beginDate, repeats || (task.endDate ?? "") < task.beginDate ? undefined : task.endDate),
      [task.startTime, task.endTime].filter(Boolean).map(time => formatTaskTime(time!, language)).join(" – "),
      repeats && describeRepeat(t, task),
      repeats && task.recurrence?.until && t("textChanges.until", { date: formatPlanDate(language, today, task.recurrence.until) }),
      task.deadline && t("plan.due", { date: formatPlanDate(language, today, task.deadline) }),
      !task.beginDate && !repeats && !task.deadline && t(task.horizon === "HORIZON" ? "plan.horizon" : task.horizon === "DIRECTION" ? "plan.direction" : "plan.anytime"),
      parent && t("plan.supports", { title: toPlainText(parent.title) }),
    ].filter(Boolean).join(" · ");
  }
  function display(field: keyof Patch, task: Task, full: boolean) {
    const value = values(task)[field];
    if (field === "startTime") {
      const start = task.startTime ? formatTaskTime(task.startTime, language) : t("textChanges.none");
      return task.endTime ? start + " – " + formatTaskTime(task.endTime, language) : start;
    }
    if (field === "date" && task.beginDate) return formatPlanDate(language, today, task.beginDate,
      task.endDate && task.endDate >= task.beginDate ? task.endDate : undefined);
    if (value == null || value === "") return t("textChanges.none");
    if (typeof value === "boolean") return t(value ? "textChanges.yes" : "textChanges.no");
    if (typeof value === "object") return [describeRepeat(t, task), value.until && t("textChanges.until", {
      date: formatPlanDate(language, today, value.until) })].filter(Boolean).join(" · ");
    if (field === "mapProvider") return t("dialog.mapProviders." + value);
    if (field === "parent") return toPlainText(allTasks.find(item => item.id === value)?.title ?? t("textChanges.untitled"));
    if (field === "section") return t(value === "HORIZON" ? "plan.horizon" : value === "DIRECTION" ? "plan.direction" : "plan.anytime");
    if (["date", "deadline", "endDate"].includes(field)) return formatPlanDate(language, today, String(value));
    if (field === "note" && !full && String(value).length > 100) return String(value).slice(0, 100) + "…";
    return String(value);
  }
  function lines(row: ChangeRow, before: Task, after: Task, full: boolean) {
    const append = row.change?.addNote;
    const changed = difference(before, after);
    const fields = new Set((Object.keys(changed) as (keyof Patch)[]).map(field =>
      field === "endDate" ? "date" : field === "endTime" ? "startTime" : field));
    if (("date" in changed || "deadline" in changed) && !["HORIZON", "DIRECTION"].includes(after.horizon ?? "")) fields.delete("section");
    if (display("date", before, full) === display("date", after, full)) fields.delete("date");
    return [...fields].map(field => {
      const onlyAppend = field === "note" && append && !("note" in row.change!.set);
      const text = onlyAppend ? t("textChanges.append", { text: full || append.length <= 100 ? append : append.slice(0, 100) + "…" })
        : t("textChanges.difference", { field: t("textChanges.field." + (field === "startTime" ? "time" : field)), before: display(field, before, full), after: display(field, after, full) });
      return <Typography key={field} component="span" variant="body2" sx={{ display: "block", whiteSpace: "pre-wrap",
        ...(field === "note" && { pl: 1, ml: 0.5, borderLeft: 2, borderColor: "divider" }) }}>{text}</Typography>;
    });
  }
  function editable({ change }: ChangeRow, task: Task, before: Task | undefined, problems: Problem[]): Task {
    const badLink = problems.some(({ key }) => /\.(parent\w+|circle)$/.test(key));
    return { ...task,
      ...(badLink && { parentId: before?.parentId ?? null }),
      ...(before && problems.some(({ key }) => key.endsWith(".finishedCheckbox")) && { trackCompletion: before.trackCompletion }),
      ...(change && problems.some(({ field }) => field === "date") && { startTime: change.set.startTime ?? task.startTime, endTime: change.set.endTime ?? task.endTime }) };
  }
  function renderRow(row: ChangeRow) {
    const { problems, duplicate, included: ticked, before, after, changed, version } = checks.get(row.key)!;
    const task = row.task ?? before;
    const live = row.change && tasks.find(item => item.id === row.change!.id);
    const heading = live && row.change?.day ? getTaskOccurrenceSnapshotFromNormalizedTask(normalizeTask(live), row.change.day) ?? live : live ?? task;
    const title = heading ? toPlainText(heading.title) || t("textChanges.untitled") : row.label;
    const open = detail === row.key;
    const action = row.change?.action;
    const day = row.change?.day && new Intl.DateTimeFormat(language, { weekday: "short", month: "short", day: "numeric",
      year: row.change.day.slice(0, 4) === today.slice(0, 4) ? undefined : "numeric" })
      .format(new Date(row.change.day + "T12:00"));
    const repeating = before && isRecurringTask(before);
    const lostDays = action === "edit" && repeating && after && !isRecurringTask(after)
      ? Object.values(before.occurrenceOverrides ?? {}).filter(entry => Object.values(entry).some(value => value != null)).length : 0;
    const label = action && [t("textChanges.action." + action, { day }),
      (action === "finish" || action === "reopen") && day,
      repeating && action !== "editDay" && action !== "skipDay" && t("textChanges.series")].filter(Boolean).join(" · ");
    return <Box key={row.key} component="li" sx={{ display: "flex", alignItems: "flex-start", borderBottom: 1, borderColor: "divider" }}>
      <Checkbox checked={ticked} disabled={!task || problems.length > 0} sx={{ width: 44, height: 44, flexShrink: 0 }}
        slotProps={{ input: { "aria-label": label ? label + " " + title : t("textChanges.include", { title }) } }}
        onChange={event => onChange(row.key, { ticked: event.target.checked, accepted: version })}/>
      <Box sx={{ flex: 1, minWidth: 0, overflowWrap: "anywhere" }}>
        {task ? <Button fullWidth color="inherit" aria-expanded={open} onClick={() => setDetail(open ? undefined : row.key)}
          endIcon={<ExpandMoreIcon sx={{ transform: open ? "rotate(180deg)" : undefined }}/>}
          sx={{ minHeight: 44, px: 0.5, justifyContent: "space-between", textAlign: "left", textTransform: "none" }}>
          <Box component="span" sx={{ minWidth: 0 }}>
            <Typography component="span" sx={{ display: "block", fontWeight: 600 }}>{heading?.title ? <NoteMarkup source={heading.title} mode="title"/> : title}</Typography>
            <Typography component="span" variant="body2" color="text.secondary" sx={{ display: "block" }}>{label || describe(task)}</Typography>
            {before && after && lines(row, before, after, open)}
            {lostDays > 0 && <Typography component="span" variant="body2">{t("textChanges.lostDays", { count: lostDays })}</Typography>}
          </Box>
        </Button> : <Typography variant="body2" sx={{ py: 1.5, px: 0.5 }}>{title}</Typography>}
        {[...new Set([...problems.map(explain), ...(changed ? [t("textChanges.stale")] : []), ...(duplicate ? [t("textChanges.duplicate")] : [])])].map(text =>
          <Typography key={text} variant="body2" color={problems.length ? "error" : "warning.dark"} sx={{ px: 0.5, pb: 0.5 }}>{text}</Typography>)}
        {open && task && <Box sx={{ px: 0.5, pb: 1 }}>
          {action && <Typography variant="body2">{describe(task)}</Typography>}
          <Typography variant="body2" color="text.secondary">{[t("textChanges.priority", { value: task.emergency }), task.location,
            isScheduleOnly(task) && t("textChanges.notTicked")].filter(Boolean).join(" · ")}</Typography>
          {!after && task.description && <Typography component="div" variant="body2" sx={{ whiteSpace: "pre-wrap", my: 0.5, pl: 1, borderLeft: 2, borderColor: "divider" }}><NoteMarkup source={task.description} mode="note"/></Typography>}
          {(!action || action === "edit") && <Button sx={{ minHeight: 44, px: 0.5 }} aria-label={t("common.edit") + ": " + title} onClick={() => setEditing({ open: true, row, before, version, task: editable(row, after ?? task, before, problems) })}>{t("common.edit")}</Button>}
        </Box>}
      </Box>
    </Box>;
  }
  function renderGroup(name: "attention" | "ready" | "changes" | "deletions") {
    const group = rows.filter(row => {
      const check = checks.get(row.key)!;
      const needsAttention = attention.has(row.key) || check.problems.length || check.duplicate || check.changed;
      return name === (needsAttention ? "attention" : row.task ? "ready" : row.change?.action === "delete" ? "deletions" : "changes");
    });
    if (!group.length) return null;
    const shown = expanded.has(name) || name === "attention" ? group : group.slice(0, SHOWN);
    return <Box key={name}>
      <Typography component="h3" sx={{ fontWeight: 800, fontSize: "0.9rem" }} color={name === "attention" ? "warning.dark" : "text.secondary"}>{t("textChanges." + name, { count: group.length })}</Typography>
      <Box component="ul" sx={{ listStyle: "none", p: 0, m: 0 }}>{shown.map(renderRow)}</Box>
      {shown.length < group.length && <Button sx={{ minHeight: 44 }} onClick={() => setExpanded(previous => new Set(previous).add(name))}>{t("textChanges.showAll", { count: group.length })}</Button>}
    </Box>;
  }
  return <Stack spacing={2}>
    <Typography role="status" sx={{ fontWeight: 600 }}>{summary || t("textChanges.nothing")}</Typography>
    {noList && <Alert severity="info">{t("textChanges.noList")}</Alert>}
    {otherList && <Alert severity="info">{t("textChanges.otherList")}</Alert>}
    {renderGroup("attention")}
    {renderGroup("ready")}
    {renderGroup("changes")}
    {renderGroup("deletions")}
    {editing && <TaskDialog open={editing.open} mode="edit" unsaved task={editing.task} getTasks={() => editorTasks} defaultDateYmd={editing.task?.beginDate ?? today}
      onClose={() => setEditing(previous => previous && { ...previous, open: false })}
      onSave={saveEdit}/>}
  </Stack>;
}
