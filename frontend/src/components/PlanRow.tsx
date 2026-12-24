import { useId, type MouseEvent, type ReactNode } from "react";
import { Box, Button, Checkbox, IconButton, Paper, Stack, Typography } from "@mui/material";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import LocationOnOutlinedIcon from "@mui/icons-material/LocationOnOutlined";
import { useTranslation } from "react-i18next";
import { getPriorityAccent } from "../app/priorities";
import type { PlanRowData } from "../app/plan";
import { toPlainText } from "../app/noteMarkup";
import { NoteMarkup } from "./NoteMarkup";

export function PlanRow({ row, date, endDate, today, open, done, direction, onToggle, onTick, onEdit, onDelete, onDoubleClick, children }: {
  row: PlanRowData; date?: string | null; endDate?: string; today: string; open: boolean; done: boolean; direction: boolean;
  onToggle: () => void; onTick: () => void; onEdit: () => void; onDelete?: () => void; onDoubleClick: (event: MouseEvent) => void; children: ReactNode;
}) {
  const { t, i18n } = useTranslation();
  const id = useId();
  const { task } = row;
  const title = toPlainText(task.title);
  const locale = i18n.resolvedLanguage;
  const lastDay = endDate ?? date;
  const dateFormat = new Intl.DateTimeFormat(locale, { month: "short", day: "numeric",
    year: [date, lastDay].some(day => day && day.slice(0, 4) !== today.slice(0, 4)) ? "numeric" : undefined });
  const shortDate = date && lastDay && (date !== today || lastDay !== today) &&
    dateFormat.formatRange(new Date(date + "T12:00"), new Date(lastDay + "T12:00"));
  const startAt = new Date("2000-01-01T" + task.startTime);
  const time = task.startTime && (Number.isNaN(startAt.getTime()) ? task.startTime :
    new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit" }).format(startAt));
  const query = encodeURIComponent(task.location ?? "");
  const map = task.mapProvider === "baidu" ? "https://api.map.baidu.com/geocoder?output=html&address=" :
    task.mapProvider === "apple" ? "https://maps.apple.com/?q=" : "https://maps.google.com/?q=";
  return <Paper elevation={0} onDoubleClick={onDoubleClick} sx={{ border: 1, borderColor: "divider", borderRadius: "10px", mb: 0.75, minWidth: 0,
    position: "relative", overflow: "hidden", "&::before": { content: '""', position: "absolute", left: 0, top: 0, bottom: 0,
      width: 4, bgcolor: getPriorityAccent(task.emergency ?? 5), opacity: done ? 0.4 : 1 } }}>
    <Stack direction="row" alignItems="center" sx={{ minHeight: 48, pl: 1 }}>
      {direction ? <Box aria-hidden sx={{ width: 44, flexShrink: 0, textAlign: "center", color: "text.secondary" }}>•</Box> :
        <Checkbox checked={done} onChange={event => { if ((event.nativeEvent as UIEvent).detail <= 1) onTick(); }} inputProps={{ "aria-label": title, id: "check-" + row.key }} sx={{ width: 44, height: 44 }}/>}
      <Typography component="div" sx={{ flex: 1, minWidth: 0, py: 0.75, overflowWrap: "anywhere",
        lineHeight: 1.4, color: done ? "text.secondary" : "text.primary" }}><NoteMarkup source={task.title} mode="title"/></Typography>
      <Typography variant="caption" color="text.secondary" sx={{ ml: 1, textAlign: "right" }}>{[shortDate, time].filter(Boolean).join(" · ")}</Typography>
      <IconButton aria-label={t("plan.details", { title })} aria-expanded={open} aria-controls={id} onClick={onToggle}
        sx={{ width: 44, height: 44 }}><ExpandMoreIcon sx={{ transform: open ? "rotate(180deg)" : undefined }}/></IconButton>
    </Stack>
    <Box hidden={!open} id={id} sx={{ pl: "52px", pr: 1.5, pb: 1, overflowWrap: "anywhere" }}>
      {open && <>{children}
        {task.location && <Button startIcon={<LocationOnOutlinedIcon />} sx={{ ml: -1, minHeight: 44, textTransform: "none" }} component="a" href={map + query} target="_blank" rel="noopener noreferrer">{task.location}</Button>}
        <Stack direction="row" useFlexGap flexWrap="wrap" sx={{ ml: -1, "& .MuiButton-root": { minHeight: 44 } }}>
          <Button onClick={onEdit}>{t("common.edit")}</Button>
          {onDelete && <Button color="error" onClick={onDelete}>{t("common.delete")}</Button>}
          {direction && <Button onClick={onTick}>{t("plan.achieve")}</Button>}
        </Stack>
      </>}
    </Box>
  </Paper>;
}
