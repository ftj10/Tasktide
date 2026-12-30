import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { clearAuth, setAuth } from "../src/app/storage";
import { loadUnfinished } from "../src/app/syllabusUnfinished";
import i18n from "../src/i18n";
import { SyllabusImportDialog } from "../src/pages/SyllabusImportDialog";
import { renderWithProviders } from "./test-utils";

const key = { revision: "first", last4: "Q123", savedAt: "2026-12-29", usable: true };
const syllabus = "Section 101 Monday, Section 102 Tuesday, Jan 4–25 2027. No class Jan 11 or 18. Final Jan 25. Lab and Quiz 3 TBA.";
const exam = { title: "Final", type: "once", sourceType: "final", date: "2027-01-25", confidence: "high", sourceText: "Final Jan 25" };
const answer = "See [notes]\n```json\n" + JSON.stringify([
  { title: "Class", type: "recurring", sourceType: "lecture", termStart: "2027-01-04", termEnd: "2027-01-25", weekdays: [1],
    excludedDates: ["2027-01-11", "2027-01-18"], confidence: "high", sourceText: "Monday", location: null },
  exam, { ...exam, title: "Study", sourceType: "prep", date: "2027-01-24" }, { title: "Lab" },
  { ...exam, title: "Quiz 3", type: "recurring" },
]) + "\n``` done";
const lookup = vi.fn(), ask = vi.fn(), batch = vi.fn(), onClose = vi.fn();
const t = (name: string) => i18n.t("syllabus." + name);
const button = (name: string) => screen.getByRole("button", { name });
const click = (name: string) => fireEvent.click(button(name));
const fill = (value: string) => fireEvent.change(screen.getByRole("textbox"), { target: { value } });
const previews = () => Array.from(document.querySelectorAll("pre"), el => el.textContent);
const mount = () => renderWithProviders(<SyllabusImportDialog open getTasks={() => []} onClose={onClose} onImportSuccess={vi.fn()} showToast={vi.fn()} />);
const reply = (text: string) => Response.json({ text });
const method = async (text = "Exam") => {
  fill(text);
  click(t("next"));
  return screen.findByRole("button", { name: new RegExp(t("methodAuto")) });
};
async function consent(text = "Exam") {
  fireEvent.click(await method(text));
  click(t("next"));
}
function online(value: boolean) {
  Object.defineProperty(navigator, "onLine", { configurable: true, value });
  fireEvent(window, new Event(value ? "online" : "offline"));
}
beforeEach(async () => {
  localStorage.clear();
  setAuth("student");
  await i18n.changeLanguage("en");
  vi.resetAllMocks();
  lookup.mockImplementation(async () => Response.json({ available: true, key }));
  ask.mockImplementation(async () => reply(answer));
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    if (url.endsWith("/user/ai-key")) return lookup(init);
    const body = JSON.parse(String(init.body));
    if (url.endsWith("/ai/ask")) return ask(body, init.signal);
    if (url.endsWith("/tasks/batch")) batch(body.tasks);
    return Response.json({});
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, "onLine");
  clearAuth();
});

it.each([null, { ...key, usable: false }, undefined])("explains unavailable analysis for %j", async value => {
  lookup.mockResolvedValueOnce(Response.json({ available: value !== undefined, key: value }));
  mount();
  expect(await method()).toBeDisabled();
  expect(screen.getByText(value === undefined ? /not available right now/i : /in Settings/i)).toBeVisible();
  expect(screen.queryByRole("link")).toBeNull();
  expect(screen.getAllByRole("button")[0]).toHaveTextContent(t("methodManual"));
});

it("waits offline, looks up the account on reconnect and stops offering after an account change", async () => {
  online(false);
  mount();
  expect(await method()).toBeDisabled();
  expect(lookup).not.toHaveBeenCalled();
  online(true);
  await waitFor(() => expect(screen.getByRole("button", { name: /Analyze with your Claude key/ })).toBeEnabled());
  expect(lookup.mock.calls[0][0].headers["x-tasktide-account"]).toBe("student");
  setAuth("other");
  fireEvent(window, new Event("storage"));
  expect(screen.getByRole("button", { name: /Analyze with your Claude key/ })).toBeDisabled();
  online(true);
  expect(lookup).toHaveBeenCalledTimes(1);
});

it.each(["en", "zh"])("shows the actual requests and keeps answered questions in %s", async lang => {
  await i18n.changeLanguage(lang);
  const section = lang === "en" ? "Which section are you in?" : "你在哪个班？";
  ask.mockResolvedValueOnce(reply(JSON.stringify(["Day?", section, "Day?", "Time?", "Room?", "Prep?", "Extra?"])));
  mount();
  await consent(syllabus);
  const [first, second] = previews();
  expect(first).toContain("Do not ask about the section");
  expect(second).toContain(syllabus);
  expect(screen.getByText(/Q123/)).toHaveTextContent("Anthropic");
  click(t("consentConfirm"));
  await screen.findByText(section);
  expect(ask.mock.calls[0][0]).toEqual({ revision: "first", prompt: first });
  expect(screen.getAllByRole("listitem").map(item => item.textContent)).toEqual([section, "Day?", "Time?", "Room?", "Prep?"]);
  click(i18n.t("textChanges.showSent"));
  expect(previews()).toEqual([second]);
  fill("Monday morning");
  const [sent] = previews();
  for (const part of [section, "Day?", "Monday morning"]) expect(sent).toContain(part);
  click(t("back"));
  click(t("consentConfirm"));
  expect(screen.getByRole("textbox")).toHaveValue("Monday morning");
  click(t("clarifyAnalyze"));
  await screen.findByText("Class");
  expect(ask).toHaveBeenCalledTimes(2);
  expect(ask.mock.calls[1][0]).toEqual({ revision: "first", prompt: sent });
});

it.each(["paste", "ask"])("reviews and saves the same schedule by %s", async mode => {
  mount();
  const auto = await method(syllabus);
  if (mode === "ask") {
    ask.mockResolvedValueOnce(reply("not a list"));
    fireEvent.click(auto);
    click("Next");
    click("Send to Claude");
    await screen.findByText("Which section are you in?");
    fill("101");
    click("Analyze");
  } else {
    fireEvent.click(screen.getByRole("button", { name: /Copy prompt to my AI/ }));
    click("Next");
    click(t("promptNext"));
    fill(answer);
    click(t("pasteJsonNext"));
  }
  expect(await screen.findByText("Could not be read: Lab, Quiz 3")).toBeVisible();
  expect(loadUnfinished("student")?.drafts.map(item => item.title)).toEqual(["Class", "Final", "Study"]);
  expect(screen.getAllByRole("button", { name: "Edit" })).toHaveLength(3);
  fireEvent.click(screen.getByRole("radio", { name: "No" }));
  click("Add 3 to Planner");
  await waitFor(() => expect(batch).toHaveBeenCalledTimes(1));
  expect(batch.mock.calls[0][0]).toMatchObject([
    { title: "Class", type: "RECURRING", beginDate: "2027-01-04",
      recurrence: { frequency: "WEEKLY", interval: 1, weekdays: [1], until: "2027-01-25" },
      occurrenceOverrides: { "2027-01-11": { deleted: true }, "2027-01-18": { deleted: true } } },
    { title: "Final", type: "ONCE", date: "2027-01-25", emergency: 1 },
    { title: "Study", type: "ONCE", date: "2027-01-24", emergency: 3 },
  ]);
  expect(loadUnfinished("student")).toBeNull();
});

const reasons = ["wrong_key", "enter_again", "workspace", "no_credit", "busy", "often", "running", "no_model", "declined", "too_long", "changed", "no_answer"];
it.each(reasons.flatMap(reason => [true, false].map(questions => ({ reason, questions }))))("handles $reason at questions=$questions", async ({ reason, questions }) => {
  if (!questions) ask.mockResolvedValueOnce(reply("not JSON"));
  ask.mockResolvedValueOnce(Response.json({ reason }, { status: reason === "changed" ? 409 : 422 }));
  mount();
  await consent();
  click("Send to Claude");
  const message = reason === "too_long" ? /leave out a file/i : i18n.t("textChanges.askError." + reason);
  expect(await screen.findByText(message)).toBeVisible();
  expect(button("Copy instead")).toBeEnabled();
  expect(ask).toHaveBeenCalledTimes(questions ? 1 : 2);
  click(questions ? "Go on without questions" : "Try again");
  await screen.findByText("Class");
  expect(ask).toHaveBeenCalledTimes(questions ? 2 : 3);
  expect(ask.mock.lastCall![0].prompt).toContain("Extract all academic tasks");
});

it.each([true, false])("cancels only the pending request and blocks double clicks at questions=%s", async questions => {
  if (!questions) ask.mockResolvedValueOnce(reply('["Date?"]'));
  const pending = pendingReply();
  ask.mockReturnValueOnce(pending.promise);
  mount();
  await consent();
  if (!questions) {
    click("Send to Claude");
    await screen.findByText("Date?");
    fill("Friday");
  }
  const send = button(questions ? "Send to Claude" : "Analyze");
  fireEvent.click(send);
  fireEvent.click(send);
  expect(ask).toHaveBeenCalledTimes(questions ? 1 : 2);
  expect(screen.getByRole("status")).toHaveTextContent("Claude is working on it…");
  expect(screen.getAllByRole("button")).toHaveLength(1);
  fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
  const backdrop = document.querySelector(".MuiDialog-container")!;
  fireEvent.mouseDown(backdrop);
  fireEvent.click(backdrop);
  expect(ask.mock.lastCall![1].aborted).toBe(false);
  expect(onClose).not.toHaveBeenCalled();
  click("Cancel");
  expect(ask.mock.lastCall![1].aborted).toBe(true);
  await act(async () => pending.resolve(reply(answer)));
  expect(screen.getByRole("alert")).toHaveTextContent("Cancelled");
  if (!questions) expect(screen.getByRole("textbox")).toHaveValue("Friday");
  else expect(previews()[0]).toContain("Exam");
  expect(screen.queryByText("Class")).toBeNull();
});

it("refreshes the revision before allowing retry and keeps answers for copying through Back and Next", async () => {
  const pending = pendingReply();
  lookup.mockResolvedValueOnce(Response.json({ available: true, key })).mockReturnValueOnce(pending.promise);
  ask.mockResolvedValueOnce(reply('["Date?"]')).mockResolvedValueOnce(new Response(null, { status: 409 })).mockResolvedValueOnce(reply("bad"));
  mount();
  await consent();
  click("Send to Claude");
  await screen.findByText("Date?");
  fill("Friday");
  click("Analyze");
  expect(await screen.findByRole("button", { name: "Try again" })).toBeDisabled();
  await act(async () => pending.resolve(Response.json({ available: true, key: { ...key, revision: "next", last4: "R456" } })));
  expect(screen.getByText(/R456/)).toBeVisible();
  click("Try again");
  await screen.findByText(t("pasteJsonError"));
  expect(ask.mock.calls[2][0]).toEqual({ ...ask.mock.calls[1][0], revision: "next" });
  click("Copy instead");
  const [copy] = previews();
  expect(copy).toContain("Date?");
  expect(copy).toContain("Friday");
  click("Back");
  click("Next");
  expect(previews()).toEqual([copy]);
});

it("reopens edited paid tasks without sending, asks again only explicitly, then resets for new preferences", async () => {
  ask.mockResolvedValueOnce(reply("[]"));
  mount();
  await consent();
  const [, tasks] = previews();
  click("Send to Claude");
  await screen.findByText("Class");
  expect(ask.mock.calls[1][0].prompt).toBe(tasks);
  fireEvent.click(screen.getAllByRole("button", { name: "Remove" })[0]);
  click("Back");
  click("Show found tasks");
  expect(button("Restore")).toBeVisible();
  expect(ask).toHaveBeenCalledTimes(2);
  click("Back");
  click("Ask again");
  await screen.findByText("Class");
  expect(ask).toHaveBeenCalledTimes(3);
  expect(ask.mock.lastCall![0].prompt).toBe(tasks);
  click("Back");
  click("Back");
  fireEvent.change(screen.getByLabelText("Your section"), { target: { value: "B" } });
  click("Next");
  ask.mockResolvedValueOnce(reply('["New question?"]'));
  click("Send to Claude");
  await screen.findByText("New question?");
  expect(ask.mock.lastCall![0].prompt).toContain("section B");
});

it.each([true, false])("drops another account's answer at questions=%s", async questions => {
  if (!questions) ask.mockResolvedValueOnce(reply("[]"));
  const pending = pendingReply();
  ask.mockReturnValueOnce(pending.promise);
  mount();
  await consent();
  click("Send to Claude");
  await waitFor(() => expect(ask).toHaveBeenCalledTimes(questions ? 1 : 2));
  setAuth("other");
  await act(async () => pending.resolve(reply(questions ? '["Date?"]' : answer)));
  expect(screen.getByText(i18n.t("textChanges.askError.changed"))).toBeVisible();
  expect(loadUnfinished("student")).toBeNull();
  expect(loadUnfinished("other")).toBeNull();
  expect(lookup).toHaveBeenCalledTimes(1);
});

it.each([true, false])("blocks oversized prompts at questions=%s", async questions => {
  ask.mockResolvedValueOnce(reply('["Date?"]'));
  mount();
  await consent(questions ? "x".repeat(400000) : "Exam");
  click("Send to Claude");
  if (!questions) {
    await screen.findByText("Date?");
    fill("x".repeat(400000));
    click("Analyze");
  }
  expect(await screen.findByText(/leave out a file/i)).toBeVisible();
  expect(ask).toHaveBeenCalledTimes(questions ? 0 : 1);
});

function pendingReply() {
  let resolve!: (value: Response) => void;
  const promise = new Promise<Response>(done => { resolve = done; });
  return { promise, resolve };
}

it("reports an empty pasted list as information and keeps the answer editable", async () => {
  mount();
  await method();
  fireEvent.click(screen.getByRole("button", { name: /Copy prompt to my AI/ }));
  click("Next");
  click(t("promptNext"));
  fill("[]");
  click(t("pasteJsonNext"));
  expect(screen.getByText(t("noDraftsFound"))).toBeVisible();
  expect(screen.getByRole("textbox")).toHaveAttribute("aria-invalid", "false");
  expect(screen.getByRole("textbox")).toHaveValue("[]");
});

it("asks no section question when weekly classes already identify the student's schedule", async () => {
  ask.mockResolvedValueOnce(reply("[]"));
  mount();
  fireEvent.click(await method(syllabus));
  fireEvent.change(screen.getByLabelText(t("weekly")), { target: { value: "Tuesday" } });
  click("Next");
  const [first, second] = previews();
  expect(first).toContain("Do not ask about the section or about class times that the student preferences already give.");
  click("Send to Claude");
  await screen.findByText("Class");
  expect(ask.mock.calls.map(([body]) => body.prompt)).toEqual([first, second]);
  for (const prompt of [first, second]) expect(prompt).toContain("Tuesday.");
});

it("ignores the second click of a double click on whatever stands there after each step", async () => {
  let now = 0;
  vi.spyOn(performance, "now").mockImplementation(() => now);
  const doubleClick = (first: string, second: string) => {
    now += 1000;
    click(first);
    fireEvent.click(button(second), { detail: 2 });
  };
  ask.mockResolvedValueOnce(reply('["Date?"]'));
  mount();
  fireEvent.click(await method());
  doubleClick("Next", "Send to Claude");
  expect(ask).not.toHaveBeenCalled();
  doubleClick("Send to Claude", "Cancel");
  expect(await screen.findByText("Date?")).toBeVisible();
  now += 1000;
  click("Back");
  doubleClick("Send to Claude", "Analyze");
  expect(ask).toHaveBeenCalledTimes(1);
  doubleClick("Analyze", "Cancel");
  expect(await screen.findByText("Class")).toBeVisible();
  expect(ask).toHaveBeenCalledTimes(2);
  fireEvent.click(button("Close"), { detail: 2 });
  fireEvent.click(button("Back"), { detail: 2 });
  expect(screen.getByText("Class")).toBeVisible();
  vi.restoreAllMocks();
});

it("keeps preferences, answers and found tasks through Resume, Back and Next", async () => {
  ask.mockResolvedValueOnce(reply('["Date?"]'));
  const view = mount();
  fireEvent.click(await method());
  fireEvent.change(screen.getByLabelText(t("section")), { target: { value: "101" } });
  click("Next");
  click("Send to Claude");
  await screen.findByText("Date?");
  fill("Friday");
  click("Analyze");
  await screen.findByText("Class");
  view.unmount();
  mount();
  click("Resume");
  click("Back");
  const texts = previews();
  click("Back");
  click("Next");
  expect(previews()).toEqual(texts);
  for (const part of ["section 101", "Date?", "Friday"]) expect(texts[1]).toContain(part);
  click("Show found tasks");
  expect(screen.getByText("Class")).toBeVisible();
  expect(ask).toHaveBeenCalledTimes(2);
});

it("does not store or offer a paid answer without tasks", async () => {
  ask.mockResolvedValueOnce(reply("[]")).mockResolvedValueOnce(reply("[]"));
  mount();
  await consent();
  click("Send to Claude");
  expect(await screen.findByText(t("noDraftsFound"))).toBeVisible();
  expect(loadUnfinished("student")?.paid).toBeUndefined();
  click("Back");
  expect(screen.queryByRole("button", { name: "Show found tasks" })).toBeNull();
  click("Send to Claude");
  await screen.findByText("Class");
  expect(ask).toHaveBeenCalledTimes(3);
});
