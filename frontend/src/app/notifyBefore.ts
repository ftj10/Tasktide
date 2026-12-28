import { createContext } from "react";
import type { TFunction } from "i18next";
import { NO_NOTIFICATION, validNotifyBefore } from "./startNotices";

export type NotificationSettings = { notifyBefore: number; morningTime: string; eveningTime: string };
export const defaultSettings: NotificationSettings = { notifyBefore: 15, morningTime: "08:00", eveningTime: "17:00" };
export const NotificationSettingsContext = createContext<NotificationSettings & {
  failed?: (keyof NotificationSettings)[];
  forgetFailure?: (name: keyof NotificationSettings) => void;
  save?: (change: Partial<NotificationSettings>) => void;
}>(defaultSettings);

export function readNotificationSettings(value: unknown): NotificationSettings | undefined {
  const { notifyBefore, morningTime, eveningTime } = (value ?? {}) as Partial<NotificationSettings>;
  if (!validNotifyBefore(notifyBefore)) return;
  const time = (text: unknown, fallback: string) => text === "off" || (typeof text === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(text)) ? text : fallback;
  return { notifyBefore, morningTime: time(morningTime, defaultSettings.morningTime), eveningTime: time(eveningTime, defaultSettings.eveningTime) };
}

export const choices = [NO_NOTIFICATION, 0, 5, 10, 15, 30, 60, 120, 1440];
export type NotifyChoice = number | "settings" | "series" | { minutes: string };

export function notifyChoice(value: number): NotifyChoice {
  return choices.includes(value) ? value : { minutes: String(value) };
}

export function minutesOf(choice: NotifyChoice) {
  if (typeof choice !== "object") return typeof choice === "number" ? choice : null;
  const minutes = Number(choice.minutes);
  return choice.minutes.trim() && Number.isInteger(minutes) && minutes >= 0 && minutes <= 1440 ? minutes : NaN;
}

export function notifyLabel(t: TFunction, value: number) {
  if (value === NO_NOTIFICATION) return t("notifications.none");
  if (value === 0) return t("notifications.atStart");
  if (value === 1440) return t("notifications.day");
  if (value === 60 || value === 120) return t("notifications.hours", { count: value / 60 });
  return t("notifications.minutes", { count: value });
}
