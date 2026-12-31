import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { useEffect, useRef, useState } from "react";
import { Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { LookProvider } from "../src/components/LookProvider";
import { TaskDialog } from "../src/components/TaskDialog";
import i18n from "../src/i18n";
import { PlanPage } from "../src/pages/PlanPage";
import { ReminderPage } from "../src/pages/ReminderPage";
import { buildPrompt } from "../src/app/changePrompt";
import { clearAuth, loadReminders, pauseTaskSync, resumeTaskSync, setAuth } from "../src/app/storage";
import { newOneTimeTask } from "../src/app/tasks";
import type { Reminder, Task } from "../src/types";
import { readQuestion, renderWithProviders } from "./test-utils";

const toast = vi.fn();
const visibility = vi.fn();
const save = vi.fn();
let copied = "";
const page: { replace: (tasks: Task[]) => void; hidden?: Task[] } = { replace: () => {} };
const live = (id: string, fields: Partial<Task> = {}): Task => ({ ...newOneTimeTask(null, id), id, ...fields });
const goal = live("goal", { title: "Get a job", horizon: "DIRECTION" });

function Plan({ initial, ensure }: { initial: Task[]; ensure?: () => Promise<boolean> }) {
  const [tasks, render] = useState(initial);
  const latest = useRef(tasks);
  const replace = (next: Task[]) => { latest.current = next; render(next); };
  useEffect(() => { page.replace = replace; });
  return <><output data-testid="state">{JSON.stringify(useLocation().state)}</output>
    <PlanPage tasks={tasks} getTasks={() => page.hidden ?? latest.current} setTasks={next => { save(next); replace(next); }} ensureTasksLoaded={ensure}
      showToast={toast} onTaskDialogVisibilityChange={visibility}/></>;
}
const mount = (initial: Task[] = [], ensure?: () => Promise<boolean>) => renderWithProviders(<Plan initial={initial} ensure={ensure}/>);
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const words = () => screen.getByRole("textbox", { name: "What do you want to add or change?" });
function openWindow() {
  click("Add or change with AI");
  fireEvent.click(screen.getByRole("menuitem", { name: "Anything else" }));
}
async function toAnswer(withTasks = false) {
  openWindow();
  fireEvent.change(words(), { target: { value: "Plan my week" } });
  if (withTasks) {
    await waitFor(() => expect(screen.getByRole("checkbox", { name: "Let the AI see my open tasks" })).toBeEnabled());
    fireEvent.click(screen.getByRole("checkbox", { name: "Let the AI see my open tasks" }));
  }
  click("Next");
  click("Copy");
  await screen.findByRole("button", { name: "Copied" });
  click("I have the answer");
}
function paste(changes: unknown[], list?: string) {
  fireEvent.change(screen.getByRole("textbox", { name: "The AI's last answer" }), { target: { value: JSON.stringify({ list, changes }) } });
  click("Check the answer");
}
const add = (title: string, fields = {}) => ({ action: "add", title, ...fields });
const box = (title: string) => screen.getByRole("checkbox", { name: "Add " + title });

beforeEach(async () => {
  localStorage.clear();
  vi.clearAllMocks();
  page.hidden = undefined;
  copied = "";
  resumeTaskSync();
  setAuth("ann", "USER");
  await i18n.changeLanguage("en");
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2027-01-04T12:00"));
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async (text: string) => { copied = text; } } });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); clearAuth(); });

it("goes from words to three new tasks in one save", async () => {
  mount();
  await toAnswer();
  expect(copied).toContain("Plan my week");
  paste([add("Finish my applications", { ref: "N1", section: "horizon" }), add("Ask for a letter", { date: "2027-01-05", parent: "N1" }),
    add("Gym", { date: "2027-01-04", startTime: "18:00", repeat: { every: "week", weekdays: [1, 3] } })]);
  expect(screen.getByRole("status")).toHaveTextContent("Add 3");
  expect(screen.getByRole("button", { name: /Ask for a letter/ })).toHaveTextContent("Jan 5 · Supports Finish my applications");
  expect(screen.getByRole("button", { name: /Gym/ })).toHaveTextContent("Weekly · Mon, Wed");
  expect(save).not.toHaveBeenCalled();
  const confirm = screen.getByRole("button", { name: "Add 3 tasks" });
  fireEvent.click(confirm);
  fireEvent.click(confirm);
  expect(save).toHaveBeenCalledTimes(1);
  expect(save.mock.calls[0][0]).toHaveLength(3);
  expect(toast).toHaveBeenCalledWith("Added 3 tasks.", "success");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(screen.getByRole("button", { name: "Add or change with AI" })).toHaveFocus();
  openWindow();
  expect(words()).toHaveValue("");
});

it("saves nothing when the window is closed at any step, and keeps the words and the step", async () => {
  const view = mount([goal]);
  await toAnswer(true);
  paste([add("One")]);
  click("Close");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(save).not.toHaveBeenCalled();
  view.unmount();
  mount([goal]);
  openWindow();
  expect(await screen.findByRole("checkbox", { name: "Add One" })).toBeChecked();
  click("Back");
  expect(screen.getByRole("textbox", { name: "The AI's last answer" })).toHaveValue(JSON.stringify({ changes: [add("One")] }));
  const list = /"list": "(\w+)"/.exec(copied)![1];
  paste([add("Step", { parent: "T1" })], list);
  expect(box("Step")).toBeChecked();
  click("Back");
  click("Back");
  expect(screen.getByRole("heading", { name: "Copy this to your AI" })).toBeVisible();
  click("Back");
  expect(words()).toHaveValue("Plan my week");
  click("Next");
  click("Copy");
  await screen.findByRole("button", { name: "Copied" });
  expect(copied).toContain('"list": "' + list + '"');
});

it("asks for the text again on another day, but still takes an answer", async () => {
  mount();
  openWindow();
  fireEvent.change(words(), { target: { value: "Plan my week" } });
  click("Next");
  click("Close");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  vi.setSystemTime(new Date("2027-01-05T12:00"));
  fireEvent.focus(window);
  openWindow();
  expect(words()).toHaveValue("Plan my week");
  click("I have the answer");
  paste([add("One")]);
  expect(box("One")).toBeChecked();
  click("Back");
  click("Back");
  click("Next");
  expect(screen.getByText(/Today is Tuesday, 2027-01-05/)).toBeVisible();
});

it("shows another account nothing of it", async () => {
  const view = mount();
  await toAnswer();
  view.unmount();
  setAuth("bob", "USER");
  mount();
  openWindow();
  expect(words()).toHaveValue("");
});

it("starts over only after a question", async () => {
  mount();
  openWindow();
  expect(screen.queryByRole("button", { name: "Start over" })).toBeNull();
  fireEvent.change(words(), { target: { value: "Plan my week" } });
  click("Start over");
  await readQuestion();
  click("Cancel");
  await waitFor(() => expect(screen.queryByText("Delete your words and start over?")).toBeNull());
  expect(words()).toHaveValue("Plan my week");
  click("Start over");
  await readQuestion();
  fireEvent.click(within(screen.getByRole("dialog", { name: "Delete your words and start over?" })).getByRole("button", { name: "Start over" }));
  await waitFor(() => expect(words()).toHaveValue(""));
  expect(Object.keys(localStorage).some(key => key.includes("text_changes"))).toBe(false);
});

it("offers the task list only when it is complete", async () => {
  let finish!: (ready: boolean) => void;
  const view = mount([goal], () => new Promise(resolve => { finish = resolve; }));
  openWindow();
  fireEvent.change(words(), { target: { value: "Plan my week" } });
  const choice = () => screen.getByRole("checkbox", { name: "Let the AI see my open tasks" });
  expect(choice()).toBeDisabled();
  await act(async () => finish(false));
  expect(choice()).toBeDisabled();
  expect(screen.getByText(/couldn't be loaded completely/)).toBeVisible();
  click("Next");
  click("Copy");
  await screen.findByRole("button", { name: "Copied" });
  expect(copied).not.toContain("Get a job");
  view.unmount();
  localStorage.removeItem(Object.keys(localStorage).find(key => key.includes("text_changes"))!);
  mount([goal], async () => { throw new Error("offline"); });
  openWindow();
  await screen.findByText(/couldn't be loaded completely/);
});

const noChangesYet = "There are no changes in this answer yet. If the AI asked you something, answer it there. Then copy its last answer and paste it here.";
it.each([
  ["Sure!", noChangesYet],
  ["Which meeting?", noChangesYet],
  ['Do you mean "Essay {draft}" or "Essay {final}"? I suggest the first.', noChangesYet],
  ['{"changes":[]}', noChangesYet],
  ['{"changes":[{"action":"add","title":"Draft"}]}\n{"changes":[]}', noChangesYet],
  ['{“changes”: [{“action”: “add”, “title”: “Study”}]}', /can't read this answer/],
  ["{'changes': [{'action': 'add', 'title': 'Study'}]}", /can't read this answer/],
  ['{changes: [{action: "add", title: "Study"}]}', /can't read this answer/],
  ['{"changes":oops}', /can't read this answer/],
  ['{"tasks":[]}', /can't read this answer/],
  ['{ \n "changes":oops}', /can't read this answer/],
  ['{ \n }', /can't read this answer/],
  ['{"changes":[{"action":"add"', /was cut off/],
  [JSON.stringify({ changes: Array(101).fill(add("A")) }), /more than 100 changes/]])("refuses %s with the reason", async (text, reason) => {
  mount();
  await toAnswer();
  fireEvent.change(screen.getByRole("textbox", { name: "The AI's last answer" }), { target: { value: text } });
  click("Check the answer");
  expect(screen.getByRole("alert")).toHaveTextContent(reason);
});

it("reviews the final changes in a pasted conversation that starts with the copied prompt", async () => {
  mount();
  await toAnswer();
  expect(copied).toBe(buildPrompt("Plan my week", "2027-01-04", undefined, "copy"));
  const conversation = [
    copied,
    "AI: Which essay should I plan for? I suggest the draft.",
    "Me: The draft.",
    "AI: I will add Essay draft. Is that right?",
    "Me: Yes.",
    JSON.stringify({ changes: [add("Essay draft")] }),
  ].join("\n\n");
  fireEvent.change(screen.getByRole("textbox", { name: "The AI's last answer" }), { target: { value: conversation } });
  click("Check the answer");
  expect(screen.getByRole("status")).toHaveTextContent("Add 1");
  expect(screen.getAllByRole("listitem")).toHaveLength(1);
  expect(box("Essay draft")).toBeChecked();
});

it("shows what needs attention first and accepts it once it is corrected", async () => {
  mount([live("milk", { title: "Buy milk" })]);
  await toAnswer();
  paste([add("Fine"), add("Call", { startTime: "18:00", color: "red" }), add("Buy milk"), { action: "rename", task: "T1" }]);
  const items = screen.getAllByRole("listitem").map(item => item.textContent);
  expect(items[0]).toContain("Call");
  expect(items[0]).toContain("Start time needs a date.");
  expect(items[0]).toContain('TaskTide doesn\'t know "color".');
  expect(items[1]).toContain("You may already have this task.");
  expect(items[2]).toContain("TaskTide can't do this: rename");
  expect(items[3]).toContain("Fine");
  expect(screen.getByRole("status")).toHaveTextContent("Add 1");
  expect(box("Call")).toBeDisabled();
  expect(box("Buy milk")).toBeEnabled();
  expect(box("Buy milk")).not.toBeChecked();
  fireEvent.click(box("Buy milk"));
  expect(screen.getByRole("status")).toHaveTextContent("Add 2");
  click(/^Call/);
  click("Edit: Call");
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(box("Call")).toBeChecked());
  expect(screen.getAllByRole("listitem")[0]).toHaveTextContent("Call");
  click("Add 3 tasks");
  expect(save.mock.calls[0][0].map((task: Task) => task.title)).toEqual(["Buy milk", "Fine", "Call", "Buy milk"]);
});

it("edits a repeating row without asking for one day or all days", async () => {
  mount();
  await toAnswer();
  paste([add("Gym", { date: "2027-01-04", repeat: { every: "week" } })]);
  click(/^Gym/);
  click("Edit: Gym");
  fireEvent.change(screen.getByRole("textbox", { name: "Task name" }), { target: { value: "Swim" } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(box("Swim")).toBeChecked());
  click("Add 1 task");
  expect(save.mock.calls[0][0][0]).toMatchObject({ title: "Swim", type: "RECURRING", trackCompletion: false });
});

it("blocks a step while its bigger task is unticked and lets the editor choose another one", async () => {
  mount([goal]);
  await toAnswer();
  paste([add("Big", { ref: "N1", section: "horizon" }), add("Step", { parent: "N1" })]);
  fireEvent.click(box("Big"));
  expect(box("Step")).toBeDisabled();
  expect(screen.getByText('Its bigger task "Big" isn\'t being added.')).toBeVisible();
  expect(screen.getByRole("button", { name: "Add 0 tasks" })).toBeDisabled();
  fireEvent.click(box("Big"));
  expect(box("Step")).toBeChecked();
  fireEvent.click(box("Big"));
  click(/^Step/);
  click("Edit: Step");
  click("More");
  fireEvent.mouseDown(screen.getByRole("combobox", { name: "Supports (optional)" }));
  expect(screen.queryByRole("option", { name: "Big" })).toBeNull();
  fireEvent.click(screen.getByRole("option", { name: "Get a job" }));
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(box("Step")).toBeChecked());
  click("Add 1 task");
  expect(save.mock.calls[0][0][1]).toMatchObject({ title: "Step", parentId: "goal" });
});

it("says when the answer belongs to an older list and does not link to it", async () => {
  mount([goal]);
  await toAnswer(true);
  paste([add("Step", { parent: "T1" }), add("Other")], "zzzz");
  expect(screen.getByText(/doesn't belong to the list you copied last/)).toBeVisible();
  expect(screen.getByText(/comes from another list/)).toBeVisible();
  click("Add 1 task");
  expect(save.mock.calls[0][0].map((task: Task) => [task.title, task.parentId ?? null])).toEqual([["Get a job", null], ["Other", null]]);
});

it("checks everything again before saving", async () => {
  mount([goal]);
  await toAnswer(true);
  paste([add("Step", { parent: "T1" }), add("Other")], /"list": "(\w+)"/.exec(copied)![1]);
  page.hidden = [];
  click("Add 2 tasks");
  expect(save).not.toHaveBeenCalled();
  expect(screen.getByText(/Your tasks have changed in the meantime/)).toBeVisible();
  act(() => page.replace([]));
  page.hidden = undefined;
  expect(box("Step")).toBeDisabled();
  click("Add 1 task");
  expect(save.mock.calls[0][0].map((task: Task) => task.title)).toEqual(["Other"]);
});

it("saves nothing into another account", async () => {
  mount();
  await toAnswer();
  paste([add("One")]);
  pauseTaskSync();
  click("Add 1 task");
  expect(save).not.toHaveBeenCalled();
  expect(screen.getByText("The account changed, so nothing was saved.")).toBeVisible();
});

it("shows five rows of a group and one open row at a time", async () => {
  mount();
  await toAnswer();
  paste(Array.from({ length: 40 }, (_, index) => add("Task " + index, { note: "Note " + index })));
  expect(screen.getAllByRole("listitem")).toHaveLength(5);
  click("Show all 40");
  expect(screen.getAllByRole("listitem")).toHaveLength(40);
  click("Task 1 Anytime");
  expect(screen.getByText("Note 1")).toBeVisible();
  click("Task 2 Anytime");
  expect(screen.queryByText("Note 1")).toBeNull();
  expect(screen.getByText("Note 2")).toBeVisible();
});

it("says when copying fails", async () => {
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async () => { throw new Error("no"); } } });
  mount();
  openWindow();
  fireEvent.change(words(), { target: { value: "Plan my week" } });
  click("Next");
  click("Copy");
  await screen.findByText(/Copying didn't work/);
});

const reminder: Reminder = { id: "r", title: "Bring back the bike", content: "Ask Sam", emergency: 3, done: false, createdAt: "2027-01-01", updatedAt: "2027-01-01" };
const reminders = vi.fn();
const mountReminders = (tasks: Task[] = []) => renderWithProviders(<Routes>
  <Route path="/reminders" element={<ReminderPage reminders={[reminder]} setReminders={reminders}/>}/>
  <Route path="/" element={<Plan initial={tasks}/>}/>
</Routes>, "/reminders");

it("returns to Up Next in Clean when Add to Plan opened the window without a button", async () => {
  localStorage.setItem("tasktide_plan_view_v1", "clean");
  renderWithProviders(<LookProvider><Routes>
    <Route path="/reminders" element={<ReminderPage reminders={[reminder]} setReminders={reminders}/>}/>
    <Route path="/" element={<Plan initial={[]}/>}/>
  </Routes></LookProvider>, "/reminders");
  click("Actions for Bring back the bike");
  click("Add to Plan");
  expect(words()).toHaveValue("Bring back the bike\n\nAsk Sam");
  click("Close");
  await waitFor(() => expect(document.getElementById("heading-next")).toHaveFocus());
  expect(document.getElementById("ai-changes")).toBeNull();
});

it("starts with the title and text of a reminder and leaves the reminder alone", async () => {
  mountReminders();
  click("Actions for Bring back the bike");
  click("Add to Plan");
  expect(words()).toHaveValue("Bring back the bike\n\nAsk Sam");
  expect(reminders).not.toHaveBeenCalled();
  expect(screen.getByTestId("state")).toHaveTextContent("null");
  expect(screen.queryByText("Replace what you started?")).toBeNull();
  expect(visibility).toHaveBeenLastCalledWith(true);
});

it.each([["Replace", "Bring back the bike\n\nAsk Sam"], ["Keep what I started", "Plan my week"]])("asks before a reminder replaces unfinished words: %s", async (choice, expected) => {
  const view = mount();
  openWindow();
  fireEvent.change(words(), { target: { value: "Plan my week" } });
  view.unmount();
  mountReminders();
  click("Actions for Bring back the bike");
  click("Add to Plan");
  expect(screen.getByText("You already wrote: Plan my week")).toBeVisible();
  await readQuestion();
  click(choice);
  await waitFor(() => expect(screen.queryByText("Replace what you started?")).toBeNull());
  expect(words()).toHaveValue(expected);
});

it("frees a step from a bigger task that is not added by saving it without one", async () => {
  mount();
  await toAnswer();
  paste([add("Big", { ref: "N1", section: "horizon" }), add("Step", { parent: "N1" }),
    add("A", { ref: "A", section: "horizon", parent: "B" }), add("B", { ref: "B", section: "horizon", parent: "A" })]);
  fireEvent.click(box("Big"));
  for (const title of ["Step", "A"]) {
    click(new RegExp("^" + title + "(?!dd)"));
    click("Edit: " + title);
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(box(title)).toBeChecked());
  }
  expect(box("B")).toBeChecked();
  click("Add 3 tasks");
  expect(save.mock.calls[0][0].map((task: Task) => [task.title, !!task.parentId])).toEqual([["Step", false], ["A", false], ["B", true]]);
});

it("keeps a time without a day until the day is added", async () => {
  mount();
  await toAnswer();
  paste([add("Call", { startTime: "18:00" })]);
  expect(screen.getByRole("button", { name: /^Call/ })).toHaveTextContent("6:00 PM");
  click(/^Call/);
  click("Edit: Call");
  click("Today");
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(box("Call")).toBeChecked());
  click("Add 1 task");
  expect(save.mock.calls[0][0][0]).toMatchObject({ date: "2027-01-04", startTime: "18:00" });
});

it("ignores the second tap of a double tap on the button that changed", async () => {
  mount();
  await toAnswer();
  await readQuestion();
  paste([add("One")]);
  fireEvent.click(screen.getByRole("button", { name: "Add 1 task" }), { detail: 2 });
  expect(save).not.toHaveBeenCalled();
  await readQuestion();
  fireEvent.click(screen.getByRole("button", { name: "Add 1 task" }), { detail: 1 });
  expect(save).toHaveBeenCalledTimes(1);
});

it("keeps corrections when going back to the same answer", async () => {
  mount();
  await toAnswer();
  paste([add("One"), add("Two")]);
  fireEvent.click(box("Two"));
  click("Back");
  click("Check the answer");
  expect(box("Two")).not.toBeChecked();
  click("Back");
  paste([add("Two")]);
  expect(box("Two")).toBeChecked();
});

it("keeps the bigger task when another problem is corrected", async () => {
  mount();
  await toAnswer();
  paste([add("Big", { ref: "N1", section: "horizon" }), add("Call", { startTime: "18:00", parent: "N1" })]);
  click(/^Call/);
  click("Edit: Call");
  click("Today");
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(box("Call")).toBeChecked());
  click("Add 2 tasks");
  const [big, call] = save.mock.calls[0][0];
  expect(call.parentId).toBe(big.id);
});

it("unticks a task that arrived while the answer was open again, but keeps one ticked on purpose", async () => {
  mount([live("old", { title: "Old one" })]);
  await toAnswer();
  paste([add("Buy milk"), add("Old one")]);
  fireEvent.click(box("Old one"));
  click("Back");
  act(() => page.replace([live("old", { title: "Old one" }), live("milk", { title: "Buy milk" })]));
  click("Check the answer");
  expect(box("Buy milk")).not.toBeChecked();
  expect(box("Old one")).toBeChecked();
});

it("ticks a possible duplicate once it is edited", async () => {
  mount([live("milk", { title: "Buy milk" })]);
  await toAnswer();
  paste([add("Buy milk")]);
  click(/^Buy milk/);
  click("Edit: Buy milk");
  fireEvent.change(screen.getByRole("textbox", { name: "Task name" }), { target: { value: "Buy oat milk" } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(box("Buy oat milk")).toBeChecked());
});

it("leaves the tasks out when they cannot be loaded, even if they were chosen before", async () => {
  const view = mount([goal]);
  await toAnswer(true);
  click("Back");
  click("Back");
  view.unmount();
  mount([goal], async () => false);
  openWindow();
  await screen.findByText(/couldn't be loaded completely/);
  click("Next");
  click("Copy");
  await screen.findByRole("button", { name: "Copied" });
  expect(copied).not.toContain("Get a job");
});

it("does not ask when a reminder brings the same words again", async () => {
  const view = mountReminders();
  click("Actions for Bring back the bike");
  click("Add to Plan");
  fireEvent.change(words(), { target: { value: "x" } });
  fireEvent.change(words(), { target: { value: "Bring back the bike\n\nAsk Sam" } });
  view.unmount();
  mountReminders();
  click("Actions for Bring back the bike");
  click("Add to Plan");
  expect(screen.queryByText("Replace what you started?")).toBeNull();
});

it("does not warn about its own tasks while the window closes", async () => {
  mount();
  await toAnswer();
  paste([add("One")]);
  click("Add 1 task");
  expect(save).toHaveBeenCalledTimes(1);
  expect(screen.queryByText("You may already have this task.")).toBeNull();
});

it("says when saving fails and lets the user try again", async () => {
  mount();
  await toAnswer();
  paste([add("One")]);
  save.mockImplementationOnce(() => { throw new Error("full"); });
  click("Add 1 task");
  expect(screen.getByText(/couldn't be saved/)).toBeVisible();
  click("Add 1 task");
  expect(save.mock.calls[1][0]).toHaveLength(1);
});

it("shows a title as Plan will show it", async () => {
  mount();
  await toAnswer();
  paste([add("[Call the bank](https://example.org)"), add("**Pay** rent")]);
  expect(screen.getByRole("button", { name: /\[Call the bank\]\(https:\/\/example.org\)/ })).toBeVisible();
  expect((await screen.findByText("Pay")).closest("strong")?.tagName).toBe("STRONG");
});

it("shows a row that turns out to be a duplicate, also beyond the fifth", async () => {
  mount();
  await toAnswer();
  paste(Array.from({ length: 8 }, (_, index) => add("Task " + index)));
  act(() => page.replace([live("same", { title: "Task 6" })]));
  expect(screen.getAllByRole("listitem")).toHaveLength(6);
  expect(screen.getByText("You may already have this task.")).toBeVisible();
});

it("refuses its own text for the AI", async () => {
  mount();
  await toAnswer();
  fireEvent.change(screen.getByRole("textbox", { name: "The AI's last answer" }), { target: { value: copied } });
  click("Check the answer");
  expect(screen.getByRole("alert")).toHaveTextContent("This is the text for the AI, not its answer.");
});

it("opens the syllabus import from Plan", async () => {
  mount();
  click("Add or change with AI");
  fireEvent.click(screen.getByRole("menuitem", { name: "Course syllabus" }));
  await screen.findByRole("dialog");
  expect(visibility).toHaveBeenLastCalledWith(true);
});

it("still saves in the editor what it accepted before", () => {
  const onSave = vi.fn();
  const task = live("a", { type: "RECURRING", date: undefined, beginDate: "2027-01-04", startTime: "18:00:00", endTime: "19:00:00",
    recurrence: { frequency: "DAILY", interval: 1, until: "2026-01-01" } });
  renderWithProviders(<TaskDialog open mode="edit" unsaved task={task} defaultDateYmd="2027-01-04" onClose={() => {}} onSave={onSave}/>);
  click("Save");
  expect(onSave).toHaveBeenCalledTimes(1);
});

const code = () => /"list": "(\w+)"/.exec(copied)![1];
it("reviews the eight changes of the example and restores only the deletion after leaving", async () => {
  const tasks = Array.from({ length: 12 }, (_, index): Task => ({
    ...newOneTimeTask("2027-01-04", "Item " + (index + 1)), id: String(index + 1).padStart(2, "0"),
  }));
  tasks[3].description = "Old note";
  tasks[6] = { ...tasks[6], type: "RECURRING", date: undefined, endDate: undefined, recurrence: { frequency: "WEEKLY", weekdays: [1] } };
  tasks[4].parentId = tasks[11].id;
  const view = mount(tasks);
  await toAnswer(true);
  paste([add("Finish my applications", { ref: "N1", section: "horizon", priority: 2 }),
    add("Ask for a reference letter", { date: "2027-01-05", parent: "N1" }),
    add("Gym", { date: "2027-01-04", startTime: "18:00", endTime: "19:00", repeat: { every: "week", weekdays: [1, 3], until: "2027-04-30" } }),
    { action: "edit", task: "T4", set: { date: "2027-01-05" }, addNote: "The closest shop is closed" },
    { action: "editDay", task: "T7", day: "2027-01-11", set: { startTime: "19:00" } },
    { action: "skipDay", task: "T7", day: "2027-01-18" }, { action: "finish", task: "T9" }, { action: "delete", task: "T12" }], code());
  expect(screen.getByRole("status")).toHaveTextContent("Add 3 · Change 4 · Delete 1");
  expect(screen.getByText("Date: Jan 4 → Jan 5")).toBeVisible();
  expect(screen.getByText(/The closest shop is closed/)).toBeVisible();
  expect(screen.queryByText(/Old note/)).toBeNull();
  expect(screen.getByText("Skip Mon, Jan 18")).toBeVisible();
  expect(screen.getByText("Only Mon, Jan 11")).toBeVisible();
  click("Apply 8 changes");
  const dialog = within(screen.getByRole("dialog", { name: "Delete this task?" }));
  expect(dialog.getByText("Item 12")).toBeVisible();
  expect(dialog.getByText("Jan 4")).toBeVisible();
  expect(dialog.getByText("You can restore them for 1 hour.")).toBeVisible();
  expect(dialog.getByText(/1 step is kept/)).toBeVisible();
  expect(dialog.getByText("The other 7 changes are applied too.")).toBeVisible();
  expect(dialog.getByRole("button", { name: "Cancel" })).toHaveFocus();
  click("Cancel");
  expect(save).not.toHaveBeenCalled();
  await waitFor(() => expect(screen.queryByText("Delete this task?")).toBeNull());
  click("Apply 8 changes");
  const confirm = screen.getByRole("button", { name: "Delete and apply" });
  fireEvent.click(confirm);
  fireEvent.click(confirm);
  expect(save).toHaveBeenCalledTimes(1);
  const result: Task[] = save.mock.calls[0][0];
  expect(result).toHaveLength(14);
  expect(result[3]).toMatchObject({ date: "2027-01-05", description: "Old note\nThe closest shop is closed" });
  expect(result[6].occurrenceOverrides).toMatchObject({ "2027-01-11": { startTime: "19:00" }, "2027-01-18": { deleted: true } });
  expect(result[8].completedAt).toBeTruthy();
  expect(result[12].parentId).toBe(result[11].id);
  expect(result[13].recurrence?.until).toBe("2027-04-30");
  expect(toast).toHaveBeenCalledWith("Added 3 · Changed 4 · Deleted 1", "success", expect.objectContaining({ durationMs: 5000, actionLabel: "Undo deleting" }));
  view.unmount();
  page.hidden = [...result, goal];
  toast.mock.calls[0][2].onAction();
  expect(save.mock.calls[1][0]).toEqual(expect.arrayContaining([...result, goal, expect.objectContaining({ title: "Item 12" })]));
});

it("corrects a series edit from the proposed result, keeps it across Back and skips the scope question", async () => {
  const task = { ...newOneTimeTask("2027-01-04", "Run"), type: "RECURRING" as const, date: undefined, endDate: undefined,
    recurrence: { frequency: "DAILY" as const, interval: 1, until: null } };
  mount([task]);
  await toAnswer(true);
  paste([{ action: "edit", task: "T1", set: { title: "Walk", wrong: 1 } }, { action: "skipDay", task: "T1", day: "2027-01-05" }], code());
  click(/^Run Change/);
  click("Edit: Run");
  const title = screen.getByRole("textbox", { name: "Task name" });
  expect(title).toHaveValue("Walk");
  fireEvent.change(title, { target: { value: "Swim" } });
  click("Save");
  await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Change 2"));
  expect(screen.getByText("Title: Run → Swim")).toBeVisible();
  fireEvent.click(screen.getByRole("checkbox", { name: /Skip.*Run|Skip.*Swim/ }));
  click("Back");
  click("Check the answer");
  click("Apply 1 change");
  expect(save.mock.calls[0][0]).toHaveLength(1);
  expect(save.mock.calls[0][0][0]).toMatchObject({ title: "Swim", occurrenceOverrides: {} });
});

it("shows live values, asks again on a second update and blocks a late change at Confirm", async () => {
  mount([goal]);
  await toAnswer(true);
  const current = { ...goal, title: "New goal", updatedAt: "v2" };
  act(() => page.replace([current]));
  paste([{ action: "edit", task: "T1", set: { title: "Offer" } }], code());
  const checkbox = () => screen.getByRole("checkbox", { name: /Change New goal/ });
  expect(screen.getByText("Title: New goal → Offer")).toBeVisible();
  expect(screen.getByText("This task has changed since you copied the list.")).toBeVisible();
  expect(checkbox()).not.toBeChecked();
  checkbox().focus();
  fireEvent.click(checkbox());
  expect(checkbox()).toHaveFocus();
  expect(screen.getByRole("heading", { name: "Please check (1)" })).toBeVisible();
  expect(checkbox()).toBeChecked();
  act(() => page.replace([{ ...current, updatedAt: "v3" }]));
  expect(checkbox()).not.toBeChecked();
  fireEvent.click(checkbox());
  page.hidden = [{ ...current, title: "Live goal", updatedAt: "v4" }];
  click("Apply 1 change");
  expect(save).not.toHaveBeenCalled();
  expect(screen.getByText(/Your tasks have changed in the meantime/)).toBeVisible();
  expect(screen.getByText("Title: Live goal → Offer")).toBeVisible();
  expect(screen.getByRole("checkbox", { name: "Change Live goal" })).not.toBeChecked();
});

it("checks live versions between the windows and lists exactly the selected deletions", async () => {
  const tasks = [live("A"), live("B"), live("C")];
  mount(tasks);
  await toAnswer(true);
  paste(tasks.map((_, index) => ({ action: "delete", task: "T" + (index + 1) })), code());
  fireEvent.click(screen.getByRole("checkbox", { name: "Delete B" }));
  click("Apply 2 changes");
  const dialog = within(screen.getByRole("dialog", { name: "Delete these 2 tasks?" }));
  expect(dialog.getByText("A")).toBeVisible();
  expect(dialog.getByText("C")).toBeVisible();
  expect(dialog.queryByText("B")).toBeNull();
  act(() => page.replace([{ ...tasks[0], updatedAt: "changed" }, ...tasks.slice(1)]));
  click("Delete and apply");
  expect(save).not.toHaveBeenCalled();
  await screen.findByText(/Your tasks have changed in the meantime/);
  expect(await screen.findByRole("checkbox", { name: "Delete A" })).not.toBeChecked();
});

it("waits for the list and explains an unavailable task", async () => {
  const view = mount([goal]);
  await toAnswer(true);
  view.unmount();
  let finish!: (value: boolean) => void;
  mount([], () => new Promise(resolve => { finish = resolve; }));
  openWindow();
  fireEvent.change(screen.getByRole("textbox", { name: "The AI's last answer" }), { target: { value: JSON.stringify({
    list: code(), changes: [{ action: "finish", task: "T1" }] }) } });
  expect(screen.getByRole("button", { name: "Check the answer" })).toBeDisabled();
  await act(async () => finish(false));
  click("Check the answer");
  expect(screen.getByText(/isn't loaded right now/)).toBeVisible();
});

it("separates no task list from a wrong code", async () => {
  mount([goal]);
  await toAnswer();
  paste([{ action: "delete", task: "T1" }, add("New")]);
  expect(screen.getByText(/AI couldn't see your tasks/)).toBeVisible();
  expect(screen.getAllByRole("listitem")).toHaveLength(1);
});

it("reviews and applies a reopening in Chinese", async () => {
  mount([{ ...goal, completedAt: "2027-01-03" }]);
  await toAnswer(true);
  await act(async () => { await i18n.changeLanguage("zh"); });
  fireEvent.change(screen.getByRole("textbox", { name: "AI 的最后一条回答" }), { target: { value: JSON.stringify({
    list: code(), changes: [{ action: "reopen", task: "T1" }] }) } });
  click("检查回答");
  expect(screen.getByRole("checkbox", { name: "重新打开 Get a job" })).toBeChecked();
  click("应用 1 项更改");
  expect(save.mock.calls[0][0][0].completedAt).toBeNull();
  expect(toast).toHaveBeenCalledWith("已修改 1 项", "success");
});

it("shows losses, truncates the note only when closed, and leaves unchanged values out", async () => {
  const dated = { ...newOneTimeTask("2027-01-04", "Trip"), startTime: "09:00", endTime: "10:00", location: "Town" };
  const note = "a".repeat(150) + " last word";
  mount([dated]);
  await toAnswer(true);
  paste([{ action: "edit", task: "T1", set: { date: null, location: "Town", note } }], code());
  expect(screen.getByText("Time: 9:00 AM – 10:00 AM → none")).toBeVisible();
  expect(screen.queryByText(/^Section:/)).toBeNull();
  expect(screen.queryByText(/Location:/)).toBeNull();
  expect(screen.queryByText(/last word/)).toBeNull();
  click(/^Trip Change/);
  expect(screen.getByText(/last word/)).toBeVisible();
});

it("keeps all attention rows visible and limits the ready changes and deletions independently", async () => {
  const tasks = Array.from({ length: 18 }, (_, i) => live("Task" + String(i + 1).padStart(2, "0")));
  mount(tasks);
  await toAnswer(true);
  paste(tasks.map((_, i) => ({ action: i < 12 ? "finish" : "delete", task: "T" + (i + 1), ...(i < 6 && { extra: 1 }) })), code());
  expect(screen.getAllByRole("listitem")).toHaveLength(16);
  expect(screen.getAllByRole("button", { name: "Show all 6" })).toHaveLength(2);
  click(/^Task07 Finish/);
  expect(screen.queryByRole("button", { name: "Edit: Task07" })).toBeNull();
  click(/^Task13 Delete/);
  expect(screen.queryByRole("button", { name: "Edit: Task13" })).toBeNull();
});

it("does not count steps moved to another parent as left behind by a deletion", async () => {
  const tasks = [live("A", { horizon: "DIRECTION" }), live("B", { parentId: "A" }), live("C", { horizon: "HORIZON" })];
  mount(tasks);
  await toAnswer(true);
  paste([{ action: "edit", task: "T2", set: { parent: "T3" } }, { action: "delete", task: "T1" }], code());
  expect(screen.getByText("Bigger task: A → C")).toBeVisible();
  click("Apply 2 changes");
  expect(screen.queryByText(/1 step is kept/)).toBeNull();
  expect(screen.getByText("The other change is applied too.")).toBeVisible();
});

it("keeps the checkbox and map provider shown by the series editor", async () => {
  mount([{ ...newOneTimeTask("2027-01-04", "Gym"), location: "Hall" }]);
  await toAnswer(true);
  paste([{ action: "edit", task: "T1", set: { repeat: { every: "day" }, needsTicking: true } }], code());
  click(/^Gym Change/);
  click("Edit: Gym");
  expect(screen.getByRole("checkbox", { name: "I need to tick this off" })).toBeChecked();
  fireEvent.mouseDown(screen.getByText("Google Maps"));
  fireEvent.click(screen.getByRole("option", { name: "Apple Maps" }));
  click("Save");
  await screen.findByText("Map Provider: Google Maps → Apple Maps");
  fireEvent.click(await screen.findByRole("button", { name: "Apply 1 change" }));
  expect(save.mock.calls[0][0][0]).toMatchObject({ trackCompletion: true, mapProvider: "apple" });
});

it("shows named priorities before and after a numeric edit", async () => {
  mount([live("A", { emergency: 3 })]);
  await toAnswer(true);
  paste([{ action: "edit", task: "T1", set: { priority: 1 } }], code());
  await screen.findByText("Priority: Normal → Urgent");
  click("Apply 1 change");
  await waitFor(() => expect(save.mock.calls[0][0][0].emergency).toBe(1));
});

it("starts a parent correction with the existing bigger task", async () => {
  mount([live("A", { parentId: goal.id, createdAt: "2000-01-01" }), goal]);
  await toAnswer(true);
  paste([{ action: "edit", task: "T1", set: { parent: "T99", priority: 1 } }], code());
  click(/^A Change/);
  click("Edit: A");
  click("Save");
  await screen.findByRole("button", { name: "Apply 1 change" });
  click("Apply 1 change");
  expect(save.mock.calls[0][0][0].parentId).toBe(goal.id);
});

it("names each day with its year in English and Chinese", async () => {
  const task = { ...newOneTimeTask("2027-01-04", "Run"), type: "RECURRING" as const, recurrence: { frequency: "DAILY" as const } };
  mount([task]);
  await toAnswer(true);
  paste(["editDay", "skipDay", "finish", "reopen"].map((action, i) => ({ action, task: "T1", day: "2028-01-0" + (i+1),
    ...(action === "editDay" && { set: { location: "Park" } }) })), code());
  for (const language of ["en", "zh"]) {
    await act(async () => { await i18n.changeLanguage(language); });
    expect(screen.getAllByRole("checkbox", { name: /2028/ })).toHaveLength(4);
    expect(screen.getAllByRole("button", { name: /Run.*2028/ })).toHaveLength(4);
  }
});

it("heads later changes with the live title while comparing the preceding result", async () => {
  mount([goal]);
  await toAnswer(true);
  paste([{ action: "edit", task: "T1", set: { title: "Offer" } }, { action: "finish", task: "T1" }], code());
  expect(screen.getByRole("checkbox", { name: "Finish Get a job" })).toBeChecked();
});

it("shows the number of single days lost when a series ends", async () => {
  mount([{ ...newOneTimeTask("2027-01-04", "Gym"), type: "RECURRING", recurrence: { frequency: "DAILY" },
    occurrenceOverrides: { "2027-01-04": { completedAt: "2027-01-04" }, "2027-01-05": { description: "Swim", startTime: "10:00" } } }]);
  await toAnswer(true);
  paste([{ action: "edit", task: "T1", set: { repeat: null, date: "2027-01-06" } }], code());
  expect(screen.getByText("Changes and ticks on 2 single days are lost.")).toBeVisible();
});

it("names both undated sections and counts only open steps before deleting", async () => {
  const a = live("A", { horizon: "HORIZON" });
  const b = live("B", { horizon: "DIRECTION" });
  mount([a, b, live("C", { parentId: "A", completedAt: "2027-01-03" }), live("D", { parentId: "A" })]);
  await toAnswer(true);
  paste([{ action: "delete", task: "T1" }, { action: "delete", task: "T2" }], code());
  click("Apply 2 changes");
  const dialog = within(screen.getByRole("dialog", { name: "Delete these 2 tasks?" }));
  expect(dialog.getByText("On the Horizon")).toBeVisible();
  expect(dialog.getByText("Long-Term Direction")).toBeVisible();
  expect(dialog.getByText(/1 step is kept/)).toBeVisible();
  expect(dialog.getByText("You can restore them for 1 hour.")).toBeVisible();
});

it("groups both dates and times in old and new ranges", async () => {
  mount([{ ...newOneTimeTask("2027-01-04", "Trip"), endDate: "2027-01-05", startTime: "18:00", endTime: "19:00" }]);
  await toAnswer(true);
  paste([{ action: "edit", task: "T1", set: { date: "2027-01-06", startTime: "18:30" } }], code());
  expect(screen.getByText(/Date: Jan 4\s*–\s*5 → Jan 6\s*–\s*7/)).toBeVisible();
  expect(screen.getByText("Time: 6:00 PM – 7:00 PM → 6:30 PM – 7:00 PM")).toBeVisible();
});

it("copies complete repeat instructions and introduces all available actions", async () => {
  mount([goal]);
  await toAnswer(true);
  expect(copied.split("\n")[0]).toMatch(/add.*chang/i);
  expect(copied).toMatch(/complete repeat[^\n]*interval[^\n]*until/i);
  expect(copied.indexOf("Use no other actions")).toBeGreaterThan(copied.indexOf('{"action":"delete"'));
  for (const rule of ["Use only the names in this list", "Send only the fields that change", "Never delete unless I asked",
    "To skip one day of a repeating task use skipDay", "Do not use days or times I did not give"]) expect(copied).toContain(rule);
});

it("shows the time kept on a day before the series time changes", async () => {
  mount([{ ...newOneTimeTask("2027-01-04", "Gym"), type: "RECURRING", recurrence: { frequency: "DAILY" }, startTime: "18:00" }]);
  await toAnswer(true);
  paste([{ action: "editDay", task: "T1", day: "2027-01-11", set: { startTime: "18:00" } },
    { action: "edit", task: "T1", set: { startTime: "20:00" } }], code());
  expect(screen.getByRole("button", { name: /Only Mon, Jan 11.*6:00 PM/ })).toBeVisible();
});

it("shortens an appended note and shows the whole note in details", async () => {
  mount([goal]);
  await toAnswer(true);
  const first = "a".repeat(100);
  paste([{ action: "edit", task: "T1", addNote: first + "\nPriority: unchanged" }], code());
  expect(screen.getByText(new RegExp(first + "…"))).toBeVisible();
  expect(screen.queryByText(/Priority: unchanged/)).toBeNull();
  click(/^Get a job Change/);
  expect(screen.getByText(/Priority: unchanged/)).toBeVisible();
});

it("explains a mismatched code on existing actions when no list was copied", async () => {
  mount([goal]);
  await toAnswer();
  paste([{ action: "delete", task: "T1" }, add("New")], "other");
  expect(screen.getByText(/doesn't belong to the list you copied last/)).toBeVisible();
  expect(screen.queryByText(/AI couldn't see your tasks/)).toBeNull();
});

it("shows the changed field, refusal and deletion window in Chinese", async () => {
  const gym = { ...newOneTimeTask("2027-01-04", "Gym"), type: "RECURRING" as const, recurrence: { frequency: "DAILY" as const } };
  mount([gym, goal]);
  await toAnswer(true);
  paste([{ action: "delete", task: "T1" }, { action: "edit", task: "T2", set: { title: "Offer" } },
    { action: "reopen", task: "T2" }], code());
  await act(async () => { await i18n.changeLanguage("zh"); });
  expect(screen.getByText("标题：Get a job → Offer")).toBeVisible();
  expect(screen.getByText("这个任务还没完成。")).toBeVisible();
  click("应用 2 项更改");
  const dialog = within(screen.getByRole("dialog", { name: "删除这 1 个任务吗？" }));
  expect(dialog.getByText("Gym")).toBeVisible();
  expect(dialog.getByText("每天")).toBeVisible();
  expect(dialog.getByText("1 小时内可以恢复。")).toBeVisible();
  expect(dialog.getByRole("button", { name: "删除并应用" })).toBeEnabled();
});

it("opens the correction editor with the original dates and times for an unreadable date", async () => {
  mount([{ ...newOneTimeTask("2027-01-04", "Shop"), endDate: "2027-01-05", startTime: "09:00", endTime: "10:00" }]);
  await toAnswer(true);
  paste([{ action: "edit", task: "T1", set: { date: "2027-02-30", priority: 1 } }], code());
  expect(screen.queryByText(/^Date:/)).toBeNull();
  click(/^Shop Change/);
  click("Edit: Shop");
  expect(screen.getByLabelText("Begin date")).toHaveValue("2027-01-04");
  expect(screen.getByLabelText("End date")).toHaveValue("2027-01-05");
  expect(screen.getByLabelText("Start Time (Optional)")).toHaveValue("09:00");
  expect(screen.getByLabelText("End Time (Optional)")).toHaveValue("10:00");
});

it("keeps the editor checkbox choice when stopping a series", async () => {
  mount([{ ...newOneTimeTask("2027-01-04", "Class"), type: "RECURRING", trackCompletion: false, recurrence: { frequency: "DAILY" } }]);
  await toAnswer(true);
  paste([{ action: "edit", task: "T1", set: { repeat: null, date: "2027-01-05", needsTicking: false } }], code());
  click(/^Class Change/);
  click("Edit: Class");
  expect(screen.getByRole("checkbox", { name: "I need to tick this off" })).not.toBeChecked();
  click("Save");
  fireEvent.click(await screen.findByRole("button", { name: "Apply 1 change" }));
  expect(save.mock.calls[0][0][0]).toMatchObject({ date: "2027-01-05", trackCompletion: false });
});

it("leaves an existing unchanged day title out of a location change", async () => {
  mount([{ ...newOneTimeTask("2027-01-04", "Gym"), type: "RECURRING", recurrence: { frequency: "DAILY" },
    occurrenceOverrides: { "2027-01-11": { title: "Swim" } } }]);
  await toAnswer(true);
  paste([{ action: "editDay", task: "T1", day: "2027-01-11", set: { title: "Swim", location: "Pool" } }], code());
  expect(screen.getByText("Location: none → Pool")).toBeVisible();
  expect(screen.queryByText(/^Title:/)).toBeNull();
  expect(screen.getByRole("button", { name: /^Swim.*Jan 11/ })).toBeVisible();
});

it("distinguishes a start time from a lone end time in the grouped line", async () => {
  mount([{ ...newOneTimeTask("2027-01-04", "Trip"), startTime: "18:00" }]);
  await toAnswer(true);
  paste([{ action: "edit", task: "T1", set: { startTime: null, endTime: "18:00" } }], code());
  expect(screen.getByText("Time: 6:00 PM → none – 6:00 PM")).toBeVisible();
});

it("shows the time a day really gets when a later row changes the series", async () => {
  mount([{ ...newOneTimeTask("2027-01-04", "Gym"), type: "RECURRING", recurrence: { frequency: "DAILY" }, startTime: "18:00", endTime: "19:00" }]);
  await toAnswer(true);
  paste([{ action: "editDay", task: "T1", day: "2027-01-11", set: { startTime: "18:00" } },
    { action: "edit", task: "T1", set: { startTime: "20:00", endTime: "21:00" } }], code());
  expect(screen.getByText("Time: 8:00 PM – 9:00 PM → 6:00 PM – 9:00 PM")).toBeVisible();
});

it("shows no date line when a task starts repeating on the same day", async () => {
  mount([newOneTimeTask("2027-01-04", "Walk")]);
  await toAnswer(true);
  paste([{ action: "edit", task: "T1", set: { repeat: { every: "day" } } }], code());
  expect(screen.getByText(/^Repeat/)).toBeVisible();
  expect(screen.queryByText(/^Date:/)).toBeNull();
});

it("lets the editor correct a refused checkbox on a finished task", async () => {
  mount([{ ...newOneTimeTask("2027-01-04", "Rent"), completedAt: new Date().toISOString() }]);
  await toAnswer(true);
  paste([{ action: "edit", task: "T1", set: { needsTicking: false, title: "Pay rent" } }], code());
  expect(screen.getByRole("checkbox", { name: /Rent/ })).toBeDisabled();
  click(/^Rent Change/);
  click("Edit: Rent");
  click("Save");
  fireEvent.click(await screen.findByRole("button", { name: "Apply 1 change" }));
  expect(save.mock.calls[0][0][0]).toMatchObject({ title: "Pay rent", trackCompletion: true });
});

it("keeps the answer's times in the editor when its date cannot be read", async () => {
  mount([newOneTimeTask(null, "Dentist")]);
  await toAnswer(true);
  paste([{ action: "edit", task: "T1", set: { date: "2027-02-30", startTime: "09:00", endTime: "10:00" } }], code());
  click(/^Dentist Change/);
  click("Edit: Dentist");
  click("Today");
  expect(screen.getByLabelText("Start Time (Optional)")).toHaveValue("09:00");
  expect(screen.getByLabelText("End Time (Optional)")).toHaveValue("10:00");
});

it("keeps words typed after refusal for the original account across reloads", async () => {
  const view = mount();
  openWindow();
  fireEvent.change(words(), { target: { value: "Before" } });
  vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 403 })));
  await act(async () => { await loadReminders().catch(() => {}); });
  fireEvent.change(words(), { target: { value: "Before and after" } });
  view.unmount();
  setAuth("bob");
  const other = mount();
  openWindow();
  expect(words()).toHaveValue("");
  other.unmount();
  setAuth("ann");
  mount();
  openWindow();
  expect(words()).toHaveValue("Before and after");
});

it("never stores words without an owner", () => {
  clearAuth();
  mount();
  openWindow();
  fireEvent.change(words(), { target: { value: "Private" } });
  expect(localStorage.getItem("tasktide_text_changes_v1:")).toBeNull();
});

it("explains which task details the AI sees", async () => {
  mount([goal], async () => true);
  openWindow();
  expect(await screen.findByText(/It sees titles, days, deadlines, repetition, links, your choices for notifications and ticking, and what you finished in the last 7 days\./)).toBeVisible();
});

it("shows every explanation line with its sign in AI review", async () => {
  mount();
  await toAnswer();
  paste([add("Lesson", { note: "- Read\n> Why\n> More" })]);
  click("Lesson Anytime");
  expect(screen.getByText("> Why")).toBeVisible();
  expect(screen.getByText("> More")).toBeVisible();
  expect(screen.queryByRole("button", { name: "Explanation" })).toBeNull();
});

it("gives the copied prompt a clarification step after Next", async () => {
  mount();
  await toAnswer();
  expect(screen.getByRole("textbox", { name: "The AI's last answer" })).toBeVisible();
  click("Back");
  expect(screen.getByText(/If something is not clear, the AI asks you first: answer it there. Then copy its last answer/)).toBeVisible();
  expect(copied).toContain("Work in this order:");
  expect(copied).not.toContain("Answer with one JSON object and nothing else:");
});
