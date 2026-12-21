import type { Prisma } from "@prisma/client";

function closingDate(start: Date, yearEnd: Date, at: Date) {
  const last = new Date(yearEnd);
  last.setUTCDate(last.getUTCDate() + 1);
  last.setTime(last.getTime() - 1);
  const end = at > last ? last : at;
  return start > end ? start : end;
}

export async function closeStudentMemberships(
  tx: Prisma.TransactionClient,
  studentId: string,
  campusId: string,
  at: Date,
  status: "TRANSFERRED" | "WITHDRAWN",
) {
  const [sections, years] = await Promise.all([
    tx.sectionEnrollment.findMany({
      where: { studentId, OR: [{ leftAt: null }, { leftAt: { gt: at } }], section: { campusId } },
      select: { id: true, joinedAt: true, section: { select: { academicYear: { select: { endDate: true } } } } },
    }),
    tx.studentYearEnrollment.findMany({
      where: { studentId, campusId, status: "ENROLLED", OR: [{ endDate: null }, { endDate: { gt: at } }] },
      select: { id: true, startDate: true, academicYear: { select: { endDate: true } } },
    }),
  ]);
  for (const section of sections) {
    await tx.sectionEnrollment.update({ where: { id: section.id },
      data: { leftAt: closingDate(section.joinedAt, section.section.academicYear.endDate, at) } });
  }
  for (const year of years) {
    await tx.studentYearEnrollment.update({ where: { id: year.id },
      data: { endDate: closingDate(year.startDate, year.academicYear.endDate, at), status } });
  }
}
