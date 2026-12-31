import { useEffect, useRef, useState } from "react";
import { Button, Card, CardContent, Stack, Typography } from "@mui/material";
import FileDownloadRoundedIcon from "@mui/icons-material/FileDownloadRounded";
import MenuBookRoundedIcon from "@mui/icons-material/MenuBookRounded";
import UploadFileRoundedIcon from "@mui/icons-material/UploadFileRounded";
import dayjs from "dayjs";
import { useTranslation } from "react-i18next";
import { saveCalendarBatch } from "../app/ics";
import { isRecurringTask, listReviewTasks } from "../app/tasks";
import { SyllabusImportDialog } from "../pages/SyllabusImportDialog";
import type { Task } from "../types";
import { ExportIcsDialog } from "./ExportIcsDialog";
import { RecentlyDeletedCard } from "./RecentlyDeletedCard";
import { RoutineReviewDialog } from "./RoutineReviewDialog";
import { useCalendarImport } from "./useCalendarImport";

export function TaskSettings({ username, isAdmin, tasks, getTasks, setTasks, onTaskDialogVisibilityChange, ensureTasksLoaded, onImportSuccess, showToast }: {
  username: string;
  isAdmin: boolean;
  tasks: Task[];
  getTasks: () => Task[];
  setTasks: (tasks: Task[]) => void;
  onTaskDialogVisibilityChange?: (open: boolean) => void;
  ensureTasksLoaded: () => Promise<boolean>;
  onImportSuccess: () => void;
  showToast: (msg: string, severity: "success" | "error" | "info" | "warning") => void;
}) {
  const { t } = useTranslation();
  const [review, setReview] = useState<Task[]>();
  const hasRepeats = tasks.some(isRecurringTask);
  const importButtonRef = useRef<HTMLButtonElement>(null);
  const calendar = useCalendarImport({ importButtonRef, getTasks, ensureTasksLoaded, showToast,
    async save(items) {
      const complete = await saveCalendarBatch(items);
      onImportSuccess();
      return complete;
    },
  });

  useEffect(() => {
    onTaskDialogVisibilityChange?.(!!review || calendar.open);
    return () => onTaskDialogVisibilityChange?.(false);
  }, [review, calendar.open, onTaskDialogVisibilityChange]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [syllabusImportOpen, setSyllabusImportOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);

  return <>
    <Stack spacing={2}>
      <Card variant="outlined">
        <CardContent>
          <Stack spacing={1} alignItems="flex-start">
            <Typography component="h3" variant="h6">{t("routineReview.card")}</Typography>
            <Typography>{t(hasRepeats ? "routineReview.description" : "routineReview.empty")}</Typography>
            <Button variant="outlined" disabled={!hasRepeats} onClick={() => setReview(listReviewTasks(getTasks(), dayjs().format("YYYY-MM-DD"), "all"))}>{t("routineReview.review")}</Button>
          </Stack>
        </CardContent>
      </Card>
      <RecentlyDeletedCard username={username} isAdmin={isAdmin} reload={onImportSuccess} showToast={showToast}/>
      <Card variant="outlined">
        <CardContent>
          <Stack spacing={2}>
            <Typography component="h3" variant="h6">{t("settings.import.title")}</Typography>
            <Stack direction={{ xs: "column", sm: "row" }} spacing={1}>
              <Button variant="outlined" ref={importButtonRef} disabled={calendar.busy} startIcon={<UploadFileRoundedIcon />} onClick={() => fileInputRef.current?.click()}>
                {t("today.importIcs")}
              </Button>
              <Button variant="outlined" startIcon={<MenuBookRoundedIcon />} onClick={() => setSyllabusImportOpen(true)}>
                {t("syllabus.importButton")}
              </Button>
            </Stack>
            <input
              ref={fileInputRef}
              hidden
              type="file"
              accept=".ics,text/calendar"
              aria-label={t("today.importIcsInput")}
              onChange={(event) => {
                void calendar.read(event.currentTarget.files?.[0] ?? null);
                event.currentTarget.value = "";
              }}
            />
          </Stack>
        </CardContent>
      </Card>

      <Card variant="outlined">
        <CardContent>
          <Stack spacing={2}>
            <Typography component="h3" variant="h6">{t("settings.export.title")}</Typography>
            <Button variant="outlined" startIcon={<FileDownloadRoundedIcon />} onClick={() => setExportOpen(true)}>
              {t("today.exportIcs")}
            </Button>
          </Stack>
        </CardContent>
      </Card>
    </Stack>
    {review && <RoutineReviewDialog tasks={review} mode="all" getTasks={getTasks} setTasks={setTasks} showToast={showToast}
      onExited={() => setReview(undefined)}/>}
    {calendar.dialog}
    <SyllabusImportDialog
      getTasks={getTasks}
      open={syllabusImportOpen}
      onClose={() => setSyllabusImportOpen(false)}
      onImportSuccess={onImportSuccess}
      showToast={showToast}
    />
    <ExportIcsDialog open={exportOpen} onClose={() => setExportOpen(false)} tasks={tasks} />
  </>;
}
