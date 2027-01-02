// INPUT: authenticated session state plus persisted tasks and reminders
// OUTPUT: Routed planner shell with navigation, release notes, and page-level task/reminder flows
// EFFECT: Coordinates login state, initial data hydration, autosave, localization, and browser notification features
import { reportStorageFull, type ShowToast, type ToastOptions, type ToastSeverity } from "./app/toast";
import { copyToClipboard, formatReminderForCopy } from "./app/clipboard";
import { toPlainText } from "./app/noteMarkup";
import { Link, Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import {
  Alert,
  AppBar,
  useMediaQuery,
  Avatar,
  BottomNavigation,
  BottomNavigationAction,
  Box,
  Button,
  Container,
  CircularProgress,
  Modal,
  alpha,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  TextField,
  IconButton,
  Paper,
  Snackbar,
  Stack,
  Toolbar,
  Typography,
} from "@mui/material";
import { lazy, Suspense, type MouseEvent, useCallback, useContext, useEffect, useMemo, useState, useRef } from "react";
import dayjs from "dayjs";
import translations from "./i18n";
import { useTranslation } from "react-i18next";
import InfoOutlinedIcon from "@mui/icons-material/InfoOutlined";
import CloseIcon from "@mui/icons-material/Close";
import NotificationsActiveOutlinedIcon from "@mui/icons-material/NotificationsActiveOutlined";
import TodayOutlinedIcon from "@mui/icons-material/TodayOutlined";
import CalendarMonthOutlinedIcon from "@mui/icons-material/CalendarMonthOutlined";
import HelpOutlineIcon from "@mui/icons-material/HelpOutline";
import BarChartRoundedIcon from "@mui/icons-material/BarChartRounded";
import TaskAltRoundedIcon from "@mui/icons-material/TaskAltRounded";
import SettingsRoundedIcon from "@mui/icons-material/SettingsRounded";

import type { Task, Reminder } from "./types";
import {
  enqueueTaskChanges,
  sendTaskChanges,
  addSavedAccount,
  getUsername,
  getRecoveryUsername,
  getAuthGeneration,
  loadSession,
  loadCachedReminders,
  loadReminders,
  loadTasks,
  beginAccountChange,
  cancelWaitingSignOut,
  signOut,
  type SignOutQuestion,
  onAccountChangedElsewhere,
  onTaskCacheRefusal,
  rolloverIfNeeded,
  saveCachedTasks,
  routineReviewKey,
  saveReminder,
  takeLostReminders,
} from "./app/storage";
import { clearExpiredImports } from "./app/syllabusUnfinished";
import { clearExpiredDrafts } from "./app/changePrompt";
import { collectDay, writeDay } from "./app/dailyNotices";
import { defaultSettings, NotificationSettingsContext, readNotificationSettings, type NotificationSettings } from "./app/notifyBefore";
import { NO_NOTIFICATION, startNotices } from "./app/startNotices";
import {
  hasNotificationFired,
  pruneStoredNotificationHistory,
  recordNotificationFired,
} from "./app/notificationHistory";
import {
  disablePushNotifications,
  notificationsOff,
  supportsPushNotifications,
  restorePushSubscription,
} from "./app/pushNotifications";
import { here, repeatSettings, setRepeatSettings, type RepeatSettings, refreshTimeZone, travelNotice } from "./app/timeZones";
import { areTasksEqual } from "./app/tasks";

import { ChunkErrorBoundary } from "./components/ChunkErrorBoundary";
import { ReleaseNotesCenter } from "./components/ReleaseNotesCenter";
import { LATEST_RELEASE_ID, getReleaseNotesSeenKey } from "./app/releaseNotes";
import { LookContext } from "./app/lookContext";
import { PlanDate, PlanPage } from "./pages/PlanPage";
import { ReminderPage } from "./pages/ReminderPage";
import { TodayPage } from "./pages/TodayPage";
import { LoginPage } from "./pages/LoginPage";
import { FirstWindow } from "./components/FirstWindow";
import { MissingEdit } from "./components/MissingEdit";
import { useAutoOpenWhenIdle } from "./components/useAutoOpenWhenIdle";
import { ONBOARDING_STORAGE_KEY } from "./app/helpCenter";

const WeekPage = lazy(() =>
  import("./pages/WeekPage").then((module) => ({ default: module.WeekPage }))
);
const MonthPage = lazy(() =>
  import("./pages/MonthPage").then((module) => ({ default: module.MonthPage }))
);
const HelpPage = lazy(() =>
  import("./pages/HelpPage").then((module) => ({ default: module.HelpPage }))
);
const StatsPage = lazy(() =>
  import("./pages/StatsPage").then((module) => ({ default: module.StatsPage }))
);
const SettingsPage = lazy(() =>
  import("./pages/SettingsPage").then((module) => ({ default: module.SettingsPage }))
);
const ResetPasswordPage = lazy(() =>
  import("./pages/ResetPasswordPage").then((module) => ({ default: module.ResetPasswordPage }))
);
const AdminEmailPage = lazy(() =>
  import("./pages/AdminEmailPage").then((module) => ({ default: module.AdminEmailPage }))
);

function areRemindersEqual(source: Reminder, target: Reminder) {
  return (
    source.id === target.id &&
    source.title === target.title &&
    source.content === target.content &&
    source.emergency === target.emergency &&
    source.done === target.done &&
    source.createdAt === target.createdAt &&
    source.updatedAt === target.updatedAt
  );
}

function PageLoadingFallback() {
  const { t } = useTranslation();

  return (
    <Stack alignItems="center" justifyContent="center" spacing={2} sx={{ minHeight: 320 }}>
      <Avatar
        sx={{
          width: 44,
          height: 44,
          bgcolor: "primary.main", color: "primary.contrastText",
        }}
      >
        <TaskAltRoundedIcon fontSize="small" />
      </Avatar>
      <Typography variant="body1" color="text.secondary">
        {t("app.loading")}
      </Typography>
    </Stack>
  );
}

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

type ToastNotice = {
  open: boolean;
  message: string;
  severity: ToastSeverity;
  options?: ToastOptions;
  id: number;
};

// INPUT: the calendar route that is open, or the view stored on this device
// OUTPUT: the view the Calendar entry opens
// EFFECT: Reopens Calendar where the user left it, and Week the first time
const calendarViews = ["day", "week", "month"] as const;
const calendarViewKey = "tasktide_calendar_view_v1";

function rememberedView() {
  try {
    const stored = localStorage.getItem(calendarViewKey);
    return calendarViews.find(view => view === stored) ?? "week";
  } catch {
    return "week";
  }
}

function alreadyFinished() {
  try { return localStorage.getItem(ONBOARDING_STORAGE_KEY) === "done"; } catch { return false; }
}

export default function App() {
  const { t, i18n } = useTranslation();
  const location = useLocation();
  const navigate = useNavigate();
  const { planView } = useContext(LookContext);
  const desktop = useMediaQuery("(min-width:900px)");
  const currentView = calendarViews.find(view => "/" + view === location.pathname);
  const [lastView, setLastView] = useState(rememberedView);
  useEffect(() => {
    clearExpiredImports();
    clearExpiredDrafts();
  }, []);
  useEffect(() => {
    if (!currentView) return;
    try {
      localStorage.setItem(calendarViewKey, currentView);
      setLastView(currentView);
    } catch {
      setLastView("week");
    }
  }, [currentView]);
  const [expiredOwner, setExpiredOwner] = useState<string | null>(null);
  const username = getUsername() || expiredOwner || "";
  useEffect(() => {
    const cleared = () => setExpiredOwner(getRecoveryUsername());
    window.addEventListener("tasktide-profile-cleared", cleared);
    return () => window.removeEventListener("tasktide-profile-cleared", cleared);
  }, []);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [authResolved, setAuthResolved] = useState(false);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [zone, setZone] = useState(refreshTimeZone);
  const [settings, setSettings] = useState(repeatSettings);
  const pageTasks = useMemo(() => zone && settings ? tasks.slice() : tasks, [tasks, zone, settings]);
  const [savingRepeat, setSavingRepeat] = useState<RepeatSettings["repeatTimes"]>();
  const [answeredZone, setAnsweredZone] = useState<string | null>();
  const [repeatFailed, setRepeatFailed] = useState(false);
  const preferenceVersion = useRef(0);
  const preferenceWrite = useRef(false);
  const refreshPreference = useCallback(async (repeatTimes?: RepeatSettings["repeatTimes"]) => {
    if (!username || username !== getUsername() || preferenceWrite.current) return false;
    if (!navigator.onLine) {
      setAnsweredZone(here);
      return false;
    }
    const generation = getAuthGeneration();
    const version = ++preferenceVersion.current;
    preferenceWrite.current = !!repeatTimes;
    setSavingRepeat(repeatTimes);
    try {
      const response = await fetch(`${import.meta.env.VITE_API_URL || "/api"}/user/time-zone`, {
        credentials: "include",
        ...(repeatTimes && { method: "PUT", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ repeatTimes, timeZone: here }) }),
      });
      if (!response.ok) return false;
      const data = await response.json();
      if (version !== preferenceVersion.current || generation !== getAuthGeneration() || username !== getUsername()
        || !["keep", "follow"].includes(data?.repeatTimes)) return false;
      const value = setRepeatSettings(data);
      setSettings(value);
      setRepeatFailed(false);
      try { localStorage.setItem("tasktide_repeat:" + username.toLowerCase(), JSON.stringify(value)); } catch { return true; }
      return true;
    } catch {
      return false;
    } finally {
      if (version === preferenceVersion.current) {
        preferenceWrite.current = false;
        setSavingRepeat(undefined);
        setAnsweredZone(here);
      }
    }
  }, [username]);
  const saveRepeatTimes = useCallback(async (mode: RepeatSettings["repeatTimes"]) => {
    const generation = getAuthGeneration();
    setRepeatFailed(false);
    const saved = await refreshPreference(mode);
    if (generation === getAuthGeneration()) setRepeatFailed(!saved);
  }, [refreshPreference]);
  const stopPreference = useCallback(() => {
    setRepeatFailed(false);
    preferenceVersion.current++;
    preferenceWrite.current = false;
    setSavingRepeat(undefined);
  }, []);
  const [notifySettings, setNotifySettings] = useState<NotificationSettings>();
  const waitingSince = useRef<number | undefined>(undefined);
  const dailySince = useRef(0);
  const notifyVersion = useRef(0);
  const [unsavedSettings, setUnsavedSettings] = useState<Partial<NotificationSettings>>({});
  const [failedSettings, setFailedSettings] = useState<(keyof NotificationSettings)[]>([]);
  const saveQueue = useRef<Promise<unknown>>(Promise.resolve());
  const newestChoice = useRef<Partial<Record<keyof NotificationSettings, object>>>({});
  const savingSettings = useRef(false);
  const notifyKey = "tasktide_notify:" + username.toLowerCase();
  const rememberSettings = useCallback((data: unknown) => {
    const value = readNotificationSettings(data);
    if (!value) return false;
    setNotifySettings(value);
    try { localStorage.setItem(notifyKey, JSON.stringify(value)); } catch { return true; }
    return true;
  }, [notifyKey]);
  const refreshSettings = useCallback(async () => {
    if (savingSettings.current || getUsername() !== username) return;
    if (!navigator.onLine) return setNotifySettings(value => value ?? defaultSettings);
    const version = ++notifyVersion.current;
    const generation = getAuthGeneration();
    const current = () => version === notifyVersion.current && generation === getAuthGeneration() && getUsername() === username;
    try {
      const response = await fetch(`${import.meta.env.VITE_API_URL || "/api"}/user/notifications`, { credentials: "include" });
      const data = response.ok && await response.json();
      if (current()) rememberSettings(data);
    } catch {
      return;
    } finally {
      if (current()) setNotifySettings(value => value ?? defaultSettings);
    }
  }, [rememberSettings, username]);

  const saveSettings = useCallback(async (change: Partial<NotificationSettings>) => {
    if (getUsername() !== username || !navigator.onLine) return false;
    const version = ++notifyVersion.current;
    savingSettings.current = true;
    const generation = getAuthGeneration();
    let saved = false;
    try {
      const response = await fetch(`${import.meta.env.VITE_API_URL || "/api"}/user/notifications`, {
        method: "PUT", credentials: "include", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(change),
      });
      if (!response.ok) return false;
      const data = await response.json();
      saved = version === notifyVersion.current && generation === getAuthGeneration() && getUsername() === username
        && rememberSettings(data);
      return saved;
    } catch {
      return false;
    } finally {
      if (version === notifyVersion.current) {
        savingSettings.current = false;
        if (!saved && generation === getAuthGeneration()) void refreshSettings();
      }
    }
  }, [rememberSettings, refreshSettings, username]);

  const forgetFailure = useCallback((name: keyof NotificationSettings) =>
    setFailedSettings(names => names.filter(item => item !== name)), []);

  // INPUT: one changed notification choice
  // OUTPUT: none
  // EFFECT: Shows the choice at once and saves one after the other, also when Settings is closed in between; a failed choice goes back and is named as failed
  const chooseSettings = useCallback(async (change: Partial<NotificationSettings>) => {
    const generation = getAuthGeneration();
    const names = Object.keys(change) as (keyof NotificationSettings)[];
    for (const name of names) newestChoice.current[name] = change;
    names.forEach(forgetFailure);
    setUnsavedSettings(current => ({ ...current, ...change }));
    const saving = saveQueue.current.then(() => generation === getAuthGeneration() && saveSettings(change));
    saveQueue.current = saving;
    const saved = await saving;
    const newest = names.filter(name => newestChoice.current[name] === change);
    setUnsavedSettings(current => Object.fromEntries(Object.entries(current)
      .filter(([name]) => !newest.includes(name as keyof NotificationSettings))));
    if (!saved) setFailedSettings(current => [...current, ...newest]);
  }, [forgetFailure, saveSettings]);
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [isLoaded, setIsLoaded] = useState(false);
  const [noOfflineCopy, setNoOfflineCopy] = useState(false);
  useEffect(() => onTaskCacheRefusal(setNoOfflineCopy), []);
  const [taskDialogOpen, setTaskDialogOpen] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const tasksRef = useRef<Task[]>([]);
  const remindersRef = useRef<Reminder[]>([]);
  const taskSyncQueue = useRef(Promise.resolve());
  const taskReadVersion = useRef(0);
  const reconnectCount = useRef(0);
  const hasRefusedChanges = useRef(false);
  const sessionGeneration = useRef(0);
  const loadedGeneration = useRef(-1);
  const [loadedTaskGeneration, setLoadedTaskGeneration] = useState(-1);
  const reviewLoadedGeneration = useRef(-1);
  const taskReload = useRef<Promise<void> | undefined>(undefined);
  const reminderReload = useRef<Promise<void> | undefined>(undefined);
  const reloadRemindersAgain = useRef(false);
  const notificationOwner = useRef<string | null>(null);
  const lastNotificationCheckRef = useRef<number | null>(null);
  const currentLanguage = i18n.resolvedLanguage?.startsWith("zh") ? "zh" : "en";
  const mobileNavZIndex = 1700;
  const [copyFallback, setCopyFallback] = useState<string>();
  const toastId = useRef(0);
  const [toast, setToast] = useState<ToastNotice>();
  const [draftNotices, setDraftNotices] = useState<ToastNotice[]>([]);
  const showToast = useCallback<ShowToast>((message, severity = "success", options) => {
    const notice = { id: ++toastId.current, open: true, message, severity, options };
    if (options?.copyFallbackText !== undefined) setDraftNotices(current => [...current, notice]);
    else setToast(notice);
  }, [setDraftNotices, setToast]);
  const [session, setSession] = useState(0);
  const showSessionToast = useCallback<ShowToast>((...notice) => {
    if (session === sessionGeneration.current) showToast(...notice);
  }, [session, showToast]);
  const canUseBackgroundPush = supportsPushNotifications();
  const [firstWindow, setFirstWindow] = useState<"automatic" | "manual" | null>(null);
  const [finished, setFinished] = useState(false);
  const done = finished || alreadyFinished();
  const showFirstWindow = useCallback(() => {
    if (!alreadyFinished()) setFirstWindow("automatic");
  }, []);
  useEffect(() => {
    function syncFirstWindow({ key }: StorageEvent) {
      if (key !== ONBOARDING_STORAGE_KEY || !alreadyFinished()) return;
      setFinished(true);
      setFirstWindow(current => current === "automatic" ? null : current);
    }
    window.addEventListener("storage", syncFirstWindow);
    return () => window.removeEventListener("storage", syncFirstWindow);
  }, []);
  useAutoOpenWhenIdle(isAuthenticated && isLoaded && !done && !firstWindow, showFirstWindow);
  function finishFirstWindow(start: boolean) {
    setFinished(true);
    setFirstWindow(null);
    if (start) navigate("/");
    try { localStorage.setItem(ONBOARDING_STORAGE_KEY, "done"); } catch { return; }
  }
  const waitingForSetup = !done || !!firstWindow;
  const [releaseNotesOpen, setReleaseNotesOpen] = useState(false);
  const releaseHistory = useRef<{ openHistory: (opener: HTMLElement) => void }>(null);
  function openReleaseHistory(event: MouseEvent<HTMLElement>) {
    releaseHistory.current?.openHistory(event.currentTarget);
  }
  function restoreReleaseHistoryFocus() {
    const updates = document.getElementById(desktop ? "nav-updates-desktop" : "settings-updates");
    (updates ?? document.getElementById("nav-help-mobile"))?.focus({ preventScroll: true });
  }

  const [closedReviews, setClosedReviews] = useState<ReadonlySet<string>>(() => new Set());
  const reviewKey = routineReviewKey(username);
  function reviewIsDue() {
    if (waitingForSetup || releaseNotesOpen || copyFallback !== undefined ||
      navigator.onLine === false || reviewLoadedGeneration.current !== session || closedReviews.has(reviewKey)) return false;
    if (localStorage.getItem(getReleaseNotesSeenKey(username)) !== LATEST_RELEASE_ID) return false;
    try { return !localStorage.getItem(reviewKey); } catch { return true; }
  }
  function closeReview() {
    setClosedReviews(previous => new Set(previous).add(reviewKey));
    try { localStorage.setItem(reviewKey, "1"); } catch { return; }
  }

  useEffect(() => {
    function handleBeforeInstallPrompt(e: Event) {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    }
    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    return () => window.removeEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function restoreSession() {
      const session = await loadSession();
      if (cancelled) return;
      setIsAuthenticated(Boolean(session));
      setAuthResolved(true);
    }

    void restoreSession();

    return () => {
      cancelled = true;
    };
  }, []);

  const reloadTasksFromServer = useCallback(() => {
    const generation = sessionGeneration.current;
    function markTasksLoaded() {
      loadedGeneration.current = generation;
      setLoadedTaskGeneration(generation);
    }
    async function refresh() {
      for (;;) {
        const writes = taskSyncQueue.current;
        await writes;
        if (generation !== sessionGeneration.current) return;
        const version = taskReadVersion.current;
        const isCurrent = () => generation === sessionGeneration.current && writes === taskSyncQueue.current && version === taskReadVersion.current;
        if (!isCurrent()) continue;
        const reconnectsAtStart = reconnectCount.current;
        let fromCache = false;
        let complete = true;
        let loadedTasks: Task[];
        try {
          loadedTasks = await loadTasks(() => {
            if (generation === sessionGeneration.current) hasRefusedChanges.current = true;
          }, isCurrent, isComplete => {
            fromCache = true;
            complete = isComplete;
          });
        } catch (error) {
          if (generation === sessionGeneration.current && reconnectCount.current !== reconnectsAtStart) continue;
          throw error;
        }
        const serverTasks = rolloverIfNeeded(loadedTasks);
        if (!isCurrent() || (fromCache && reconnectCount.current !== reconnectsAtStart)) continue;
        if (complete || loadedGeneration.current !== generation) {
          tasksRef.current = serverTasks;
          if (complete) markTasksLoaded();
          reviewLoadedGeneration.current = fromCache ? -1 : generation;
          setTasks(serverTasks);
        }
        if (hasRefusedChanges.current) {
          hasRefusedChanges.current = false;
          showToast(translations.t("app.taskChangesRefused"), "warning");
        }
        return;
      }
    }
    taskReload.current ??= refresh().finally(() => { if (generation === sessionGeneration.current) taskReload.current = undefined; });
    return taskReload.current;
  }, [showToast]);

  const ensureTasksLoaded = useCallback(async () => {
    if (session !== sessionGeneration.current) return false;
    await reloadTasksFromServer().catch(console.error);
    return session === sessionGeneration.current && loadedGeneration.current === session;
  }, [reloadTasksFromServer, session]);

  const reloadChangedTasks = useCallback(async () => {
    if (session !== sessionGeneration.current) return;
    taskReadVersion.current++;
    await reloadTasksFromServer();
  }, [reloadTasksFromServer, session]);

  const reloadRemindersFromServer = useCallback(() => {
    const generation = sessionGeneration.current;
    const reload = async () => {
      do {
        reloadRemindersAgain.current = false;
        const rows = await loadReminders();
        if (generation !== sessionGeneration.current) return;
        remindersRef.current = rows;
        setReminders(rows);
        for (const item of takeLostReminders()) {
          const text = formatReminderForCopy(item);
          setToast(undefined);
          showToast(translations.t("reminder.notSaved", { title: toPlainText(item.title) }), "warning", {
            copyFallbackText: text,
            actionLabel: translations.t("note.copyDraft"), onAction: () => copyToClipboard(text),
          });
        }
      } while (reloadRemindersAgain.current);
    };
    reloadRemindersAgain.current = true;
    reminderReload.current ??= reload().finally(() => {
      if (generation === sessionGeneration.current) reminderReload.current = undefined;
    });
    return reminderReload.current;
  }, [showToast]);

  useEffect(() => {
    tasksRef.current = tasks;
  }, [tasks]);

  useEffect(() => {
    remindersRef.current = reminders;
  }, [reminders]);

  useEffect(() => {
    if (!isAuthenticated) return;

    const authGeneration = getAuthGeneration();
    async function fetchUserProfile() {
      try {
        const apiUrl = import.meta.env.VITE_API_URL || "/api";
        const res = await fetch(`${apiUrl}/user/me`, { credentials: "include" });
        if (!res.ok) return;
        const data = await res.json() as { avatar?: string | null };
        if (authGeneration !== getAuthGeneration()) return;
        setAvatarUrl(data.avatar ?? null);
      } catch {
        // non-critical — avatar just stays unset
      }
    }

    async function fetchAccountConnections() {
      try {
        const apiUrl = import.meta.env.VITE_API_URL || "/api";
        const res = await fetch(`${apiUrl}/account-connections`, { credentials: "include" });
        const data = await res.json() as { connections?: { username: string; switchToken: string }[] };
        if (!res.ok || authGeneration !== getAuthGeneration()) return;
        for (const conn of data.connections ?? []) {
          addSavedAccount(conn.username, conn.switchToken);
        }
      } catch {
        return;
      }
    }

    const generation = sessionGeneration.current;
    void reloadTasksFromServer().catch(console.error).finally(() => {
      if (generation === sessionGeneration.current) setIsLoaded(true);
    });
    remindersRef.current = loadCachedReminders();
    setReminders(remindersRef.current);
    void reloadRemindersFromServer().catch(console.error);
    void fetchUserProfile();
    void fetchAccountConnections();
  }, [isAuthenticated, reloadTasksFromServer, reloadRemindersFromServer]);

  useEffect(() => {
    if (!isAuthenticated || !username) return;
    let cached;
    try { cached = JSON.parse(localStorage.getItem(notifyKey) ?? "null"); } catch { cached = null; }
    setNotifySettings(readNotificationSettings(cached));
    setUnsavedSettings({});
    setFailedSettings([]);
    newestChoice.current = {};
    saveQueue.current = Promise.resolve();
    notifyVersion.current++;
    savingSettings.current = false;
    void refreshSettings();
  }, [isAuthenticated, username, notifyKey, refreshSettings]);

  useEffect(() => {
    if (isAuthenticated && !username) return;
    let cached;
    if (isAuthenticated && username) {
      try { cached = JSON.parse(localStorage.getItem("tasktide_repeat:" + username.toLowerCase()) ?? "null"); }
      catch { cached = null; }
    }
    setSettings(setRepeatSettings(cached));
    if (isAuthenticated) void refreshPreference();
    return stopPreference;
  }, [isAuthenticated, username, refreshPreference, stopPreference]);

  function handleSetTasks(nextTasks: Task[]) {
    if (session !== sessionGeneration.current) return;
    const previousTasks = tasksRef.current;
    const old = new Map(previousTasks.map(task => [task.id, task]));
    nextTasks = nextTasks.map(task => task.cleanupAfter && old.get(task.id)?.updatedAt !== task.updatedAt
      ? { ...task, cleanupAfter: undefined } : task);
    const nextById = new Map(nextTasks.map((task) => [task.id, task]));

    const createdTasks = nextTasks.filter((task) => !old.has(task.id));
    const updatedTasks = nextTasks.filter((task) => {
      const previousTask = old.get(task.id);
      return previousTask && !areTasksEqual(previousTask, task);
    });
    const deletedTaskIds = previousTasks
      .filter((task) => !nextById.has(task.id))
      .map((task) => task.id);

    const changed = createdTasks.length || updatedTasks.length || deletedTaskIds.length;
    if (changed && !enqueueTaskChanges(createdTasks, updatedTasks, deletedTaskIds)) {
      reportStorageFull(t("app.storageFull"), showToast);
    }
    tasksRef.current = nextTasks;
    setTasks(nextTasks);
    saveCachedTasks(nextTasks, loadedGeneration.current === sessionGeneration.current);
    if (!changed) return;
    const generation = sessionGeneration.current;
    const saving = sendTaskChanges();
    taskSyncQueue.current = Promise.all([saving, taskSyncQueue.current])
      .then(([result]) => {
        if (generation !== sessionGeneration.current) return;
        if (result !== undefined) {
          if (result) hasRefusedChanges.current = true;
          void reloadTasksFromServer().catch(console.error);
        }
      })
      .catch((error) => {
        console.error(error);
        void reloadTasksFromServer().catch((reloadError) => {
          console.error(reloadError);
        });
      });
  }

  function handleSetReminders(nextReminders: Reminder[]) {
    if (session !== sessionGeneration.current) return;
    const previous = new Map(remindersRef.current.map(item => [item.id, item]));
    const changes: Reminder[] = [];
    const rows = nextReminders.map(item => {
      const before = previous.get(item.id);
      if (before && areRemindersEqual(before, item)) return item;
      const saved = before && Date.parse(before.updatedAt) > Date.parse(item.updatedAt)
        ? { ...item, updatedAt: before.updatedAt } : item;
      changes.push(saved);
      return saved;
    });
    remindersRef.current = rows;
    setReminders(rows);
    void Promise.all(changes.map(item => saveReminder(item))).then(() => {
      if (session === sessionGeneration.current) return reloadRemindersFromServer();
    }).catch(console.error);
  }

  useEffect(() => {
    if (!isAuthenticated) return;

    function syncOfflineTaskChanges() {
      void reloadRemindersFromServer().catch(console.error);
      void refreshSettings();
      void refreshPreference();
      void reloadTasksFromServer().catch((error) => {
        console.error(error);
      });
    }

    function invalidateReviewRead() {
      reviewLoadedGeneration.current = -1;
    }

    function onOnline() {
      reconnectCount.current++;
      invalidateReviewRead();
      syncOfflineTaskChanges();
    }

    function checkZone() {
      const previous = here;
      const current = refreshTimeZone();
      if (current !== previous) setZone(current);
      return current !== previous;
    }

    function onVisible() {
      checkZone();
      if (document.visibilityState === "visible") syncOfflineTaskChanges();
    }

    const timer = setInterval(() => { if (checkZone()) void refreshPreference(); }, 60000);

    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    window.addEventListener("offline", invalidateReviewRead);
    window.addEventListener("online", onOnline);
    const stopWatchingAccount = onAccountChangedElsewhere(() => window.location.reload(), owner => {
      setExpiredOwner(owner);
      if (!owner) syncOfflineTaskChanges();
    });

    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      clearInterval(timer);
      window.removeEventListener("focus", onVisible);
      window.removeEventListener("offline", invalidateReviewRead);
      window.removeEventListener("online", onOnline);
      stopWatchingAccount();
    };
  }, [isAuthenticated, reloadTasksFromServer, reloadRemindersFromServer, refreshPreference, refreshSettings]);

  useEffect(() => {
    if (!isAuthenticated) {
      notificationOwner.current = null;
      return;
    }
    const reason = notificationOwner.current === username ? "sync" : "start";
    notificationOwner.current = username;
    restorePushSubscription(currentLanguage, reason);
    function refreshZone() {
      if (document.visibilityState === "visible" && getUsername() === username) {
        restorePushSubscription(currentLanguage, "focus");
      }
    }
    window.addEventListener("focus", refreshZone);
    document.addEventListener("visibilitychange", refreshZone);
    return () => {
      window.removeEventListener("focus", refreshZone);
      document.removeEventListener("visibilitychange", refreshZone);
    };
  }, [currentLanguage, isAuthenticated, username]);

  useEffect(() => {
    if (!isLoaded || !isAuthenticated || answeredZone !== zone) return;
    const name = travelNotice(tasks, zone, currentLanguage);
    if (name) showToast(t("notifications.zoneChanged", { zone: name }), "info");
  }, [answeredZone, currentLanguage, isAuthenticated, isLoaded, showToast, t, tasks, zone]);

  useEffect(() => {
    lastNotificationCheckRef.current = null;
    waitingSince.current = undefined;
    dailySince.current = Date.now();
  }, [canUseBackgroundPush, isAuthenticated, session, username]);

  useEffect(() => {
    if (!isAuthenticated || !isLoaded || canUseBackgroundPush) return;

    function maybeShowNotification(title: string, body: string, firedKey: string, now: Date) {
      if (
        notificationsOff() || getUsername() !== username ||
        !("Notification" in window) ||
        Notification.permission !== "granted" ||
        hasNotificationFired(firedKey, now)
      ) {
        return;
      }

      const notification = new Notification(title, {
        body,
        icon: "/tasktide.svg",
        tag: firedKey,
      });

      notification.onclick = () => {
        window.focus();
        notification.close();
        navigate("/");
      };

      recordNotificationFired(firedKey, now);
    }

    function checkNotifications() {
      const now = new Date();
      const nowTime = now.getTime();
      const previousCheckTime = lastNotificationCheckRef.current ?? nowTime - 60 * 1000;
      const windowStart = Math.max(Math.min(previousCheckTime, nowTime), nowTime - 86400000);
      lastNotificationCheckRef.current = nowTime;

      pruneStoredNotificationHistory(now);

      if (notifySettings) {
        for (const day of [dayjs(now).subtract(1, "day"), dayjs(now)]) {
          for (const [kind, time] of [["morning", notifySettings.morningTime], ["evening", notifySettings.eveningTime]] as const) {
            if (time === "off") continue;
            const scheduled = day.hour(Number(time.slice(0, 2))).minute(Number(time.slice(3))).second(0).millisecond(0);
            if (!(+scheduled > dailySince.current && +scheduled <= nowTime) || (!day.isSame(now, "day") && nowTime - +scheduled > 2 * 60000)) continue;
            const date = day.format("YYYY-MM-DD");
            const message = writeDay(t, collectDay(tasksRef.current, date), kind);
            if (message) maybeShowNotification(message.title, message.body, `daily:${username}:${date}:${kind}`, now);
          }
        }
        dailySince.current = nowTime;
      }

      const from = waitingSince.current ?? windowStart;
      waitingSince.current = notifySettings === undefined ? from : undefined;
      for (const { task, start, tomorrow, id } of startNotices(tasksRef.current, from, nowTime, notifySettings?.notifyBefore ?? NO_NOTIFICATION)) {
        const time = new Intl.DateTimeFormat(currentLanguage, {
          timeZone: here ?? undefined, hour: "numeric", minute: "2-digit",
        }).format(start);
        maybeShowNotification(
          t("notifications.taskStartingSoonTitle", { title: toPlainText(typeof task.title === "string" ? task.title : "") }),
          t(tomorrow ? "notifications.taskTomorrow" : "notifications.taskStartingSoonBody", { time }), id, now
        );
      }
    }

    checkNotifications();

    const intervalId = setInterval(checkNotifications, 60000);

    return () => clearInterval(intervalId);
  }, [canUseBackgroundPush, currentLanguage, isAuthenticated, isLoaded, navigate, notifySettings, session, t, username]);

  const [signingOut, setSigningOut] = useState(false);
  const [signOutFailed, setSignOutFailed] = useState(false);
  const [question, setQuestion] = useState<(SignOutQuestion & { answer: (leave: boolean) => void }) | null>(null);
  const handleLogout = async () => {
    if (!navigator.onLine) return setSignOutFailed(true);
    const finish = beginAccountChange("logout");
    if (!finish) return;
    setSignOutFailed(false);
    let result: "done" | "stay" | "failed" = "failed";
    try {
      result = await signOut(username, details => new Promise(resolve => {
        setQuestion({ ...details, answer: leave => { if (leave) setQuestion(null); resolve(leave); } });
      }), () => {
        setSigningOut(true);
        return disablePushNotifications("logout");
      }, kind => {
        if (session !== sessionGeneration.current) return;
        if (kind === "reminder") void reloadRemindersFromServer().catch(console.error);
        else {
          if (kind === "refused") hasRefusedChanges.current = true;
          void reloadTasksFromServer().catch(console.error);
        }
      });
    } catch (error) {
      console.error(error);
    } finally {
      setQuestion(null);
      setSigningOut(false);
      finish(result === "done");
    }
    if (result === "done") {
      try { returnToLogin(); } catch (error) { console.error(error); }
      window.location.reload();
    } else if (result === "failed") {
      setSignOutFailed(true);
      restorePushSubscription(currentLanguage, "sync", undefined, true);
    }
  };

  function returnToLogin() {
    cancelWaitingSignOut();
    setExpiredOwner(null);
    notifyVersion.current++;
    savingSettings.current = false;
    sessionGeneration.current++;
    setSession(sessionGeneration.current);
    taskReload.current = undefined;
    taskSyncQueue.current = Promise.resolve();
    hasRefusedChanges.current = false;
    reminderReload.current = undefined;
    remindersRef.current = [];
    tasksRef.current = [];
    setTaskDialogOpen(false);
    setToast(undefined);
    setDraftNotices([]);
    setCopyFallback(undefined);
    setFirstWindow(null);
    setIsAuthenticated(false);
    setNoOfflineCopy(false);
    setTasks([]);
    setReminders([]);
    setIsLoaded(false);
    setAvatarUrl(null);
  }

  const handleLoginSuccess = () => {
    setIsAuthenticated(true);
    setIsLoaded(false);
  };

  function handleTaskDialogVisibilityChange(open: boolean) {
    setTaskDialogOpen(open);
  }

  if (!authResolved) {
    return (
      <Box
        sx={{
          minHeight: "100dvh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          flexDirection: "column",
          gap: 2,
        }}
      >
        <Avatar
          sx={{
            width: 56,
            height: 56,
            bgcolor: "primary.main", color: "primary.contrastText",
          }}
        >
          <TaskAltRoundedIcon />
        </Avatar>
        <Typography component="div" variant="h6" color="text.secondary">
          {t("app.loading")}
        </Typography>
      </Box>
    );
  }

  if (location.pathname === "/reset-password") {
    return (
      <ChunkErrorBoundary resetKey={location.pathname}>
        <Suspense fallback={<PageLoadingFallback />}>
          <ResetPasswordPage />
        </Suspense>
      </ChunkErrorBoundary>
    );
  }

  if (!isAuthenticated) {
    return <LoginPage onLoginSuccess={handleLoginSuccess} />;
  }

  const tasksIncomplete = isLoaded && loadedTaskGeneration !== session;
  const taskStatus = loadedTaskGeneration !== session ? "unknown" : tasks.length > 0 ? "has-tasks"
    : reviewLoadedGeneration.current === session ? "empty" : "unknown";
  const releaseNotes = (
    username && <ReleaseNotesCenter key={session} username={username} suppressAutoOpen={waitingForSetup}
      historyRef={releaseHistory} onVisibilityChange={setReleaseNotesOpen} onMissingHistoryOpener={restoreReleaseHistoryFocus}
      taskStatus={taskStatus} />
  );
  if (!isLoaded && location.pathname !== "/reminders") {
    const loading = (
      <Box
        sx={{
          minHeight: "100dvh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          flexDirection: "column",
          gap: 2,
        }}
      >
        <Avatar
          sx={{
            width: 56,
            height: 56,
            bgcolor: "primary.main", color: "primary.contrastText",
          }}
        >
          <TaskAltRoundedIcon />
        </Avatar>
        <Typography component="div" variant="h6" color="text.secondary">
          {t("app.loading")}
        </Typography>
      </Box>
    );
    return <>{releaseNotes}{loading}</>;
  }

  const navigationItems = [
    { to: "/", label: t("plan.title"), icon: <TodayOutlinedIcon />, id: "nav-plan" },
    { to: "/" + (currentView ?? lastView), label: t("nav.calendar"), icon: <CalendarMonthOutlinedIcon />, id: "nav-calendar" },
    { to: "/reminders", label: t("nav.reminders"), icon: <NotificationsActiveOutlinedIcon />, id: "nav-reminders" },
    { to: "/stats", label: t("nav.stats"), icon: <BarChartRoundedIcon />, id: "nav-stats" },
    { to: "/settings", label: t("nav.settings"), icon: <SettingsRoundedIcon />, id: "nav-settings" },
  ];

  const active = navigationItems.find(({ to }) =>
    location.pathname === to || (to !== "/" && location.pathname.startsWith(to + "/"))
  );
  const activePath = active?.to;
  const title = active?.label ?? (location.pathname === "/help" ? t("help.title")
    : location.pathname === "/admin/email" ? t("adminEmail.title") : null);
  const fullPlan = activePath === "/" && planView === "full";
  const subtitle = activePath === "/" ? <PlanDate/> : activePath === "/reminders"
    ? t("reminder.openCount", { count: reminders.filter(item => !item.done).length })
    : activePath === "/stats" ? t("stats.subtitle") : null;
  const heading = (
    <Box sx={{ minWidth: 0, flexGrow: 1 }}>
      <Typography component="h1" sx={{
        "--page-heading-size": desktop ? "min(2.125rem, 3vw)" : "min(1.25rem, 5.5vw)",
        fontSize: "var(--page-heading-size)",
        overflowWrap: "normal",
        wordBreak: "normal",
      }} variant={desktop ? "h4" : "h6"} fontWeight={800}>
        {title ?? "TaskTide"}
      </Typography>
      {subtitle && <Typography variant="body2" color="text.secondary">{subtitle}</Typography>}
    </Box>
  );

  const userInitial = (username || "?").trim().charAt(0).toUpperCase();

  const planner = (
    <Box sx={{ minHeight: "100dvh", overflowX: "clip" }}
      onClickCapture={signingOut ? event => { event.preventDefault(); event.stopPropagation(); } : undefined}>
      {question && <Dialog open aria-labelledby="sign-out-title" onClose={() => question.answer(false)}>
        <DialogTitle id="sign-out-title">{t("signOut.title")}</DialogTitle>
        <DialogContent>
          {question.count > 0 && <Typography>{t("signOut.unsent", { count: question.count })}</Typography>}
          {question.hasImport && <Typography>{t("signOut.import")}</Typography>}
          <Typography>{t("signOut.warning", { count: question.count + Number(question.hasImport) })}</Typography>
        </DialogContent>
        <DialogActions disableSpacing sx={{ flexDirection: { xs: "column", sm: "row" }, gap: 1, p: 2 }}>
          <Button autoFocus variant="contained" sx={{ minHeight: 44 }} onClick={() => question.answer(false)}>{t("signOut.stay")}</Button>
          <Button color="error" sx={{ minHeight: 44 }} onClick={() => question.answer(true)}>{t("signOut.leave")}</Button>
        </DialogActions>
      </Dialog>}
      {signingOut && <Modal open hideBackdrop disableEscapeKeyDown>
        <Stack direction="row" alignItems="center" justifyContent="center" spacing={2} role="status" tabIndex={-1}
          sx={theme => ({ height: "100%", bgcolor: alpha(theme.palette.backdrop, 0.8), color: "seaText", outline: 0 })}>
          <CircularProgress size={24} color="inherit" />
          <Typography>{t("settings.account.signingOut")}</Typography>
        </Stack>
      </Modal>}
      <Box sx={{ position: "sticky", top: 0, zIndex: theme => theme.zIndex.appBar }}>
        {expiredOwner && (
          <Stack role="alert" direction={{ xs: "column", sm: "row" }} spacing={1}
            sx={{ bgcolor: "warning.light", color: "warning.contrastText", alignItems: "center", px: 2, py: 1 }}>
            <Typography>{t("app.signedOut")}</Typography>
            <Button variant="contained" sx={{ minHeight: 44, flexShrink: 0 }} onClick={returnToLogin}>
              {t("app.signInAgain")}
            </Button>
          </Stack>
        )}
        <AppBar position="static" sx={{ ...(location.pathname === "/" && { boxShadow: "none", borderBottom: 0 }), display: { xs: "flex", md: "none" } }}>
          <Toolbar sx={{
            minHeight: 64, px: 2, gap: 1,
            ...(!fullPlan && { "@media (max-width:389px)": { px: 1, gap: 0.5 } }),
          }}>
            {fullPlan ? (<>
              <Avatar
                src={avatarUrl || undefined}
                sx={{
                  width: 36,
                  height: 36,
                  bgcolor: "primary.main",
                  border: "1px solid",
                  borderColor: "divider",
                  color: "primary.contrastText",
                  fontWeight: 700,
                }}
              >
                {avatarUrl ? null : userInitial}
              </Avatar>
              <Box sx={{ minWidth: 0, flexGrow: 1 }}>
                <Typography component="div" variant="h6" sx={{ fontSize: "1rem", fontWeight: 700, lineHeight: 1.2 }}>
                  TaskTide
                </Typography>
                <Typography
                  variant="body2"
                  sx={{
                    fontSize: "0.75rem",
                    color: "text.secondary",
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                  }}
                >
                  {t("nav.greeting", { name: username })}
                </Typography>
              </Box>
            </>) : !desktop && heading}
            <IconButton component={Link} to="/help" id="nav-help-mobile" aria-label={t("nav.help")}
              color="inherit" sx={{ minHeight: 44 }}>
              <HelpOutlineIcon />
            </IconButton>
          </Toolbar>
        </AppBar>
        <Box
          component="aside"
          sx={{
            display: { xs: "none", md: "block" },
            position: "absolute",
            left: 0,
            top: "100%",
            width: 260,
            height: "calc(100dvh - 100%)",
            overflowY: "auto",
            p: 2.5,
            borderRight: "1px solid",
            borderColor: "divider",
            bgcolor: "menu",
          }}
        >
            <Stack spacing={2.5}>
              <Stack direction="row" spacing={1.5} alignItems="center">
                <Avatar
                  src={avatarUrl || undefined}
                  sx={{
                    width: 44,
                    height: 44,
                    bgcolor: "primary.main", color: "primary.contrastText",
                  }}
                >
                  {avatarUrl ? null : <TaskAltRoundedIcon fontSize="small" />}
                </Avatar>
                <Box sx={{ minWidth: 0 }}>
                  <Typography component="div" variant="h6" fontWeight={800} sx={{ lineHeight: 1.1 }}>
                    TaskTide
                  </Typography>
                  <Typography
                    variant="caption"
                    color="text.secondary"
                    sx={{
                      display: "block",
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                    }}
                  >
                    {t("nav.greeting", { name: username })}
                  </Typography>
                </Box>
              </Stack>

              <Stack spacing={0.5}>
                {navigationItems.map((item) => {
                  const isActive = activePath === item.to;
                  return (
                    <Button
                      key={item.id}
                      id={`${item.id}-desktop`}
                      aria-current={isActive ? "page" : undefined}
                      component={Link}
                      to={item.to}
                      startIcon={item.icon}
                      disableElevation
                      sx={{
                        justifyContent: "flex-start",
                        py: 1.15,
                        px: 1.5,
                        borderRadius: 2.5,
                        fontWeight: 600,
                        color: isActive ? "menuSelected.contrastText" : "text.primary",
                        bgcolor: isActive ? "menuSelected.main" : "transparent",
                        border: "1px solid",
                        borderColor: "transparent",
                        "&:hover": {
                          bgcolor: isActive ? "menuSelected.main" : "action.hover",
                        },
                      }}
                    >
                      {item.label}
                    </Button>
                  );
                })}
              </Stack>

              <Divider />

              <Stack spacing={1}>
                <Button component={Link} to="/help" id="nav-help-desktop" startIcon={<HelpOutlineIcon />}
                  sx={{ justifyContent: "flex-start", px: 1.5, color: "text.primary" }}>
                  {t("nav.help")}
                </Button>
                {desktop && username && (
                  <Button id="nav-updates-desktop" color="inherit" onClick={openReleaseHistory} sx={{ justifyContent: "flex-start", pl: 4.5 }}>
                    {t("release.toolbar")}
                  </Button>
                )}
              </Stack>
            </Stack>
        </Box>
      </Box>

      <Box sx={{ ml: { md: "260px" }, overflowX: "clip", px: location.pathname === "/" ? 0 : { xs: 0, sm: 2, md: 0 } }}>
          <Box component="main" sx={{ width: "100%", maxWidth: location.pathname === "/" ? "none" : 956, mx: "auto", minWidth: 0, pb: { xs: taskDialogOpen ? 0 : "calc(64px + min(env(safe-area-inset-bottom), 12px))", md: 0 } }}>
            {(tasksIncomplete || noOfflineCopy) && (
              <Stack role="status" direction="row" spacing={1} sx={{ px: 2, py: 1, bgcolor: "panel", color: "warning.main", typography: "body2" }}>
                <InfoOutlinedIcon fontSize="small" />
                <span>{tasksIncomplete ? t("app.tasksNotLoaded") : t("app.noOfflineCopy")}</span>
              </Stack>
            )}
            <Container maxWidth={false} disableGutters>
              <Box sx={{ py: location.pathname === "/" ? 0 : { xs: 2, md: 0 } }}>
                {(currentView || (desktop && activePath !== "/")) && (
                  <Stack direction="row" alignItems="center" sx={{ px: { xs: 2, md: 3 }, pb: { xs: 1, md: 0 }, pt: { md: 3 } }}>
                    {desktop && heading}
                    {currentView && (
                      <Stack
                        component="nav"
                        aria-label={t("nav.calendarViews")}
                        direction="row"
                        sx={{ width: { xs: "100%", md: "auto" } }}
                      >
                        {calendarViews.map((view) => (
                          <Button
                            key={view}
                            component={Link}
                            to={"/" + view + location.search}
                            aria-current={view === currentView ? "page" : undefined}
                            variant={view === currentView ? "contained" : "outlined"}
                            disableElevation
                            sx={{
                              minHeight: 44, minWidth: 0, px: { xs: 0.5, md: 2 },
                              borderRadius: "0px", flex: { xs: 1, md: "none" }, overflowWrap: "anywhere",
                              "&:first-of-type": { borderRadius: "12px 0 0 12px" },
                              "&:last-of-type": { borderRadius: "0 12px 12px 0" },
                              "& + a": { ml: "-1px" }, "&:focus-visible": { zIndex: 1 },
                            }}
                          >
                            {t("nav." + view + "Short")}
                          </Button>
                        ))}
                      </Stack>
                    )}
                  </Stack>
                )}
                <ChunkErrorBoundary resetKey={location.pathname}>
                  <Suspense fallback={<PageLoadingFallback />}>
                  <Routes>
                    <Route
                      path="/reminders"
                      element={
                        <ReminderPage getReminders={() => remindersRef.current} reminders={reminders} setReminders={handleSetReminders} showToast={showSessionToast} />
                      }
                    />
                    <Route
                      path="/day"
                      element={
                        <TodayPage
                          ensureTasksLoaded={ensureTasksLoaded}
                          getTasks={() => tasksRef.current}
                          tasks={pageTasks}
                          setTasks={handleSetTasks}
                          onTaskDialogVisibilityChange={handleTaskDialogVisibilityChange}
                          showToast={showSessionToast}
                          reloadTasks={reloadChangedTasks}
                        />
                      }
                    />
                    <Route path="/plan" element={<Navigate replace to="/" />} />
                    <Route
                      path="/"
                      element={new URLSearchParams(location.search).get("date") ? <Navigate replace to={"/day" + location.search} /> :
                        <PlanPage tasksIncomplete={tasksIncomplete} ensureTasksLoaded={ensureTasksLoaded} reviewIsDue={reviewIsDue} onReviewClose={closeReview}
                          getTasks={() => tasksRef.current}
                          tasks={pageTasks}
                          setTasks={handleSetTasks}
                          onTaskDialogVisibilityChange={setTaskDialogOpen}
                          showToast={showSessionToast}
                          reloadTasks={reloadChangedTasks}
                        />
                      }
                    />
                    <Route
                      path="/week"
                      element={
                        <WeekPage
                          tasks={pageTasks}
                          getTasks={() => tasksRef.current}
                          setTasks={handleSetTasks}
                          onTaskDialogVisibilityChange={handleTaskDialogVisibilityChange}
                          showToast={showSessionToast}
                          reloadTasks={reloadChangedTasks}
                        />
                      }
                    />
                    <Route
                      path="/month"
                      element={
                        <MonthPage
                          ensureTasksLoaded={ensureTasksLoaded}
                          getTasks={() => tasksRef.current}
                          tasks={pageTasks}
                          setTasks={handleSetTasks}
                          onTaskDialogVisibilityChange={handleTaskDialogVisibilityChange}
                          showToast={showSessionToast}
                          reloadTasks={reloadChangedTasks}
                        />
                      }
                    />
                    <Route path="/stats" element={<StatsPage tasks={pageTasks} />} />
                    <Route path="/help" element={<HelpPage />} />
                    <Route path="/admin/email" element={<AdminEmailPage />} />
                    <Route
                      path="/settings/*"
                      element={
                        <SettingsPage
                          saveRepeatTimes={saveRepeatTimes}
                          repeatFailed={repeatFailed}
                          savingRepeat={savingRepeat}
                          setTasks={handleSetTasks}
                          onTaskDialogVisibilityChange={setTaskDialogOpen}
                          ensureTasksLoaded={ensureTasksLoaded}
                          getTasks={() => tasksRef.current}
                          tasks={pageTasks}
                          onImportSuccess={() => void reloadChangedTasks()}
                          showToast={showSessionToast}
                          installPrompt={installPrompt}
                          onInstallPromptConsumed={() => setInstallPrompt(null)}
                          firstWindowOpen={!!firstWindow}
                          onChooseAgain={() => setFirstWindow("manual")}
                          onLogout={handleLogout}
                          signOutFailed={signOutFailed}
                          onOpenReleaseHistory={username ? openReleaseHistory : undefined}
                          avatarUrl={avatarUrl}
                          onAvatarChange={setAvatarUrl}
                        />
                      }
                    />
                  </Routes>
                  </Suspense>
                </ChunkErrorBoundary>
              </Box>
            </Container>
          </Box>
      </Box>

      <Paper
        className="mobile-bottom-navigation"
        style={taskDialogOpen ? { display: "none" } : undefined}
        elevation={8}
        sx={{
          display: { xs: "block", md: "none" },
          position: "fixed",
          bottom: 0,
          left: 0,
          right: 0,
          zIndex: mobileNavZIndex,
          width: "100%",
          maxWidth: "100vw",
          borderTopLeftRadius: 0,
          borderTopRightRadius: 0,
          overflow: "hidden",
          pointerEvents: "auto",
          boxShadow: 1,
          paddingBottom: "min(env(safe-area-inset-bottom), 12px)",
        }}
      >
        <BottomNavigation
          className="mobile-bottom-navigation-bar"
          showLabels
          value={activePath}
          aria-label={t("nav.mobileNavigation")}
          sx={{
            position: "relative",
            zIndex: mobileNavZIndex,
            pointerEvents: "auto",
            width: "100%",
            minHeight: 64,
            height: "auto",
            overflowX: "hidden",
          }}
        >
          {navigationItems.map((item) => (
            <BottomNavigationAction
              key={item.id}
              id={`${item.id}-mobile`}
              aria-current={activePath === item.to ? "page" : undefined}
              component={Link}
              to={item.to}
              value={item.to}
              label={item.label}
              icon={item.icon}
              sx={{
                flex: 1,
                minWidth: 0,
                maxWidth: "none",
                px: 0.25,
                "& .MuiSvgIcon-root": {
                  fontSize: 21,
                },
                "&.Mui-selected": {
                  "& .MuiBottomNavigationAction-label": { fontWeight: 700 },
                },
              }}
            />
          ))}
        </BottomNavigation>
      </Paper>
      {[toast, draftNotices[0]].map(notice => {
        if (!notice) return null;
        const { options } = notice;
        const draft = options?.copyFallbackText !== undefined;
        const close = () => {
          if (draft) setDraftNotices(current => current.filter(item => item !== notice));
          else setToast(current => current === notice ? { ...notice, open: false } : current);
        };
        return <Snackbar
          key={notice.id}
          open={notice.open}
          autoHideDuration={draft ? null : options?.durationMs ?? 3000}
          onClose={(_, reason) => {
            if (!draft && (reason !== "clickaway" || !options)) close();
          }}
          anchorOrigin={{ vertical: draft ? "top" : "bottom", horizontal: "center" }}
          sx={{ mb: { xs: 9, md: 2 } }}
        >
          <Alert severity={notice.severity} onClose={close}
            action={options && <><Button color="inherit" size="small" onClick={async () => {
              try {
                await options.onAction();
              } catch {
                setCopyFallback(options.copyFallbackText);
              }
              close();
            }}>{options.actionLabel}</Button>
              <IconButton size="small" color="inherit" aria-label={t("common.close")} onClick={close}>
                <CloseIcon fontSize="small" />
              </IconButton>
            </>}
            sx={{ width: "100%", borderRadius: 2.5, boxShadow: 1 }}
          >{notice.message}</Alert>
        </Snackbar>;
      })}
      <Dialog open={copyFallback !== undefined} aria-labelledby="note-copy-failed" fullWidth maxWidth="sm">
        <DialogTitle id="note-copy-failed">{t("note.copyFailed")}</DialogTitle>
        <DialogContent>
          <TextField fullWidth multiline autoFocus margin="dense" label={t("note.unsaved")}
            value={copyFallback ?? ""} slotProps={{ input: { readOnly: true } }}
            onFocus={event => event.target.select()} />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setCopyFallback(undefined)}>{t("common.close")}</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
  return <>
    {releaseNotes}
    {username && !waitingForSetup && !releaseNotesOpen && <MissingEdit key={session} owner={username} reload={reloadTasksFromServer}/>}
    <NotificationSettingsContext.Provider value={{ ...(notifySettings ?? defaultSettings), ...unsavedSettings,
      failed: failedSettings, forgetFailure, save: chooseSettings }}>
      {planner}
      {firstWindow && <FirstWindow owner={username} savedLead={notifySettings?.notifyBefore} empty={firstWindow === "automatic" && taskStatus === "empty"}
        install={installPrompt ? () => { void installPrompt.prompt(); setInstallPrompt(null); } : undefined}
        onFinish={finishFirstWindow} />}
    </NotificationSettingsContext.Provider>
  </>;
}
