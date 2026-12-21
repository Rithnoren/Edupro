export const EARLY_YEARS = [
  { level: -2, name: "Nursery" },
  { level: -1, name: "Pre-K" },
  { level: 0, name: "Kindergarten" },
] as const;

export function earlyYearsGradeRange(code: string) {
  return ["EARLY_YEARS", "EYIC"].includes(code) ? { gradeFrom: -2, gradeTo: 0 } : null;
}
