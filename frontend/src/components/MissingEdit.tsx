import { useEffect, useState } from "react";
import { Button, DialogContent, DialogTitle, Stack, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";
import { firstMissingEdit, resolveMissingEdit } from "../app/storage";
import { toPlainText } from "../app/noteMarkup";
import { QuestionDialog } from "./QuestionDialog";
import { useAutoOpenWhenIdle } from "./useAutoOpenWhenIdle";

export function MissingEdit({ owner, reload }: { owner: string; reload: () => void }) {
  const { t } = useTranslation();
  const [edit, setEdit] = useState(() => firstMissingEdit(owner));
  const [step, setStep] = useState<"idle" | "open" | "confirm" | "later">("idle");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const refresh = () => {
      const next = firstMissingEdit(owner);
      if (next?.id !== edit?.id) {
        setStep(current => current === "confirm" ? "open" : current);
        setFailed(false);
        setEdit(next);
      }
    };
    window.addEventListener("missing-task-edit", refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener("missing-task-edit", refresh);
      window.removeEventListener("storage", refresh);
    };
  }, [owner, edit?.id]);
  useAutoOpenWhenIdle(!!edit && step === "idle", () => setStep("open"));
  if (!edit || step === "later" || step === "idle") return null;
  const confirm = step === "confirm";
  async function finish(save: boolean) {
    if (busy || !edit) return;
    setBusy(true);
    setFailed(false);
    try {
      await resolveMissingEdit(owner, edit, save);
      setStep("open");
      if (save) reload();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }
  return <QuestionDialog open step={step + edit.id} fullWidth maxWidth="xs" aria-labelledby="missing-title"
    onClose={() => { if (!busy) setStep(confirm ? "open" : "later"); }}>
    <DialogTitle id="missing-title">{t(confirm ? "missingEdit.question" : "missingEdit.title")}</DialogTitle>
    <DialogContent>
      <Stack spacing={1} sx={{ overflowWrap: "anywhere", "& button": { minHeight: 44 } }}>
        <Typography fontWeight={700}>{toPlainText(edit.title)}</Typography>
        {edit.description && <Typography sx={{ whiteSpace: "pre-wrap" }}>{edit.description}</Typography>}
        <Typography>{t(confirm ? "missingEdit.warning" : "missingEdit.reason")}</Typography>
        {failed && <Typography role="alert">{t("missingEdit.failed")}</Typography>}
        {confirm ? <>
          <Button onClick={() => setStep("open")}>{t("common.cancel")}</Button>
          <Button color="error" disabled={busy} onClick={() => void finish(false)}>{t("missingEdit.confirm")}</Button>
        </> : <>
          <Button variant="contained" disabled={busy} onClick={() => void finish(true)}>{t("missingEdit.save")}</Button>
          <Button disabled={busy} onClick={() => setStep("later")}>{t("missingEdit.later")}</Button>
          <Button color="error" disabled={busy} onClick={() => setStep("confirm")}>{t("missingEdit.discard")}</Button>
        </>}
      </Stack>
    </DialogContent>
  </QuestionDialog>;
}
