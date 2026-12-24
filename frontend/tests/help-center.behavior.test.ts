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

  it("returns twenty help-center items with required fields", () => {
    const items = getHelpCenterData(t);

    expect(items).toHaveLength(20);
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
