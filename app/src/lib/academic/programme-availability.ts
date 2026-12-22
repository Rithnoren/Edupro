import type { Prisma } from "@prisma/client";
import { effectiveOffering } from "./campus-offering";

/**
 * The school programme as this campus offers it, or null when it is unknown, inactive, or switched off
 * for the campus. The returned grade range is the campus's effective range.
 */
export async function availableCampusProgramme(
  tx: Prisma.TransactionClient,
  schoolId: string,
  campusId: string,
  programmeId: string,
  academicYearId?: string,
) {
  const [campus, programme, row] = await Promise.all([
    tx.campus.findFirst({ where: { id: campusId, schoolId, active: true }, select: { id: true } }),
    tx.programme.findFirst({ where: { id: programmeId, curriculum: { schoolId } }, include: { curriculum: true } }),
    academicYearId
      ? tx.campusProgramme.findUnique({
          where: { campusId_programmeId_academicYearId: { campusId, programmeId, academicYearId } },
        })
      : null,
  ]);
  if (!campus || !programme) return null;
  if (!academicYearId) return programme.active && programme.curriculum.active ? programme : null;
  if (!row) return null;
  const offering = effectiveOffering(
    {
      active: row.schoolActive,
      gradeFrom: row.schoolGradeFrom,
      gradeTo: row.schoolGradeTo,
    },
    row,
  );
  return offering.offered ? { ...programme, gradeFrom: offering.gradeFrom, gradeTo: offering.gradeTo } : null;
}

export async function programmeRangeConflict(
  tx: Prisma.TransactionClient,
  campusId: string,
  programmeId: string,
  range: { gradeFrom: number; gradeTo: number },
) {
  return tx.grade.findFirst({
    where: {
      campusId,
      OR: [{ level: { lt: range.gradeFrom } }, { level: { gt: range.gradeTo } }],
      AND: [
        {
          OR: [
            { programmes: { some: { programmeId } } },
            { sections: { some: { section: { programmeId } } } },
            { yearEnrollments: { some: { programmeId } } },
            { classes: { some: { programmeId } } },
          ],
        },
      ],
    },
    select: { id: true },
  });
}

/**
 * A year-specific offering cannot exclude records already created in that year.
 */
export async function offeringConflict(
  tx: Prisma.TransactionClient,
  campusId: string,
  programmeId: string,
  academicYearId: string,
  next: { offered: boolean; gradeFrom: number; gradeTo: number },
) {
  const outside = { OR: [{ level: { lt: next.gradeFrom } }, { level: { gt: next.gradeTo } }] };
  const gradeFilter = next.offered ? { grade: outside } : {};
  const [enrollment, section, sectionGrade] = await Promise.all([
    tx.studentYearEnrollment.findFirst({
      where: {
        campusId,
        programmeId,
        academicYearId,
        ...gradeFilter,
      },
      select: { id: true },
    }),
    next.offered
      ? null
      : tx.subjectSection.findFirst({ where: { campusId, programmeId, academicYearId }, select: { id: true } }),
    next.offered
      ? tx.sectionGrade.findFirst({
          where: {
            campusId,
            section: { programmeId, academicYearId },
            grade: outside,
          },
          select: { sectionId: true },
        })
      : null,
  ]);
  if (enrollment) return "Enrollments in this academic year use the programme or an excluded grade.";
  if (section || sectionGrade) return "Teaching sections in this academic year use the programme or an excluded grade.";
  return null;
}
