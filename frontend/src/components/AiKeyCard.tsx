import { useLocation } from "react-router-dom";
import { useEffect, useState } from "react";
import { Button, Card, CardContent, Dialog, DialogActions, DialogContent, DialogTitle, Link, Stack, TextField, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";
import { canSend, getAuthGeneration, getSavedAccounts, getUsername } from "../app/storage";
import { changeAiKey, loadAiKey, type StoredKey } from "../app/aiKey";

const link = { href: "https://platform.claude.com/keys/api-keys", target: "_blank", rel: "noopener noreferrer" };

export function AiKeyCard({ owner }: { owner: string }) {
  const { t, i18n } = useTranslation();
  const [stored, setStored] = useState<StoredKey | null>();
  const [draft, setDraft] = useState("");
  const [replacing, setReplacing] = useState(false);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState<"PUT" | "POST" | "DELETE">();
  const [message, setMessage] = useState("");
  const generation = getAuthGeneration();
  const valid = owner === getUsername() && canSend();
  const current = () => owner === getUsername() && canSend() && generation === getAuthGeneration();

  function edit(replace: boolean) {
    setDraft("");
    setReplacing(replace);
    setMessage("");
  }

  useEffect(() => {
    if (!valid) return;
    setStored(undefined);
    setBusy(undefined);
    setAsking(false);
    edit(false);
    let active = true;
    void loadAiKey(owner).then(value => {
      if (active && generation === getAuthGeneration() && owner === getUsername() && canSend()) setStored(value);
    });
    return () => { active = false; };
  }, [owner, generation, valid]);

  async function submit(method: "PUT" | "POST" | "DELETE") {
    if (busy || !current()) return;
    setAsking(false);
    setBusy(method);
    setMessage("");
    const result = await changeAiKey(owner, method, stored?.revision ?? null, method === "PUT" ? draft : undefined);
    if (!current()) return;
    const { reason } = result;
    if (reason === "changed") {
      setMessage("changed");
      const latest = await loadAiKey(owner);
      if (!current()) return;
      if (latest !== undefined) {
        setStored(latest);
        setReplacing(method === "PUT" && !!latest);
      }
    } else if (method === "DELETE") {
      if (result.ok) setStored(null);
      setMessage(result.ok ? "deleted" : "deleteError");
    } else if (result.ok && method === "PUT" && result.key) {
      setStored(result.key);
      edit(false);
      setMessage(reason === "no_credit" ? "savedCredit" : "saved");
    } else if (method === "POST" && result.ok && reason === null) {
      setMessage("works");
    } else {
      const known = ["wrong_key", "workspace", "no_model", "format", "admin", "enter_again", "often", "running", "no_credit"];
      setMessage(reason && known.includes(reason) ? reason : "failed");
    }
    setBusy(undefined);
  }

  const { hash } = useLocation();
  const visible = stored !== undefined;
  useEffect(() => {
    if (visible && hash === "#ai-key") document.getElementById("ai-key")?.scrollIntoView?.({ block: "center" });
  }, [hash, visible]);

  if (stored === undefined) return null;
  const linked = getSavedAccounts().some(account => account.username.toLowerCase() !== owner.toLowerCase());
  const disabled = !!busy || !valid;
  const result = message || (stored?.usable === false ? "enter_again" : "");
  return <Card id="ai-key" variant="outlined" sx={{ overflowWrap: "anywhere", "& button": { minHeight: 44 } }}>
    <CardContent>
      <Stack component="form" spacing={1.5} onSubmit={event => {
        event.preventDefault();
        void submit("PUT");
      }}>
        <Typography component="h2" variant="h6">{t("aiKey.title")}</Typography>
        <Typography>{t("aiKey.intro")}</Typography>
        {(!stored || replacing) && <>
          <Typography variant="body2" color="text.secondary">{t("aiKey.hint")}</Typography>
          <Link {...link}>{t("aiKey.create")}</Link>
        </>}
        {linked && <Typography variant="body2">{t("aiKey.linked")}</Typography>}
        {stored && <Typography>{t("aiKey.stored", { last4: stored.last4,
          date: new Intl.DateTimeFormat(i18n.resolvedLanguage, { year: "numeric", month: "short", day: "numeric" })
            .format(new Date(stored.savedAt)) })}</Typography>}
        {(!stored || replacing) && <TextField label={t("aiKey.field")} type="password" autoComplete="off"
          value={draft} onChange={event => setDraft(event.target.value)} disabled={disabled}
          slotProps={{ htmlInput: { spellCheck: false, autoCapitalize: "off" } }}/>}
        <Stack direction="row" flexWrap="wrap" gap={1}>
          {!stored || replacing ? <>
            <Button type="submit" variant="contained" disabled={disabled}>{t(busy ? "aiKey.checking" : "common.save")}</Button>
            {stored && <Button variant="outlined" disabled={disabled} onClick={() => edit(false)}>{t("common.cancel")}</Button>}
          </> : <>
            <Button variant="outlined" disabled={disabled || !stored.usable} onClick={() => submit("POST")}>{t(busy === "POST" ? "aiKey.checking" : "aiKey.test")}</Button>
            <Button variant="outlined" disabled={disabled} onClick={() => edit(true)}>{t("aiKey.replace")}</Button>
            <Button variant="outlined" disabled={disabled} color="error" onClick={() => setAsking(true)}>{t("common.delete")}</Button>
          </>}
        </Stack>
        {result && <Typography role="status">{result === "savedCredit"
          ? t("aiKey.saved") + " " + t("aiKey.no_credit") : t("aiKey." + result)}</Typography>}
      </Stack>
      <Dialog open={asking} onClose={() => setAsking(false)} aria-labelledby="delete-ai-key" sx={{ overflowWrap: "anywhere" }}>
        <DialogTitle id="delete-ai-key">{t("aiKey.ask")}</DialogTitle>
        <DialogContent>
          <Typography>{t("aiKey.askDetails")}</Typography>
          <Link {...link}>{t("aiKey.open")}</Link>
        </DialogContent>
        <DialogActions sx={{ flexWrap: "wrap", "& button": { minHeight: 44 } }}>
          <Button autoFocus disabled={disabled} onClick={() => setAsking(false)}>{t("aiKey.keep")}</Button>
          <Button variant="outlined" disabled={disabled} color="error" onClick={() => submit("DELETE")}>{t("common.delete")}</Button>
        </DialogActions>
      </Dialog>
    </CardContent>
  </Card>;
}
