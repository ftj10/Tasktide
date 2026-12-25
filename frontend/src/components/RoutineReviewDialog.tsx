import { useState } from "react";
import { Box, Button, DialogActions, DialogContent, DialogTitle, FormControlLabel, Switch, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";
import { formatTaskTime } from "../app/date";
import { toPlainText } from "../app/noteMarkup";
import { applyReviewChoices, normalizeTask, type ReviewMode } from "../app/tasks";
import type { Task } from "../types";
import { QuestionDialog } from "./QuestionDialog";

const weekdays = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];

type Props = {
  tasks: Task[];
  mode: ReviewMode;
  getTasks: () => Task[];
  setTasks: (tasks: Task[]) => void;
  showToast?: (message: string, severity: "success") => void;
  onClose?: () => void;
  onExited: () => void;
};

export function RoutineReviewDialog({ tasks, mode, getTasks, setTasks, showToast, onClose, onExited }: Props) {
  const { t, i18n } = useTranslation();
  const language = i18n.resolvedLanguage;
  const [rows] = useState(() => tasks.map(normalizeTask).sort((a, b) =>
    toPlainText(a.title).localeCompare(toPlainText(b.title), language)));
  const [choices, setChoices] = useState(() => new Map(rows.map(task =>
    [task.id, { value: task.trackCompletion === true, touched: false }])));
  const [open, setOpen] = useState(true);
  function close() {
    if (!open) return;
    setOpen(false);
    onClose?.();
  }
  function confirm() {
    if (!open) return;
    const current = getTasks();
    const next = applyReviewChoices(current, choices, mode, new Date().toISOString());
    if (next !== current) setTasks(next);
    showToast?.(t("routineReview.saved"), "success");
    close();
  }
  return <QuestionDialog open={open} onClose={close} aria-labelledby="routine-review-title" fullWidth maxWidth="sm"
    slotProps={{ transition: { onExited } }}>
    <DialogTitle id="routine-review-title">{t("routineReview.title")}</DialogTitle>
    <DialogContent dividers>
      <Typography>{t("routineReview.instructions")} {mode === "undecided" && t("routineReview.later")}</Typography>
      {rows.map(task => {
        const title = toPlainText(task.title);
        const checked = choices.get(task.id)!.value;
        const recurrence = task.recurrence!;
        const frequency = recurrence.frequency.toLowerCase();
        const repeat = (recurrence.interval ?? 1) > 1 ? t("dialog.repeatIntervalValue", {
          value: recurrence.interval, unit: t("dialog.repeatUnits." + frequency),
        }) : t("dialog.repeatOptions." + frequency);
        const separator = t("routineReview.listSeparator");
        const days = recurrence.monthDays?.length ? t("routineReview.monthDays", {
          count: recurrence.monthDays.length,
          days: recurrence.monthDays.map(day => t("routineReview.monthDay", { day })).join(separator),
        }) : recurrence.weekdays?.map(day => t("month.weekdays." + weekdays[day - 1])).join(separator);
        return <Box key={task.id} sx={{ py: 1, minHeight: 44, overflowWrap: "anywhere" }}>
          <Typography fontWeight="bold">{title}</Typography>
          <Typography id={"repeat-" + task.id} variant="body2">{[repeat, days, task.startTime && formatTaskTime(task.startTime, language)].filter(Boolean).join(" · ")}</Typography>
          <FormControlLabel control={<Switch checked={checked} slotProps={{ input: { role: "switch", "aria-label": t("dialog.trackCompletion") + ": " + title,
            "aria-describedby": "repeat-" + task.id } }}
            onChange={(_, value) => setChoices(previous => new Map(previous).set(task.id, { value, touched: true }))}/>}
            label={t(checked ? "dialog.trackCompletion" : "routineReview.calendar")}/>
          {mode === "all" && task.trackCompletion == null && <Typography variant="body2">{t("routineReview.undecided")}</Typography>}
        </Box>;
      })}
    </DialogContent>
    <DialogActions sx={{ "& button": { minHeight: 44 } }}>
      <Button onClick={close}>{t("routineReview.notNow")}</Button>
      <Button variant="contained" onClick={confirm}>{t("common.confirm")}</Button>
    </DialogActions>
  </QuestionDialog>;
}
