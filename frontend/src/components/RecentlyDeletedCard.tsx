import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Accordion, AccordionDetails, AccordionSummary, Button, Card, Stack, Typography } from "@mui/material";
import ExpandMore from "@mui/icons-material/ExpandMore";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { deletedTaskRequest, getAuthGeneration, getRecoveryUsername, getUsername, RequestError } from "../app/storage";
import { shownTask } from "../app/timeZones";
import type { Task } from "../types";
import { DeletedTaskGroups, type DeletedTask } from "./DeletedTaskGroups";

type Props = { username: string; isAdmin: boolean; reload: () => void; showToast: (msg: string, type: "info" | "success") => void };
type OwnDeletedTask = DeletedTask & Partial<Pick<Task, "type" | "startTime" | "timeZone" | "timeMode">>;
type List = { tasks: OwnDeletedTask[]; older: number; now: string };

export function RecentlyDeletedCard(props: Props) {
  const [openFor, setOpenFor] = useState<string | null>(null);
  if (openFor !== null && getUsername() && openFor !== props.username) setOpenFor(null);
  return <RecentList key={props.username} {...props} open={openFor !== null}
    setOpen={open => setOpenFor(open ? props.username : null)}/>;
}

function RecentList({ username, isAdmin, reload, showToast, open, setOpen }: Props & {
  open: boolean; setOpen: (open: boolean) => void;
}) {
  const { t } = useTranslation();
  const [data, setData] = useState<List>();
  const [now, setNow] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const mounted = useRef(false);
  const locked = useRef(false);
  const requests = useRef({ serial: 0, loading: false });
  const summary = useRef<HTMLButtonElement>(null);
  const pressed = useRef<HTMLButtonElement | null>(null);
  useLayoutEffect(() => {
    if (busy || !pressed.current) return;
    const focus = document.activeElement;
    if (!summary.current?.closest("[hidden]") && !pressed.current.isConnected && (!focus || focus === document.body || focus === pressed.current)) summary.current?.focus();
    pressed.current = null;
  }, [busy]);
  const anchor = useRef(0);
  const current = useCallback(() => mounted.current && getUsername() === username, [username]);
  useLayoutEffect(() => {
    const active = requests.current;
    mounted.current = true;
    return () => { mounted.current = false; active.serial++; active.loading = false; };
  }, []);
  const canShowError = useCallback((err: unknown) => current() || (mounted.current && err instanceof RequestError &&
    err.status === 401 && !getUsername() && getRecoveryUsername() === username), [current, username]);
  const failure = (err: unknown) => err instanceof RequestError
    ? (err.status === 401 || err.status === 403 ? "restore.signIn" : "restore.failed") : "restore.connection";
  const load = useCallback(async () => {
    if (requests.current.loading) return;
    requests.current.loading = true;
    const version = ++requests.current.serial;
    const session = getAuthGeneration();
    try {
      const list: List = await deletedTaskRequest("/tasks/deleted", undefined, () => {
        if (getUsername() === username && session === getAuthGeneration()) showToast(t("app.taskChangesRefused"), "info");
      });
      if (!current() || version !== requests.current.serial) return;
      const serverTime = Date.parse(list.now);
      anchor.current = serverTime - performance.now();
      setNow(serverTime);
      setData(list);
      setError("");
    } catch (err) {
      if (!mounted.current || version !== requests.current.serial) return;
      if (!getUsername() || canShowError(err)) {
        setError(getUsername() ? failure(err) : "restore.signIn");
        setData(undefined);
      }
    } finally {
      if (version === requests.current.serial) requests.current.loading = false;
    }
  }, [current, showToast, t, canShowError, username]);
  useEffect(() => {
    if (!open) return;
    const active = requests.current;
    const refresh = () => { if (!locked.current) void load(); };
    const restored = () => {
      active.loading = false;
      void load();
    };
    const visible = () => { if (document.visibilityState === "visible") refresh(); };
    refresh();
    window.addEventListener("focus", refresh);
    window.addEventListener("own-tasks-restored", restored);
    document.addEventListener("visibilitychange", visible);
    return () => {
      window.removeEventListener("focus", refresh);
      window.removeEventListener("own-tasks-restored", restored);
      document.removeEventListener("visibilitychange", visible);
      active.serial++;
      active.loading = false;
    };
  }, [open, load]);
  useEffect(() => {
    if (!open || busy || !data?.tasks.length) return;
    const expiry = data.tasks.reduce((min, task) => Math.min(min, Date.parse(task.restorableUntil!)), Infinity);
    const timer = window.setInterval(() => {
      const time = anchor.current + performance.now();
      setNow(time);
      if (time >= expiry) { window.clearInterval(timer); void load(); }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [data, open, busy, load]);
  async function restore(selector: { id: string } | { deletionId: string }, button: HTMLButtonElement) {
    if (locked.current) return;
    if (!getUsername()) { setData(undefined); setError("restore.signIn"); return; }
    if (!current()) return;
    locked.current = true;
    requests.current.serial++;
    requests.current.loading = false;
    pressed.current = button;
    const session = getAuthGeneration();
    const sameAccount = () => getUsername() === username && session === getAuthGeneration();
    let sent = false;
    let refused = false;
    const message = (text: string) => {
      if (!refused) return text;
      refused = false;
      return t("app.taskChangesRefused") + " " + text;
    };
    setBusy(true);
    try {
      const { restored, tooLate } = await deletedTaskRequest("/tasks/restore", selector, () => { refused = true; }, () => { sent = true; });
      if (!sameAccount()) return;
      reload();
      if (!current()) return;
      showToast(message(t("restore.restored", { count: restored }) + (tooLate ? " " + t("restore.expired", { count: tooLate }) : "")), "success");
      await load();
    } catch (err) {
      if (sent && sameAccount() && (!(err instanceof RequestError) || err.status < 400 || err.status >= 500 || err.status === 404)) reload();
      if (!canShowError(err)) return;
      if (!(err instanceof RequestError) || ![404,410].includes(err.status)) {
        setData(undefined); setError(failure(err)); return;
      }
      showToast(message(t(err.status === 404 ? "restore.already" : "restore.late")), "info");
      await load();
    } finally {
      if (refused && sameAccount()) showToast(t("app.taskChangesRefused"), "info");
      locked.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  const rows = data?.tasks.map(task => task.type === "ONCE" ? shownTask({ ...task, type: task.type }) : task) ?? [];
  const automatic = rows.filter(task => task.automatic);
  return <Card variant="outlined"><Accordion expanded={open} onChange={(_, value) => setOpen(value)}>
    <AccordionSummary component="button" ref={summary} expandIcon={<ExpandMore/>}><Typography variant="h6" component="span">{t("restore.recent")}</Typography></AccordionSummary>
    <AccordionDetails><Stack spacing={1}>
      {open && !data && !error && <div role="status">{t("restore.loading")}</div>}
      {error && <div role="alert">{t(error)} <Button onClick={load}>{t("restore.retry")}</Button></div>}
      {data && <>
        {data.tasks.length ? <DeletedTaskGroups tasks={rows.filter(task => !task.automatic)} now={now} restore={restore} busy={busy}/> : t("restore.empty")}
        {automatic.length > 0 && <>
          <Typography component="h4" fontWeight={700}>{t("cleanup.group")}</Typography>
          <DeletedTaskGroups tasks={automatic} now={now} restore={restore} busy={busy}/>
        </>}
        {data.older > 0 && <div>{t("restore.older", { count: data.older })} {t(isAdmin ? "restore.adminHint" : "restore.userHint", { count: data.older })}
          {!isAdmin && <Button component={Link} to="/help?ask=restore">{t("restore.ask")}</Button>}</div>}
      </>}
    </Stack></AccordionDetails>
  </Accordion></Card>;
}
