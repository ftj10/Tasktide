import { useCallback, useEffect, useRef, useState } from "react";
import { Button, Card, CardContent, FormControlLabel, Switch, Typography } from "@mui/material";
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
  const [state, setState] = useState(deviceState);
  const [slowCheck, setSlowCheck] = useState(false);
  const sequence = useRef({ id: 0 });
  const lastPermission = useRef(window.Notification?.permission);
  const pending = useRef<boolean | undefined>(undefined);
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
    if (owner !== getUsername() || pending.current !== undefined) return;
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
    const enable = !forceOff && !(pending.current ?? checked);
    pending.current = enable;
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
    pending.current = undefined;
    lastPermission.current = window.Notification?.permission;
    setSlowCheck(false);
    setState(result);
  }

  return <Card variant="outlined" id="notifications">
    <CardContent>
      <Typography variant="h6">{t("settings.notifications.title")}</Typography>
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
    </CardContent>
  </Card>;
}
