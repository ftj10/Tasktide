export type Look = "day" | "night";

export function lookAt(date: Date): Look {
  const hour = date.getHours();
  return hour >= 7 && hour < 19 ? "day" : "night";
}

export type LookChoice = "auto" | "device" | Look;
export const LOOK_STORAGE_KEY = "tasktide_look_v1";

export function readLookChoice(): LookChoice {
  try {
    const value = localStorage.getItem(LOOK_STORAGE_KEY);
    return value === "device" || value === "day" || value === "night" ? value : "auto";
  } catch {
    return "auto";
  }
}

export function saveLookChoice(choice: LookChoice) {
  try {
    localStorage.setItem(LOOK_STORAGE_KEY, choice);
  } catch {
    return;
  }
}

export const TEXT_SIZE_KEY = "tasktide_text_size_v1";
export const sizes = { normal: 100, large: 115, xlarge: 130 };
export type TextSize = keyof typeof sizes;
export type SizeChoice = TextSize | "device";

export function readSize(): SizeChoice {
  try {
    const value = localStorage.getItem(TEXT_SIZE_KEY);
    if (value === "normal" || value === "large" || value === "xlarge") return value;
  } catch {
    return "device";
  }
  return "device";
}

export function measureText() {
  const probe = document.createElement("span");
  probe.style.fontSize = "medium";
  document.documentElement.append(probe);
  try {
    const medium = parseFloat(getComputedStyle(probe).fontSize);
    const apple = window.CSS?.supports?.("font", "-apple-system-body");
    if (apple) probe.style.font = "-apple-system-body";
    const ratio = apple ? parseFloat(getComputedStyle(probe).fontSize) / 17 : medium / 16;
    const size: TextSize = !Number.isFinite(ratio) || ratio < 1.075 ? "normal" : ratio < 1.225 ? "large" : "xlarge";
    return { size, medium: Number.isFinite(medium) && medium > 0 ? medium : 16 };
  } catch {
    return { size: "normal" as const, medium: 16 };
  } finally {
    probe.remove();
  }
}

export type PlanView = "clean" | "full";
export const PLAN_VIEW_KEY = "tasktide_plan_view_v1";

export function readPlanView(): PlanView {
  try {
    return localStorage.getItem(PLAN_VIEW_KEY) === "clean" ? "clean" : "full";
  } catch {
    return "full";
  }
}
