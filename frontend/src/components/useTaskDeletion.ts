import dayjs from "dayjs";
import { useTranslation } from "react-i18next";
import type { Task } from "../types";
import type { ShowToast } from "../app/toast";
import { shownRepetition, isRecurringTask, putTasksBack, removeTaskFromCollection, restoreOccurrence, type TaskSaveScope } from "../app/tasks";
import { deleteSyllabusBatch } from "../app/storage";
import { ymd } from "../app/date";

// INPUT: access to the current tasks, the message function, and the reload after a server-side deletion
// OUTPUT: functions that remove tasks, one day of a series, or a whole syllabus
// EFFECT: Every removal shows a message with Undo, which also works after the page was left
export function useTaskDeletion(getTasks: () => Task[], setTasks: (tasks: Task[]) => void, showToast?: ShowToast, reloadTasks?: () => Promise<void>) {
  const { t } = useTranslation();

  function offerUndo(message: string, onAction: () => void, severity: "info" | "success" | "warning" = "info") {
    showToast?.(message, severity, { durationMs: 5000, actionLabel: t("note.undo"), onAction });
  }

  function putBack(removed: Task[]) {
    return () => setTasks(putTasksBack(getTasks(), removed));
  }

  function removeTasks(ids: ReadonlySet<string>, message = t("toast.taskDeleted")) {
    const current = getTasks();
    const removed = current.filter(task => ids.has(task.id));
    if (!removed.length) return;
    setTasks(current.filter(task => !ids.has(task.id)));
    offerUndo(message, putBack(removed));
  }

  function removeDay(source: Task, day: string) {
    const original = source.occurrenceOverrides?.[day];
    setTasks(removeTaskFromCollection(getTasks(), source.id, { editingSourceTask: source, scope: "single", occurrenceDateYmd: day }));
    offerUndo(t(shownRepetition(source, day).shownDay === ymd(dayjs()) ? "plan.skippedToday" : "plan.skipped"), () => {
      const latest = getTasks();
      const series = latest.find(task => task.id === source.id);
      if (!series) return showToast?.(t("toast.taskAlreadyDeleted"), "info");
      if (!isRecurringTask(series)) return showToast?.(t("note.changedElsewhere"), "info");
      setTasks(restoreOccurrence(latest, source.id, day, original));
    });
  }

  function remove(source: Task, scope?: TaskSaveScope, day?: string) {
    if (scope === "single" && day && isRecurringTask(source)) removeDay(source, day);
    else removeTasks(new Set([source.id]));
  }

  async function removeSyllabus(batchId: string) {
    const isIncluded = (task: Task) => task.syllabusImportBatchId === batchId;
    const removed = getTasks().filter(isIncluded);
    if (!removed.length) {
      showToast?.(t("toast.taskAlreadyDeleted"), "info");
      return true;
    }
    let refused = false;
    const deleted = await deleteSyllabusBatch(batchId, removed.map(task => task.id), () => { refused = true; }).then(() => true, () => false);
    const describe = (message: string) => refused ? message + " " + t("app.taskChangesRefused") : message;
    await reloadTasks?.().catch(() => undefined);
    if (getTasks().some(isIncluded)) {
      if (!deleted) {
        showToast?.(describe(t("toast.syllabusDeleteFailed")), "error");
        return false;
      }
      setTasks(getTasks().filter(task => !isIncluded(task)));
    }
    offerUndo(describe(t("toast.syllabusDeleted")), putBack(removed), refused ? "warning" : "success");
    return true;
  }

  return { remove, removeDay, removeSyllabus, removeTasks };
}
