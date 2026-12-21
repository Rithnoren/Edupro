type Assessment = { campusId: string; maxScore: number; lesson: { classId: string } };
type Student = { campusId: string; classId: string };

export function validateResult(
  assessment: Assessment | null,
  student: Student | null,
  campusId: string,
  score: number,
  requireClassMatch = true,
): string | null {
  if (!assessment || assessment.campusId !== campusId) return "Assessment belongs to a different campus.";
  if (!student || student.campusId !== campusId || (requireClassMatch && student.classId !== assessment.lesson.classId)) {
    return "Student must belong to the assessment's class.";
  }
  if (score < 0 || score > assessment.maxScore) return `Score must be between 0 and ${assessment.maxScore}.`;
  return null;
}
