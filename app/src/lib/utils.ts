export type Boundary = { minPercent: number; grade: string; points: number | null; descriptor: string | null };

/** Convert a percentage to the programme's grade using its boundaries (highest minPercent wins). */
export function gradeFor(percent: number, boundaries: Boundary[]): Boundary | null {
  const sorted = [...boundaries].sort((a, b) => b.minPercent - a.minPercent);
  return sorted.find((b) => percent >= b.minPercent) ?? sorted.at(-1) ?? null;
}

export const initials = (name: string) =>
  name
    .split(/\s+/)
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

export const DAYS = ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY"] as const;
