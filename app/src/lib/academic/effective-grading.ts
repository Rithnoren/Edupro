import type { Prisma } from "@prisma/client";
import { gradingRules, markingBoundaries } from "./grading-scheme";

export async function programmeWithGrading(tx: Prisma.TransactionClient, schoolId: string, programmeId: string) {
  return tx.programme.findFirstOrThrow({
    where: { id: programmeId, curriculum: { schoolId } },
    include: { boundaries: true },
  });
}

/** For a subject class: the year's grading rules decide, and programme boundaries apply until it has some. */
export async function sectionGrading(
  tx: Prisma.TransactionClient,
  schoolId: string,
  section: { programmeId: string; academicYearId: string; subjectId: string },
) {
  const { programmeId, academicYearId, subjectId } = section;
  const [programme, scheme, subject] = await Promise.all([
    programmeWithGrading(tx, schoolId, programmeId),
    tx.gradingScheme.findUnique({ where: { programmeId_academicYearId: { programmeId, academicYearId } } }),
    tx.subject.findUniqueOrThrow({ where: { id: subjectId }, select: { kind: true } }),
  ]);
  return scheme
    ? { ...programme, boundaries: markingBoundaries(gradingRules.parse(scheme.rules), subject.kind) }
    : programme;
}
