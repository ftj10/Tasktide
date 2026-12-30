import i18n from "../i18n";
import { jsonEnd } from "./jsonEnd";
import { SyllabusTaskDraftSchema, type SyllabusTaskDraft } from "./syllabusSchema";

export function readArray(text: string, kind: "questions" | "tasks" = "questions"): unknown[] | undefined {
  let found: unknown[] | undefined;
  let brokenUntil = 0;
  const openings = /[[{]/g;
  for (let starts = 0; starts < 1000; starts++) {
    const match = openings.exec(text);
    if (!match) break;
    const end = jsonEnd(text, match.index);
    if (end < 0) {
      if (/^(?:\[\s*)?\{/.test(text.slice(match.index))) brokenUntil = text.length;
      continue;
    }
    try {
      const value: unknown = JSON.parse(text.slice(match.index, end));
      openings.lastIndex = end;
      if (!Array.isArray(value)) continue;
      if (!value.length) {
        if (match.index >= brokenUntil && (kind === "questions" || !found)) found = value;
      } else if (kind === "questions"
        ? value.every(item => typeof item === "string")
        : value.some(item => item !== null && typeof item === "object" && !Array.isArray(item))) {
        found = value;
      }
    } catch {
      brokenUntil = Math.max(brokenUntil, /^\[\s*\{/.test(text.slice(match.index)) ? text.length : end);
    }
  }
  return found;
}

export function validatePastedJson(raw: string) {
  const parsed = readArray(raw, "tasks");
  const drafts: SyllabusTaskDraft[] = [];
  const leftOut: string[] = [];
  parsed?.forEach((item, index) => {
    const fields = item && typeof item === "object" && !Array.isArray(item)
      ? Object.fromEntries(Object.entries(item).filter(([, value]) => value !== null))
      : {};
    const result = SyllabusTaskDraftSchema.safeParse(fields);
    if (result.success) drafts.push(result.data);
    else leftOut.push((typeof fields.title === "string" && fields.title.trim()) || i18n.t("syllabus.item", { number: index + 1 }));
  });
  return { drafts, leftOut, error: !parsed || (!!parsed.length && !drafts.length) };
}
