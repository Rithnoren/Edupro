export type SchoolProgramme = { gradeFrom: number; gradeTo: number; active: boolean };
export type OfferingRow = { active: boolean; gradeFrom: number | null; gradeTo: number | null };

export type EffectiveOffering = {
  offered: boolean;
  gradeFrom: number;
  gradeTo: number;
  /** "campus" when the campus has deliberately changed the school default. */
  source: "school" | "campus";
};

/**
 * What a campus offers: the school programme, switched off or narrowed by the campus row.
 * The range is clamped to the school range, so a later change of the school range can never
 * leave a campus offering grades the programme no longer covers.
 */
export function effectiveOffering(programme: SchoolProgramme, row?: OfferingRow | null): EffectiveOffering {
  const gradeFrom = Math.max(programme.gradeFrom, row?.gradeFrom ?? programme.gradeFrom);
  const gradeTo = Math.min(programme.gradeTo, row?.gradeTo ?? programme.gradeTo);
  const changed = !!row && (!row.active || row.gradeFrom !== null);
  return {
    offered: programme.active && (row?.active ?? true) && gradeFrom <= gradeTo,
    gradeFrom,
    gradeTo,
    source: changed ? "campus" : "school",
  };
}

/** Returns a message when a requested campus range is not acceptable, otherwise null. */
export function validateOfferingRange(
  programme: Pick<SchoolProgramme, "gradeFrom" | "gradeTo">,
  range: { gradeFrom: number | null; gradeTo: number | null },
): string | null {
  const { gradeFrom, gradeTo } = range;
  if ((gradeFrom === null) !== (gradeTo === null)) return "Provide both a first and a last grade, or neither.";
  if (gradeFrom === null || gradeTo === null) return null;
  if (!Number.isInteger(gradeFrom) || !Number.isInteger(gradeTo) || gradeFrom > gradeTo) {
    return "The first grade cannot be after the last grade.";
  }
  if (gradeFrom < programme.gradeFrom || gradeTo > programme.gradeTo) {
    return `The range must stay within the school programme range (${programme.gradeFrom} to ${programme.gradeTo}).`;
  }
  return null;
}
