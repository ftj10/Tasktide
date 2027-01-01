import { useCallback, useContext, useEffect, useId, useRef, useState } from "react";
import { Box, Button, Dialog, DialogContent, Stack, Typography, useMediaQuery, useTheme } from "@mui/material";
import { useTranslation } from "react-i18next";
import { PLAN_VIEW_KEY, readPlanView, type PlanView } from "../app/look";
import { LookContext } from "../app/lookContext";
import { NotificationSettingsContext, notifyLabel } from "../app/notifyBefore";
import { NO_NOTIFICATION } from "../app/startNotices";
import { AppearanceChoices, LanguageSwitch } from "./AppearanceCard";
import { DeviceSwitch } from "./NotificationsCard";
import { useDeviceNotifications } from "./useDeviceNotifications";
import { useOnline } from "./useOnline";

function PlanPicture({ clean }: { clean: boolean }) {
  const { mode, sky, sea, picture, field, add, text, background, primary } = useTheme().palette;
  const water = clean ? 22 : 48;
  const skyObject = clean ? 10 : 18;
  return <Box component="svg" width="100%" viewBox="0 0 160 140" aria-hidden="true" sx={{ borderRadius: "10px 10px 0 0" }}>
    <rect width="160" height="140" fill={background.paper} />
    <rect width="160" height={water + 26.5} fill={sky} />
    <svg x={133 - skyObject / 2} y={clean ? 3 : 7} width={skyObject} height={skyObject} viewBox="0 0 100 100">
      {mode === "dark" ? <path d="M62 4a48 48 0 1 0 34 62A40 40 0 0 1 62 4z" fill={add.main} />
        : <circle cx="50" cy="50" r="50" fill={picture.sun} />}
    </svg>
    <g transform={`translate(0 ${water})`}>
      <path d="M0 -7C31 -22 56 -19 81 -10S133 -4 160 -9V26.5H0Z" fill={sea[1]} />
      <path d="M0 3C27 -7 55 -8 82 3S130 8 160 2V26.5H0Z" fill={sea[2]} />
      <path d="M31 0L41 -16V0Z" fill={picture.sail} />
      <path d="M43 0V-12L51 0Z" fill={picture.smallSail} />
      <path d="M28 1H54L49 6H33Z" fill={picture.hull} />
      <rect x="9" y="17" width="142" height="19" rx="9" fill={field} stroke={text.secondary} />
      <circle cx="141" cy="26.5" r="8" fill={add.main} />
      <path d="M137 26.5h8m-4 -4v8" stroke={add.contrastText} strokeWidth="2" />
      {!clean && <>
        {[9, 46, 83, 120].map(x => <rect key={x} x={x} y="41" width="31" height="10" rx="5" fill={primary.main} opacity=".65" />)}
        <rect x="9" y="57" width="48" height="5" rx="2" fill={text.primary} />
      </>}
    </g>
    {Array.from({ length: clean ? 5 : 2 }, (_, i) => <g key={i} transform={`translate(10 ${clean ? 63 + 16 * i : 116 + 14 * i})`}>
      <circle cx="4" cy="4" r="4" fill="none" stroke={text.secondary} />
      <rect x="15" y="2" width={i % 2 ? 82 : 109} height="4" rx="2" fill={text.secondary} />
    </g>)}
  </Box>;
}

const option = (selected: boolean) => ({
  position: "relative", cursor: "pointer", border: 2, borderColor: "divider", borderRadius: 1,
  p: 1, minHeight: 44, minWidth: 0, display: "flex", alignItems: "center", gap: 1,
  ...(selected && { borderColor: "primary.main", bgcolor: "inset" }),
  "&:has(:focus-visible)": { outline: "2px solid", outlineColor: "primary.main", outlineOffset: 2 },
  "&:has(:disabled)": { cursor: "default", color: "text.secondary" },
  "& input": { position: "absolute", inset: 0, width: "100%", height: "100%", m: 0, opacity: 0, cursor: "inherit" },
});

function PlanChoices({ selected, choose }: { selected: PlanView; choose: (view: PlanView) => void }) {
  const { t } = useTranslation();
  const name = useId();
  return <Box role="radiogroup" aria-label={t("plan.title")} sx={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 1.5 }}>
    {(["clean", "full"] as const).map(view => <Box component="label" key={view}
      sx={{ ...option(selected === view), flexDirection: "column", alignItems: "stretch" }}>
      <input type="radio" name={name} value={view} checked={selected === view} aria-label={t("settings.plan." + view)}
        aria-describedby={name + view} onChange={() => choose(view)} onClick={() => { if (selected === view) choose(view); }} />
      <PlanPicture clean={view === "clean"} />
      <Stack direction="row" gap={1} alignItems="center">
        <Box sx={{ width: 16, height: 16, flexShrink: 0, borderRadius: "50%", border: 2,
          borderColor: "primary.main", bgcolor: selected === view ? "primary.main" : "transparent" }} />
        <Typography component="span" fontWeight={700}>{t("settings.plan." + view)}</Typography>
      </Stack>
      <Typography component="span" id={name + view} variant="body2" color="text.secondary">{t("settings.plan." + view + "Detail")}</Typography>
    </Box>)}
  </Box>;
}

type DeviceProps = { device: ReturnType<typeof useDeviceNotifications>; install?: () => void };

function NotificationChoices({ device, install, openingLead }: DeviceProps & { openingLead?: number }) {
  const { t } = useTranslation();
  const online = useOnline();
  const { notifyBefore, save, failed } = useContext(NotificationSettingsContext);
  const [showSteps, setShowSteps] = useState(false);
  const name = useId();
  const ios = /iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const installed = (navigator as Navigator & { standalone?: boolean }).standalone || window.matchMedia("(display-mode: standalone)").matches;
  const times = new Map([[0, t("notifications.atStart")], [15, t("firstWindow.minutes")],
    [60, t("firstWindow.hour")], [NO_NOTIFICATION, t("firstWindow.never")]]);
  if (openingLead !== undefined && !times.has(openingLead)) times.set(openingLead, notifyLabel(t, openingLead));
  if (!times.has(notifyBefore)) times.set(notifyBefore, notifyLabel(t, notifyBefore));
  return <>
    <Box>
      {!online && <Typography role="status">{t("firstWindow.offline")}</Typography>}
      <DeviceSwitch {...device} disabled={!online} />
      {ios && !installed && <>
        {device.state !== "unsupported" && <Typography>{t("firstWindow.ios")}</Typography>}
        <Button sx={{ px: 0, maxWidth: "100%", justifyContent: "flex-start" }}
          aria-expanded={showSteps} onClick={() => setShowSteps(!showSteps)}>{t("firstWindow.how")}</Button>
        {showSteps && <Typography sx={{ whiteSpace: "pre-line" }}>{t("nav.installFallback.ios")}</Typography>}
      </>}
    </Box>
    <Box>
      <Typography id={name} fontWeight={700} sx={{ mb: 1 }}>{t("firstWindow.before")}</Typography>
      <Box role="radiogroup" aria-labelledby={name} sx={{ display: "flex", flexWrap: "wrap", gap: 1 }}>
        {[...times].map(([minutes, label]) => <Box component="label" key={minutes} sx={{ ...option(notifyBefore === minutes), justifyContent: "center" }}>
          <input type="radio" name={name} value={minutes} checked={notifyBefore === minutes} disabled={!online}
            onChange={() => save?.({ notifyBefore: minutes })} />
          {label}
        </Box>)}
      </Box>
      {failed?.includes("notifyBefore") && <Typography role="status" color="error">{t("notifications.zoneFailed")}</Typography>}
    </Box>
    {install && <Button variant="outlined" onClick={install}>{t("settings.install.action")}</Button>}
  </>;
}

function initialView(empty: boolean, current: PlanView) {
  try {
    if (empty && localStorage.getItem(PLAN_VIEW_KEY) === null) return "clean";
  } catch {
    return current;
  }
  return current;
}

const steps = ["plan", "appearance", "notifications"];
const windowInset = { xs: 1.5, sm: 3 };

function guardClosingPress(bounds: DOMRect) {
  const controller = new AbortController();
  const closedAt = performance.now();
  function block(event: MouseEvent | TouchEvent) {
    if (event.timeStamp - closedAt >= 400 || (event.type === "click" && event.detail === 0)) return;
    const point = "changedTouches" in event ? event.changedTouches[0] : event;
    if (!point || point.clientX < bounds.left || point.clientX > bounds.right ||
      point.clientY < bounds.top || point.clientY > bounds.bottom) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  }
  for (const type of ["pointerdown", "pointerup", "mousedown", "mouseup", "touchstart", "touchend", "click"] as const) {
    window.addEventListener(type, block, { capture: true, passive: false, signal: controller.signal });
  }
  window.setTimeout(() => controller.abort(), 400);
}

export function FirstWindow({ empty, onFinish, owner, savedLead, install }: {
  empty: boolean; onFinish: (start: boolean) => void; owner: string | null; savedLead?: number; install?: () => void;
}) {
  const device = useDeviceNotifications(owner);
  const paper = useRef<HTMLDivElement>(null);
  const { t } = useTranslation();
  const { planView, choosePlanView } = useContext(LookContext);
  const [selected, setSelected] = useState(() => initialView(empty, planView));
  useEffect(() => {
    function syncPlanView({ key }: StorageEvent) {
      if (key === PLAN_VIEW_KEY) setSelected(readPlanView());
    }
    window.addEventListener("storage", syncPlanView);
    return () => window.removeEventListener("storage", syncPlanView);
  }, []);
  const [openingLead, setOpeningLead] = useState(savedLead);
  useEffect(() => {
    if (savedLead !== undefined) setOpeningLead(current => current ?? savedLead);
  }, [savedLead]);
  const [step, setStep] = useState(0);
  const stepChangedAt = useRef(-Infinity);
  const desktop = useMediaQuery("(min-width:900px)");
  const title = useId();
  const focusHeading = useCallback((heading: HTMLElement | null) => {
    if (!heading) return;
    heading.parentElement!.scrollTop = 0;
    heading.focus({ preventScroll: true });
  }, []);
  function changeStep(next: number) {
    stepChangedAt.current = performance.now();
    setStep(next);
  }
  function advance(skip: boolean) {
    if (!skip && performance.now() - stepChangedAt.current < 400) return;
    if (step === 0) choosePlanView(selected);
    if (skip || step === 2) {
      if (paper.current) guardClosingPress(paper.current.getBoundingClientRect());
      onFinish(!skip);
    } else changeStep(step + 1);
  }
  return <Dialog open fullScreen={!desktop} fullWidth maxWidth="sm" aria-labelledby={title}
    onClose={(_, reason) => { if (reason === "escapeKeyDown") advance(true); }}
    sx={{ zIndex: 1800, "@media (prefers-reduced-motion: reduce)": { "& .MuiSwitch-switchBase": { transition: "none" } } }}
    slotProps={{ paper: { ref: paper, sx: { overflowWrap: "anywhere", ...(!desktop && { borderRadius: 0 }) } } }}>
    <Stack direction="row" alignItems="center" justifyContent="space-between" gap={1} flexWrap="wrap"
      sx={{ px: windowInset, py: 1, pt: "max(8px, env(safe-area-inset-top))" }}>
      <LanguageSwitch />
      <Button onClick={() => advance(true)}>{t("firstWindow.skip")}</Button>
    </Stack>
    <DialogContent sx={{ px: windowInset, py: 1 }}>
      <Typography key={step} ref={focusHeading} id={title} component="h2" tabIndex={-1} variant="h5" fontWeight={700} sx={{ outline: 0 }}>
        {t("firstWindow." + steps[step])}
      </Typography>
      <Stack gap={2} sx={{ pt: 1, pb: 2 }}>
        <Typography>{t("firstWindow." + steps[step] + "Detail")}</Typography>
        {step === 0 && <PlanChoices selected={selected} choose={view => { setSelected(view); choosePlanView(view); }} />}
        {step === 1 && <AppearanceChoices />}
        {step === 2 && <>
          <NotificationChoices device={device} install={install} openingLead={openingLead} />
          <Typography variant="body2">{t(desktop ? "firstWindow.desktopHelp" : "firstWindow.phoneHelp")}</Typography>
        </>}
      </Stack>
    </DialogContent>
    <Stack direction="row" gap={1} alignItems="center" flexWrap="wrap" sx={{ px: windowInset, pt: 1.5, pb: "max(12px, env(safe-area-inset-bottom))" }}>
      <Stack direction="row" gap={0.5} role="status" aria-label={t("firstWindow.step", { step: step + 1 })} sx={{ mr: "auto", flexShrink: 0 }}>
        {steps.map((key, i) => <Box key={key} sx={{ width: 8, height: 8, borderRadius: "50%", border: 1,
          borderColor: "primary.main", bgcolor: i === step ? "primary.main" : "transparent" }} />)}
      </Stack>
      {step > 0 && <Button sx={{ px: 1, borderRadius: 6, minWidth: 0, maxWidth: "100%" }} onClick={() => { if (performance.now() - stepChangedAt.current >= 400) changeStep(step - 1); }}>{t("firstWindow.back")}</Button>}
      <Button variant="contained" sx={{ px: 3, borderRadius: 6, minWidth: 0, maxWidth: "100%" }} onClick={() => advance(false)}>{t(step === 2 ? "firstWindow.start" : "common.next")}</Button>
    </Stack>
  </Dialog>;
}
