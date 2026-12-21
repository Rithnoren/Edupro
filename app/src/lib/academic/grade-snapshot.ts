import { z } from "zod";

const boundarySchema = z.object({
  minPercent: z.number(),
  grade: z.string(),
  points: z.number().nullable(),
  descriptor: z.string().nullable(),
});

const snapshotSchema = z.object({
  version: z.literal(1),
  score: z.number(),
  maxScore: z.number().positive(),
  percent: z.number(),
  grade: z.string().nullable(),
  programme: z.object({ id: z.string(), code: z.string(), name: z.string() }).nullable(),
  boundaries: z.array(boundarySchema),
  recordedAt: z.string(),
});

type Boundary = z.infer<typeof boundarySchema>;
type Programme = { id: string; code: string; name: string; boundaries: Boundary[] };

export function makeGradeSnapshot(score: number, maxScore: number, programme: Programme | null) {
  if (!Number.isFinite(score) || !Number.isFinite(maxScore) || maxScore <= 0 || score < 0 || score > maxScore) {
    throw new Error("Cannot snapshot an invalid score or assessment maximum.");
  }
  const percent = (score / maxScore) * 100;
  const boundaries = (programme?.boundaries ?? []).map(({ minPercent, grade, points, descriptor }) => ({
    minPercent, grade, points, descriptor,
  }));
  const grade = [...boundaries].sort((a, b) => b.minPercent - a.minPercent)
    .find((boundary) => percent >= boundary.minPercent)?.grade ?? null;

  return {
    version: 1 as const,
    score,
    maxScore,
    percent,
    grade,
    programme: programme ? { id: programme.id, code: programme.code, name: programme.name } : null,
    boundaries,
    recordedAt: new Date().toISOString(),
  };
}

export function readGradeSnapshot(value: unknown) {
  if (value === null) return null;
  return snapshotSchema.parse(value);
}

export function reviseGradeSnapshot(value: unknown, score: number) {
  const previous = readGradeSnapshot(value);
  if (!previous) throw new Error("Cannot revise a missing grade snapshot.");
  const programme = previous.programme
    ? { ...previous.programme, boundaries: previous.boundaries }
    : null;
  return makeGradeSnapshot(score, previous.maxScore, programme);
}
