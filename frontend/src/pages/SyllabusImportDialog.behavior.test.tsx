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

describe("SyllabusImportDialog ambiguity clarification", () => {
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
