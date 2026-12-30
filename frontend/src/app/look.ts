export type Look = "day" | "night";

export function lookAt(date: Date): Look {
  const hour = date.getHours();
  return hour >= 7 && hour < 19 ? "day" : "night";
}

export type LookChoice = "auto" | Look;
export const LOOK_STORAGE_KEY = "tasktide_look_v1";

export function readLookChoice(): LookChoice {
  try {
    const value = localStorage.getItem(LOOK_STORAGE_KEY);
    return value === "day" || value === "night" ? value : "auto";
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
