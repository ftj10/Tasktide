import { useContext } from "react";
import { Card, CardContent, FormControlLabel, Radio, RadioGroup, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";
import type { LookChoice } from "../app/look";
import { LookContext } from "../app/lookContext";

export function AppearanceCard() {
  const { t } = useTranslation();
  const { choice, choose } = useContext(LookContext);
  return <Card variant="outlined">
    <CardContent>
      <Typography component="h2" variant="h6" id="appearance-title">{t("settings.appearance.title")}</Typography>
      <Typography variant="body2">{t("settings.appearance.description")}</Typography>
      <RadioGroup aria-labelledby="appearance-title" value={choice} onChange={(_, value) => choose(value as LookChoice)}>
        {(["auto", "day", "night"] as const).map(value => <FormControlLabel key={value} value={value}
          control={<Radio />} sx={{ minHeight: 44 }} label={t(`settings.appearance.${value}`)} />)}
      </RadioGroup>
    </CardContent>
  </Card>;
}
