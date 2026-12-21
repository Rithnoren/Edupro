import { test } from "node:test";
import assert from "node:assert/strict";
import { makeGradeSnapshot, readGradeSnapshot, reviseGradeSnapshot } from "../src/lib/academic/grade-snapshot.ts";

test("snapshots retain the original score and grading scale", () => {
  const programme = {
    id: "p", code: "MYP", name: "Middle Years",
    boundaries: [
      { minPercent: 70, grade: "6", points: null, descriptor: null },
      { minPercent: 0, grade: "1", points: null, descriptor: null },
    ],
  };
  const snapshot = makeGradeSnapshot(80, 100, programme);
  programme.boundaries[0].grade = "7";
  assert.equal(snapshot.grade, "6");
  assert.equal(snapshot.boundaries[0].grade, "6");
  assert.equal(readGradeSnapshot(snapshot).maxScore, 100);
  assert.equal(reviseGradeSnapshot(snapshot, 75).grade, "6");
  assert.equal(reviseGradeSnapshot(snapshot, 50).grade, "1");
});

test("handles absent or unmatched scales and rejects invalid snapshots", () => {
  assert.equal(makeGradeSnapshot(80, 100, null).grade, null);
  assert.equal(makeGradeSnapshot(20, 100, {
    id: "p", code: "P", name: "Programme",
    boundaries: [{ minPercent: 50, grade: "P", points: null, descriptor: null }],
  }).grade, null);
  assert.equal(readGradeSnapshot(null), null);
  assert.throws(() => makeGradeSnapshot(10, 0, null));
  assert.throws(() => readGradeSnapshot({ version: 1 }));
  assert.throws(() => reviseGradeSnapshot(null, 50));
  assert.throws(() => reviseGradeSnapshot(makeGradeSnapshot(50, 100, null), 101));
});
