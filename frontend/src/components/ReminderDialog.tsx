// INPUT: reminder editing state and reminder callbacks
// OUTPUT: reminder editor dialog
// EFFECT: Creates or updates reminder records for the reminder feature
import { priorityName } from "../app/priorities";
import { useEffect, useState } from "react";
import {
    Box,
    Button,
    Dialog,
    DialogActions,
    DialogContent,
    DialogTitle,
    FormControl,
    InputLabel,
    MenuItem,
    Select,
    TextField,
    Stack,
    useMediaQuery,
    useTheme,
} from "@mui/material";
import { useTranslation } from "react-i18next";
import type { Reminder } from "../types";

type Props = {
    open: boolean;
    mode: "create" | "edit";
    reminder?: Reminder;
    onClose: () => void;
    onSave: (r: Reminder) => void;
};

// INPUT: reminder dialog props
// OUTPUT: reminder form UI
// EFFECT: Keeps reminder draft fields aligned with create and edit flows
export function ReminderDialog({ open, mode, reminder, onClose, onSave }: Props) {
    const { t } = useTranslation();
    const theme = useTheme();
    const isMobile = useMediaQuery(theme.breakpoints.down("sm"));
    const [title, setTitle] = useState("");
    const [content, setContent] = useState("");
    const [emergency, setEmergency] = useState<number>(5);

    useEffect(() => {
        if (open) {
            if (mode === "edit" && reminder) {
                setTitle(reminder.title);
                setContent(reminder.content || "");
                setEmergency(reminder.emergency ?? 5);
            } else {
                setTitle("");
                setContent("");
                setEmergency(5);
            }
        }
    }, [open, mode, reminder]);

    const handleSave = () => {
        if (!open || !title.trim()) return;

        const now = new Date().toISOString();
        const newReminder: Reminder = {
            id: mode === "edit" && reminder ? reminder.id : crypto.randomUUID(),
            title: title.trim(),
            content: content.trim(),
            emergency,
            done: mode === "edit" && reminder ? reminder.done : false,
            createdAt: mode === "edit" && reminder ? reminder.createdAt : now,
            updatedAt: now,
        };

        onSave(newReminder);
    };

    return (
        <Dialog
            open={open}
            onClose={onClose}
            fullWidth
            fullScreen={isMobile}
            maxWidth="sm"
            PaperProps={{
                sx: {
                    mx: { xs: 0, sm: 2 },
                },
            }}
        >
            <DialogTitle>{mode === "create" ? t("reminder.createTitle") : t("reminder.editTitle")}</DialogTitle>
            <DialogContent dividers>
                <Stack spacing={2} sx={{ mt: 1 }}>
                    <TextField
                        label={t("reminder.reminderTitle")}
                        fullWidth
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        autoFocus
                    />
                    <TextField
                        label={t("reminder.notesOptional")}
                        fullWidth
                        multiline
                        rows={3}
                        value={content}
                        onChange={(e) => setContent(e.target.value)}
                    />
                    <Box component="small" sx={{ color: "text.secondary" }}>{t("note.hint")}</Box>
                    <FormControl fullWidth>
                        <InputLabel id="reminder-priority-label">{t("common.priority")}</InputLabel>
                        <Select
                            labelId="reminder-priority-label" value={emergency}
                            label={t("common.priority")}
                            onChange={(e) => setEmergency(Number(e.target.value))}
                        >
                            {[1, 2, 3, 4, 5].map((val) => (
                                <MenuItem key={val} value={val}>
                                    {priorityName(t, val)}
                                </MenuItem>
                            ))}
                        </Select>
                    </FormControl>
                </Stack>
            </DialogContent>
            <DialogActions sx={{ flexDirection: { xs: "column", sm: "row" }, gap: 1, px: { xs: 2, sm: 3 }, pb: { xs: 2, sm: 2 } }}>
                <Button fullWidth={isMobile} onClick={onClose} color="inherit">{t("common.cancel")}</Button>
                <Button fullWidth={isMobile} onClick={handleSave} variant="contained" disabled={!title.trim()}>{t("common.save")}</Button>
            </DialogActions>
        </Dialog>
    );
}
