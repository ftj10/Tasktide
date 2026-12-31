import { useState, type ReactNode, type Ref } from "react";
import { Box, Button, IconButton, Menu, MenuItem, Stack, useMediaQuery, useTheme } from "@mui/material";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import ArrowForwardIcon from "@mui/icons-material/ArrowForward";
import MoreVertIcon from "@mui/icons-material/MoreVert";
import AddRoundedIcon from "@mui/icons-material/AddRounded";
import { useTranslation } from "react-i18next";

export function CalendarBar({ date, previous, next, current, goToday, add, addId, menuRef, children }: {
  date: ReactNode;
  previous: { label: string; go: () => void };
  next: { label: string; go: () => void };
  current: boolean;
  goToday: () => void;
  add: () => void;
  addId: string;
  menuRef?: Ref<HTMLButtonElement>;
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  const desktop = useMediaQuery(useTheme().breakpoints.up("md"));
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const arrow = { width: 44, height: 44, "&:hover": { bgcolor: "inset" } };
  return <Stack direction="row" alignItems="center" sx={{ mb: 1, gap: { md: 1 } }}>
    <IconButton aria-label={previous.label} onClick={previous.go} sx={arrow}><ArrowBackIcon /></IconButton>
    <Box sx={{ minWidth: 0, textAlign: "center", flex: { xs: 1, md: "0 1 auto" } }}>{date}</Box>
    <IconButton aria-label={next.label} onClick={next.go} sx={arrow}><ArrowForwardIcon /></IconButton>
    {desktop && !current && <Button onClick={goToday}>{t("nav.today")}</Button>}
    <IconButton ref={menuRef} disabled={desktop && !children} aria-label={t("today.menu")} aria-haspopup="menu" aria-expanded={!!anchor}
      onClick={event => setAnchor(event.currentTarget)} sx={{ ml: "auto", width: 44, height: 44 }}>
      <MoreVertIcon />
    </IconButton>
    <Menu open={!!anchor} anchorEl={anchor} onClose={() => setAnchor(null)} onClick={() => setAnchor(null)}>
      {!desktop && <MenuItem onClick={goToday}>{t("today.goToToday")}</MenuItem>}
      {children}
    </Menu>
    {desktop ? <Button id={addId} variant="contained" startIcon={<AddRoundedIcon />} onClick={add}>{t("today.addTask")}</Button>
      : <IconButton id={addId} aria-label={t("today.addTask")} onClick={add}
          sx={{ width: 44, height: 44, bgcolor: "primary.main", color: "primary.contrastText", "&:hover": { bgcolor: "primary.dark" } }}>
          <AddRoundedIcon />
        </IconButton>}
  </Stack>;
}
