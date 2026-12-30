import { useContext, useId } from "react";
import { FormControl, InputLabel, Select, Stack, TextField, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";
import { choices, minutesOf, notifyLabel, NotificationSettingsContext, type NotifyChoice } from "../app/notifyBefore";

export function NotifySelect({ value, onChange, series, disabled, onCommit }: {
  value: NotifyChoice; onChange: (value: NotifyChoice) => void; series?: number | null; disabled?: boolean; onCommit?: () => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const account = useContext(NotificationSettingsContext).notifyBefore;
  const label = t(onCommit ? "notifications.defaultLead" : "notifications.notify");
  const invalid = Number.isNaN(minutesOf(value));
  return <Stack spacing={1.5} sx={{ mt: onCommit && 1 }}>
    {onCommit && <Typography component="label" htmlFor={id}>{label}</Typography>}
    <FormControl fullWidth disabled={disabled}>
      {!onCommit && <InputLabel shrink htmlFor={id}>{label}</InputLabel>}
      <Select native notched={!onCommit} label={onCommit ? undefined : label} inputProps={{ id }}
        sx={{ minHeight: 44, "& select": { minHeight: 44, boxSizing: "border-box", py: 1 } }}
        value={typeof value === "object" ? "other" : value}
        onChange={event => {
          const next = event.target.value;
          onChange(next === "other" ? { minutes: "" } : next === "series" || next === "settings" ? next : Number(next));
        }}>
        {series != null && <option value="series">{t("notifications.series", { value: notifyLabel(t, series) })}</option>}
        {!onCommit && <option value="settings">{t("notifications.settings", { value: notifyLabel(t, account) })}</option>}
        {choices.map(minutes => <option key={minutes} value={minutes}>{notifyLabel(t, minutes)}</option>)}
        <option value="other">{t("notifications.other")}</option>
      </Select>
    </FormControl>
    {typeof value === "object" && <TextField type="number" label={t("notifications.before")} disabled={disabled}
      slotProps={{ htmlInput: { min: 0, max: 1440, step: 1 } }} value={value.minutes}
      onChange={event => onChange({ minutes: event.target.value })} error={invalid}
      helperText={invalid ? t("notifications.invalid") : undefined} onBlur={onCommit}
      onKeyDown={event => { if (onCommit && event.key === "Enter") { event.preventDefault(); onCommit(); } }}/>}
  </Stack>;
}
