// INPUT: Visibility, optional occurrence date, and scope callbacks
// OUTPUT: A responsive recurring edit scope dialog
// EFFECT: Reports the selected scope or cancellation
import {
  Button, Checkbox, DialogActions, DialogContent, DialogTitle,
  FormControlLabel, Stack, Typography, useMediaQuery, useTheme,
} from "@mui/material";
import { useTranslation } from "react-i18next";
import type { TaskSaveScope } from "../app/tasks";
import { QuestionDialog } from "./QuestionDialog";

export function RecurringScopeDialog({ open, onChoose, onCancel, occurrenceDateYmd }: {
  open: boolean;
  onChoose: (scope: TaskSaveScope) => void;
  onCancel: () => void;
  occurrenceDateYmd?: string;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down("sm"));

  return (
    <QuestionDialog open={open} onClose={onCancel} fullScreen={isMobile} fullWidth maxWidth="sm">
      <DialogTitle>{t("dialog.editSeriesTitle")}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          <Typography>{t("dialog.editSeriesMessage")}</Typography>
          <Typography variant="body2" color="text.secondary">
            {t("dialog.editSeriesHint")}
          </Typography>
          <FormControlLabel
            control={<Checkbox checked disabled />}
            label={occurrenceDateYmd ? t("dialog.editingOccurrence", { date: occurrenceDateYmd }) : t("dialog.editEntireSeries")}
          />
        </Stack>
      </DialogContent>
      <DialogActions sx={{ flexDirection: { xs: "column", sm: "row" }, gap: 1, px: { xs: 2, sm: 3 }, pb: { xs: 2, sm: 2 } }}>
        <Button fullWidth={isMobile} onClick={onCancel}>{t("common.cancel")}</Button>
        <Button fullWidth={isMobile} onClick={() => onChoose("single")}>{t("dialog.thisDayOnly")}</Button>
        <Button fullWidth={isMobile} variant="contained" onClick={() => onChoose("series")}>{t("dialog.entireSeries")}</Button>
      </DialogActions>
    </QuestionDialog>
  );
}
