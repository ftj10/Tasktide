import { useRef, useState, type MouseEvent } from "react";
import { useTranslation } from "react-i18next";
import type { Task } from "../types";
import type { ShowToast } from "../app/toast";
import { getTaskOccurrence, isRecurringTask, isScheduleOnly, saveTaskCollection, type TaskSaveScope } from "../app/tasks";
import { removeChecklistLine } from "../app/noteMarkup";
import { useNoteEditor } from "./useNoteEditor";

export function useTaskNotes(getTasks: () => Task[], setTasks: (tasks: Task[]) => void, defaultDay: string,
  unavailable: (id: string) => boolean, showToast?: ShowToast, pageKey?: string) {
  const { t } = useTranslation();
  const [scopeRequest, setScopeRequest] = useState<{ date: string; choose: (scope: TaskSaveScope) => void }>();

  const editor = useNoteEditor(unavailable, showToast, () => setScopeRequest(undefined), pageKey);

  function saveNote(selectedDay: string, id: string, text: string, scope: TaskSaveScope, noteEdit = { occurrenceDescription: scope === "single" ? text : undefined }) {
    const current = getTasks();
    const source = current.find(item => item.id === id);
    if (!source) {
      showToast?.(t("toast.taskAlreadyDeleted"), "info");
      return false;
    }
    if (source.completedAt && !isScheduleOnly(source)) return false;
    const dayOverride = source.occurrenceOverrides?.[selectedDay];
    if (dayOverride?.deleted || (dayOverride?.completedAt && !isScheduleOnly(source))) return;
    const task = scope === "single" ? getTaskOccurrence(source, selectedDay) : source;
    if (!task) return;
    setTasks(saveTaskCollection(current, { ...task, description: text, updatedAt: new Date().toISOString() }, {
      editingSourceTask: source, scope, noteEdit, occurrenceDateYmd: selectedDay,
    }));
    return true;
  }

  const checkboxScopes = useRef(new Map<string, TaskSaveScope>());

  function toggleCheckbox(task: Task & { shownDay?: string }, offset: number, selectedDay = defaultDay) {
    const before = task.description ?? "";
    function choose(scope: TaskSaveScope) {
      if (isRecurringTask(task)) checkboxScopes.current.set(task.id, scope);
      const original = getTasks().find(item => item.id === task.id);
      if (!original) {
        showToast?.(t("toast.taskAlreadyDeleted"), "info");
        return;
      }
      const previous = scope === "series" ? original.description ?? "" : before;
      const dayDescription = original.occurrenceOverrides?.[selectedDay]?.description;
      if (!saveNote(selectedDay, task.id, removeChecklistLine(before, offset), scope)) return;
      showToast?.(t("note.itemRemoved"), "info", {
        actionLabel: t("note.undo"), durationMs: 5000, onAction: () => void saveNote(selectedDay, task.id, previous, scope, { occurrenceDescription: dayDescription }),
      });
    }
    const remembered = checkboxScopes.current.get(task.id);
    if (isRecurringTask(task) && !remembered) setScopeRequest({ choose, date: task.shownDay ?? selectedDay });
    else choose(remembered ?? "series");
  }

  function openNote(event: MouseEvent, id: string, task: Task & { shownDay?: string }, selectedDay = defaultDay) {
    editor.open(event, id, task.description ?? "", (text, leaving) => {
      const recurring = isRecurringTask(task);
      function choose(scope: TaskSaveScope) {
        if (!saveNote(selectedDay, task.id, text, scope)) return editor.lost();
        editor.setEdit(undefined);
        showToast?.(t(leaving && recurring ? "toast.noteSavedForDay" : "toast.taskUpdated"));
      }
      if (recurring && !leaving) setScopeRequest({ choose, date: task.shownDay ?? selectedDay });
      else choose(recurring ? "single" : "series");
    });
  }

  const noteHeld = useRef(false);
  function holdNoteFocus(event: MouseEvent) {
    const target = event.target as Element;
    noteHeld.current = !!editor.edit && event.currentTarget.contains(target)
      && !target.closest('input:not([type="checkbox"])') && !!target.closest("button, a, input, label, [role=checkbox]");
    if (noteHeld.current) event.preventDefault();
  }
  function saveHeldNote() {
    if (!noteHeld.current) return;
    noteHeld.current = false;
    if (document.activeElement instanceof HTMLTextAreaElement) document.activeElement.blur();
  }
  function waitForScope(event: MouseEvent) {
    if (!scopeRequest || !event.currentTarget.contains(event.target as Element)) return;
    event.preventDefault();
    event.stopPropagation();
  }
  return { noteEvents: { onMouseDown: holdNoteFocus, onMouseUpCapture: saveHeldNote, onClickCapture: waitForScope }, editor, scopeRequest, setScopeRequest, toggleCheckbox, openNote };
}
