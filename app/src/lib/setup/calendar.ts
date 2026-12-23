import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { lockAcademicSetup } from "@/lib/academic/setup-lock";
import { SetupError, type SetupActor } from "./errors";

export type CalendarDates = { name: string; startDate: Date; endDate: Date };

const serializable = { isolationLevel: Prisma.TransactionIsolationLevel.Serializable };
const correctionRequired = "This year has started. Confirm a correction and give a reason of 10–500 characters.";

function parseDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value ? null : parsed;
}

export function calendarInput(name: string, start: string, end: string): CalendarDates | null {
  const startDate = parseDate(start);
  const endDate = parseDate(end);
  return name && name.length <= 100 && startDate && endDate && startDate <= endDate
    ? { name, startDate, endDate }
    : null;
}

const snapshot = (data: CalendarDates) => ({
  name: data.name,
  startDate: data.startDate.toISOString(),
  endDate: data.endDate.toISOString(),
});

export function listCalendar(schoolId: string) {
  return prisma.academicYear.findMany({
    where: { schoolId, campusId: null },
    select: {
      id: true,
      name: true,
      startDate: true,
      endDate: true,
      current: true,
      startedAt: true,
      programmeId: true,
      terms: { select: { id: true, name: true, startDate: true, endDate: true }, orderBy: { startDate: "asc" } },
    },
    orderBy: { startDate: "desc" },
  });
}

export async function createYear(actor: SetupActor, data: CalendarDates, programmeId: string | null) {
  return prisma.$transaction(async (tx) => {
    if (
      programmeId &&
      !(await tx.programme.findFirst({
        where: { id: programmeId, active: true, curriculum: { schoolId: actor.schoolId, active: true } },
      }))
    )
      throw new SetupError("Select an available programme.");
    const year = await tx.academicYear.create({ data: { ...data, schoolId: actor.schoolId, programmeId } });
    await tx.auditLog.create({
      data: {
        userId: actor.uid,
        schoolId: actor.schoolId,
        action: "create",
        entity: "academic-year",
        entityId: year.id,
      },
    });
    return year;
  });
}

export async function startYear(actor: SetupActor, yearId: string) {
  await prisma.$transaction(async (tx) => {
    await lockAcademicSetup(tx, actor.schoolId);
    await tx.$queryRaw`SELECT "id" FROM "AcademicYear" WHERE "id" = ${yearId} AND "schoolId" = ${actor.schoolId} FOR UPDATE`;
    const year = await tx.academicYear.findFirst({ where: { id: yearId, schoolId: actor.schoolId } });
    if (!year) throw new SetupError("Academic year not found.", 404);
    if (!year.current) throw new SetupError("Set this year as current before starting it.", 409);
    if (year.startedAt) throw new SetupError("This year has already started.", 409);
    if (!(await tx.academicTerm.count({ where: { academicYearId: year.id } })))
      throw new SetupError("Add at least one term before starting the year.", 409);
    const startedAt = new Date();
    await tx.academicYear.update({ where: { id: year.id }, data: { startedAt } });
    await tx.auditLog.create({
      data: {
        userId: actor.uid,
        schoolId: actor.schoolId,
        action: "start",
        entity: "academic-year",
        entityId: year.id,
        beforeJson: { startedAt: null },
        afterJson: { startedAt: startedAt.toISOString() },
      },
    });
  }, serializable);
}

export async function setCurrentYear(actor: SetupActor, yearId: string) {
  await prisma.$transaction(async (tx) => {
    const year = await tx.academicYear.findFirst({ where: { id: yearId, schoolId: actor.schoolId } });
    if (!year) throw new SetupError("Academic year not found.", 404);
    await tx.academicYear.updateMany({
      where: { schoolId: actor.schoolId, campusId: null, programmeId: year.programmeId, current: true },
      data: { current: false },
    });
    await tx.academicYear.update({ where: { id: year.id }, data: { current: true } });
    await tx.auditLog.create({
      data: {
        userId: actor.uid,
        schoolId: actor.schoolId,
        action: "update",
        entity: "academic-year",
        entityId: year.id,
      },
    });
  }, serializable);
}

export async function clearProgrammeCurrentYear(actor: SetupActor, yearId: string) {
  await prisma.$transaction(async (tx) => {
    const year = await tx.academicYear.findFirst({
      where: { id: yearId, schoolId: actor.schoolId, current: true, programmeId: { not: null } },
    });
    if (!year) throw new SetupError("Current programme year not found.", 404);
    await tx.academicYear.update({ where: { id: year.id }, data: { current: false } });
    await tx.auditLog.create({
      data: {
        userId: actor.uid,
        schoolId: actor.schoolId,
        action: "update",
        entity: "academic-year",
        entityId: year.id,
      },
    });
  });
}

export async function updateYear(
  actor: SetupActor,
  yearId: string,
  data: CalendarDates,
  correctionReason: string | null,
) {
  await prisma.$transaction(async (tx) => {
    await lockAcademicSetup(tx, actor.schoolId);
    await tx.$queryRaw`SELECT "id" FROM "AcademicYear" WHERE "id" = ${yearId} AND "schoolId" = ${actor.schoolId} FOR UPDATE`;
    const year = await tx.academicYear.findFirst({ where: { id: yearId, schoolId: actor.schoolId } });
    if (!year) throw new SetupError("Academic year not found.", 404);
    const datesChanged =
      data.startDate.getTime() !== year.startDate.getTime() || data.endDate.getTime() !== year.endDate.getTime();
    const reason = year.startedAt && datesChanged ? correctionReason : null;
    if (year.startedAt && datesChanged && !reason) throw new SetupError(correctionRequired, 409);
    const outside = await tx.academicTerm.findFirst({
      where: {
        academicYearId: year.id,
        OR: [{ startDate: { lt: data.startDate } }, { endDate: { gt: data.endDate } }],
      },
    });
    if (outside) throw new SetupError("The academic year must include all existing terms.", 409);
    const afterEnd = new Date(data.endDate);
    afterEnd.setUTCDate(afterEnd.getUTCDate() + 1);
    const outsideDate = { lt: data.startDate };
    const afterDate = { gte: afterEnd };
    const [enrollment, section] = await Promise.all([
      tx.studentYearEnrollment.findFirst({
        where: {
          academicYearId: year.id,
          OR: [{ startDate: outsideDate }, { startDate: afterDate }, { endDate: outsideDate }, { endDate: afterDate }],
        },
      }),
      tx.subjectSection.findFirst({
        where: {
          academicYearId: year.id,
          OR: [
            {
              enrollments: {
                some: {
                  OR: [
                    { joinedAt: outsideDate },
                    { joinedAt: afterDate },
                    { leftAt: outsideDate },
                    { leftAt: afterDate },
                  ],
                },
              },
            },
            {
              teachers: {
                some: {
                  OR: [
                    { startDate: outsideDate },
                    { startDate: afterDate },
                    { endDate: outsideDate },
                    { endDate: afterDate },
                  ],
                },
              },
            },
            {
              lessons: {
                some: {
                  OR: [
                    { startsAt: outsideDate },
                    { startsAt: afterDate },
                    { endsAt: outsideDate },
                    { endsAt: afterDate },
                  ],
                },
              },
            },
            { tasks: { some: { OR: [{ dueAt: outsideDate }, { dueAt: afterDate }] } } },
            { attendance: { some: { OR: [{ date: outsideDate }, { date: afterDate }] } } },
          ],
        },
      }),
    ]);
    if (enrollment || section)
      throw new SetupError("The academic year must include its existing enrollments and class activities.", 409);
    await tx.academicYear.update({ where: { id: year.id }, data });
    await tx.auditLog.create({
      data: {
        userId: actor.uid,
        schoolId: actor.schoolId,
        action: "update",
        entity: "academic-year",
        entityId: year.id,
        beforeJson: snapshot(year),
        afterJson: { ...snapshot(data), ...(reason ? { correctionReason: reason } : {}) },
      },
    });
  }, serializable);
}

export async function createTerm(
  actor: SetupActor,
  yearId: string,
  data: CalendarDates,
  correctionReason: string | null,
) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "AcademicYear" WHERE "id" = ${yearId} AND "schoolId" = ${actor.schoolId} FOR UPDATE`;
    const year = await tx.academicYear.findFirst({ where: { id: yearId, schoolId: actor.schoolId } });
    if (!year) throw new SetupError("Academic year not found.", 404);
    const reason = year.startedAt ? correctionReason : null;
    if (year.startedAt && !reason) throw new SetupError(correctionRequired, 409);
    if (data.startDate < year.startDate || data.endDate > year.endDate)
      throw new SetupError("Term dates must fall within the academic year.", 409);
    const overlap = await tx.academicTerm.findFirst({
      where: { academicYearId: year.id, startDate: { lte: data.endDate }, endDate: { gte: data.startDate } },
    });
    if (overlap) throw new SetupError("Terms in the same year cannot overlap.", 409);
    const term = await tx.academicTerm.create({ data: { ...data, academicYearId: year.id } });
    await tx.auditLog.create({
      data: {
        userId: actor.uid,
        schoolId: actor.schoolId,
        action: "create",
        entity: "academic-term",
        entityId: term.id,
        afterJson: { ...snapshot(term), ...(reason ? { correctionReason: reason } : {}) },
      },
    });
    return term;
  }, serializable);
}

export async function updateTerm(
  actor: SetupActor,
  termId: string,
  data: CalendarDates,
  correctionReason: string | null,
) {
  await prisma.$transaction(async (tx) => {
    const identity = await tx.academicTerm.findFirst({
      where: { id: termId, academicYear: { schoolId: actor.schoolId } },
      select: { academicYearId: true },
    });
    if (!identity) throw new SetupError("Academic term not found.", 404);
    await tx.$queryRaw`SELECT "id" FROM "AcademicYear" WHERE "id" = ${identity.academicYearId} AND "schoolId" = ${actor.schoolId} FOR UPDATE`;
    const term = await tx.academicTerm.findFirst({
      where: { id: termId, academicYear: { schoolId: actor.schoolId } },
      include: { academicYear: true },
    });
    if (!term) throw new SetupError("Academic term not found.", 404);
    const year = term.academicYear;
    const datesChanged =
      data.startDate.getTime() !== term.startDate.getTime() || data.endDate.getTime() !== term.endDate.getTime();
    const reason = year.startedAt && datesChanged ? correctionReason : null;
    if (year.startedAt && datesChanged && !reason) throw new SetupError(correctionRequired, 409);
    if (data.startDate < year.startDate || data.endDate > year.endDate)
      throw new SetupError("Term dates must fall within the academic year.", 409);
    const overlap = await tx.academicTerm.findFirst({
      where: {
        id: { not: term.id },
        academicYearId: year.id,
        startDate: { lte: data.endDate },
        endDate: { gte: data.startDate },
      },
    });
    if (overlap) throw new SetupError("Terms in the same year cannot overlap.", 409);
    const afterEnd = new Date(data.endDate);
    afterEnd.setUTCDate(afterEnd.getUTCDate() + 1);
    const outside = await tx.academicTask.findFirst({
      where: { academicTermId: term.id, OR: [{ dueAt: { lt: data.startDate } }, { dueAt: { gte: afterEnd } }] },
    });
    if (outside) throw new SetupError("The term must include due dates of its linked tasks.", 409);
    await tx.academicTerm.update({ where: { id: term.id }, data });
    await tx.auditLog.create({
      data: {
        userId: actor.uid,
        schoolId: actor.schoolId,
        action: "update",
        entity: "academic-term",
        entityId: term.id,
        beforeJson: snapshot(term),
        afterJson: { ...snapshot(data), ...(reason ? { correctionReason: reason } : {}) },
      },
    });
  }, serializable);
}
