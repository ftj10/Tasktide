import { useContext, useId } from "react";
import { Box, Button, Card, Stack, FormControlLabel, Radio, RadioGroup, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";
import { sizes, type LookChoice, type PlanView, type SizeChoice } from "../app/look";
import { LookContext } from "../app/lookContext";

const row = { minHeight: 56, mx: 1, py: 0.5, "& + &": { borderTop: 1, borderColor: "divider" } };

export function AppearanceCard() {
  const { t } = useTranslation();
  const { planView, choosePlanView } = useContext(LookContext);
  return <>
    <Box>
      <Typography component="h3" fontWeight={700} id="plan-view-title" sx={{ mb: 1 }}>{t("plan.title")}</Typography>
      <Card variant="outlined">
        <RadioGroup aria-labelledby="plan-view-title" value={planView} onChange={(_, value) => choosePlanView(value as PlanView)}>
          {(["clean", "full"] as const).map(value => <FormControlLabel key={value} value={value}
            control={<Radio slotProps={{ input: { "aria-label": t("settings.plan." + value), "aria-describedby": "plan-" + value } }} />} sx={row} disableTypography
            label={<Box>
              <Typography fontWeight={700}>{t("settings.plan." + value)}</Typography>
              <Typography id={"plan-" + value} variant="body2" color="text.secondary">{t("settings.plan." + value + "Detail")}</Typography>
            </Box>} />)}
        </RadioGroup>
      </Card>
    </Box>
    <AppearanceChoices />
  </>;
}

export function AppearanceChoices() {
  const { t } = useTranslation();
  const { choice, choose, size, chooseSize, deviceSize } = useContext(LookContext);
  const appearance = useId();
  const textSize = useId();
  return <>
    <Box>
      <Typography component="h3" fontWeight={700} id={appearance} sx={{ mb: 1 }}>{t("settings.appearance.title")}</Typography>
      <Card variant="outlined">
        <RadioGroup aria-labelledby={appearance} value={choice} onChange={(_, value) => choose(value as LookChoice)}>
          {(["auto", "device", "day", "night"] as const).map(value => <FormControlLabel key={value} value={value}
            control={<Radio slotProps={{ input: { "aria-label": t("settings.appearance." + value) } }} />} sx={row} disableTypography
            label={<Box>
              <Typography fontWeight={700}>{t("settings.appearance." + value)}</Typography>
              {(value === "auto" || value === "device") && <Typography variant="body2" color="text.secondary">
                {t(value === "auto" ? "settings.appearance.description" : "settings.appearance.follow")}
              </Typography>}
            </Box>} />)}
        </RadioGroup>
      </Card>
    </Box>
    <Box>
      <Typography component="h3" fontWeight={700} id={textSize} sx={{ mb: 1 }}>{t("settings.size.title")}</Typography>
      <Card variant="outlined">
        <RadioGroup aria-labelledby={textSize} value={size} onChange={(_, value) => chooseSize(value as SizeChoice)}>
          {(["device", "normal", "large", "xlarge"] as const).map(value => <FormControlLabel key={value} value={value}
            control={<Radio />} sx={row} disableTypography label={value === "device" ? <Box>
              <Typography fontWeight={700}>{t("settings.appearance.device")}</Typography>
              <Typography variant="body2" color="text.secondary">{t("settings.size.current", { size: t("settings.size." + deviceSize) })}</Typography>
            </Box> : <Typography fontWeight={700} sx={{ fontSize: sizes[value] * 16 / 100 + "px" }}>{t("settings.size." + value)}</Typography>} />)}
        </RadioGroup>
      </Card>
      <Typography variant="body2" sx={{ mt: 1 }}>{t("settings.size.local")}</Typography>
    </Box>
  </>;
}

export function LanguageSwitch() {
  const { t, i18n } = useTranslation();
  const current = i18n.resolvedLanguage?.startsWith("zh") ? "zh" : "en";
  return <Stack direction="row" role="group" aria-label={t("settings.language.title")}
    sx={{ bgcolor: "inset", borderRadius: 6, p: 0.5, minWidth: 0 }}>
    {(["en", "zh"] as const).map(language => <Button key={language} aria-pressed={current === language}
      variant={current === language ? "contained" : "text"} sx={{ flex: "1 0 auto", borderRadius: 6, minHeight: 44, px: 1 }}
      onClick={() => void i18n.changeLanguage(language)}>{language === "en" ? "English" : "中文"}</Button>)}
  </Stack>;
}
