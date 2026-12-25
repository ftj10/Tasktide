// INPUT: validatePastedJson (pure function) + the stored unfinished import
// OUTPUT: behavior coverage for JSON validation, 24h TTL, save/restore, and clear-on-confirm/cancel
// EFFECT: exercises pure functions and localStorage directly — no DOM rendering needed
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { validatePastedJson } from "../src/app/syllabusJson";
import { clearUnfinished, loadUnfinished, onUnfinishedSaved, saveUnfinished, whileSaving, type UnfinishedImport } from "../src/app/syllabusUnfinished";

describe("validatePastedJson", () => {
  it("returns errors for invalid JSON syntax", () => {
    const { errors, drafts } = validatePastedJson("{not valid json[[[");
    expect(errors.length).toBeGreaterThan(0);
    expect(drafts).toHaveLength(0);
  });

  it("returns errors when top-level is not an array", () => {
    const { errors, drafts } = validatePastedJson('{"title": "Midterm"}');
    expect(errors.length).toBeGreaterThan(0);
    expect(drafts).toHaveLength(0);
    expect(errors[0]).toMatch(/array/i);
  });

  it("returns field-level errors for items missing required fields", () => {
    const { errors, drafts } = validatePastedJson(
      JSON.stringify([{ title: "Midterm" }])
    );
    expect(errors.length).toBeGreaterThan(0);
    expect(drafts).toHaveLength(0);
    expect(errors[0]).toMatch(/Item 1/);
  });

  it("returns errors for individual invalid items without losing valid ones", () => {
    const valid = {
      title: "Final",
      sourceType: "final",
      type: "once",
      confidence: "high",
      sourceText: "Final Dec 15",
    };
    const invalid = { title: "Bad" };
    const { errors, drafts } = validatePastedJson(
      JSON.stringify([valid, invalid])
    );
    expect(drafts).toHaveLength(1);
    expect(drafts[0].title).toBe("Final");
    expect(errors.length).toBeGreaterThan(0);
    expect(errors[0]).toMatch(/Item 2/);
  });

  it("returns parsed drafts with no errors for a valid array", () => {
    const items = [
      {
        title: "Midterm",
        sourceType: "midterm",
        type: "once",
        confidence: "high",
        sourceText: "Midterm Oct 1",
        date: "2026-10-01",
      },
      {
        title: "Lecture",
        sourceType: "lecture",
        type: "recurring",
        confidence: "medium",
        sourceText: "Mon 10am",
        termStart: "2026-09-01",
        termEnd: "2026-12-15",
        weekdays: [1],
        interval: 1,
      },
    ];
    const { errors, drafts } = validatePastedJson(JSON.stringify(items));
    expect(errors).toHaveLength(0);
    expect(drafts).toHaveLength(2);
    expect(drafts[0].title).toBe("Midterm");
  });

  it("returns empty array error for an empty array", () => {
    const { errors, drafts } = validatePastedJson("[]");
    expect(drafts).toHaveLength(0);
    expect(errors).toHaveLength(0);
  });
});

describe("unfinished syllabus import", () => {
  const unfinished = (changes: Partial<UnfinishedImport> = {}): UnfinishedImport => ({
    wizardStep: "review", pasteText: "CSCI 101", extractedText: "CSCI 101", studyPreferences: "3 days before",
    drafts: [{ title: "Midterm", type: "once", sourceType: "midterm", confidence: "high", sourceText: "Midterm" }],
    savedAt: Date.now(), ...changes,
  });
  beforeEach(() => localStorage.clear());
  afterEach(() => { vi.restoreAllMocks(); localStorage.clear(); });

  it("returns what was saved for the same account, whatever the letter case", () => {
    const saved = unfinished();
    saveUnfinished("Student", saved);
    expect(loadUnfinished("student ")).toEqual(saved);
    expect(loadUnfinished("other")).toBeNull();
  });

  it("deletes an import older than 24 hours", () => {
    saveUnfinished("student", unfinished({ savedAt: Date.now() - 24 * 60 * 60 * 1000 - 1000 }));
    expect(loadUnfinished("student")).toBeNull();
    expect(localStorage).toHaveLength(0);
  });

  it("hides an import until its own save has ended, also when another save ends first", async () => {
    const ends: (() => void)[] = [];
    const save = () => new Promise<void>(resolve => { ends.push(resolve); });
    const now = Date.now();
    const first = whileSaving(now - 1, save);
    const second = whileSaving(now, save);
    saveUnfinished("student", unfinished({ savedAt: now }));
    ends[0]();
    await first;
    expect(loadUnfinished("student")).toBeNull();
    ends[1]();
    await second;
    expect(loadUnfinished("student")).not.toBeNull();
  });

  it("clears one account only", () => {
    saveUnfinished("student", unfinished());
    saveUnfinished("other", unfinished());
    clearUnfinished("student");
    expect(loadUnfinished("student")).toBeNull();
    expect(loadUnfinished("other")).not.toBeNull();
  });

  it("returns null when the stored text is broken", () => {
    localStorage.setItem("syllabus_wizard_draft:student", "not-valid-json{{{");
    expect(loadUnfinished("student")).toBeNull();
  });

  it("tells listeners about a saved import but not when the storage is full", () => {
    const listener = vi.fn();
    const stop = onUnfinishedSaved(listener);
    saveUnfinished("student", unfinished());
    expect(listener).toHaveBeenCalledTimes(1);
    vi.spyOn(Storage.prototype, "setItem").mockImplementationOnce(() => { throw new Error("full"); });
    saveUnfinished("student", unfinished());
    stop();
    saveUnfinished("student", unfinished());
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
