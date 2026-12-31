import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { getAuthGeneration, getUsername } from "../app/storage";
import {
  deviceState, disablePushNotifications, enablePushNotifications, notificationsOff, syncPushSubscription,
  NOTIFICATIONS_OFF, type NotificationState,
} from "../app/pushNotifications";

export function useDeviceNotifications(owner: string | null) {
  const { i18n } = useTranslation();
  const locale = i18n.resolvedLanguage || "en";
  const [state, setState] = useState(deviceState);
  const [slowCheck, setSlowCheck] = useState(false);
  const sequence = useRef({ id: 0 });
  const lastPermission = useRef(window.Notification?.permission);
  const toggling = useRef<boolean | undefined>(undefined);
  const checkingOff = useRef(false);
  const checked = state === "on" || state === "disableError";

  useEffect(() => {
    if (state !== "checking") return;
    const timeout = window.setTimeout(() => setSlowCheck(true), 3000);
    return () => window.clearTimeout(timeout);
  }, [state]);

  const refresh = useCallback((shown?: NotificationState) => {
    if (!owner || owner !== getUsername() || toggling.current !== undefined) return;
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
    if (!owner || owner !== getUsername()) return;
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

  return { state, slowCheck, checked, toggle };
}
