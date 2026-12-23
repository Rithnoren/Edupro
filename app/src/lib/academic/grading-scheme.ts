import { z } from "zod";

const key = z.string().trim().min(1).max(40);
const label = z.string().trim().min(1).max(100);

const band = z.strictObject({
  /** Lowest percentage or criteria total for this grade. Judgement scales have none. */
  min: z.number().min(0).max(1000).optional(),
  grade: z.string().trim().min(1).max(40),
  points: z.number().min(0).max(100).nullable().default(null),
  descriptor: z.string().trim().max(500).nullable().default(null),
});

const scale = z.strictObject({
  name: label,
  appliesTo: z.enum(["SUBJECT", "CORE_COURSE"]).default("SUBJECT"),
  /** A subject level such as "Core"; null is the scale for every other level. */
  level: z.string().trim().min(1).max(20).nullable().default(null),
  basis: z.enum(["PERCENT", "CRITERIA_TOTAL", "JUDGEMENT"]),
  bands: z.array(band).min(1).max(100),
});

const criterion = z.strictObject({
  code: key,
  name: label,
  max: z.number().int().min(1).max(100),
  subjectGroupId: z.string().trim().min(1).max(128).nullable().default(null),
});

const category = z.strictObject({
  key,
  name: label,
  weight: z.number().min(0).max(100),
  counts: z.boolean(),
});

const unique = (values: string[]) => new Set(values).size === values.length;

export const gradingRules = z
  .strictObject({
    method: z.enum(["DESCRIPTORS", "CRITERIA", "WEIGHTED", "POINTS", "COMPLETION"]),
    /** Decimal places of a calculated result, rounded once at the end. */
    decimals: z.number().int().min(0).max(2).default(0),
    missingWork: z.enum(["TEACHER_DECIDES", "ZERO", "EXCLUDE"]).default("TEACHER_DECIDES"),
    scales: z.array(scale).max(20).default([]),
    criteria: z.array(criterion).max(100).default([]),
    categories: z.array(category).max(30).default([]),
  })
  .superRefine((rules, ctx) => {
    const fail = (message: string) => ctx.addIssue({ code: "custom", message });
    for (const item of rules.scales) {
      if (!unique(item.bands.map((b) => b.grade))) fail(`${item.name}: each grade can appear once.`);
      if (item.basis === "JUDGEMENT") {
        if (item.bands.some((b) => b.min !== undefined)) fail(`${item.name}: a judgement scale has no minimums.`);
        continue;
      }
      const mins = item.bands.map((b) => b.min);
      if (mins.includes(undefined) || !mins.includes(0) || !unique(mins.map(String)))
        fail(`${item.name}: give every grade its own minimum, starting at 0.`);
      if (item.basis === "PERCENT" && mins.some((min) => (min ?? 0) > 100))
        fail(`${item.name}: a percentage cannot be above 100.`);
    }
    if (!unique(rules.scales.map((s) => JSON.stringify([s.appliesTo, s.level]))))
      fail("Only one scale for the same kind of subject and level.");
    if (!unique(rules.criteria.map((c) => JSON.stringify([c.subjectGroupId, c.code]))))
      fail("Criterion codes must be different within a subject group.");
    if (!unique(rules.categories.map((c) => c.key))) fail("Category keys must be different.");
    if (rules.categories.some((c) => !c.counts && c.weight !== 0))
      fail("A category that does not count has a weight of 0.");

    const main = rules.scales.find((s) => s.appliesTo === "SUBJECT" && s.level === null);
    const needs = {
      DESCRIPTORS: "JUDGEMENT",
      CRITERIA: "CRITERIA_TOTAL",
      WEIGHTED: "PERCENT",
      POINTS: "PERCENT",
      COMPLETION: null,
    }[rules.method];
    if (needs && main?.basis !== needs)
      fail(`This method needs a ${needs} scale for subjects that applies to every level.`);
    if (rules.method === "CRITERIA" && !rules.criteria.length) fail("Add at least one criterion.");
    const weight = rules.categories.reduce((sum, c) => sum + (c.counts ? c.weight : 0), 0);
    if (rules.method === "WEIGHTED" && Math.abs(weight - 100) > 1e-9)
      fail("The weights of the categories that count must add up to 100.");
  });

export type GradingRules = z.output<typeof gradingRules>;

/**
 * Percentage boundaries that may turn one mark into a grade. Criteria, descriptors and completion are
 * judged by the teacher, so they get none.
 */
export function markingBoundaries(rules: GradingRules, subjectKind: "SUBJECT" | "CORE_COURSE") {
  if (rules.method !== "WEIGHTED" && rules.method !== "POINTS") return [];
  const found = rules.scales.find((s) => s.appliesTo === subjectKind && s.level === null);
  if (found?.basis !== "PERCENT") return [];
  return found.bands.map(({ min, grade, points, descriptor }) => ({ minPercent: min!, grade, points, descriptor }));
}
