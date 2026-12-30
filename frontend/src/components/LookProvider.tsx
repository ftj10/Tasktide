import { useEffect, useLayoutEffect, useState, type ReactNode } from "react";
import { CssBaseline, ThemeProvider } from "@mui/material";
import { LOOK_STORAGE_KEY, lookAt, readLookChoice, saveLookChoice, type LookChoice } from "../app/look";
import { LookContext } from "../app/lookContext";
import { lookThemes } from "../app/theme";

export function LookProvider({ children }: { children: ReactNode }) {
  const [choice, setChoice] = useState(readLookChoice);
  const [automatic, setAutomatic] = useState(() => lookAt(new Date()));
  const look = choice === "auto" ? automatic : choice;
  const theme = lookThemes[look];

  function choose(value: LookChoice) {
    setAutomatic(lookAt(new Date()));
    setChoice(value);
    saveLookChoice(value);
  }

  useEffect(() => {
    const check = () => setAutomatic(lookAt(new Date()));
    const syncChoice = ({ key }: StorageEvent) => {
      if (key === LOOK_STORAGE_KEY || key === null) {
        setChoice(readLookChoice());
        check();
      }
    };
    const timer = window.setInterval(check, 60000);
    window.addEventListener("focus", check);
    window.addEventListener("storage", syncChoice);
    document.addEventListener("visibilitychange", check);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", check);
      window.removeEventListener("storage", syncChoice);
      document.removeEventListener("visibilitychange", check);
    };
  }, []);

  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.look = look;
    root.style.colorScheme = theme.palette.mode;
    root.style.removeProperty("background-color");
    const bar = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (bar) bar.content = theme.palette.sky;
  }, [look, theme]);

  return <LookContext.Provider value={{ choice, look, choose }}>
    <ThemeProvider theme={theme}>
      <CssBaseline />
      {children}
    </ThemeProvider>
  </LookContext.Provider>;
}
