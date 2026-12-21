import { z } from "zod";

const boundarySchema = z.object({
  minPercent: z.number().min(0).max(100),
  grade: z.string().min(1).max(100),
  points: z.number().nullable(),
  descriptor: z.string().max(500).nullable(),
});
const boundariesSchema = z.array(boundarySchema).min(1).max(100)
  .refine((rows) => rows.some((row) => row.minPercent === 0), "Include a boundary starting at 0%.")
  .refine((rows) => new Set(rows.map((row) => row.minPercent)).size === rows.length, "Boundary percentages must be unique.");

export type GradeBoundary = z.infer<typeof boundarySchema>;

export function parseGradeBoundaries(text: string): GradeBoundary[] {
  const rows = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean).map((line) => {
    const [min, grade, points, ...description] = line.split(",").map((part) => part.trim());
    if (!min || !grade || (points && !Number.isFinite(Number(points)))) {
      throw new Error(`Invalid boundary: "${line}". Use minPercent,grade,points,descriptor.`);
    }
    return { minPercent: Number(min), grade, points: points ? Number(points) : null, descriptor: description.join(",") || null };
  });
  const result = boundariesSchema.safeParse(rows);
  if (!result.success) throw new Error(result.error.issues[0]?.message ?? "Invalid grade boundaries.");
  return result.data;
}
