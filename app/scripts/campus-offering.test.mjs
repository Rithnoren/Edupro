import { test } from "node:test";
import assert from "node:assert/strict";
import { effectiveOffering, validateOfferingRange } from "../src/lib/academic/campus-offering.ts";

const school = { gradeFrom: 1, gradeTo: 6, active: true };

test("a campus without a row offers the school programme with the school range", () => {
  assert.deepEqual(effectiveOffering(school), { offered: true, gradeFrom: 1, gradeTo: 6, source: "school" });
  assert.deepEqual(effectiveOffering(school, { active: true, gradeFrom: null, gradeTo: null }).source, "school");
});

test("a campus can narrow the range or switch the programme off", () => {
  assert.deepEqual(effectiveOffering(school, { active: true, gradeFrom: 2, gradeTo: 5 }), {
    offered: true,
    gradeFrom: 2,
    gradeTo: 5,
    source: "campus",
  });
  const off = effectiveOffering(school, { active: false, gradeFrom: null, gradeTo: null });
  assert.deepEqual([off.offered, off.source], [false, "campus"]);
});

test("a school that switches the programme off wins over the campus", () => {
  assert.equal(effectiveOffering({ ...school, active: false }).offered, false);
  assert.equal(
    effectiveOffering({ ...school, active: false }, { active: true, gradeFrom: 2, gradeTo: 3 }).offered,
    false,
  );
});

test("the campus range is clamped when the school range later changes", () => {
  const row = { active: true, gradeFrom: 2, gradeTo: 5 };
  assert.deepEqual(effectiveOffering({ gradeFrom: 1, gradeTo: 3, active: true }, row), {
    offered: true,
    gradeFrom: 2,
    gradeTo: 3,
    source: "campus",
  });
  // No overlap left: nothing is offered rather than an inverted range.
  assert.equal(effectiveOffering({ gradeFrom: 7, gradeTo: 9, active: true }, row).offered, false);
});

test("requested campus ranges must be complete, ordered and inside the school range", () => {
  assert.equal(validateOfferingRange(school, { gradeFrom: null, gradeTo: null }), null);
  assert.equal(validateOfferingRange(school, { gradeFrom: 2, gradeTo: 5 }), null);
  assert.equal(validateOfferingRange(school, { gradeFrom: 1, gradeTo: 6 }), null);
  assert.match(validateOfferingRange(school, { gradeFrom: 2, gradeTo: null }), /both/);
  assert.match(validateOfferingRange(school, { gradeFrom: 5, gradeTo: 2 }), /cannot be after/);
  assert.match(validateOfferingRange(school, { gradeFrom: 0, gradeTo: 5 }), /school programme range \(1 to 6\)/);
  assert.match(validateOfferingRange(school, { gradeFrom: 2, gradeTo: 7 }), /within/);
  assert.match(validateOfferingRange(school, { gradeFrom: 1.5, gradeTo: 3 }), /cannot be after/);
});

test("early years levels below zero are valid offerings", () => {
  const early = { gradeFrom: -2, gradeTo: 0, active: true };
  assert.deepEqual(effectiveOffering(early, { active: true, gradeFrom: -1, gradeTo: 0 }), {
    offered: true,
    gradeFrom: -1,
    gradeTo: 0,
    source: "campus",
  });
  assert.equal(validateOfferingRange(early, { gradeFrom: -1, gradeTo: 0 }), null);
});
