// INPUT: the syllabus window opened, closed and left at every slow moment
// OUTPUT: coverage for fresh openings, locked saving and unfinished imports per account
// EFFECT: Delays file reading, analysis and saving to reproduce lost results and leftovers
import { useState } from "react";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearAuth, onAccountChangedElsewhere, loadReminders, pauseTaskSync, resumeTaskSync, setAuth } from "../src/app/storage";
import { extract } from "../src/app/syllabusExtraction";
import { clearExpiredImports } from "../src/app/syllabusUnfinished";
import * as aiKey from "../src/app/aiKey";
import i18n from "../src/i18n";
import { SyllabusImportDialog } from "../src/pages/SyllabusImportDialog";
import { renderWithProviders } from "./test-utils";

vi.mock("../src/app/syllabusExtraction", () => ({ extract: vi.fn() }));

const LEGACY_KEY = "syllabus_wizard_draft";
const draft = (title: string) => ({ title, type: "once", sourceType: "final", confidence: "high", sourceText: title });
const toast = vi.fn();
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const pasteBox = () => screen.findByLabelText(/paste syllabus text/i);
const escape = () => fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
const faded = () => act(() => new Promise(resolve => setTimeout(resolve, 400)));
const outside = (text: string) => fireEvent.click(screen.getByText(text));

function Pages({ stay }: { stay?: boolean }) {
  const [page, setPage] = useState(true);
  const [open, setOpen] = useState(true);
  const { pathname } = useLocation();
  return <>
    <button onClick={() => setPage(false)}>Leave</button>
    <button onClick={() => { setPage(true); setOpen(true); }}>Open window</button>
    <p>{"At " + pathname}</p>
    {page && <SyllabusImportDialog stayOnPage={stay} getTasks={() => []} open={open} onClose={() => setOpen(false)}
      onImportSuccess={() => {}} showToast={toast} />}
  </>;
}

function mockServer() {
  const waiting: { url: string; reply: (body: unknown, status?: number) => Promise<void> }[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation((url, init) => new Promise((resolve, reject) => {
    init?.signal?.addEventListener("abort", () => reject(new Error("aborted")));
    waiting.push({ url: String(url), reply: (body, status = 200) => act(async () => resolve(Response.json(url === "/api/ai/ask" && status === 200 ? { text: JSON.stringify(body) } : body, { status }))) });
  }));
  return waiting;
}

async function analyze(text: string) {
  fireEvent.change(await pasteBox(), { target: { value: text } });
  fireEvent.click(button("Next"));
  fireEvent.click(await screen.findByRole("button", { name: /analyze with your claude key/i }));
  fireEvent.click(button("Next"));
  fireEvent.click(button(/send to claude/i));
}

const stored = () => Object.entries(localStorage).filter(([key]) => key.startsWith(LEGACY_KEY));

beforeEach(async () => {
  localStorage.clear();
  vi.spyOn(aiKey, "loadAiKey").mockResolvedValue({ revision: "first", last4: "Q123", usable: true, savedAt: "2026-12-29" });
  toast.mockClear();
  setAuth("student");
  await i18n.changeLanguage("en");
});
afterEach(() => vi.restoreAllMocks());

describe("syllabus window", () => {
  it("ignores file text that arrives after closing", async () => {
    let finish!: (text: string) => void;
    vi.mocked(extract).mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    renderWithProviders(<Pages />);
    fireEvent.change(document.querySelector("input[type=file]")!, { target: { files: [new File(["x"], "old.pdf")] } });
    fireEvent.click(button("Next"));
    escape();
    outside("Open window");
    await act(async () => finish("Old file text"));
    expect(screen.getByRole("heading", { name: /upload or paste/i })).toBeVisible();
    expect(screen.queryByText("old.pdf")).toBeNull();
    expect(button("Next")).toBeDisabled();
  });

  it("is empty when it is opened again before it has faded out", async () => {
    renderWithProviders(<Pages />);
    fireEvent.change(await pasteBox(), { target: { value: "Old text" } });
    escape();
    outside("Open window");
    expect(await pasteBox()).toHaveValue("");
  });

  it("stays open while saving and shows a failed save", async () => {
    const waiting = mockServer();
    renderWithProviders(<Pages />);
    await analyze("Exam");
    await waiting[0].reply([]);
    await waiting[1].reply([draft("Exam")]);
    fireEvent.click(button("Add 1 to Planner"));
    expect(button("Edit")).toBeDisabled();
    expect(button("Remove")).toBeDisabled();
    escape();
    fireEvent.mouseDown(document.querySelector(".MuiDialog-container")!);
    fireEvent.click(document.querySelector(".MuiDialog-container")!);
    await faded();
    await waiting[2].reply({}, 500);
    expect(screen.getByRole("alert")).toHaveTextContent(i18n.t("syllabus.confirmError"));
    expect(button("Add 1 to Planner")).toBeEnabled();
    escape();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(stored()).toHaveLength(1);
    outside("Open window");
    fireEvent.click(button("Resume"));
    expect(button("Add 1 to Planner")).toBeEnabled();
  });

  it.each([[true, "At /"], [false, "At /week"]])("stays on Plan only when it was opened there: %s", async (stay, place) => {
    const waiting = mockServer();
    renderWithProviders(<Pages stay={stay} />);
    await analyze("Exam");
    await waiting[0].reply([]);
    await waiting[1].reply([draft("Exam")]);
    fireEvent.click(button("Add 1 to Planner"));
    await waiting[2].reply([], 201);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByText(place)).toBeInTheDocument();
  });

  it.each([[500, "error"], [201, "success"]])("reports a save that ends with %s after leaving the page", async (status, severity) => {
    const waiting = mockServer();
    renderWithProviders(<Pages />);
    await analyze("Exam");
    await waiting[0].reply([]);
    await waiting[1].reply([draft("Exam")]);
    fireEvent.click(button("Add 1 to Planner"));
    outside("Leave");
    await waiting[2].reply({}, status);
    expect(toast).toHaveBeenCalledTimes(1);
    expect(toast).toHaveBeenCalledWith(expect.any(String), severity);
    expect(screen.getByText("At /")).toBeVisible();
    expect(stored()).toHaveLength(status === 500 ? 1 : 0);
  });

  it.each([[201, 0], [500, 1]])("does not offer an import again while it is saved, and after %s offers %s", async (status, offers) => {
    const waiting = mockServer();
    renderWithProviders(<Pages />);
    await analyze("Exam");
    await waiting[0].reply([]);
    await waiting[1].reply([draft("Exam")]);
    fireEvent.click(button("Add 1 to Planner"));
    outside("Leave");
    outside("Open window");
    expect(await pasteBox()).toHaveValue("");
    await waiting[2].reply({}, status);
    expect(screen.queryAllByRole("button", { name: "Resume" })).toHaveLength(offers);
    expect(stored()).toHaveLength(offers);
  });

  it.each(["questions", "failure"])("keeps the text when the user leaves after seeing the %s", async outcome => {
    const waiting = mockServer();
    renderWithProviders(<Pages />);
    await analyze("Exam on Friday");
    await waiting[0].reply(outcome === "questions" ? ["Which day?"] : []);
    if (outcome === "failure") await waiting[1].reply({}, 502);
    outside("Leave");
    outside("Open window");
    fireEvent.click(button("Resume"));
    expect(await pasteBox()).toHaveValue("Exam on Friday");
  });

  it("keeps the last review when generating it again fails", async () => {
    const waiting = mockServer();
    renderWithProviders(<Pages />);
    await analyze("Exam");
    await waiting[0].reply([]);
    await waiting[1].reply([draft("Exam")]);
    fireEvent.click(button("Back"));
    fireEvent.click(button("Ask again"));
    await waiting[2].reply({}, 502);
    outside("Leave");
    outside("Open window");
    fireEvent.click(button("Resume"));
    expect(button("Add 1 to Planner")).toBeEnabled();
  });

  it("keeps a paid review that is being saved when another course fails meanwhile", async () => {
    const waiting = mockServer();
    renderWithProviders(<Pages />);
    await analyze("Course A");
    await waiting[0].reply([]);
    await waiting[1].reply([draft("Exam A")]);
    fireEvent.click(button("Add 1 to Planner"));
    outside("Leave");
    outside("Open window");
    await analyze("Course B");
    await waiting[3].reply({ reason: "busy" }, 422);
    await waiting[2].reply({}, 500);
    outside("Leave");
    outside("Open window");
    fireEvent.click(button("Resume"));
    expect(screen.getByText("Exam A", { selector: "p" })).toBeVisible();
  });

  it("ignores the second click of a double click when the Resume question appears", async () => {
    let now = 0;
    vi.spyOn(performance, "now").mockImplementation(() => now);
    const waiting = mockServer();
    renderWithProviders(<Pages />);
    await analyze("Exam");
    await waiting[0].reply([]);
    outside("Leave");
    outside("Open window");
    now = 1000;
    await waiting[1].reply([draft("Exam")]);
    fireEvent.click(button("Start Fresh"), { detail: 2 });
    expect(button("Resume")).toBeVisible();
  });

  it("offers a failed save again although an empty window was closed meanwhile", async () => {
    const waiting = mockServer();
    renderWithProviders(<Pages />);
    await analyze("Exam");
    await waiting[0].reply([]);
    await waiting[1].reply([draft("Exam")]);
    fireEvent.click(button("Add 1 to Planner"));
    outside("Leave");
    outside("Open window");
    escape();
    await waiting[2].reply({}, 500);
    outside("Open window");
    expect(button("Resume")).toBeVisible();
  });

  it.each(["questions", "failure"])("keeps a paid review when another course ends with %s", async outcome => {
    const waiting = mockServer();
    renderWithProviders(<Pages />);
    await analyze("Course A");
    await waiting[0].reply([]);
    await waiting[1].reply([draft("Exam A")]);
    for (let step = 0; step < 4; step++) fireEvent.click(button("Back"));
    await analyze("Course B");
    await (outcome === "questions" ? waiting[2].reply(["Which day?"]) : waiting[2].reply({ reason: "busy" }, 422));
    outside("Leave");
    outside("Open window");
    fireEvent.click(button("Resume"));
    expect(screen.getByText("Exam A", { selector: "p" })).toBeVisible();
  });

  it("keeps the text of another course instead of a pasted review", async () => {
    const waiting = mockServer();
    renderWithProviders(<Pages />);
    fireEvent.change(await pasteBox(), { target: { value: "Course A" } });
    fireEvent.click(button("Next"));
    fireEvent.click(await screen.findByRole("button", { name: /copy prompt to my ai/i }));
    fireEvent.click(button("Next"));
    fireEvent.click(button(/i've pasted it/i));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: JSON.stringify([draft("Exam A")]) } });
    fireEvent.click(button("Import Tasks"));
    for (let step = 0; step < 5; step++) fireEvent.click(button("Back"));
    await analyze("Course B");
    await waiting[0].reply(["Which day?"]);
    outside("Leave");
    outside("Open window");
    fireEvent.click(button("Resume"));
    expect(await pasteBox()).toHaveValue("Course B");
  });

  it("keeps a late paid result when the request of the open window fails", async () => {
    const waiting = mockServer();
    renderWithProviders(<Pages />);
    await analyze("Course A");
    await waiting[0].reply([]);
    outside("Leave");
    outside("Open window");
    fireEvent.change(await pasteBox(), { target: { value: "Course B" } });
    await waiting[1].reply([draft("Exam A")]);
    await analyze("Course B");
    await waiting[2].reply({ reason: "busy" }, 422);
    outside("Leave");
    outside("Open window");
    fireEvent.click(button("Resume"));
    expect(screen.getByText("Exam A", { selector: "p" })).toBeVisible();
  });

  it.each(["Resume", "Start Fresh"])("replaces an offered text with the finished review before %s", async choice => {
    const waiting = mockServer();
    renderWithProviders(<Pages />);
    await analyze("Exam");
    await waiting[0].reply(["Which day?"]);
    fireEvent.click(button(i18n.t("syllabus.clarifyAnalyze")));
    outside("Leave");
    outside("Open window");
    expect(button("Resume")).toBeVisible();
    await waiting[1].reply([draft("Exam")]);
    fireEvent.click(button(choice));
    if (choice === "Resume") expect(button("Add 1 to Planner")).toBeEnabled();
    else expect(stored()).toEqual([]);
  });

  it("puts text from files into the box when an import is resumed", async () => {
    vi.mocked(extract).mockResolvedValueOnce("Text from the file");
    const waiting = mockServer();
    renderWithProviders(<Pages />);
    fireEvent.change(document.querySelector("input[type=file]")!, { target: { files: [new File(["x"], "course.pdf")] } });
    fireEvent.click(button("Next"));
    fireEvent.click(await screen.findByRole("button", { name: /analyze with your claude key/i }));
    fireEvent.click(button("Next"));
    fireEvent.click(button(/send to claude/i));
    outside("Leave");
    await waiting[0].reply(["Which day?"]);
    outside("Open window");
    fireEvent.click(button("Resume"));
    expect(await pasteBox()).toHaveValue("Text from the file");
  });

  it("offers the result of an analysis that ended after leaving the page", async () => {
    const waiting = mockServer();
    renderWithProviders(<Pages />);
    await analyze("Exam");
    outside("Leave");
    await waiting[0].reply([]);
    await waiting[1].reply([draft("Exam"), { title: "Lab" }]);
    outside("Open window");
    fireEvent.click(button("Resume"));
    expect(screen.getByText("Could not be read: Lab")).toBeVisible();
    expect(button("Add 1 to Planner")).toBeEnabled();
  });

  it.each(["questions", "failure"])("keeps the text when the analysis ended with %s after leaving the page", async outcome => {
    const waiting = mockServer();
    renderWithProviders(<Pages />);
    await analyze("Exam on Friday");
    outside("Leave");
    if (outcome === "failure") {
      await waiting[0].reply([]);
      await waiting[1].reply({}, 502);
    } else await waiting[0].reply(["Which day?"]);
    outside("Open window");
    fireEvent.click(button("Resume"));
    expect(await pasteBox()).toHaveValue("Exam on Friday");
  });

  it("offers a late result in an empty window that is already open", async () => {
    const waiting = mockServer();
    renderWithProviders(<Pages />);
    await analyze("Exam");
    outside("Leave");
    await waiting[0].reply([]);
    outside("Open window");
    expect(await pasteBox()).toHaveValue("");
    await waiting[1].reply([draft("Exam")]);
    fireEvent.click(button("Resume"));
    expect(button("Add 1 to Planner")).toBeEnabled();
  });

  it("deletes a late result when the user starts fresh", async () => {
    const waiting = mockServer();
    renderWithProviders(<Pages />);
    await analyze("Exam");
    outside("Leave");
    await waiting[0].reply([]);
    outside("Open window");
    await waiting[1].reply([draft("Exam")]);
    fireEvent.click(button("Start Fresh"));
    expect(await pasteBox()).toHaveValue("");
    expect(stored()).toEqual([]);
  });

  it("does nothing when a button is pressed while the window fades out", async () => {
    const waiting = mockServer();
    const closeThenPress = (name: string | RegExp) => {
      const pressed = button(name);
      escape();
      fireEvent.click(pressed);
    };
    renderWithProviders(<Pages />);
    await analyze("Exam");
    await waiting[0].reply([]);
    await waiting[1].reply([draft("Exam")]);
    fireEvent.click(button("Back"));
    closeThenPress("Ask again");
    outside("Open window");
    fireEvent.click(button("Start Fresh"));
    await analyze("Exam");
    await waiting[2].reply([]);
    await waiting[3].reply([draft("Exam")]);
    closeThenPress("Add 1 to Planner");
    expect(waiting).toHaveLength(4);
    outside("Open window");
    fireEvent.click(button("Start Fresh"));
    fireEvent.change(await pasteBox(), { target: { value: "Exam" } });
    fireEvent.click(button("Next"));
    fireEvent.click(await screen.findByRole("button", { name: /copy prompt to my ai/i }));
    fireEvent.click(button("Next"));
    fireEvent.click(button(i18n.t("syllabus.promptNext")));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: JSON.stringify([draft("Exam")]) } });
    closeThenPress(i18n.t("syllabus.pasteJsonNext"));
    expect(stored()).toEqual([]);
  });

  it("keeps a late result for the next opening when the window is in use", async () => {
    const waiting = mockServer();
    renderWithProviders(<Pages />);
    await analyze("Exam");
    outside("Leave");
    await waiting[0].reply([]);
    outside("Open window");
    fireEvent.change(await pasteBox(), { target: { value: "Other course" } });
    await waiting[1].reply([draft("Exam")]);
    expect(await pasteBox()).toHaveValue("Other course");
    escape();
    outside("Open window");
    expect(button("Resume")).toBeVisible();
  });

  it("drops an abandoned analysis when a new one starts", async () => {
    const waiting = mockServer();
    renderWithProviders(<Pages />);
    await analyze("Old course");
    outside("Leave");
    outside("Open window");
    await analyze("New course");
    await waiting[0].reply([]);
    await waiting[1].reply([]);
    await waiting[2].reply([draft("New exam")]);
    expect(waiting).toHaveLength(3);
    expect(screen.getByRole("heading", { name: /tasks found/i })).toBeVisible();
    expect(stored()).toHaveLength(1);
    expect(stored()[0][1]).toContain("New exam");
  });

  it("drops an abandoned analysis when an answer is pasted by hand", async () => {
    const waiting = mockServer();
    renderWithProviders(<Pages />);
    await analyze("Old course");
    await waiting[0].reply([]);
    outside("Leave");
    outside("Open window");
    fireEvent.change(await pasteBox(), { target: { value: "New course" } });
    fireEvent.click(button("Next"));
    fireEvent.click(await screen.findByRole("button", { name: /copy prompt to my ai/i }));
    fireEvent.click(button("Next"));
    fireEvent.click(button(i18n.t("syllabus.promptNext")));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: JSON.stringify([draft("New exam")]) } });
    fireEvent.click(button(i18n.t("syllabus.pasteJsonNext")));
    await waiting[1].reply([draft("Old exam")]);
    expect(stored()).toHaveLength(1);
    expect(stored()[0][1]).toContain("New exam");
  });

  it("sends nothing more after signing out", async () => {
    const waiting = mockServer();
    renderWithProviders(<Pages />);
    await analyze("Private text");
    outside("Leave");
    clearAuth();
    setAuth("other");
    await waiting[0].reply([]);
    expect(waiting).toHaveLength(1);
    expect(stored()).toEqual([]);
  });

  it("keeps a result that arrives while switching accounts is still being tried", async () => {
    const waiting = mockServer();
    renderWithProviders(<Pages />);
    await analyze("Exam");
    outside("Leave");
    await waiting[0].reply([]);
    pauseTaskSync();
    await waiting[1].reply([draft("Exam")]);
    resumeTaskSync();
    expect(stored()).toHaveLength(1);
  });

  it("deletes imports of every account after 24 hours", () => {
    const save = (owner: string, hours: number) => localStorage.setItem(`${LEGACY_KEY}:${owner}`,
      JSON.stringify({ savedAt: Date.now() - hours * 60 * 60 * 1000, drafts: [], extractedText: owner }));
    save("a", 25);
    save("b", 23);
    localStorage.setItem(`${LEGACY_KEY}:c`, "broken{");
    clearExpiredImports();
    expect(stored().map(([key]) => key)).toEqual([`${LEGACY_KEY}:b`]);
  });

  it("shows an unfinished import only to the account it belongs to", async () => {
    const waiting = mockServer();
    renderWithProviders(<Pages />);
    await analyze("Exam");
    await waiting[0].reply([]);
    await waiting[1].reply([draft("Exam")]);
    outside("Leave");
    setAuth("other");
    outside("Open window");
    expect(await pasteBox()).toHaveValue("");
    escape();
    outside("Leave");
    setAuth("student");
    outside("Open window");
    expect(button("Resume")).toBeVisible();
  });

  it("does not store a result after another account signed in", async () => {
    const waiting = mockServer();
    renderWithProviders(<Pages />);
    await analyze("Exam");
    outside("Leave");
    await waiting[0].reply([]);
    setAuth("other");
    await waiting[1].reply([draft("Exam")]);
    expect(stored()).toEqual([]);
  });

  it("deletes an unfinished import that belongs to no account", async () => {
    localStorage.setItem(LEGACY_KEY, JSON.stringify({ wizardStep: "review", drafts: [draft("Exam")], pasteText: "", savedAt: Date.now() }));
    renderWithProviders(<Pages />);
    expect(await pasteBox()).toHaveValue("");
    expect(localStorage.getItem(LEGACY_KEY)).toBeNull();
  });
});

it("keeps syllabus edits after refusal without sending them and resumes only for the original account", async () => {
  const view = renderWithProviders(<Pages />);
  fireEvent.change(await pasteBox(), { target: { value: "First" } });
  const request = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null, { status: 403 }));
  await act(async () => { await loadReminders().catch(() => {}); });
  request.mockClear();
  fireEvent.change(await pasteBox(), { target: { value: "First and second" } });
  fireEvent.click(button("Next"));
  expect(await screen.findByRole("button", { name: /analyze with your claude key/i })).toBeDisabled();
  expect(request).not.toHaveBeenCalled();
  expect(localStorage.getItem(LEGACY_KEY + ":")).toBeNull();
  view.unmount();
  setAuth("other");
  const other = renderWithProviders(<Pages />);
  expect(await pasteBox()).toHaveValue("");
  expect(screen.queryByText("Resume")).toBeNull();
  other.unmount();
  setAuth("student");
  renderWithProviders(<Pages />);
  fireEvent.click(button("Resume"));
  expect(await pasteBox()).toHaveValue("First and second");
});

it("keeps review drafts that arrive after expiry but cannot confirm for another user", async () => {
  const waiting = mockServer();
  renderWithProviders(<Pages />);
  await analyze("Exam");
  await waiting[0].reply([]);
  const refusal = loadReminders().catch(() => {});
  await waitFor(() => expect(waiting).toHaveLength(3));
  await waiting[2].reply({}, 401);
  await refusal;
  await waiting[1].reply([draft("Exam")]);
  expect(localStorage.getItem(LEGACY_KEY + ":student")).toContain("Exam");
  setAuth("other");
  fireEvent.click(button("Add 1 to Planner"));
  expect(waiting).toHaveLength(3);
});

it("resumes the latest syllabus text edited after going back during expiry", async () => {
  renderWithProviders(<Pages />);
  fireEvent.change(await pasteBox(), { target: { value: "Original" } });
  fireEvent.click(button("Next"));
  fireEvent.click(await screen.findByRole("button", { name: "Back" }));
  vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null, { status: 403 }));
  await act(async () => { await loadReminders().catch(() => {}); });
  fireEvent.change(await pasteBox(), { target: { value: "Revised" } });
  escape();
  outside("Leave");
  setAuth("student");
  outside("Open window");
  fireEvent.click(button("Resume"));
  expect(await pasteBox()).toHaveValue("Revised");
});


it("keeps typing for the syllabus owner when another tab removes the profile", async () => {
  const stop = onAccountChangedElsewhere(vi.fn());
  const view = renderWithProviders(<Pages />);
  fireEvent.change(await pasteBox(), { target: { value: "First" } });
  localStorage.removeItem("tasktide_username");
  fireEvent(window, new StorageEvent("storage", { key: "tasktide_username", oldValue: "student" }));
  stop();
  fireEvent.change(await pasteBox(), { target: { value: "Second" } });
  fireEvent.click(button("Next"));
  expect(await screen.findByRole("button", { name: /analyze with your claude key/i })).toBeDisabled();
  view.unmount();
  expect(JSON.parse(localStorage.getItem(LEGACY_KEY + ":student")!).pasteText).toBe("Second");
});

it.each(["Escape", "backdrop", "Close"])("keeps a paid review and warning through %s, reopening and reload until Start Fresh", async action => {
  const waiting = mockServer();
  const view = renderWithProviders(<Pages />);
  await analyze("Exam");
  await waiting[0].reply([]);
  await waiting[1].reply([draft("Exam"), { title: "Lab" }]);
  if (action === "Escape") escape();
  else if (action === "Close") fireEvent.click(button("Close"));
  else {
    const backdrop = document.querySelector(".MuiDialog-container")!;
    fireEvent.mouseDown(backdrop);
    fireEvent.click(backdrop);
  }
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  outside("Open window");
  fireEvent.click(button("Resume"));
  expect(screen.getByText("Could not be read: Lab")).toBeVisible();
  expect(button("Add 1 to Planner")).toBeEnabled();
  escape();
  view.unmount();
  renderWithProviders(<Pages />);
  fireEvent.click(button("Start Fresh"));
  expect(stored()).toEqual([]);
  expect(waiting).toHaveLength(2);
});
