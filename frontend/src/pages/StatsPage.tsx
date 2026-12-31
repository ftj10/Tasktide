import dayjs from "dayjs";
import { useMemo, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { Box, IconButton, Paper, Stack, Typography } from "@mui/material";
import ChevronLeftRoundedIcon from "@mui/icons-material/ChevronLeftRounded";
import ChevronRightRoundedIcon from "@mui/icons-material/ChevronRightRounded";
import BarChartRoundedIcon from "@mui/icons-material/BarChartRounded";
import LocalFireDepartmentRoundedIcon from "@mui/icons-material/LocalFireDepartmentRounded";
import type { Task } from "../types";
import {
  computeStreakStats,
  periodStatsForWindow,
  productivityStatsSeries,
  weekdayProductivitySeries,
  type DailyProductivityStats,
} from "../app/taskLogic";
import { ymd } from "../app/date";

const CURRENT_WINDOW = 30;
const TREND_MIN_TASKS = 5;

function DailyChart({ series }: { series: DailyProductivityStats[] }) {
  const { t, i18n } = useTranslation();
  const last = series.length - 1;
  const [chosen, setChosen] = useState<string>();
  const [quiet, setQuiet] = useState(false);
  const found = series.findIndex(item => item.dateYmd === chosen);
  const index = found < 0 ? last : found;
  const day = series[index];
  const max = Math.max(1, ...series.map(item => item.totalCount));
  const formatter = new Intl.DateTimeFormat(i18n.resolvedLanguage, { month: "short", day: "numeric" });
  const date = (i: number) => formatter.format(dayjs(series[i].dateYmd).toDate());
  const description = t("stats.selectedDay", {
    date: date(index), done: day.completedCount, left: day.totalCount - day.completedCount,
  });
  function select(i: number, fromChart = false) {
    setChosen(i < last ? series[Math.max(0, i)].dateYmd : undefined);
    setQuiet(fromChart);
  }

  return <>
    <Stack direction="row" alignItems="center" sx={{ my: 1 }}>
      <IconButton aria-label={t("stats.previousDay")} disabled={!index} onClick={() => select(index - 1)}>
        <ChevronLeftRoundedIcon />
      </IconButton>
      <Typography role="status" aria-live={quiet ? "off" : "polite"} variant="body2" textAlign="center" sx={{ flex: 1 }}>
        {description}
      </Typography>
      <IconButton aria-label={t("stats.nextDay")} disabled={index === last} onClick={() => select(index + 1)}>
        <ChevronRightRoundedIcon />
      </IconButton>
    </Stack>
    <Box role="slider" tabIndex={0} aria-label={t("stats.trendTitle")} aria-valuemin={1}
      aria-valuemax={series.length} aria-valuenow={index + 1} aria-valuetext={description}
      onKeyDown={event => {
        switch (event.key) {
          case "Home": select(0, true); break;
          case "End": select(last, true); break;
          case "ArrowLeft": case "ArrowDown": select(index - 1, true); break;
          case "ArrowRight": case "ArrowUp": select(index + 1, true); break;
          default: return;
        }
        event.preventDefault();
      }}
      onClick={event => {
        const { left, width } = event.currentTarget.getBoundingClientRect();
        if (width) select(Math.floor((event.clientX - left) * series.length / width), true);
      }}
      sx={{ height: 120, display: "flex", alignItems: "end", cursor: "pointer", py: "4px" }}>
      {series.map((item, i) => (
        <Box key={item.dateYmd} aria-current={i === index}
          sx={{ flex: 1, mx: "1px", display: "flex", flexDirection: "column", overflow: "hidden",
            height: item.totalCount ? Math.max(8, item.totalCount / max * 112) : 4,
            bgcolor: "inset", borderRadius: "4px 4px 0 0",
            outline: i === index ? "2px solid currentColor" : undefined }}>
          {item.totalCount > item.completedCount && <Box sx={{ flex: item.totalCount - item.completedCount, bgcolor: "trendRemaining" }} />}
          {item.completedCount > 0 && <Box sx={{ flex: item.completedCount, bgcolor: "success.main" }} />}
        </Box>
      ))}
    </Box>
    <Stack direction="row" justifyContent="space-between" sx={{ mb: 1 }}>
      {[0, 10, 20, last].map(i => <Typography key={i} variant="caption" color="text.secondary">
        {i === last ? t("stats.today") : date(i)}
      </Typography>)}
    </Stack>
    <Stack direction="row" alignItems="center" flexWrap="wrap" gap={0.75}>
      <Box sx={{ width: 12, height: 12, bgcolor: "success.main", borderRadius: "3px" }} />
      <Typography variant="caption" sx={{ mr: 1 }}>{t("stats.legendCompleted")}</Typography>
      <Box sx={{ width: 12, height: 12, bgcolor: "trendRemaining", borderRadius: "3px" }} />
      <Typography variant="caption">{t("stats.legendRemaining")}</Typography>
    </Stack>
  </>;
}

function watchDay(refresh: () => void) {
  const timer = window.setInterval(refresh, 60000);
  window.addEventListener("focus", refresh);
  document.addEventListener("visibilitychange", refresh);
  return () => {
    window.clearInterval(timer);
    window.removeEventListener("focus", refresh);
    document.removeEventListener("visibilitychange", refresh);
  };
}

export function StatsPage({ tasks }: { tasks: Task[] }) {
  const { t } = useTranslation();
  const today = useSyncExternalStore(watchDay, () => ymd(dayjs()));
  const stats = useMemo(() => periodStatsForWindow(tasks, today, CURRENT_WINDOW), [tasks, today]);
  const series = useMemo(() => productivityStatsSeries(tasks, today, CURRENT_WINDOW), [tasks, today]);
  const weekdays = useMemo(() => weekdayProductivitySeries(tasks, today, CURRENT_WINDOW), [tasks, today]);
  const { currentStreak, longestStreak } = useMemo(() => computeStreakStats(tasks, today), [tasks, today]);
  const best = weekdays.filter(d => d.completedCount > 0).sort((a, b) => b.completionRate - a.completionRate)[0];

  return (
    <Stack spacing={1.5} sx={{ width: "100%", maxWidth: "lg", mx: "auto", px: { xs: 2, md: 3 },
      pt: { xs: 2, md: 3 }, pb: { xs: "calc(80px + env(safe-area-inset-bottom))", md: 3 }, overflowWrap: "anywhere" }}>
      <Paper elevation={0} sx={{ display: "flex", alignItems: "center", gap: 1.5, p: 2, bgcolor: "inset" }}>
        <LocalFireDepartmentRoundedIcon sx={{ fontSize: 40, color: "urgency.1.line" }} />
        <Box>
          {longestStreak === 0 ? <Typography variant="body2">{t("stats.streak.none")}</Typography> : <>
            <Typography component="h2" variant="h5" fontWeight={800}>{t("stats.streak.run", { count: currentStreak })}</Typography>
            <Typography variant="body2" color="text.secondary">
              {currentStreak === longestStreak ? t("stats.streak.record") : t("stats.streak.best", { count: longestStreak })}
            </Typography>
          </>}
        </Box>
      </Paper>
      {stats.totalCount < TREND_MIN_TASKS ? (
        <Paper variant="outlined" sx={{ textAlign: "center", py: 8, px: 2, color: "text.secondary" }}>
          <BarChartRoundedIcon sx={{ fontSize: 48, color: "text.disabled" }} />
          <Typography component="h2" variant="h6" fontWeight={600}>{t("stats.emptyTitle")}</Typography>
          <Typography variant="body2" sx={{ maxWidth: 340, mx: "auto" }}>{t("stats.emptySubtitle")}</Typography>
        </Paper>
      ) : <>
        <Stack direction="row" flexWrap="wrap" gap={1}>
          {[
            [t("stats.done"), stats.completedCount],
            [t("stats.share"), stats.completionRate + "%"],
            [t("stats.overdue"), stats.overdueCount],
          ].map(([label, value]) => (
            <Paper key={label} variant="outlined" sx={{ flex: "1 1 5.5rem", minWidth: "min(100%, 5.5rem)", p: 1.25 }}>
              <Typography component="div" variant="h5" fontWeight={800}>{value}</Typography>
              <Typography variant="body2" color="text.secondary">{label}</Typography>
            </Paper>
          ))}
        </Stack>
        <Paper variant="outlined" sx={{ p: 2 }}>
          <Typography component="h2" variant="subtitle1" fontWeight={800}>{t("stats.trendTitle")}</Typography>
          <DailyChart series={series} />
          {best && <Typography sx={{ mt: 1.5, p: 1.5, bgcolor: "inset", borderRadius: 1 }}>
            {t("stats.insightMostProductiveDay", { day: t("stats.weekdays." + best.weekday) })}
          </Typography>}
        </Paper>
      </>}
      <Typography variant="caption" color="text.secondary">{t("stats.tickHint")}</Typography>
    </Stack>
  );
}
