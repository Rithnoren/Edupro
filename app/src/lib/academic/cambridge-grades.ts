const CAMBRIDGE_RANGES: Record<string, { gradeFrom: number; gradeTo: number }> = {
  PRIMARY: { gradeFrom: 1, gradeTo: 6 },
  LOWER_SEC: { gradeFrom: 7, gradeTo: 9 },
  IGCSE: { gradeFrom: 10, gradeTo: 11 },
  A_LEVEL: { gradeFrom: 12, gradeTo: 13 },
};

export function cambridgeGradeRange(code: string) {
  return CAMBRIDGE_RANGES[code] ?? null;
}
