export function hasMultipleSections(text: string) {
  const matches = text.match(/\b(?:section|sec\.?)\s+[A-Z]?\d{1,3}[A-Z]?|\b[A-Z]{1,3}\d{2}\b/gi) ?? [];
  return new Set(matches.map(match => match.toLowerCase().replace(/\s+/g, " ").trim())).size > 1;
}

function taskDetails(text: string, preferences?: string) {
  const prefSection = preferences?.trim()
    ? `\nStudent preferences:\n${preferences.trim()}\n`
    : "";
  return `Each object must conform to this shape:
{"title":string,"sourceType":"final"|"midterm"|"assignment"|"quiz"|"project"|"prep"|"lecture"|"lab"|"tutorial"|"other"|"office_hour"|"reading","type":"once"|"recurring","confidence":"high"|"medium"|"low","sourceText":"verbatim excerpt","date":"YYYY-MM-DD" (once only),"termStart":"YYYY-MM-DD" (recurring only),"termEnd":"YYYY-MM-DD" (recurring only),"weekdays":[1-7] (recurring only),"excludedDates": ["YYYY-MM-DD"] (recurring only),"interval":integer,"startTime":"HH:MM","endTime":"HH:MM","location":string,"description":"short note of a few lines"}

Descriptions may use only - bullets (start a line with "- "), [label](https://example.org) links or bare URLs, and **bold** for key facts such as exam weight.

Rules: omit null/inapplicable fields; dates in YYYY-MM-DD; times in HH:MM 24h; confidence=high if explicit, medium if inferred, low if ambiguous.
Every recurring item needs weekdays (1=Monday through 7=Sunday). For daily items list all their days.
List the days without class (holidays, breaks) on which a recurring item would otherwise take place in its excludedDates.
Add prep items for exams and other important work unless the student preferences say otherwise.
${prefSection}
Syllabus:
${text}`;
}

const extract = "Extract all academic tasks and return ONLY a valid JSON array. No surrounding code fences or preamble.";
const skipSection = " Do not ask about the section or about class times that the student preferences already give.";

export function buildQuestionsPrompt(text: string, prefs?: string, noSectionQuestion = false) {
  return `Before extracting tasks, return ONLY a JSON array of at most 5 short question strings in the language of the syllabus. Ask about unclear dates or recurrence. Return [] if nothing is unclear.${noSectionQuestion ? skipSection : ""}

Task format for reference:
${taskDetails(text, prefs)}`;
}

export function buildTasksPrompt(text: string, prefs?: string) {
  return `${extract}

${taskDetails(text, prefs)}`;
}

export function buildSyllabusPrompt(text: string, prefs?: string, noSectionQuestion = false) {
  return `You are a course task extractor. Follow TWO steps:

STEP 1 — CLARIFY
Read the syllabus below. Identify up to 5 questions whose answers would help you extract tasks accurately (e.g. ${noSectionQuestion ? "" : "missing section IDs, "}ambiguous dates, unclear recurrence). Ask them now.${noSectionQuestion ? skipSection : ""} If nothing is unclear, say "No clarifications needed — ready to extract."

STEP 2 — EXTRACT (after I answer, or if no clarifications needed)
${buildTasksPrompt(text, prefs)}`;
}
