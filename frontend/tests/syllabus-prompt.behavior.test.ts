import { describe, it, expect } from "vitest";
import { buildSyllabusPrompt, buildQuestionsPrompt, buildTasksPrompt, hasMultipleSections } from "../src/app/syllabusPrompt";

describe("buildSyllabusPrompt", () => {
  it("includes the input text verbatim in the returned prompt", () => {
    const input = "CS101: Final exam on December 15th at 2pm in Room 204.";
    const prompt = buildSyllabusPrompt(input);
    expect(prompt).toContain(input);
  });

  it("guides the student through clarify and extract steps", () => {
    const input = "CS101: Midterm date TBA.";
    const prefs = "remind me 3 days before each exam";
    const prompt = buildSyllabusPrompt(input, prefs);
    expect(prompt).toContain("STEP 1");
    expect(prompt).toContain("STEP 2");
    expect(prompt).toContain(input);
    expect(prompt).toContain(prefs);
  });

  it("mentions all 12 sourceType values", () => {
    const prompt = buildSyllabusPrompt("test");
    const sourceTypes = [
      "final",
      "midterm",
      "assignment",
      "quiz",
      "project",
      "prep",
      "lecture",
      "lab",
      "tutorial",
      "other",
      "office_hour",
      "reading",
    ];
    for (const type of sourceTypes) {
      expect(prompt).toContain(type);
    }
  });

  it('mentions the YYYY-MM-DD date format', () => {
    const prompt = buildSyllabusPrompt("test");
    expect(prompt).toContain("YYYY-MM-DD");
  });

  it("mentions all 3 confidence levels", () => {
    const prompt = buildSyllabusPrompt("test");
    expect(prompt).toContain("high");
    expect(prompt).toContain("medium");
    expect(prompt).toContain("low");
  });

  it("offers bullets, links and bold in short Notes", () => {
    const prompt = buildSyllabusPrompt("test");
    for (const example of ["- ", "[label](https://", "bare URLs", "**bold**"]) expect(prompt).toContain(example);
  });

  it("documents weekday range for recurring tasks", () => {
    const prompt = buildSyllabusPrompt("test");
    expect(prompt).toContain('"weekdays":[1-7]');
    expect(prompt).toMatch(/recurring only/i);
  });

  it("returns a non-empty prompt string when given an empty input", () => {
    const prompt = buildSyllabusPrompt("");
    expect(typeof prompt).toBe("string");
    expect(prompt.length).toBeGreaterThan(0);
  });

  describe("with preferences", () => {
    it("includes the preferences text verbatim when provided", () => {
      const prefs = "remind me 3 days before each exam";
      const prompt = buildSyllabusPrompt("syllabus text", prefs);
      expect(prompt).toContain(prefs);
    });

    it("does not include a preferences section when preferences is empty string", () => {
      const prompt = buildSyllabusPrompt("syllabus text", "");
      expect(prompt).not.toContain("User preferences");
    });

    it("does not include a preferences section when preferences is whitespace only", () => {
      const prompt = buildSyllabusPrompt("syllabus text", "   ");
      expect(prompt).not.toContain("User preferences");
    });

    it("preferences appear before the syllabus text in the prompt", () => {
      const prefs = "focus on exam prep tasks";
      const prompt = buildSyllabusPrompt("CSCI 101 syllabus", prefs);
      const prefsIdx = prompt.indexOf(prefs);
      const syllabusIdx = prompt.indexOf("CSCI 101 syllabus");
      expect(prefsIdx).toBeGreaterThan(-1);
      expect(syllabusIdx).toBeGreaterThan(prefsIdx);
    });
  });
});

it("shares the rules while asking separately for questions and tasks", () => {
  const text = "Sec. 101 and Section 102";
  expect(hasMultipleSections(text)).toBe(true);
  expect(hasMultipleSections("L01 l01")).toBe(false);
  expect(hasMultipleSections("L01 L02")).toBe(true);
  const questions = buildQuestionsPrompt(text, "No labs", true);
  const tasks = buildTasksPrompt(text, "No labs");
  for (const prompt of [questions, tasks, buildSyllabusPrompt(text, "No labs")]) {
    for (const part of [text, "No labs", "excludedDates", "holidays", "daily", "prep items"]) expect(prompt).toContain(part);
  }
  expect(questions).toMatch(/JSON array of at most 5 short question strings/);
  expect(questions).toContain("language of the syllabus");
  expect(questions).toContain("[]");
  expect(questions).toContain("Do not ask about the section or about class times that the student preferences already give.");
  expect(tasks).toContain("ONLY a valid JSON array");
  expect(tasks).not.toContain("STEP 1");
});
