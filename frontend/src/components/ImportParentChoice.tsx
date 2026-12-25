import { useId } from "react";
import { FormControlLabel, MenuItem, Radio, RadioGroup, Stack, TextField, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";
import type { ParentChoice } from "../app/importParent";
import { toPlainText } from "../app/noteMarkup";
import { listParents } from "../app/plan";
import type { Task } from "../types";

export function ImportParentChoice({ count, mixed, current, today, parent, choice, onChange, disabled }: {
  count: number; mixed: boolean; current: Task[]; today: string; parent: Task; choice: ParentChoice;
  onChange: (choice: ParentChoice) => void; disabled: boolean;
}) {
  const { t } = useTranslation();
  const label = useId();
  const parents = listParents(current, today);
  return <Stack spacing={1} sx={{ minWidth: 0 }}>
    <Typography id={label}>{t("importParent.question", { count })}</Typography>
    <RadioGroup aria-labelledby={label} value={choice.kind} onChange={(_, value) =>
      onChange(value === "existing" ? { kind: "existing", id: "" } : value === "new" ? { kind: "new", title: "", parent } : { kind: "none" })}>
      {(["none", "existing", "new"] as const).filter(kind => kind !== "existing" || parents.length).map(kind =>
        <FormControlLabel key={kind} value={kind} disabled={disabled} control={<Radio />} label={t(`importParent.${kind}`)} />)}
    </RadioGroup>
    {choice.kind === "existing" && parents.length > 0 &&
      <TextField select id={label + "-parent"} label={t("importParent.parent")} disabled={disabled}
        value={parents.some(item => item.id === choice.id) ? choice.id : ""}
        onChange={event => onChange({ kind: "existing", id: event.target.value })}>
        {parents.map(item => <MenuItem key={item.id} value={item.id}
          sx={{ minHeight: 44, whiteSpace: "normal", overflowWrap: "anywhere" }}>{toPlainText(item.title)}</MenuItem>)}
      </TextField>}
    {choice.kind === "new" && <TextField label={t("importParent.title")} helperText={t("importParent.hint")}
      value={choice.title} disabled={disabled} onChange={event => onChange({ ...choice, title: event.target.value })} />}
    {mixed && <Typography variant="body2">{t("importParent.repeats")}</Typography>}
  </Stack>;
}
