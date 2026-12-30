// INPUT: dialog visibility, entity title, and confirmation callbacks
// OUTPUT: deletion confirmation dialog
// EFFECT: Guards destructive task actions across planner views; optionally offers batch syllabus delete
import { DialogTitle, DialogContent, DialogActions, Button, Typography, useMediaQuery, useTheme } from "@mui/material";
import { toPlainText } from "../app/noteMarkup";
import { useTranslation } from "react-i18next";
import { QuestionDialog } from "./QuestionDialog";

export function ConfirmDeleteDialog(props: {
  open: boolean;
  title: string;
  onCancel: () => void;
  onExited?: () => void;
  onConfirm: () => void;
  stepCount?: number;
  syllabusTaskCount?: number;
  onDeleteSyllabus?: () => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down("sm"));

  return (
    <QuestionDialog open={props.open} onClose={props.onCancel} TransitionProps={{ onExited: props.onExited }} fullScreen={isMobile} fullWidth maxWidth="sm">
      <DialogTitle>{t("common.confirm")}</DialogTitle>
      <DialogContent>
        <Typography>{t("dialog.deleteMessage", { title: toPlainText(props.title) })}</Typography>
        {!!props.stepCount && <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>{t("dialog.deleteSteps", { count: props.stepCount })}</Typography>}
        {props.onDeleteSyllabus && (
          <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
            {t("dialog.deleteSyllabusHint")}
          </Typography>
        )}
      </DialogContent>
      <DialogActions sx={{ flexDirection: { xs: "column", sm: "row" }, gap: 1, px: { xs: 2, sm: 3 }, pb: { xs: 2, sm: 2 } }}>
        <Button fullWidth={isMobile} onClick={props.onCancel}>{t("common.cancel")}</Button>
        {props.onDeleteSyllabus && (
          <Button fullWidth={isMobile} color="warning" onClick={props.onDeleteSyllabus}>
            {t("dialog.deleteSyllabusAction", { count: props.syllabusTaskCount ?? 0 })}
          </Button>
        )}
        <Button fullWidth={isMobile} color="error" variant="contained" onClick={props.onConfirm}>
          {t("common.delete")}
        </Button>
      </DialogActions>
    </QuestionDialog>
  );
}
