import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { useEffect, useRef, useState } from "react";
import { Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { TaskDialog } from "../src/components/TaskDialog";
import i18n from "../src/i18n";
import { PlanPage } from "../src/pages/PlanPage";
import { ReminderPage } from "../src/pages/ReminderPage";
import { clearAuth, pauseTaskSync, resumeTaskSync, setAuth } from "../src/app/storage";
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
const words = () => screen.getByRole("textbox", { name: "What do you want to add?" });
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
  fireEvent.change(screen.getByRole("textbox", { name: "The AI's answer" }), { target: { value: JSON.stringify({ list, changes }) } });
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
  expect(screen.getByRole("textbox", { name: "The AI's answer" })).toHaveValue("");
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

it.each([["Sure!", /can't read this answer/], ['{"changes":[{"action":"add"', /was cut off/], ['{"changes":[]}', /contains no tasks/],
  [JSON.stringify({ changes: Array(101).fill(add("A")) }), /more than 100 changes/]])("refuses %s with the reason", async (text, reason) => {
  mount();
  await toAnswer();
  fireEvent.change(screen.getByRole("textbox", { name: "The AI's answer" }), { target: { value: text } });
  click("Check the answer");
  expect(screen.getByRole("alert")).toHaveTextContent(reason);
});

it("shows what needs attention first and accepts it once it is corrected", async () => {
  mount([live("milk", { title: "Buy milk" })]);
  await toAnswer();
  paste([add("Fine"), add("Call", { startTime: "18:00", color: "red" }), add("Buy milk"), { action: "edit", task: "T1" }]);
  const items = screen.getAllByRole("listitem").map(item => item.textContent);
  expect(items[0]).toContain("Call");
  expect(items[0]).toContain("Start time needs a date.");
  expect(items[0]).toContain('TaskTide doesn\'t know "color".');
  expect(items[1]).toContain("You may already have this task.");
  expect(items[2]).toContain("TaskTide can't do this: edit");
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
  expect(screen.getByText("The account changed, so nothing was added.")).toBeVisible();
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

it("starts with the title and text of a reminder and leaves the reminder alone", async () => {
  mountReminders();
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
  fireEvent.click(screen.getByRole("checkbox", { name: "No date" }));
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
  fireEvent.click(screen.getByRole("checkbox", { name: "No date" }));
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
  click("Add to Plan");
  fireEvent.change(words(), { target: { value: "x" } });
  fireEvent.change(words(), { target: { value: "Bring back the bike\n\nAsk Sam" } });
  view.unmount();
  mountReminders();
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
  fireEvent.change(screen.getByRole("textbox", { name: "The AI's answer" }), { target: { value: copied } });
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
