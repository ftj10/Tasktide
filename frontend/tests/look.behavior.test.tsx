import ts from "typescript";
import { readdirSync, readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";
import { lookAt, readLookChoice, saveLookChoice } from "../src/app/look";
import { runInNewContext } from "node:vm";
import script from "../public/look.js?raw";
import html from "../index.html?raw";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { Alert, Box, Button, Card, Paper, Switch, CssBaseline, InputBase, TextField, ThemeProvider } from "@mui/material";
import { darken, getContrastRatio, hexToRgb, lighten } from "@mui/material/styles";
import { NOTE_COLORS } from "../src/app/noteMarkup";
import { lookThemes } from "../src/app/theme";
import { LookProvider } from "../src/components/LookProvider";
import { AppearanceCard } from "../src/components/AppearanceCard";
import { PlanCapture } from "../src/components/PlanCapture";
import { TaskDialog } from "../src/components/TaskDialog";
import i18n from "../src/i18n";

it("switches at 7 and 19 by the device clock", () => {
  expect(lookAt(new Date(2026, 11, 30, 6, 59))).toBe("night");
  expect(lookAt(new Date(2026, 11, 30, 7))).toBe("day");
  expect(lookAt(new Date(2026, 11, 30, 18, 59))).toBe("day");
  expect(lookAt(new Date(2026, 11, 30, 19))).toBe("night");
});

it("reads only valid device choices and tolerates blocked storage", () => {
  localStorage.setItem("tasktide_look_v1", "unknown");
  expect(readLookChoice()).toBe("auto");
  for (const choice of ["night", "day", "auto", "device"] as const) {
    saveLookChoice(choice);
    expect(localStorage.getItem("tasktide_look_v1")).toBe(choice);
    expect(readLookChoice()).toBe(choice);
  }
  const blocked = () => { throw new Error("blocked"); };
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(blocked);
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(blocked);
  try {
    expect(readLookChoice()).toBe("auto");
    expect(() => saveLookChoice("night")).not.toThrow();
  } finally {
    vi.restoreAllMocks();
    localStorage.removeItem("tasktide_look_v1");
  }
});

it("sets the first background and browser bar before the app for every hour and choice", () => {
  expect(html).toMatch(/name="theme-color"[^>]*>[\s\S]*<script src="\/look.js"><\/script>[\s\S]*<\/head>[\s\S]*src="\/src\/main.tsx"/);
  for (let hour = 0; hour < 24; hour++) {
    const date = new Date(2026, 11, 30, hour);
    for (const choice of ["auto", "day", "night", "device", "invalid", "blocked"]) {
      const doc = document.implementation.createHTMLDocument();
      doc.head.innerHTML = '<meta name="theme-color">';
      runInNewContext(script, {
        document: doc, matchMedia: () => ({ matches: hour % 2 === 0 }), Date: class { getHours() { return hour; } },
        localStorage: { getItem(key: string) {
          if (choice === "blocked") throw new Error();
          return key === "tasktide_look_v1" ? choice : null;
        } },
      });
      const look = choice === "day" || choice === "night" ? choice : choice === "device" ? hour % 2 === 0 ? "night" : "day" : lookAt(date);
      expect(doc.documentElement.dataset.look).toBe(look);
      expect(doc.documentElement.style.colorScheme).toBe(lookThemes[look].palette.mode);
      expect(doc.querySelector("meta")?.content).toBe(lookThemes[look].palette.sky);
      expect(doc.documentElement.style.backgroundColor).toBe(look === "day" ? "rgb(255, 255, 255)" : "rgb(21, 28, 68)");
      expect(doc.querySelector("meta")?.content).toBe(look === "day" ? "#cdeef3" : "#1b2457");
    }
  }
});

it("keeps status and urgency colors readable on both surfaces", () => {
  for (const { palette, typography } of Object.values(lookThemes)) {
    expect(typography.fontFamily).toContain("Figtree Variable");
    expect(palette.urgencyText).toBe("#08303f");
    expect(palette.chart).toEqual(["#ff9d92", "#ffb27a", "#ffd36b", "#86dba9", "#8ccff5"]);
    for (const surface of [palette.background.default, palette.panel]) {
      for (const color of [palette.success, palette.error, palette.warning, palette.info]) {
        for (const tone of [color.main, color.light, color.dark]) {
          expect(getContrastRatio(tone, surface)).toBeGreaterThanOrEqual(4.5);
          expect(getContrastRatio(tone, color.contrastText)).toBeGreaterThanOrEqual(4.5);
        }
      }
      for (const level of Object.values(palette.urgency)) {
        expect(getContrastRatio(level.line, surface)).toBeGreaterThanOrEqual(3);
        expect(getContrastRatio(level.text, surface)).toBeGreaterThanOrEqual(4.5);
        expect(getContrastRatio(level.fill, palette.urgencyText)).toBeGreaterThanOrEqual(4.5);
      }
    }
  }
});

it.each(["day", "night"] as const)("defines the %s inset, calendar lines, and soft elevation", look => {
  const { palette, shadows } = lookThemes[look];
  expect.soft(palette.inset).toBe(look === "day" ? "#e6f5f7" : "#34407f");
  expect.soft(palette.calendarLine).toBe(look === "day" ? palette.divider : "#3a468a");
  expect.soft(palette.missedLine).toBe(look === "day" ? "#881337" : "#e8566e");
  expect.soft(shadows[1]).toBe("0 2px 8px rgba(15,23,42,0.08)");
});

it.each(["day", "night"] as const)("separates the %s trend pieces from the card and each other", look => {
  const { palette } = lookThemes[look];
  const remaining = palette.trendRemaining;
  for (const color of [palette.success.main, remaining]) {
    expect.soft(getContrastRatio(color, palette.background.paper)).toBeGreaterThanOrEqual(3);
  }
  expect.soft(getContrastRatio(palette.success.main, remaining)).toBeGreaterThanOrEqual(2.2);
  expect(remaining).toBe(look === "day" ? "#7f98a3" : "#6f7abb");
});

it("keeps text, actions and marks readable in both looks", () => {
  const failures: string[] = [];
  for (const [look, { palette }] of Object.entries(lookThemes)) {
    const surfaces = {
      "background.default": palette.background.default,
      "background.paper": palette.background.paper,
      panel: palette.panel,
      field: palette.field,
      menu: palette.menu,
    };
    const check = (name: string, color: string, surface: keyof typeof surfaces, minimum: number) => {
      checkPair(name, color, surface, surfaces[surface], minimum);
    };
    function checkPair(name: string, color: string, against: string, background: string, minimum: number) {
      const ratio = getContrastRatio(color, background);
      if (ratio < minimum) failures.push(`${look} ${name} on ${against}: ${ratio.toFixed(2)}:1 (needs ${minimum}:1)`);
    }
    for (const [name, color] of Object.entries({
      "text.primary": palette.text.primary,
      "text.secondary": palette.text.secondary,
      past: palette.past,
      missed: palette.missed,
    })) {
      for (const surface of ["background.default", "background.paper", "panel", "field", "menu"] as const) {
        check(name, color, surface, 4.5);
      }
    }
    for (const name of ["primary", "secondary"] as const) {
      const { main, contrastText } = palette[name];
      for (const surface of ["background.default", "background.paper", "panel"] as const) {
        check(`${name}.main`, main, surface, 4.5);
      }
      checkPair(`${name}.contrastText`, contrastText, `${name}.main`, main, 4.5);
    }
    checkPair("menu selection", palette.menuSelected.contrastText, "selected", palette.menuSelected.main, 4.5);
    expect(palette.menuSelected.main).toBe(look === "day" ? palette.primary.main : "#34407f");
    expect(palette.menuSelected.contrastText).toBe(look === "day" ? palette.primary.contrastText : "#ffffff");
    for (const fill of palette.chart) {
      const edge = look === "day" ? palette.urgencyText : fill;
      checkPair("chart", edge, "track", palette.inset, 3);
      if (look === "day") checkPair("chart", edge, "fill", fill, 3);
    }
    for (const ground of [palette.background.paper, palette.panel, palette.sky]) {
      checkPair("now line", palette.error.main, "calendar", ground, 3);
      checkPair("calendar text", palette.text.primary, "calendar", ground, 4.5);
    }
    for (const ground of [palette.background.paper, palette.sky, palette.separator]) {
      checkPair("missedLine", palette.missedLine, ground, ground, 3);
    }
    checkPair("pastInk", palette.pastInk, "pastFill", palette.pastFill, 4.5);
    for (const color of [palette.text.primary, palette.text.secondary, palette.past]) {
      checkPair("quiet text", color, "pastCard", palette.pastCard, 4.5);
      checkPair("header", color, "sky", palette.sky, 4.5);
    }
    for (const level of Object.values(palette.urgency)) {
      checkPair("neighbor", palette.urgencyText, "neighbor", level.neighbor, 4.5);
    }
    checkPair("progress", palette.seaText, "front wave", palette.sea[2], 4.5);
    for (const color of [palette.text.primary, palette.text.secondary]) {
      checkPair("picture text", color, "skyEnd", palette.skyEnd, 4.5);
    }
    for (const surface of ["background.default", "panel", "field"] as const) {
      check("high urgency", palette.urgency[2].line, surface, 3);
      check("field and chip border", palette.ring, surface, 3);
      check("selected chip", palette.primary.main, surface, 3);
    }
    checkPair("checkmark", palette.primary.contrastText, "done", palette.done, 3);
    check("capture focus outline", palette.primary.main, "field", 3);
    checkPair("add.contrastText", palette.add.contrastText, "add.main", palette.add.main, 4.5);
    if (look === "night") {
      checkPair("notice text and action", palette.text.primary, "inset", palette.inset, 4.5);
      for (const severity of ["success", "info", "warning", "error"] as const) {
        checkPair(`${severity} notice icon`, palette[severity].main, "inset", palette.inset, 3);
      }
    }
    for (const name of ["ring", "done", "flag"] as const) {
      check(name, palette[name], "background.default", 3);
      check(name, palette[name], "panel", 3);
    }
  }
  expect(failures).toEqual([]);
});

it.each(["day", "night"] as const)("only changes day chip hover grounds on hover devices in %s", async look => {
  await i18n.changeLanguage("en");
  const theme = lookThemes[look];
  render(<ThemeProvider theme={theme}>
    <PlanCapture permanent add={() => true}/>
    <Box sx={{ bgcolor: "panel" }}><PlanCapture add={() => true}/></Box>
  </ThemeProvider>);
  const rules = [...document.styleSheets].flatMap(sheet => [...sheet.cssRules]);
  for (const chip of screen.getAllByRole("button", { name: "Tomorrow" })) {
    const isChipHover = (rule: CSSRule): rule is CSSStyleRule => rule instanceof CSSStyleRule &&
      rule.selectorText.endsWith(":hover") && chip.matches(rule.selectorText.replace(/:hover$/, "")) &&
      Boolean(rule.style.getPropertyValue("background-color"));
    expect(rules.some(isChipHover)).toBe(false);
    const hover = rules.filter((rule): rule is CSSMediaRule => rule instanceof CSSMediaRule && rule.conditionText === "(hover: hover)")
      .flatMap(rule => [...rule.cssRules]).filter(isChipHover).at(-1);
    const ground = hover?.style.getPropertyValue("background-color");
    expect(ground).toBeTruthy();
    expect(ground).not.toBe(theme.palette.background.default);
    expect(ground).not.toBe(theme.palette.panel);
    expect(ground && getContrastRatio(theme.palette.text.primary, ground)).toBeGreaterThanOrEqual(4.5);
  }
});

it.each(["day", "night"] as const)("keeps standard alerts readable in %s", look => {
  const theme = lookThemes[look];
  const { palette } = theme;
  const severities = ["success", "info", "warning", "error"] as const;
  render(<ThemeProvider theme={theme}>
    {severities.map(severity => <Alert key={severity} severity={severity} action={<Button color="inherit">Undo</Button>}>{severity}</Alert>)}
    <Alert variant="outlined">Outlined</Alert>
    <Alert variant="filled">Filled</Alert>
  </ThemeProvider>);
  const alerts = screen.getAllByRole("alert");
  for (const [i, severity] of severities.entries()) {
    const alert = alerts[i];
    const style = getComputedStyle(alert);
    expect(style.backgroundColor).toBe(look === "night" ? hexToRgb(palette.inset) : lighten(palette[severity].light, 0.9));
    expect(style.color).toBe(look === "night" ? hexToRgb(palette.text.primary) : darken(palette[severity].light, 0.6));
    const icon = getComputedStyle(alert.querySelector(".MuiAlert-icon")!);
    expect(icon.color).toBe(hexToRgb(palette[severity].main));
    if (look === "night") {
      expect(style.borderColor).toBe(hexToRgb(palette.calendarLine));
      expect(style.borderWidth).toBe("1px");
      expect(icon.opacity).toBe("1");
      expect(getComputedStyle(alert.querySelector("button")!).color).toBe(style.color);
    }
  }
  for (const alert of alerts.slice(severities.length)) expect(getComputedStyle(alert).backgroundColor).not.toBe(hexToRgb(palette.inset));
});

it.each(["day", "night"] as const)("uses full secondary text for %s placeholders and keeps the unraised label rule", look => {
  saveLookChoice(look);
  try {
    render(<LookProvider>
      <InputBase placeholder="Plain placeholder" />
      <TextField label="Task name" placeholder="Labeled placeholder" />
    </LookProvider>);
    const rules = [...document.styleSheets].flatMap(sheet => [...sheet.cssRules])
      .filter((rule): rule is CSSStyleRule => rule.type === CSSRule.STYLE_RULE);
    for (const placeholder of ["Plain placeholder", "Labeled placeholder"]) {
      const input = screen.getByPlaceholderText(placeholder);
      const rule = rules.find(({ selectorText, style }) => selectorText.endsWith("::placeholder") &&
        input.matches(selectorText.slice(0, -"::placeholder".length)) && style.opacity === "1");
      expect(rule?.style.color).toBe(hexToRgb(lookThemes[look].palette.text.secondary));
      expect(rule?.style.getPropertyPriority("opacity")).toBe("");
    }
    const labeled = screen.getByPlaceholderText("Labeled placeholder");
    expect(rules.some(({ selectorText, style }) => selectorText.includes("label[data-shrink=false]") &&
      labeled.matches(selectorText.replace(/::[-\w]+$/, "")) &&
      style.opacity === "0" && style.getPropertyPriority("opacity") === "important")).toBe(true);
  } finally {
    localStorage.removeItem("tasktide_look_v1");
  }
});

it.each(["tasktide_look_v1", null])("updates the look and Appearance selection after a storage event for %s", async key => {
  await i18n.changeLanguage("en");
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 11, 30, 20));
  localStorage.setItem("tasktide_look_v1", "day");
  try {
    render(<LookProvider><AppearanceCard /></LookProvider>);
    if (key === null) localStorage.clear();
    else localStorage.setItem(key, "night");
    fireEvent(window, new StorageEvent("storage", { key: "unrelated", storageArea: localStorage }));
    expect(document.documentElement.dataset.look).toBe("day");
    expect(screen.getByRole("radio", { name: "Day" })).toBeChecked();
    fireEvent(window, new StorageEvent("storage", { key, storageArea: localStorage }));
    expect(document.documentElement.dataset.look).toBe("night");
    const choice = key === null ? /^Automatic/ : "Night";
    expect(screen.getByRole("radio", { name: choice })).toBeChecked();
  } finally {
    localStorage.removeItem("tasktide_look_v1");
    vi.useRealTimers();
  }
});

it("keeps the current window's choice on focus when storage is blocked", async () => {
  await i18n.changeLanguage("en");
  const blocked = () => { throw new Error("blocked"); };
  const read = vi.spyOn(Storage.prototype, "getItem").mockImplementation(blocked);
  const write = vi.spyOn(Storage.prototype, "setItem").mockImplementation(blocked);
  try {
    render(<LookProvider><AppearanceCard /></LookProvider>);
    const night = screen.getByRole("radio", { name: "Night" });
    fireEvent.click(night);
    read.mockClear();
    fireEvent(window, new Event("focus"));
    expect(read).not.toHaveBeenCalled();
    expect(night).toBeChecked();
    expect(document.documentElement.dataset.look).toBe("night");
  } finally {
    read.mockRestore();
    write.mockRestore();
  }
});

it("keeps a focused task draft through sunset and rechecks after sleep", async () => {
  await i18n.changeLanguage("en");
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 11, 30, 18, 59));
  const bar = document.createElement("meta");
  bar.name = "theme-color";
  document.head.append(bar);
  const root = document.documentElement;
  root.style.backgroundColor = "white";
  try {
    const view = render(<LookProvider><TaskDialog open mode="create" defaultDateYmd="2026-12-30"
      onSave={vi.fn()} onClose={vi.fn()} /></LookProvider>);
    expect(root.style.backgroundColor).toBe("");
    expect(root.dataset.look).toBe("day");
    expect(bar.content).toBe("#cdeef3");
    const input = screen.getByLabelText("Task name");
    input.focus();
    fireEvent.change(input, { target: { value: "Keep this" } });
    act(() => { vi.advanceTimersByTime(60000); });
    expect(root.dataset.look).toBe("night");
    expect(root.style.colorScheme).toBe("dark");
    expect(bar.content).toBe("#1b2457");
    expect(input).toHaveFocus();
    expect(input).toHaveValue("Keep this");
    vi.setSystemTime(new Date(2026, 11, 31, 8));
    fireEvent(window, new Event("focus"));
    expect(root.dataset.look).toBe("day");
    expect(root.style.colorScheme).toBe("light");
    vi.setSystemTime(new Date(2026, 11, 31, 20));
    fireEvent(document, new Event("visibilitychange"));
    expect(root.dataset.look).toBe("night");
    view.unmount();
    expect(vi.getTimerCount()).toBe(0);
  } finally {
    bar.remove();
    vi.useRealTimers();
  }
});

it.each(["day", "night"] as const)("sets readable %s note colors and day ink in calendar chips", look => {
  const theme = lookThemes[look];
  const { palette } = theme;
  const { container } = render(<ThemeProvider theme={theme}><CssBaseline /><div className="calendar-chip" /><div className="fc-event" /></ThemeProvider>);
  for (const name of NOTE_COLORS) {
    const key = "--note-" + name;
    const color = getComputedStyle(document.documentElement).getPropertyValue(key).trim();
    expect(color).toBe(palette.notes[name]);
    for (const ground of [palette.background.default, palette.panel, palette.pastCard]) {
      expect(getContrastRatio(color, ground)).toBeGreaterThanOrEqual(4.5);
    }
    const day = lookThemes.day.palette.notes[name];
    for (const chip of container.children) expect(getComputedStyle(chip).getPropertyValue(key).trim()).toBe(day);
    for (const ground of [...palette.chart, palette.pastFill]) expect(getContrastRatio(day, ground)).toBeGreaterThanOrEqual(3);
  }
});

it("keeps the touch target on the switch without stretching its moving control", () => {
  const { container } = render(<ThemeProvider theme={lookThemes.day}><CssBaseline /><Switch /><Button>Action</Button></ThemeProvider>);
  expect(container.querySelector(".MuiSwitch-root")).toHaveStyle({ height: "44px" });
  const base = container.querySelector(".MuiSwitch-switchBase")!;
  expect(base).not.toHaveStyle({ minWidth: "44px" });
  expect(base).not.toHaveStyle({ minHeight: "44px" });
  const button = getComputedStyle(screen.getByRole("button"));
  expect(parseFloat(button.minWidth)).toBeGreaterThanOrEqual(44);
  expect(parseFloat(button.minHeight)).toBeGreaterThanOrEqual(44);
});

it("uses the theme corner radius for both cards and panels", () => {
  const theme = lookThemes.day;
  render(<ThemeProvider theme={theme}><Card>Card</Card><Paper>Panel</Paper></ThemeProvider>);
  for (const label of ["Card", "Panel"]) {
    expect(screen.getByText(label)).toHaveStyle({ borderRadius: theme.shape.borderRadius + "px" });
  }
});

it("uses the shared corners on page cards, panels and alerts", () => {
  const overrides: string[] = [];
  for (const file of readdirSync("src/pages")) {
    if (!file.endsWith(".tsx") || file.endsWith(".test.tsx")) continue;
    const source = ts.createSourceFile(file, readFileSync("src/pages/" + file, "utf8"), ts.ScriptTarget.Latest, true);
    function visit(node: ts.Node) {
      if ((ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) &&
          /^(Card|Paper|Alert)$/.test(node.tagName.getText(source)) &&
          /\bborder(?:-?[A-Z][a-z]+)*-?[Rr]adius\b/.test(node.attributes.getText(source))) {
        overrides.push(file + ":" + (source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1));
      }
      ts.forEachChild(node, visit);
    }
    visit(source);
  }
  expect(overrides).toEqual([]);
});

it("follows a changed device theme only for the device choice", async () => {
  await i18n.changeLanguage("en");
  const media = Object.assign(new EventTarget(), { matches: false });
  const match = vi.spyOn(window, "matchMedia").mockReturnValue(media as MediaQueryList);
  try {
    render(<LookProvider><AppearanceCard /></LookProvider>);
    fireEvent.click(screen.getByRole("radio", { name: "Same as my device" }));
    expect(document.documentElement.dataset.look).toBe("day");
    media.matches = true;
    act(() => { media.dispatchEvent(new Event("change")); });
    expect(document.documentElement.dataset.look).toBe("night");
    fireEvent.click(screen.getByRole("radio", { name: "Day" }));
    act(() => { media.dispatchEvent(new Event("change")); });
    expect(document.documentElement.dataset.look).toBe("day");
  } finally {
    match.mockRestore();
    localStorage.removeItem("tasktide_look_v1");
  }
});

it.each([
  [false, 16, "16px", 100], [false, 18, "18px", 115], [false, 21, "21px", 131.25],
  [true, 16, "19px", 115], [true, 16, "23px", 130], [true, 16, "12px", 100],
  [true, 16, "NaN", 100], [false, 16, "medium", 100], [false, 32, "medium", 200],
] as const)("matches the first text size for Apple %s, medium %i and device %s", (apple, medium, size, percent) => {
  let reads = 0;
  const style = () => ({ fontSize: apple && ++reads % 2 === 0 ? size : medium + "px" });
  const doc = document.implementation.createHTMLDocument();
  const supports = () => apple;
  runInNewContext(script, { document: doc, CSS: { supports }, getComputedStyle: style, localStorage: { getItem: () => null } });
  const original = window.getComputedStyle;
  const computed = vi.spyOn(window, "getComputedStyle").mockImplementation((element, pseudo) =>
    element.tagName === "SPAN" && element.parentElement === document.documentElement ? style() as CSSStyleDeclaration : original(element, pseudo));
  vi.stubGlobal("CSS", { ...CSS, supports });
  try {
    render(<LookProvider><AppearanceCard /></LookProvider>);
    expect(document.documentElement.style.fontSize).toBe(doc.documentElement.style.fontSize);
    expect(parseFloat(doc.documentElement.style.fontSize) * medium / 16).toBeCloseTo(percent);
  } finally {
    computed.mockRestore();
    vi.unstubAllGlobals();
  }
});

it("remembers explicit sizes before paint and measures device text again on return", async () => {
  await i18n.changeLanguage("en");
  const key = "tasktide_text_size_v1";
  const original = window.getComputedStyle;
  let medium = 16;
  const computed = vi.spyOn(window, "getComputedStyle").mockImplementation((element, pseudo) =>
    element.tagName === "SPAN" && element.parentElement === document.documentElement
      ? { fontSize: medium + "px" } as CSSStyleDeclaration : original(element, pseudo));
  try {
    render(<LookProvider><AppearanceCard /></LookProvider>);
    expect(screen.getByText("Normal right now")).toBeVisible();
    medium = 19;
    fireEvent(document, new Event("visibilitychange"));
    expect(screen.getByText("Large right now")).toBeVisible();
    medium = 16;
    fireEvent(document, new Event("visibilitychange"));
    for (const [label, value, percent] of [["Large", "large", "115%"], ["Extra large", "xlarge", "130%"], ["Normal", "normal", "100%"]]) {
      fireEvent.click(screen.getByRole("radio", { name: label }));
      expect(localStorage.getItem(key)).toBe(value);
      expect(document.documentElement.style.fontSize).toBe(percent);
      const doc = document.implementation.createHTMLDocument();
      runInNewContext(script, { document: doc, localStorage });
      expect(doc.documentElement.style.fontSize).toBe(percent);
    }
  } finally {
    computed.mockRestore();
    localStorage.removeItem(key);
  }
});

it("offers Plan before Appearance and follows this device's choice across tabs", async () => {
  await i18n.changeLanguage("en");
  const key = "tasktide_plan_view_v1";
  localStorage.removeItem(key);
  render(<LookProvider><AppearanceCard/></LookProvider>);
  const [plan, appearance] = screen.getAllByRole("radiogroup");
  expect(plan).toHaveAccessibleName("Plan");
  expect(appearance).toHaveAccessibleName("Appearance");
  const clean = screen.getByRole("radio", { name: "Clean" });
  const full = screen.getByRole("radio", { name: "Full" });
  expect(full).toBeChecked();
  fireEvent.click(clean);
  expect(localStorage.getItem(key)).toBe("clean");
  expect(clean).toBeChecked();
  for (const value of ["unknown", "clean"]) {
    localStorage.setItem(key, value);
    fireEvent(window, new StorageEvent("storage", { key }));
    expect(value === "clean" ? clean : full).toBeChecked();
  }
  fireEvent.click(full);
  expect(localStorage.getItem(key)).toBe("full");
  localStorage.removeItem(key);
});

it("lets the user change Plan for this session when storage is blocked", () => {
  const blocked = () => { throw new Error("blocked"); };
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(blocked);
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(blocked);
  try {
    render(<LookProvider><AppearanceCard/></LookProvider>);
    expect(screen.getByRole("radio", { name: "Full" })).toBeChecked();
    const clean = screen.getByRole("radio", { name: "Clean" });
    fireEvent.click(clean);
    expect(clean).toBeChecked();
  } finally {
    vi.restoreAllMocks();
  }
});
