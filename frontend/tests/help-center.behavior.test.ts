// INPUT: help-center translation function
// OUTPUT: behavior coverage for onboarding and walkthrough definitions
// EFFECT: Verifies shared Help Center content exposes the expected tour and support entries
import { readdirSync, readFileSync } from "node:fs";
import { beforeAll, describe, expect, expectTypeOf, it, vi } from "vitest";
import type { TFunction } from "i18next";

import i18n from "../src/i18n";
import en from "../src/locales/en.json";
import { getHelpCenterData, getOnboardingSteps, ONBOARDING_STORAGE_KEY } from "../src/app/helpCenter";

const t = ((key: string) => key) as TFunction;

describe("help center data behavior", () => {
  it("returns seven onboarding steps with required content fields", () => {
    const steps = getOnboardingSteps(t);

    expect(steps).toHaveLength(7);
    for (const step of steps) {
      expect(step.id).toEqual(expect.any(String));
      expect(step.targets.length).toBeGreaterThan(0);
      expect(step.title).toEqual(expect.any(String));
      expect(step.text).toEqual(expect.any(String));
    }
  });

  it("requires the Calendar and Help Center actions during onboarding", () => {
    const steps = getOnboardingSteps(t);

    expect(steps.find((step) => step.id === "open-calendar")).toMatchObject({
      forceAction: true,
      expectedAction: "open-calendar",
    });
    expect(steps.find((step) => step.id === "open-help")).toMatchObject({
      forceAction: true,
      expectedAction: "open-help-center",
    });
  });

  it("resolves onboarding titles and instructions", () => {
    for (const step of getOnboardingSteps(i18n.t)) {
      expect(step.title).not.toMatch(/^(help|onboarding)\./);
      expect(step.text).not.toMatch(/^(help|onboarding)\./);
    }
  });

  it("exports a non-empty onboarding storage key", () => {
    expect(ONBOARDING_STORAGE_KEY).toEqual(expect.any(String));
    expect(ONBOARDING_STORAGE_KEY.length).toBeGreaterThan(0);
  });
});

it("defines every text key the app uses", () => {
  const files = import.meta.glob("../src/**/*.{ts,tsx}", { query: "?raw", import: "default", eager: true }) as Record<string, string>;
  const missing = Object.values(files).flatMap(source => [...source.matchAll(/\bt\(\s*"([\w-]+(?:\.[\w-]+)+)"(?!\s*,\s*")/g)].map(match => match[1]))
    .filter(key => !i18n.exists(key, { lng: "en" }) && !i18n.exists(key + "_other", { lng: "en" }));
  expect([...new Set(missing)]).toEqual([]);
});

it.each(["en", "zh"])("names no removed button or tab anywhere in %s", language => {
  expect(JSON.stringify(i18n.getResourceBundle(language, "translation"))).not.toMatch(/mark all done|today tab|全部完成|今日(页面|标签)|今天标签/i);
});

const facts = [
 ["help.faq.linkedAccounts.answer","change the passwords of all linked accounts first, and link them again only after that","请先修改所有关联账号的密码，之后再重新关联"],
 ["help.faq.linkedAccounts.answer","works both ways and brings along accounts that are already linked","关联是双向的，已经关联的其他账号也会一起加入"],
 ["help.faq.linkedAccounts.answer","use each other's API key","使用彼此的 API 密钥"],
 ["help.faq.linkedAccounts.answer","it can come back","可能会再次出现"],
 ["help.faq.aiSees.answer","only after you choose Ask Claude or Send to Claude","只有在你点「问 Claude」或「发送给 Claude」之后"],
 ["help.faq.keySafe.answer","sends one short check without your tasks","只会发送一条很短的检查消息，不包含你的任务"],
 ["help.faq.signedOut.answer","kept on this device. Sign in again with the same account","保留在这台设备上。请用同一个账号重新登录"],
 ["help.faq.getBack.answer","A single day of a repeating task is not listed; only Undo brings it back","重复任务的某一天不会列在那里，只能用「撤销」恢复"],
 ["help.faq.undoAi.answer","Other changes can't be undone together","其他更改不能一起撤销"],
 ["help.faq.autoDelete.answer","removed 30 days after you finished them","完成 30 天后移除"],
 ["help.faq.autoDelete.answer","ticks, skips and changes of single days are cleared after 30 days","各天的勾选、跳过和修改记录会在 30 天后清除"],
 ["help.faq.importedTasks.answer","the bigger task made for it goes too","为它新建的大任务也会删除"],
 ["help.faq.importedTasks.answer","the text of another import is not kept","另一次导入的文字不会保留"],
 ["help.faq.noNotice.answer","after you log out, the device gets none for you","退出登录后，这台设备不会再收到你的通知"],
 ["help.faq.undoAi.answer","Only deleted tasks: choose Undo deleting in the message","只有删除的任务可以：点提示中的「撤销删除」"],
 ["help.faq.aiSees.answer","TaskTide sends nothing to an AI","TaskTide 不会向 AI 发送任何内容"],
];

const walkthroughIds = [
  "tick-undo", "move-item", "add-step", "add-in-week", "add-with-ai", "notify-me", "choose-routines",
  "restore-deleted", "turn-on-notifications", "install-app", "import", "style-note", "own-key",
];
const faqIds = [
  "whereDay", "whyMove", "oldTasks", "autoDelete", "getBack", "undoAi", "noCheckbox", "dateDeadline",
  "reminders", "colors", "timeZone", "noNotice", "offline", "twoDevices", "aiSees", "keySafe", "aiLine",
  "training", "importedTasks", "signedOut", "linkedAccounts", "email",
];

function keys(value: unknown, path = "help"): string[] {
  if (typeof value === "string") {
    expect(value.trim(), path).not.toBe("");
    return [path];
  }
  return Object.entries(value as object).flatMap(([key, child]) => keys(child, path + "." + key));
}

const readText = (key: string, language = "en"): string => i18n.getResource(language, "translation", key);
let pendingChinese: Set<string>;

beforeAll(async () => {
  const script = "../scripts/texts.mjs";
  const { missing, outdated }: { missing: string[]; outdated: string[] } =
    (await import(script)).check("src/locales");
  pendingChinese = new Set([...missing, ...outdated].map(issue => issue.split(": ", 1)[0]));
});

function countSentences(text: string) {
  return text.split(/\r?\n/).reduce((count, line) =>
    count + line.split(/[.!?]+(?=\s|$)|[。！？]+/).filter(part => part.trim()).length, 0);
}

it("uses every English Help text in the expected order and within the word limit", () => {
  const used = new Set<string>();
  const { guides, walkthroughs, faq } = getHelpCenterData(((key: string) => {
    used.add(key);
    return readText(key) ?? "";
  }) as TFunction, false, "en");
  expect(guides.map(step => step.id)).toEqual(["step1", "step2", "step3", "step4", "step5"]);
  expect(walkthroughs.map(item => item.id)).toEqual(walkthroughIds);
  expect(faq.map(item => item.id)).toEqual(faqIds);
  const source = import.meta.glob(["../src/pages/HelpPage.tsx", "../src/App.tsx"], { query: "?raw", import: "default", eager: true });
  for (const match of Object.values(source).join("\n").matchAll(/"(help\.[\w.-]+)"/g)) used.add(match[1]);
  const help = i18n.getResourceBundle("en", "translation").help;
  expect(keys(help).sort()).toEqual([...used].sort());
  const words = [...used].map(key => readText(key)).join(" ").trim().split(/\s+/);
  expect(words.length).toBeLessThanOrEqual(2500);
});

it.each(["en", "zh"])("respects Help content limits for current %s text", language => {
  const { guides, walkthroughs, faq } = getHelpCenterData(i18n.getFixedT("en"), false, "en");
  const checkText = (key: string) => language === "en" || !pendingChinese.has(key);
  for (const { id } of guides) {
    const key = "help.guides." + id + ".text";
    if (!checkText(key)) continue;
    const sentences = countSentences(readText(key, language));
    expect(sentences, key).toBeGreaterThanOrEqual(1);
    expect(sentences, key).toBeLessThanOrEqual(3);
  }
  for (const { id, sections } of walkthroughs) {
    for (const { device, steps } of sections) {
      const key = "help.walkthroughs." + id + "." + device;
      if (!checkText(key)) continue;
      const translatedSteps = readText(key, language).split("\n");
      if (language === "zh") expect(translatedSteps, key).toHaveLength(steps.length);
      expect(translatedSteps.length, key).toBeLessThanOrEqual(4);
      for (const step of translatedSteps) expect(countSentences(step), key).toBe(1);
    }
  }
  const longer = ["autoDelete", "getBack", "keySafe", "importedTasks", "signedOut", "linkedAccounts"];
  for (const { id } of faq) {
    const question = "help.faq." + id + ".question";
    const answer = "help.faq." + id + ".answer";
    if (checkText(question)) expect(readText(question, language), question).toMatch(language === "zh" ? /？$/ : /\?$/);
    if (checkText(answer)) {
      const text = readText(answer, language);
      const sentences = countSentences(id === "email" ? text.replace(/Forgot password\?|忘记密码？/, "") : text);
      expect(sentences, answer).toBeLessThanOrEqual(longer.includes(id) ? 5 : 3);
    }
  }
});

it.each(["en", "zh"])("preserves the required facts in current %s text", language => {
  for (const [key, en, zh] of facts) {
    if (language === "zh" && pendingChinese.has(key)) continue;
    expect(readText(key, language), key).toContain(language === "en" ? en : zh);
  }
  for (const [key, en, zh] of [
    ["help.faq.oldTasks.answer", "only its latest missed day", "只显示最近错过的一天"],
    ["help.faq.autoDelete.answer", "30 days after their last day", "最后一天过后 30 天移除"],
  ]) {
    if (language === "zh" && pendingChinese.has(key)) continue;
    expect(readText(key, language), key).toContain(language === "en" ? en : zh);
  }
  for (const key of ["help.guides.step5.text", "help.faq.offline.answer"]) {
    if (language === "zh" && pendingChinese.has(key)) continue;
    const value = readText(key, language);
    expect(value).toMatch(language === "zh" ? /提醒/ : /and reminders/);
    expect(value).not.toMatch(/Reminders[^.]*need a connection|reminder can't be saved without|提醒、导入|没有网络时，提醒无法/);
  }
});

it("uses the exact app labels in English Help", () => {
  const labels: [string, string[]][] = [
    ["help.walkthroughs.restore-deleted.steps", ["restore.recent", "common.undo", "restore.single", "restore.ask"]],
    ["help.faq.getBack.answer", ["restore.recent", "common.undo", "restore.ask"]],
    ["help.walkthroughs.tick-undo.steps", ["common.undo", "plan.done"]],
    ["help.walkthroughs.choose-routines.steps", ["routineReview.card", "routineReview.review", "common.confirm"]],
    ["help.faq.noCheckbox.answer", ["routineReview.card", "dialog.trackCompletion", "dialog.more"]],
    ["help.walkthroughs.import.steps", ["today.importIcs", "syllabus.importButton"]],
    ["help.walkthroughs.add-with-ai.steps", ["textChanges.open", "textChanges.anything", "common.next",
      "textChanges.copyInstead", "textChanges.copy", "textChanges.havePrompt"]],
    ["help.guides.step1.text", ["textChanges.open"]],
    ["help.guides.step4.text", ["common.done"]],
    ["help.faq.reminders.answer", ["textChanges.addToPlan"]],
    ["help.walkthroughs.own-key.steps", ["textChanges.ask", "aiKey.title", "common.save"]],
    ["help.walkthroughs.move-item.steps", ["plan.moveTo", "plan.skip"]],
    ["help.faq.aiSees.answer", ["textChanges.ask", "textChanges.withTasks"]],
    ["help.faq.importedTasks.answer", ["syllabus.resume"]],
    ["help.walkthroughs.add-step.steps", ["plan.addStepHint", "common.edit", "dialog.more"]],
    ["help.walkthroughs.add-in-week.phone", ["common.save"]],
    ["help.walkthroughs.add-in-week.computer", ["today.addTask", "common.save"]],
    ["help.walkthroughs.notify-me.steps", ["common.edit", "dialog.more", "notifications.notify"]],
    ["help.walkthroughs.turn-on-notifications.computer", ["settings.notifications.device"]],
    ["help.walkthroughs.install-app.computer", ["settings.install.action"]],
    ["help.walkthroughs.style-note.steps", ["common.edit"]],
  ];
  for (const [helpKey, labelKeys] of labels) {
    for (const labelKey of labelKeys) {
      const label = readText(labelKey).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      expect(readText(helpKey), `${helpKey} must use ${labelKey}`).toMatch(new RegExp(`\\b${label}\\b`));
    }
  }
  expect(readText("help.walkthroughs.add-step.steps")).toContain(readText("plan.parent").replace(/ ?\(.*/, ""));
});

it.each([
  ["walkthroughs.choose-routines.steps", "settings.topics.tasks"], ["walkthroughs.restore-deleted.steps", "settings.topics.tasks"],
  ["walkthroughs.import.steps", "settings.topics.tasks"], ["faq.getBack.answer", "settings.topics.tasks"],
  ["faq.noCheckbox.answer", "settings.topics.tasks"], ["faq.undoAi.answer", "settings.topics.tasks"],
  ["faq.twoDevices.answer", "settings.topics.tasks"], ["faq.training.answer", "settings.topics.ai"],
  ["walkthroughs.own-key.steps", "settings.topics.ai"], ["walkthroughs.notify-me.steps", "settings.notifications.title"],
  ["walkthroughs.turn-on-notifications.iphone", "settings.notifications.title"],
  ["walkthroughs.turn-on-notifications.android", "settings.notifications.title"],
  ["walkthroughs.turn-on-notifications.computer", "settings.notifications.title"],
  ["walkthroughs.install-app.computer", "settings.install.action"],
])("names the topic in Settings in %s", (key, topic) => {
  expect(readText("help." + key)).toMatch(new RegExp("Settings, (then|under) " + readText(topic) + "\\b"));
  expect(readText("help." + key, "zh")).toMatch(new RegExp("「" + readText("nav.settings", "zh") + "」[^。]{0,6}「" + readText(topic, "zh") + "」"));
});

it.each([
  ["iPhone", 0, "iphone"], ["iPod", 0, "iphone"], ["iPad", 0, "iphone"],
  ["Macintosh", 5, "iphone"], ["Android", 5, "android"], ["Macintosh", 1, "computer"],
] as const)("puts the current device first for %s with %i touch points", (userAgent, maxTouchPoints, first) => {
  vi.stubGlobal("navigator", { userAgent, maxTouchPoints });
  try {
    const { walkthroughs } = getHelpCenterData(t, false, "en");
    for (const id of ["install-app", "turn-on-notifications"]) {
      const sections = walkthroughs.find(item => item.id === id)!.sections;
      expect(sections.map(section => section.device).sort()).toEqual(["android", "computer", "iphone"]);
      expect(sections[0].device).toBe(first);
      for (const section of sections) expect(section.heading).toBe("help.devices." + section.device);
    }
  } finally {
    vi.unstubAllGlobals();
  }
});

const filmed = ["tick-undo", "move-item", "add-step", "add-in-week", "add-with-ai", "notify-me", "choose-routines", "restore-deleted"];

it("requires callers to pass a language for walkthrough videos", () => {
  expectTypeOf<Parameters<typeof getHelpCenterData>>().toEqualTypeOf<[TFunction, boolean, string]>();
});

it("links exactly the eight filmed walkthroughs in the displayed language", () => {
  for (const language of ["en", "zh", "zh-CN", "zh-Hant", "fr"]) {
    const { walkthroughs } = getHelpCenterData(t, false, language);
    expect.soft(walkthroughs.flatMap(item => item.video ? [item.video] : [])).toEqual(
      filmed.map(id => `/help-walkthroughs/${id}-${language.startsWith("zh") ? "zh" : "en"}.mp4`),
    );
  }
});

it("ships exactly one MP4 for each walkthrough video", () => {
  const files = ["en", "zh"].flatMap(language => getHelpCenterData(t, true, language).walkthroughs
    .flatMap(item => item.video ? [item.video.split("/").pop()!] : []));
  const directory = "public/help-walkthroughs";
  expect(readdirSync(directory).filter(file => !file.startsWith(".")).sort()).toEqual(files.sort());
  for (const file of files) expect(readFileSync(directory + "/" + file).toString("utf8", 4, 8), file).toBe("ftyp");
});

it("names the explanation marker in the English Style a note walkthrough", () => {
  expect(en.help.walkthroughs["style-note"].steps).toMatch(/> and a space[^\n]*explanation/);
});
