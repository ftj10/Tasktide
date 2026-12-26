import { useMemo, useState } from "react";
import { Alert, Box, Button, Checkbox, Stack, Typography } from "@mui/material";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import { useTranslation } from "react-i18next";
import { formatPlanDate, formatTaskTime } from "../app/date";
import { toPlainText } from "../app/noteMarkup";
import { describeRepeat } from "../app/repeatText";
import { isRecurringTask, isScheduleOnly } from "../app/tasks";
import type { ChangeRow, Problem, RowCheck } from "../app/textChanges";
import type { Task } from "../types";
import { NoteMarkup } from "./NoteMarkup";
import { TaskDialog } from "./TaskDialog";

const SHOWN = 5;

type Props = {
  rows: ChangeRow[]; checks: Map<string, RowCheck>; tasks: Task[]; today: string; otherList: boolean;
  onChange: (key: string, change: Partial<ChangeRow>) => void;
};

export function TextChangesReview({ rows, checks, tasks, today, otherList, onChange }: Props) {
  const { t, i18n } = useTranslation();
  const language = i18n.resolvedLanguage;
  const [attention] = useState(() => new Set(rows.filter(row => checks.get(row.key)!.problems.length || checks.get(row.key)!.duplicate).map(row => row.key)));
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const [detail, setDetail] = useState<string>();
  const [editing, setEditing] = useState<{ row: ChangeRow; open: boolean }>();
  const allTasks = useMemo(() => [...tasks, ...rows.flatMap(row => row.task ? [row.task] : [])], [tasks, rows]);
  const editorTasks = useMemo(() => [...tasks, ...rows.flatMap(row => row.key === editing?.row.key ? [editing.row.task!]
    : row.task && checks.get(row.key)!.included ? [row.task] : [])], [tasks, rows, checks, editing]);
  const included = rows.filter(row => checks.get(row.key)!.included).length;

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
  function renderRow(row: ChangeRow) {
    const { problems, duplicate, included: ticked } = checks.get(row.key)!;
    const title = row.task ? toPlainText(row.task.title) || t("textChanges.untitled") : row.label;
    const open = detail === row.key;
    const task = row.task;
    return <Box key={row.key} component="li" sx={{ display: "flex", alignItems: "flex-start", borderBottom: 1, borderColor: "divider" }}>
      <Checkbox checked={ticked} disabled={!task || problems.length > 0} sx={{ width: 44, height: 44, flexShrink: 0 }}
        slotProps={{ input: { "aria-label": t("textChanges.include", { title }) } }}
        onChange={event => onChange(row.key, { ticked: event.target.checked })}/>
      <Box sx={{ flex: 1, minWidth: 0, overflowWrap: "anywhere" }}>
        {task ? <Button fullWidth color="inherit" aria-expanded={open} onClick={() => setDetail(open ? undefined : row.key)}
          endIcon={<ExpandMoreIcon sx={{ transform: open ? "rotate(180deg)" : undefined }}/>}
          sx={{ minHeight: 44, px: 0.5, justifyContent: "space-between", textAlign: "left", textTransform: "none" }}>
          <Box component="span" sx={{ minWidth: 0 }}>
            <Typography component="span" sx={{ display: "block", fontWeight: 600 }}>{task.title ? <NoteMarkup source={task.title} mode="title"/> : title}</Typography>
            <Typography component="span" variant="body2" color="text.secondary" sx={{ display: "block" }}>{describe(task)}</Typography>
          </Box>
        </Button> : <Typography variant="body2" sx={{ py: 1.5, px: 0.5 }}>{title}</Typography>}
        {[...problems.map(explain), ...(duplicate ? [t("textChanges.duplicate")] : [])].map(text =>
          <Typography key={text} variant="body2" color={problems.length ? "error" : "warning.dark"} sx={{ px: 0.5, pb: 0.5 }}>{text}</Typography>)}
        {open && task && <Box sx={{ px: 0.5, pb: 1 }}>
          <Typography variant="body2" color="text.secondary">{[t("textChanges.priority", { value: task.emergency }), task.location,
            isScheduleOnly(task) && t("textChanges.notTicked")].filter(Boolean).join(" · ")}</Typography>
          {task.description && <Typography component="div" variant="body2" sx={{ whiteSpace: "pre-wrap", my: 0.5 }}><NoteMarkup source={task.description} mode="note"/></Typography>}
          <Button sx={{ minHeight: 44, px: 0.5 }} aria-label={t("common.edit") + ": " + title} onClick={() => setEditing({ open: true, row: {
            ...row, task: { ...task, parentId: problems.some(({ key }) => /\.(parent\w+|circle)$/.test(key)) ? null : task.parentId } } })}>{t("common.edit")}</Button>
        </Box>}
      </Box>
    </Box>;
  }
  function renderGroup(name: "attention" | "ready") {
    const group = rows.filter(row => attention.has(row.key) === (name === "attention"));
    if (!group.length) return null;
    const shown = expanded.has(name) ? group : group.filter((row, index) => index < SHOWN || (name === "ready" && (checks.get(row.key)!.problems.length || checks.get(row.key)!.duplicate)));
    return <Box key={name}>
      <Typography component="h3" sx={{ fontWeight: 800, fontSize: "0.9rem" }} color={name === "attention" ? "warning.dark" : "text.secondary"}>{t("textChanges." + name, { count: group.length })}</Typography>
      <Box component="ul" sx={{ listStyle: "none", p: 0, m: 0 }}>{shown.map(renderRow)}</Box>
      {shown.length < group.length && <Button sx={{ minHeight: 44 }} onClick={() => setExpanded(previous => new Set(previous).add(name))}>{t("textChanges.showAll", { count: group.length })}</Button>}
    </Box>;
  }
  return <Stack spacing={2}>
    <Typography role="status" sx={{ fontWeight: 600 }}>{included ? t("textChanges.add", { count: included }) : t("textChanges.nothing")}</Typography>
    {otherList && <Alert severity="info">{t("textChanges.otherList")}</Alert>}
    {renderGroup("attention")}
    {renderGroup("ready")}
    {editing && <TaskDialog open={editing.open} mode="edit" unsaved task={editing.row.task} getTasks={() => editorTasks} defaultDateYmd={editing.row.task?.beginDate ?? today}
      onClose={() => setEditing(previous => previous && { ...previous, open: false })}
      onSave={task => onChange(editing.row.key, { task, problems: [], ticked: true })}/>}
  </Stack>;
}
