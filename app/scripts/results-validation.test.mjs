import { test } from "node:test";
import assert from "node:assert/strict";
import { validateResult } from "../src/lib/academic/result-validation.ts";

test("results require a student in the assessment's class", () => {
  const exam = { campusId: "campus", maxScore: 100, lesson: { classId: "class-a" } };
  assert.equal(validateResult(exam, { campusId: "campus", classId: "class-a" }, "campus", 75), null);
  assert.equal(validateResult(exam, { campusId: "campus", classId: "class-b" }, "campus", 75), "Student must belong to the assessment's class.");
  assert.equal(validateResult(exam, { campusId: "other", classId: "class-a" }, "campus", 75), "Student must belong to the assessment's class.");
  assert.equal(validateResult(exam, null, "campus", 75), "Student must belong to the assessment's class.");
  assert.equal(validateResult(exam, { campusId: "campus", classId: "class-b" }, "campus", 75, false), null);
  assert.equal(validateResult(exam, { campusId: "other", classId: "class-a" }, "campus", 75, false), "Student must belong to the assessment's class.");
});
