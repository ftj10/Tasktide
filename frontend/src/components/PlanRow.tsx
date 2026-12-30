import { priorityName } from "../app/priorities";
import { formatTaskTime, formatPlanDate } from "../app/date";
import { useId, type MouseEvent, type ReactNode } from "react";
import { Box, Button, Checkbox, IconButton, Paper, Stack, Typography, useTheme } from "@mui/material";
import AddIcon from "@mui/icons-material/Add";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import LocationOnOutlinedIcon from "@mui/icons-material/LocationOnOutlined";
import { useTranslation } from "react-i18next";
import FlagIcon from "@mui/icons-material/Flag";
import CheckIcon from "@mui/icons-material/Check";
import type { NextStep, PlanRowData } from "../app/plan";
import { toPlainText } from "../app/noteMarkup";
import { NoteMarkup } from "./NoteMarkup";
import { TickBurst } from "./TickBurst";

function stepTime(next: NextStep, locale?: string) {
  if (typeof next.when !== "object") return;
  const { value, unit } = next.when;
  return new Intl.RelativeTimeFormat(locale, { numeric: unit === "day" ? "auto" : "always" }).format(value, unit);
}

export function PlanRow({ path, nested, steps, onAddStep, row, date, endDate, today, open, done, held, burst, direction, scheduled, onToggle, onTick, onEdit, onDelete, onDoubleClick, actions, children }: {
  row: PlanRowData; date?: string | null; endDate?: string; today: string; open: boolean; done: boolean; held: boolean; burst?: string; direction: boolean; scheduled: boolean;
  path: string; nested: boolean; steps: ReactNode; onAddStep?: () => void;
  onToggle: () => void; onTick: (byPointer?: boolean) => void; onEdit: () => void; onDelete?: () => void; onDoubleClick: (event: MouseEvent) => void; actions: ReactNode; children: ReactNode;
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
  const metadata = [shortDate, due, time && time.replace(/\s(?=\D*$)/, "\u00a0")].filter(Boolean).join(" · ");
  const urgent = !done && (task.emergency === 1 || task.emergency === 2);
  const query = encodeURIComponent(task.location ?? "");
  const map = task.mapProvider === "baidu" ? "https://api.map.baidu.com/geocoder?output=html&address=" :
    task.mapProvider === "apple" ? "https://maps.apple.com/?q=" : "https://maps.google.com/?q=";
  const circle = { width: 26, height: 26, borderRadius: "50%", display: "grid", placeItems: "center" };
  const finished = done || held;
  const locked = held && { inert: "" as unknown as boolean };
  return <Paper id={"row-" + path} elevation={0} onDoubleClick={event => { event.stopPropagation(); onDoubleClick(event); }}
    sx={{ bgcolor: "transparent", backgroundImage: "none", borderRadius: 0, borderBottom: 1, borderColor: "divider", minWidth: 0 }}>
    <Stack direction="row" alignItems="center" sx={{ minHeight: 52, pl: scheduled ? 2 : 0, gap: 0.5, position: "relative" }}>
      {burst && <TickBurst key={burst}/>}
      {scheduled ? null : direction ? <Box aria-hidden sx={{ width: 44, ml: -1, flexShrink: 0, textAlign: "center", color: "text.secondary" }}>•</Box> :
        <Checkbox icon={<Box component="span" sx={{ ...circle, border: "2.5px solid", borderColor: "ring" }}/>}
          checkedIcon={<Box component="span" sx={{ ...circle, bgcolor: "done", color: "primary.contrastText",
            "@keyframes tickGrow": { "50%": { transform: "scale(1.15)" } },
            ...(burst && { "@media (prefers-reduced-motion: no-preference)": { animation: "tickGrow .2s ease-out" } }) }}><CheckIcon fontSize="small"/></Box>}
          checked={finished} onKeyDown={event => { if (event.repeat && event.key === " ") event.preventDefault(); }}
          onChange={event => { if ((event.nativeEvent as UIEvent).detail <= 1) onTick((event.nativeEvent as UIEvent).detail === 1); }} inputProps={{ "aria-label": title, id: "check-" + path }} sx={{ width: 44, height: 44, ml: -1, "&.Mui-focusVisible": { outline: "2px solid", outlineColor: "primary.main", outlineOffset: -2 } }}/>}
      <Box sx={{ flex: 1, minWidth: 0, py: 0.75, display: "flex", flexDirection: nested && metadata ? { xs: "column", sm: "row" } : "row",
        alignItems: nested && metadata ? { sm: "center" } : "center" }}>
        <Box sx={{ flex: nested && urgent && !metadata ? { xs: "0 1 auto", sm: 1 } : 1, minWidth: 0, overflowWrap: "anywhere" }}>
          <Typography component="div" sx={{ lineHeight: 1.35, fontSize: "1.0625rem", textDecoration: finished ? "line-through" : undefined, color: finished ? "text.secondary" : "text.primary" }}><NoteMarkup source={task.title} mode="title"/></Typography>
          {row.parent && !nested && <Typography component="div" variant="caption" color="text.secondary">{t("plan.supports", { title: toPlainText(row.parent.title) })}</Typography>}
        </Box>
        {(urgent || metadata) && <Box sx={{ display: "flex", flexDirection: "row", alignItems: "center", gap: 0.5,
          ml: nested && metadata ? { sm: 1 } : 0.5, maxWidth: { xs: nested ? undefined : urgent ? "calc(35% + 22px)" : "35%", sm: urgent ? "calc(45% + 22px)" : "45%" } }}>
          {urgent && <FlagIcon role="img" titleAccess={t("priority.label", { value: priorityName(t, task.emergency) })}
            sx={{ flexShrink: 0, fontSize: 18, color: task.emergency === 1 ? theme.palette.flag : theme.palette.urgency[2].line }}/>}
          {metadata && <Typography variant="body2" color="text.secondary" sx={{ textAlign: nested ? { sm: "right" } : "right" }}>{metadata}</Typography>}
        </Box>}
      </Box>
      <IconButton id={"details-" + path} aria-label={t("plan.details", { title })} aria-expanded={open} aria-controls={id} onClick={onToggle} {...locked}
        sx={{ width: 44, height: 44 }}><ExpandMoreIcon sx={{ transform: open ? "rotate(180deg)" : undefined }}/></IconButton>
    </Stack>
    {!open && row.next !== undefined && <Stack {...locked} direction="row" alignItems="center" sx={{ pl: "40px", mt: -0.5 }}>
      <Typography variant="body2" color="text.secondary" sx={{ flex: 1, minWidth: 0, overflowWrap: "anywhere" }}>{row.next ?
        [t("plan.nextStep", { title: toPlainText(row.next.task.title) }), row.next.when === "overdue" ? t("plan.stepOverdue") :
          row.next.when === "today" ? t("plan.stepToday") : stepTime(row.next, locale)].filter(Boolean).join(" · ") : t("plan.noNextStep")}</Typography>
      {onAddStep && <IconButton aria-label={t("plan.addStep", { title })} onClick={onAddStep} sx={{ width: 44, height: 44, color: "text.secondary" }}><AddIcon/></IconButton>}
    </Stack>}
    <Box hidden={!open} id={id} {...locked} sx={{ pl: scheduled ? 2 : "40px", pr: 1.5, pb: 1, overflowWrap: "anywhere" }}>
      {open && <>{children}
        {task.location && <Button startIcon={<LocationOnOutlinedIcon />} sx={{ ml: -1, minHeight: 44, textTransform: "none" }} component="a" href={map + query} target="_blank" rel="noopener noreferrer">{task.location}</Button>}
        <Stack direction="row" useFlexGap flexWrap="wrap" sx={{ ml: -1, "& .MuiButton-root": { minHeight: 44 } }}>
          <Button onClick={onEdit}>{t("common.edit")}</Button>
          {actions}
          {onDelete && <Button color="error" onClick={onDelete}>{t("common.delete")}</Button>}
          {direction && <Button onClick={event => onTick(event.detail > 0)}>{t("plan.achieve")}</Button>}
        </Stack>
      </>}
    </Box>
    {open && steps && <div {...locked}>{steps}</div>}
  </Paper>;
}
