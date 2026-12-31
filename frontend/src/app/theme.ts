import { alpha, createTheme, lighten, type Theme } from "@mui/material/styles";
import type { Look } from "./look";

export const windowRadius = "18px";

const dayNotes = {
  red: "#b91c1c", orange: "#9a3412", green: "#166534", blue: "#1d4ed8", purple: "#7e22ce", gray: "#4b5563",
};

function noteVariables(notes: typeof dayNotes) {
  return Object.fromEntries(Object.entries(notes).map(([name, color]) => ["--note-" + name, color]));
}

type LookColors = {
  notes: typeof dayNotes;
  urgency: Record<1 | 2 | 3 | 4 | 5, { fill: string; neighbor: string; line: string; fillLine: string; text: string }>;
  urgencyText: string;
  past: string;
  separator: string;
  pastCard: string;
  pastFill: string;
  pastChip: string;
  pastLine: string;
  pastInk: string;
  missedLine: string;
  calendarLine: string;
  missed: string;
  sky: string;
  skyEnd: string;
  sea: string[];
  seaText: string;
  picture: { sun: string; cloud: string; star: string; sail: string; smallSail: string; hull: string; rail: string; shadow: string };
  panel: string;
  inset: string;
  field: string;
  menu: string;
  menuSelected: { main: string; contrastText: string };
  chart: string[];
  trendRemaining: string;
  done: string;
  ring: string;
  flag: string;
  add: { main: string; contrastText: string };
};

declare module "@mui/material/styles" {
  interface Palette extends LookColors { backdrop: string }
  interface PaletteOptions extends Partial<LookColors> { backdrop?: string }
}

function makeTheme(look: Look) {
  const night = look === "night";
  const notes = night ? {
    red: "#ff9d92", orange: "#ffb27a", green: "#86dba9", blue: "#8ccff5", purple: "#d3afff", gray: "#b9c0ea",
  } : dayNotes;
  const page = night ? "#151c44" : "#ffffff";
  const panel = night ? "#222c62" : "#e6f5f7";
  const paper = night ? panel : page;
  const inset = night ? "#34407f" : panel;
  const field = night ? "#2a3570" : page;
  const text = night ? "#f1f2ff" : "#08303f";
  const primary = night ? "#ffc9ab" : "#0a5a74";
  const sky = night ? "#1b2457" : "#cdeef3";
  const divider = night ? "#2b3570" : "#dcebee";
  const urgencyText = "#08303f";
  const pastFill = night ? "#bfc6d6" : "#e5e7eb";
  const shadow = "0 2px 8px rgba(15,23,42,0.08)";
  const tone = (main: string, light: string, dark: string) => ({ main, light, dark, contrastText: page });
  const level = (fill: string, line: string, label: string) => ({
    fill, neighbor: lighten(fill, 0.55), line: night ? fill : line, fillLine: line, text: night ? fill : label,
  });
  const urgency = {
    1: level("#ff9d92", "#d63f1f", "#ac321e"),
    2: level("#ffb27a", "#bf601a", "#95460e"),
    3: level("#ffd36b", "#a67700", "#805900"),
    4: level("#86dba9", "#198259", "#116640"),
    5: level("#8ccff5", "#147da6", "#075e86"),
  };
  const theme = createTheme({
    palette: {
      mode: night ? "dark" : "light",
      primary: night ? tone(primary, "#ffe0ce", "#f3ab87") : tone(primary, "#146d84", "#06455b"),
      secondary: night ? tone("#8ccff5", "#abdfff", "#75b5df") : tone("#0f687e", "#146d84", "#06455b"),
      success: night ? tone("#86dba9", "#b4f0cd", "#66c293") : tone("#116640", "#187448", "#084b31"),
      warning: night ? tone("#ffd36b", "#ffe5a8", "#e9b748") : tone("#805900", "#906300", "#624200"),
      error: night ? tone("#ff9d8a", "#ffc4b8", "#ff897c") : tone("#ac321e", "#bd3b26", "#872314"),
      info: night ? tone("#8ccff5", "#abdfff", "#75b5df") : tone("#075e86", "#146d84", "#06455b"),
      background: { default: page, paper },
      text: { primary: text, secondary: night ? "#b9c0ea" : "#456472" },
      backdrop: "rgba(15, 23, 42, 0.42)",
      divider, panel, inset, field, sky, skyEnd: night ? "#34418a" : sky,
      menuSelected: { main: night ? "#34407f" : primary, contrastText: "#ffffff" },
      menu: night ? page : "#eef8f9",
      picture: {
        sun: "#ff8a6b", cloud: "#e9f9fb", star: "#cfd5ff",
        sail: night ? "#e4e7ff" : "#ffffff", smallSail: night ? "#b9c0ea" : "#ffd9cd",
        hull: night ? "#d9705a" : "#ff6b4a", rail: night ? "#a94c3c" : "#d94a2b",
        shadow: night ? "0 10px 30px rgba(5,8,30,.45)" : "0 10px 30px rgba(8,48,63,.18)",
      },
      seaText: "#ffffff",
      sea: night ? ["#4a5bab", "#36469a", panel] : ["#6cc7d6", "#1590a8", primary],
      done: night ? primary : "#0f7c94",
      ring: night ? "#8d97d3" : "#6b8b98",
      flag: night ? "#ff9d8a" : "#d63f1f",
      add: { main: night ? primary : "#ff6b4a", contrastText: night ? page : text },
      notes, urgency, urgencyText,
      chart: Object.values(urgency).map(level => level.fill),
      trendRemaining: night ? "#6f7abb" : "#7f98a3",
      past: night ? "#b9c0ea" : "#456472",
      separator: "#fff",
      pastCard: night ? "#30395b" : "#e5e7eb",
      pastFill,
      pastChip: night ? pastFill : "#cbd5e1",
      pastLine: "#64748b",
      pastInk: night ? page : "#374151",
      calendarLine: night ? "#3a468a" : divider,
      missedLine: night ? "#e8566e" : "#881337",
      missed: urgency[1].text,
    },
    shape: { borderRadius: 12 },
    typography: {
      fontFamily:
        '"Figtree Variable", "Segoe UI", "PingFang SC", "Microsoft YaHei", system-ui, -apple-system, sans-serif',
      h4: { fontWeight: 700, letterSpacing: 0 },
      h5: { fontWeight: 700, letterSpacing: 0 },
      h6: { fontWeight: 700, letterSpacing: 0 },
      body1: { fontSize: "1rem" },
      body2: { fontSize: "0.875rem" },
      button: { textTransform: "none", fontWeight: 600 },
    },
    components: {
      MuiCssBaseline: {
        styleOverrides: {
          ".calendar-chip, .fc-event": noteVariables(dayNotes),
          ".note-markup a": { color: primary },
          ".note-markup code": { color: text, backgroundColor: field },
          ".note-markup blockquote": { color: text, borderColor: divider },
          ".note-checklist-box": { accentColor: primary },
          html: {
            ...noteVariables(notes),
            backgroundColor: page,
          },
          body: {
            background: page,
            minHeight: "100dvh",
          },
          "#root": {
            minHeight: "100dvh",
            overflowX: "clip",
          },
          "button, [role='button'], a, .MuiButtonBase-root": {
            cursor: "pointer",
          },
          "@media (max-width: 600px)": {
            ".MuiTypography-body1, .MuiTypography-body2, .MuiInputBase-input, .MuiButton-root": {
              fontSize: "1rem",
            },
          },
          ".MuiButtonBase-root:where(:not(.MuiSwitch-switchBase))": {
            minWidth: 44,
            minHeight: 44,
          },
          ".MuiButtonBase-root": {
            transition: "background-color 180ms ease, color 180ms ease, border-color 180ms ease, box-shadow 180ms ease, transform 180ms ease",
          },
          ".MuiButtonBase-root.Mui-focusVisible": {
            outline: `3px solid ${primary}`,
            outlineOffset: 2,
          },
          'body[style*="overflow: hidden"] .mobile-bottom-navigation': {
            display: "none !important",
          },
          'body[style*="overflow: hidden"] .mobile-bottom-navigation-bar': {
            display: "none !important",
          },
          "*::-webkit-scrollbar": { width: 10, height: 10 },
          "*::-webkit-scrollbar-thumb": {
            background: alpha(text, 0.18),
            borderRadius: 8,
          },
          "*::-webkit-scrollbar-thumb:hover": {
            background: alpha(text, 0.3),
          },
        },
      },
      MuiSwitch: {
        styleOverrides: {
          root: { height: 44, paddingBlock: 15 },
          switchBase: { height: "100%" },
        },
      },
      MuiButton: {
        styleOverrides: {
          root: {
            borderRadius: 10,
            paddingInline: 16,
            minHeight: 44,
          },
          containedPrimary: {
            boxShadow: "none",
            "&:hover": { boxShadow: shadow },
          },
        },
      },
      MuiPaper: {
        styleOverrides: {
          root: {
            backgroundImage: "none",
          },
        },
      },
      ...(night && {
        MuiAlert: {
          styleOverrides: {
            standard: ({ theme }) => ({
              backgroundColor: theme.palette.inset,
              color: theme.palette.text.primary,
              border: `1px solid ${theme.palette.calendarLine}`,
              "& .MuiAlert-icon": { opacity: 1 },
            }),
          },
        },
      }),
      MuiMenu: {
        styleOverrides: { paper: { border: `1px solid ${divider}` } },
      },
      MuiCard: {
        styleOverrides: {
          root: {
            boxShadow: shadow,
            border: `1px solid ${divider}`,
          },
        },
      },
      MuiCardContent: {
        styleOverrides: {
          root: ({ theme }) => ({
            [theme.breakpoints.down("sm")]: {
              padding: 16,
              "&:last-child": {
                paddingBottom: 16,
              },
            },
          }),
        },
      },
      MuiAppBar: {
        styleOverrides: {
          root: {
            backgroundColor: sky,
            color: text,
            boxShadow: shadow,
          },
        },
      },
      MuiBottomNavigation: {
        styleOverrides: {
          root: {
            width: "100%",
            minHeight: 64,
            paddingBottom: "env(safe-area-inset-bottom)",
            background: paper,
          },
        },
      },
      MuiBottomNavigationAction: {
        styleOverrides: {
          root: {
            flex: 1,
            minWidth: 0,
            maxWidth: "none",
            padding: "6px 2px 8px",
            "&.Mui-selected": { color: primary },
          },
          label: {
            "--nav-label-size": "clamp(13px, 0.8125rem, 4.0625vw)",
            "&&": { fontSize: "var(--nav-label-size)" },
            letterSpacing: "-0.035em",
            lineHeight: 1.15,
            whiteSpace: "nowrap",
          },
        },
      },
      MuiChip: {
        styleOverrides: {
          root: {
            fontSize: "0.8125rem",
            fontWeight: 600,
            variants: [{
              props: { variant: "filled", color: "warning" },
              style: { backgroundColor: urgency[3].fill, color: urgencyText },
            }],
          },
        },
      },
      MuiDialog: {
        styleOverrides: {
          paper: ({ theme }) => ({
            borderRadius: windowRadius,
            border: `1px solid ${divider}`,
            [theme.breakpoints.down("sm")]: {
              width: "100%",
              maxWidth: "100%",
              height: "100%",
              maxHeight: "100%",
              margin: 0,
              borderRadius: 0,
            },
          }),
        },
      },
      MuiTextField: {
        defaultProps: { variant: "outlined" },
      },
      MuiInputBase: {
        styleOverrides: {
          input: ({ theme }) => ({
            "&::placeholder": {
              color: theme.palette.text.secondary,
              opacity: 1,
            },
          }),
        },
      },
      MuiOutlinedInput: {
        styleOverrides: {
          root: {
            borderRadius: 10,
            minHeight: 48,
            backgroundColor: field,
          },
        },
      },
      MuiToggleButton: {
        styleOverrides: {
          root: {
            textTransform: "none",
            fontWeight: 600,
            borderRadius: 10,
          },
        },
      },
      MuiTooltip: {
        defaultProps: {
          arrow: true,
          enterTouchDelay: 500,
          leaveTouchDelay: 2000,
          enterDelay: 300,
        },
        styleOverrides: {
          tooltip: {
            backgroundColor: text,
            color: page,
            fontSize: "0.78rem",
            fontWeight: 500,
            padding: "6px 12px",
            borderRadius: 8,
            maxWidth: 200,
            boxShadow: shadow,
          },
          arrow: {
            color: text,
          },
        },
      },
    },
  });
  theme.shadows[1] = shadow;
  return theme;
}

export const lookThemes: Record<Look, Theme> = { day: makeTheme("day"), night: makeTheme("night") };
