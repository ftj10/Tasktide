// INPUT: task collection, retained completion history, and selected date route state
// OUTPUT: Today view with grouped tasks and task action dialogs
// EFFECT: Drives the daily planning feature, including completion, rescheduling, map launch, and task CRUD flows
import dayjs from "dayjs";
import { useLayoutEffect, useRef } from "react";
import { useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Box, MenuItem, Typography, useMediaQuery, useTheme } from "@mui/material";
import { CalendarBar } from "../components/CalendarBar";
import { toYmd, ymd } from "../app/date";
import { useDayTasks, type DayTaskProps } from "../components/useDayTasks";

export function TodayPage(props: Omit<DayTaskProps, "getTasks"> & Partial<Pick<DayTaskProps, "getTasks">>) {
  const { t, i18n } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const urlDate = searchParams.get("date");
  const currentLanguage = i18n.resolvedLanguage?.startsWith("zh") ? "zh" : "en";

  const todayYmd = ymd(dayjs());
  const selectedDay = toYmd(urlDate) || todayYmd;

  function updateSelectedDay(nextDay: string) {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set("date", nextDay);
      return next;
    });
  }

  const desktop = useMediaQuery(useTheme().breakpoints.up("md"));
  const file = useRef<HTMLInputElement>(null);
  const title = new Intl.DateTimeFormat(currentLanguage, {
    weekday: desktop ? "long" : undefined, month: "short", day: "numeric",
  }).format(dayjs(selectedDay).toDate());

  const isTodayView = selectedDay === todayYmd;
  const latestTasks = useRef(props.tasks);
  useLayoutEffect(() => { latestTasks.current = props.tasks; }, [props.tasks]);
  const getTasks = props.getTasks ?? (() => latestTasks.current);
  const { list, windows, add, calendar, importButtonRef, setSyllabusDialogOpen } = useDayTasks(selectedDay, { ...props, getTasks });

  return (
    <Box
      sx={{
        width: "100%",
        maxWidth: "lg",
        minHeight: "100dvh",
        mx: "auto",
        px: { xs: 2, md: 3 },
        pt: { xs: 1, sm: 2, md: 3 },
        pb: { xs: "calc(64px + env(safe-area-inset-bottom))", md: 3 },
        overflowX: "hidden",
      }}
    >
      <CalendarBar
        previous={{ label: t("today.previousDay"), go: () => updateSelectedDay(ymd(dayjs(selectedDay).subtract(1, "day"))) }}
        next={{ label: t("today.nextDay"), go: () => updateSelectedDay(ymd(dayjs(selectedDay).add(1, "day"))) }}
        current={isTodayView} goToday={() => updateSelectedDay(ymd(dayjs()))}
        add={add} addId="today-add-task-button" menuRef={importButtonRef}
        date={<Typography component="h2" fontWeight={700} sx={{ fontSize: "0.8rem", "@media (min-width:380px)": { fontSize: "0.95rem" }, "@media (min-width:900px)": { fontSize: "1.25rem" } }}>
          {isTodayView && t("nav.today") + " · "}{title}
        </Typography>}
      >
        <MenuItem disabled={calendar.busy} onClick={() => file.current?.click()}>{t("today.importIcs")}</MenuItem>
        <MenuItem onClick={() => setSyllabusDialogOpen(true)}>{t("syllabus.importButton")}</MenuItem>
      </CalendarBar>
      <input ref={file} hidden disabled={calendar.busy} type="file" accept=".ics,text/calendar"
        aria-label={t("today.importIcsInput")} onChange={event => {
          void calendar.read(event.currentTarget.files?.[0] ?? null);
          event.currentTarget.value = "";
        }} />
      {list}
      {windows}
    </Box>
  );
}
