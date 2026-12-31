// INPUT: route-visible target selectors, onboarding step content, and force-advance signal
// OUTPUT: one-time contextual coach mark overlay with mobile-responsive positioning
// EFFECT: Guides first-time users through app basics, supports forced navigation steps, and stores completion per browser
import { windowRadius } from "../app/theme";
import { Box, Button, Paper, Stack, Typography } from "@mui/material";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import type { OnboardingTooltipStep } from "../app/helpCenter";

export function OnboardingTooltip(props: {
  steps: OnboardingTooltipStep[];
  storageKey: string;
  onComplete?: () => void;
  forceAdvanceSignal?: string | null;
  completeOnLastStep?: boolean;
}) {
  const { t } = useTranslation();
  const [enabled, setEnabled] = useState(false);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [targetRect, setTargetRect] = useState<DOMRect | null>(null);
  const [height, setHeight] = useState(148);
  const box = useRef<HTMLDivElement>(null);

  const { onComplete } = props;
  useEffect(() => {
    const done = localStorage.getItem(props.storageKey) === "done";
    setEnabled(!done);
    if (done) onComplete?.();
  }, [props.storageKey, onComplete]);

  useEffect(() => {
    if (!enabled) return;
    const step = props.steps[currentIndex];
    if (!step) return;

    function findTarget(): HTMLElement | null {
      const candidates = step.targets
        .map((s) => document.querySelector<HTMLElement>(s))
        .filter((n): n is HTMLElement => n !== null);
      return (
        candidates.find((n) => {
          const r = n.getBoundingClientRect();
          return r.width > 0 && r.height > 0;
        }) ??
        candidates[0] ??
        null
      );
    }

    function syncRect() {
      const target = findTarget();
      setTargetRect(target?.getBoundingClientRect() ?? null);
    }

    let rafId: number;
    let timeoutId: ReturnType<typeof setTimeout>;
    let retries = 0;

    function tryScrollAndSync() {
      const target = findTarget();
      if (target) {
        if (typeof target.scrollIntoView === "function") {
          target.scrollIntoView({ behavior: "smooth", block: "center", inline: "center" });
        }
        timeoutId = setTimeout(syncRect, 350);
        return;
      }
      retries++;
      if (retries < 30) {
        rafId = requestAnimationFrame(tryScrollAndSync);
      } else {
        timeoutId = setTimeout(tryScrollAndSync, 250);
      }
    }

    syncRect();
    rafId = requestAnimationFrame(tryScrollAndSync);

    window.addEventListener("resize", syncRect);
    window.addEventListener("scroll", syncRect, true);

    return () => {
      cancelAnimationFrame(rafId);
      clearTimeout(timeoutId);
      window.removeEventListener("resize", syncRect);
      window.removeEventListener("scroll", syncRect, true);
    };
  }, [currentIndex, enabled, props.steps]);

  useEffect(() => {
    if (!enabled) return;
    const step = props.steps[currentIndex];
    const nextIndex = currentIndex + 1;
    const completeFromNavigation = props.completeOnLastStep && nextIndex === props.steps.length;
    const completedAction = props.forceAdvanceSignal && step?.forceAction && step.expectedAction === props.forceAdvanceSignal;
    if (!completeFromNavigation && !completedAction) return;
    if (nextIndex >= props.steps.length) {
      localStorage.setItem(props.storageKey, "done");
      setEnabled(false);
      onComplete?.();
    } else {
      setCurrentIndex(nextIndex);
    }
  }, [props.completeOnLastStep, props.forceAdvanceSignal, enabled, currentIndex, props.steps, props.storageKey, onComplete]);

  function completeOnboarding() {
    localStorage.setItem(props.storageKey, "done");
    setEnabled(false);
    onComplete?.();
  }

  function advance() {
    const nextIndex = currentIndex + 1;
    if (nextIndex >= props.steps.length) {
      completeOnboarding();
    } else {
      setCurrentIndex(nextIndex);
    }
  }

  useLayoutEffect(() => {
    if (box.current) setHeight(box.current.offsetHeight);
  }, [currentIndex, targetRect, enabled]);

  if (!enabled || !props.steps[currentIndex] || !targetRect) {
    return null;
  }

  const step = props.steps[currentIndex];
  const isLastStep = currentIndex === props.steps.length - 1;
  const isForceAction = step.forceAction === true;

  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const PADDING = 12;
  const tooltipWidth = Math.min(320, vw - PADDING * 2);

  const spaceBelow = vh - targetRect.bottom;
  const spaceAbove = targetRect.top;
  let tooltipTop: number;
  if (spaceBelow >= height + 16 + PADDING) {
    tooltipTop = targetRect.bottom + 16;
  } else if (spaceAbove >= height + 16 + PADDING) {
    tooltipTop = targetRect.top - height - 16;
  } else {
    tooltipTop = Math.max(PADDING, Math.min(targetRect.bottom + 16, vh - height - PADDING));
  }

  const ringTop = Math.max(targetRect.top - 8, 4);
  const ringLeft = Math.max(targetRect.left - 8, 4);
  const targetCenterX = targetRect.left + targetRect.width / 2;
  let tooltipLeft = targetCenterX - tooltipWidth / 2;
  tooltipLeft = Math.max(PADDING, Math.min(tooltipLeft, vw - tooltipWidth - PADDING));

  return (
    <>
      <Box
        sx={{
          position: "fixed",
          inset: 0,
          bgcolor: (theme) => theme.palette.backdrop,
          zIndex: 2100,
          pointerEvents: "none",
        }}
      />
      <Box
        sx={{
          position: "fixed",
          top: ringTop,
          left: ringLeft,
          width: Math.min(targetRect.right + 8, vw - 4) - ringLeft,
          height: Math.min(targetRect.bottom + 8, vh - 4) - ringTop,
          borderRadius: 3,
          boxShadow: (theme) => `0 0 0 3px ${theme.palette.primary.main}`,
          zIndex: 2101,
          pointerEvents: "none",
        }}
      />
      <Paper
        ref={box}
        elevation={8}
        role="dialog"
        aria-label={t("onboarding.title")}
        sx={{
          position: "fixed",
          top: tooltipTop,
          left: tooltipLeft,
          width: tooltipWidth,
          p: 2,
          borderRadius: windowRadius,
          zIndex: 2102,
        }}
      >
        <Stack spacing={1}>
          <Typography variant="overline" sx={{ color: "primary.main", fontWeight: 800, lineHeight: 1.2 }}>
            {t("onboarding.title")}
          </Typography>
          <Typography component="h2" variant="subtitle2" fontWeight={800} sx={{ lineHeight: 1.3 }}>
            {step.title}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {step.text}
          </Typography>
          <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ pt: 0.5 }}>
            <Typography variant="caption" color="text.secondary">
              {currentIndex + 1} / {props.steps.length}
            </Typography>
            <Stack direction="row" spacing={1}>
              {!isForceAction && (
                <Button size="small" onClick={completeOnboarding}>
                  {t("onboarding.skip")}
                </Button>
              )}
              {!isForceAction && (
                <Button
                  size="small"
                  variant="contained"
                  onClick={() => {
                    if (isLastStep) {
                      completeOnboarding();
                      return;
                    }
                    advance();
                  }}
                >
                  {isLastStep ? t("onboarding.done") : t("common.next")}
                </Button>
              )}
            </Stack>
          </Stack>
        </Stack>
      </Paper>
    </>
  );
}
