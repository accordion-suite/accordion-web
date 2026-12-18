import assert from "node:assert/strict";
import { test } from "node:test";

import "./messages.ts";
import { scheduleChoices, snoozeChoices } from "./schedule-times.ts";

/** The local day and hour of each choice, and its name. */
function shown(now: Date): string[] {
  return scheduleChoices(now).map(
    (choice) => `${choice.label} ${choice.at.getDay()} ${choice.at.getHours()}:${choice.at.getMinutes()}`,
  );
}

test("Schedule send offers tomorrow, and Monday unless that's tomorrow", () => {
  // A Wednesday afternoon.
  assert.deepEqual(shown(new Date(2026, 11, 16, 15, 20)), [
    "Tomorrow morning 4 8:0",
    "Tomorrow afternoon 4 13:0",
    "Monday morning 1 8:0",
  ]);
  // On a Sunday, Monday is tomorrow.
  assert.deepEqual(shown(new Date(2026, 11, 20, 9)), ["Tomorrow morning 1 8:0", "Tomorrow afternoon 1 13:0"]);
  // On a Monday, it's next week's.
  const monday = scheduleChoices(new Date(2026, 11, 21, 7));
  assert.equal(monday[2]!.at.getDate(), 28);
  // Across the end of a month and a year.
  const last = scheduleChoices(new Date(2026, 11, 31, 22));
  assert.equal(last[0]!.at.getFullYear(), 2027);
  assert.equal(last[0]!.at.getDate(), 1);
});

test("Snooze offers later today, tomorrow, the weekend, and next week, as they make sense", () => {
  const shown = (now: Date) =>
    snoozeChoices(now).map((choice) => `${choice.label} ${choice.at.getDate()} ${choice.at.getHours()}`);
  // A Wednesday afternoon, December 16.
  assert.deepEqual(shown(new Date(2026, 11, 16, 15, 20)), [
    "Later today 16 18",
    "Tomorrow 17 8",
    "This weekend 19 8",
    "Next week 21 8",
  ]);
  // A Thursday evening: too late for later today.
  assert.deepEqual(shown(new Date(2026, 11, 17, 19)), ["Tomorrow 18 8", "This weekend 19 8", "Next week 21 8"]);
  // A Friday: the weekend is tomorrow.
  assert.deepEqual(shown(new Date(2026, 11, 18, 9)), ["Later today 18 18", "Tomorrow 19 8", "Next week 21 8"]);
  // A Sunday: next week is tomorrow.
  assert.deepEqual(shown(new Date(2026, 11, 20, 9)), ["Later today 20 18", "Tomorrow 21 8"]);
});
