// INPUT: reminder collection and reminder save callback
// OUTPUT: reminder list page with create, edit, and complete actions
// EFFECT: Runs the persistent reminder feature outside the date-based task flows
import type { ShowToast } from "../app/toast";
import { removeChecklistLine } from "../app/noteMarkup";
import { useNoteEditor } from "../components/useNoteEditor";
import { EditableNote } from "../components/EditableNote";
import { useLayoutEffect, useRef, useState } from "react";
import {
  Box,
  Button,
  Paper,
  Typography,
} from "@mui/material";
import AddRoundedIcon from "@mui/icons-material/AddRounded";
import NotificationsActiveOutlinedIcon from "@mui/icons-material/NotificationsActiveOutlined";
import { useTranslation } from "react-i18next";

import type { Reminder } from "../types";
import { CaptureField } from "../components/PlanCapture";
import { ReminderDialog } from "../components/ReminderDialog";
import { ReminderCard } from "./ReminderCard";

export function ReminderPage(props: {
  reminders: Reminder[];
  getReminders?: () => Reminder[];
  setReminders: (next: Reminder[]) => void;
  showToast?: ShowToast;
}) {
  const { t } = useTranslation();
  const { showToast } = props;
  const [title, setTitle] = useState("");
  const focusAfterDone = useRef<string>(undefined);
  const [openId, setOpenId] = useState<string>();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Reminder | undefined>();

  const latestReminders = useRef(props.reminders);
  useLayoutEffect(() => { latestReminders.current = props.reminders; }, [props.reminders]);
  const getReminders = props.getReminders ?? (() => latestReminders.current);
  const editor = useNoteEditor(id => !props.reminders.some(item => item.id === id && !item.done), showToast);
  useLayoutEffect(() => {
    if (editor.edit) setOpenId(undefined);
  }, [editor.edit]);
  const sortedReminders = [...props.reminders]
    .filter((r) => !r.done)
    .sort((a, b) => (a.emergency ?? 5) - (b.emergency ?? 5));

  useLayoutEffect(() => {
    if (!focusAfterDone.current) return;
    document.getElementById(focusAfterDone.current)?.focus();
    focusAfterDone.current = undefined;
  }, [props.reminders]);

  function upsert(reminder: Reminder, isEditing = !!editing) {
    const current = getReminders();
    props.setReminders(current.some(r => r.id === reminder.id)
      ? current.map(r => r.id === reminder.id ? reminder : r) : [...current, reminder]);
    setDialogOpen(false);
    showToast?.(isEditing ? t("toast.reminderUpdated") : t("toast.reminderCreated"));
  }

  function toggleCheckbox(reminder: Reminder, offset: number) {
    function save(content: string) {
      props.setReminders(getReminders().map(item => item.id === reminder.id
        ? { ...item, content, updatedAt: new Date().toISOString() } : item));
    }
    save(removeChecklistLine(reminder.content, offset));
    showToast?.(t("note.itemRemoved"), "info", {
      actionLabel: t("note.undo"), onAction: () => save(reminder.content), durationMs: 5000,
    });
  }

  function doMarkDone(reminder: Reminder) {
    const index = sortedReminders.indexOf(reminder);
    const next = sortedReminders[index + 1] ?? sortedReminders[index - 1];
    focusAfterDone.current = next ? `reminder-actions-${next.id}` : "empty-reminder-add";
    setOpenId(undefined);
    props.setReminders(
      getReminders().map((currentReminder) =>
        currentReminder.id === reminder.id
          ? { ...currentReminder, done: true, updatedAt: new Date().toISOString() }
          : currentReminder
      )
    );
    showToast?.(t("toast.reminderDone"), "success", {
      actionLabel: t("note.undo"), durationMs: 5000,
      onAction: () => {
        const rows = getReminders();
        const current = rows.find(item => item.id === reminder.id);
        if (!current) return showToast?.(t("reminder.gone"), "info");
        if (current.done) props.setReminders(rows.map(item => item === current ? { ...item, done: false } : item));
      },
    });
  }

  return (
    <Box
      sx={{
        width: "100%",
        maxWidth: "lg",
        minHeight: "100dvh",
        mx: "auto",
        px: { xs: 2, md: 3 },
        pt: { xs: 1, sm: 2, md: 3 },
        pb: { xs: "calc(64px + env(safe-area-inset-bottom))", md: 3 },
        overflowX: "hidden",
      }}
    >
      <Box sx={{ mb: 2.5 }}>
        <CaptureField permanent inputId="reminder-title" label={t("reminder.capture")} buttonLabel={t("common.add")}
          text={title} change={setTitle} onEmpty={() => { setEditing(undefined); setDialogOpen(true); }}
          add={value => {
            const now = new Date().toISOString();
            upsert({ id: crypto.randomUUID(), title: value, content: "", emergency: 5,
              done: false, createdAt: now, updatedAt: now }, false);
            return true;
          }} />
      </Box>

      {sortedReminders.length === 0 ? (
        <Paper
          elevation={0}
          sx={{
            mt: 4,
            py: 8,
            textAlign: "center",
            border: "1px dashed",
            borderColor: "divider",
            bgcolor: "background.paper",
          }}
        >
          <Box sx={{ color: "text.disabled", mb: 1.5, display: "flex", justifyContent: "center" }}>
            <NotificationsActiveOutlinedIcon sx={{ fontSize: 48 }} />
          </Box>
          <Typography color="text.secondary" sx={{ fontWeight: 600, mb: 2 }}>
            {t("reminder.empty")}
          </Typography>
          <Button
            variant="outlined"
            startIcon={<AddRoundedIcon />}
            id="empty-reminder-add"
            onClick={() => document.getElementById("reminder-title")?.focus()}
            sx={{ borderRadius: 2.5, minHeight: 44 }}
          >
            {t("reminder.addReminder")}
          </Button>
        </Paper>
      ) : (
        <Box>
          {sortedReminders.map(reminder => (
            <ReminderCard key={reminder.id} reminder={reminder} open={openId === reminder.id}
              onOpen={open => { if (!dialogOpen) setOpenId(open ? reminder.id : undefined); }}
              onEdit={() => { setEditing(reminder); setDialogOpen(true); }}
              onDone={() => doMarkDone(reminder)}
              onNote={event => editor.open(event, reminder.id, reminder.content, content => {
                const current = getReminders().find(item => item.id === reminder.id && !item.done);
                if (!current) return editor.lost();
                editor.setEdit(undefined);
                upsert({ ...current, content, updatedAt: new Date().toISOString() }, true);
              })}>
              {(reminder.content || editor.edit?.id === reminder.id) && (
                <Typography component="div" variant="body1" sx={{ mt: 1, color: "text.secondary",
                  whiteSpace: "pre-wrap", fontSize: { xs: "0.9rem", sm: "0.95rem" } }}>
                  <EditableNote id={reminder.id} source={reminder.content} editor={editor}
                    onToggleCheckbox={offset => toggleCheckbox(reminder, offset)} />
                </Typography>
              )}
            </ReminderCard>
          ))}
        </Box>
      )}

      <ReminderDialog
        open={dialogOpen}
        mode={editing ? "edit" : "create"}
        reminder={editing}
        onClose={() => {
          setDialogOpen(false);
          setEditing(undefined);
        }}
        onSave={upsert}
      />
    </Box>
  );
}
