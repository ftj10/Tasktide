// INPUT: the task list, words to start with, and what to do when the window has closed
// OUTPUT: a window in four steps: words, text for the AI, its answer, review
// EFFECT: Keeps words and step per account in the browser; only Confirm changes the task list, in one save
import { useEffect, useMemo, useRef, useState } from "react";
import { Alert, Box, Button, DialogActions, DialogContent, DialogTitle, FormControlLabel, Checkbox, Stack, TextField, Typography, useMediaQuery, useTheme } from "@mui/material";
import CheckRoundedIcon from "@mui/icons-material/CheckRounded";
import ContentCopyRoundedIcon from "@mui/icons-material/ContentCopyRounded";
import { useTranslation } from "react-i18next";
import dayjs from "dayjs";
import { buildPrompt, buildSnapshot, clearDraft, loadDraft, saveDraft, type TextDraft } from "../app/changePrompt";
import { copyToClipboard } from "../app/clipboard";
import { canSend, getUsername } from "../app/storage";
import { applyChanges, checkRows, MAX_CHANGES, parseAnswer, type AnswerError, type ChangeRow, type RowCheck } from "../app/textChanges";
import type { ShowToast } from "../app/toast";
import type { Task } from "../types";
import { QuestionDialog } from "./QuestionDialog";
import { TextChangesReview } from "./TextChangesReview";

type Props = {
  tasks: Task[]; getTasks: () => Task[]; setTasks: (tasks: Task[]) => void; today: string;
  ensureTasksLoaded?: () => Promise<boolean>; showToast?: ShowToast; words?: string; onExited: () => void;
};

const localDay = () => dayjs().format("YYYY-MM-DD");
const emptyDraft = (words = ""): TextDraft => ({ words, withTasks: false, step: "write", prompt: "", day: localDay(), snapshot: null });

export function TextChangesDialog({ tasks, getTasks, setTasks, today, ensureTasksLoaded, showToast, words = "", onExited }: Props) {
  const { t } = useTranslation();
  const isMobile = useMediaQuery(useTheme().breakpoints.down("sm"));
  const [owner] = useState(() => getUsername() ?? "");
  const [saved] = useState(() => loadDraft(owner));
  const [draft, setDraft] = useState(() => saved ?? emptyDraft(words));
  const [question, setQuestion] = useState<"replace" | "startOver">("replace");
  const [asking, setAsking] = useState(() => !!words && !!saved?.words.trim() && saved.words !== words);
  const [open, setOpen] = useState(true);
  const confirmed = useRef(false);
  const [list, setList] = useState<"loading" | "ready" | "missing">(ensureTasksLoaded ? "loading" : "ready");
  const [answer, setAnswer] = useState("");
  const [error, setError] = useState<AnswerError>();
  const [review, setReview] = useState<{ rows: ChangeRow[]; otherList: boolean; answer: string; duplicates?: Set<string> }>();
  const [reviewing, setReviewing] = useState(false);
  const [lastChecks, setLastChecks] = useState<Map<string, RowCheck>>();
  const [notice, setNotice] = useState("");
  const [copied, setCopied] = useState<"yes" | "failed">();
  const step = reviewing ? "review" : draft.step === "prompt" && draft.day !== today ? "write" : draft.step;
  const checks = useMemo(() => lastChecks ?? (review && checkRows(review.rows, tasks, today)), [lastChecks, review, tasks, today]);
  const included = checks ? [...checks.values()].filter(row => row.included).length : 0;

  const load = useRef(ensureTasksLoaded);
  useEffect(() => {
    let left = false;
    void load.current?.().catch(() => false).then(ready => { if (!left) setList(ready ? "ready" : "missing"); });
    return () => { left = true; };
  }, []);

  function change(next: Partial<TextDraft>) {
    const value = { ...draft, ...next };
    setDraft(value);
    if ((getUsername() ?? "") !== owner) return;
    if (value.words.trim()) saveDraft(owner, value);
    else clearDraft(owner);
  }
  function startWith(text: string) {
    setDraft(emptyDraft(text));
    setAnswer("");
    setError(undefined);
    setReview(undefined);
    setReviewing(false);
    setCopied(undefined);
    if ((getUsername() ?? "") !== owner) return;
    if (text) saveDraft(owner, emptyDraft(text));
    else clearDraft(owner);
  }
  function makePrompt() {
    const day = localDay();
    const current = getTasks();
    const snapshot = draft.withTasks && list === "ready" ? buildSnapshot(current, day, draft.snapshot) : null;
    setCopied(undefined);
    setReview(undefined);
    change({ step: "prompt", day, snapshot, prompt: buildPrompt(draft.words, day, snapshot ? { snapshot, tasks: current } : undefined) });
  }
  async function copy() {
    try {
      await copyToClipboard(draft.prompt);
      setCopied("yes");
    } catch {
      setCopied("failed");
    }
  }
  function check() {
    setNotice("");
    if (review?.answer === answer) {
      const latest = checkRows(review.rows, getTasks(), localDay());
      setReview({ ...review, rows: review.rows.map(row => latest.get(row.key)!.duplicate && !review.duplicates?.has(row.key) ? { ...row, ticked: false } : row) });
    } else {
      const parsed = parseAnswer(answer, draft.snapshot, getTasks(), localDay());
      if ("error" in parsed) return setError(parsed.error);
      setReview({ ...parsed, answer });
    }
    setReviewing(true);
  }
  function confirm() {
    if (!review || !checks || confirmed.current) return;
    if (!canSend() || (getUsername() ?? "") !== owner) return setNotice(t("textChanges.accountChanged"));
    const day = localDay();
    const current = getTasks();
    const latest = checkRows(review.rows, current, day);
    if (review.rows.some(({ key }) => checks.get(key)!.included && (!latest.get(key)!.included || (latest.get(key)!.duplicate && !checks.get(key)!.duplicate)))) {
      return setNotice(t("textChanges.listChanged"));
    }
    try {
      setTasks(applyChanges(current, review.rows, day));
    } catch {
      return setNotice(t("textChanges.saveFailed"));
    }
    confirmed.current = true;
    setLastChecks(checks);
    clearDraft(owner);
    showToast?.(t("textChanges.added", { count: included }), "success");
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

  return <>
    <QuestionDialog step={step} open={open} fullScreen={isMobile} fullWidth maxWidth="sm" aria-labelledby="text-changes-title" slotProps={{ transition: { onExited } }}
      onClose={(_, reason) => { if (step !== "review" || reason !== "backdropClick") setOpen(false); }}>
      <DialogTitle id="text-changes-title">{t("textChanges.title." + step)}</DialogTitle>
      <DialogContent dividers>
        {step === "write" && <Stack spacing={2}>
          <TextField autoFocus multiline minRows={5} fullWidth label={t("textChanges.words")} helperText={t("textChanges.wordsHint")} value={draft.words}
            InputLabelProps={{ shrink: true }} onChange={event => change({ words: event.target.value, step: "write" })}/>
          <Box>
            <FormControlLabel sx={{ minHeight: 44 }} label={t("textChanges.withTasks")} control={<Checkbox disabled={list !== "ready"} checked={draft.withTasks && list !== "missing"}
              onChange={event => change({ withTasks: event.target.checked })}/>}/>
            <Typography variant="body2" color="text.secondary">{t(list === "loading" ? "textChanges.listLoading" : list === "missing" ? "textChanges.listMissing" : "textChanges.withTasksHint")}</Typography>
          </Box>
          <Typography variant="body2" color="text.secondary">{t("textChanges.privacy")}</Typography>
        </Stack>}
        {step === "prompt" && <Stack spacing={2}>
          <Typography>{t("textChanges.promptHint")}</Typography>
          <Button autoFocus variant="contained" sx={{ minHeight: 44 }} onClick={() => void copy()} startIcon={copied === "yes" ? <CheckRoundedIcon/> : <ContentCopyRoundedIcon/>}>
            {t(copied === "yes" ? "textChanges.copied" : "textChanges.copy")}</Button>
          {copied === "failed" && <Alert severity="error">{t("textChanges.copyFailed")}</Alert>}
          <Box component="pre" tabIndex={0} aria-label={t("textChanges.title.prompt")} sx={{ m: 0, p: 1.5, bgcolor: "action.hover", borderRadius: 1, fontSize: "0.75rem", whiteSpace: "pre-wrap", overflowWrap: "anywhere", maxHeight: 280, overflow: "auto" }}>{draft.prompt}</Box>
        </Stack>}
        {step === "paste" && <Stack spacing={2}>
          <TextField autoFocus multiline minRows={6} maxRows={14} fullWidth label={t("textChanges.answer")} value={answer} error={!!error}
            InputLabelProps={{ shrink: true }} onChange={event => { setAnswer(event.target.value); setError(undefined); }}/>
          {error && <Alert severity="error">{t("textChanges.error." + error, { count: MAX_CHANGES })}</Alert>}
        </Stack>}
        {reviewing && review && checks && <TextChangesReview rows={review.rows} checks={checks} tasks={tasks} today={today} otherList={review.otherList}
          onChange={(key, next) => {
            setNotice("");
            setReview(previous => previous && { ...previous, rows: previous.rows.map(row => row.key === key ? { ...row, ...next } : row) });
          }}/>}
      </DialogContent>
      {step === "review" && notice && <Alert severity="warning" sx={{ borderRadius: 0 }}>{notice}</Alert>}
      <DialogActions sx={{ flexWrap: "wrap", gap: 0.5, "& button": { minHeight: 44 } }}>
        {draft.words.trim() && <Button color="inherit" sx={{ mr: "auto !important" }} onClick={() => { setQuestion("startOver"); setAsking(true); }}>{t("textChanges.startOver")}</Button>}
        {step !== "write" && <Button onClick={back}>{t("textChanges.back")}</Button>}
        <Button onClick={() => setOpen(false)}>{t("common.close")}</Button>
        {step === "write" && draft.prompt && <Button onClick={() => change({ step: "paste" })}>{t("textChanges.havePrompt")}</Button>}
        {step === "write" && <Button variant="contained" disabled={!draft.words.trim() || (draft.withTasks && list === "loading")} onClick={makePrompt}>{t("common.next")}</Button>}
        {step === "prompt" && <Button variant={copied ? "contained" : "outlined"} onClick={() => change({ step: "paste" })}>{t("textChanges.havePrompt")}</Button>}
        {step === "paste" && <Button variant="contained" disabled={!answer.trim()} onClick={check}>{t("textChanges.check")}</Button>}
        {step === "review" && <Button variant="contained" disabled={!included} onClick={confirm}>{t("textChanges.confirm", { count: included })}</Button>}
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
