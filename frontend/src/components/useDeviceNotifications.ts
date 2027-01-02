import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { getAuthGeneration, getUsername } from "../app/storage";
import {
  deviceChanged, deviceState, disablePushNotifications, enablePushNotifications, notificationsOff, syncPushSubscription,
  NOTIFICATIONS_OFF, type NotificationState,
} from "../app/pushNotifications";

export function useDeviceNotifications(owner: string | null, active = true) {
  const { i18n } = useTranslation();
  const locale = i18n.resolvedLanguage || "en";
  const [state, setState] = useState(deviceState);
  const [slowCheck, setSlowCheck] = useState(false);
  const [checkId, setCheckId] = useState(0);
  const sequence = useRef({ id: 0 });
  const lastPermission = useRef(window.Notification?.permission);
  const toggling = useRef<boolean | undefined>(undefined);
  const checkingOff = useRef(false);
  const checked = state === "on" || state === "disableError";

  useEffect(() => {
    if (state !== "checking") return;
    const timeout = window.setTimeout(() => setSlowCheck(true), 3000);
    return () => window.clearTimeout(timeout);
  }, [state, checkId]);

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
    if (!shown || shown === "checking" || status !== "checking") {
      setSlowCheck(false);
      setState(status);
      if (status === "checking") setCheckId(id);
    }
    if (!retryOff && status !== "checking") return;
    if (retryOff) checkingOff.current = true;
    const reason = retryOff ? "start" : !shown || changed ? "sync" : "focus";
    void syncPushSubscription(i18n.resolvedLanguage || "en", reason)
      .catch((): NotificationState => retryOff ? "disableError" : "enableError").then(result => {
        if (retryOff) checkingOff.current = false;
        if (id === sequence.current.id && owner === getUsername() && generation === getAuthGeneration()) {
          setSlowCheck(false);
          if (result !== "checking") setState(result);
        }
      });
  }, [owner, i18n]);

  useEffect(() => {
    if (active) refresh();
  }, [active, refresh]);

  useEffect(() => {
    const operation = sequence.current;
    return () => {
      operation.id++;
      toggling.current = undefined;
      checkingOff.current = false;
    };
  }, [owner]);

  useEffect(() => {
    function onChanged(event: Event) {
      const { detail } = event as CustomEvent<string | { owner: string; state: NotificationState; retry: boolean }>;
      if (typeof detail === "string") {
        if (detail === owner) refresh();
      } else if (detail.owner === owner && toggling.current === undefined && (state === "checking" || detail.retry)) {
        sequence.current.id++;
        setSlowCheck(false);
        setState(detail.state);
      }
    }
    function onStorage(event: StorageEvent) {
      if (event.key === NOTIFICATIONS_OFF) refresh();
    }
    window.addEventListener("storage", onStorage);
    window.addEventListener(deviceChanged, onChanged);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener(deviceChanged, onChanged);
    };
  }, [owner, refresh, state]);

  useEffect(() => {
    if (!active) return;
    function onReturn() {
      if (document.visibilityState === "visible") refresh(state);
    }
    window.addEventListener("focus", onReturn);
    document.addEventListener("visibilitychange", onReturn);
    return () => {
      window.removeEventListener("focus", onReturn);
      document.removeEventListener("visibilitychange", onReturn);
    };
  }, [active, refresh, state]);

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
    if (owner !== getUsername() || generation !== getAuthGeneration()) return;
    window.dispatchEvent(new CustomEvent(deviceChanged, { detail: owner }));
    if (id !== sequence.current.id) return;
    toggling.current = undefined;
    lastPermission.current = window.Notification?.permission;
    setSlowCheck(false);
    const status = deviceState();
    setState(result === "on" && status !== "checking" ? status : result);
  }

  return { state, slowCheck, checked, toggle };
}
