// INPUT: task collection and navigation state
// OUTPUT: month grid page with per-day task previews
// EFFECT: Supports monthly schedule scanning and day-level navigation into the Today feature
import { NoteMarkup } from "../components/NoteMarkup";
import dayjs from "dayjs";
import { useEffect, useMemo, useRef, useState } from "react";
import { Box, Button, IconButton, Paper, Stack, Typography, useMediaQuery, useTheme } from "@mui/material";
import { alpha } from "@mui/material/styles";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { visuallyHidden } from "@mui/utils";
import { missedTaskOutline, pastTaskColors } from "../app/priorities";
import ChevronLeftRoundedIcon from "@mui/icons-material/ChevronLeftRounded";
import ChevronRightRoundedIcon from "@mui/icons-material/ChevronRightRounded";

import type { Task } from "../types";
import { calendarTasksForDate } from "../app/taskLogic";
import { formatTaskTime, ymd } from "../app/date";

function resolveMonthSeed(routeDate: string | null) {
  const parsedDate = routeDate ? dayjs(routeDate) : dayjs();
  return parsedDate.isValid() ? parsedDate.startOf("month") : dayjs().startOf("month");
}

// INPUT: task collection
// OUTPUT: month calendar page
// EFFECT: Builds the month overview feature from planner tasks and retained completion-aware filtering
export function MonthPage(props: { tasks: Task[] }) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down("sm"));
  const routeDate = searchParams.get("date");
  const [currentMonth, setCurrentMonth] = useState(() => resolveMonthSeed(routeDate));
  const monthTouchStartXRef = useRef<number | null>(null);
  const monthTouchStartYRef = useRef<number | null>(null);
  const monthTouchCurrentXRef = useRef<number | null>(null);
  const monthTouchCurrentYRef = useRef<number | null>(null);

  useEffect(() => {
    if (routeDate) setCurrentMonth(resolveMonthSeed(routeDate));
  }, [routeDate]);

  const currentLanguage = i18n.resolvedLanguage?.startsWith("zh") ? "zh" : "en";
  const monthLabel = new Intl.DateTimeFormat(currentLanguage, {
    month: "long",
    year: "numeric",
  }).format(currentMonth.toDate());

  const calendarDays = useMemo(() => {
    const start = currentMonth.startOf("month").startOf("week");
    const end = currentMonth.endOf("month").endOf("week");
    const days = [];
    let day = start;
    while (day.isBefore(end)) {
      days.push(day);
      day = day.add(1, "day");
    }
    return days;
  }, [currentMonth]);

  const today = ymd(dayjs());
  const weekDays = [
    t("month.weekdays.sun"),
    t("month.weekdays.mon"),
    t("month.weekdays.tue"),
    t("month.weekdays.wed"),
    t("month.weekdays.thu"),
    t("month.weekdays.fri"),
    t("month.weekdays.sat"),
  ];

  // INPUT: task emergency state
  // OUTPUT: month task-chip colors
  // EFFECT: Keeps Month task previews visually grouped by shared urgency styling
  function taskChipColor(emergency: number | undefined) {
    switch (emergency) {
      case 1:
        return { bg: alpha("#ef4444", 0.95), color: "#fff" };
      case 2:
        return { bg: alpha("#f97316", 0.95), color: "#fff" };
      case 3:
        return { bg: alpha("#f59e0b", 0.95), color: "#fff" };
      case 4:
        return { bg: alpha("#10b981", 0.95), color: "#fff" };
      default:
        return { bg: alpha("#0ea5e9", 0.95), color: "#fff" };
    }
  }

  // INPUT: swipe gesture coordinates on the month task grid
  // OUTPUT: previous or next month selection
  // EFFECT: Lets the reduced month grid keep direct swipe navigation without restoring extra controls
  function handleMonthGridSwipeEnd() {
    const startX = monthTouchStartXRef.current;
    const startY = monthTouchStartYRef.current;
    const currentX = monthTouchCurrentXRef.current;
    const currentY = monthTouchCurrentYRef.current;
    monthTouchStartXRef.current = null;
    monthTouchStartYRef.current = null;
    monthTouchCurrentXRef.current = null;
    monthTouchCurrentYRef.current = null;
    if (startX === null || startY === null || currentX === null || currentY === null) return;
    const deltaX = currentX - startX;
    const deltaY = currentY - startY;
    if (Math.abs(deltaY) < 42 || Math.abs(deltaY) <= Math.abs(deltaX)) return;
    if (deltaY < 0) {
      setCurrentMonth((current) => current.add(1, "month"));
      return;
    }
    setCurrentMonth((current) => current.subtract(1, "month"));
  }

  return (
    <Box
      sx={{
        width: "100%",
        maxWidth: "lg",
        minHeight: "100dvh",
        mx: "auto",
        px: { xs: 0, sm: 2, md: 3 },
        pt: { xs: 0.75, sm: 2, md: 3 },
        pb: { xs: "calc(64px + env(safe-area-inset-bottom))", md: 3 },
        overflowX: "hidden",
      }}
    >
      <Paper
        elevation={0}
        sx={{
          mb: 2,
          p: { xs: 2, sm: 2 },
          borderRadius: { xs: 0, sm: 2 },
          border: "1px solid",
          borderColor: "divider",
          background: "#ffffff",
        }}
      >
        <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1}>
          <Stack direction="row" alignItems="center" spacing={1}>
            {!isMobile ? (
              <IconButton
                aria-label="Previous month"
                size="small"
                onClick={() => setCurrentMonth((m) => m.subtract(1, "month"))}
                sx={{ bgcolor: "rgba(255,255,255,0.8)", border: "1px solid", borderColor: "divider" }}
              >
                <ChevronLeftRoundedIcon />
              </IconButton>
            ) : null}
            <Typography
              variant="subtitle1"
              sx={{
                fontSize: { xs: "0.95rem", sm: "1.1rem" },
                fontWeight: 800,
                minWidth: { xs: 110, sm: 160 },
                textAlign: "center",
              }}
            >
              {monthLabel}
            </Typography>
            {!isMobile ? (
              <IconButton
                aria-label="Next month"
                size="small"
                onClick={() => setCurrentMonth((m) => m.add(1, "month"))}
                sx={{ bgcolor: "rgba(255,255,255,0.8)", border: "1px solid", borderColor: "divider" }}
              >
                <ChevronRightRoundedIcon />
              </IconButton>
            ) : null}
          </Stack>
          <Button
            variant="outlined"
            onClick={() => setCurrentMonth(dayjs().startOf("month"))}
            sx={{
              borderRadius: 999,
              whiteSpace: "nowrap",
              px: { xs: 1.5, sm: 2 },
              py: 0.5,
              fontSize: { xs: "0.75rem", sm: "0.85rem" },
            }}
          >
            {t("month.jumpToCurrentMonth")}
          </Button>
        </Stack>
      </Paper>

      <Paper
        elevation={0}
        sx={{
          p: { xs: 1, sm: 1.25 },
          borderRadius: { xs: 0, sm: 2 },
          border: "1px solid",
          borderColor: "divider",
          bgcolor: "#ffffff",
          boxShadow: "0 2px 8px rgba(15,23,42,0.08)",
        }}
      >
        <Box
          data-testid="month-grid-surface"
          onTouchStart={(event) => {
            monthTouchStartXRef.current = event.touches[0]?.clientX ?? null;
            monthTouchStartYRef.current = event.touches[0]?.clientY ?? null;
            monthTouchCurrentXRef.current = event.touches[0]?.clientX ?? null;
            monthTouchCurrentYRef.current = event.touches[0]?.clientY ?? null;
          }}
          onTouchMove={(event) => {
            const nextX = event.touches[0]?.clientX ?? null;
            const nextY = event.touches[0]?.clientY ?? null;
            monthTouchCurrentXRef.current = nextX;
            monthTouchCurrentYRef.current = nextY;
            const startX = monthTouchStartXRef.current;
            const startY = monthTouchStartYRef.current;
            if (startX === null || startY === null || nextX === null || nextY === null) return;
            const deltaX = nextX - startX;
            const deltaY = nextY - startY;
            if (isMobile && Math.abs(deltaY) > Math.abs(deltaX) && Math.abs(deltaY) > 10) {
              event.preventDefault();
            }
          }}
          onTouchEnd={() => {
            if (isMobile) handleMonthGridSwipeEnd();
          }}
          sx={{
            display: "grid",
            gridTemplateColumns: "repeat(7, minmax(0, 1fr))",
            gap: { xs: 0.45, sm: 0.85 },
            minWidth: 0,
            touchAction: isMobile ? "none" : "auto",
            overscrollBehaviorY: isMobile ? "contain" : "auto",
          }}
        >
          {weekDays.map((wd, idx) => {
            const isWeekend = idx === 0 || idx === 6;
            return (
              <Typography
                key={wd}
                align="center"
                sx={{
                  mb: 0.15,
                  py: { xs: 0.55, sm: 0.8 },
                  fontSize: { xs: "0.62rem", sm: "0.78rem" },
                  fontWeight: 800,
                  textTransform: "uppercase",
                  letterSpacing: 1,
                  borderRadius: 2,
                  color: isWeekend ? "primary.main" : "text.secondary",
                  bgcolor: isWeekend ? alpha("#4f46e5", 0.06) : alpha("#0f172a", 0.03),
                }}
              >
                {wd}
              </Typography>
            );
          })}

          {calendarDays.map((d) => {
            const dateStr = ymd(d);
            const isCurrentMonth = d.month() === currentMonth.month();
            const isToday = dateStr === today;
            const isWeekend = d.day() === 0 || d.day() === 6;
            const dayTasks = calendarTasksForDate(props.tasks, dateStr, today);
            if (dateStr < today) {
              const order = { missed: 0, open: 1, done: 2, scheduled: 3, old: 4 };
              dayTasks.sort((a, b) => order[a.look] - order[b.look]);
            }

            return (
              <Paper
                key={dateStr}
                variant="outlined"
                aria-label={dateStr}
                aria-describedby={"tasks-" + dateStr}
                role="button"
                tabIndex={0}
                sx={{
                  minHeight: { xs: 78, sm: 120 },
                  p: { xs: 0.5, sm: 1 },
                  borderRadius: { xs: 2, sm: 3 },
                  bgcolor: isToday
                    ? alpha("#4f46e5", 0.08)
                    : isWeekend
                      ? alpha("#0ea5e9", 0.03)
                      : "background.paper",
                  cursor: "pointer",
                  transition: "transform 0.18s, background-color 0.18s, box-shadow 0.18s",
                  borderColor: isToday ? alpha("#4f46e5", 0.4) : "rgba(15, 23, 42, 0.08)",
                  borderWidth: isToday ? 2 : 1,
                  boxShadow: isToday ? "0 2px 8px rgba(15,23,42,0.08)" : "none",
                  "&:hover": {
                    bgcolor: alpha("#4f46e5", 0.06),
                    transform: "translateY(-1px)",
                    boxShadow: "0 2px 8px rgba(15,23,42,0.08)",
                  },
                }}
                onClick={() => navigate(`/day?date=${dateStr}`)}
              >
                <Box sx={{ display: "flex", justifyContent: "flex-end", opacity: isCurrentMonth ? 1 : 0.4 }}>
                  <Typography
                    variant="body2"
                    fontWeight={isToday ? 800 : 600}
                    color={isToday ? "primary.main" : isWeekend ? "secondary.main" : "text.primary"}
                    align="right"
                    sx={{ fontSize: { xs: "0.75rem", sm: "0.95rem" } }}
                  >
                    {d.date()}
                  </Typography>
                </Box>

                <Stack id={"tasks-" + dateStr} spacing={0.35} sx={{ mt: { xs: 0.4, sm: 0.7 } }}>
                  {dayTasks.slice(0, 3).map((task, idx) => {
                    const muted = task.look !== "open" && task.look !== "missed";
                    const { bg, color } = muted ? { bg: pastTaskColors.bg, color: pastTaskColors.text } : taskChipColor(task.emergency);
                    return (
                      <Typography
                        key={task.originalDay ? task.id + "::" + task.originalDay : task.id || idx}
                        variant="caption"
                        sx={{
                          display: "block",
                          whiteSpace: "nowrap",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          bgcolor: bg,
                          ...(task.look === "missed" ? missedTaskOutline : {}),
                          opacity: !isCurrentMonth && task.look === "open" ? 0.4 : 1,
                          color,
                          px: { xs: 0.5, sm: 0.75 },
                          py: 0.2,
                          borderRadius: 1.2,
                          fontSize: { xs: "0.55rem", sm: "0.72rem" },
                          fontWeight: 700,
                        }}
                      >
                        {task.look === "done" && <span aria-hidden="true">✓ </span>}
                        {(task.look === "done" || task.look === "missed") && <Box component="span" sx={visuallyHidden}>{t("today." + task.look)} </Box>}
                        <NoteMarkup source={task.title} mode="title" />
                        {task.originalDay && task.endDate && task.endDate > dateStr && task.endTime &&
                          <Box component="span" sx={{ display: "block" }}>{formatTaskTime(task.startTime!, currentLanguage)} – {formatTaskTime(task.endTime, currentLanguage)}</Box>}
                      </Typography>
                    );
                  })}

                  {dayTasks.length > 3 && (
                    <Typography
                      variant="caption"
                      color="text.secondary"
                      align="center"
                      sx={{ fontSize: { xs: 9, sm: 11 }, fontWeight: 600 }}
                    >
                      {t("month.moreTasks", { count: dayTasks.length - 3 })}
                    </Typography>
                  )}
                </Stack>
              </Paper>
            );
          })}
        </Box>
      </Paper>
    </Box>
  );
}
