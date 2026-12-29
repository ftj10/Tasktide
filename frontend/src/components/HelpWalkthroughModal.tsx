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
import { useTranslation } from "react-i18next";

import type { HelpCenterItem } from "../app/helpCenter";

export function HelpWalkthroughModal(props: {
  item: HelpCenterItem | null;
  open: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down("sm"));
  if (!props.item) return null;

  return (
    <Dialog open={props.open} onClose={props.onClose} fullWidth maxWidth="sm" fullScreen={isMobile}>
      <DialogTitle sx={{ overflowWrap: "anywhere" }}>{props.item.title}</DialogTitle>
      <DialogContent sx={{ px: { xs: 2, sm: 3 }, overflowWrap: "anywhere" }}>
        <Stack spacing={2}>
          {props.item.sections.map(({ device, heading, steps }) => (
            <Box key={device}>
              {heading && <Typography component="h3" fontWeight={800}>{heading}</Typography>}
              <Box component="ol" sx={{ pl: 3, my: 0, "& li + li": { mt: 1 } }}>
                {steps.map((step, index) => <li key={index}>{step}</li>)}
              </Box>
            </Box>
          ))}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: { xs: 2, sm: 3 }, pb: 2 }}>
        <Button variant="contained" fullWidth={isMobile} onClick={props.onClose}>{t("common.close")}</Button>
      </DialogActions>
    </Dialog>
  );
}
