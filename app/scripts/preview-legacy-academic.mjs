import { PrismaClient } from "@prisma/client";

const args = process.argv.slice(2);
if (args.length !== 2 || args[0] !== "--school" || !args[1].trim()) {
  throw new Error("Usage: node scripts\\preview-legacy-academic.mjs --school <school-id>");
}
const schoolId = args[1].trim();
const prisma = new PrismaClient();
const now = new Date();
const emit = (value) => process.stdout.write(`${JSON.stringify(value)}\n`);

try {
  const school = await prisma.school.findUnique({ where: { id: schoolId }, select: { id: true, settings: true } });
  if (!school) throw new Error("School not found.");
  const years = await prisma.academicYear.findMany({ where: { schoolId, current: true, campusId: null },
    select: { id: true, programmeId: true, startDate: true, endDate: true } });
  const programmeYears = new Map(years.filter((year) => year.programmeId).map((year) => [year.programmeId, year]));
  const schoolYear = years.find((year) => year.programmeId === null);
  let cursor;
  let count = 0;
  while (true) {
    const students = await prisma.student.findMany({
      where: { user: { schoolId }, archivedAt: null },
      select: { id: true, campusId: true, gradeId: true, classId: true,
        campus: { select: { schoolId: true, active: true } },
        grade: { select: { level: true, campusId: true } },
        class: { select: { campusId: true, gradeId: true, programmeId: true, programme: { select: {
          active: true, gradeFrom: true, gradeTo: true, curriculum: { select: { schoolId: true, active: true } },
          gradeMappings: { select: { campusId: true, gradeId: true } },
        } } } },
        yearEnrollments: { select: { academicYearId: true, status: true, startDate: true, endDate: true } } },
      orderBy: { id: "asc" }, take: 200, ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
    if (!students.length) break;
    for (const student of students) {
      const year = programmeYears.get(student.class.programmeId) ?? schoolYear;
      const programme = student.class.programme;
      const end = year && new Date(year.endDate.getTime() + 86_400_000);
      const blockers = [];
      if (student.campus.schoolId !== schoolId || !student.campus.active) blockers.push("CAMPUS_UNAVAILABLE");
      if (student.grade.campusId !== student.campusId || student.class.campusId !== student.campusId ||
          student.class.gradeId !== student.gradeId) blockers.push("HOMEROOM_OR_GRADE_MISMATCH");
      if (!year) blockers.push("NO_CURRENT_YEAR");
      else if (now < year.startDate || now >= end) blockers.push("CURRENT_YEAR_OUTSIDE_DATES");
      if (!programme) blockers.push("NO_HOMEROOM_PROGRAMME");
      else {
        if (programme.curriculum.schoolId !== schoolId || !programme.curriculum.active || !programme.active) blockers.push("PROGRAMME_UNAVAILABLE");
        if (student.grade.level < programme.gradeFrom || student.grade.level > programme.gradeTo) blockers.push("GRADE_OUTSIDE_PROGRAMME_RANGE");
        const mapped = programme.gradeMappings.filter((mapping) => mapping.campusId === student.campusId);
        if (mapped.length && !mapped.some((mapping) => mapping.gradeId === student.gradeId)) blockers.push("GRADE_NOT_CONFIGURED");
      }
      if (year && student.yearEnrollments.some((enrollment) => enrollment.academicYearId === year.id)) blockers.push("YEAR_ENROLLMENT_EXISTS");
      emit({ type: "student", studentId: student.id, campusId: student.campusId,
        gradeId: student.gradeId, homeroomId: student.classId, programmeId: student.class.programmeId,
        currentYearId: year?.id ?? null, blockers });
      count++;
    }
    cursor = students[students.length - 1].id;
  }
  const [lessons, assignments, exams, results, attendance] = await Promise.all([
    prisma.lesson.count({ where: { campus: { schoolId } } }),
    prisma.assignment.count({ where: { campus: { schoolId } } }),
    prisma.exam.count({ where: { campus: { schoolId } } }),
    prisma.result.count({ where: { campus: { schoolId } } }),
    prisma.attendance.count({ where: { campus: { schoolId } } }),
  ]);
  emit({ type: "summary", schoolId, activeStudents: count,
    legacy: { lessons, assignments, exams, results, attendance },
    note: "Read-only preview; no records were created. Historical years and memberships cannot be inferred reliably." });
} finally {
  await prisma.$disconnect();
}
