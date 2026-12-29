// INPUT: Local translation files and the app's language resources
// OUTPUT: Translation check and save results
// EFFECT: Verifies release checks, development checks and English fallback
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import i18n from "../src/i18n";

let dir: string;
const write = (file: string, data: object) => writeFileSync(join(dir, file), JSON.stringify(data));
const read = (file: string) => readFileSync(join(dir, file), "utf8");
const hash = (value: string) => createHash("sha256").update(value).digest("hex").slice(0, 8);
const en = { nav: { plan: "Plan" }, tip: "Open Plan, {{user}}" };
const zh = { nav: { plan: "计划" }, tip: "打开计划，{{user}}" };

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "texts-"));
  write("en.json", en);
  write("zh.json", zh);
  write("names.json", { "nav.plan": [] });
  write("zh.made-from.json", { "nav.plan": hash(en.nav.plan), tip: hash(en.tip) });
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

function run(status: number, ...args: string[]) {
  const result = spawnSync(process.execPath, ["scripts/texts.mjs", "--dir", dir, ...args], { encoding: "utf8" });
  const output = (result.stdout + result.stderr).trim();
  expect(result.status, output).toBe(status);
  expect(output).not.toContain("Error:");
  return output;
}

async function developmentErrors(folder: string) {
  const script = "../scripts/texts.mjs";
  const { leftover, names, placeholders } = (await import(script)).check(folder);
  return { leftover, names, placeholders };
}

it("accepts current translations", () => {
  expect(run(0)).toContain("All texts are translated.");
});

it("reports missing and outdated copy for release but permits English edits in development", async () => {
  write("en.json", { ...en, new: "New task" });
  expect(await developmentErrors(dir)).toEqual({ leftover: [], names: [], placeholders: [] });
  write("en.json", { ...en, new: "New task", tip: "View Plan, {{user}}" });
  const output = run(1);
  for (const text of ["Missing", "new", "New task", "Outdated", "tip", "View Plan, {{user}}", zh.tip]) {
    expect(output).toContain(text);
  }
  expect(output.split("\n").at(-1)).toMatch(/1 missing.*1 outdated/i);
  expect(await developmentErrors(dir)).toEqual({ leftover: [], names: [], placeholders: [] });
});

it("permits an English edit that adds a name or a placeholder, or renames a button", async () => {
  write("zh.json", { ...zh, more: "今天的事" });
  write("zh.made-from.json", { "nav.plan": hash("Plan"), tip: hash("Open it"), more: hash("Tasks today") });
  write("en.json", { nav: { plan: "Tasks" }, tip: "Open Tasks, {{user}} {{day}}", more: "Tasks today" });
  expect(await developmentErrors(dir)).toEqual({ leftover: [], names: [], placeholders: [] });
  expect(run(1)).toMatch(/Outdated\s+nav\.plan[^]*tip/);
});

it("reports leftover keys, wrong names and lost or added placeholders together", async () => {
  write("zh.json", { ...zh, tip: "打开{{other}}", old: "旧" });
  expect(await developmentErrors(dir)).toEqual({
    leftover: ["old"], names: ["tip: expected 计划"], placeholders: ["tip: lost [user], added [other]"],
  });
  const output = run(1);
  expect(output).toMatch(/Left over\s+old/);
  expect(output).toMatch(/Wrong name\s+tip.*计划/);
  expect(output).toMatch(/Placeholders\s+tip.*user.*other/);
});

it("respects name exceptions, case, word boundaries and placeholder sets", () => {
  write("names.json", { "nav.plan": ["tip"] });
  write("en.json", { ...en, more: "Planner plan {{x}} {{x}}" });
  write("batch.json", { tip: "打开{{user}}", more: "{{x}}" });
  run(0, "--save", join(dir, "batch.json"));
  run(0);
});

it("tracks all English plural forms with one Chinese fingerprint", () => {
  write("en.json", { ...en, task_one: "One task", task_other: "{{count}} tasks" });
  write("batch.json", { task_other: "{{count}} 项" });
  run(0, "--save", join(dir, "batch.json"));
  run(0);
  write("en.json", { ...en, task_one: "A task", task_other: "{{count}} tasks" });
  expect(run(1)).toMatch(/Outdated\s+task_other.*A task/);
});

it("saves in English order, drops leftovers and refreshes only submitted fingerprints", () => {
  write("zh.json", { tip: zh.tip, old: "旧", nav: zh.nav });
  write("en.json", { ...en, tip: "View Plan, {{user}}", last: "Last" });
  write("batch.json", { last: "最后" });
  run(0, "--save", join(dir, "batch.json"));
  expect(read("zh.json")).toBe(JSON.stringify({ ...zh, last: "最后" }, null, 2) + "\n");
  expect(run(1)).toMatch(/Outdated\s+tip/);
  write("batch.json", { tip: zh.tip });
  run(0, "--save", join(dir, "batch.json"));
  expect(JSON.parse(read("zh.made-from.json")).tip).toBe(hash("View Plan, {{user}}"));
  run(0);
});

it("rejects every invalid entry before writing anything", () => {
  write("en.json", { ...en, blank: "Blank", ok: "OK" });
  write("batch.json", { ok: "好", unknown: "错", tip: "打开", blank: "  " });
  const snapshot = () => readdirSync(dir).sort().map(file => [file, read(file)]);
  const before = snapshot();
  const output = run(1, "--save", join(dir, "batch.json"));
  for (const text of ["unknown", "计划", "user", "blank"]) expect(output).toContain(text);
  expect(snapshot()).toEqual(before);
});

it("does not take a longer name for the shorter one inside it", async () => {
  write("en.json", { nav: { plan: "Plan", near: "On the Horizon" }, tip: "On Plan, open On the Horizon" });
  write("names.json", { "nav.plan": [], "nav.near": [] });
  write("zh.json", { nav: { plan: "计划", near: "近期计划" }, tip: "在规划中打开近期计划" });
  write("batch.json", { "nav.near": "近期计划", tip: "在规划中打开近期计划" });
  expect(run(1, "--save", join(dir, "batch.json"))).toMatch(/Wrong name\s+tip: expected 计划/);
  write("batch.json", { "nav.near": "近期计划", tip: "在计划中打开近期计划" });
  run(0, "--save", join(dir, "batch.json"));
});

it("reports a name on the word list that is no text", async () => {
  write("names.json", { "nav.plan": [], "nav.gone": [] });
  expect((await developmentErrors(dir)).names).toEqual(["nav.gone: is on the word list but not a text"]);
  expect(run(1)).toMatch(/Wrong name\s+nav\.gone/);
});

it.each(["规划", "划"])("refuses the new Chinese name %s until every text that uses it is changed too", name => {
  write("batch.json", { "nav.plan": name });
  const before = read("zh.json");
  expect(run(1, "--save", join(dir, "batch.json"))).toMatch(new RegExp("Wrong name\\s+tip: uses the changed name " + name));
  expect(read("zh.json")).toBe(before);
  write("batch.json", { "nav.plan": zh.nav.plan });
  run(0, "--save", join(dir, "batch.json"));
  write("batch.json", { "nav.plan": "规划", tip: "打开规划，{{user}}" });
  run(0, "--save", join(dir, "batch.json"));
  run(0);
});

it("reports a missing or malformed file on one line", () => {
  rmSync(join(dir, "en.json"));
  expect(run(1)).toMatch(/^[^\n]*en\.json[^\n]*$/);
  writeFileSync(join(dir, "en.json"), "{");
  expect(run(1)).toMatch(/^[^\n]*en\.json[^\n]*$/);
});

it("keeps the shipped translations free of leftovers, wrong names and placeholder mismatches", async () => {
  expect(JSON.parse(readFileSync("src/locales/names.json", "utf8"))).toHaveProperty(["plan.title"]);
  expect(await developmentErrors("src/locales")).toEqual({ leftover: [], names: [], placeholders: [] });
});

it("shows the English label when Chinese lacks a translation", async () => {
  const app = i18n.cloneInstance({ forkResourceStore: true });
  await app.changeLanguage("zh");
  app.removeResourceBundle("zh", "translation");
  app.addResourceBundle("zh", "translation", { common: { other: "其他" } });
  expect(app.t("common.reAdd")).toBe("Re-add");
});
