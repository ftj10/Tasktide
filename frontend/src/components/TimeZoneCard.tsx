import { useEffect, useState } from "react";
import { Card, CardContent, FormControlLabel, Radio, RadioGroup, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";
import { here, repeatSettings, zoneName, type RepeatSettings } from "../app/timeZones";

type Mode = RepeatSettings["repeatTimes"];

export function TimeZoneCard({ save, pending, failed }: { save: (mode: Mode) => Promise<void>; pending?: Mode; failed: boolean }) {
  const { t, i18n } = useTranslation();
  const [online, setOnline] = useState(navigator.onLine);
  const { repeatTimes, repeatTimeZone } = repeatSettings;
  const mode = pending ?? repeatTimes;
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  return <Card variant="outlined">
    <CardContent>
      <Typography component="h2" variant="h6">{t("notifications.zoneTitle")}</Typography>
      <Typography variant="body2">{here ? t("notifications.zoneNow", { zone: zoneName(here, i18n.language) }) : t("notifications.zoneUnknown")}</Typography>
      <Typography id="repeat-travel" sx={{ mt: 1 }}>{t("notifications.repeatTravel")}</Typography>
      <RadioGroup aria-labelledby="repeat-travel" value={mode} onChange={(_, value) => void save(value as Mode)}>
        {(["keep", "follow"] as const).map(value => <FormControlLabel key={value} value={value} control={<Radio/>}
          disabled={!online || !here || !!pending} sx={{ minHeight: 44 }}
          label={t(value === "keep" ? "dialog.keepTime" : "dialog.followZone")}/>)}
      </RadioGroup>
      <Typography variant="body2">{t("notifications.onceTravel")}</Typography>
      {mode === "follow" && repeatTimeZone && <Typography variant="body2">{t("notifications.olderTravel", { zone: zoneName(repeatTimeZone, i18n.language) })}</Typography>}
      {!online && <Typography role="status">{t("notifications.zoneOffline")}</Typography>}
      {failed && <Typography role="status" color="error">{t("notifications.zoneFailed")}</Typography>}
    </CardContent>
  </Card>;
}
