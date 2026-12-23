import assert from "node:assert/strict";
import { test } from "node:test";
import { gradingRules, markingBoundaries } from "../src/lib/academic/grading-scheme";
import { gradingTemplate } from "../src/lib/academic/grading-templates";

const percent = (mins) => ({ name: "S", basis: "PERCENT", bands: mins.map((min) => ({ min, grade: `${min}` })) });
const categories = (...weights) => weights.map((weight, i) => ({ key: `c${i}`, name: `C${i}`, weight, counts: true }));

test("rules that would grade wrongly are refused", () => {
  const weighted = { method: "WEIGHTED", scales: [percent([0, 50])], categories: categories(60, 40) };
  assert.equal(gradingRules.safeParse(weighted).success, true);
  for (const bad of [
    { ...weighted, categories: categories(60, 30) },
    { ...weighted, categories: [...categories(100), { key: "f", name: "F", weight: 10, counts: false }] },
    { ...weighted, scales: [percent([10, 50])] },
    { ...weighted, scales: [percent([0, 101])] },
    { ...weighted, scales: [{ ...percent([0]), level: "Core" }] },
    { method: "CRITERIA", scales: [{ ...percent([0]), basis: "CRITERIA_TOTAL" }] },
    { method: "DESCRIPTORS", scales: [{ name: "D", basis: "JUDGEMENT", bands: [{ min: 0, grade: "A" }] }] },
  ])
    assert.equal(gradingRules.safeParse(bad).success, false, JSON.stringify(bad));
});

test("only percentage methods turn a single mark into a grade", () => {
  const own = [
    { minPercent: 50, grade: "Pass", points: null, descriptor: null },
    { minPercent: 0, grade: "Fail", points: null, descriptor: null },
  ];
  const dp = gradingTemplate("IB", "DP", own);
  assert.deepEqual(
    markingBoundaries(dp, "SUBJECT").map((b) => b.grade),
    ["Fail", "Pass"],
  );
  assert.deepEqual(markingBoundaries(dp, "CORE_COURSE"), []);
  for (const [curriculum, code] of [
    ["IB", "MYP"],
    ["IB", "PYP"],
    ["IB", "CP"],
  ])
    assert.deepEqual(markingBoundaries(gradingTemplate(curriculum, code, own), "SUBJECT"), [], code);
});

test("every template passes the same rules as a school's own", () => {
  for (const key of [
    "EARLY_YEARS/EARLY_YEARS",
    "EARLY_YEARS/EYIC",
    "IB/PYP",
    "IB/MYP",
    "IB/DP",
    "IB/CP",
    "CAMBRIDGE/PRIMARY",
    "CAMBRIDGE/LOWER_SEC",
    "CAMBRIDGE/IGCSE",
    "CAMBRIDGE/A_LEVEL",
    "COLLEGE_BOARD/AP",
  ])
    assert.ok(gradingTemplate(...key.split("/"), []), key);
  assert.equal(gradingTemplate("NATIONAL", "HIGH_SCHOOL", []), null);
  const igcse = gradingTemplate("CAMBRIDGE", "IGCSE", []);
  assert.equal(igcse.scales.find((s) => s.level === "Core").bands.at(-1).grade, "C");
});
