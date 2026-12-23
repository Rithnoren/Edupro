import { cambridgeGradeRange } from "./cambridge-grades";
import { earlyYearsGradeRange } from "./early-years-grades";
import { ibGradeRange } from "./ib-grades";

const NATIONAL_RANGES: Record<string, { gradeFrom: number; gradeTo: number }> = {
  PRIMARY_SCHOOL: { gradeFrom: 1, gradeTo: 6 },
  MIDDLE_SCHOOL: { gradeFrom: 7, gradeTo: 9 },
  HIGH_SCHOOL: { gradeFrom: 10, gradeTo: 12 },
};

/** Advanced Placement courses are high school courses. */
const COLLEGE_BOARD_RANGES: Record<string, { gradeFrom: number; gradeTo: number }> = {
  AP: { gradeFrom: 9, gradeTo: 12 },
};

/** Starting values for a programme; the school can change them. */
export function programmeDefaults(curriculumCode: string, programmeCode: string) {
  const range =
    curriculumCode === "EARLY_YEARS"
      ? earlyYearsGradeRange(programmeCode)
      : curriculumCode === "CAMBRIDGE"
        ? cambridgeGradeRange(programmeCode)
        : curriculumCode === "IB"
          ? ibGradeRange(programmeCode)
          : curriculumCode === "NATIONAL"
            ? (NATIONAL_RANGES[programmeCode] ?? null)
            : curriculumCode === "COLLEGE_BOARD"
              ? (COLLEGE_BOARD_RANGES[programmeCode] ?? null)
              : null;
  return {
    ...(range ?? { gradeFrom: 1, gradeTo: 13 }),
    levelTerm: ["CAMBRIDGE", "EDEXCEL"].includes(curriculumCode) ? ("YEAR" as const) : ("GRADE" as const),
  };
}
