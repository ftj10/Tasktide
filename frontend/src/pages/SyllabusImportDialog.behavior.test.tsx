// INPUT: SyllabusImportDialog auto import path
// OUTPUT: clarification questions when ambiguity detection finds them
// EFFECT: Mocks API calls and verifies the clarify step renders
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import * as aiKey from "../app/aiKey";
import { buildQuestionsPrompt } from "../app/syllabusPrompt";
import i18n from "../i18n";
import * as clipboard from "../app/clipboard";
import { SyllabusImportDialog } from "./SyllabusImportDialog";
import { renderWithProviders } from "../../tests/test-utils";

vi.mock("../app/syllabusExtraction", () => ({
  extract: vi.fn().mockResolvedValue("extracted pdf text"),
}));

const noop = () => {};

function renderSyllabusImportDialog() {
  return renderWithProviders(
    <SyllabusImportDialog
      getTasks={() => []}
      open
      onClose={noop}
      onImportSuccess={noop}
      showToast={noop}
    />
  );
}

const key = "syllabus_wizard_draft:student";
const drafts = ["Quiz", "Essay", "Final"].map(title => ({
  title, type: "once", date: "2027-04-01", sourceType: "assignment", confidence: "high", sourceText: title + " due",
}));

async function click(name: string | RegExp) {
  fireEvent.click(await screen.findByRole("button", { name }));
}

async function openReview(reviewDrafts: object[] = drafts) {
  const dialog = renderSyllabusImportDialog();
  fireEvent.change(screen.getByLabelText(i18n.t("syllabus.pasteLabel")), { target: { value: "Course outline" } });
  await click("Next");
  await click(/Copy prompt to my AI/);
  await click("Next");
  await click(i18n.t("syllabus.promptNext"));
  fireEvent.change(await screen.findByLabelText(i18n.t("syllabus.pasteJsonLabel")), { target: { value: JSON.stringify(reviewDrafts) } });
  await click("Import Tasks");
  return dialog;
}

async function correctReview() {
  const dialog = await openReview();
  fireEvent.click((await screen.findAllByRole("button", { name: "Edit" }))[0]);
  fireEvent.change(await screen.findByDisplayValue("Quiz"), { target: { value: "Lab quiz" } });
  await click("Save");
  fireEvent.click((await screen.findAllByRole("button", { name: "Remove" }))[1]);
  return dialog;
}

describe("SyllabusImportDialog", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("en");
    localStorage.clear();
    vi.spyOn(aiKey, "loadAiKey").mockResolvedValue({ revision: "first", last4: "Q123", usable: true, savedAt: "2026-12-29" });
    localStorage.setItem("tasktide_username", "student");
    let now = 0;
    vi.spyOn(performance, "now").mockImplementation(() => now += 1000);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("resumes an edited first row, a removed second row and an unchanged third row", async () => {
    const dialog = await correctReview();
    dialog.unmount();
    renderSyllabusImportDialog();
    await click("Resume");
    expect(await screen.findByText("Lab quiz")).toBeVisible();
    expect(screen.getByText("Essay")).toHaveStyle({ textDecoration: "line-through" });
    expect(screen.getByText("Final")).toHaveStyle({ textDecoration: "none" });
    expect(screen.getByRole("button", { name: "Add 2 to Planner" })).toBeEnabled();
  });

  it("resumes a corrected weekly series and deadline, with the removal and new parent", async () => {
    const request = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(new Response());
    const dialog = await openReview([
      {
        title: "Weekly lab", type: "recurring", sourceType: "lab", confidence: "high", sourceText: "Lab every Monday",
        termStart: "2027-04-05", weekdays: [1], excludedDates: ["2027-04-12", "2027-04-19"],
      },
      drafts[1],
      drafts[2],
    ]);

    fireEvent.click((await screen.findAllByRole("button", { name: "Edit" }))[0]);
    await screen.findByDisplayValue("Weekly lab");
    fireEvent.change(screen.getByLabelText(i18n.t("common.startTimeOptional")), { target: { value: "09:30" } });
    await click(i18n.t("dialog.more"));
    fireEvent.change(screen.getByLabelText(i18n.t("common.locationOptional")), { target: { value: "Science Hall" } });
    fireEvent.change(screen.getByLabelText(i18n.t("notifications.notify")), { target: { value: "15" } });
    await click("Save");
    await click(i18n.t("dialog.entireSeries"));

    fireEvent.click((await screen.findAllByRole("button", { name: "Edit" }))[1]);
    fireEvent.change(await screen.findByDisplayValue("Essay"), { target: { value: "Research essay" } });
    await click(i18n.t("dialog.more"));
    fireEvent.change(screen.getByLabelText(i18n.t("plan.deadline")), { target: { value: "2027-04-08" } });
    await click("Save");

    fireEvent.click((await screen.findAllByRole("button", { name: "Remove" }))[2]);
    fireEvent.click(screen.getByRole("radio", { name: "A new one" }));
    fireEvent.change(screen.getByLabelText("Name of the new item"), { target: { value: "Biology" } });

    dialog.unmount();
    renderSyllabusImportDialog();
    await click("Resume");

    expect(await screen.findByText("Research essay")).toBeVisible();
    expect(screen.getByText("Final")).toHaveStyle({ textDecoration: "line-through" });
    expect(screen.getByRole("radio", { name: "A new one" })).toBeChecked();
    expect(screen.getByLabelText("Name of the new item")).toHaveValue("Biology");

    await click("Add 2 to Planner");
    await waitFor(() => expect(localStorage.getItem(key)).toBeNull());
    const { tasks } = JSON.parse(String(request.mock.calls[0][1]?.body));
    expect(tasks).toMatchObject([
      { title: "Biology" },
      {
        title: "Weekly lab", type: "RECURRING", location: "Science Hall", startTime: "09:30",
        notifyBefore: 15,
        recurrence: { frequency: "WEEKLY", weekdays: [1], until: null },
        occurrenceOverrides: { "2027-04-12": { deleted: true }, "2027-04-19": { deleted: true } },
      },
      { title: "Research essay", type: "ONCE", deadline: "2027-04-08", parentId: tasks[0].id },
    ]);
  });

  it("resumes the review saved after the Resume prompt opened", async () => {
    const dialog = await correctReview();
    dialog.unmount();
    renderSyllabusImportDialog();
    const resume = await screen.findByRole("button", { name: "Resume" });

    const saved = JSON.parse(localStorage.getItem(key)!);
    saved.review.items[0].task.title = "Updated lab quiz";
    localStorage.setItem(key, JSON.stringify(saved));

    fireEvent.click(resume);
    expect(await screen.findByText("Updated lab quiz")).toBeVisible();
    expect(screen.getByText("Essay")).toHaveStyle({ textDecoration: "line-through" });
  });

  it("shows an empty upload when the unfinished import disappears before Resume", async () => {
    const dialog = await correctReview();
    dialog.unmount();
    renderSyllabusImportDialog();
    const resume = await screen.findByRole("button", { name: "Resume" });

    localStorage.removeItem(key);

    fireEvent.click(resume);
    expect(await screen.findByLabelText(i18n.t("syllabus.pasteLabel"))).toHaveValue("");
    expect(screen.queryByRole("button", { name: "Resume" })).toBeNull();
  });

  it("resumes the chosen parent and retries the identical batch, then clears the account's review", async () => {
    const request = vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response(null, { status: 500 }))
      .mockResolvedValueOnce(new Response());
    const dialog = await correctReview();
    fireEvent.click(screen.getByRole("radio", { name: "A new one" }));
    fireEvent.change(screen.getByLabelText("Name of the new item"), { target: { value: "Biology" } });
    await click("Add 2 to Planner");
    await screen.findByText(i18n.t("syllabus.confirmError"));
    const first = JSON.parse(String(request.mock.calls[0][1]?.body));
    expect(first.tasks).toMatchObject([
      { title: "Biology" }, { title: "Lab quiz", parentId: first.tasks[0].id }, { title: "Final", parentId: first.tasks[0].id },
    ]);
    dialog.unmount();
    localStorage.setItem("tasktide_username", "other");
    const other = renderSyllabusImportDialog();
    expect(await screen.findByLabelText(i18n.t("syllabus.pasteLabel"))).toHaveValue("");
    expect(screen.queryByText("Resume")).toBeNull();
    other.unmount();
    localStorage.setItem("tasktide_username", "student");
    renderSyllabusImportDialog();
    await click("Resume");
    expect(await screen.findByLabelText("Name of the new item")).toHaveValue("Biology");
    await click("Add 2 to Planner");
    await waitFor(() => expect(localStorage.getItem(key)).toBeNull());
    expect(JSON.parse(String(request.mock.calls[1][1]?.body))).toEqual(first);
  });

  it("stores a restore without replacing the original drafts or restarting the 24 hours", async () => {
    const dialog = await openReview();
    const original = JSON.parse(localStorage.getItem(key)!);
    fireEvent.click(screen.getAllByRole("button", { name: "Remove" })[1]);
    await click("Restore");
    dialog.unmount();
    expect(JSON.parse(localStorage.getItem(key)!)).toMatchObject(original);
    renderSyllabusImportDialog();
    await click("Resume");
    expect(await screen.findByRole("button", { name: "Add 3 to Planner" })).toBeEnabled();
    expect(screen.queryByText("Restore")).toBeNull();
  });

  it.each(["old", "wrong length", "invalid review", "invalid row", "invalid parent", "numeric location", "numeric description"])("uses the original rows for a review with %s data", async kind => {
    const dialog = await correctReview();
    fireEvent.click(screen.getByRole("radio", { name: "A new one" }));
    dialog.unmount();
    const saved = JSON.parse(localStorage.getItem(key)!);
    if (kind === "old") delete saved.review;
    if (kind === "wrong length") saved.review.items.pop();
    if (kind === "invalid review") saved.review = false;
    if (kind === "invalid row") saved.review.items[0].task = null;
    if (kind === "invalid parent") saved.review.choice.title = {};
    if (kind === "numeric location") saved.review.items[0].task.location = 5;
    if (kind === "numeric description") saved.review.items[0].task.description = 5;
    localStorage.setItem(key, JSON.stringify(saved));
    renderSyllabusImportDialog();
    await click("Resume");
    expect(await screen.findByText("Quiz")).toBeVisible();
    expect(screen.getByRole("button", { name: "Add 3 to Planner" })).toBeEnabled();
    expect(screen.getByRole("radio", { name: "No" })).toBeChecked();
    fireEvent.click(screen.getAllByRole("button", { name: "Edit" })[0]);
    expect(await screen.findByDisplayValue("Quiz")).toBeVisible();
  });

  it("preserves the paid import and leaves a newer import alone", async () => {
    const paid = {
      wizardStep: "review", drafts, pasteText: "Outline", extractedText: "Outline", studyPreferences: "Read ahead",
      paid: true, leftOut: ["Lab"], savedAt: Date.now() - 1000,
    };
    localStorage.setItem(key, JSON.stringify(paid));
    renderSyllabusImportDialog();
    await click("Resume");
    fireEvent.click((await screen.findAllByRole("button", { name: "Remove" }))[0]);
    expect(JSON.parse(localStorage.getItem(key)!)).toMatchObject({ ...paid, review: expect.any(Object) });
    const newer = JSON.stringify({ ...paid, savedAt: Date.now(), drafts: drafts.slice(1) });
    localStorage.setItem(key, newer);
    await click("Restore");
    expect(localStorage.getItem(key)).toBe(newer);
  });

  it("keeps review changes in the open dialog when storage is full", async () => {
    await openReview();
    const original = localStorage.getItem(key);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new DOMException("Full", "QuotaExceededError"); });
    fireEvent.click(screen.getAllByRole("button", { name: "Remove" })[1]);
    expect(screen.getByRole("button", { name: "Add 2 to Planner" })).toBeEnabled();
    expect(localStorage.getItem(key)).toBe(original);
  });

  it("copies the original syllabus prompt when both class fields are blank", async () => {
    const copy = vi.spyOn(clipboard, "copyToClipboard").mockResolvedValue(undefined);
    renderSyllabusImportDialog();
    fireEvent.change(screen.getByLabelText(i18n.t("syllabus.pasteLabel")), { target: { value: "Section A and B" } });
    const next = async () => fireEvent.click(await screen.findByRole("button", { name: i18n.t("syllabus.next") }));
    await next();
    fireEvent.click(await screen.findByRole("button", { name: new RegExp(i18n.t("syllabus.methodManual")) }));
    expect(await screen.findByLabelText("Your section")).toHaveValue("");
    expect(screen.getByLabelText("Your lectures, labs and tutorials each week")).toHaveValue("");
    await next();
    const copyButton = await screen.findByTestId("copy-prompt-button");
    await act(async () => { fireEvent.click(copyButton); });
    expect(copy).toHaveBeenCalledExactlyOnceWith(`You are a course task extractor. Follow TWO steps:

STEP 1 — CLARIFY
Read the syllabus below. Identify up to 5 questions whose answers would help you extract tasks accurately (e.g. missing section IDs, ambiguous dates, unclear recurrence). Ask them now. If nothing is unclear, say "No clarifications needed — ready to extract."

STEP 2 — EXTRACT (after I answer, or if no clarifications needed)
Extract all academic tasks and return ONLY a valid JSON array. No surrounding code fences or preamble.

Each object must conform to this shape:
{"title":string,"sourceType":"final"|"midterm"|"assignment"|"quiz"|"project"|"prep"|"lecture"|"lab"|"tutorial"|"other"|"office_hour"|"reading","type":"once"|"recurring","confidence":"high"|"medium"|"low","sourceText":"verbatim excerpt","date":"YYYY-MM-DD" (once only),"termStart":"YYYY-MM-DD" (recurring only),"termEnd":"YYYY-MM-DD" (recurring only),"weekdays":[1-7] (recurring only),"excludedDates": ["YYYY-MM-DD"] (recurring only),"interval":integer,"startTime":"HH:MM","endTime":"HH:MM","location":string,"description":"short note of a few lines"}

Descriptions may use only - bullets (start a line with "- "), [label](https://example.org) links or bare URLs, and **bold** for key facts such as exam weight.

Rules: omit null/inapplicable fields; dates in YYYY-MM-DD; times in HH:MM 24h; confidence=high if explicit, medium if inferred, low if ambiguous.
Every recurring item needs weekdays (1=Monday through 7=Sunday). For daily items list all their days.
List the days without class (holidays, breaks) on which a recurring item would otherwise take place in its excludedDates.
Add prep items for exams and other important work unless the student preferences say otherwise.

Syllabus:
Section A and B`);
  });

  it.each(["en", "zh"])("keeps optional class details on Back and uses them in the prompt in %s", async lang => {
    await i18n.changeLanguage(lang);
    renderSyllabusImportDialog();
    const next = async () => fireEvent.click(await screen.findByRole("button", { name: i18n.t("syllabus.next") }));
    fireEvent.change(screen.getByLabelText(i18n.t("syllabus.pasteLabel")), { target: { value: "Section A and B" } });
    await next();
    fireEvent.click(await screen.findByRole("button", { name: new RegExp(i18n.t("syllabus.methodManual")) }));
    const section = lang === "en" ? "Your section" : "你的班号";
    const weekly = lang === "en" ? "Your lectures, labs and tutorials each week" : "你每周的讲课、实验课和辅导课";
    const field = await screen.findByLabelText(section);
    expect(field).toHaveAttribute("maxlength", "100");
    expect(screen.getByLabelText(weekly)).toHaveAttribute("maxlength", "1000");
    fireEvent.change(field, { target: { value: "L03" } });
    fireEvent.change(screen.getByLabelText(weekly), { target: { value: "Wednesday lab" } });
    await next();
    const prompt = await screen.findByText(/The student is in section L03/);
    expect(prompt).toHaveTextContent("Wednesday lab");
    expect(prompt).not.toHaveTextContent("missing section IDs");
    expect(prompt).toHaveTextContent("Do not ask");
    fireEvent.click(screen.getByRole("button", { name: i18n.t("syllabus.back") }));
    expect(await screen.findByLabelText(section)).toHaveValue("L03");
    expect(screen.getByLabelText(weekly)).toHaveValue("Wednesday lab");
  });

  it.each(["", "101"])("sends class details and preferences for ambiguity detection (%s)", async section => {
    const user = userEvent.setup();
    const request = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce({
      status: 200,
      json: async () => ({ text: JSON.stringify(["What is the midterm date?"]) }),
    } as Response);

    renderSyllabusImportDialog();
    await user.type(
      screen.getByLabelText(/paste syllabus text/i),
      "CSCI 101 syllabus"
    );
    await user.click(screen.getByRole("button", { name: /^next$/i }));
    await waitFor(() =>
      screen.getByRole("button", { name: /analyze with your claude key/i })
    );
    await user.click(
      screen.getByRole("button", { name: /analyze with your claude key/i })
    );
    await waitFor(() =>
      screen.getByRole("button", { name: /^next$/i })
    );
    if (section) await user.type(screen.getByLabelText("Your section"), section);
    fireEvent.change(screen.getAllByRole("textbox", { name: "" }).find(field => field.tagName === "TEXTAREA")!, { target: { value: "Private preference" } });
    await user.click(screen.getByRole("button", { name: /^next$/i }));
    await waitFor(() =>
      screen.getByRole("button", { name: /send to claude/i })
    );
    await user.click(screen.getByRole("button", { name: /send to claude/i }));

    expect(JSON.parse(String(request.mock.calls[0][1]?.body))).toEqual({
      revision: "first",
      prompt: buildQuestionsPrompt("CSCI 101 syllabus", section
        ? "The student is in section 101. Ignore lectures, labs and tutorials of other sections. Private preference"
        : "Private preference", !!section),
    });
    await waitFor(() =>
      expect(screen.getByText("What is the midterm date?")).toBeInTheDocument()
    );
  });
});
