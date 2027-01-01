import { useState } from "react";
import { Box, Button, Checkbox, FormControlLabel, Stack, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";
import { toPlainText } from "../app/noteMarkup";

export type DeletedTask = { automatic?: boolean; id: string; title: string; date: string | null; deletedAt: string; deletionId: string | null; restorableUntil?: string };
type Props = {
  tasks: DeletedTask[];
  busy: boolean;
  now?: number;
  restore?: (selector: { id: string } | { deletionId: string }, button: HTMLButtonElement) => void;
  selected?: Set<string>;
  toggle?: (tasks: DeletedTask[], checked: boolean) => void;
};

export function DeletedTaskGroups({ tasks, now, restore, busy, selected, toggle }: Props) {
  const { t, i18n } = useTranslation();
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const groups = new Map<string, DeletedTask[]>();
  for (const task of tasks) {
    const key = task.deletionId ? "group:" + task.deletionId : "task:" + task.id;
    const group = groups.get(key);
    if (group) group.push(task);
    else groups.set(key, [task]);
  }
  return <Stack spacing={2} sx={{ minWidth: 0, overflowWrap: "anywhere" }}>
    {Array.from(groups, ([key, group]) => {
      group.sort((a, b) => {
        if (a.date !== b.date) return !a.date ? 1 : !b.date ? -1 : a.date.localeCompare(b.date);
        return toPlainText(a.title).localeCompare(toPlainText(b.title), i18n.language, { numeric: true });
      });
      const first = group[0];
      const label = (action: string) => t("restore.groupAction", { action, title: toPlainText(first.title) });
      const showAll = t("restore.show", { count: group.length });
      const restoreAll = t("restore.all", { count: group.length });
      const picked = group.filter(task => selected?.has(task.id)).length;
      const left = now === undefined ? 0 : group.reduce((min, task) => Math.min(min, Date.parse(task.restorableUntil!)), Infinity) - now;
      return <Stack key={key} spacing={1} sx={{ borderBottom: 1, borderColor: "divider", pb: 1 }}>
        {now !== undefined && <Typography variant="caption" color="text.secondary">
          {first.automatic ? t("cleanup.days", { count: Math.max(1, Math.ceil(left / 86400000)) }) : left < 60000 ? t("restore.less") : t("restore.minutes", { count: Math.floor(left / 60000) })}
        </Typography>}
        {toggle && <Typography variant="caption" color="text.secondary">{t("restore.deleted", {
          time: new Date(first.deletedAt).toLocaleString(i18n.language, {
            year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit",
          }),
        })}</Typography>}
        {toggle && group.length > 1 && <FormControlLabel label={t("restore.group", { count: group.length })}
          control={<Checkbox checked={picked === group.length} indeterminate={picked > 0 && picked < group.length}
            disabled={busy} slotProps={{ input: { "aria-label": label(t("restore.group", { count: group.length })),
              "aria-checked": picked > 0 && picked < group.length ? "mixed" : picked === group.length } }}
            onChange={event => toggle(group, event.target.checked)}/>}/>}
        {(expanded.has(key) ? group : group.slice(0, 5)).map(task => {
          const title = toPlainText(task.title);
          const content = <Stack component="span" sx={{ minWidth: 0 }}>
            <Typography component="span">{title}</Typography>
            {task.date && <Typography variant="caption" color="text.secondary">{task.date}</Typography>}
          </Stack>;
          return <Box key={task.id} sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 1 }}>
            {toggle ? <FormControlLabel label={content} control={<Checkbox checked={selected?.has(task.id)} disabled={busy}
              slotProps={{ input: { "aria-label": title } }} onChange={event => toggle([task], event.target.checked)}/>}/> : content}
            {restore && <Button sx={{ flexShrink: 0 }} aria-label={t("restore.named", { title })} disabled={busy}
              onClick={event => restore({ id: task.id }, event.currentTarget)}>{t("restore.single")}</Button>}
          </Box>;
        })}
        <Stack direction="row" useFlexGap spacing={1} flexWrap="wrap">
          {group.length > 5 && !expanded.has(key) && <Button aria-label={label(showAll)} onClick={() => setExpanded(previous => new Set(previous).add(key))}>
            {showAll}</Button>}
          {restore && group.length > 1 && <Button aria-label={label(restoreAll)} disabled={busy} onClick={event => restore({ deletionId: first.deletionId! }, event.currentTarget)}>
            {restoreAll}</Button>}
        </Stack>
      </Stack>;
    })}
  </Stack>;
}
