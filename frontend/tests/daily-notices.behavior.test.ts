import { afterEach, beforeEach, expect, it, vi } from "vitest";
import examples from "../../backend/tests/fixtures/daily-notices.json";
import i18n from "../src/i18n";
import { collectDay, writeDay } from "../src/app/dailyNotices";
import { normalizeTasks } from "../src/app/tasks";
import { refreshTimeZone, setRepeatSettings } from "../src/app/timeZones";
import type { Task } from "../src/types";

const options = Intl.DateTimeFormat.prototype.resolvedOptions;
let zone = "UTC";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockImplementation(function (this: Intl.DateTimeFormat) {
    return { ...options.call(this), timeZone: zone };
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  refreshTimeZone();
  setRepeatSettings();
});

for (const example of examples) {
  it(example.name, () => {
    vi.setSystemTime(`${example.today}T12:00:00Z`);
    zone = example.zone;
    refreshTimeZone();
    setRepeatSettings(example.repeat);
    const stored = (example.tasks as unknown as Task[]).filter(task => !task || !("deletedAt" in task));
    const day = collectDay(example.name.startsWith("a damaged") ? stored : normalizeTasks(stored), example.today);
    const t = i18n.getFixedT(example.language);
    expect(writeDay(t, day, "morning")).toEqual(example.morning);
    expect(writeDay(t, day, "evening")).toEqual(example.evening);
  });
}
