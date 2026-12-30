// INPUT: account/session actions, task list, import hooks, install prompt state, and avatar state
// OUTPUT: Settings page for account, language, install, import, export, and profile photo workflows
// EFFECT: Centralizes planner account and utility actions outside the main navigation shell
import { type FormEvent, useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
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
import CameraAltRoundedIcon from "@mui/icons-material/CameraAltRounded";
import DeleteRoundedIcon from "@mui/icons-material/DeleteRounded";
import ExpandMoreRoundedIcon from "@mui/icons-material/ExpandMoreRounded";
import FileDownloadRoundedIcon from "@mui/icons-material/FileDownloadRounded";
import InstallMobileRoundedIcon from "@mui/icons-material/InstallMobileRounded";
import LanguageRoundedIcon from "@mui/icons-material/LanguageRounded";
import LogoutRoundedIcon from "@mui/icons-material/LogoutRounded";
import MenuBookRoundedIcon from "@mui/icons-material/MenuBookRounded";
import UploadFileRoundedIcon from "@mui/icons-material/UploadFileRounded";
import { useTranslation } from "react-i18next";

import { currentPushEndpoint } from "../app/pushNotifications";
import { NotificationsCard } from "../components/NotificationsCard";
import { AiKeyCard } from "../components/AiKeyCard";
import { AppearanceCard } from "../components/AppearanceCard";
import { TimeZoneCard } from "../components/TimeZoneCard";
import { TrainingCard } from "../components/TrainingCard";
import { RecentlyDeletedCard } from "../components/RecentlyDeletedCard";
import { AdminRestore } from "../components/AdminRestore";
import { RoutineReviewDialog } from "../components/RoutineReviewDialog";
import dayjs from "dayjs";
import { isRecurringTask, listReviewTasks } from "../app/tasks";
import type { Task } from "../types";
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
} from "../app/storage";
import { useCalendarImport } from "../components/useCalendarImport";
import { saveCalendarBatch } from "../app/ics";
import { ExportIcsDialog } from "../components/ExportIcsDialog";
import { SyllabusImportDialog } from "./SyllabusImportDialog";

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

export function SettingsPage({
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
  avatarUrl,
  onAvatarChange,
}: SettingsPageProps) {
  const { t, i18n } = useTranslation();
  const [review, setReview] = useState<Task[]>();
  const hasRepeats = tasks.some(isRecurringTask);
  const importButtonRef = useRef<HTMLButtonElement>(null);
  const calendar = useCalendarImport({ importButtonRef, getTasks, ensureTasksLoaded, showToast,
    async save(items) {
      const complete = await saveCalendarBatch(items);
      onImportSuccess();
      return complete;
    },
  });

  useEffect(() => {
    onTaskDialogVisibilityChange?.(!!review || calendar.open);
    return () => onTaskDialogVisibilityChange?.(false);
  }, [review, calendar.open, onTaskDialogVisibilityChange]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const [installFallback, setInstallFallback] = useState<string | null>(null);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [syllabusImportOpen, setSyllabusImportOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [switchOpen, setSwitchOpen] = useState(false);
  const [savedAccounts, setSavedAccounts] = useState<SavedAccount[]>(() => getSavedAccounts());
  const accountBusy = useSyncExternalStore(subscribeToAccountChanges, isAccountBusy);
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
  const [lastAdmin, setLastAdmin] = useState<string | null>(null);
  useEffect(() => {
    if (signedInUsername || !recoveryOwner) setLastAdmin(isAdmin ? signedInUsername : null);
  }, [signedInUsername, recoveryOwner, isAdmin]);
  const showAdmin = signedInUsername ? isAdmin : !!recoveryOwner && recoveryOwner === lastAdmin;

  function handleLanguageToggle() {
    void i18n.changeLanguage(currentLanguage === "en" ? "zh" : "en");
  }

  useEffect(() => {
    if (!signedInUsername) return;
    let cancelled = false;
    const generation = getAuthGeneration();
    setTraining(undefined);
    const current = () => !cancelled && generation === getAuthGeneration() && signedInUsername === getUsername();

    async function loadUserProfile() {
      const response = await fetch(`${API_URL}/user/me`, { credentials: "include" });
      if (!response.ok) throw new Error();
      const data = await response.json();
      if (!current()) return;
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

  return (
    <Box sx={{ px: { xs: 2, md: 3 }, pt: { md: 3 }, pb: 3 }}>
      {review && <RoutineReviewDialog tasks={review} mode="all" getTasks={getTasks} setTasks={setTasks} showToast={showToast}
        onExited={() => setReview(undefined)}/>}
      <Stack spacing={2.5}>
        <Typography variant="h4" fontWeight={800}>
          {t("settings.title")}
        </Typography>

        <Card variant="outlined">
          <CardContent>
            <Stack spacing={2}>
              <Typography variant="h6">{t("settings.account.title")}</Typography>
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
                      sx={{ position: "absolute", bottom: -4, right: -4, bgcolor: "background.paper", border: "1px solid", borderColor: "divider", boxShadow: 1 }}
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
                <Stack spacing={0.5}>
                  <Chip label={t("settings.account.username", { username })} sx={{ alignSelf: "flex-start" }} />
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
                <Button variant="contained" startIcon={<LogoutRoundedIcon />} disabled={accountBusy} onClick={onLogout}>
                  {t("nav.logout")}
                </Button>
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
              {showAdmin && (
                <Accordion variant="outlined">
                  <AccordionSummary expandIcon={<ExpandMoreRoundedIcon />}>
                    <Typography fontWeight={700}>{t("settings.admin.emailBroadcast.title")}</Typography>
                  </AccordionSummary>
                  <AccordionDetails>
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
                  </AccordionDetails>
                </Accordion>
              )}
              {showAdmin && <AdminRestore key={username} username={username} reload={onImportSuccess}/>}
            </Stack>
          </CardContent>
        </Card>

        {recoveryOwner && <TrainingCard key={recoveryOwner} owner={recoveryOwner}
          initial={training?.owner === recoveryOwner ? training.enabled : undefined}/>}
        <RecentlyDeletedCard username={username} isAdmin={isAdmin} reload={onImportSuccess} showToast={showToast}/>

        {recoveryOwner && saveRepeatTimes && <TimeZoneCard key={`zone:${recoveryOwner}`} save={saveRepeatTimes} pending={savingRepeat} failed={repeatFailed} />}
        {recoveryOwner && <NotificationsCard key={`notifications:${recoveryOwner}`} owner={recoveryOwner} />}
        {recoveryOwner && <AiKeyCard key={`ai-key:${recoveryOwner}`} owner={recoveryOwner} />}
        <Card variant="outlined">
          <CardContent>
            <Box component="form" onSubmit={handleSaveEmail}>
              <Stack spacing={2}>
                <Typography variant="h6">{t("settings.email.title")}</Typography>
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

        <Card variant="outlined">
          <CardContent>
            <Stack spacing={1} alignItems="flex-start">
              <Typography variant="h6">{t("routineReview.card")}</Typography>
              <Typography>{t(hasRepeats ? "routineReview.description" : "routineReview.empty")}</Typography>
              <Button variant="outlined" disabled={!hasRepeats} onClick={() => setReview(listReviewTasks(getTasks(), dayjs().format("YYYY-MM-DD"), "all"))}>{t("routineReview.review")}</Button>
            </Stack>
          </CardContent>
        </Card>

        <AppearanceCard />

        <Card variant="outlined">
          <CardContent>
            <Stack spacing={2}>
              <Typography variant="h6">{t("settings.language.title")}</Typography>
              <Typography color="text.secondary">
                {t("settings.language.current", {
                  language: currentLanguage === "en" ? "English" : "中文",
                })}
              </Typography>
              <Button id="language-switch-settings" data-onboarding="language-switch-button" variant="outlined" startIcon={<LanguageRoundedIcon />} onClick={handleLanguageToggle}>
                {currentLanguage === "en" ? "中文" : "English"}
              </Button>
            </Stack>
          </CardContent>
        </Card>

        <Card variant="outlined">
          <CardContent>
            <Stack spacing={2}>
              <Typography variant="h6">{t("settings.install.title")}</Typography>
              {installFallback && <Alert severity="info" sx={{ whiteSpace: "pre-line" }}>{installFallback}</Alert>}
              <Button id="install-web-app-settings" data-onboarding="download-app-button" variant="outlined" startIcon={<InstallMobileRoundedIcon />} onClick={handleInstallApp}>
                {t("settings.install.action")}
              </Button>
            </Stack>
          </CardContent>
        </Card>

        <Card variant="outlined">
          <CardContent>
            <Stack spacing={2}>
              <Typography variant="h6">{t("settings.import.title")}</Typography>
              <Stack direction={{ xs: "column", sm: "row" }} spacing={1}>
                <Button variant="outlined" ref={importButtonRef} disabled={calendar.busy} startIcon={<UploadFileRoundedIcon />} onClick={() => fileInputRef.current?.click()}>
                  {t("today.importIcs")}
                </Button>
                <Button variant="outlined" startIcon={<MenuBookRoundedIcon />} onClick={() => setSyllabusImportOpen(true)}>
                  {t("syllabus.importButton")}
                </Button>
              </Stack>
              <input
                ref={fileInputRef}
                hidden
                type="file"
                accept=".ics,text/calendar"
                aria-label={t("today.importIcsInput")}
                onChange={(event) => {
                  void calendar.read(event.currentTarget.files?.[0] ?? null);
                  event.currentTarget.value = "";
                }}
              />
            </Stack>
          </CardContent>
        </Card>

        <Card variant="outlined">
          <CardContent>
            <Stack spacing={2}>
              <Typography variant="h6">{t("settings.export.title")}</Typography>
              <Button variant="outlined" startIcon={<FileDownloadRoundedIcon />} onClick={() => setExportOpen(true)}>
                {t("today.exportIcs")}
              </Button>
            </Stack>
          </CardContent>
        </Card>
      </Stack>

      {calendar.dialog}
      <SyllabusImportDialog
        getTasks={getTasks}
        open={syllabusImportOpen}
        onClose={() => setSyllabusImportOpen(false)}
        onImportSuccess={onImportSuccess}
        showToast={showToast}
      />
      <ExportIcsDialog open={exportOpen} onClose={() => setExportOpen(false)} tasks={tasks} />
      <Dialog open={switchOpen} onClose={handleSwitchDialogClose} fullWidth maxWidth="sm">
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
