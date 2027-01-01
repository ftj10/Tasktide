import { NotifySelect } from "./NotifySelect";
import { defaultSettings, NotificationSettingsContext, minutesOf, notifyChoice, type NotificationSettings, type NotifyChoice } from "../app/notifyBefore";
import { useContext, useEffect, useState } from "react";
import { Box, Button, Card, CardContent, FormControlLabel, Switch, TextField, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";
import { useOnline } from "./useOnline";
import type { useDeviceNotifications } from "./useDeviceNotifications";

export function DeviceSwitch({ state, slowCheck, checked, toggle, disabled }: ReturnType<typeof useDeviceNotifications> & { disabled?: boolean }) {
  const { t } = useTranslation();
  return <>
    <FormControlLabel sx={{ minHeight: 44 }} label={t("settings.notifications.device")}
      control={<Switch slotProps={{ input: { role: "switch" } }} checked={checked}
        disabled={disabled || state === "checking" || state === "denied" || state === "unsupported"}
        onChange={() => void toggle()} />} />
    <Typography aria-live="polite" variant="body2" color="text.secondary">
      {t("settings.notifications." + state)}
      {(state === "unconfirmed" || (state === "checking" && slowCheck)) && <Button disabled={disabled} size="small" sx={{ minHeight: 44 }} onClick={() => void toggle(true)}>
        {t("settings.notifications.turnOff")}
      </Button>}
    </Typography>
  </>;
}

export function NotificationsCard({ firstWindowOpen, ...device }: ReturnType<typeof useDeviceNotifications> & { firstWindowOpen: boolean }) {
  const { t } = useTranslation();
  const { save, failed, forgetFailure, ...settings } = useContext(NotificationSettingsContext);
  const [times, setTimes] = useState<{ morningTime?: string; eveningTime?: string }>({});
  const [draft, setDraft] = useState<NotifyChoice>();
  const online = useOnline();

  useEffect(() => {
    if (firstWindowOpen) setDraft(undefined);
  }, [firstWindowOpen]);

  function commit(choice?: NotifyChoice) {
    const minutes = choice === undefined ? null : minutesOf(choice);
    if (minutes == null || Number.isNaN(minutes)) return;
    setDraft(undefined);
    store({ notifyBefore: minutes });
  }
  function store(change: Partial<NotificationSettings>) {
    if (!save || !online) return;
    const [name, value] = Object.entries(change)[0] as [keyof NotificationSettings, string | number];
    if (settings[name] === value) forgetFailure?.(name);
    else save(change);
  }
  function storeTime(name: "morningTime" | "eveningTime") {
    const time = times[name];
    setTimes({});
    if (time) store({ [name]: time });
  }

  return <Card variant="outlined" id="notifications">
    <CardContent>
      <DeviceSwitch {...device} />
      {(["morningTime", "eveningTime"] as const).map(name => {
        const label = t("settings.notifications." + name);
        const on = settings[name] !== "off";
        return <Box key={name} sx={{ mt: 1 }}>
          <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", columnGap: 2 }}>
            <FormControlLabel sx={{ minHeight: 44 }} label={label}
              control={<Switch slotProps={{ input: { role: "switch" } }} checked={on} disabled={!online}
                onChange={() => store({ [name]: on ? "off" : defaultSettings[name] })} />} />
            {on && <TextField type="time" size="small" value={times[name] ?? settings[name]} disabled={!online}
              slotProps={{ htmlInput: { "aria-label": t("settings.notifications.timeOf", { name: label }), sx: { minHeight: 44, boxSizing: "border-box" } } }}
              onChange={event => { forgetFailure?.(name); setTimes({ [name]: event.target.value }); }} onBlur={() => storeTime(name)}
              onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); storeTime(name); } }} />}
          </Box>
          <Typography variant="body2" color="text.secondary">{t("settings.notifications." + name + "Hint")}</Typography>
        </Box>;
      })}
      <NotifySelect value={draft ?? notifyChoice(settings.notifyBefore)} disabled={!online}
        onChange={choice => {
          forgetFailure?.("notifyBefore");
          setDraft(choice);
          if (typeof choice === "number") commit(choice);
        }} onCommit={() => commit(draft)}/>
      {!online && <Typography role="status">{t("notifications.zoneOffline")}</Typography>}
      {!!failed?.length && <Typography role="status" color="error">{t("notifications.zoneFailed")}</Typography>}
    </CardContent>
  </Card>;
}
