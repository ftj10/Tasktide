// INPUT: validatePastedJson (pure function) + the stored unfinished import
// OUTPUT: behavior coverage for JSON validation, 24h TTL, save/restore, and clear-on-confirm/cancel
// EFFECT: exercises pure functions and localStorage directly — no DOM rendering needed
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { readArray, validatePastedJson } from "../src/app/syllabusJson";
import { clearUnfinished, loadUnfinished, onUnfinishedSaved, saveUnfinished, whileSaving, type UnfinishedImport } from "../src/app/syllabusUnfinished";

describe("validatePastedJson", () => {
  it("returns errors for invalid JSON syntax", () => {
    const { error, drafts, leftOut } = validatePastedJson("{not valid json[[[");
    expect(leftOut).toEqual([]);
    expect(error).toBe(true);
    expect(drafts).toHaveLength(0);
  });

  it("returns errors when top-level is not an array", () => {
    const { error, drafts, leftOut } = validatePastedJson('{"title": "Midterm"}');
    expect(error).toBe(true);
    expect(drafts).toHaveLength(0);
    expect(leftOut).toEqual([]);
  });

  it("names unreadable items for items missing required fields", () => {
    const { error, drafts, leftOut } = validatePastedJson(
      JSON.stringify([{ title: "Midterm" }])
    );
    expect(error).toBe(true);
    expect(drafts).toHaveLength(0);
    expect(leftOut).toEqual(["Midterm"]);
  });

  it("names individual invalid items without losing valid ones", () => {
    const valid = {
      title: "Final",
      sourceType: "final",
      type: "once",
      confidence: "high",
      sourceText: "Final Dec 15",
    };
    const invalid = { title: "Bad" };
    const { error, drafts, leftOut } = validatePastedJson(
      JSON.stringify([valid, invalid])
    );
    expect(drafts).toHaveLength(1);
    expect(drafts[0].title).toBe("Final");
    expect(error).toBe(false);
    expect(leftOut).toEqual(["Bad"]);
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
    const { error, drafts, leftOut } = validatePastedJson(JSON.stringify(items));
    expect(error).toBe(false);
    expect(leftOut).toEqual([]);
    expect(drafts).toHaveLength(2);
    expect(drafts[0].title).toBe("Midterm");
  });

  it("returns no error for an empty array", () => {
    const { error, drafts, leftOut } = validatePastedJson("[]");
    expect(drafts).toHaveLength(0);
    expect(error).toBe(false);
    expect(leftOut).toEqual([]);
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

  it.each([{ pasteText: {} }, { extractedText: [] }, { studyPreferences: 1 }, { drafts: [null] }])(
    "does not offer an unreadable import with %j", fields => {
      localStorage.setItem("syllabus_wizard_draft:student", JSON.stringify({ ...unfinished(), ...fields }));
      expect(loadUnfinished("student")).toBeNull();
    }
  );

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

it("reads the list after brackets and fences, ignoring null fields and reporting missing titles", () => {
  const item = { title: "A ] [", type: "once", sourceType: "quiz", confidence: "high", sourceText: "Quiz" };
  const raw = JSON.stringify([{ ...item, date: null }, null, { title: null }, { ...item, type: "recurring", weekdays: [] }]);
  expect(validatePastedJson("See [1] [note] [\n```json\n" + raw + "\n``` done")).toEqual({
    drafts: [item], leftOut: ["Item 2", "Item 3", item.title], error: false,
  });
});

it("ignores quoted bracket labels before a task list and citations after it", () => {
  const task = { title: "Class", type: "once", sourceType: "lecture", confidence: "high", sourceText: "Class" };
  expect(validatePastedJson('Labels ["class"]\n' + JSON.stringify([task]) + ' [1]').drafts).toEqual([task]);
});

it("rejects a JSON object even when it contains a nested list", () => {
  expect(validatePastedJson('{"questions":[]}').error).toBe(true);
});

it("recognizes an empty list after a numbered reference", () => {
  expect(validatePastedJson("See [1].\n```json\n[]\n```")).toEqual({ drafts: [], leftOut: [], error: false });
});

it("normalizes days without class and names the item with an unreadable date", () => {
  const task = { title: "Class", type: "recurring", weekdays: [1], sourceType: "lecture", confidence: "high", sourceText: "Class" };
  expect(validatePastedJson(JSON.stringify([
    { ...task, excludedDates: ["Oct. 12, 2026", "2026-10-5", "2026-10-13T00:00:00Z", "2026-10-14 (Thanksgiving)"] },
    { ...task, title: "Lab", excludedDates: ["TBA"] },
    { ...task, title: "Range", excludedDates: ["2026-10-12 to 2026-10-16"] },
    { ...task, title: "Break", excludedDates: ["Oct 12, 2026 - Oct 16"] },
  ]))).toEqual({
    drafts: [{ ...task, excludedDates: ["2026-10-12", "2026-10-05", "2026-10-13", "2026-10-14"] }], leftOut: ["Lab", "Range", "Break"], error: false,
  });
});

it.each(["I left excludedDates as [] for the lab.", 'Skipped: ["lecture"]'])("keeps the last task list before %s", suffix => {
  const task = { title: "Class", type: "once", sourceType: "lecture", confidence: "high", sourceText: "Class" };
  expect(validatePastedJson('[{}] ' + JSON.stringify([task]) + " " + suffix).drafts).toEqual([task]);
});

it.each([",}]", "", ",}] I left excludedDates as [] for the lab."])("rejects a broken task list ending in excludedDates[]%s", ending => {
  expect(validatePastedJson('[{"title":"Class","weekdays":[1],"excludedDates":[]' + ending).error).toBe(true);
});

it("uses the last question list, including an explicit empty list", () => {
  expect(readArray('["First?"] ["Last?"] [{}]')).toEqual(["Last?"]);
  expect(readArray('["First?"] [] [1]')).toEqual([]);
});
