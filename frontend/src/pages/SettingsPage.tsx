// INPUT: account/session actions, task list, import hooks, install prompt state, and avatar state
// OUTPUT: Settings page for account, language, install, import, export, and profile photo workflows
// EFFECT: Centralizes planner account and utility actions outside the main navigation shell
import { type FormEvent, type MouseEvent, useContext, useLayoutEffect, useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import {
  useMediaQuery,
  ListItemButton,
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Alert,
  Avatar,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  IconButton,
  Stack,
  Switch,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import { Link, useLocation, useNavigate } from "react-router-dom";
import ArrowBackRoundedIcon from "@mui/icons-material/ArrowBackRounded";
import ChevronRightRoundedIcon from "@mui/icons-material/ChevronRightRounded";
import NotificationsRoundedIcon from "@mui/icons-material/NotificationsRounded";
import PublicRoundedIcon from "@mui/icons-material/PublicRounded";
import TaskAltRoundedIcon from "@mui/icons-material/TaskAltRounded";
import AutoAwesomeRoundedIcon from "@mui/icons-material/AutoAwesomeRounded";
import AdminPanelSettingsRoundedIcon from "@mui/icons-material/AdminPanelSettingsRounded";
import { LookContext } from "../app/lookContext";
import { here, zoneName } from "../app/timeZones";
import CameraAltRoundedIcon from "@mui/icons-material/CameraAltRounded";
import DeleteRoundedIcon from "@mui/icons-material/DeleteRounded";
import ExpandMoreRoundedIcon from "@mui/icons-material/ExpandMoreRounded";
import InstallMobileRoundedIcon from "@mui/icons-material/InstallMobileRounded";
import LanguageRoundedIcon from "@mui/icons-material/LanguageRounded";
import HistoryRoundedIcon from "@mui/icons-material/HistoryRounded";
import LogoutRoundedIcon from "@mui/icons-material/LogoutRounded";
import { useTranslation } from "react-i18next";

import { RELEASE_NOTES } from "../app/releaseNotes";
import { currentPushEndpoint } from "../app/pushNotifications";
import { useDeviceNotifications } from "../components/useDeviceNotifications";
import { NotificationsCard } from "../components/NotificationsCard";
import { AiKeyCard } from "../components/AiKeyCard";
import { AppearanceCard, LanguageSwitch } from "../components/AppearanceCard";
import { TimeZoneCard } from "../components/TimeZoneCard";
import { TrainingCard } from "../components/TrainingCard";
import { AdminRestore } from "../components/AdminRestore";
import type { Task } from "../types";
import { TaskSettings } from "../components/TaskSettings";
import {
  type SavedAccount,
  addSavedAccount,
  getSavedAccounts,
  getAuthGeneration,
  getLastSignInGeneration,
  getSwitchToken,
  getUsername,
  getRecoveryUsername,
  isAdminUser,
  removeSavedAccount,
  beginAccountChange,
  isAccountBusy,
  subscribeToAccountChanges,
  passwordChanged,
  pauseTaskSync,
  resumeTaskSync,
  removeStoredProfile,
  saveSwitchedProfile,
  hasSignOutMark,
  stampRemaining,
  waitForOtherLogout,
} from "../app/storage";

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

type SettingsPageProps = {
  saveRepeatTimes?: (mode: "keep" | "follow") => Promise<void>;
  savingRepeat?: "keep" | "follow";
  repeatFailed?: boolean;
  tasks: Task[];
  setTasks: (tasks: Task[]) => void;
  onTaskDialogVisibilityChange?: (open: boolean) => void;
  getTasks: () => Task[];
  ensureTasksLoaded: () => Promise<boolean>;
  onImportSuccess: () => void;
  showToast: (msg: string, severity: "success" | "error" | "info" | "warning") => void;
  installPrompt: BeforeInstallPromptEvent | null;
  onInstallPromptConsumed: () => void;
  onLogout: () => void;
  signOutFailed?: boolean;
  firstWindowOpen?: boolean;
  onChooseAgain?: () => void;
  onOpenReleaseHistory?: (event: MouseEvent<HTMLElement>) => void;
  avatarUrl: string | null;
  onAvatarChange: (url: string | null) => void;
};

const API_URL = import.meta.env.VITE_API_URL || "/api";

function subscribeToProfileChanges(refresh: () => void) {
  window.addEventListener("storage", refresh);
  window.addEventListener("tasktide-profile-cleared", refresh);
  return () => {
    window.removeEventListener("storage", refresh);
    window.removeEventListener("tasktide-profile-cleared", refresh);
  };
}

export function SettingsPage(props: SettingsPageProps) {
  const owner = useSyncExternalStore(subscribeToProfileChanges, getRecoveryUsername);
  const [lastOwner, setLastOwner] = useState(owner);
  if (owner && owner !== lastOwner) setLastOwner(owner);
  return <SettingsTopics key={owner || lastOwner} {...props} />;
}

function SettingsTopics({
  saveRepeatTimes,
  savingRepeat,
  repeatFailed = false,
  tasks,
  getTasks,
  setTasks,
  onTaskDialogVisibilityChange,
  ensureTasksLoaded,
  onImportSuccess,
  showToast,
  installPrompt,
  onInstallPromptConsumed,
  onLogout,
  signOutFailed,
  onOpenReleaseHistory,
  firstWindowOpen = false,
  onChooseAgain,
  avatarUrl,
  onAvatarChange,
}: SettingsPageProps) {
  const { t, i18n } = useTranslation();
  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const [installFallback, setInstallFallback] = useState<string | null>(null);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [switchOpen, setSwitchOpen] = useState(false);
  const [savedAccounts, setSavedAccounts] = useState<SavedAccount[]>(() => getSavedAccounts());
  const accountBusy = useSyncExternalStore(subscribeToAccountChanges, isAccountBusy);
  const logoutButton = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    if (!accountBusy) {
      const button = logoutButton.current;
      if (button && (document.activeElement === document.body || document.activeElement === button)) button.focus();
      logoutButton.current = null;
    }
  }, [accountBusy]);
  const [switchError, setSwitchError] = useState("");
  const [failedAccount, setFailedAccount] = useState("");
  const [addAccountOpen, setAddAccountOpen] = useState(false);
  const [addUsername, setAddUsername] = useState("");
  const [addPassword, setAddPassword] = useState("");
  const [addError, setAddError] = useState("");
  const [addLoading, setAddLoading] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [email, setEmail] = useState("");
  const [savedEmail, setSavedEmail] = useState("");
  const [emailPassword, setEmailPassword] = useState("");
  const emailChanged = email.trim() !== savedEmail;
  const [cleanup, setCleanup] = useState<{ owner: string; enabled: boolean }>();
  const [savingCleanup, setSavingCleanup] = useState(false);
  const cleanupHelpId = useId();
  const [training, setTraining] = useState<{ owner: string | null; enabled: boolean | null }>();
  const [emailNotifications, setEmailNotifications] = useState(false);
  const [emailError, setEmailError] = useState("");
  const [broadcastSubject, setBroadcastSubject] = useState("");
  const [broadcastHtml, setBroadcastHtml] = useState("");
  const [broadcastStatus, setBroadcastStatus] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const currentLanguage = i18n.resolvedLanguage?.startsWith("zh") ? "zh" : "en";
  const signedInUsername = useSyncExternalStore(subscribeToProfileChanges, getUsername);
  const recoveryOwner = useSyncExternalStore(subscribeToProfileChanges, getRecoveryUsername) || signedInUsername;
  const username = recoveryOwner || t("settings.account.unknownUser");
  const isAdmin = isAdminUser();
  async function changeCleanup(enabled: boolean) {
    if (savingCleanup || !signedInUsername || signedInUsername !== getUsername()) return;
    const generation = getAuthGeneration();
    setSavingCleanup(true);
    try {
      const response = await fetch(API_URL + "/user/cleanup", { method: "PUT", credentials: "include",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ enabled }) });
      if (!response.ok || (await response.json()).enabled !== enabled) throw new Error();
      if (generation !== getAuthGeneration() || signedInUsername !== getUsername()) return;
      setCleanup({ owner: signedInUsername, enabled });
      onImportSuccess();
    } catch {
      if (generation === getAuthGeneration()) showToast(t("restore.failed"), "error");
    } finally {
      setSavingCleanup(false);
    }
  }
  const [lastAdmin, setLastAdmin] = useState<string | null>(null);
  useEffect(() => {
    if (signedInUsername || !recoveryOwner) setLastAdmin(isAdmin ? signedInUsername : null);
  }, [signedInUsername, recoveryOwner, isAdmin]);
  const showAdmin = signedInUsername ? isAdmin : !!recoveryOwner && recoveryOwner === lastAdmin;

  useEffect(() => {
    if (!signedInUsername) {
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setEmailPassword("");
      setAddPassword("");
      return;
    }
    let cancelled = false;
    const generation = getAuthGeneration();
    setTraining(undefined);
    setCleanup(undefined);
    const current = () => !cancelled && generation === getAuthGeneration() && signedInUsername === getUsername();

    async function loadUserProfile() {
      const response = await fetch(`${API_URL}/user/me`, { credentials: "include" });
      if (!response.ok) throw new Error();
      const data = await response.json();
      if (!current()) return;
      if (signedInUsername && data.username === signedInUsername && typeof data.cleanupEnabled === "boolean") {
        setCleanup({ owner: signedInUsername, enabled: data.cleanupEnabled });
      }
      setTraining({ owner: signedInUsername, enabled: (!data.username || data.username === signedInUsername)
        && typeof data.shareTraining === "boolean" ? data.shareTraining : null });
      setEmail(data.email ?? "");
      setSavedEmail(data.email ?? "");
      setEmailPassword("");
      setEmailNotifications(Boolean(data.emailNotifications));
    }

    void loadUserProfile().catch(() => {
      if (current()) setTraining({ owner: signedInUsername, enabled: null });
    });

    return () => {
      cancelled = true;
    };
  }, [signedInUsername]);

  function handleInstallApp() {
    if (installPrompt) {
      void installPrompt.prompt();
      onInstallPromptConsumed();
      return;
    }

    setInstallFallback(
      /iPad|iPhone|iPod/.test(navigator.userAgent)
        ? t("nav.installFallback.ios")
        : t("nav.installFallback.other")
    );
  }

  async function handleChangePassword(event: FormEvent) {
    event.preventDefault();
    setPasswordError("");

    if (newPassword !== confirmPassword) {
      setPasswordError(t("settings.account.passwordMismatch"));
      return;
    }

    if (!signedInUsername) return;
    const finish = beginAccountChange("password");
    if (!finish) return;
    let success = false;
    try {
      const generation = getAuthGeneration();
      const endpoint = await currentPushEndpoint().catch(() => undefined);
      if (!signedInUsername || signedInUsername !== getUsername() || generation !== getAuthGeneration()) return;
      const response = await fetch(`${API_URL}/user/password`, {
        method: "PUT",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword, endpoint }),
      });
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        setPasswordError(data.error || t("settings.account.passwordUpdateFailed"));
        return;
      }

      passwordChanged(signedInUsername, data.switchToken);
      success = true;
      if (data.switchToken) setSavedAccounts([{ username: signedInUsername, switchToken: data.switchToken }]);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      showToast(t(data.switchToken ? "settings.account.passwordUpdated" : "settings.account.passwordUpdatedLegacy"), "success");
    } catch {
      setPasswordError(t("settings.account.passwordUpdateFailed"));
    } finally {
      finish(success);
    }
  }

  async function handleSwitchAccount(username: string) {
    const finish = beginAccountChange("switch");
    if (!finish) return;
    setSwitchError("");
    setFailedAccount("");
    let switched = false;

    const generation = getLastSignInGeneration();
    const switchToken = getSwitchToken(username) ?? "";
    pauseTaskSync();

    try {
      while (stampRemaining()) await waitForOtherLogout();
      if (recoveryOwner && hasSignOutMark(recoveryOwner)) return;
      const response = await fetch(`${API_URL}/account-switch`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, switchToken }),
      });
      if (response.ok) {
        switched = true;
        pauseTaskSync(true);
        const data = await response.json().catch(() => ({}));
        const current = generation === getLastSignInGeneration();
        if (current) saveSwitchedProfile(data.username, data.role);
        else removeStoredProfile();
        return;
      }
      if (generation === getLastSignInGeneration()) {
        if (response.status === 401 || response.status === 403) {
          setSwitchError(t("settings.account.sessionExpired", { username }));
          setFailedAccount(username);
        } else {
          setSwitchError(t("settings.account.switchFailed"));
        }
      }
    } catch {
      if (generation === getLastSignInGeneration()) setSwitchError(t("settings.account.switchFailed"));
    } finally {
      if (switched) window.location.reload();
      else {
        finish(false);
        resumeTaskSync();
      }
    }
  }

  async function handleAddAccount(event: FormEvent) {
    event.preventDefault();
    setAddError("");
    setAddLoading(true);
    const generation = getAuthGeneration();

    try {
      const response = await fetch(`${API_URL}/account-token`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: addUsername, password: addPassword }),
      });
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        setAddError(data.error || t("settings.account.addFailed"));
        setAddLoading(false);
        return;
      }

      if (generation !== getAuthGeneration()) return;
      addSavedAccount(data.username, data.switchToken ?? "");
      for (const conn of data.newConnections ?? []) {
        addSavedAccount(conn.username, conn.switchToken);
      }
      setSavedAccounts(getSavedAccounts());
      setAddUsername("");
      setAddPassword("");
      setAddAccountOpen(false);
    } catch {
      setAddError(t("settings.account.addFailed"));
    } finally {
      setAddLoading(false);
    }
  }

  function handleRemoveAccount(username: string) {
    removeSavedAccount(username);
    setSavedAccounts(getSavedAccounts());
    if (failedAccount === username) {
      setSwitchError("");
      setFailedAccount("");
    }
  }

  async function handleAvatarFile(file: File | null) {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      showToast(t("settings.account.avatar.invalidFormat"), "error");
      return;
    }

    setAvatarUploading(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const img = new Image();
          img.onload = () => {
            const size = 200;
            const canvas = document.createElement("canvas");
            canvas.width = size;
            canvas.height = size;
            const ctx = canvas.getContext("2d")!;
            const scale = Math.max(size / img.width, size / img.height);
            const w = img.width * scale;
            const h = img.height * scale;
            ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
            resolve(canvas.toDataURL("image/jpeg", 0.85));
          };
          img.onerror = reject;
          img.src = reader.result as string;
        };
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });

      if (dataUrl.length > 262144) {
        showToast(t("settings.account.avatar.tooLarge"), "error");
        return;
      }

      const res = await fetch(`${API_URL}/user/avatar`, {
        method: "PUT",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ avatar: dataUrl }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({})) as { error?: string };
        showToast(data.error ?? t("settings.account.avatar.tooLarge"), "error");
        return;
      }

      onAvatarChange(dataUrl);
      showToast(t("settings.account.avatar.updated"), "success");
    } catch {
      showToast(t("settings.account.avatar.invalidFormat"), "error");
    } finally {
      setAvatarUploading(false);
    }
  }

  async function handleRemoveAvatar() {
    setAvatarUploading(true);
    try {
      await fetch(`${API_URL}/user/avatar`, {
        method: "PUT",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ avatar: null }),
      });
      onAvatarChange(null);
      showToast(t("settings.account.avatar.removed"), "success");
    } finally {
      setAvatarUploading(false);
    }
  }

  async function handleSaveEmail(event: FormEvent) {
    event.preventDefault();
    setEmailError("");

    const response = await fetch(`${API_URL}/user/email`, {
      method: "PUT",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(emailChanged ? { email, emailNotifications, currentPassword: emailPassword } : { emailNotifications }),
    });
    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      if (data.error === "Current password is required to change the email address") {
        setEmailError(t("settings.email.passwordRequired"));
      } else if (data.error === "Invalid current password") {
        setEmailError(t("settings.email.passwordInvalid"));
      } else {
        setEmailError(data.error || t("settings.email.saveFailed"));
      }
      return;
    }

    setSavedEmail(email.trim());
    setEmailPassword("");
    showToast(t("settings.email.saved"), "success");
  }

  async function handleEmailBroadcast(event: FormEvent) {
    event.preventDefault();
    setBroadcastStatus("sending");
    try {
      const response = await fetch(`${API_URL}/admin/email-broadcast`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subject: broadcastSubject, html: broadcastHtml }),
      });
      if (!response.ok) throw new Error();
      await response.json() as { sent: number };
      setBroadcastStatus("sent");
      setBroadcastSubject("");
      setBroadcastHtml("");
    } catch {
      setBroadcastStatus("error");
    }
  }

  function handleSwitchDialogClose() {
    setSwitchOpen(false);
    setSwitchError("");
    setFailedAccount("");
    setAddAccountOpen(false);
    setAddUsername("");
    setAddPassword("");
    setAddError("");
    setAddLoading(false);
  }

  const { choice } = useContext(LookContext);
  const desktop = useMediaQuery("(min-width:900px)");
  const location = useLocation();
  const navigate = useNavigate();
  const device = useDeviceNotifications(recoveryOwner, !firstWindowOpen);
  const status = device.state === "enableError" || device.state === "disableError" ? "unconfirmed" : device.state;
  const topics = [
    { id: "account", name: t("settings.account.title"), detail: t("settings.topics.account", { username }), icon: <Avatar src={avatarUrl || undefined} sx={{ bgcolor: "primary.main", color: "primary.contrastText" }}>{username[0]?.toUpperCase()}</Avatar> },
    { id: "notifications", name: t("settings.notifications.title"), detail: t("settings.topics." + status), icon: <NotificationsRoundedIcon /> },
    { id: "look", name: t("settings.topics.look"), detail: t("settings.appearance." + choice) + " · " + (currentLanguage === "en" ? "English" : "中文"), icon: <LanguageRoundedIcon /> },
    { id: "time-zone", name: t("notifications.zoneTitle"), detail: here ? zoneName(here, i18n.language) : t("notifications.zoneUnknown"), icon: <PublicRoundedIcon /> },
    { id: "tasks", name: t("settings.topics.tasks"), detail: t("settings.topics.taskDetail"), icon: <TaskAltRoundedIcon /> },
    { id: "ai", name: t("settings.topics.ai"), detail: t("settings.topics.aiDetail"), icon: <AutoAwesomeRoundedIcon /> },
    { id: "install", name: t("settings.install.action"), detail: t("settings.topics.install"), icon: <InstallMobileRoundedIcon /> },
    ...(showAdmin ? [{ id: "admin", name: t("settings.account.role.admin"), detail: t("settings.topics.admin"), icon: <AdminPanelSettingsRoundedIcon /> }] : []),
  ];
  const updates = { id: "updates", name: t("release.toolbar"), detail: RELEASE_NOTES[0]?.version, icon: <HistoryRoundedIcon /> };
  const path = location.pathname.replace(/^\/settings\/?/, "").replace(/\/$/, "");
  const topic = topics.find(item => item.id === (path || (desktop ? "account" : "")));
  const legacy = location.hash === "#ai-key" ? "ai" : location.hash === "#notifications" ? "notifications" : null;
  useEffect(() => {
    if (legacy) navigate("/settings/" + legacy, { replace: true });
    else if (path && !topic?.id && location.pathname.startsWith("/settings/")) navigate("/settings", { replace: true });
  }, [legacy, navigate, path, topic?.id, location.pathname]);
  const heading = useRef<HTMLHeadingElement>(null);
  const list = useRef<HTMLElement>(null);
  const previous = useRef("");
  const scroll = useRef(0);
  const listKey = useRef<string | undefined>(undefined);
  useLayoutEffect(() => {
    if (path && topic?.id) {
      previous.current = path;
      heading.current?.focus({ preventScroll: true });
      window.scrollTo(0, 0);
    } else if (!path && previous.current) {
      list.current?.querySelector<HTMLElement>(`a[href="/settings/${previous.current}"]`)?.focus({ preventScroll: true });
      window.scrollTo(0, scroll.current);
      previous.current = "";
    }
  }, [path, topic?.id]);

  return (
    <Box sx={{ px: { xs: 2, md: 3 }, pt: { md: 3 }, pb: 3, overflowWrap: "anywhere",
      display: "grid", gridTemplateColumns: { xs: "minmax(0, 1fr)", md: "280px minmax(0, 1fr)" }, gap: 2 }}>
      <nav ref={list} hidden={!desktop && !!topic} aria-label={t("settings.title")}>
        <Box sx={{ border: 1, borderColor: "divider", borderRadius: 1, overflow: "hidden", bgcolor: "background.paper" }}>
          {(!desktop && !topic && onOpenReleaseHistory ? [...topics, updates] : topics).map(({ id, name, detail, icon }) => {
            const content = (
              <>
                <Box component="span" aria-hidden="true" sx={{ color: "primary.main", bgcolor: "inset", borderRadius: "50%", width: 40, height: 40, display: "grid", placeItems: "center", flexShrink: 0 }}>{icon}</Box>
                <Box component="span" sx={{ flex: 1, minWidth: 0 }}>
                  <Typography component="span" display="block" fontWeight={700}>{name}</Typography>
                  <Typography component="span" display="block" variant="body2" color="text.secondary">{detail}</Typography>
                </Box>
              </>
            );
            const sx = { minHeight: 56, gap: 1.25, px: 1.5, "& + &": { borderTop: 1, borderColor: "divider" },
              "&.Mui-selected": { bgcolor: "inset" } };
            return id === updates.id ? (
              <ListItemButton key={id} id="settings-updates" component="button" type="button" onClick={onOpenReleaseHistory}
                sx={{ ...sx, width: "100%", textAlign: "start", borderTop: 1, borderColor: "divider" }}>
                {content}
              </ListItemButton>
            ) : (
              <ListItemButton key={id} component={Link} to={"/settings/" + id}
                id={"settings-" + id}
                selected={topic?.id === id} aria-current={topic?.id === id ? "page" : undefined}
                state={{ listKey: location.key }}
                onClick={() => { if (!path) { listKey.current = location.key; scroll.current = window.scrollY; } }}
                sx={sx}>
                {content}
                {!desktop && <ChevronRightRoundedIcon />}
              </ListItemButton>
            );
          })}
        </Box>
        <Stack alignItems="center" sx={{ mt: 1.5, gap: 1 }}>
          <Button startIcon={<LogoutRoundedIcon />} disabled={accountBusy}
            onClick={event => {
              onLogout();
              logoutButton.current = isAccountBusy() ? event.currentTarget : null;
            }}
            sx={{ minHeight: 44 }}>{t("nav.logout")}</Button>
          {signOutFailed && <Typography role="alert" color="error" align="center">{t("settings.account.signOutNeedsConnection")}</Typography>}
          <Typography variant="body2" color="text.secondary" align="center">{t("settings.account.signOutNote")}</Typography>
        </Stack>
      </nav>
      <Box hidden={!topic}>
        {topic && <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 1 }}>
          {!desktop && <IconButton aria-label={t("settings.topics.back")} sx={{ width: 44, height: 44 }}
            onClick={() => listKey.current && location.state?.listKey === listKey.current ? navigate(-1) : navigate("/settings", { replace: true })}>
            <ArrowBackRoundedIcon />
          </IconButton>}
          <Typography component="h2" variant="h6" ref={heading} tabIndex={-1} sx={{ outline: "none" }}>{topic.name}</Typography>
        </Stack>}
        <div hidden={topic?.id !== "account"}>
          <Stack spacing={2}>
            <Card variant="outlined">
              <CardContent>
                <Stack spacing={2}>
                  <Stack direction="row" spacing={2} alignItems="center">
                    <Box sx={{ position: "relative", display: "inline-flex" }}>
                      <Avatar
                        src={avatarUrl || undefined}
                        sx={{ width: 72, height: 72, bgcolor: "primary.main", color: "primary.contrastText", fontSize: "1.75rem", fontWeight: 700 }}
                      >
                        {avatarUrl ? null : (username[0] ?? "?").toUpperCase()}
                      </Avatar>
                      <Tooltip title={t("settings.account.avatar.upload")}>
                        <IconButton
                          size="small"
                          disabled={avatarUploading}
                          onClick={() => avatarInputRef.current?.click()}
                          sx={{ position: "absolute", width: 44, height: 44, bottom: -4, right: -4, bgcolor: "background.paper", border: "1px solid", borderColor: "divider", boxShadow: 1 }}
                        >
                          <CameraAltRoundedIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                      <input
                        ref={avatarInputRef}
                        hidden
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={(e) => { void handleAvatarFile(e.currentTarget.files?.[0] ?? null); e.currentTarget.value = ""; }}
                      />
                    </Box>
                    <Stack spacing={0.5} sx={{ minWidth: 0 }}>
                      <Chip label={t("settings.account.username", { username })} sx={{ alignSelf: "flex-start", height: "auto", minHeight: 32, "& .MuiChip-label": { whiteSpace: "normal" } }} />
                      <Chip
                        label={showAdmin ? t("settings.account.role.admin") : t("settings.account.role.user")}
                        color={showAdmin ? "warning" : "default"}
                        size="small"
                        sx={{ alignSelf: "flex-start" }}
                      />
                      {avatarUrl && (
                        <Button size="small" color="error" onClick={() => void handleRemoveAvatar()} disabled={avatarUploading}>
                          {t("settings.account.avatar.remove")}
                        </Button>
                      )}
                    </Stack>
                  </Stack>
                  <Stack direction={{ xs: "column", sm: "row" }} spacing={1}>
                    <Button variant="outlined" disabled={accountBusy} onClick={() => setSwitchOpen(true)}>
                      {t("settings.account.switchAccount")}
                    </Button>
                    <Button
                      variant="outlined"
                      onClick={() => {
                        setAddAccountOpen(true);
                        setSwitchOpen(true);
                      }}
                    >
                      {t("settings.account.addAccount")}
                    </Button>
                  </Stack>
                  <Accordion variant="outlined">
                    <AccordionSummary expandIcon={<ExpandMoreRoundedIcon />}>
                      <Typography fontWeight={700}>{t("settings.account.changePassword")}</Typography>
                    </AccordionSummary>
                    <AccordionDetails>
                      <Box component="form" onSubmit={handleChangePassword}>
                        <Stack spacing={1.5}>
                          {passwordError && <Alert severity="error">{passwordError}</Alert>}
                          <TextField
                            label={t("settings.account.currentPassword")}
                            type="password"
                            value={currentPassword}
                            onChange={(event) => setCurrentPassword(event.target.value)}
                            required
                          />
                          <TextField
                            label={t("settings.account.newPassword")}
                            type="password"
                            value={newPassword}
                            onChange={(event) => setNewPassword(event.target.value)}
                            required
                          />
                          <TextField
                            label={t("settings.account.confirmPassword")}
                            type="password"
                            value={confirmPassword}
                            onChange={(event) => setConfirmPassword(event.target.value)}
                            required
                          />
                          <Button type="submit" variant="contained" disabled={accountBusy}>
                            {t("settings.account.updatePassword")}
                          </Button>
                        </Stack>
                      </Box>
                    </AccordionDetails>
                  </Accordion>
                </Stack>
              </CardContent>
            </Card>
            <Card variant="outlined">
              <CardContent>
                <Box component="form" onSubmit={handleSaveEmail}>
                  <Stack spacing={2}>
                    <Typography component="h3" variant="h6">{t("settings.email.title")}</Typography>
                    <Typography color="text.secondary">{t("settings.email.description")}</Typography>
                    {emailError && <Alert severity="error">{emailError}</Alert>}
                    <TextField
                      label={t("settings.email.address")}
                      type="email"
                      value={email}
                      onChange={(event) => {
                        setEmail(event.target.value);
                        if (!event.target.value.trim()) {
                          setEmailNotifications(false);
                        }
                      }}
                    />
                    {emailChanged && (
                      <TextField
                        label={t("settings.account.currentPassword")}
                        type="password"
                        autoComplete="current-password"
                        value={emailPassword}
                        onChange={(event) => setEmailPassword(event.target.value)}
                        required
                      />
                    )}
                    <FormControlLabel
                      control={
                        <Switch
                          checked={emailNotifications}
                          disabled={!email.trim()}
                          onChange={(event) => setEmailNotifications(event.target.checked)}
                        />
                      }
                      label={t("settings.email.receive")}
                    />
                    <Button type="submit" variant="contained">
                      {t("common.save")}
                    </Button>
                  </Stack>
                </Box>
              </CardContent>
            </Card>
          </Stack>
        </div>
        <div hidden={topic?.id !== "notifications"}>
          <Stack spacing={2}>
            {recoveryOwner && <NotificationsCard {...device} firstWindowOpen={firstWindowOpen} />}
          </Stack>
        </div>
        <div hidden={topic?.id !== "look"}>
          <Stack spacing={2}>
            <AppearanceCard />

            <Box>
              <Typography component="h3" fontWeight={700} sx={{ mb: 1 }}>{t("settings.language.title")}</Typography>
              <LanguageSwitch />
            </Box>
            <Button variant="outlined" onClick={event => {
              event.currentTarget.focus({ preventScroll: true });
              onChooseAgain?.();
            }}>{t("firstWindow.again")}</Button>
          </Stack>
        </div>
        <div hidden={topic?.id !== "time-zone"}>
          <Stack spacing={2}>
            {recoveryOwner && saveRepeatTimes && <TimeZoneCard key={`zone:${recoveryOwner}`} save={saveRepeatTimes} pending={savingRepeat} failed={repeatFailed} />}
          </Stack>
        </div>
        {topic?.id === "tasks" && cleanup && cleanup.owner === signedInUsername &&
          <Card variant="outlined" sx={{ mb: 2 }}>
            <CardContent>
              <Stack spacing={1} alignItems="flex-start">
                <Typography component="h3" variant="h6">{t("cleanup.title")}</Typography>
                <FormControlLabel label={t("cleanup.switch")} control={<Switch checked={cleanup.enabled}
                  disabled={savingCleanup} onChange={(_, enabled) => void changeCleanup(enabled)}
                  slotProps={{ input: { "aria-describedby": cleanupHelpId } }}/>}/>
                <Typography id={cleanupHelpId} color="text.secondary">{t("cleanup.help")}</Typography>
              </Stack>
            </CardContent>
          </Card>}
        {topic?.id === "tasks" && <TaskSettings username={username} isAdmin={isAdmin} tasks={tasks} getTasks={getTasks} setTasks={setTasks}
          onTaskDialogVisibilityChange={onTaskDialogVisibilityChange} ensureTasksLoaded={ensureTasksLoaded} onImportSuccess={onImportSuccess} showToast={showToast} />}
        <div hidden={topic?.id !== "ai"}>
          <Stack spacing={2}>
            {recoveryOwner && <AiKeyCard active={topic?.id === "ai"} key={`ai-key:${recoveryOwner}`} owner={recoveryOwner} />}
            {recoveryOwner && <TrainingCard active={topic?.id === "ai"} key={recoveryOwner} owner={recoveryOwner}
              initial={training?.owner === recoveryOwner ? training.enabled : undefined}/>}
          </Stack>
        </div>
        <div hidden={topic?.id !== "install"}>
          <Stack spacing={2}>
            <Card variant="outlined">
              <CardContent>
                <Stack spacing={2}>
                  <Typography component="h3" variant="h6">{t("settings.install.title")}</Typography>
                  {installFallback && <Alert severity="info" sx={{ whiteSpace: "pre-line" }}>{installFallback}</Alert>}
                  <Button id="install-web-app-settings" variant="outlined" startIcon={<InstallMobileRoundedIcon />} onClick={handleInstallApp}>
                    {t("settings.install.action")}
                  </Button>
                </Stack>
              </CardContent>
            </Card>
          </Stack>
        </div>
        <div hidden={topic?.id !== "admin"}>
          <Stack spacing={2}>
            {showAdmin && <>
              <Card variant="outlined">
                <CardContent>
                  <Typography component="h3" variant="h6">{t("settings.admin.emailBroadcast.title")}</Typography>
                  <Stack component="form" spacing={2} onSubmit={(event) => void handleEmailBroadcast(event)}>
                    <TextField
                      label={t("settings.admin.emailBroadcast.subject")}
                      value={broadcastSubject}
                      onChange={(event) => setBroadcastSubject(event.target.value)}
                      required
                      fullWidth
                    />
                    <TextField
                      label={t("settings.admin.emailBroadcast.body")}
                      value={broadcastHtml}
                      onChange={(event) => setBroadcastHtml(event.target.value)}
                      required
                      fullWidth
                      multiline
                      minRows={4}
                      placeholder={t("settings.admin.emailBroadcast.bodyPlaceholder")}
                    />
                    {broadcastStatus === "sent" && <Alert severity="success">{t("settings.admin.emailBroadcast.sent")}</Alert>}
                    {broadcastStatus === "error" && <Alert severity="error">{t("settings.admin.emailBroadcast.error")}</Alert>}
                    <Button type="submit" variant="contained" color="warning" disabled={broadcastStatus === "sending"}>
                      {broadcastStatus === "sending" ? t("settings.admin.emailBroadcast.sending") : t("settings.admin.emailBroadcast.send")}
                    </Button>
                  </Stack>
                </CardContent>
              </Card>
              <AdminRestore key={username} username={username} reload={onImportSuccess}/>
            </>}
          </Stack>
        </div>
      </Box>
      <Dialog open={switchOpen && topic?.id === "account"} disableRestoreFocus={topic?.id !== "account"} onClose={handleSwitchDialogClose} fullWidth maxWidth="sm">
        <DialogTitle>{t("settings.account.switchAccount")}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            {savedAccounts.length === 0 ? (
              <Alert severity="info">{t("settings.account.noSavedAccounts")}</Alert>
            ) : (
              <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                {savedAccounts.map(({ username }) => (
                  <Chip
                    key={username}
                    sx={{ minHeight: 44, "& .MuiChip-deleteIcon": { width: 44, height: 44, p: 1.25 } }}
                    label={username}
                    onClick={() => { void handleSwitchAccount(username); }}
                    onDelete={() => handleRemoveAccount(username)}
                    deleteIcon={<DeleteRoundedIcon />}
                    disabled={accountBusy}
                  />
                ))}
              </Stack>
            )}
            {switchError && (
              <Alert
                severity="error"
                action={
                  failedAccount ? (
                    <Button
                      size="small"
                      color="inherit"
                      onClick={() => {
                        setAddUsername(failedAccount);
                        setAddAccountOpen(true);
                      }}
                    >
                      {t("common.reAdd")}
                    </Button>
                  ) : undefined
                }
              >
                {switchError}
              </Alert>
            )}
            <Accordion
              expanded={addAccountOpen}
              onChange={(_, expanded) => setAddAccountOpen(expanded)}
              disableGutters
              elevation={0}
              sx={{ border: 1, borderColor: "divider", borderRadius: 1 }}
            >
              <AccordionSummary expandIcon={<ExpandMoreRoundedIcon />}>
                <Typography variant="body2">{t("settings.account.addAnotherAccount")}</Typography>
              </AccordionSummary>
              <AccordionDetails>
                <Box component="form" onSubmit={(e) => { void handleAddAccount(e); }}>
                  <Stack spacing={1.5}>
                    {addError && <Alert severity="error">{addError}</Alert>}
                    <TextField
                      label={t("settings.account.addUsernameLabel")}
                      value={addUsername}
                      onChange={(e) => setAddUsername(e.target.value)}
                      required
                      autoComplete="username"
                      size="small"
                    />
                    <TextField
                      label={t("settings.account.currentPassword")}
                      type="password"
                      value={addPassword}
                      onChange={(e) => setAddPassword(e.target.value)}
                      required
                      autoComplete="current-password"
                      size="small"
                    />
                    <Button type="submit" variant="contained" disabled={addLoading}>
                      {addLoading ? "…" : t("settings.account.addAndStay")}
                    </Button>
                  </Stack>
                </Box>
              </AccordionDetails>
            </Accordion>
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={handleSwitchDialogClose}>{t("common.close")}</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
