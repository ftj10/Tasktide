import type { Theme } from "@mui/material/styles";
import type { Task } from "../types";
import dayjs from "dayjs";
import { toCalendarEventsForRange, type TaskLook } from "./taskLogic";
import { toPlainText } from "./noteMarkup";
import { getPriorityColors, pastTaskColors } from "./priorities";

export type DayTask = Task & { look?: TaskLook; originalDay?: string };

export function cardId(task: DayTask) {
  return task.originalDay ? task.id + "::" + task.originalDay : task.id;
}

export function buildCalendarEvents(tasks: Task[], rangeStart: dayjs.Dayjs, rangeEnd: dayjs.Dayjs,
  today: string, viewMode: "dayGrid" | "timeGrid", theme: Theme) {
  const taskById = new Map(tasks.map(task => [task.id, task]));
  const baseEvents = toCalendarEventsForRange(
    tasks,
    rangeStart,
    rangeEnd,
    today,
    viewMode === "timeGrid"
  );

  return baseEvents.map((ev) => {
    const sourceTask =
      taskById.get(ev.extendedProps.taskId) ?? ev.extendedProps.sourceTask;
    const occurrenceTask = ev.extendedProps.task;
    const displayTask = occurrenceTask ?? sourceTask;
    const look = ev.extendedProps.look;
    const colors = look === "open" || look === "missed"
      ? getPriorityColors(theme, { emergency: displayTask?.emergency }) : pastTaskColors(theme);

    const dateYmd =
      typeof ev.start === "string"
        ? ev.start.substring(0, 10)
        : dayjs(ev.start).format("YYYY-MM-DD");

    const startAt = dayjs(`${dateYmd}T${displayTask?.startTime}:00`);
    if (displayTask?.startTime && startAt.isValid()) {
      const implicitEndAt = startAt.add(1, "hour");
      const endDateYmd = displayTask.endDate || dateYmd;
      const overnightList = displayTask.type === "RECURRING" && viewMode === "dayGrid" && endDateYmd > dateYmd;
      const dayEndAt = dayjs(`${endDateYmd}T23:59:00`);
      const givenEndAt = dayjs(`${endDateYmd}T${displayTask.endTime}:00`);
      const endAt = displayTask.endTime && givenEndAt.isValid()
        ? givenEndAt
        : endDateYmd > dateYmd || implicitEndAt.isAfter(dayEndAt)
        ? dayEndAt
        : implicitEndAt;

      return {
        ...ev,
        title: toPlainText(displayTask?.title ?? ev.title),
        start: startAt.format("YYYY-MM-DDTHH:mm:ss"),
        end: overnightList ? dateYmd + "T23:59:59" : endAt.format("YYYY-MM-DDTHH:mm:ss"),
        allDay: false,
        backgroundColor: colors.bg,
        borderColor: colors.border,
        textColor: colors.text,
        extendedProps: { ...ev.extendedProps, sourceTask, task: displayTask },
      };
    }

    return {
      ...ev,
      title: toPlainText(displayTask?.title ?? ev.title),
      allDay: true,
      backgroundColor: colors.bg,
      borderColor: colors.border,
      textColor: colors.text,
      extendedProps: { ...ev.extendedProps, sourceTask, task: displayTask },
    };
  });
}
