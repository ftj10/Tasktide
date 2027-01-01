import type { TFunction } from "i18next";

export const ONBOARDING_STORAGE_KEY = "tasktide:onboarding:v1.18.4";

export type HelpCenterItem = {
  id: string;
  title: string;
  video?: string;
  sections: { device: string; heading?: string; steps: string[] }[];
};

export function getHelpCenterData(t: TFunction, isMobile: boolean, language: string) {
  const { userAgent, maxTouchPoints } = navigator;
  const iphone = /iPhone|iPad|iPod/i.test(userAgent) || (/Macintosh/i.test(userAgent) && maxTouchPoints > 1);
  const current = iphone ? "iphone" : /Android/i.test(userAgent) ? "android" : "computer";
  const guides = ["step1", "step2", "step3", "step4", "step5"].map(id => ({
    id, title: t("help.guides." + id + ".title"), text: t("help.guides." + id + ".text"),
  }));
  const filmed = [
    "tick-undo", "move-item", "add-step", "add-in-week", "add-with-ai", "notify-me", "choose-routines",
    "restore-deleted",
  ];
  const suffix = /^zh(?:[-_]|$)/i.test(language) ? "zh" : "en";
  const walkthroughs: HelpCenterItem[] = [
    ...filmed, "turn-on-notifications", "install-app", "import", "style-note", "own-key",
  ].map(id => {
    const key = "help.walkthroughs." + id + ".";
    const devices = id === "add-in-week" ? ["phone", "computer"]
      : id === "turn-on-notifications" || id === "install-app" ? ["iphone", "android", "computer"] : ["steps"];
    const first = id === "add-in-week" ? (isMobile ? "phone" : "computer") : current;
    const sections = devices.sort((a, b) => Number(b === first) - Number(a === first)).map(device => ({
      device,
      heading: device === "steps" ? undefined : t("help.devices." + device),
      steps: t(key + device).split("\n"),
    }));
    const video = filmed.includes(id) ? `/help-walkthroughs/${id}-${suffix}.mp4` : undefined;
    return { id, title: t(key + "title"), sections, video };
  });
  const faq = [
    "whereDay", "whyMove", "oldTasks", "autoDelete", "getBack", "undoAi", "noCheckbox", "dateDeadline",
    "reminders", "colors", "timeZone", "noNotice", "offline", "twoDevices", "aiSees", "keySafe", "aiLine",
    "training", "importedTasks", "signedOut", "linkedAccounts", "email",
  ].map(id => ({
    id, question: t("help.faq." + id + ".question"), answer: t("help.faq." + id + ".answer"),
  }));
  return { guides, walkthroughs, faq };
}
