// INPUT: the task list, words to start with, and what to do when the window has closed
// OUTPUT: a window for asking Claude or copying a prompt and reviewing the answer
// EFFECT: Keeps words, step and checked answer per account in the browser; only Confirm changes the task list, in one save
import { useEffect, useMemo, useRef, useState } from "react";
import { Alert, Box, Button, DialogActions, DialogContent, DialogTitle, FormControlLabel, Checkbox, Stack, TextField, Typography, useMediaQuery, useTheme } from "@mui/material";
import CheckRoundedIcon from "@mui/icons-material/CheckRounded";
import ContentCopyRoundedIcon from "@mui/icons-material/ContentCopyRounded";
import { useTranslation } from "react-i18next";
import dayjs from "dayjs";
import { Link } from "react-router-dom";
import { askClaude, loadAiKey, type StoredKey } from "../app/aiKey";
import { buildPrompt, buildSnapshot, clearDraft, loadDraft, saveDraft, type TextDraft } from "../app/changePrompt";
import { saveTrainingPreference, exampleContent, sendTrainingExample } from "../app/training";
import { findPlace } from "../app/plan";
import { formatPlanDate } from "../app/date";
import { toPlainText } from "../app/noteMarkup";
import { describeRepeat } from "../app/repeatText";
import { isRecurringTask, putTasksBack } from "../app/tasks";
import { copyToClipboard } from "../app/clipboard";
import { canSend, getRecoveryUsername, getUsername, getAuthGeneration } from "../app/storage";
import { applyChanges, checkRows, MAX_CHANGES, parseAnswer, reviewedTasks, type AnswerError, type ChangeRow, type RowCheck } from "../app/textChanges";
import type { ShowToast } from "../app/toast";
import type { Task } from "../types";
import { QuestionDialog } from "./QuestionDialog";
import { TextChangesReview } from "./TextChangesReview";

type Props = {
  tasks: Task[]; getTasks: () => Task[]; setTasks: (tasks: Task[]) => void; today: string;
  ensureTasksLoaded?: () => Promise<boolean>; showToast?: ShowToast; words?: string; onExited: () => void;
};

const API_URL = import.meta.env.VITE_API_URL || "/api";
const localDay = () => dayjs().format("YYYY-MM-DD");
const emptyDraft = (words = ""): TextDraft => ({ words, withTasks: false, step: "write", prompt: "", day: localDay(), snapshot: null });

export function TextChangesDialog({ tasks, getTasks, setTasks, today, ensureTasksLoaded, showToast, words = "", onExited }: Props) {
  const { t, i18n } = useTranslation();
  const isMobile = useMediaQuery(useTheme().breakpoints.down("sm"));
  const [owner] = useState(() => getRecoveryUsername() ?? "");
  const [generation] = useState(getAuthGeneration);
  const [sharing, setSharing] = useState(false);
  const ownAccount = () => canSend() && getUsername() === owner && getAuthGeneration() === generation;
  const [source, setSource] = useState("");
  const [turnedOff, setTurnedOff] = useState<"disabled" | "failed">();
  async function turnOff() {
    setSharing(false);
    setTurnedOff("disabled");
    if (!ownAccount()) return;
    const ok = await saveTrainingPreference(false).catch(() => false);
    if (!ok && ownAccount()) setTurnedOff("failed");
  }
  const profile = useRef<Promise<boolean> | null>(null);
  useEffect(() => {
    if (!canSend() || getUsername() !== owner || !navigator.onLine) return;
    let active = true;
    function invalidate() {
      if (navigator.onLine && getUsername() === owner && getAuthGeneration() === generation) return;
      active = false;
      setSharing(false);
    }
    window.addEventListener("storage", invalidate);
    window.addEventListener("tasktide-profile-cleared", invalidate);
    window.addEventListener("offline", invalidate);
    profile.current ??= fetch(`${API_URL}/user/me`, { credentials: "include" })
      .then(async response => response.ok && await response.json())
      .then(data => data?.shareTraining === true && (!data.username || data.username === owner))
      .catch(() => false);
    void profile.current.then(enabled => {
      if (active && getUsername() === owner && getAuthGeneration() === generation) setSharing(enabled);
    });
    return () => {
      active = false;
      window.removeEventListener("storage", invalidate);
      window.removeEventListener("tasktide-profile-cleared", invalidate);
      window.removeEventListener("offline", invalidate);
    };
  }, [owner, generation]);
  const [stored, setStored] = useState<StoredKey | null>();
  const [reload, setReload] = useState(0);
  const [showSent, setShowSent] = useState(false);
  const [failure, setFailure] = useState("");
  const [waiting, setWaiting] = useState(false);
  const pending = useRef<AbortController | null>(null);
  const offered = stored?.usable && navigator.onLine && ownAccount();
  useEffect(() => {
    let lookup = 0;
    function refreshKey() {
      const request = ++lookup;
      setStored(undefined);
      if (!navigator.onLine || !canSend() || getUsername() !== owner || generation !== getAuthGeneration()) return;
      void loadAiKey(owner).then(value => { if (request === lookup && navigator.onLine) setStored(value); });
    }
    function invalidate() {
      if (getUsername() === owner && generation === getAuthGeneration() && navigator.onLine) return;
      lookup++;
      setStored(undefined);
    }
    refreshKey();
    window.addEventListener("online", refreshKey);
    window.addEventListener("offline", invalidate);
    window.addEventListener("storage", invalidate);
    window.addEventListener("tasktide-profile-cleared", invalidate);
    return () => {
      lookup++;
      window.removeEventListener("online", refreshKey);
      window.removeEventListener("offline", invalidate);
      window.removeEventListener("storage", invalidate);
      window.removeEventListener("tasktide-profile-cleared", invalidate);
    };
  }, [owner, generation, reload]);
  useEffect(() => {
    function leave() {
      if (!pending.current) return;
      pending.current.abort();
      pending.current = null;
      setWaiting(false);
      setFailure("askError.no_answer");
    }
    window.addEventListener("pagehide", leave);
    return () => {
      window.removeEventListener("pagehide", leave);
      pending.current?.abort();
    };
  }, []);
  const [saved] = useState<TextDraft | null>(() => {
    const value = loadDraft(owner);
    if (value && (value.day !== today || !value.answer)) {
      if (value.source) return { ...emptyDraft(value.words), withTasks: value.withTasks };
      return { ...value, step: value.answer ? "write" : value.step, answer: undefined };
    }
    return value;
  });
  const [draft, setDraft] = useState(() => saved ?? emptyDraft(words));
  const [question, setQuestion] = useState<"replace" | "startOver">("replace");
  const [asking, setAsking] = useState(() => !!words && !!saved?.words.trim() && saved.words !== words);
  const [open, setOpen] = useState(true);
  const confirmed = useRef(false);
  const [list, setList] = useState<"loading" | "ready" | "missing">(ensureTasksLoaded ? "loading" : "ready");
  const [answer, setAnswer] = useState(saved?.answer ?? "");
  const [error, setError] = useState<AnswerError>();
  const [review, setReview] = useState<{ rows: ChangeRow[]; otherList: boolean; noList: boolean; answer: string; duplicates?: Set<string> }>();
  const [refresh, setRefresh] = useState<{ rendered: Task[]; current: Task[] }>();
  const visible = refresh?.rendered === tasks ? refresh.current : tasks;
  const [reviewing, setReviewing] = useState(false);
  const [lastChecks, setLastChecks] = useState<Map<string, RowCheck>>();
  const [deleting, setDeleting] = useState<Map<string, RowCheck>>();
  const [notice, setNotice] = useState("");
  const [copied, setCopied] = useState<"yes" | "failed">();
  const step = reviewing ? "review" : draft.step === "prompt" && draft.day !== today ? "write" : draft.step;
  const checks = useMemo(() => lastChecks ?? deleting ?? (review && checkRows(review.rows, visible, today, list === "ready")),
    [lastChecks, deleting, review, visible, today, list]);
  const selected = review?.rows.filter(row => checks?.get(row.key)?.included) ?? [];
  const included = selected.length;
  const added = selected.filter(row => row.task).length;
  const removed = selected.flatMap(row => row.change?.action === "delete" ? [checks!.get(row.key)!.before!] : []);
  const remainingSteps = new Map<string, number>();
  if (deleting && review) {
    const kept = [...reviewedTasks(visible, review.rows, deleting).values()];
    const parents = new Set(kept.map(task => task.parentId));
    for (const task of removed) {
      if (parents.has(task.id)) remainingSteps.set(task.id, findPlace([...kept, task], today, task.id)?.steps ?? 0);
    }
  }
  const changed = included - added - removed.length;
  const onlyAdds = included === added;
  function summary(saved = false) {
    return [added && t(saved ? "textChanges.savedAdd" : "textChanges.add", { count: added }),
      changed && t(saved ? "textChanges.savedChange" : "textChanges.change", { count: changed }),
      removed.length && t(saved ? "textChanges.savedDelete" : "textChanges.delete", { count: removed.length })].filter(Boolean).join(" · ");
  }

  const load = useRef(ensureTasksLoaded);
  useEffect(() => {
    let left = false;
    void load.current?.().catch(() => false).then(ready => { if (!left) setList(ready ? "ready" : "missing"); });
    return () => { left = true; };
  }, []);

  const restoring = useRef(!!saved?.answer);
  useEffect(() => {
    if (!restoring.current || !draft.answer || list === "loading" || asking) return;
    restoring.current = false;
    const current = getTasks();
    const parsed = parseAnswer(draft.answer, draft.snapshot, current, today);
    if ("error" in parsed) {
      setAnswer("");
      setDraft(draft.source ? { ...emptyDraft(draft.words), withTasks: draft.withTasks } : { ...draft, answer: undefined });
      return;
    }
    setRefresh(current === tasks ? undefined : { rendered: tasks, current });
    setReview({ ...parsed, answer: draft.answer });
    setReviewing(true);
  }, [draft, list, asking, getTasks, tasks, today]);

  function change(next: Partial<TextDraft>) {
    restoring.current = false;
    setFailure("");
    const value = { ...draft, ...next };
    setDraft(value);
    if (!owner || getRecoveryUsername() !== owner) return;
    if (value.words.trim()) saveDraft(owner, value);
    else clearDraft(owner);
  }
  function edit(next: Partial<TextDraft>) {
    setReview(undefined);
    if (draft.answer) setAnswer("");
    change({ ...(draft.source ? { prompt: "", snapshot: null } : {}), answer: undefined, source: undefined, ...next });
  }
  function startWith(text: string) {
    restoring.current = false;
    setFailure("");
    setShowSent(false);
    setDraft(emptyDraft(text));
    setAnswer("");
    setError(undefined);
    setReview(undefined);
    setReviewing(false);
    setCopied(undefined);
    if (!owner || getRecoveryUsername() !== owner) return;
    if (text) saveDraft(owner, emptyDraft(text));
    else clearDraft(owner);
  }
  const disabled = !draft.words.trim() || (draft.withTasks && list === "loading");
  const includeTasks = draft.withTasks && list === "ready";
  function prepare(current: Task[]) {
    const day = localDay();
    const snapshot = includeTasks ? buildSnapshot(current, day, draft.snapshot) : null;
    return { day, snapshot, prompt: buildPrompt(draft.words, day, snapshot ? { snapshot, tasks: current } : undefined) };
  }
  const preview = step === "write" && offered && showSent && !waiting ? prepare(tasks) : undefined;
  function makePrompt() {
    setCopied(undefined);
    edit({ step: "prompt", ...prepare(getTasks()) });
  }
  function cancel() {
    pending.current?.abort();
    pending.current = null;
    setWaiting(false);
    setFailure("cancelled");
  }
  async function ask() {
    if (pending.current || disabled || !stored?.usable || !navigator.onLine || !ownAccount()) return;
    const sent = preview ?? prepare(getTasks());
    if (sent.prompt.length > 400000) return setFailure("askError.too_long");
    const controller = new AbortController();
    pending.current = controller;
    setWaiting(true);
    change({});
    const result = await askClaude(owner, stored.revision, sent.prompt, controller.signal);
    if (controller.signal.aborted) return;
    pending.current = null;
    setWaiting(false);
    if (getRecoveryUsername() !== owner) return setFailure("askError.changed");
    if ("reason" in result) {
      setFailure("askError." + result.reason);
      if (result.reason === "changed") {
        setStored(undefined);
        setReload(value => value + 1);
      }
      return;
    }
    const parsed = parseAnswer(result.text, sent.snapshot, reviewTasks(), localDay());
    if ("error" in parsed) return setFailure("error." + parsed.error);
    change({ ...sent, step: "write", answer: result.text, source: "claude" });
    setAnswer(result.text);
    setReview({ ...parsed, answer: result.text });
    setReviewing(true);
  }
  async function copy() {
    try {
      await copyToClipboard(draft.prompt);
      setCopied("yes");
    } catch {
      setCopied("failed");
    }
  }
  function reviewTasks() {
    setNotice("");
    const current = getTasks();
    setRefresh(current === tasks ? undefined : { rendered: tasks, current });
    return current;
  }
  function check() {
    const current = reviewTasks();
    if (review?.answer === answer) {
      const latest = checkRows(review.rows, current, localDay());
      setReview({ ...review, rows: review.rows.map(row => latest.get(row.key)!.duplicate && !review.duplicates?.has(row.key) ? { ...row, ticked: false } : row) });
    } else {
      const parsed = parseAnswer(answer, draft.snapshot, current, localDay());
      if ("error" in parsed) return setError(parsed.error);
      setReview({ ...parsed, answer });
    }
    change({ answer });
    setReviewing(true);
  }
  const showTraining = step === "review" && sharing && ownAccount() && navigator.onLine;
  const trainingNotice = showTraining ? (
    <Box sx={{ flexShrink: 0, px: 1.5, pt: 1, typography: "caption", color: "text.secondary" }}>
      <div>{t(draft.snapshot ? "training.noticeList" : "training.notice")}</div>
      <Stack direction="row" alignItems="center" justifyContent="space-between">
        <Button size="small" sx={{ minHeight: 44 }} onClick={turnOff}>{t("training.off")}</Button>
        {!draft.source && <Stack component="label" direction="row" spacing={1} alignItems="center">
          <span>{t("training.source")}</span>
          <select aria-label={t("training.source")} value={source} onChange={event => setSource(event.target.value)}
            style={{ minHeight: 44, background: "transparent", color: "inherit", border: 0 }}>
            <option value="">—</option>
            {["chatgpt", "claude", "gemini", "copilot", "deepseek", "other"].map(name =>
              <option key={name} value={name}>{t("training." + name)}</option>)}
          </select>
        </Stack>}
      </Stack>
    </Box>
  ) : step === "review" && turnedOff && ownAccount() ?
    <Typography variant="caption" sx={{ px: 2, pt: 1 }}>{t("training." + turnedOff)}</Typography> : null;
  function confirm() {
    if (!review || !checks || confirmed.current) return;
    if (removed.length && !deleting) return setDeleting(checks);
    setDeleting(undefined);
    if (!canSend() || (getUsername() ?? "") !== owner) return setNotice(t("textChanges.accountChanged"));
    const day = localDay();
    const current = getTasks();
    const latest = checkRows(review.rows, current, day);
    if (review.rows.some(({ key }) => checks.get(key)!.included !== latest.get(key)!.included ||
      (checks.get(key)!.included && latest.get(key)!.duplicate && !checks.get(key)!.duplicate))) {
      setRefresh({ rendered: tasks, current });
      return setNotice(t("textChanges.listChanged"));
    }
    let content: ReturnType<typeof exampleContent>;
    try {
      const savedTasks = applyChanges(current, review.rows, day);
      if (showTraining) {
        try {
          content = exampleContent(draft, selected, current, savedTasks);
        } catch {
          content = undefined;
        }
      }
      setTasks(savedTasks);
    } catch {
      return setNotice(t("textChanges.saveFailed"));
    }
    confirmed.current = true;
    if (content && ownAccount() && navigator.onLine) sendTrainingExample(owner, {
      ...content, answer: review.answer, source: draft.source || source || undefined, language: i18n.resolvedLanguage?.startsWith("zh") ? "zh" : "en",
    });
    setLastChecks(checks);
    clearDraft(owner);
    const message = onlyAdds ? t("textChanges.added", { count: included }) : summary(true);
    if (removed.length) {
      const ids = new Set(removed.map(task => task.id));
      const deleted = current.filter(task => ids.has(task.id));
      showToast?.(message, "success", { durationMs: 5000, actionLabel: t("textChanges.undoDelete"),
        onAction: () => setTasks(putTasksBack(getTasks(), deleted)) });
    } else showToast?.(message, "success");
    setOpen(false);
  }
  function back() {
    if (step === "review") {
      setReview(previous => previous && { ...previous, duplicates: new Set(previous.rows.flatMap(row => checks?.get(row.key)?.duplicate ? [row.key] : [])) });
      return setReviewing(false);
    }
    setError(undefined);
    change({ step: step === "paste" ? "prompt" : "write" });
  }

  const promptBox = (text: string) => <Box component="pre" tabIndex={0} aria-label={t("textChanges.title.prompt")} sx={{ m: 0, p: 1.5, bgcolor: "action.hover", borderRadius: 1, fontSize: "0.75rem", whiteSpace: "pre-wrap", overflowWrap: "anywhere", maxHeight: 280, overflow: "auto" }}>{text}</Box>;
  const settings = <Button component={Link} to="/settings#ai-key" sx={{ minHeight: 44 }} onClick={() => {
    change({});
    setOpen(false);
  }}>{t("textChanges.toSettings")}</Button>;
  return <>
    <QuestionDialog step={waiting ? "waiting" : step === "write" && offered ? "ask" : step} open={open} fullScreen={isMobile} fullWidth maxWidth="sm" aria-labelledby="text-changes-title" slotProps={{ transition: { onExited } }}
      onClose={(_, reason) => { if (!pending.current && (step !== "review" || reason !== "backdropClick")) setOpen(false); }}>
      <DialogTitle id="text-changes-title">{t("textChanges.title." + step)}</DialogTitle>
      <DialogContent dividers>
        {step === "write" && <Stack spacing={2}>
          <TextField autoFocus disabled={waiting} multiline minRows={5} fullWidth label={t("textChanges.words")} helperText={t("textChanges.wordsHint")} value={draft.words}
            InputLabelProps={{ shrink: true }} onChange={event => edit({ words: event.target.value, step: "write" })}/>
          <Box>
            <FormControlLabel sx={{ minHeight: 44 }} label={t("textChanges.withTasks")} control={<Checkbox disabled={waiting || list !== "ready"} checked={draft.withTasks && list !== "missing"}
              onChange={event => edit({ withTasks: event.target.checked })}/>}/>
            <Typography variant="body2" color="text.secondary">{t(list === "loading" ? "textChanges.listLoading" : list === "missing" ? "textChanges.listMissing" : "textChanges.withTasksHint")}</Typography>
          </Box>
          {offered ? <>
            <Typography variant="body2" color="text.secondary">{t(includeTasks ? "textChanges.sendsTasks" : "textChanges.sends", { last4: stored.last4 })}</Typography>
            {!waiting && <Button sx={{ minHeight: 44, alignSelf: "flex-start", px: 0 }} onClick={() => { setFailure(""); setShowSent(!showSent); }}>
              {t(showSent ? "textChanges.hideSent" : "textChanges.showSent")}</Button>}
            {preview && promptBox(preview.prompt)}
          </> : !waiting && <>
            <Typography variant="body2" color="text.secondary">{t("textChanges.privacy")}</Typography>
            {stored !== undefined && ownAccount() && navigator.onLine &&
              <Typography variant="body2">{t("textChanges.ownKey")} {settings}</Typography>}
          </>}
        </Stack>}
        {step === "prompt" && <Stack spacing={2}>
          <Typography>{t("textChanges.promptHint")}</Typography>
          <Button autoFocus variant="contained" sx={{ minHeight: 44 }} onClick={() => void copy()} startIcon={copied === "yes" ? <CheckRoundedIcon/> : <ContentCopyRoundedIcon/>}>
            {t(copied === "yes" ? "textChanges.copied" : "textChanges.copy")}</Button>
          {copied === "failed" && <Alert severity="error">{t("textChanges.copyFailed")}</Alert>}
          {promptBox(draft.prompt)}
        </Stack>}
        {step === "paste" && <Stack spacing={2}>
          <TextField autoFocus multiline minRows={6} maxRows={14} fullWidth label={t("textChanges.answer")} value={answer} error={!!error}
            InputLabelProps={{ shrink: true }} onChange={event => { restoring.current = false; setAnswer(event.target.value); setError(undefined); }}/>
          {error && <Alert severity="error">{t("textChanges.error." + error, { count: MAX_CHANGES })}</Alert>}
        </Stack>}
        {reviewing && review && checks && <TextChangesReview rows={review.rows} checks={checks} tasks={visible} today={today} otherList={review.otherList} noList={review.noList} summary={summary()}
          onChange={(key, next) => {
            setNotice("");
            setReview(previous => previous && { ...previous, rows: previous.rows.map(row => row.key === key ? { ...row, ...next } : row) });
          }}/>}
      </DialogContent>
      {waiting && <Typography role="status" sx={{ px: 2, pt: 1 }}>{t("textChanges.waiting")}</Typography>}
      {step === "write" && failure && <Alert severity={failure === "cancelled" ? "info" : "error"}>{t("textChanges." + failure, { count: MAX_CHANGES })}
        {["askError.wrong_key", "askError.enter_again"].includes(failure) && settings}</Alert>}
      {step === "review" && notice && <Alert severity="warning" sx={{ borderRadius: 0 }}>{notice}</Alert>}
      {!deleting && trainingNotice}
      {waiting ? <DialogActions key="waiting"><Button autoFocus sx={{ minHeight: 44 }} onClick={cancel}>{t("common.cancel")}</Button></DialogActions> :
      <DialogActions disableSpacing={step === "write" && !!offered} sx={{ flexWrap: "wrap", gap: 0.5, "& button": { minHeight: 44 } }}>
        {draft.words.trim() && <Button color="inherit" sx={{ mr: "auto !important" }} onClick={() => { setFailure(""); setQuestion("startOver"); setAsking(true); }}>{t("textChanges.startOver")}</Button>}
        {step !== "write" && <Button onClick={back}>{t("textChanges.back")}</Button>}
        <Button onClick={() => setOpen(false)}>{t("common.close")}</Button>
        {step === "write" && draft.prompt && !draft.source && <Button onClick={() => change({ step: "paste" })}>{t("textChanges.havePrompt")}</Button>}
        {step === "write" && <>
          {draft.source && review && <Button variant="contained" onClick={check}>{t("textChanges.check")}</Button>}
          {offered && <Button variant={draft.source ? "outlined" : "contained"} disabled={disabled} onClick={ask}>
            {t(failure ? "textChanges.tryAgain" : "textChanges.ask")}</Button>}
          <Button variant={offered ? "outlined" : "contained"} disabled={disabled} onClick={makePrompt}>
            {t(offered ? "textChanges.copyInstead" : "common.next")}</Button>
        </>}
        {step === "prompt" && <Button variant={copied ? "contained" : "outlined"} onClick={() => change({ step: "paste" })}>{t("textChanges.havePrompt")}</Button>}
        {step === "paste" && <Button variant="contained" disabled={!answer.trim() || list === "loading"} onClick={check}>{t("textChanges.check")}</Button>}
        {step === "review" && <Button variant="contained" disabled={!included} onClick={confirm}>{t(onlyAdds ? "textChanges.confirm" : "textChanges.apply", { count: included })}</Button>}
      </DialogActions>}
    </QuestionDialog>
    <QuestionDialog open={!!deleting && open} aria-labelledby="text-delete-question" onClose={() => setDeleting(undefined)} maxWidth="xs">
      <DialogTitle id="text-delete-question">{t("textChanges.askDelete", { count: removed.length })}</DialogTitle>
      <DialogContent sx={{ overflowWrap: "anywhere" }}>
        {removed.map(task => {
          const steps = remainingSteps.get(task.id) ?? 0;
          return <Box key={task.id} sx={{ mb: 1 }}>
            <Typography fontWeight={600}>{toPlainText(task.title)}</Typography>
            <Typography variant="body2">{isRecurringTask(task) ? describeRepeat(t, task)
              : task.beginDate ? formatPlanDate(i18n.resolvedLanguage, today, task.beginDate, task.endDate)
              : task.deadline ? t("plan.due", { date: formatPlanDate(i18n.resolvedLanguage, today, task.deadline) }) : t(task.horizon === "HORIZON" ? "plan.horizon" : task.horizon === "DIRECTION" ? "plan.direction" : "plan.anytime")}</Typography>
            {steps > 0 && <Typography variant="body2">{t("dialog.deleteSteps", { count: steps })}</Typography>}
          </Box>;
        })}
        <Typography>{t("textChanges.restore")}</Typography>
        {included > removed.length && <Typography>{t("textChanges.also", { count: included - removed.length })}</Typography>}
      </DialogContent>
      {trainingNotice}
      <DialogActions sx={{ flexWrap: "wrap", "& button": { minHeight: 44 } }}>
        <Button autoFocus onClick={() => setDeleting(undefined)}>{t("common.cancel")}</Button>
        <Button color="error" onClick={confirm}>{t("textChanges.deleteApply")}</Button>
      </DialogActions>
    </QuestionDialog>
    <QuestionDialog open={asking && open} aria-labelledby="text-changes-question" onClose={() => setAsking(false)}>
      <DialogTitle id="text-changes-question">{t(question === "replace" ? "textChanges.askReplace" : "textChanges.askStartOver")}</DialogTitle>
      {question === "replace" && <DialogContent><Typography sx={{ overflowWrap: "anywhere" }}>
        {t("textChanges.askReplaceHint", { words: draft.words.length > 200 ? draft.words.slice(0, 200) + "…" : draft.words })}</Typography></DialogContent>}
      <DialogActions sx={{ "& button": { minHeight: 44 } }}>
        <Button autoFocus onClick={() => setAsking(false)}>{t(question === "replace" ? "textChanges.keep" : "common.cancel")}</Button>
        <Button color="error" onClick={() => {
          startWith(question === "replace" ? words : "");
          setAsking(false);
        }}>{t(question === "replace" ? "textChanges.replace" : "textChanges.startOver")}</Button>
      </DialogActions>
    </QuestionDialog>
  </>;
}
