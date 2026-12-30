// INPUT: theme and planner items with emergency and completion state
// OUTPUT: shared accent colors and calendar-ready priority colors
// EFFECT: Keeps urgency-based styling aligned across task, reminder, and calendar surfaces
import type { TFunction } from "i18next";
import type { Theme } from "@mui/material/styles";

type PriorityItem = {
  emergency?: number;
  completedAt?: string | null;
};

export function priorityName(t: TFunction, value?: number) {
  switch (value) {
    case 1: return t("priority.urgent");
    case 2: return t("priority.high");
    case 3: return t("priority.normal");
    case 4: return t("priority.low");
    default: return t("priority.none");
  }
}

export function getPriority(theme: Theme, emergency = 5) {
  const { urgency } = theme.palette;
  return urgency[emergency as keyof typeof urgency] ?? urgency[5];
}

export function getPriorityAccent(theme: Theme, emergency = 5) {
  return getPriority(theme, emergency).line;
}

export function pastTaskColors({ palette }: Theme) {
  return { bg: palette.pastFill, border: palette.pastFill, text: palette.pastInk };
}

export function missedTaskOutline({ palette }: Theme) {
  return {
    outline: `2px solid ${palette.missedLine}`, outlineOffset: "-2px",
    boxShadow: `inset 0 0 0 3px ${palette.separator}`,
  };
}

export function getPriorityColors(theme: Theme, item?: PriorityItem) {
  if (item?.completedAt) return pastTaskColors(theme);
  const { fill } = getPriority(theme, item?.emergency);
  return { bg: fill, border: fill, text: theme.palette.urgencyText };
}
