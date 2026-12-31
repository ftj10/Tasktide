// INPUT: an open edit dialog whose task is deleted on another device
// OUTPUT: behavior coverage for saving from Today and Week
// EFFECT: Verifies the task stays deleted and the user is told
import { useState } from "react";
import dayjs from "dayjs";
import { act, fireEvent, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

import i18n from "../src/i18n";
import type { Task } from "../src/types";
import { TodayPage } from "../src/pages/TodayPage";
import { WeekPage } from "../src/pages/WeekPage";
import { renderWithProviders } from "./test-utils";
import { setScreenWidth } from "./setup";

vi.mock("@fullcalendar/react", () => ({
  default: (props: { events: { id: string; title: string; start: string; extendedProps: unknown }[]; eventClick: (info: unknown) => void }) => (
    <div>{props.events.map(event => (
      <button key={event.id} type="button" onClick={() => props.eventClick({ event: { extendedProps: event.extendedProps, startStr: event.start } })}>
        {event.title}
      </button>
    ))}</div>
  ),
}));

const today = dayjs().format("YYYY-MM-DD");
const task: Task = {
  id: "gone", title: "Deleted elsewhere", type: "ONCE", date: today, beginDate: today,
  createdAt: "2026-12-01T00:00:00.000Z", updatedAt: "2026-12-01T00:00:00.000Z",
};

beforeEach(async () => {
  setScreenWidth(1024);
  await i18n.changeLanguage("en");
});

it.each([["Today", TodayPage], ["Week", WeekPage]] as const)("%s keeps a task deleted when its open dialog is saved", async (name, Page) => {
  const setTasks = vi.fn();
  const showToast = vi.fn();
  let deleteElsewhere!: () => void;
  function Host() {
    const [tasks, update] = useState([task]);
    deleteElsewhere = () => update([]);
    return <Page tasks={tasks} setTasks={setTasks} showToast={showToast} />;
  }
  renderWithProviders(<Host />);
  if (name === "Today") fireEvent.click(await screen.findByRole("button", { name: "Details for Deleted elsewhere" }));
  fireEvent.click(await screen.findByRole("button", { name: name === "Today" ? "Edit" : "Deleted elsewhere" }));
  fireEvent.change(await screen.findByLabelText("Task name"), { target: { value: "Edited" } });
  act(() => deleteElsewhere());
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  expect(setTasks).not.toHaveBeenCalled();
  expect(showToast.mock.calls.map(([message]) => message)).toEqual(["This task was deleted."]);
});

it.each([["Today", TodayPage], ["Week", WeekPage]] as const)("%s offers a parent and says that steps are kept", async (name, Page) => {
  const goal: Task = { ...task, id: "goal", title: "Goal", date: null, beginDate: undefined, horizon: "DIRECTION" };
  const step: Task = { ...task, id: "step", title: "Step", date: "2099-01-01", beginDate: "2099-01-01", parentId: "gone" };
  const setTasks = vi.fn();
  renderWithProviders(<Page tasks={[task, goal, step]} setTasks={setTasks} />);
  if (name === "Today") fireEvent.click(await screen.findByRole("button", { name: "Details for Deleted elsewhere" }));
  fireEvent.click(await screen.findByRole("button", { name: name === "Today" ? "Edit" : "Deleted elsewhere" }));
  fireEvent.click(await screen.findByRole("button", { name: "More" }));
  fireEvent.mouseDown(await screen.findByRole("combobox", { name: "Supports (optional)" }));
  fireEvent.click(await screen.findByRole("option", { name: "Goal" }));
  fireEvent.click(screen.getByRole("button", { name: "Delete", hidden: false }));
  expect(await screen.findByText("If you delete only this item, its 1 step is kept.")).toBeVisible();
});
