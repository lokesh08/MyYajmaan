// Run with: npm run test:unit
import assert from "node:assert/strict";
import { test } from "node:test";

import { clockTime, durationBand, durationEnd, shortDuration, splitDuration } from "./pujaDuration.js";

test("durations split into days, hours and minutes", () => {
  assert.deepEqual(splitDuration(90), { days: 0, hours: 1, minutes: 30 });
  assert.deepEqual(splitDuration(1440), { days: 1, hours: 0, minutes: 0 });
  assert.equal(splitDuration(0), null);
  assert.equal(splitDuration(null), null);
  assert.equal(splitDuration("abc"), null);
});

test("short durations for the button", () => {
  assert.equal(shortDuration(45), "45m");
  assert.equal(shortDuration(60), "1h");
  assert.equal(shortDuration(90), "1h 30m");
  assert.equal(shortDuration(240), "4h");
  assert.equal(shortDuration(1440), "1d");
  assert.equal(shortDuration(1500), "1d 1h");
  assert.equal(shortDuration(undefined), "");
});

test("clock times wrap past midnight", () => {
  assert.equal(clockTime(7 * 60), "7:00 AM");
  assert.equal(clockTime(12 * 60), "12:00 PM");
  assert.equal(clockTime(18 * 60 + 30), "6:30 PM");
  assert.equal(clockTime(24 * 60 + 60), "1:00 AM");
  assert.equal(clockTime(0), "12:00 AM");
});

test("end time from a start time", () => {
  assert.deepEqual(durationEnd(7 * 60, 90), { time: "8:30 AM", daysLater: 0 });
  assert.deepEqual(durationEnd(18 * 60, 240), { time: "10:00 PM", daysLater: 0 });
  assert.deepEqual(durationEnd(18 * 60, 1440), { time: "6:00 PM", daysLater: 1 });
  assert.equal(durationEnd(7 * 60, 0), null);
});

test("duration bands", () => {
  assert.equal(durationBand(45), "short");
  assert.equal(durationBand(120), "medium");
  assert.equal(durationBand(1440), "long");
});
