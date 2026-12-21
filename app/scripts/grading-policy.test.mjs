import { test } from "node:test";
import assert from "node:assert/strict";
import { parseGradeBoundaries } from "../src/lib/academic/grading-policy.ts";

test("grading scales reject invalid or ambiguous boundaries", () => {
  assert.throws(() => parseGradeBoundaries("50,A"), /0%/);
  assert.throws(() => parseGradeBoundaries("0,F\n0,A"), /unique/);
  assert.throws(() => parseGradeBoundaries("0,F,not-a-number"), /Invalid boundary/);
  assert.throws(() => parseGradeBoundaries("0,F\n101,A"));
});
