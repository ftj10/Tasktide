// INPUT: selected help topic and step-by-step walkthrough content
// OUTPUT: numbered instructions grouped by device
// EFFECT: Shows all instructions together in a responsive dialog
import {
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Stack,
  Typography,
  useMediaQuery,
  useTheme,
} from "@mui/material";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import type { HelpCenterItem } from "../app/helpCenter";

export function HelpWalkthroughModal(props: {
  item: HelpCenterItem | null;
  open: boolean;
  onClose: () => void;
}) {
  if (!props.open || !props.item) return null;
  return <Walkthrough key={props.item.video ?? props.item.id} item={props.item} onClose={props.onClose} />;
}

function Walkthrough({ item, onClose }: { item: HelpCenterItem; onClose: () => void }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down("sm"));
  const reduced = useMediaQuery("(prefers-reduced-motion: reduce)");
  const [failed, setFailed] = useState(false);
  const video = !failed && item.video;

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth={video ? "md" : "sm"} fullScreen={isMobile}>
      <DialogTitle sx={{ overflowWrap: "anywhere" }}>{item.title}</DialogTitle>
      <DialogContent sx={{ px: { xs: 2, sm: 3 }, overflowWrap: "anywhere" }}>
        <Stack spacing={2}>
          {item.sections.map(({ device, heading, steps }) => (
            <Box key={device} sx={{ display: "grid", gridTemplateColumns: video && device !== "computer"
              ? { xs: "1fr", sm: "min(40%, 40dvh) 1fr" } : "1fr", columnGap: 2 }}>
              {heading && <Typography sx={{ gridColumn: "1 / -1" }} component="h3" fontWeight={800}>{heading}</Typography>}
              {video && device !== "computer" && (
                <Box component="video" aria-label={item.title} src={video + "#t=0.001"}
                  muted loop playsInline controls autoPlay={!reduced} preload="auto" onError={() => setFailed(true)}
                  sx={{ aspectRatio: "390 / 640", justifySelf: "center", alignSelf: "start", mb: { xs: 2, sm: 0 },
                    width: { xs: "min(100%, 27.42dvh)", sm: "100%" } }} />
              )}
              <Box component="ol" sx={{ pl: 3, my: 0, "& li + li": { mt: 1 } }}>
                {steps.map((step, index) => <li key={index}>{step}</li>)}
              </Box>
            </Box>
          ))}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: { xs: 2, sm: 3 }, pb: 2 }}>
        <Button variant="contained" fullWidth={isMobile} onClick={onClose}>{t("common.close")}</Button>
      </DialogActions>
    </Dialog>
  );
}
