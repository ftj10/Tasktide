import { useEffect, useLayoutEffect, useState, type ReactNode } from "react";
import { CssBaseline, ThemeProvider } from "@mui/material";
import { PLAN_VIEW_KEY, readPlanView, type PlanView, TEXT_SIZE_KEY, measureText, readSize, sizes, type SizeChoice, LOOK_STORAGE_KEY, lookAt, readLookChoice, saveLookChoice, type LookChoice } from "../app/look";
import { LookContext } from "../app/lookContext";
import { lookThemes } from "../app/theme";

export function LookProvider({ children }: { children: ReactNode }) {
  const [choice, setChoice] = useState(readLookChoice);
  const [automatic, setAutomatic] = useState(() => lookAt(new Date()));
  const [media] = useState(() => window.matchMedia("(prefers-color-scheme: dark)"));
  const [dark, setDark] = useState(media.matches);
  const [planView, setPlanView] = useState(readPlanView);
  const [size, setSize] = useState(readSize);
  const [device, setDevice] = useState(measureText);
  const look = choice === "auto" ? automatic : choice === "device" ? dark ? "night" : "day" : choice;
  const theme = lookThemes[look];

  function choose(value: LookChoice) {
    setAutomatic(lookAt(new Date()));
    setChoice(value);
    saveLookChoice(value);
  }

  function choosePlanView(value: PlanView) {
    setPlanView(value);
    try {
      localStorage.setItem(PLAN_VIEW_KEY, value);
    } catch {
      return;
    }
  }

  function chooseSize(value: SizeChoice) {
    setSize(value);
    try {
      localStorage.setItem(TEXT_SIZE_KEY, value);
    } catch {
      return;
    }
  }

  useEffect(() => {
    const scheme = () => setDark(media.matches);
    const measure = () => {
      if (document.visibilityState === "visible") setDevice(measureText());
    };
    media.addEventListener("change", scheme);
    document.addEventListener("visibilitychange", measure);
    return () => {
      media.removeEventListener("change", scheme);
      document.removeEventListener("visibilitychange", measure);
    };
  }, [media]);

  useEffect(() => {
    const check = () => setAutomatic(lookAt(new Date()));
    const syncChoice = ({ key }: StorageEvent) => {
      if (key === PLAN_VIEW_KEY || key === null) setPlanView(readPlanView());
      if (key === TEXT_SIZE_KEY || key === null) setSize(readSize());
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

  useLayoutEffect(() => {
    const chosen = size === "device" ? device.size : size;
    const percent = size === "device" && chosen === "xlarge" ? Math.max(sizes.xlarge, device.medium / 0.16) : sizes[chosen];
    document.documentElement.style.fontSize = percent * 16 / device.medium + "%";
  }, [size, device]);

  return <LookContext.Provider value={{ planView, choosePlanView, choice, look, choose, size, deviceSize: device.size, chooseSize }}>
    <ThemeProvider theme={theme}>
      <CssBaseline />
      {children}
    </ThemeProvider>
  </LookContext.Provider>;
}
