import { formatTaskTime, formatPlanDate } from "../app/date";
import { useId, type MouseEvent, type ReactNode } from "react";
import { Box, Button, Checkbox, IconButton, Paper, Stack, Typography, useTheme } from "@mui/material";
import AddIcon from "@mui/icons-material/Add";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import LocationOnOutlinedIcon from "@mui/icons-material/LocationOnOutlined";
import { useTranslation } from "react-i18next";
import { getPriorityAccent } from "../app/priorities";
import type { NextStep, PlanRowData } from "../app/plan";
import { toPlainText } from "../app/noteMarkup";
import { NoteMarkup } from "./NoteMarkup";

function stepTime(next: NextStep, locale?: string) {
  if (typeof next.when !== "object") return;
  const { value, unit } = next.when;
  return new Intl.RelativeTimeFormat(locale, { numeric: unit === "day" ? "auto" : "always" }).format(value, unit);
}

export function PlanRow({ path, nested, steps, onAddStep, row, date, endDate, today, open, done, direction, scheduled, onToggle, onTick, onEdit, onDelete, onDoubleClick, actions, children }: {
  row: PlanRowData; date?: string | null; endDate?: string; today: string; open: boolean; done: boolean; direction: boolean; scheduled: boolean;
  path: string; nested: boolean; steps: ReactNode; onAddStep?: () => void;
  onToggle: () => void; onTick: () => void; onEdit: () => void; onDelete?: () => void; onDoubleClick: (event: MouseEvent) => void; actions: ReactNode; children: ReactNode;
}) {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const id = useId();
  const { task } = row;
  const title = toPlainText(task.title);
  const locale = i18n.resolvedLanguage;
  const lastDay = endDate ?? date;
  const due = task.deadline && (task.deadline === today ? t("plan.dueToday") : t("plan.due", { date: formatPlanDate(locale, today, task.deadline) }));
  const shortDate = date && lastDay && (row.occurrenceDate || (task.date && !(date === task.deadline && lastDay === date))) && (due || date !== today || lastDay !== today) && formatPlanDate(locale, today, date, lastDay);
  const overnight = row.occurrenceDate && date && task.endDate && task.endDate > date && task.endTime;
  const time = task.startTime && formatTaskTime(task.startTime, locale) + (overnight ? " – " + formatTaskTime(overnight, locale) : "");
  const query = encodeURIComponent(task.location ?? "");
  const map = task.mapProvider === "baidu" ? "https://api.map.baidu.com/geocoder?output=html&address=" :
    task.mapProvider === "apple" ? "https://maps.apple.com/?q=" : "https://maps.google.com/?q=";
  return <Paper id={"row-" + path} elevation={0} onDoubleClick={event => { event.stopPropagation(); onDoubleClick(event); }} sx={{ border: 1, borderColor: "divider", borderRadius: "10px", mb: 0.75, minWidth: 0,
    position: "relative", overflow: "hidden", "&::before": { content: '""', position: "absolute", left: 0, top: 0, bottom: 0,
      width: 4, bgcolor: getPriorityAccent(theme, task.emergency), opacity: done ? 0.4 : 1 } }}>
    <Stack direction="row" alignItems="center" sx={{ minHeight: 48, pl: scheduled ? 2 : 1 }}>
      {scheduled ? null : direction ? <Box aria-hidden sx={{ width: 44, flexShrink: 0, textAlign: "center", color: "text.secondary" }}>•</Box> :
        <Checkbox checked={done} onChange={event => { if ((event.nativeEvent as UIEvent).detail <= 1) onTick(); }} inputProps={{ "aria-label": title, id: "check-" + path }} sx={{ width: 44, height: 44 }}/>}
      <Box sx={{ flex: 1, minWidth: 0, py: 0.75, display: "flex", flexDirection: nested ? { xs: "column", sm: "row" } : "row", alignItems: nested ? { sm: "center" } : "center" }}>
        <Box sx={{ flex: 1, minWidth: 0, overflowWrap: "anywhere" }}>
          <Typography component="div" sx={{ lineHeight: 1.4, color: done ? "text.secondary" : "text.primary" }}><NoteMarkup source={task.title} mode="title"/></Typography>
          {row.parent && !nested && <Typography component="div" variant="caption" color="text.secondary">{t("plan.supports", { title: toPlainText(row.parent.title) })}</Typography>}
        </Box>
        <Typography variant="caption" color="text.secondary" sx={nested ? { ml: { sm: 1 }, maxWidth: { sm: "45%" }, textAlign: { sm: "right" } } : { ml: 1, maxWidth: { xs: "35%", sm: "45%" }, textAlign: "right" }}>{[shortDate, due, time].filter(Boolean).join(" · ")}</Typography>
      </Box>
      <IconButton id={"details-" + path} aria-label={t("plan.details", { title })} aria-expanded={open} aria-controls={id} onClick={onToggle}
        sx={{ width: 44, height: 44 }}><ExpandMoreIcon sx={{ transform: open ? "rotate(180deg)" : undefined }}/></IconButton>
    </Stack>
    {!open && row.next !== undefined && <Stack direction="row" alignItems="center" sx={{ pl: "52px", mt: -0.5 }}>
      <Typography variant="body2" color="text.secondary" sx={{ flex: 1, minWidth: 0, overflowWrap: "anywhere" }}>{row.next ?
        [t("plan.nextStep", { title: toPlainText(row.next.task.title) }), row.next.when === "overdue" ? t("plan.stepOverdue") :
          row.next.when === "today" ? t("plan.stepToday") : stepTime(row.next, locale)].filter(Boolean).join(" · ") : t("plan.noNextStep")}</Typography>
      {onAddStep && <IconButton aria-label={t("plan.addStep", { title })} onClick={onAddStep} sx={{ width: 44, height: 44, color: "text.secondary" }}><AddIcon/></IconButton>}
    </Stack>}
    <Box hidden={!open} id={id} sx={{ pl: scheduled ? 2 : "52px", pr: 1.5, pb: 1, overflowWrap: "anywhere" }}>
      {open && <>{children}
        {task.location && <Button startIcon={<LocationOnOutlinedIcon />} sx={{ ml: -1, minHeight: 44, textTransform: "none" }} component="a" href={map + query} target="_blank" rel="noopener noreferrer">{task.location}</Button>}
        <Stack direction="row" useFlexGap flexWrap="wrap" sx={{ ml: -1, "& .MuiButton-root": { minHeight: 44 } }}>
          <Button onClick={onEdit}>{t("common.edit")}</Button>
          {actions}
          {onDelete && <Button color="error" onClick={onDelete}>{t("common.delete")}</Button>}
          {direction && <Button onClick={onTick}>{t("plan.achieve")}</Button>}
        </Stack>
      </>}
    </Box>
    {open && steps}
  </Paper>;
}
