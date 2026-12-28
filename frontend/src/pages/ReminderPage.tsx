// INPUT: reminder collection and reminder save callback
// OUTPUT: reminder list page with create, edit, and complete actions
// EFFECT: Runs the persistent reminder feature outside the date-based task flows
import type { ShowToast } from "../app/toast";
import { removeChecklistLine } from "../app/noteMarkup";
import { useNoteEditor } from "../components/useNoteEditor";
import { EditableNote } from "../components/EditableNote";
import { NoteMarkup } from "../components/NoteMarkup";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  IconButton,
  Paper,
  Tooltip,
  Stack,
  Typography,
} from "@mui/material";
import { alpha } from "@mui/material/styles";
import CheckRounded from "@mui/icons-material/CheckRounded";
import ContentCopyRounded from "@mui/icons-material/ContentCopyRounded";
import EditIcon from "@mui/icons-material/Edit";
import CheckIcon from "@mui/icons-material/Check";
import AddRoundedIcon from "@mui/icons-material/AddRounded";
import NotificationsActiveOutlinedIcon from "@mui/icons-material/NotificationsActiveOutlined";
import { useTranslation } from "react-i18next";

import type { Reminder } from "../types";
import { ReminderDialog } from "../components/ReminderDialog";
import { copyToClipboard, formatReminderForCopy } from "../app/clipboard";
import { getPriorityAccent } from "../app/priorities";

function ReminderCopyButton({ reminder }: { reminder: Reminder }) {
  const { t } = useTranslation();

  const [copies, setCopies] = useState(0);

  useEffect(() => {
    if (!copies) return;
    const timer = window.setTimeout(() => setCopies(0), 1500);
    return () => window.clearTimeout(timer);
  }, [copies]);

  async function handleCopy() {
    try {
      await copyToClipboard(formatReminderForCopy(reminder));
      setCopies(count => count + 1);
    } catch {
      setCopies(0);
    }
  }

  return (
    <Tooltip title={t(copies ? "reminder.copied" : "reminder.copy")}>
      <IconButton
        size="small"
        sx={{ width: 28, height: 28 }}
        aria-label={t("reminder.copy")}
        data-testid="reminder-copy-button"
        onClick={handleCopy}
      >
        {copies ? (
          <CheckRounded color="success" sx={{ fontSize: 16 }} />
        ) : (
          <ContentCopyRounded sx={{ fontSize: 16 }} />
        )}
      </IconButton>
    </Tooltip>
  );
}

export function ReminderPage(props: {
  reminders: Reminder[];
  getReminders?: () => Reminder[];
  setReminders: (next: Reminder[]) => void;
  showToast?: ShowToast;
}) {
  const { t } = useTranslation();
  const { showToast } = props;
  const navigate = useNavigate();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Reminder | undefined>();

  const latestReminders = useRef(props.reminders);
  useLayoutEffect(() => { latestReminders.current = props.reminders; }, [props.reminders]);
  const getReminders = props.getReminders ?? (() => latestReminders.current);
  const editor = useNoteEditor(id => !props.reminders.some(item => item.id === id && !item.done), showToast);
  const sortedReminders = [...props.reminders]
    .filter((r) => !r.done)
    .sort((a, b) => (a.emergency ?? 5) - (b.emergency ?? 5));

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
    props.setReminders(
      getReminders().map((currentReminder) =>
        currentReminder.id === reminder.id
          ? { ...currentReminder, done: true, updatedAt: new Date().toISOString() }
          : currentReminder
      )
    );
    showToast?.(t("toast.reminderDone"));
  }

  return (
    <Box
      sx={{
        width: "100%",
        maxWidth: "lg",
        minHeight: "100dvh",
        mx: "auto",
        px: { xs: 0, sm: 2, md: 3 },
        pt: { xs: 1, sm: 2, md: 3 },
        pb: { xs: "calc(64px + env(safe-area-inset-bottom))", md: 3 },
        overflowX: "hidden",
      }}
    >
      <Paper
        elevation={0}
        sx={{
          mb: 2.5,
          p: { xs: 2, sm: 2.5 },
          borderRadius: { xs: 0, sm: 2 },
          border: "1px solid",
          borderColor: "divider",
          background: "#ffffff",
        }}
      >
        <Stack
          direction="row"
          justifyContent="space-between"
          alignItems="center"
          flexWrap="wrap"
          gap={1.5}
        >
          <Stack direction="row" spacing={1.5} alignItems="center">
            <Box
              sx={{
                width: 40,
                height: 40,
                borderRadius: 2,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                bgcolor: alpha("#ef4444", 0.1),
                color: "#ef4444",
              }}
            >
              <NotificationsActiveOutlinedIcon />
            </Box>
            <Box>
              <Typography
                variant="h5"
                fontWeight={800}
                sx={{ fontSize: { xs: "1.15rem", sm: "1.5rem" }, lineHeight: 1.1 }}
              >
                {t("reminder.title")}
              </Typography>
              <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>
                {sortedReminders.length} · {t("nav.reminders")}
              </Typography>
            </Box>
          </Stack>
          <Button
            variant="contained"
            startIcon={<AddRoundedIcon />}
            onClick={() => {
              setEditing(undefined);
              setDialogOpen(true);
            }}
            sx={{ borderRadius: 2.5 }}
          >
            {t("reminder.addReminder")}
          </Button>
        </Stack>
      </Paper>

      {sortedReminders.length === 0 ? (
        <Paper
          elevation={0}
          sx={{
            mt: 4,
            py: 8,
            textAlign: "center",
            borderRadius: { xs: 0, sm: 2 },
            border: "1px dashed",
            borderColor: "divider",
            bgcolor: "#ffffff",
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
            onClick={() => {
              setEditing(undefined);
              setDialogOpen(true);
            }}
            sx={{ borderRadius: 2.5 }}
          >
            {t("reminder.addReminder")}
          </Button>
        </Paper>
      ) : (
        <Box>
          {sortedReminders.map((reminder) => {
            const color = getPriorityAccent(reminder.emergency);
            return (
              <Card
                key={reminder.id}
                onDoubleClick={event => editor.open(event, reminder.id, reminder.content)}
                sx={{
                  mb: 1.5,
                  position: "relative",
                  overflow: "hidden",
                  opacity: reminder.done ? 0.6 : 1,
                  borderRadius: 2,
                  transition: "transform 180ms ease, box-shadow 180ms ease",
                  "&:hover": {
                    transform: editor.edit?.id === reminder.id ? "none" : "translateY(-2px)",
                    boxShadow: "0 2px 8px rgba(15,23,42,0.08)",
                  },
                  "&::before": {
                    content: '""',
                    position: "absolute",
                    left: 0,
                    top: 0,
                    bottom: 0,
                    width: 6,
                    background: `linear-gradient(180deg, ${color}, ${alpha(color, 0.6)})`,
                  },
                  background: `linear-gradient(135deg, ${alpha(color, 0.04)}, rgba(255,255,255,1) 60%)`,
                }}
              >
                <CardContent sx={{ pl: "22px !important" }}>
                  <Stack
                    direction={{ xs: "column", sm: "row" }}
                    justifyContent="space-between"
                    spacing={2}
                  >
                    <Box sx={{ minWidth: 0, flexGrow: 1 }}>
                      <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
                        <Typography
                          variant="h6"
                          fontWeight={700}
                          sx={{
                            textDecoration: reminder.done ? "line-through" : "none",
                            fontSize: { xs: "1rem", sm: "1.2rem" },
                          }}
                        >
                          <NoteMarkup source={reminder.title} mode="title" />
                        </Typography>
                        <Chip
                          label={`P${reminder.emergency}`}
                          size="small"
                          sx={{
                            bgcolor: alpha(color, 0.9),
                            color: "#fff",
                            fontWeight: 700,
                            height: 22,
                            fontSize: "0.7rem",
                          }}
                        />
                      </Stack>
                      {(reminder.content || editor.edit?.id === reminder.id) && (
                        <Typography component="div"
                          variant="body1"
                          sx={{
                            mt: 1,
                            color: "text.secondary",
                            whiteSpace: "pre-wrap",
                            fontSize: { xs: "0.9rem", sm: "0.95rem" },
                          }}
                        >
                          <EditableNote
                            id={reminder.id}
                            source={reminder.content}
                            editor={editor}
                            onToggleCheckbox={offset => toggleCheckbox(reminder, offset)}
                            onSave={content => {
                              const current = getReminders().find(item => item.id === reminder.id && !item.done);
                              if (!current) return;
                              editor.setEdit(undefined);
                              upsert({ ...current, content, updatedAt: new Date().toISOString() }, true);
                            }}
                          />
                        </Typography>
                      )}
                    </Box>

                    <Stack direction="row" useFlexGap flexWrap="wrap" spacing={1} alignItems="flex-start" flexShrink={0}>
                      <ReminderCopyButton reminder={reminder} />
                      <Button
                        size="small"
                        variant="outlined"
                        startIcon={<EditIcon />}
                        onClick={() => {
                          setEditing(reminder);
                          setDialogOpen(true);
                        }}
                        sx={{ borderRadius: 2 }}
                      >
                        {t("reminder.modify")}
                      </Button>
                      <Button size="small" sx={{ borderRadius: 2 }}
                        onClick={() => navigate("/", { state: { textChanges: formatReminderForCopy(reminder) } })}>
                        {t("textChanges.addToPlan")}
                      </Button>
                      {!reminder.done && (
                        <Button
                          size="small"
                          variant="contained"
                          color="success"
                          startIcon={<CheckIcon />}
                          onClick={() => doMarkDone(reminder)}
                          sx={{ borderRadius: 2 }}
                        >
                          {t("common.done")}
                        </Button>
                      )}
                    </Stack>
                  </Stack>
                </CardContent>
              </Card>
            );
          })}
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
