import { useCallback, useEffect, useId, useImperativeHandle, useRef, useState, type Ref } from "react";
import { Box, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, Drawer, Stack, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";

import { RELEASE_NOTES, LATEST_RELEASE_ID, getReleaseNotesSeenKey } from "../app/releaseNotes";
import { useAutoOpenWhenIdle } from "./useAutoOpenWhenIdle";

type Props = {
  username: string;
  historyRef?: Ref<{ openHistory: (opener: HTMLElement) => void }>;
  onMissingHistoryOpener?: () => void;
  taskStatus?: "unknown" | "empty" | "has-tasks";
  onVisibilityChange?: (open: boolean) => void;
  suppressAutoOpen?: boolean;
};

type ReleaseSectionKey = "features" | "improvements" | "fixes";

const RELEASE_SECTION_ORDER: ReleaseSectionKey[] = ["features", "improvements", "fixes"];

function classifyReleaseChange(item: string): ReleaseSectionKey {
  if (/^((Added|Expanded)\b|新增)/.test(item)) {
    return "features";
  }

  if (/^((Fixed|Prevented)\b|修复)/.test(item)) {
    return "fixes";
  }

  return "improvements";
}

function groupReleaseChanges(items: string[]) {
  const grouped: Record<ReleaseSectionKey, string[]> = {
    features: [],
    improvements: [],
    fixes: [],
  };

  items.forEach((item) => {
    grouped[classifyReleaseChange(item)].push(item);
  });

  return RELEASE_SECTION_ORDER.map((key) => ({ key, items: grouped[key] })).filter((section) => section.items.length > 0);
}

const seenThisVisit = new Set<string>();

function markSeen(key: string) {
  try {
    localStorage.setItem(key, LATEST_RELEASE_ID);
  } catch {
    seenThisVisit.add(key);
  }
}

export function ReleaseNotesCenter(props: Props) {
  const { t, i18n } = useTranslation();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const { historyRef, onVisibilityChange, suppressAutoOpen, taskStatus = "has-tasks", username } = props;
  const historyTitle = useId();
  const historyOpener = useRef<HTMLElement | null>(null);
  useImperativeHandle(historyRef, () => ({
    openHistory(opener) {
      historyOpener.current = opener;
      opener.focus({ preventScroll: true });
      setDrawerOpen(true);
    },
  }), []);
  const open = dialogOpen || drawerOpen;
  useEffect(() => { onVisibilityChange?.(open); }, [open, onVisibilityChange]);
  useEffect(() => () => onVisibilityChange?.(false), [onVisibilityChange]);
  const currentLanguage = i18n.resolvedLanguage?.startsWith("zh") ? "zh" : "en";
  const latestRelease = RELEASE_NOTES[0];
  const seenKey = getReleaseNotesSeenKey(username);
  const groupedLatestChanges = latestRelease ? groupReleaseChanges(latestRelease.changes[currentLanguage]) : [];
  const sectionLabels: Record<ReleaseSectionKey, string> = {
    features: t("release.sections.features"),
    improvements: t("release.sections.improvements"),
    fixes: t("release.sections.fixes"),
  };

  const unseen = Boolean(username && LATEST_RELEASE_ID && !seenThisVisit.has(seenKey) && localStorage.getItem(seenKey) !== LATEST_RELEASE_ID);
  useEffect(() => {
    if (unseen && taskStatus === "empty" && !dialogOpen) markSeen(seenKey);
  }, [dialogOpen, seenKey, taskStatus, unseen]);
  const openNews = useCallback(() => setDialogOpen(true), []);
  useAutoOpenWhenIdle(unseen && taskStatus === "has-tasks" && !suppressAutoOpen && !open, openNews);

  function handleCloseDialog() {
    if (LATEST_RELEASE_ID) markSeen(seenKey);
    setDialogOpen(false);
  }

  function handleOpenHistory() {
    handleCloseDialog();
    setDrawerOpen(true);
  }

  function restoreHistoryFocus() {
    const opener = historyOpener.current;
    historyOpener.current = null;
    if (!opener || opener.isConnected) return;
    const active = document.activeElement;
    const paper = document.getElementById(historyTitle)?.closest('[role="dialog"]');
    if (active === document.body || paper?.contains(active)) props.onMissingHistoryOpener?.();
  }

  function formatDate(date: string) {
    return new Intl.DateTimeFormat(currentLanguage, {
      year: "numeric",
      month: "short",
      day: "numeric",
    }).format(new Date(`${date}T00:00:00`));
  }

  return (
    <>
      {latestRelease ? (
        <Dialog open={dialogOpen} onClose={handleCloseDialog} fullWidth maxWidth="sm">
          <DialogTitle>{t("release.dialogTitle")}</DialogTitle>
          <DialogContent sx={{ overflowWrap: "anywhere" }}>
            <Stack spacing={2} sx={{ pt: 1 }}>
              <Box>
                <Stack direction="row" gap={1} flexWrap="wrap" alignItems="center" sx={{ mb: 0.5 }}>
                  <Typography component="h3" variant="h6">{latestRelease.title[currentLanguage]}</Typography>
                  <Chip size="small" label={latestRelease.version} />
                </Stack>
                <Typography variant="body2" color="text.secondary">
                  {t("release.releasedOn", { date: formatDate(latestRelease.releasedAt) })}
                </Typography>
              </Box>

              <Typography variant="body1">{latestRelease.summary[currentLanguage]}</Typography>

              <Stack spacing={1.5}>
                {groupedLatestChanges.map((section) => (
                  <Stack key={section.key} spacing={0.75}>
                    <Typography component="h4" variant="subtitle2" fontWeight="bold">
                      {sectionLabels[section.key]}
                    </Typography>
                    {section.items.map((item) => (
                      <Typography key={item} variant="body2">
                        • {item}
                      </Typography>
                    ))}
                  </Stack>
                ))}
              </Stack>
            </Stack>
          </DialogContent>
          <DialogActions disableSpacing sx={{ flexWrap: "wrap", gap: 1 }}>
            <Button onClick={handleCloseDialog}>{t("common.close")}</Button>
            <Button variant="contained" onClick={handleOpenHistory}>{t("release.viewHistory")}</Button>
          </DialogActions>
        </Dialog>
      ) : null}

      <Drawer anchor="right" open={drawerOpen} onClose={() => setDrawerOpen(false)}
        slotProps={{
          paper: { "aria-labelledby": historyTitle, sx: { width: { xs: 320, sm: 420 }, maxWidth: "100%" } },
          transition: { onExited: restoreHistoryFocus },
        }}>
        <Box sx={{ p: 3, overflowWrap: "anywhere" }}>
          <Stack spacing={3}>
            <Stack direction="row" gap={1} flexWrap="wrap" justifyContent="space-between" alignItems="center">
              <Typography id={historyTitle} component="h2" variant="h6">{t("release.historyTitle")}</Typography>
              <Button onClick={() => setDrawerOpen(false)}>{t("common.close")}</Button>
            </Stack>

            {RELEASE_NOTES.map((note, index) => (
              <Box key={note.id} sx={{ pb: 2, borderBottom: index === RELEASE_NOTES.length - 1 ? "none" : "1px solid", borderColor: "divider" }}>
                <Stack direction="row" gap={1} flexWrap="wrap" alignItems="center" sx={{ mb: 1 }}>
                  <Typography component="h3" variant="subtitle1" fontWeight="bold">{note.title[currentLanguage]}</Typography>
                  <Chip size="small" label={note.version} />
                  {index === 0 ? <Chip size="small" color="primary" label={t("release.latestBadge")} /> : null}
                </Stack>
                <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
                  {t("release.releasedOn", { date: formatDate(note.releasedAt) })}
                </Typography>
                <Typography variant="body2" sx={{ mb: 1.5 }}>{note.summary[currentLanguage]}</Typography>
                <Stack spacing={1.25}>
                  {groupReleaseChanges(note.changes[currentLanguage]).map((section) => (
                    <Stack key={`${note.id}-${section.key}`} spacing={0.75}>
                      <Typography component="h4" variant="subtitle2" fontWeight="bold">
                        {sectionLabels[section.key]}
                      </Typography>
                      {section.items.map((item) => (
                        <Typography key={item} variant="body2">
                          • {item}
                        </Typography>
                      ))}
                    </Stack>
                  ))}
                </Stack>
              </Box>
            ))}
          </Stack>
        </Box>
      </Drawer>
    </>
  );
}
