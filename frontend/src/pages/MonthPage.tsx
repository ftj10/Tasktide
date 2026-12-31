// INPUT: task collection and navigation state
// OUTPUT: month grid page with per-day task previews
// EFFECT: Supports monthly schedule scanning and day-level navigation into the Today feature
import { NoteMarkup } from "../components/NoteMarkup";
import dayjs from "dayjs";
import { useCallback, useEffect, useMemo, useRef } from "react";
import { Box, ButtonBase, Paper, Stack, Typography, useMediaQuery, useTheme } from "@mui/material";
import { alpha } from "@mui/material/styles";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { visuallyHidden } from "@mui/utils";
import { getPriority, getPriorityColors, missedTaskOutline, pastTaskColors } from "../app/priorities";
import { CalendarBar } from "../components/CalendarBar";

import { useDayTasks, type DayTaskProps } from "../components/useDayTasks";
import { calendarTasksForDate } from "../app/taskLogic";
import { formatTaskTime, isYmd, ymd } from "../app/date";

// INPUT: task collection
// OUTPUT: month calendar page
// EFFECT: Builds the month overview feature from planner tasks and retained completion-aware filtering
export function MonthPage(props: DayTaskProps) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down("sm"));
  const routeDate = searchParams.get("date");
  const today = ymd(dayjs());
  const selected = isYmd(routeDate) ? routeDate : today;
  const currentMonth = useMemo(() => dayjs(selected).startOf("month"), [selected]);
  const { list, windows, add, openCount } = useDayTasks(selected, props);
  const choose = useCallback((date: string) => {
    const next = new URLSearchParams(searchParams);
    next.set("date", date);
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);
  useEffect(() => {
    if (isMobile && routeDate !== null && routeDate !== selected) choose(selected);
  }, [isMobile, routeDate, selected, choose]);

  function move(offset: number) {
    const month = currentMonth.add(offset, "month");
    choose(month.isSame(dayjs(), "month") ? today : ymd(month));
  }
  const touch = useRef<{ x: number; y: number; dx: number; dy: number } | null>(null);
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

  const weekDays = [
    t("month.weekdays.sun"),
    t("month.weekdays.mon"),
    t("month.weekdays.tue"),
    t("month.weekdays.wed"),
    t("month.weekdays.thu"),
    t("month.weekdays.fri"),
    t("month.weekdays.sat"),
  ];

  return (
    <Box
      sx={{
        width: "100%",
        maxWidth: "lg",
        minHeight: "100dvh",
        mx: "auto",
        px: { xs: 2, md: 3 },
        pt: { xs: 0.75, sm: 2, md: 3 },
        pb: { xs: "calc(64px + env(safe-area-inset-bottom))", md: 3 },
        overflowX: "hidden",
      }}
    >
      <CalendarBar
        previous={{ label: t("month.previous"), go: () => move(-1) }}
        next={{ label: t("month.next"), go: () => move(1) }}
        current={currentMonth.isSame(dayjs(), "month")} goToday={() => choose(today)}
        add={add} addId="today-add-task-button"
        date={<Typography component="h2" fontWeight={700} sx={{ fontSize: { xs: "0.95rem", sm: "1.1rem" } }}>{monthLabel}</Typography>}
      />

      <Paper
        elevation={0}
        sx={{
          p: { xs: 0, sm: 1.25 },
          mx: { xs: "min(0px, (100vw - 340px) / 2)", sm: 0 },
          border: { xs: 0, sm: "1px solid" },
          borderColor: "divider",
          bgcolor: "background.paper",
          boxShadow: 1,
        }}
      >
        <Box
          data-testid="month-grid-surface"
          onTouchStart={({ touches }) => {
            const point = touches[0];
            touch.current = isMobile && touches.length === 1 ? { x: point.clientX, y: point.clientY, dx: 0, dy: 0 } : null;
          }}
          onTouchMove={({ touches }) => {
            if (!touch.current || !touches[0]) return;
            touch.current.dx = touches[0].clientX - touch.current.x;
            touch.current.dy = touches[0].clientY - touch.current.y;
          }}
          onTouchEnd={() => {
            const swipe = touch.current;
            touch.current = null;
            if (swipe && Math.abs(swipe.dx) >= 42 && Math.abs(swipe.dx) > Math.abs(swipe.dy)) move(swipe.dx < 0 ? 1 : -1);
          }}
          onTouchCancel={() => { touch.current = null; }}
          sx={{
            display: "grid",
            gridTemplateColumns: "repeat(7, minmax(0, 1fr))",
            gap: { xs: 0, sm: 0.85 },
            minWidth: 0,
            touchAction: isMobile ? "pan-y pinch-zoom" : "auto",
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
                  fontSize: { xs: "0.75rem", sm: "0.78rem" },
                  fontWeight: 800,
                  textTransform: { sm: "uppercase" },
                  letterSpacing: { sm: 1 },
                  borderRadius: 2,
                  color: isWeekend && !isMobile ? "primary.main" : "text.secondary",
                  bgcolor: isMobile ? undefined : isWeekend ? "inset" : "background.paper",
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
            if (isMobile) {
              const active = dayTasks.filter(task => task.look === "open" || task.look === "missed");
              const missed = active.filter(task => task.look === "missed").length;
              const done = dayTasks.filter(task => task.look === "done").length;
              const chosen = selected === dateStr;
              return (
                <ButtonBase key={dateStr} aria-current={isToday ? "date" : undefined} aria-pressed={chosen}
                  aria-label={t(dateStr < today ? "month.pastDay" : "month.day", { date: dateStr, open: active.length - missed, missed, done })}
                  onClick={() => choose(dateStr)}
                  sx={{ typography: "body2", flexDirection: "column", minHeight: 50, borderRadius: 1,
                    color: isCurrentMonth ? "text.primary" : "text.secondary", fontWeight: isToday || chosen ? 800 : 500,
                    "&:focus-visible": { outline: "3px solid", outlineColor: "text.primary" } }}>
                  <Box component="span" sx={{ width: "min(2.15em, 100%)", height: "2.15em", borderRadius: "2em", boxSizing: "border-box", display: "grid", placeItems: "center",
                    border: isToday ? "2px solid" : 0, borderColor: "primary.main",
                    ...(chosen && { bgcolor: "primary.main", color: "primary.contrastText" }) }}>{d.date()}</Box>
                  <Box aria-hidden="true" sx={{ height: "1em", lineHeight: 1, display: "flex", alignItems: "center", gap: "3px" }}>
                    {active.slice(0, 3).map((task, index) => (
                      <Box key={index} data-marker={task.look} sx={{ width: 8, height: 8, borderRadius: "50%", boxSizing: "border-box",
                        ...(task.look === "missed" ? { border: "2px solid", borderColor: theme.palette.missedLine }
                          : { bgcolor: getPriority(theme, task.emergency).line }) }} />
                    ))}
                    {!active.length && done > 0 && "✓"}
                    {!active.length && !done && dayTasks.length > 0 &&
                      <Box data-marker="past" sx={{ width: 6, height: 6, borderRadius: "50%", bgcolor: "text.secondary" }} />}
                  </Box>
                </ButtonBase>
              );
            }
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
                  bgcolor: isToday
                    ? "sky"
                    : isWeekend
                      ? alpha(theme.palette.info.main, 0.03)
                      : "background.paper",
                  cursor: "pointer",
                  transition: "transform 0.18s, background-color 0.18s, box-shadow 0.18s",
                  borderColor: isToday ? "primary.main" : "divider",
                  borderWidth: isToday ? 2 : 1,
                  boxShadow: isToday ? 1 : "none",
                  "&:hover": {
                    bgcolor: "inset",
                    transform: "translateY(-1px)",
                    boxShadow: 1,
                  },
                }}
                onClick={() => navigate(`/day?date=${dateStr}`)}
              >
                <Box sx={{ display: "flex", justifyContent: "flex-end" }}>
                  <Typography
                    variant="body2"
                    fontWeight={isToday ? 800 : 600}
                    color={!isCurrentMonth ? "text.secondary" : isToday ? "primary.main" : isWeekend ? "secondary.main" : "text.primary"}
                    align="right"
                    sx={{ fontSize: { xs: "0.75rem", sm: "0.95rem" } }}
                  >
                    {d.date()}
                  </Typography>
                </Box>

                <Stack id={"tasks-" + dateStr} spacing={0.35} sx={{ mt: { xs: 0.4, sm: 0.7 } }}>
                  {dayTasks.slice(0, 3).map((task, idx) => {
                    const muted = task.look !== "open" && task.look !== "missed";
                    const { bg, text } = muted ? pastTaskColors(theme) : getPriorityColors(theme, { emergency: task.emergency });
                    return (
                      <Typography
                        className="calendar-chip"
                        key={task.originalDay ? task.id + "::" + task.originalDay : task.id || idx}
                        variant="caption"
                        sx={{
                          display: "block",
                          whiteSpace: "nowrap",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          bgcolor: !isCurrentMonth && task.look === "open" ? getPriority(theme, task.emergency).neighbor : bg,
                          ...(task.look === "missed" ? missedTaskOutline(theme) : {}),
                          color: text,
                          px: { xs: 0.5, sm: 0.75 },
                          py: 0.2,
                          borderRadius: 1.2,
                          fontSize: "0.75rem",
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
                      sx={{ fontSize: "0.75rem", fontWeight: 600 }}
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
      {isMobile && <Box sx={{ bgcolor: "inset", mx: -2, mt: 1, px: 2, pb: 2, borderRadius: "24px 24px 0 0" }}>
        <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={1}>
        <Typography component="h2" fontWeight={700}><Box component={Link} to={"/day?date=" + selected}
          sx={{ display: "inline-flex", alignItems: "center", minHeight: 44, color: "primary.main" }}>{selected === today && t("nav.today") + " · "}{new Intl.DateTimeFormat(currentLanguage, {
            weekday: "long", month: "short", day: "numeric",
          }).format(dayjs(selected).toDate())}</Box></Typography>
        <Typography variant="body2" color="text.secondary">
          {t("month.openCount", { count: openCount })}
        </Typography>
        </Stack>
        {list}
      </Box>}
      {windows}
    </Box>
  );
}
