import { useEffect, useState, type ReactNode } from "react";
import { Box, Button, Paper, Stack, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";
import { Sea } from "./Sea";

export function AuthFrame({ title, children, footer }: {
  title: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const { t, i18n } = useTranslation();
  const chinese = i18n.resolvedLanguage?.startsWith("zh");
  const [keyboard, setKeyboard] = useState(false);

  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const refresh = () => {
      const field = document.activeElement;
      if (window.innerHeight - viewport.height * viewport.scale <= 120) setKeyboard(false);
      else if (field instanceof HTMLInputElement) setKeyboard(true);
    };
    viewport.addEventListener("resize", refresh);
    document.addEventListener("focusin", refresh);
    return () => {
      viewport.removeEventListener("resize", refresh);
      document.removeEventListener("focusin", refresh);
    };
  }, []);

  return (
    <Box component="main" sx={{ minHeight: "100dvh", bgcolor: "background.default", overflowWrap: "anywhere",
      "--plan-edge": "max(24px, (100% - 720px) / 2)", pb: "env(safe-area-inset-bottom)",
      "& header": { display: keyboard ? "none" : "flex" } }}>
      <Sea title={t("login.brand")} subtitle={t("login.tagline")} />
      <Stack alignItems="center" sx={{ position: "relative", mx: "auto", width: "calc(100% - 32px)",
        maxWidth: 440, mt: keyboard ? 0 : "-28px" }}>
        <Paper elevation={0} sx={{ width: "100%", p: keyboard ? 1.5 : { xs: 2.5, sm: 3 }, mb: 1,
          boxShadow: 3,
          "& .MuiInputLabel-root": {
            position: "static", transform: "none", pointerEvents: "auto", maxWidth: "100%", whiteSpace: "normal",
            color: "text.primary", fontWeight: 600, fontSize: "0.875rem", mb: 0.75,
          },
          "& .MuiOutlinedInput-notchedOutline legend": { maxWidth: 0 },
          "& .MuiButton-contained": { borderRadius: 999, minHeight: 48 } }}>
          <Typography component="h2" variant="h5" fontWeight={800} sx={{ mb: 2 }}>{title}</Typography>
          {children}
        </Paper>
        {footer}
        <Button onClick={() => void i18n.changeLanguage(chinese ? "en" : "zh")}>
          {chinese ? "English" : "中文"}
        </Button>
      </Stack>
    </Box>
  );
}
