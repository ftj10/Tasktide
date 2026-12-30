import { expect, it, vi } from "vitest";
import { lookAt, readLookChoice, saveLookChoice } from "../src/app/look";
import { runInNewContext } from "node:vm";
import script from "../public/look.js?raw";
import html from "../index.html?raw";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { InputBase, TextField } from "@mui/material";
import { getContrastRatio, hexToRgb } from "@mui/material/styles";
import { lookThemes } from "../src/app/theme";
import { LookProvider } from "../src/components/LookProvider";
import { AppearanceCard } from "../src/components/AppearanceCard";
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
  for (const choice of ["night", "day", "auto"] as const) {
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
    for (const choice of ["auto", "day", "night", "invalid", "blocked"]) {
      const doc = document.implementation.createHTMLDocument();
      doc.head.innerHTML = '<meta name="theme-color">';
      runInNewContext(script, {
        document: doc, Date: class { getHours() { return hour; } },
        localStorage: { getItem(key: string) {
          if (choice === "blocked") throw new Error();
          return key === "tasktide_look_v1" ? choice : null;
        } },
      });
      const look = choice === "day" || choice === "night" ? choice : lookAt(date);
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
    checkPair("add.contrastText", palette.add.contrastText, "add.main", palette.add.main, 4.5);
    for (const name of ["ring", "done", "flag"] as const) {
      check(name, palette[name], "background.default", 3);
      check(name, palette[name], "panel", 3);
    }
  }
  expect(failures).toEqual([]);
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
    expect(screen.getByRole("radio", { name: "Always day" })).toBeChecked();
    fireEvent(window, new StorageEvent("storage", { key, storageArea: localStorage }));
    expect(document.documentElement.dataset.look).toBe("night");
    const choice = key === null ? /^Automatic/ : "Always night";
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
    const night = screen.getByRole("radio", { name: "Always night" });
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
