// INPUT: help-center translation function
// OUTPUT: behavior coverage for onboarding and walkthrough definitions
// EFFECT: Verifies shared Help Center content exposes the expected tour and support entries
import { describe, expect, it } from "vitest";
import type { TFunction } from "i18next";

import i18n from "../src/i18n";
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

  it("returns twenty-six help-center items with required fields", () => {
    const items = getHelpCenterData(t);

    expect(items).toHaveLength(29);
    expect(items.find(item => item.id === "style-note")).toMatchObject({
      audience: "all", steps: [{ mediaSrc: "/help-walkthroughs/how to style a note.gif" }],
    });
    expect(items.find(item => item.id === "edit-note-in-place")).toMatchObject({
      audience: "desktop", steps: [{ mediaSrc: "/help-walkthroughs/how to edit a note in place.gif" }],
    });
    expect(items.find((item) => item.id === "copy-reminder")).toMatchObject({
      audience: "desktop",
      steps: [{ mediaSrc: "/help-walkthroughs/how to copy a reminder title and note.gif" }],
    });
    for (const item of items) {
      expect(item.id).toEqual(expect.any(String));
      expect(["all", "desktop", "mobile"]).toContain(item.audience);
      expect(item.question).toEqual(expect.any(String));
      expect(item.steps.length).toBeGreaterThan(0);
    }
  });

  it("has the same text keys in English and Chinese", () => {
    const keys = (value: object, path = ""): string[] => Object.entries(value).flatMap(([key, child]) =>
      typeof child === "object" ? keys(child, path + key + ".") : [path + key.replace(/_(one|other)$/, "")]);
    const of = (language: string) => [...new Set(keys(i18n.getResourceBundle(language, "translation")))].sort();
    expect(of("zh")).toEqual(of("en"));
    for (const step of [...getOnboardingSteps(i18n.t), ...getHelpCenterData(i18n.t).flatMap(item => item.steps)]) {
      expect(step.title).not.toMatch(/^(help|onboarding)\./);
      expect(step.text).not.toMatch(/^(help|onboarding)\./);
    }
  });

  it("includes the syllabus auto-clarify walkthrough for every audience", () => {
    expect(getHelpCenterData(t).find((item) => item.id === "syllabus-auto-clarify")).toMatchObject({
      audience: "all",
    });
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

it("points Week's help button at walkthroughs that exist", () => {
  const ids = getHelpCenterData(t).map(item => item.id);
  expect(ids).toEqual(expect.arrayContaining(["quick-add-week-browser", "add-task-week-mobile"]));
});

it.each(["en", "zh"])("guides readers through choosing repeating tasks in %s", language => {
  const t = i18n.getFixedT(language);
  const steps = getHelpCenterData(t).find(item => item.id === "choose-routines")?.steps;
  expect(steps?.[0].mediaSrc).toBe("/help-walkthroughs/choose-routines.gif");
  expect(steps?.[0].text).toContain(t("routineReview.card"));
  expect(steps?.[0].text).toContain(t("common.confirm"));
  expect(t("help.guides.step1")).toContain(t("dialog.trackCompletion"));
  expect(t("help.guides.step1")).toContain(language === "zh" ? "新建的重复任务" : "New repeating tasks");
  for (const id of [30, 31, 32, 33]) {
    expect(t("help.faq.q" + id + ".question")).toMatch(language === "zh" ? /？$/ : /\?$/);
    expect(t("help.faq.q" + id + ".answer")).not.toContain("help.faq");
  }
});

it.each([
  ["en", "imported classes", "ticks you made before", "one row per repeating task", "30 days after its last scheduled day"],
  ["zh", "导入的课程", "更改设置前", "每项最多显示一行", "最后一天过后保留 30 天"],
])("explains defaults, Stats, missed days and appointment retention in %s", (language, ...phrases) => {
  const t = i18n.getFixedT(language);
  [1, 19, 28, 29].forEach((id, i) => expect(t("help.faq.q" + id + ".answer")).toContain(phrases[i]));
});

it.each(["en", "zh"])("guides readers through steps, grouped imports and deadlines in %s", language => {
  const t = i18n.getFixedT(language);
  const text = (id: string) => getHelpCenterData(t).find(item => item.id === id)?.steps[0].text;
  expect(text("add-step")).toContain(t("plan.parent").replace(/ ?[(（].*/, ""));
  for (const key of ["today.importIcs", "syllabus.importButton", "importParent.new"]) expect(text("group-import")).toContain(t(key));
  expect(t("help.faq.q38.question")).toContain(t("plan.noNextStep"));
  for (const id of [34, 35, 36, 37, 38]) {
    expect(t("help.faq.q" + id + ".question")).toMatch(language === "zh" ? /？$/ : /\?$/);
    expect(t("help.faq.q" + id + ".answer")).not.toContain("help.faq");
  }
});

it.each(["en", "zh"])("guides readers through bringing back deleted tasks in %s", language => {
  const t = i18n.getFixedT(language);
  const text = getHelpCenterData(t).find(item => item.id === "restore-deleted")?.steps[0].text;
  for (const key of ["common.undo", "restore.recent", "restore.single", "restore.ask"]) expect(text).toContain(t(key));
  for (const id of [29, 39, 40]) expect(t("help.faq.q" + id + ".answer")).toContain(t("restore.recent"));
  expect(t("help.guides.step2")).toContain(t("restore.recent"));
  expect(t("help.faq.q40.answer")).toContain(t("restore.ask"));
  expect(t("help.faq.q41.question")).toMatch(language === "zh" ? /？$/ : /\?$/);
});

it.each(["en", "zh"])("guides readers through adding tasks with an AI in %s", language => {
  const t = i18n.getFixedT(language);
  const text = getHelpCenterData(t).find(item => item.id === "add-with-ai")?.steps[0].text;
  for (const key of ["open", "anything", "copy", "havePrompt", "check", "addToPlan"]) expect(text).toContain(t("textChanges." + key));
  expect(t("help.guides.step0")).toContain(t("textChanges.open"));
  expect(t("help.guides.step4")).toContain(t("textChanges.addToPlan"));
  expect(t("help.faq.q42.answer")).toContain(t("textChanges.withTasks"));
  for (const id of [42, 43, 44]) expect(t("help.faq.q" + id + ".question")).toMatch(language === "zh" ? /？$/ : /\?$/);
});

it.each([["en", /reminders and|and reminders/, /Reminders[^.]*need a connection|reminder can't be saved without/], ["zh", /提醒/, /提醒、导入|没有网络时，提醒无法/]] as const)(
  "says in %s that reminders work without a connection", async (language, says, old) => {
    const t = i18n.getFixedT(language);
    for (const key of ["guides.step7Desktop", "guides.step7Mobile", "faq.q7.answer", "faq.q16.answer"]) {
      expect(t("help." + key)).toMatch(says);
      expect(t("help." + key)).not.toMatch(old);
    }
  });
