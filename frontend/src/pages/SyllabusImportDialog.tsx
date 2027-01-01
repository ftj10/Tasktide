// INPUT: open state, current tasks, navigation choice, close, import and toast callbacks
// OUTPUT: syllabus import by copied prompt or Claude with the account's own key, followed by review
// EFFECT: Sends approved prompts through askClaude, keeps unfinished imports per account for 24 hours and saves confirmed tasks in one batch
import { priorityName } from "../app/priorities";
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  DialogActions,
  DialogContent,
  DialogTitle,
  Stack,
  TextField,
  Typography,
  useMediaQuery,
  useTheme,
} from "@mui/material";
import UploadFileRoundedIcon from "@mui/icons-material/UploadFileRounded";
import EditRoundedIcon from "@mui/icons-material/EditRounded";
import DeleteOutlineRoundedIcon from "@mui/icons-material/DeleteOutlineRounded";
import RestoreRoundedIcon from "@mui/icons-material/RestoreRounded";
import ContentCopyRoundedIcon from "@mui/icons-material/ContentCopyRounded";
import CheckRoundedIcon from "@mui/icons-material/CheckRounded";
import { useTranslation } from "react-i18next";
import dayjs from "dayjs";

import { copyToClipboard } from "../app/clipboard";
import { normalizeTask } from "../app/tasks";
import type { Task } from "../types";
import type { SyllabusTaskDraft } from "../app/syllabusSchema";
import { transformDraft } from "../app/syllabusSchema";
import { extract } from "../app/syllabusExtraction";
import { askClaude } from "../app/aiKey";
import { useAiKey } from "../app/useAiKey";
import { readArray, validatePastedJson } from "../app/syllabusJson";
import { buildQuestionsPrompt, buildSyllabusPrompt, buildTasksPrompt, hasMultipleSections } from "../app/syllabusPrompt";
import { serializeOwnClasses, serializePreferences } from "../app/syllabusPrefs";
import type { StructuredPrefs } from "../app/syllabusPrefs";
import { applyImportParent, hasParentChoice, type ParentChoice } from "../app/importParent";
import { newOneTimeTask } from "../app/tasks";
import { canSend, getAuthGeneration, getRecoveryUsername, getUsername } from "../app/storage";
import { clearUnfinished, loadUnfinished, onUnfinishedSaved, saveUnfinished, whileSaving, type UnfinishedImport } from "../app/syllabusUnfinished";
import { ImportParentChoice } from "../components/ImportParentChoice";
import { QuestionDialog } from "../components/QuestionDialog";
import { TaskDialog } from "../components/TaskDialog";

export type WizardStep =
  | "upload"
  | "method"
  | "preferences"
  | "prompt"
  | "paste"
  | "consent"
  | "clarify"
  | "review";

type ReviewItem = {
  draft: SyllabusTaskDraft;
  task: Task;
  deleted: boolean;
};

let runningAnalysis: AbortController | null = null;

async function callBatchImport(tasks: Task[]): Promise<void> {
  const res = await fetch(`${import.meta.env.VITE_API_URL || "/api"}/tasks/batch`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ tasks: tasks.map(normalizeTask) }),
  });
  if (!res.ok) throw new Error("batch import failed");
}

function stampBatchId(tasks: Task[], batchId: string): Task[] {
  return tasks.map((t) => ({ ...t, syllabusImportBatchId: batchId }));
}

const SOURCE_TYPE_COLOR: Record<
  string,
  "error" | "warning" | "info" | "default"
> = {
  final: "error",
  midterm: "error",
  assignment: "warning",
  quiz: "warning",
  project: "warning",
  lecture: "info",
  lab: "info",
  tutorial: "info",
  prep: "default",
  other: "default",
  office_hour: "default",
  reading: "default",
};

const STEP_TITLE_KEY: Record<WizardStep, string> = {
  upload: "syllabus.step1Title",
  method: "syllabus.methodTitle",
  preferences: "syllabus.preferencesTitle",
  prompt: "syllabus.promptTitle",
  paste: "syllabus.pasteJsonTitle",
  consent: "syllabus.consentTitle",
  clarify: "syllabus.clarifyTitle",
  review: "syllabus.step2Title",
};

type SyllabusImportDialogProps = {
  open: boolean;
  onClose: () => void;
  getTasks: () => Task[];
  onImportSuccess: () => void;
  stayOnPage?: boolean;
  showToast: (
    message: string,
    severity: "success" | "error" | "info" | "warning"
  ) => void;
};

export function SyllabusImportDialog(props: SyllabusImportDialogProps) {
  const [opening, setOpening] = useState({ open: false, count: 0 });
  if (opening.open !== props.open) {
    setOpening({ open: props.open, count: opening.count + (props.open ? 1 : 0) });
  }
  return opening.count > 0 && <SyllabusWizard key={opening.count} {...props} />;
}

function SyllabusWizard(props: SyllabusImportDialogProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down("sm"));

  const [wizardStep, setWizardStep] = useState<WizardStep>("upload");
  const [wizardMode, setWizardMode] = useState<"manual" | "auto">("auto");
  const [pasteText, setPasteText] = useState("");
  const [extractedText, setExtractedText] = useState("");
  const [uploadedFiles, setUploadedFiles] = useState<File[]>([]);
  const [extracting, setExtracting] = useState(false);
  const [studyPreferences, setStudyPreferences] = useState("");
  const [section, setSection] = useState("");
  const [weeklyClasses, setWeeklyClasses] = useState("");
  const ownClasses = serializeOwnClasses({ section, weeklyClasses });
  const [examPrepDays, setExamPrepDays] = useState("");
  const [assignmentPrepDays, setAssignmentPrepDays] = useState("");
  const [skipTypes, setSkipTypes] = useState<string[]>([]);
  const [prefsFreeText, setPrefsFreeText] = useState("");
  const [promptCopied, setPromptCopied] = useState(false);
  const [pastedJson, setPastedJson] = useState("");
  const [pasteMessage, setPasteMessage] = useState<"pasteJsonError" | "noDraftsFound">();
  const [fileError, setFileError] = useState<string | null>(null);
  const [reviewItems, setReviewItems] = useState<ReviewItem[]>([]);
  const [ambiguityQuestions, setAmbiguityQuestions] = useState<string[]>([]);
  const [clarificationAnswer, setClarificationAnswer] = useState("");
  const analysis = useRef<AbortController | null>(null);
  const onPage = useRef(true);
  useEffect(() => {
    onPage.current = true;
    return () => { onPage.current = false; };
  }, []);
  const [loading, setLoading] = useState(false);
  const [failure, setFailure] = useState<{ questions: boolean; message: string }>();
  const [cancelled, setCancelled] = useState(false);
  const [showSent, setShowSent] = useState(false);
  const [asked, setAsked] = useState<string>();
  const [paidPrompt, setPaidPrompt] = useState<string>();
  const [leftOut, setLeftOut] = useState<string[]>([]);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [editingIdx, setEditingIdx] = useState<number | null>(null);
  const [taskDialogOpen, setTaskDialogOpen] = useState(false);
  const [owner] = useState(() => getRecoveryUsername() ?? "");
  const [generation] = useState(getAuthGeneration);
  const { stored, refresh } = useAiKey(owner, generation, props.open);
  const offered = stored?.usable && navigator.onLine && isStillOwner() && generation === getAuthGeneration();
  const askSection = !ownClasses && hasMultipleSections(extractedText);
  const first = buildQuestionsPrompt(extractedText, studyPreferences, !!ownClasses || askSection);
  const answers = clarificationAnswer.trim();
  const preferences = answers
    ? `${studyPreferences}\n\n${ambiguityQuestions.join("\n")}\n${answers}`
    : studyPreferences;
  const second = buildTasksPrompt(extractedText, preferences);
  const generatedPrompt = wizardStep === "prompt" ? buildSyllabusPrompt(extractedText, preferences, !!ownClasses || !!(askSection && answers)) : "";
  const found = paidPrompt === second;
  const [pendingResume, setPendingResume] = useState(() => loadUnfinished(owner));
  const known = useRef(pendingResume?.savedAt);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [review, setReview] = useState<{ batchId: string; parent: Task }>();
  const [choice, setChoice] = useState<ParentChoice>({ kind: "none" });
  const today = dayjs().format("YYYY-MM-DD");

  const untouched = props.open && wizardStep === "upload" && !pasteText && !uploadedFiles.length;
  useEffect(() => {
    if (!untouched) return;
    return onUnfinishedSaved(() => {
      const saved = loadUnfinished(owner);
      known.current = saved?.savedAt;
      setPendingResume(saved);
    });
  }, [untouched, owner]);

  function keepUnfinished(step: UnfinishedImport["wizardStep"], drafts: SyllabusTaskDraft[], details?: Pick<UnfinishedImport, "leftOut" | "paid" | "studyPreferences" | "review">) {
    if (!owner || getRecoveryUsername() !== owner) return;
    const savedAt = Date.now();
    known.current = savedAt;
    saveUnfinished(owner, { wizardStep: step, pasteText, extractedText, studyPreferences, drafts, savedAt, ...details });
  }

  function isStillOwner() {
    return canSend() && getUsername() === owner;
  }

  function keepText() {
    const saved = loadUnfinished(owner);
    const hasReview = loadUnfinished(owner, true)?.paid || (saved?.savedAt === known.current && saved?.extractedText === extractedText && saved.drafts.length);
    if (!hasReview) keepUnfinished("upload", []);
  }

  useEffect(() => {
    if (!props.open || wizardStep === "review" || (!pasteText && !extractedText)) return;
    function saveOnExpiry() {
      if (!getUsername()) keepText();
    }
    saveOnExpiry();
    window.addEventListener("tasktide-profile-cleared", saveOnExpiry);
    return () => window.removeEventListener("tasktide-profile-cleared", saveOnExpiry);
  });

  function forgetUnfinished() {
    if (known.current && loadUnfinished(owner)?.savedAt === known.current) clearUnfinished(owner);
  }

  function startReview(corrections?: UnfinishedImport["review"]) {
    if (corrections) {
      setChoice(corrections.choice);
      setReview({
        batchId: corrections.batchId,
        parent: corrections.choice.kind === "new" ? corrections.choice.parent : newOneTimeTask(null),
      });
    } else if (!review) setReview({ batchId: crypto.randomUUID(), parent: newOneTimeTask(null) });
    setConfirmError(null);
    setWizardStep("review");
  }

  function applyResume() {
    const saved = loadUnfinished(owner);
    known.current = saved?.savedAt;
    setPendingResume(null);
    if (!saved) return;
    setPasteText(saved.extractedText || saved.pasteText);
    setExtractedText(saved.extractedText || saved.pasteText);
    setStudyPreferences(saved.studyPreferences ?? "");
    setPrefsFreeText(saved.studyPreferences ?? "");
    if (saved.wizardStep === "review" && saved.drafts.length > 0) {
      setLeftOut(saved.leftOut ?? []);
      if (saved.paid) {
        setPaidPrompt(buildTasksPrompt(saved.extractedText, saved.studyPreferences));
        setAsked(buildQuestionsPrompt(saved.extractedText, saved.studyPreferences, hasMultipleSections(saved.extractedText)));
      }
      const corrections = saved.review;
      setReviewItems(saved.drafts.map((draft, i) => ({
        draft,
        task: corrections?.items[i].task ?? transformDraft(draft),
        deleted: corrections?.items[i].deleted ?? false,
      })));
      startReview(corrections);
    }
  }

  function dismissResume() {
    forgetUnfinished();
    setPendingResume(null);
  }

  const saving = wizardStep === "review" && loading;

  function handleClose() {
    if (!saving && !analysis.current) close();
  }

  function close() {
    if (getUsername() === owner && !loadUnfinished(owner)?.paid) forgetUnfinished();
    props.onClose();
  }

  async function handleContinueUpload() {
    setExtracting(true);
    setFileError(null);
    try {
      const fileParts = await Promise.all(uploadedFiles.map((f) => extract(f)));
      const parts = [...fileParts];
      if (pasteText.trim()) parts.push(pasteText.trim());
      setExtractedText(parts.join("\n---\n"));
      setWizardStep("method");
    } catch (err) {
      setFileError(
        err instanceof Error ? err.message : t("syllabus.fileTypeError")
      );
    } finally {
      setExtracting(false);
    }
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    setFileError(null);
    const supported = [".pdf", ".csv", ".docx"];
    const unsupported = files.filter(
      (f) => !supported.some((ext) => f.name.toLowerCase().endsWith(ext))
    );
    const valid = files.filter((f) =>
      supported.some((ext) => f.name.toLowerCase().endsWith(ext))
    );
    if (unsupported.length > 0) {
      setFileError(t("syllabus.fileTypeError"));
    }
    if (valid.length > 0) {
      setUploadedFiles((prev) => {
        const existing = new Set(prev.map((f) => f.name));
        return [...prev, ...valid.filter((f) => !existing.has(f.name))];
      });
    }
  }

  function handleChooseManual() {
    setWizardMode("manual");
    setWizardStep("preferences");
  }

  function handleChooseAuto() {
    setWizardMode("auto");
    setWizardStep("preferences");
  }

  function handleContinuePreferences() {
    const prefs: StructuredPrefs = { section, weeklyClasses, examPrepDays, assignmentPrepDays, skipTypes, prefsFreeText };
    const serialized = serializePreferences(prefs);
    setStudyPreferences(serialized);
    if (asked !== buildQuestionsPrompt(extractedText, serialized, !!ownClasses || askSection)) {
      setAsked(undefined);
      setAmbiguityQuestions([]);
      setClarificationAnswer("");
      setPaidPrompt(undefined);
    }
    setPromptCopied(false);
    setWizardStep(wizardMode === "auto" ? "consent" : "prompt");
  }

  async function handleCopyPrompt() {
    try {
      await copyToClipboard(generatedPrompt);
    } catch {
      setPromptCopied(false);
      return;
    }
    setPromptCopied(true);
    setTimeout(() => setPromptCopied(false), 2000);
  }

  function handleContinueFromPrompt() {
    setPastedJson("");
    setPasteMessage(undefined);
    setWizardStep("paste");
  }

  function handlePasteImport() {
    if (!props.open) return;
    const result = validatePastedJson(pastedJson);
    if (result.error || !result.drafts.length) {
      setPasteMessage(result.error ? "pasteJsonError" : "noDraftsFound");
      return;
    }
    setPasteMessage(undefined);
    runningAnalysis?.abort();
    reviewResult(result, false);
  }

  function reviewResult({ drafts, leftOut }: ReturnType<typeof validatePastedJson>, paid: boolean) {
    const items = drafts.map(draft => ({ draft, task: transformDraft(draft), deleted: false }));
    setReviewItems(items);
    setLeftOut(leftOut);
    setPaidPrompt(paid && drafts.length ? second : undefined);
    if (drafts.length) keepUnfinished("review", drafts, {
      studyPreferences: preferences, leftOut, paid, review: reviewSnapshot(items, choice),
    });
    else keepText();
    startReview();
  }

  function cancelRequest() {
    analysis.current?.abort();
    analysis.current = null;
    setLoading(false);
    setCancelled(true);
  }

  async function handleAnalyze(tasksOnly = false) {
    if (!props.open || analysis.current || !offered || !stored || !isStillOwner() || generation !== getAuthGeneration()) return;
    setCancelled(false);
    setFailure(undefined);
    if (!tasksOnly && asked === first && ambiguityQuestions.length) {
      setWizardStep("clarify");
      return;
    }
    runningAnalysis?.abort();
    const controller = new AbortController();
    runningAnalysis = controller;
    analysis.current = controller;
    const { signal } = controller;
    const { revision } = stored;
    setLoading(true);
    async function request(prompt: string, questions: boolean) {
      const result = prompt.length > 400000 ? { reason: "too_long" }
        : await askClaude(owner, revision, prompt, signal);
      if (signal.aborted) return;
      const sameOwner = getRecoveryUsername() === owner;
      if (sameOwner && "text" in result) return result.text;
      const reason = sameOwner && "reason" in result ? result.reason : "changed";
      if (reason === "changed") refresh();
      setFailure({ questions, message: t(reason === "too_long" ? "syllabus.tooLong" : "textChanges.askError." + reason) });
      keepText();
    }
    try {
      if (asked !== first && tasksOnly) setAsked(first);
      if (asked !== first && !tasksOnly) {
        const text = await request(first, true);
        if (!text || signal.aborted) return;
        const list = (readArray(text) ?? []).filter((value): value is string => typeof value === "string").map(value => value.trim()).filter(Boolean);
        if (askSection) list.unshift(t("syllabus.sectionQuestion"));
        const questions = [...new Set(list)].slice(0, 5);
        setAmbiguityQuestions(questions);
        setAsked(first);
        if (questions.length) {
          setWizardStep("clarify");
          keepText();
          return;
        }
      }
      if (!isStillOwner() || generation !== getAuthGeneration() || !navigator.onLine) {
        setFailure({ questions: false, message: t("textChanges.askError.changed") });
        keepText();
        return;
      }
      const text = await request(second, false);
      if (!text || signal.aborted) return;
      const result = validatePastedJson(text);
      if (result.error) {
        setFailure({ questions: false, message: t("syllabus.pasteJsonError") });
        keepText();
        return;
      }
      reviewResult(result, true);
    } finally {
      if (!signal.aborted) {
        analysis.current = null;
        setLoading(false);
      }
    }
  }

  function goBack() {
    setFailure(undefined);
    setCancelled(false);
    setShowSent(false);
    switch (wizardStep) {
      case "method":
        setWizardStep("upload");
        break;
      case "preferences":
        setWizardStep("method");
        break;
      case "prompt":
        setWizardStep("preferences");
        break;
      case "paste":
        setWizardStep("prompt");
        break;
      case "consent":
        setWizardStep("preferences");
        break;
      case "clarify":
        setWizardStep("consent");
        break;
      case "review":
        setWizardStep(wizardMode === "manual" ? "paste" : "consent");
        break;
      default:
        break;
    }
  }

  function reviewSnapshot(items: ReviewItem[], answer: ParentChoice) {
    if (!review) return undefined;
    return { items: items.map(({ task, deleted }) => ({ task, deleted })), choice: answer, batchId: review.batchId };
  }

  function updateReview(items: ReviewItem[], answer = choice) {
    setReviewItems(items);
    setChoice(answer);
    if (!review || !owner || getRecoveryUsername() !== owner) return;
    const saved = loadUnfinished(owner);
    if (!saved || saved.savedAt !== known.current) return;
    saveUnfinished(owner, { ...saved, review: reviewSnapshot(items, answer) });
  }

  function toggleDeleted(idx: number) {
    updateReview(
      reviewItems.map((item, i) =>
        i === idx ? { ...item, deleted: !item.deleted } : item
      )
    );
  }

  function openEdit(idx: number) {
    setEditingIdx(idx);
    setTaskDialogOpen(true);
  }

  async function handleConfirm() {
    const raw = reviewItems
      .filter((item) => !item.deleted)
      .map((item) => item.task);
    if (!props.open || !review || loading || raw.length === 0) return;
    const answer: ParentChoice = oneTimeCount ? choice : { kind: "none" };
    const linked = applyImportParent(raw, props.getTasks(), answer, dayjs().format("YYYY-MM-DD"));
    if (!isStillOwner()) {
      setConfirmError(t("importParent.accountChanged"));
      return;
    }
    if (!linked) {
      setConfirmError(t("plan.parentGone"));
      return;
    }
    const tasksToImport = stampBatchId(linked.map(task =>
      answer.kind === "none" && task.type === "ONCE" ? { ...task, parentId: null } : task
    ), review.batchId);
    setLoading(true);
    setConfirmError(null);
    try {
      await whileSaving(known.current, () => callBatchImport(tasksToImport));
      forgetUnfinished();
      props.showToast(
        t("syllabus.importSuccess", { count: raw.length }),
        "success"
      );
      props.onImportSuccess();
      if (!onPage.current) return;
      close();
      if (!props.stayOnPage) navigate("/week");
    } catch {
      setConfirmError(t("syllabus.confirmError"));
      if (!onPage.current) {
        props.showToast(t("syllabus.confirmError"), "error");
        const saved = loadUnfinished(owner);
        if (saved && saved.savedAt === known.current) saveUnfinished(owner, saved);
      }
      setLoading(false);
    }
  }

  const waiting = loading && !saving;
  const preview = (text: string) => (
    <Box component="pre" tabIndex={0} sx={{ p: 1.5, bgcolor: "action.hover", borderRadius: 1, fontSize: "0.75rem",
      whiteSpace: "pre-wrap", overflowWrap: "anywhere", maxHeight: 240, overflow: "auto" }}>{text}</Box>
  );
  const activeCount = reviewItems.filter((item) => !item.deleted).length;
  const oneTimeCount = reviewItems.filter(item => !item.deleted && item.task.type === "ONCE").length;
  const editingItem = editingIdx !== null ? reviewItems[editingIdx] : null;
  const skipOptions = [
    t("syllabus.preferencesSkipLectures"),
    t("syllabus.preferencesSkipOfficeHours"),
    t("syllabus.preferencesSkipReadings"),
    t("syllabus.preferencesSkipLabs"),
    t("syllabus.preferencesSkipTutorials"),
  ];

  return (
    <>
      <QuestionDialog step={waiting ? "waiting" : pendingResume ? "resume" : wizardStep} open={props.open} onClose={handleClose} fullScreen={isMobile} fullWidth maxWidth="sm">
        <DialogTitle>{t(STEP_TITLE_KEY[wizardStep])}</DialogTitle>
        <DialogContent>
          {waiting ? (
            <Typography role="status">{t("syllabus.waiting")}</Typography>
          ) : pendingResume ? (
            <Stack spacing={2} sx={{ pt: 0.5 }}>
              <Alert
                severity="info"
                action={
                  <Stack direction="row" spacing={1}>
                    <Button
                      size="small"
                      color="inherit"
                      onClick={applyResume}
                    >
                      {t("syllabus.resume")}
                    </Button>
                    <Button
                      size="small"
                      color="inherit"
                      onClick={dismissResume}
                    >
                      {t("syllabus.startFresh")}
                    </Button>
                  </Stack>
                }
              >
                {t("syllabus.resumePrompt")}
              </Alert>
            </Stack>
          ) : wizardStep === "upload" ? (
            <Stack spacing={2} sx={{ pt: 0.5 }}>
              <TextField
                label={t("syllabus.pasteLabel")}
                multiline
                minRows={6}
                fullWidth
                value={pasteText}
                onChange={(e) => { setPasteText(e.target.value); setExtractedText(""); }}
              />
              <Button
                variant="outlined"
                startIcon={<UploadFileRoundedIcon />}
                onClick={() => fileInputRef.current?.click()}
              >
                {t("syllabus.uploadLabel")}
              </Button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.csv,.docx"
                hidden
                multiple
                onChange={handleFileChange}
              />
              {uploadedFiles.length > 0 && (
                <Stack direction="row" flexWrap="wrap" gap={1}>
                  {uploadedFiles.map((f) => (
                    <Chip
                      key={f.name}
                      label={f.name}
                      size="small"
                      onDelete={() =>
                        setUploadedFiles((prev) =>
                          prev.filter((x) => x.name !== f.name)
                        )
                      }
                    />
                  ))}
                </Stack>
              )}
              {fileError && <Alert severity="error">{fileError}</Alert>}
            </Stack>
          ) : wizardStep === "method" ? (
            <Stack spacing={2} sx={{ pt: 0.5 }}>
              <Button
                variant="outlined"
                fullWidth
                onClick={handleChooseManual}
                sx={{ justifyContent: "flex-start", textAlign: "left", p: 2 }}
              >
                <Stack spacing={0.5} alignItems="flex-start">
                  <Typography component="h3" variant="subtitle2">
                    {t("syllabus.methodManual")}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    {t("syllabus.methodManualDesc")}
                  </Typography>
                </Stack>
              </Button>
              <Button
                variant="outlined"
                fullWidth
                disabled={!offered}
                onClick={handleChooseAuto}
                sx={{ justifyContent: "flex-start", textAlign: "left", p: 2 }}
              >
                <Stack spacing={0.5} alignItems="flex-start">
                  <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
                    <Typography component="h3" variant="subtitle2">
                      {t("syllabus.methodAuto")}
                    </Typography>
                    {offered && <Chip
                      label={t("syllabus.methodAutoQuality")}
                      color="success"
                      size="small"
                    />}
                  </Stack>
                  <Typography variant="caption" color="text.secondary">
                    {t(offered ? "syllabus.methodAutoDesc" : stored === undefined ? "syllabus.unavailable" : "syllabus.needKey")}
                  </Typography>
                </Stack>
              </Button>
            </Stack>
          ) : wizardStep === "preferences" ? (
            <Stack spacing={3} sx={{ pt: 0.5 }}>
              <Stack spacing={0.75}>
                <Typography component="label" htmlFor="syllabus-section" variant="subtitle2">{t("syllabus.section")}</Typography>
                <TextField id="syllabus-section" fullWidth value={section} placeholder={t("syllabus.sectionHint")}
                  slotProps={{ htmlInput: { maxLength: 100 } }} onChange={event => setSection(event.target.value.slice(0, 100))}/>
              </Stack>
              <Stack spacing={0.75}>
                <Typography component="label" htmlFor="syllabus-weekly" variant="subtitle2">{t("syllabus.weekly")}</Typography>
                <TextField id="syllabus-weekly" fullWidth multiline minRows={2} value={weeklyClasses} placeholder={t("syllabus.weeklyHint")}
                  slotProps={{ htmlInput: { maxLength: 1000 } }} onChange={event => setWeeklyClasses(event.target.value.slice(0, 1000))}/>
              </Stack>
              <Stack spacing={0.75}>
                <Typography component="h3" variant="subtitle2">
                  {t("syllabus.preferencesExamDaysLabel")}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {t("syllabus.preferencesExamDaysHint")}
                </Typography>
                <TextField
                  value={examPrepDays}
                  onChange={(e) => setExamPrepDays(e.target.value.replace(/\D/g, ""))}
                  placeholder={t("syllabus.preferencesDaysPlaceholder")}
                  sx={{ width: 100 }}
                  inputProps={{ inputMode: "numeric" }}
                />
              </Stack>
              <Stack spacing={0.75}>
                <Typography component="h3" variant="subtitle2">
                  {t("syllabus.preferencesAssignDaysLabel")}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {t("syllabus.preferencesAssignDaysHint")}
                </Typography>
                <TextField
                  value={assignmentPrepDays}
                  onChange={(e) => setAssignmentPrepDays(e.target.value.replace(/\D/g, ""))}
                  placeholder={t("syllabus.preferencesDaysPlaceholder")}
                  sx={{ width: 100 }}
                  inputProps={{ inputMode: "numeric" }}
                />
              </Stack>
              <Stack spacing={1}>
                <Typography component="h3" variant="subtitle2">
                  {t("syllabus.preferencesSkipLabel")}
                </Typography>
                <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1 }}>
                  {skipOptions.map((label) => {
                    const selected = skipTypes.includes(label);
                    return (
                      <Chip
                        key={label}
                        label={label}
                        clickable
                        color={selected ? "primary" : "default"}
                        variant={selected ? "filled" : "outlined"}
                        onClick={() =>
                          setSkipTypes((prev) =>
                            selected
                              ? prev.filter((item) => item !== label)
                              : [...prev, label]
                          )
                        }
                      />
                    );
                  })}
                </Box>
                <Typography variant="caption" color="text.secondary">
                  {t("syllabus.preferencesSkipHint")}
                </Typography>
              </Stack>
              <Stack spacing={0.75}>
                <Typography component="h3" variant="subtitle2">
                  {t("syllabus.preferencesFreeTextLabel")}
                </Typography>
                <TextField
                  multiline
                  minRows={2}
                  fullWidth
                  value={prefsFreeText}
                  onChange={(e) => setPrefsFreeText(e.target.value)}
                />
              </Stack>
            </Stack>
          ) : wizardStep === "prompt" ? (
            <Stack spacing={2} sx={{ pt: 0.5 }}>
              <Alert severity="info" icon={false}>
                {t("syllabus.promptPrivacy")}
              </Alert>
              <Button
                variant="outlined"
                startIcon={
                  promptCopied ? (
                    <CheckRoundedIcon />
                  ) : (
                    <ContentCopyRoundedIcon />
                  )
                }
                onClick={() => void handleCopyPrompt()}
                color={promptCopied ? "success" : "primary"}
                data-testid="copy-prompt-button"
              >
                {promptCopied
                  ? t("syllabus.promptCopied")
                  : t("syllabus.promptCopy")}
              </Button>
              {preview(generatedPrompt)}
            </Stack>
          ) : wizardStep === "paste" ? (
            <Stack spacing={2} sx={{ pt: 0.5 }}>
              <TextField
                label={t("syllabus.pasteJsonLabel")}
                multiline
                minRows={8}
                fullWidth
                value={pastedJson}
                onChange={(e) => {
                  setPastedJson(e.target.value);
                  setPasteMessage(undefined);
                }}
                error={pasteMessage === "pasteJsonError"}
                helperText={pasteMessage && t("syllabus." + pasteMessage)}
              />
            </Stack>
          ) : wizardStep === "consent" ? (
            <Stack spacing={2} sx={{ pt: 0.5 }}>
              <Typography variant="body2">
                {offered ? t("syllabus.consentBody", { last4: stored.last4 }) : t("syllabus.unavailable")}
              </Typography>
              <Typography component="h3" variant="subtitle2">{t("syllabus.first")}</Typography>
              {preview(first)}
              <Typography component="h3" variant="subtitle2">{t("syllabus.second")}</Typography>
              {preview(second)}
            </Stack>
          ) : wizardStep === "clarify" ? (
            <Stack spacing={2} sx={{ pt: 0.5 }}>
              <Typography variant="body2" color="text.secondary">
                {t("syllabus.clarifyQuestionsHeader")}
              </Typography>
              <Stack component="ul" spacing={0.75} sx={{ pl: 2.5, m: 0 }}>
                {ambiguityQuestions.map((question) => (
                  <Typography component="li" variant="body2" key={question}>
                    {question}
                  </Typography>
                ))}
              </Stack>
              <TextField
                label={t("syllabus.clarifyAnswerLabel")}
                multiline
                minRows={3}
                fullWidth
                value={clarificationAnswer}
                onChange={(e) => setClarificationAnswer(e.target.value)}
              />
              <Typography variant="caption" color="text.secondary">
                {t("syllabus.clarifySkipHint")}
              </Typography>
              {offered && <Typography variant="body2">{t("syllabus.charge", { last4: stored.last4 })}</Typography>}
              <Button sx={{ minHeight: 44, alignSelf: "flex-start", px: 0 }} onClick={() => setShowSent(!showSent)}>{t(showSent ? "textChanges.hideSent" : "textChanges.showSent")}</Button>
              {showSent && preview(second)}
            </Stack>
          ) : reviewItems.length === 0 ? (
            <Box sx={{ pt: 0.5 }}>
              <Typography color="text.secondary">
                {t("syllabus.noDraftsFound")}
              </Typography>
            </Box>
          ) : (
            <Stack spacing={1.5} sx={{ pt: 0.5 }}>
              <Typography variant="body2" color="text.secondary">
                {t("syllabus.reviewHeader", { count: reviewItems.length })}
              </Typography>
              {!!leftOut.length && <Alert severity="warning">{t("syllabus.leftOut", { names: leftOut.join(", ") })}</Alert>}
              {review && oneTimeCount > 0 && <ImportParentChoice count={oneTimeCount} mixed={oneTimeCount < activeCount}
                current={props.getTasks()} today={today} parent={review.parent} choice={choice} onChange={answer => { updateReview(reviewItems, answer); setConfirmError(null); }} disabled={loading} />}
              {reviewItems.map((item, idx) => (
                <Card
                  key={`${item.draft.sourceText}-${idx}`}
                  variant="outlined"
                  sx={{
                    opacity: item.deleted ? 0.45 : 1,
                    transition: "opacity 0.15s",
                  }}
                >
                  <CardContent sx={{ py: 1.5, "&:last-child": { pb: 1.5 } }}>
                    <Stack spacing={0.75}>
                      <Stack
                        direction="row"
                        spacing={0.75}
                        alignItems="center"
                        flexWrap="wrap"
                      >
                        <Chip
                          label={item.draft.sourceType}
                          size="small"
                          color={
                            SOURCE_TYPE_COLOR[item.draft.sourceType] ??
                            "default"
                          }
                        />
                        <Chip size="small" label={t("priority.label", { value: priorityName(t, item.task.emergency) })} />
                        {item.draft.confidence === "low" && (
                          <Chip
                            label={t("syllabus.confidenceLow")}
                            size="small"
                            color="warning"
                          />
                        )}
                        <Typography
                          variant="body2"
                          fontWeight={600}
                          sx={{
                            textDecoration: item.deleted
                              ? "line-through"
                              : "none",
                          }}
                        >
                          {item.task.title}
                        </Typography>
                      </Stack>
                      <Typography
                        variant="caption"
                        color="text.secondary"
                        sx={{
                          display: "-webkit-box",
                          WebkitLineClamp: 2,
                          WebkitBoxOrient: "vertical",
                          overflow: "hidden",
                        }}
                      >
                        {item.draft.sourceText}
                      </Typography>
                      <Stack
                        direction="row"
                        spacing={0.5}
                        justifyContent="flex-end"
                      >
                        {!item.deleted && (
                          <Button
                            size="small"
                            startIcon={<EditRoundedIcon fontSize="small" />}
                            disabled={loading}
                            onClick={() => openEdit(idx)}
                          >
                            {t("syllabus.editItem")}
                          </Button>
                        )}
                        <Button
                          size="small"
                          disabled={loading}
                          color={item.deleted ? "primary" : "error"}
                          startIcon={
                            item.deleted ? (
                              <RestoreRoundedIcon fontSize="small" />
                            ) : (
                              <DeleteOutlineRoundedIcon fontSize="small" />
                            )
                          }
                          onClick={() => toggleDeleted(idx)}
                        >
                          {item.deleted
                            ? t("syllabus.restoreItem")
                            : t("syllabus.deleteItem")}
                        </Button>
                      </Stack>
                    </Stack>
                  </CardContent>
                </Card>
              ))}
            </Stack>
          )}
        </DialogContent>
        {failure && <Alert severity="error" sx={{ mx: 3 }}>{failure.message}</Alert>}
        {cancelled && <Alert severity="info" sx={{ mx: 3 }}>{t("syllabus.cancelled")}</Alert>}
        {wizardStep === "review" && confirmError && (
          <Alert severity="error" sx={{ mx: 3 }}>{confirmError}</Alert>
        )}
        <DialogActions
          sx={{
            flexDirection: { xs: "column", sm: "row" },
            gap: 1,
            px: { xs: 2, sm: 3 },
            pb: { xs: 2, sm: 2 },
            "& .MuiButton-root": {
              width: { xs: "100%", sm: "auto" },
            },
          }}
        >
          {waiting ? (
            <Button onClick={cancelRequest}>{t("common.cancel")}</Button>
          ) : pendingResume ? (
            <Button onClick={handleClose}>{t("common.cancel")}</Button>
          ) : wizardStep === "upload" ? (
            <>
              <Button onClick={handleClose}>{t("common.cancel")}</Button>
              <Button
                variant="contained"
                onClick={() => void handleContinueUpload()}
                disabled={extracting || (!pasteText.trim() && uploadedFiles.length === 0)}
                startIcon={extracting ? <CircularProgress size={16} /> : undefined}
              >
                {t("syllabus.next")}
              </Button>
            </>
          ) : wizardStep === "method" ? (
            <Button onClick={goBack}>{t("syllabus.back")}</Button>
          ) : wizardStep === "preferences" ? (
            <>
              <Button onClick={goBack}>{t("syllabus.back")}</Button>
              <Button variant="contained" onClick={handleContinuePreferences}>
                {t("syllabus.next")}
              </Button>
            </>
          ) : wizardStep === "prompt" ? (
            <>
              <Button onClick={goBack}>{t("syllabus.back")}</Button>
              <Button variant="contained" onClick={handleContinueFromPrompt}>
                {t("syllabus.promptNext")}
              </Button>
            </>
          ) : wizardStep === "paste" ? (
            <>
              <Button onClick={goBack}>{t("syllabus.back")}</Button>
              <Button
                variant="contained"
                onClick={handlePasteImport}
                disabled={!pastedJson.trim()}
              >
                {t("syllabus.pasteJsonNext")}
              </Button>
            </>
          ) : wizardStep === "consent" || wizardStep === "clarify" ? (
            <>
              <Button onClick={goBack}>{t("syllabus.back")}</Button>
              {(failure || !offered) && <Button onClick={() => {
                setWizardMode("manual");
                setFailure(undefined);
                setCancelled(false);
                setWizardStep("prompt");
              }}>{t("textChanges.copyInstead")}</Button>}
              {found && <Button variant="contained" onClick={() => {
                setFailure(undefined);
                setCancelled(false);
                startReview();
              }}>{t("syllabus.showFound")}</Button>}
              <Button variant={found ? "outlined" : "contained"} disabled={!offered}
                onClick={() => void handleAnalyze(!!failure || found || wizardStep === "clarify")}>
                {t(failure ? (failure.questions ? "syllabus.skipQuestions" : "textChanges.tryAgain")
                  : found ? "syllabus.askAgain" : wizardStep === "clarify" ? "syllabus.clarifyAnalyze" : "syllabus.consentConfirm")}
              </Button>
            </>
          ) : (
            <>
              {paidPrompt && <Button onClick={handleClose} disabled={loading}>{t("common.close")}</Button>}
              <Button onClick={goBack} disabled={loading}>
                {t("syllabus.back")}
              </Button>
              <Button
                variant="contained"
                onClick={() => void handleConfirm()}
                disabled={loading || activeCount === 0 || (oneTimeCount > 0 && !hasParentChoice(choice))}
                startIcon={loading ? <CircularProgress size={16} /> : undefined}
              >
                {loading
                  ? t("syllabus.importing")
                  : t("syllabus.confirmImport", { count: activeCount })}
              </Button>
            </>
          )}
        </DialogActions>
      </QuestionDialog>
      {editingItem && (
        <TaskDialog
          open={taskDialogOpen}
          mode="edit"
          task={editingItem.task}
          defaultDateYmd={editingItem.task.beginDate ?? today}
          onClose={() => {
            setTaskDialogOpen(false);
          }}
          onSave={(updatedTask) => {
            if (editingIdx === null) return;
            updateReview(
              reviewItems.map((item, i) =>
                i === editingIdx
                  ? { ...item, task: { ...updatedTask, trackCompletion: updatedTask.trackCompletion ?? item.task.trackCompletion } }
                  : item
              )
            );
            setTaskDialogOpen(false);
          }}
        />
      )}
    </>
  );
}
