import { test } from "node:test";
import assert from "node:assert/strict";
import { canManageCalendar, resolveCurrentYear } from "../src/lib/academic/calendar.ts";

test("only school administrators manage the calendar", () => {
  assert.equal(canManageCalendar("SUPER_ADMIN"), true);
  assert.equal(canManageCalendar("CAMPUS_ADMIN"), false);
  assert.equal(canManageCalendar("TEACHER"), false);
});

test("a programme's current year takes precedence over the school year", () => {
  const years = [
    { id: "school", current: true, programmeId: null },
    { id: "programme", current: true, programmeId: "programme" },
  ];
  assert.equal(resolveCurrentYear(years, "programme")?.id, "programme");
  assert.equal(resolveCurrentYear(years, "other-programme")?.id, "school");
  assert.equal(resolveCurrentYear(years, null)?.id, "school");
  assert.equal(resolveCurrentYear(years.filter((year) => year.programmeId), "other-programme"), undefined);
  assert.equal(resolveCurrentYear(years.map((year) => ({ ...year, current: false })), "programme"), undefined);
});
