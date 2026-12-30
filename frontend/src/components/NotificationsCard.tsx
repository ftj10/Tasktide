import { NotifySelect } from "./NotifySelect";
import { defaultSettings, NotificationSettingsContext, minutesOf, notifyChoice, type NotificationSettings, type NotifyChoice } from "../app/notifyBefore";
import { useContext, useCallback, useEffect, useRef, useState } from "react";
import { Box, Button, Card, CardContent, FormControlLabel, Switch, TextField, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";
import { useLocation } from "react-router-dom";
import { getAuthGeneration, getUsername } from "../app/storage";
import {
  deviceState, disablePushNotifications, enablePushNotifications, notificationsOff, syncPushSubscription,
  NOTIFICATIONS_OFF, type NotificationState,
} from "../app/pushNotifications";

export function NotificationsCard({ owner }: { owner: string }) {
  const { t, i18n } = useTranslation();
  const { hash } = useLocation();
  const locale = i18n.resolvedLanguage || "en";
  const { save, failed, forgetFailure, ...settings } = useContext(NotificationSettingsContext);
  const [times, setTimes] = useState<{ morningTime?: string; eveningTime?: string }>({});
  const [draft, setDraft] = useState<NotifyChoice>();
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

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

  const [state, setState] = useState(deviceState);
  const [slowCheck, setSlowCheck] = useState(false);
  const sequence = useRef({ id: 0 });
  const lastPermission = useRef(window.Notification?.permission);
  const toggling = useRef<boolean | undefined>(undefined);
  const checkingOff = useRef(false);
  const checked = state === "on" || state === "disableError";

  useEffect(() => {
    if (hash === "#notifications") document.getElementById("notifications")?.scrollIntoView?.({ block: "center" });
  }, [hash]);

  useEffect(() => {
    if (state !== "checking") return;
    const timeout = window.setTimeout(() => setSlowCheck(true), 3000);
    return () => window.clearTimeout(timeout);
  }, [state]);

  const refresh = useCallback((shown?: NotificationState) => {
    if (owner !== getUsername() || toggling.current !== undefined) return;
    const status = deviceState();
    const permission = window.Notification?.permission;
    const changed = permission !== lastPermission.current;
    lastPermission.current = permission;
    if (!changed && (shown === "checking" || shown === "enableError" || shown === "disableError")) return;
    const retryOff = notificationsOff();
    if (retryOff && checkingOff.current) return;

    const generation = getAuthGeneration();
    const id = ++sequence.current.id;
    if (!shown || status !== "checking") {
      setSlowCheck(false);
      setState(status);
    }
    if (!retryOff && status !== "checking") return;
    if (retryOff) checkingOff.current = true;
    const reason = retryOff ? "start" : !shown || changed ? "sync" : "focus";
    void syncPushSubscription(i18n.resolvedLanguage || "en", reason)
      .catch((): NotificationState => retryOff ? "disableError" : "enableError").then(result => {
        if (retryOff) checkingOff.current = false;
        if (id === sequence.current.id && owner === getUsername() && generation === getAuthGeneration()) {
          setSlowCheck(false);
          setState(result);
        }
      });
  }, [owner, i18n]);

  useEffect(() => {
    const operation = sequence.current;
    function onStorage(event: StorageEvent) {
      if (event.key === NOTIFICATIONS_OFF) refresh();
    }
    refresh();
    window.addEventListener("storage", onStorage);
    return () => {
      operation.id++;
      window.removeEventListener("storage", onStorage);
    };
  }, [refresh]);

  useEffect(() => {
    function onReturn() {
      if (document.visibilityState === "visible") refresh(state);
    }
    window.addEventListener("focus", onReturn);
    document.addEventListener("visibilitychange", onReturn);
    return () => {
      window.removeEventListener("focus", onReturn);
      document.removeEventListener("visibilitychange", onReturn);
    };
  }, [refresh, state]);

  async function toggle(forceOff = false) {
    if (owner !== getUsername()) return;
    const generation = getAuthGeneration();
    const id = ++sequence.current.id;
    const enable = !forceOff && !(toggling.current ?? checked);
    toggling.current = enable;
    let result: NotificationState;
    try {
      if (enable) result = await enablePushNotifications(locale);
      else {
        await disablePushNotifications();
        result = "off";
      }
    } catch {
      result = enable ? "enableError" : "disableError";
    }
    if (id !== sequence.current.id || owner !== getUsername() || generation !== getAuthGeneration()) return;
    toggling.current = undefined;
    lastPermission.current = window.Notification?.permission;
    setSlowCheck(false);
    setState(result);
  }

  return <Card variant="outlined" id="notifications">
    <CardContent>
      <Typography component="h2" variant="h6">{t("settings.notifications.title")}</Typography>
      <FormControlLabel sx={{ minHeight: 44 }} label={t("settings.notifications.device")}
        control={<Switch slotProps={{ input: { role: "switch" } }} checked={checked}
          disabled={state === "checking" || state === "denied" || state === "unsupported"}
          onChange={() => void toggle()} />} />
      <Typography aria-live="polite" variant="body2" color="text.secondary">
        {t("settings.notifications." + state)}
        {(state === "unconfirmed" || (state === "checking" && slowCheck)) && <Button size="small" sx={{ minHeight: 44 }} onClick={() => void toggle(true)}>
          {t("settings.notifications.turnOff")}
        </Button>}
      </Typography>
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
