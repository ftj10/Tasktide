// INPUT: Locale files and an optional batch of Chinese translations
// OUTPUT: Grouped translation issues or validated Chinese files
// EFFECT: Tracks the English source used for each translation
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

function read(file) {
  try {
    const data = JSON.parse(readFileSync(file, "utf8"));
    if (data && typeof data === "object" && !Array.isArray(data)) return data;
  } catch {
    throw new Error(`Cannot read ${file} as JSON.`);
  }
  throw new Error(`Expected a JSON object in ${file}.`);
}

function flatten(tree, prefix = "") {
  return Object.fromEntries(Object.entries(tree).flatMap(([key, value]) =>
    typeof value === "string" ? [[prefix + key, value]] : Object.entries(flatten(value, prefix + key + "."))));
}

function load(dir) {
  const en = flatten(read(join(dir, "en.json")));
  const zh = flatten(read(join(dir, "zh.json")));
  const names = read(join(dir, "names.json"));
  const hashes = read(join(dir, "zh.made-from.json"));
  const sources = new Map();
  for (const key of Object.keys(en)) {
    const target = key.replace(/_(zero|one|two|few|many)$/, "_other");
    if (!sources.has(target)) sources.set(target, []);
    sources.get(target).push(key);
  }
  return { en, zh, names, hashes, sources };
}

function fingerprint(en, forms) {
  const text = forms.length === 1 ? en[forms[0]] : JSON.stringify(forms.map(key => [key, en[key]]));
  return createHash("sha256").update(text).digest("hex").slice(0, 8);
}

function placeholders(text) {
  return new Set([...text.matchAll(/{{\s*([^{}]+?)\s*}}/g)].map(match => match[1]));
}

function inspect({ en, zh, before, names, hashes, sources }, batch) {
  const issues = { missing: [], outdated: [], leftover: [], names: [], placeholders: [] };
  const sent = key => !!batch && Object.hasOwn(batch, key);
  const stale = key => !sent(key) && hashes[key] !== fingerprint(en, sources.get(key));
  const terms = Object.entries(names).filter(([key]) => en[key] && zh[key] && !stale(key)).map(([key, exceptions]) => ({
    key, exceptions, label: zh[key],
    pattern: new RegExp("\\b" + en[key].replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\b"),
  }));
  const longer = Object.fromEntries(terms.map(({ label }) =>
    [label, terms.map(term => term.label).filter(other => other !== label && other.includes(label))]));
  const has = (value, label) => longer[label].reduce((rest, other) => rest.replaceAll(other, " "), value).includes(label);
  const namesIn = (key, english) => terms.filter(({ key: name, pattern, exceptions }) =>
    name !== key && pattern.test(english) && !exceptions.includes(key));
  for (const key of Object.keys(names)) {
    if (!en[key]) issues.names.push(`${key}: is on the word list but not a text`);
  }
  for (const key of Object.keys(zh)) {
    if (!sources.has(key) && (!batch || Object.hasOwn(batch, key))) issues.leftover.push(key);
  }
  for (const [key, forms] of sources) {
    const english = forms.map(form => en[form]).join(" / ");
    const value = zh[key];
    if (batch && !sent(key)) {
      if (value && !stale(key)) for (const { key: name, label } of namesIn(key, english)) {
        if (label !== before[name]) issues.names.push(`${key}: uses the changed name ${label}, translate it in the same file`);
      }
      continue;
    }
    if (typeof value !== "string" || !value.trim()) {
      issues.missing.push(`${key}: ${english}`);
      continue;
    }
    if (stale(key)) {
      issues.outdated.push(`${key}: ${english}\n  ${value}`);
      continue;
    }
    for (const { label } of namesIn(key, english)) {
      if (!has(value, label)) issues.names.push(`${key}: expected ${label}`);
    }
    const expected = placeholders(english);
    const actual = placeholders(value);
    const lost = [...expected.difference(actual)];
    const added = [...actual.difference(expected)];
    if (lost.length || added.length) {
      issues.placeholders.push(`${key}: lost [${lost.join(", ")}], added [${added.join(", ")}]`);
    }
  }
  return issues;
}

export function check(dir) {
  return inspect(load(dir));
}

function save(dir, { en, zh, sources, hashes }, batch) {
  const tree = {};
  const next = {};
  for (const [key, forms] of sources) {
    if (!Object.hasOwn(zh, key)) continue;
    const parts = key.split(".");
    const leaf = parts.pop();
    let parent = tree;
    for (const part of parts) parent = parent[part] ??= {};
    parent[leaf] = zh[key];
    next[key] = Object.hasOwn(batch, key) ? fingerprint(en, forms) : hashes[key];
  }
  for (const [file, data] of [["zh.json", tree], ["zh.made-from.json", next]]) {
    writeFileSync(join(dir, file), JSON.stringify(data, null, 2) + "\n");
  }
}

function main() {
  const { values } = parseArgs({ options: { dir: { type: "string", default: "src/locales" }, save: { type: "string" } } });
  const data = load(values.dir);
  const batch = values.save === undefined ? undefined : read(values.save);
  if (batch) Object.assign(data, { before: data.zh, zh: { ...data.zh, ...batch } });
  const issues = inspect(data, batch);
  const labels = {
    missing: batch ? "Empty text" : "Missing", outdated: "Outdated", leftover: batch ? "Unknown key" : "Left over",
    names: "Wrong name", placeholders: "Placeholders",
  };
  const totals = [];
  for (const [group, lines] of Object.entries(issues)) {
    if (lines.length) {
      console.log(labels[group] + "\n" + lines.join("\n"));
      process.exitCode = 1;
    }
    totals.push(`${lines.length} ${labels[group].toLowerCase()}`);
  }
  if (!process.exitCode) {
    if (batch) save(values.dir, data, batch);
    console.log(batch ? "Translations saved." : "All texts are translated.");
  }
  console.log(totals.join(", "));
}

if (resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main();
  } catch (error) {
    console.error(error.message.split("\n")[0]);
    process.exitCode = 1;
  }
}
