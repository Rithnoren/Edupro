import type { Prisma } from "@prisma/client";

export async function availableCampusProgramme(
  tx: Prisma.TransactionClient, schoolId: string, campusId: string, programmeId: string,
) {
  const [campus, programme] = await Promise.all([
    tx.campus.findFirst({ where: { id: campusId, schoolId, active: true }, select: { id: true } }),
    tx.programme.findFirst({ where: { id: programmeId, active: true, curriculum: { schoolId, active: true } } }),
  ]);
  return campus && programme ? programme : null;
}

export async function programmeRangeConflict(
  tx: Prisma.TransactionClient, campusId: string, programmeId: string, range: { gradeFrom: number; gradeTo: number },
) {
  return tx.grade.findFirst({ where: {
    campusId, OR: [{ level: { lt: range.gradeFrom } }, { level: { gt: range.gradeTo } }],
    AND: [{ OR: [
      { programmes: { some: { programmeId } } },
      { sections: { some: { section: { programmeId } } } },
      { yearEnrollments: { some: { programmeId } } },
      { classes: { some: { programmeId } } },
    ] }],
  }, select: { id: true } });
}
