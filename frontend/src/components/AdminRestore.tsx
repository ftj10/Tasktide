import { useLayoutEffect, useRef, useState } from "react";
import { Accordion, AccordionSummary, AccordionDetails, Button, TextField, Stack, Typography } from "@mui/material";
import ExpandMore from "@mui/icons-material/ExpandMore";
import { useTranslation } from "react-i18next";
import { canSend, getAuthGeneration, getRecoveryUsername, getUsername, readRecoveryResponse, RequestError } from "../app/storage";
import { DeletedTaskGroups, type DeletedTask } from "./DeletedTaskGroups";

type Result = { username: string; tasks: DeletedTask[]; total: number };
async function adminRequest(path: string, username: string, ids?: string[]) {
  if (!canSend()) throw new Error("Account changed");
  const response = await fetch((import.meta.env.VITE_API_URL || "/api") + "/admin/" + path, {
    method: "POST", credentials: "include", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, ids }),
  });
  return readRecoveryResponse(response);
}

export function AdminRestore({ username, reload }: { username: string; reload: () => void }) {
  const { t } = useTranslation();
  const [name, setName] = useState("");
  const [result, setResult] = useState<Result>();
  const [selected, setSelected] = useState(new Set<string>());
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const summary = useRef<HTMLButtonElement>(null);
  const pressed = useRef<HTMLButtonElement | null>(null);
  useLayoutEffect(() => {
    if (busy || !pressed.current) return;
    const focus = document.activeElement;
    if (!pressed.current.isConnected && (!focus || focus === document.body || focus === pressed.current)) summary.current?.focus();
    pressed.current = null;
  }, [busy]);
  const locked = useRef(false);
  const generation = useRef(0);
  useLayoutEffect(() => () => { generation.current++; }, []);
  const current = (version: number) => version === generation.current && username === getUsername();
  const expired = () => !getUsername() && getRecoveryUsername() === username;
  const failure = (err: unknown) => t(err instanceof RequestError && err.status === 403 ? "restore.forbidden"
    : err instanceof RequestError && err.status === 401 ? "restore.signIn"
    : err instanceof RequestError && err.status === 404 ? "restore.unknown"
    : err instanceof RequestError ? "restore.failed" : "restore.connection");
  async function list(target: string, version: number, session: number) {
    const data: Result = await adminRequest("deleted-tasks", target);
    if (current(version) && session === getAuthGeneration()) { setResult(data); setSelected(new Set()); }
  }
  async function run(restore: boolean) {
    if (expired()) { setError(t("restore.signIn")); return; }
    if (locked.current || username !== getUsername()) return;
    locked.current = true;
    const version = ++generation.current;
    const session = getAuthGeneration();
    const sameAccount = () => username === getUsername() && session === getAuthGeneration();
    setRestoring(restore);
    setBusy(true);
    setError("");
    setNotice("");
    let refreshOwn = false;
    let restored = 0;
    let failed = false;
    const target = restore && result ? result.username : name;
    try {
      if (restore) {
        const ids = Array.from(selected);
        for (let start = 0; start < ids.length; start += 200) {
          try {
            const response = await adminRequest("restore", target, ids.slice(start, start + 200));
            if (!sameAccount()) return;
            restored += response.restored;
            refreshOwn = true;
          } catch (err) {
            if (!sameAccount()) return;
            refreshOwn ||= !(err instanceof RequestError) || err.status < 400 || err.status >= 500;
            failed = true;
            if (current(version)) setError(failure(err));
            break;
          }
        }
        if (current(version)) setNotice(t("restore.restored", { count: restored }) + (failed ? " " + t("restore.partial") : ""));
        if (refreshOwn && target.toLowerCase() === username.toLowerCase()) {
          reload();
          window.dispatchEvent(new Event("own-tasks-restored"));
        }
      }
      if (current(version) && sameAccount()) await list(target, version, session);
    } catch (err) {
      if (current(version) && sameAccount()) { setResult(undefined); if (!failed) setError(failure(err)); }
    } finally {
      if (version === generation.current) { locked.current = false; setBusy(false); setRestoring(false); }
    }
  }
  function changeName(value: string) {
    if (restoring && !expired()) return;
    setRestoring(false);
    generation.current++;
    locked.current = false;
    setBusy(false);
    setName(value);
    setResult(undefined);
    setSelected(new Set());
    setError("");
    setNotice("");
  }
  function toggle(tasks: DeletedTask[], checked: boolean) {
    setSelected(previous => {
      const next = new Set(previous);
      for (const task of tasks) { if (checked) next.add(task.id); else next.delete(task.id); }
      return next;
    });
  }
  const sessionExpired = expired();
  const visibleError = sessionExpired ? t("restore.signIn") : error;
  return <Accordion variant="outlined">
    <AccordionSummary component="button" ref={summary} expandIcon={<ExpandMore/>}><Typography component="span" fontWeight={700}>{t("restore.admin")}</Typography></AccordionSummary>
    <AccordionDetails><Stack spacing={1}>
      <TextField disabled={restoring && !sessionExpired} onKeyDown={event => {
        if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
        if (event.key === "Enter" && name.trim()) { event.preventDefault(); void run(false); }
      }} label={t("restore.username")} value={name} onChange={event => changeName(event.target.value)}/>
      <Button variant="outlined" sx={{ alignSelf: "flex-start" }} disabled={(busy && !sessionExpired) || !name.trim()} onClick={() => run(false)}>{t("restore.search")}</Button>
      {!sessionExpired && notice && <div role="status">{notice}</div>}
      {visibleError && <div role="alert">{visibleError} <Button disabled={busy && !sessionExpired} onClick={() => run(false)}>{t("restore.retry")}</Button></div>}
      {!sessionExpired && result && <>
        {result.total > 1000 && <div>{t("restore.limit")}</div>}
        {result.tasks.length ? <>
          <DeletedTaskGroups busy={busy} tasks={result.tasks} selected={selected} toggle={toggle}/>
          <Button variant="contained" sx={{ alignSelf: "flex-start" }} disabled={busy || !selected.size} onClick={event => { pressed.current = event.currentTarget; void run(true); }}>{t("restore.chosen", { count: selected.size })}</Button>
        </> : t("restore.emptyAdmin")}
      </>}
    </Stack></AccordionDetails>
  </Accordion>;
}
