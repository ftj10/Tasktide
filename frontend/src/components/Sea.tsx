import { Box, Typography, useMediaQuery, useTheme } from "@mui/material";
import { useTranslation } from "react-i18next";
import type { planProgress } from "../app/planProgress";

const points = [[20, 100], [90, 40], [160, 78], [235, 18], [305, 62], [370, 30], [400, 96], [330, 112]];
const waves = [
  "M0 30C150 0 260 0 400 26S680 56 820 26 1070 0 1200 24V400H0z",
  "M0 24C140 44 270 44 410 24S690 6 820 34 1060 34 1200 20V400H0z",
  "M0 19C160 -3 280 -3 430 10S700 21 840 16 1080 0 1200 18V400H0z",
];

export function Sea({ title, subtitle, progress, clean }: {
  clean?: boolean;
  title: string;
  subtitle: string;
  progress?: ReturnType<typeof planProgress>;
}) {
  const { done = 0, total = 0, open = 0 } = progress ?? {};
  const { t } = useTranslation();
  const { palette } = useTheme();
  const { picture, sky, skyEnd, sea, add } = palette;
  const desktop = useMediaQuery("(min-width:900px)");
  const night = palette.mode === "dark";
  const complete = !open && done > 0;
  const share = total ? done / total : 0;
  const stars = points.slice(0, total);
  const lit = complete ? stars.length : Math.floor(share * stars.length);
  function wave(index: number, top: number) {
    return <svg aria-hidden="true" viewBox="0 0 1200 400" preserveAspectRatio="none"
      style={{ position: "absolute", left: 0, top, width: "100%", height: 400 }}>
      <path d={waves[index]} fill={sea[index]}/>
    </svg>;
  }
  return <Box component="header" sx={{
    background: `linear-gradient(${sky}, ${skyEnd})`, overflow: "hidden",
    minHeight: clean ? 0 : progress ? { xs: 230, md: 330 } : { xs: 270, md: 330 }, display: "flex", flexDirection: "column",
    ...(!progress && {
      "@media (max-height: 599px)": {
        minHeight: 0, pb: 5,
        "& .sea-detail": { display: "none" },
        "& h1": { fontSize: "1.75rem" },
      },
    }),
    "@keyframes planBob": { from: { transform: "rotate(-4deg)" }, to: { transform: "rotate(4deg)" } },
    "@media (prefers-reduced-motion: no-preference)": {
      "& .plan-boat": { animation: "planBob 2.6s ease-in-out infinite alternate" },
      "& .plan-water": { transition: "transform 1s" },
      "& [data-lit] circle": { transition: "opacity .5s" },
      "& .plan-flag": { transition: "opacity .4s, transform .4s" },
    },
  }}>
    {clean ? desktop && <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "baseline", gap: 2,
      px: "var(--plan-edge)", pt: 1.5, pb: 2, position: "relative", zIndex: 1 }}>
      <Typography component="h1" sx={{ fontSize: "1.75rem", lineHeight: 1.2, fontWeight: 800 }}>{title}</Typography>
      <Typography sx={{ fontWeight: 500 }}>{subtitle}</Typography>
    </Box> : <Box sx={{ px: "var(--plan-edge)", pt: progress ? { xs: "2px", md: 4 } : { xs: 3, md: 4 }, flex: 1 }}>
      <Box sx={{ display: "flex", alignItems: "center", gap: { xs: 1, md: 0 }, position: "relative" }}>
        <Typography component="h1" sx={{ fontSize: { xs: "2.25rem", md: "3.25rem" }, lineHeight: 1.1, fontWeight: 800, overflowWrap: "break-word", minWidth: 0 }}>{title}</Typography>
        <Box aria-hidden className="sea-detail" sx={{ flex: { xs: 1, md: "0 0 40%" }, minWidth: 0, ml: { md: "auto" }, position: "relative", alignSelf: "stretch" }}>
          <Box component="svg" aria-hidden="true" viewBox="0 0 100 100" sx={{ position: "absolute",
            width: progress ? { xs: "min(22%, 40px)", md: night ? 92 : 110 } : { xs: "min(80%, 62px)", md: 100 },
            right: progress ? { xs: night ? "min(75%, 180px)" : "4%", md: "3%" } : "4%", top: 0 }}>
            {night ? <path d="M62 4a48 48 0 1 0 34 62A40 40 0 0 1 62 4z" fill={add.main}/> : <circle cx="50" cy="50" r="50" fill={picture.sun}/>}
          </Box>
          {!progress ? null : night ? <Box component="svg" aria-hidden="true" viewBox="0 0 420 132" sx={{ position: "absolute", right: { xs: 0, md: "46%", lg: "32%" },
            width: { xs: "min(70%, 158px)", md: "54%", lg: "68%" }, height: { xs: 40, md: 124 }, overflow: "visible" }}>
            {[[5, 15], [130, 12], [180, 95], [290, 30], [396, 13]].map(([x, y]) => <circle key={x} cx={x} cy={y} r="3" fill={picture.star}/>)}
            {stars.slice(1, lit).map(([x, y], i) => <line key={x} x1={points[i][0]} y1={points[i][1]} x2={x} y2={y} stroke={add.main} strokeWidth="2"/>)}
            {stars.map(([x, y], i) => <g key={x} data-lit={i < lit} fill={add.main}>
              <circle cx={x} cy={y} r="17" opacity={i < lit ? 0.3 : 0}/>
              <circle cx={x} cy={y} r="8" fill="none" stroke={add.main} strokeWidth="2"/>
              <circle cx={x} cy={y} r="8" opacity={i < lit ? 1 : 0}/>
            </g>)}
          </Box> : <Box component="svg" aria-hidden="true" width="120" height="26" sx={{ display: { xs: "none", lg: "block" }, position: "absolute", right: "48%", top: 20 }}>
            <rect width="120" height="26" rx="13" fill={picture.cloud}/>
          </Box>}
        </Box>
      </Box>
      <Typography className="sea-detail" sx={{ mt: "4px", lineHeight: 1.25, fontWeight: 500,
        maxWidth: progress ? { md: "60%" } : "min(68%, 16rem)" }}>{subtitle}</Typography>
    </Box>}
    <Box className="sea-detail" sx={{ position: "relative", bgcolor: sea[2],
      mt: clean ? { xs: "52px", md: "34px" } : { xs: "100px", md: "152px" },
      pb: clean ? { xs: "42px", md: "44px" } : { xs: "46px", md: "48px" } }}>
      <Box aria-hidden className="plan-water" style={progress ? { transform: `translateY(calc(-1 * var(--rise) * ${share}))` } : undefined}
        sx={{ position: "absolute", insetInline: 0, top: clean ? { xs: -14, md: -24 } : -24,
          "--rise": clean ? { xs: "10px", md: "24px" } : { xs: "24px", md: "50px" } }}>
        {wave(0, clean && !desktop ? -32 : -40)}
        <Box component="svg" aria-hidden="true" className="plan-boat" viewBox="0 0 92 92" sx={{ position: "absolute", overflow: "visible",
          width: clean ? { xs: 44, md: 54 } : { xs: 60, md: 86 }, right: { xs: "14%", md: "20%" },
          top: clean ? { xs: -20, md: -34 } : { xs: -38, md: -58 }, transformOrigin: "50% 80%" }}>
          <path d="M44 8v52H14z" fill={picture.sail}/><path d="M50 18v42h26z" fill={picture.smallSail}/>
          <path d="M8 64h76l-12 18H22z" fill={picture.hull}/><path d="M8 64h76l-4 6H12z" fill={picture.rail}/>
          {night && <g className="plan-lamp" fill={add.main}><circle cx="47" cy="7" r="13" opacity=".3"/><circle cx="47" cy="7" r="4.5"/></g>}
          {progress && <path className="plan-flag" style={complete ? undefined : { opacity: 0, transform: "translateY(14px)" }} d="M47 -12v20M48 -12l22 7-22 7z" fill={add.main} stroke={add.main} strokeWidth="2"/>}
        </Box>
        {wave(1, -24)}
        {wave(2, 4)}
      </Box>
      {progress && <Typography sx={{ position: "relative", px: "var(--plan-edge)", minHeight: "1.2em", fontSize: { xs: "1.25rem", md: "1.625rem" },
        lineHeight: 1.2, fontWeight: 700, color: "seaText" }}>
        {total > 0 && (complete ? t("plan.allDone") : t("plan.progress", { done, count: total }))}
      </Typography>}
    </Box>
  </Box>;
}
