import { useState } from "react";
import { Button, Dialog, DialogActions, DialogTitle, Card, CardContent, FormControlLabel, Switch, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";
import { canSend, getAuthGeneration, getRecoveryUsername, getUsername } from "../app/storage";
import { saveTrainingPreference, waitForTrainingUploads } from "../app/training";

export function TrainingCard({ owner, initial, active = true }: { owner: string; active?: boolean; initial?: boolean | null }) {
  const { t } = useTranslation();
  const [value, setValue] = useState<boolean>();
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [message, setMessage] = useState("");
  const enabled = value ?? initial;
  const generation = getAuthGeneration();
  const current = () => owner === getUsername() && generation === getAuthGeneration() && canSend();

  async function toggle(next: boolean) {
    if (!current()) return;
    setBusy(true);
    setMessage("");
    setValue(next);
    const ok = await saveTrainingPreference(next).catch(() => false);
    setBusy(false);
    if (!ok) {
      setValue(!next);
      setMessage("saveError");
    } else if (!next && current()) setAsking(true);
  }

  async function removeExamples() {
    setAsking(false);
    if (!current()) return setMessage("deleteError");
    setBusy(true);
    setMessage("");
    await waitForTrainingUploads(owner);
    const response = current() && await fetch(`${import.meta.env.VITE_API_URL || "/api"}/training-examples`, {
      method: "DELETE", credentials: "include",
    }).catch(() => null);
    setMessage(response && response.ok ? "deleted" : "deleteError");
    setBusy(false);
  }

  if (getRecoveryUsername() !== owner) return null;

  return <Card variant="outlined">
    <CardContent>
      <FormControlLabel sx={{ minHeight: 44 }} label={t("training.title")} control={<Switch checked={enabled === true}
        disabled={!current() || busy || enabled == null} slotProps={{ input: { role: "switch" } }}
        onChange={event => void toggle(event.target.checked)}/>}/>
      <Typography variant="body2" color="text.secondary">{t("training.details")}</Typography>
      {initial === null && <Typography color="error">{t("training.loadError")}</Typography>}
      <Button size="small" disabled={!current() || busy} sx={{ minHeight: 44 }} onClick={() => setAsking(true)}>{t("training.remove")}</Button>
      {message && <Typography role="status" color={message === "deleted" ? "success.main" : "error"}>{t("training." + message)}</Typography>}
      <Dialog open={asking && active} disableRestoreFocus={!active} onClose={() => setAsking(false)} aria-labelledby="delete-training">
        <DialogTitle id="delete-training">{t("training.ask")}</DialogTitle>
        <DialogActions sx={{ "& button": { minHeight: 44 } }}>
          <Button autoFocus onClick={() => setAsking(false)}>{t("training.keep")}</Button>
          <Button color="error" onClick={removeExamples}>{t("common.delete")}</Button>
        </DialogActions>
      </Dialog>
    </CardContent>
  </Card>;
}
