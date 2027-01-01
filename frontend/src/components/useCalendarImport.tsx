import { type RefObject, useEffect, useRef, useState } from "react";
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle } from "@mui/material";
import dayjs from "dayjs";
import { useTranslation } from "react-i18next";
import { calendarImportMessage, mergeImportedTasks, parseIcsTasks, type IcsImportResult } from "../app/ics";
import { applyImportParent, hasParentChoice, type ParentChoice } from "../app/importParent";
import { canSend, getUsername } from "../app/storage";
import { newOneTimeTask } from "../app/tasks";
import type { Task } from "../types";
import { ImportParentChoice } from "./ImportParentChoice";

type Phase = "idle" | "reading" | "asking" | "saving";
type Calendar = IcsImportResult & { name: string; text: string };
type Options = {
  importButtonRef: RefObject<HTMLElement | null>;
  getTasks: () => Task[];
  ensureTasksLoaded?: () => Promise<boolean>;
  save: (items: Task[], current: Task[]) => void | Promise<boolean>;
  showToast?: (message: string, severity: "success" | "error" | "warning") => void;
};

export function useCalendarImport({ importButtonRef, getTasks, ensureTasksLoaded, save, showToast }: Options) {
  const { t } = useTranslation();
  const [pending, setPending] = useState<{ file: Calendar; parent: Task }>();
  const [choice, setChoice] = useState<ParentChoice>({ kind: "none" });
  const [error, setError] = useState("");
  const [phase, setPhase] = useState<Phase>("idle");
  const activePhase = useRef<Phase>("idle");
  const wasOpen = useRef(false);
  const open = !!pending;
  useEffect(() => {
    if (wasOpen.current && !open) importButtonRef.current?.focus();
    wasOpen.current = open;
  }, [open, importButtonRef]);
  const saving = phase === "saving";
  function changePhase(next: Phase) {
    activePhase.current = next;
    setPhase(next);
  }
  const today = () => dayjs().format("YYYY-MM-DD");

  async function submit(file: Calendar, answer: ParentChoice, inDialog: boolean) {
    if (activePhase.current === "saving") return;
    function report(message: string) {
      changePhase(inDialog ? "asking" : "idle");
      if (inDialog) setError(message);
      else showToast?.(message, "error");
    }
    changePhase("saving");
    setError("");
    try {
      const current = getTasks();
      const kept: string[] = [];
      const merged = mergeImportedTasks(parseIcsTasks(file.text, current).tasks, current, kept);
      const items = applyImportParent(merged, current, answer, today());
      if (!canSend()) return report(t("importParent.accountChanged"));
      if (!items) return report(t("plan.parentGone"));
      const complete = !items.length || await save(items, current) !== false;
      setPending(undefined);
      changePhase("idle");
      if (!complete) return showToast?.(t("today.importPartly", { name: file.name }), "warning");
      showToast?.(calendarImportMessage(t, file.name, merged.length, file.skippedCount, kept, file.unknownZones), file.unknownZones ? "warning" : "success");
    } catch (error) {
      if (error instanceof DOMException && error.name === "QuotaExceededError") {
        changePhase(inDialog ? "asking" : "idle");
        return;
      }
      report(t("today.importError", { name: file.name }));
    }
  }

  async function read(file: File | null) {
    if (!file) return;
    if (activePhase.current !== "idle") {
      showToast?.(t("today.importError", { name: file.name }), "error");
      return;
    }
    const owner = getUsername();
    changePhase("reading");
    try {
      const text = await file.text();
      const parsed = { ...parseIcsTasks(text), name: file.name, text };
      if (!parsed.tasks.length) {
        showToast?.(t("today.importEmpty", { name: file.name }), "error");
      } else if (ensureTasksLoaded && !await ensureTasksLoaded()) {
        showToast?.(t("today.importNotLoaded"), "error");
      } else if (parsed.tasks.some(item => item.type === "ONCE")) {
        if (!importButtonRef.current) {
          if (canSend() && getUsername() === owner) showToast?.(t("today.importError", { name: file.name }), "error");
          return;
        }
        setPending({ file: parsed, parent: newOneTimeTask(null) });
        setChoice({ kind: "none" });
        setError("");
        changePhase("asking");
        return;
      } else {
        await submit(parsed, { kind: "none" }, false);
        return;
      }
    } catch {
      showToast?.(t("today.importError", { name: file.name }), "error");
    }
    changePhase("idle");
  }

  const count = pending?.file.tasks.filter(task => task.type === "ONCE").length ?? 0;
  function cancel() {
    if (activePhase.current !== "asking") return;
    setPending(undefined);
    changePhase("idle");
  }
  const dialog = pending && <Dialog open fullWidth maxWidth="xs" aria-labelledby="calendar-import-title" onClose={cancel}>
    <DialogTitle id="calendar-import-title">{t("today.importIcs")}</DialogTitle>
    <DialogContent>
      <ImportParentChoice count={count} mixed={count < pending.file.tasks.length} current={getTasks()} today={today()}
        parent={pending.parent} choice={choice} onChange={answer => { setChoice(answer); setError(""); }} disabled={saving} />
    </DialogContent>
    {error && <Alert severity="error" sx={{ mx: 3 }}>{error}</Alert>}
    <DialogActions>
      <Button onClick={cancel} disabled={saving}>{t("common.cancel")}</Button>
      <Button variant="contained" disabled={saving || !hasParentChoice(choice)} onClick={() => void submit(pending.file, choice, true)}>{t("importParent.import")}</Button>
    </DialogActions>
  </Dialog>;
  return { read, busy: phase !== "idle", open, dialog };
}
