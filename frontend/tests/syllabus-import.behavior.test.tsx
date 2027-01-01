import type { Task } from "../src/types";
// INPUT: SyllabusImportDialog rendered in test providers
// OUTPUT: behavior coverage for the full wizard — upload → method select → manual/auto paths → review
// EFFECT: mocks fetch and extract to simulate API responses; mocks clipboard API
import { useState } from "react";
import { newOneTimeTask } from "../src/app/tasks";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import * as aiKey from "../src/app/aiKey";
import { buildTasksPrompt } from "../src/app/syllabusPrompt";
import i18n from "../src/i18n";
import { SyllabusImportDialog } from "../src/pages/SyllabusImportDialog";
import { readQuestion, renderWithProviders } from "./test-utils";

vi.mock("../src/app/syllabusExtraction", () => ({
  extract: vi.fn().mockResolvedValue("extracted pdf text"),
}));

const reply = (items: unknown) => Response.json({ text: JSON.stringify(items) });
const noop = () => {};

function renderSyllabusImportDialog(tasks: Task[] = []) {
  return renderWithProviders(
    <SyllabusImportDialog
      getTasks={() => tasks}
      open
      onClose={noop}
      onImportSuccess={noop}
      showToast={noop}
    />
  );
}

function Wizard() {
  const [open, setOpen] = useState(true);
  return <><button onClick={() => setOpen(true)}>Open syllabus</button>
    <SyllabusImportDialog getTasks={() => []} open={open} onClose={() => setOpen(false)}
      onImportSuccess={noop} showToast={noop} /></>;
}

async function goToConsent(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("button", { name: /^next$/i }));
  await waitFor(() =>
    screen.getByRole("button", { name: /analyze with your claude key/i })
  );
  await user.click(screen.getByRole("button", { name: /analyze with your claude key/i }));
  await waitFor(() =>
    screen.getByRole("button", { name: /^next$/i })
  );
  await user.click(screen.getByRole("button", { name: /^next$/i }));
  await waitFor(() =>
    screen.getByRole("button", { name: /send to claude/i })
  );
}

async function analyzeWithConsent(user: ReturnType<typeof userEvent.setup>) {
  await goToConsent(user);
  await user.click(screen.getByRole("button", { name: /send to claude/i }));
}

describe("SyllabusImportDialog behavior", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("en");
    localStorage.clear();
    vi.spyOn(aiKey, "loadAiKey").mockResolvedValue({ revision: "first", last4: "Q123", usable: true, savedAt: "2026-12-29" });
    localStorage.setItem("tasktide_username", "student");
    let now = 0;
    vi.spyOn(performance, "now").mockImplementation(() => now += 1000);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("renders step 1 heading when open", () => {
    renderSyllabusImportDialog();
    expect(
      screen.getByRole("heading", { name: /upload or paste/i })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /upload pdf, csv, or docx/i })
    ).toBeInTheDocument();
  });

  it("keeps Next button disabled while textarea is empty", () => {
    renderSyllabusImportDialog();
    expect(screen.getByRole("button", { name: /^next$/i })).toBeDisabled();
  });

  it("shows method select screen after clicking Next with text", async () => {
    const user = userEvent.setup();
    renderSyllabusImportDialog();
    await user.type(
      screen.getByLabelText(/paste syllabus text/i),
      "CSCI 101 syllabus"
    );
    await user.click(screen.getByRole("button", { name: /^next$/i }));
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: /analyze with your claude key/i })
      ).toBeInTheDocument()
    );
    expect(
      screen.getByRole("button", { name: /copy prompt to my ai/i })
    ).toBeInTheDocument();
  });

  it("shows consent gate with extracted text after choosing Analyze with your Claude key", async () => {
    const user = userEvent.setup();
    renderSyllabusImportDialog();
    await user.type(
      screen.getByLabelText(/paste syllabus text/i),
      "CSCI 101 syllabus"
    );
    await goToConsent(user);
    expect(screen.getAllByText(/CSCI 101 syllabus/)).toHaveLength(2);
    expect(
      screen.getByRole("button", { name: /send to claude/i })
    ).toBeInTheDocument();
  });

  it("cancelling consent gate (Back) returns to preferences", async () => {
    const user = userEvent.setup();
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    renderSyllabusImportDialog();
    await user.type(
      screen.getByLabelText(/paste syllabus text/i),
      "CSCI 101 syllabus"
    );
    await goToConsent(user);
    await user.click(screen.getByRole("button", { name: /^back$/i }));
    expect(
      screen.getByText(/add a 'study' task how many days before each exam or final/i)
    ).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("moves to review and shows draft count after successful auto analysis", async () => {
    const user = userEvent.setup();
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(reply([]))
      .mockResolvedValueOnce(reply([
          {
            title: "Midterm",
            sourceType: "midterm",
            type: "once",
            confidence: "high",
            sourceText: "Midterm Oct 1",
          },
          {
            title: "Lecture",
            sourceType: "lecture",
            type: "recurring", weekdays: [1],
            confidence: "medium",
            sourceText: "Mon 10am",
          },
        ]));

    renderSyllabusImportDialog();
    await user.type(
      screen.getByLabelText(/paste syllabus text/i),
      "CSCI 101 syllabus"
    );
    await analyzeWithConsent(user);

    await waitFor(() =>
      expect(screen.getByText(/2 tasks/i)).toBeInTheDocument()
    );
    expect(screen.getByText("Priority: Urgent")).toBeVisible();
    expect(screen.getByText("Priority: Low")).toBeVisible();
    expect(
      screen.getByRole("heading", { name: /tasks found/i })
    ).toBeInTheDocument();
    expect(fetchSpy).toHaveBeenCalledWith(
      "/api/ai/ask",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({
          revision: "first",
          prompt: buildTasksPrompt("CSCI 101 syllabus"),
        }),
      })
    );
  });

  it("posts a reviewed syllabus import to the configured API with credentials", async () => {
    const user = userEvent.setup();
    const answers = [[], [{ title: "Exam", type: "once", sourceType: "final", confidence: "high", sourceText: "Exam" }]];
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async () => reply(answers.shift()));
    renderSyllabusImportDialog();
    await user.type(screen.getByLabelText(/paste syllabus text/i), "Exam");
    await analyzeWithConsent(user);
    const add = await screen.findByRole("button", { name: "Add 1 to Planner" });
    vi.stubEnv("VITE_API_URL", "https://api.example.test");
    await user.click(add);
    expect(fetchSpy).toHaveBeenCalledWith("https://api.example.test/tasks/batch", expect.objectContaining({
      method: "POST",
      credentials: "include",
    }));
  });

  it("retries the same syllabus batch and explicitly clears links when the answer changes to No", async () => {
    const user = userEvent.setup();
    const answers = [[], [{ title: "Exam", type: "once", sourceType: "final", confidence: "high", sourceText: "Exam" }]];
    const batches: Task[][] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
      if (url !== "/api/tasks/batch") return reply(answers.shift());
      batches.push(JSON.parse(String(init?.body)).tasks);
      return Response.json({}, { status: batches.length < 3 ? 500 : 201 });
    });
    renderSyllabusImportDialog();
    await user.type(screen.getByLabelText(/paste syllabus text/i), "Exam");
    await analyzeWithConsent(user);
    const draft = localStorage.getItem("syllabus_wizard_draft:student");
    expect(draft).toBeTruthy();
    await user.click(await screen.findByRole("radio", { name: "A new one" }));
    const add = screen.getByRole("button", { name: "Add 1 to Planner" });
    expect(add).toBeDisabled();
    await user.type(screen.getByLabelText("Name of the new item"), "Course");
    expect(JSON.parse(localStorage.getItem("syllabus_wizard_draft:student")!)).toMatchObject({
      ...JSON.parse(draft!), review: { choice: { kind: "new", title: "Course" } },
    });
    await user.click(add);
    await screen.findByRole("alert");
    await user.click(add);
    expect(batches[1]).toEqual(batches[0]);
    const [parent, exam] = batches[0];
    expect(parent).toMatchObject({ title: "Course", syllabusImportBatchId: expect.any(String) });
    expect(exam).toMatchObject({ parentId: parent.id, syllabusImportBatchId: parent.syllabusImportBatchId });
    await user.click(screen.getByRole("radio", { name: "No" }));
    await user.click(add);
    expect(batches[2]).toEqual([{ ...exam, parentId: null }]);
  });

  it("keeps the parent and batch when a failed review is generated again", async () => {
    const user = userEvent.setup();
    const batches: Task[][] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
      if (url === "/api/tasks/batch") {
        batches.push(JSON.parse(String(init?.body)).tasks);
        return Response.json({}, { status: batches.length === 1 ? 500 : 201 });
      }
      return reply(JSON.parse(String(init?.body)).prompt === buildTasksPrompt("Exam")
        ? [{ title: "Exam", type: "once", sourceType: "final", confidence: "high", sourceText: "Exam" }]
        : []);
    });
    const dialog = renderSyllabusImportDialog();
    await user.type(screen.getByLabelText(/paste syllabus text/i), "Exam");
    await analyzeWithConsent(user);
    await user.click(await screen.findByRole("radio", { name: "A new one" }));
    await user.type(screen.getByLabelText("Name of the new item"), "Course");
    await user.click(screen.getByRole("button", { name: "Add 1 to Planner" }));
    await screen.findByRole("alert");
    await user.click(screen.getByRole("button", { name: "Back" }));
    await user.click(screen.getByRole("button", { name: "Ask again" }));
    expect(await screen.findByRole("radio", { name: "A new one" })).toBeChecked();
    expect(screen.getByLabelText("Name of the new item")).toHaveValue("Course");
    dialog.unmount();
    renderSyllabusImportDialog();
    await user.click(await screen.findByRole("button", { name: "Resume" }));
    expect(await screen.findByLabelText("Name of the new item")).toHaveValue("Course");
    await user.click(screen.getByRole("button", { name: "Add 1 to Planner" }));
    expect(batches[1][0]).toEqual(batches[0][0]);
    expect(batches[1][1]).toMatchObject({ syllabusImportBatchId: batches[0][1].syllabusImportBatchId, parentId: batches[0][0].id });
  });

  it.each([
    ["ambiguity", "questions"], ["ambiguity", "empty"], ["ambiguity", "failure"],
    ["consent drafts", "success"], ["consent drafts", "failure"],
    ["clarified drafts", "success"], ["clarified drafts", "failure"],
  ])("ignores the late %s %s after closing a regenerated review", async (stage, outcome) => {
    const user = userEvent.setup();
    const draft = { title: "Old exam", type: "once", sourceType: "final", confidence: "high", sourceText: "Exam" };
    const fetch = vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(reply([]))
      .mockResolvedValueOnce(reply([draft]));
    renderWithProviders(<Wizard />);
    await user.type(screen.getByLabelText(/paste syllabus text/i), "Old syllabus");
    await analyzeWithConsent(user);
    await user.click(screen.getByRole("button", { name: "Back" }));
    await user.click(screen.getByRole("button", { name: "Back" }));
    fireEvent.change(screen.getByLabelText("Your section"), { target: { value: "102" } });
    await user.click(screen.getByRole("button", { name: "Next" }));
    if (stage !== "ambiguity") {
      fetch.mockResolvedValueOnce(reply(stage === "clarified drafts" ? ["Which day?"] : []));
    }
    let finish!: (value: Response) => void;
    let fail!: () => void;
    fetch.mockImplementationOnce(() => new Promise<Response>((resolve, reject) => {
      finish = resolve;
      fail = () => reject(new Error("Failed analysis"));
    }));
    await user.click(screen.getByRole("button", { name: /send to claude/i }));
    if (stage === "clarified drafts") await user.click(screen.getByRole("button", { name: "Analyze" }));
    expect(screen.getByRole("status")).toHaveTextContent("Claude is working on it…");
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    await user.click(await screen.findByRole("button", { name: "Open syllabus" }));
    await user.click(await screen.findByRole("button", { name: "Start Fresh" }));
    const requests = fetch.mock.calls.length;
    fetch.mockResolvedValue(reply([]));
    await act(async () => {
      if (outcome === "failure") fail();
      else finish(reply(stage === "ambiguity" ? (outcome === "questions" ? ["Old question"] : []) : [draft]));
    });
    expect(fetch).toHaveBeenCalledTimes(requests);
    expect(screen.getByLabelText(/paste syllabus text/i)).toHaveValue("");
    expect(localStorage.getItem("syllabus_wizard_draft:student")).toBeNull();
    await user.type(screen.getByLabelText(/paste syllabus text/i), "New syllabus");
    await goToConsent(user);
    expect(screen.queryByText(i18n.t("textChanges.askError.no_answer"))).toBeNull();
  });

  it("keeps the next analysis loading when the previous analysis ends first", async () => {
    const user = userEvent.setup();
    let finishOld!: (value: Response) => void;
    let finishNew!: (value: Response) => void;
    const fetch = vi.spyOn(globalThis, "fetch")
      .mockImplementationOnce(() => new Promise(resolve => { finishOld = resolve; }))
      .mockImplementationOnce(() => new Promise(resolve => { finishNew = resolve; }))
      .mockResolvedValueOnce(reply([]));
    renderWithProviders(<Wizard />);
    await user.type(screen.getByLabelText(/paste syllabus text/i), "Old syllabus");
    await analyzeWithConsent(user);
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    await user.click(await screen.findByRole("button", { name: "Open syllabus" }));
    await user.type(screen.getByLabelText(/paste syllabus text/i), "New syllabus");
    await analyzeWithConsent(user);
    await act(async () => finishOld(reply([])));
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("status")).toHaveTextContent("Claude is working on it…");
    await act(async () => finishNew(reply([])));
    expect(await screen.findByRole("heading", { name: /tasks found/i })).toBeVisible();
  });

  it("keeps a lecture off the to-tick list when its draft is edited for this day only", async () => {
    const user = userEvent.setup();
    const answers = [[], [{ title: "Lecture", sourceType: "lecture", type: "recurring", weekdays: [1], confidence: "medium", sourceText: "Mon 10am" }], {}];
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async () => reply(answers.shift()));
    renderSyllabusImportDialog();
    await user.type(screen.getByLabelText(/paste syllabus text/i), "CSCI 101 syllabus");
    await analyzeWithConsent(user);
    await user.click(await screen.findByRole("button", { name: "Edit" }));
    fireEvent.change(await screen.findByLabelText("Task name"), { target: { value: "Lecture A" } });
    await user.click(screen.getByRole("button", { name: "Save" }));
    await screen.findByRole("button", { name: "This day only" });
    await readQuestion();
    await user.click(await screen.findByRole("button", { name: "This day only" }));
    vi.stubEnv("VITE_API_URL", undefined);
    await user.click(await screen.findByRole("button", { name: "Add 1 to Planner" }));
    await waitFor(() => expect(fetchSpy).toHaveBeenCalledWith("/api/tasks/batch", expect.objectContaining({
      method: "POST",
      credentials: "include",
    })));
    const body = fetchSpy.mock.calls.find(call => call[0] === "/api/tasks/batch")![1]!.body;
    expect(JSON.parse(String(body)).tasks[0]).toMatchObject({ title: "Lecture A", trackCompletion: false, timeZone: null, timeMode: null });
  });

  it.each(["Save", "Cancel"])("keeps the closing editor on top of the review for the second click of a double click on %s", async name => {
    const user = userEvent.setup();
    const answers = [[], ["Quiz", "Essay"].map(title => ({ title, sourceType: "quiz", type: "once", date: "2026-10-05", confidence: "high", sourceText: title }))];
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => reply(answers.shift()));
    renderSyllabusImportDialog();
    await user.type(screen.getByLabelText(/paste syllabus text/i), "CSCI 101 syllabus");
    await analyzeWithConsent(user);
    for (const [index, title] of ["Quiz", "Essay"].entries()) {
      fireEvent.click((await screen.findAllByRole("button", { name: "Edit" }))[index]);
      expect(await screen.findByLabelText("Task name")).toHaveValue(title);
      const button = within(screen.getByRole("dialog", { name: "Edit task" })).getByRole("button", { name });
      fireEvent.click(button);
      expect(button).toBeInTheDocument();
      fireEvent.click(button);
      expect(await screen.findByRole("button", { name: "Add 2 to Planner" })).toBeVisible();
      await waitFor(() => expect(button).not.toBeInTheDocument());
    }
  });

  it("shows error message when auto API call fails", async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(reply([]))
      .mockResolvedValueOnce({
        ok: false,
        status: 500,
      } as Response);

    renderSyllabusImportDialog();
    await user.type(
      screen.getByLabelText(/paste syllabus text/i),
      "some syllabus text"
    );
    await analyzeWithConsent(user);

    await waitFor(() =>
      expect(screen.getByText(/no answer/i)).toBeInTheDocument()
    );
    expect(
      screen.getByRole("heading", { name: /review before sending/i })
    ).toBeInTheDocument();
  });

  it("Back from review (auto path) returns to consent screen", async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(reply([]))
      .mockResolvedValueOnce(reply([]));

    renderSyllabusImportDialog();
    await user.type(
      screen.getByLabelText(/paste syllabus text/i),
      "syllabus text"
    );
    await analyzeWithConsent(user);

    await waitFor(() =>
      screen.getByRole("button", { name: /^back$/i })
    );
    await user.click(screen.getByRole("button", { name: /^back$/i }));

    expect(
      screen.getByRole("heading", { name: /review before sending/i })
    ).toBeInTheDocument();
  });

  it("shows zero-drafts message when auto API returns empty array", async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(reply([]))
      .mockResolvedValueOnce(reply([]));

    renderSyllabusImportDialog();
    await user.type(
      screen.getByLabelText(/paste syllabus text/i),
      "minimal syllabus"
    );
    await analyzeWithConsent(user);

    await waitFor(() =>
      expect(
        screen.getByText(/no tasks could be extracted/i)
      ).toBeInTheDocument()
    );
  });

  it("triggers auto analysis with extracted text when a file is uploaded", async () => {
    const user = userEvent.setup();
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(reply([]))
      .mockResolvedValueOnce(reply([
          {
            title: "Final",
            sourceType: "final",
            type: "once",
            confidence: "high",
            sourceText: "Final Dec 15",
          },
        ]));

    renderSyllabusImportDialog();

    const fileInput = document.querySelector(
      'input[type="file"]'
    ) as HTMLInputElement;
    const csvFile = new File(
      ["Event,Date\nFinal,2026-12-15"],
      "syllabus.csv",
      { type: "text/csv" }
    );
    await user.upload(fileInput, csvFile);

    await waitFor(() =>
      expect(screen.getByText("syllabus.csv")).toBeInTheDocument()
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
    await user.click(screen.getByRole("button", { name: /^next$/i }));
    await waitFor(() =>
      screen.getByRole("button", { name: /send to claude/i })
    );
    await user.click(screen.getByRole("button", { name: /send to claude/i }));

    await waitFor(() =>
      expect(screen.getByText(/1 task/i)).toBeInTheDocument()
    );
    expect(fetchSpy).toHaveBeenCalledWith(
      "/api/ai/ask",
      expect.objectContaining({
        body: JSON.stringify({
          revision: "first",
          prompt: buildTasksPrompt("extracted pdf text"),
        }),
      })
    );
  });

  it("shows file type error when unsupported file is uploaded", async () => {
    const user = userEvent.setup({ applyAccept: false });
    renderSyllabusImportDialog();

    const fileInput = document.querySelector(
      'input[type="file"]'
    ) as HTMLInputElement;
    const xlsxFile = new File(["data"], "report.xlsx", {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    await user.upload(fileInput, xlsxFile);

    await waitFor(() =>
      expect(screen.getByText(/export to csv first/i)).toBeInTheDocument()
    );
    expect(
      screen.getByRole("heading", { name: /upload or paste/i })
    ).toBeInTheDocument();
  });

  it("Next button enabled when a file is queued but paste text is empty", async () => {
    const user = userEvent.setup();
    renderSyllabusImportDialog();

    expect(screen.getByRole("button", { name: /^next$/i })).toBeDisabled();

    const fileInput = document.querySelector(
      'input[type="file"]'
    ) as HTMLInputElement;
    const csvFile = new File(["Event,Date"], "schedule.csv", { type: "text/csv" });
    await user.upload(fileInput, csvFile);

    await waitFor(() =>
      expect(screen.getByRole("button", { name: /^next$/i })).not.toBeDisabled()
    );
  });

  it("uploaded files appear as removable chips; removing a chip disables Next again", async () => {
    const user = userEvent.setup();
    renderSyllabusImportDialog();

    const fileInput = document.querySelector(
      'input[type="file"]'
    ) as HTMLInputElement;
    const csvFile = new File(["Event,Date"], "notes.csv", { type: "text/csv" });
    await user.upload(fileInput, csvFile);

    await waitFor(() =>
      expect(screen.getByText("notes.csv")).toBeInTheDocument()
    );

    const deleteIcon = screen.getByTestId("CancelIcon");
    await user.click(deleteIcon);

    await waitFor(() =>
      expect(screen.queryByText("notes.csv")).not.toBeInTheDocument()
    );
    expect(screen.getByRole("button", { name: /^next$/i })).toBeDisabled();
  });

  describe("manual path", () => {
    async function goToManualPaste(user: ReturnType<typeof userEvent.setup>) {
      await user.type(
        screen.getByLabelText(/paste syllabus text/i),
        "CSCI 101 syllabus"
      );
      await user.click(screen.getByRole("button", { name: /^next$/i }));
      await waitFor(() =>
        screen.getByRole("button", { name: /copy prompt to my ai/i })
      );
      await user.click(
        screen.getByRole("button", { name: /copy prompt to my ai/i })
      );
      await waitFor(() =>
        screen.getByRole("heading", { name: /study preferences/i })
      );
      await user.click(screen.getByRole("button", { name: /^next$/i }));
      await waitFor(() =>
        screen.getByRole("heading", { name: /your ai prompt/i })
      );
      await user.click(screen.getByRole("button", { name: /i've pasted it/i }));
      await waitFor(() =>
        screen.getByRole("heading", { name: /paste ai response/i })
      );
    }

    it("walks through preferences → prompt → paste steps", async () => {
      const user = userEvent.setup();
      renderSyllabusImportDialog();
      await goToManualPaste(user);
      expect(
        screen.getByLabelText(/paste the json array/i)
      ).toBeInTheDocument();
    });

    it("shows privacy disclosure on the prompt step", async () => {
      const user = userEvent.setup();
      renderSyllabusImportDialog();
      await user.type(
        screen.getByLabelText(/paste syllabus text/i),
        "CSCI 101"
      );
      await user.click(screen.getByRole("button", { name: /^next$/i }));
      await waitFor(() =>
        screen.getByRole("button", { name: /copy prompt to my ai/i })
      );
      await user.click(
        screen.getByRole("button", { name: /copy prompt to my ai/i })
      );
      await waitFor(() =>
        screen.getByRole("heading", { name: /study preferences/i })
      );
      await user.click(screen.getByRole("button", { name: /^next$/i }));
      await waitFor(() =>
        expect(screen.getByText(/nothing is sent anywhere/i)).toBeInTheDocument()
      );
    });

    it("shows copied state when Copy Prompt is clicked", async () => {
      const writeText = vi.fn().mockResolvedValue(undefined);
      Object.defineProperty(navigator, "clipboard", {
        value: { writeText },
        writable: true,
        configurable: true,
      });

      const user = userEvent.setup();
      renderSyllabusImportDialog();
      await user.type(
        screen.getByLabelText(/paste syllabus text/i),
        "CSCI 101"
      );
      await user.click(screen.getByRole("button", { name: /^next$/i }));
      await waitFor(() =>
        screen.getByRole("button", { name: /copy prompt to my ai/i })
      );
      await user.click(
        screen.getByRole("button", { name: /copy prompt to my ai/i })
      );
      await waitFor(() =>
        screen.getByRole("heading", { name: /study preferences/i })
      );
      await user.click(screen.getByRole("button", { name: /^next$/i }));
      await waitFor(() =>
        screen.getByRole("heading", { name: /your ai prompt/i })
      );
      await user.click(screen.getByTestId("copy-prompt-button"));

      await waitFor(() =>
        expect(
          screen.getByRole("button", { name: /copied/i })
        ).toBeInTheDocument()
      );
    });

    it("shows a readable error for invalid JSON without losing pasted content", async () => {
      const user = userEvent.setup();
      renderSyllabusImportDialog();
      await goToManualPaste(user);

      const textarea = screen.getByLabelText(/paste the json array/i);
      fireEvent.change(textarea, { target: { value: "[{not json}]" } });
      await user.click(
        screen.getByRole("button", { name: /import tasks/i })
      );

      await waitFor(() =>
        expect(screen.getByText(i18n.t("syllabus.pasteJsonError"))).toBeInTheDocument()
      );
      expect(textarea).toHaveValue("[{not json}]");
    });

    it("shows a readable error for items failing schema validation", async () => {
      const user = userEvent.setup();
      renderSyllabusImportDialog();
      await goToManualPaste(user);

      const textarea = screen.getByLabelText(/paste the json array/i);
      fireEvent.change(textarea, { target: { value: '[{"title":"Bad"}]' } });
      await user.click(
        screen.getByRole("button", { name: /import tasks/i })
      );

      await waitFor(() =>
        expect(screen.getByText(i18n.t("syllabus.pasteJsonError"))).toBeVisible()
      );
    });

    it("advances to review when valid JSON is pasted", async () => {
      const user = userEvent.setup();
      renderSyllabusImportDialog();
      await goToManualPaste(user);

      const validJson = JSON.stringify([
        {
          title: "Midterm",
          sourceType: "midterm",
          type: "once",
          confidence: "high",
          sourceText: "Midterm Oct 1",
          date: "2026-10-01",
        },
      ]);
      const textarea = screen.getByLabelText(/paste the json array/i);
      fireEvent.change(textarea, { target: { value: validJson } });
      await user.click(
        screen.getByRole("button", { name: /import tasks/i })
      );

      await waitFor(() =>
        expect(
          screen.getByRole("heading", { name: /tasks found/i })
        ).toBeInTheDocument()
      );
      expect(screen.getByText(/1 task/i)).toBeInTheDocument();
    });

    it.each(["A new one", "An existing one"])("keeps the batch, parent and %s answer after importing pasted JSON again", async answer => {
      const user = userEvent.setup();
      const course = newOneTimeTask(null, "Existing course");
      const batches: Task[][] = [];
      vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
        batches.push(JSON.parse(String(init?.body)).tasks);
        return Response.json({}, { status: batches.length === 1 ? 500 : 201 });
      });
      const current: Task[] = [{ ...course, horizon: "HORIZON" }];
      const dialog = renderSyllabusImportDialog(current);
      await goToManualPaste(user);
      const draft = { title: "Exam", type: "once", sourceType: "final", confidence: "high", sourceText: "Exam" };
      fireEvent.change(screen.getByLabelText(/paste the json array/i), { target: { value: JSON.stringify([draft]) } });
      const click = (name: string | RegExp) => user.click(screen.getByRole("button", { name }));
      await click(/import tasks/i);
      await user.click(screen.getByRole("radio", { name: answer }));
      if (answer === "A new one") await user.type(screen.getByLabelText("Name of the new item"), "New course");
      else {
        await user.click(screen.getByRole("combobox", { name: "Bigger item" }));
        await user.click(screen.getByRole("option", { name: course.title }));
      }
      await click("Add 1 to Planner");
      await screen.findByRole("alert");
      await click("Back");
      await click(/import tasks/i);
      expect(screen.getByRole("radio", { name: answer })).toBeChecked();
      if (answer === "A new one") expect(screen.getByLabelText("Name of the new item")).toHaveValue("New course");
      else expect(screen.getByRole("combobox", { name: "Bigger item" })).toHaveTextContent(course.title);
      dialog.unmount();
      renderSyllabusImportDialog(current);
      await click("Resume");
      expect(await screen.findByRole("radio", { name: answer })).toBeChecked();
      await click("Add 1 to Planner");
      const parentId = answer === "A new one" ? batches[0][0].id : course.id;
      const batchId = batches[0].at(-1)!.syllabusImportBatchId;
      expect(batchId).toEqual(expect.any(String));
      for (const batch of batches) {
        expect(batch).toHaveLength(answer === "A new one" ? 2 : 1);
        expect(batch.at(-1)).toMatchObject({ parentId, syllabusImportBatchId: batchId });
      }
      expect(batches).toHaveLength(2);
      if (answer === "A new one") expect(batches[1][0]).toEqual(batches[0][0]);
    });

    it("Back from review (manual path) returns to paste step", async () => {
      const user = userEvent.setup();
      renderSyllabusImportDialog();
      await goToManualPaste(user);

      const validJson = JSON.stringify([
        {
          title: "Final",
          sourceType: "final",
          type: "once",
          confidence: "high",
          sourceText: "Final Dec 15",
          date: "2026-12-15",
        },
      ]);
      fireEvent.change(screen.getByLabelText(/paste the json array/i), {
        target: { value: validJson },
      });
      await user.click(screen.getByRole("button", { name: /import tasks/i }));

      await waitFor(() =>
        screen.getByRole("heading", { name: /tasks found/i })
      );
      await user.click(screen.getByRole("button", { name: /^back$/i }));

      expect(
        screen.getByRole("heading", { name: /paste ai response/i })
      ).toBeInTheDocument();
    });
  });
});
