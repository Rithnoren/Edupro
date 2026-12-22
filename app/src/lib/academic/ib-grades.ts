const IB_RANGES: Record<string, { gradeFrom: number; gradeTo: number }> = {
  PYP: { gradeFrom: 1, gradeTo: 5 },
  MYP: { gradeFrom: 6, gradeTo: 10 },
  DP: { gradeFrom: 11, gradeTo: 12 },
  CP: { gradeFrom: 11, gradeTo: 12 },
};

export function ibGradeRange(code: string) {
  return IB_RANGES[code] ?? null;
}
