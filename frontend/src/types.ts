// INPUT: shared planner domain requirements
// OUTPUT: frontend task, reminder, and help-question types
// EFFECT: Defines the data contracts exchanged across pages, dialogs, storage helpers, and tests
export type TaskType = "PERMANENT" | "TEMPORARY" | "ONCE" | "RECURRING";
export type RepeatFrequency = "NONE" | "DAILY" | "WEEKLY" | "MONTHLY" | "YEARLY";
export type TaskHorizon = "NEXT" | "HORIZON" | "DIRECTION";
export type AuthRole = "USER" | "ADMIN";

export type TaskRecurrence = {
  frequency: RepeatFrequency;
  interval?: number;
  weekdays?: number[];
  monthDays?: number[];
  until?: string | null;
};

export type TaskOccurrenceOverride = {
  title?: string;
  emergency?: number;
  location?: string;
  mapProvider?: string;
  notifyBefore?: number | null;
  startTime?: string;
  endTime?: string;
  description?: string;
  completedAt?: string | null;
  deleted?: boolean;
};

export type Task = {
  cleanupAfter?: string;
  cleanupDisabled?: boolean;
  timeZone?: string | null;
  timeMode?: "follow" | "keep" | null;
  id: string;
  title: string;
  type: TaskType;
  trackCompletion?: boolean | null;

  weekday?: number;
  date?: string | null;
  parentId?: string | null;
  deadline?: string | null;
  deadlineNotice?: -1 | 3 | 7 | null;
  horizon?: TaskHorizon | null;
  beginDate?: string;
  endDate?: string;
  recurrence?: TaskRecurrence;
  occurrenceOverrides?: Record<string, TaskOccurrenceOverride>;
  emergency?: number;
  completedAt?: string | null;
  done?: boolean;

  createdAt: string;
  updatedAt: string;
  location?: string;
  mapProvider?: string;
  notifyBefore?: number | null;
  startTime?: string;
  endTime?: string;
  description?: string;
  syllabusImportBatchId?: string;
};
export type Reminder = {
  id: string;
  title: string;
  content: string;
  emergency: number;
  done: boolean;
  createdAt: string;
  updatedAt: string;
};

export type HelpQuestion = {
  id: string;
  username: string;
  question: string;
  createdAt: string;
};
