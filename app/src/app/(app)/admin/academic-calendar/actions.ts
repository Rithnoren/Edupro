"use server";

import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { isAcademicSetupConflict, lockAcademicSetup } from "@/lib/academic/setup-lock";
import { str, superAdmin } from "../shared";

const basePath = "/admin/academic-calendar";

function viewPath(fd: FormData) {
  const programme = str(fd, "view_programme");
  return programme ? `${basePath}?programme=${encodeURIComponent(programme)}` : basePath;
}

function go(path: string, error?: string): never {
  return redirect(
    `${path}${path.includes("?") ? "&" : "?"}${error ? `error=${encodeURIComponent(error)}` : "saved=1"}`,
  );
}

function date(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value ? null : parsed;
}

function inputs(fd: FormData) {
  const name = str(fd, "name");
  const startDate = date(str(fd, "startDate"));
  const endDate = date(str(fd, "endDate"));
  return name && name.length <= 100 && startDate && endDate && startDate <= endDate
    ? { name, startDate, endDate }
    : null;
}

function correction(fd: FormData) {
  const reason = str(fd, "correctionReason");
  return fd.get("correction") === "on" && reason.length >= 10 && reason.length <= 500 ? reason : null;
}

const correctionError = "This year has started. Confirm a correction and give a reason of 10–500 characters.";

export async function createAcademicYear(fd: FormData) {
  const ctx = await superAdmin();
  const path = viewPath(fd);
  const data = inputs(fd);
  if (!data) return go(path, "Enter a name and a valid start and end date.");
  const programmeId = str(fd, "programmeId") || null;
  await prisma.$transaction(async (tx) => {
    if (
      programmeId &&
      !(await tx.programme.findFirst({
        where: { id: programmeId, active: true, curriculum: { schoolId: ctx.schoolId, active: true } },
      }))
    )
      return go(path, "Select an available programme.");
    const year = await tx.academicYear.create({ data: { ...data, schoolId: ctx.schoolId, programmeId } });
    await tx.auditLog.create({
      data: { userId: ctx.uid, schoolId: ctx.schoolId, action: "create", entity: "academic-year", entityId: year.id },
    });
  });
  revalidatePath(basePath);
  return go(path);
}

export async function startAcademicYear(id: string, fd: FormData) {
  const ctx = await superAdmin();
  const path = viewPath(fd);
  if (fd.get("confirmStart") !== "on") return go(path, "Confirm that you want to start this year.");
  try {
    await prisma.$transaction(
      async (tx) => {
        await lockAcademicSetup(tx, ctx.schoolId);
        await tx.$queryRaw`SELECT "id" FROM "AcademicYear" WHERE "id" = ${id} AND "schoolId" = ${ctx.schoolId} FOR UPDATE`;
        const year = await tx.academicYear.findFirst({ where: { id, schoolId: ctx.schoolId } });
        if (!year) return go(path, "Academic year not found.");
        if (!year.current) return go(path, "Set this year as current before starting it.");
        if (year.startedAt) return go(path, "This year has already started.");
        const startedAt = new Date();
        await tx.academicYear.update({ where: { id: year.id }, data: { startedAt } });
        await tx.auditLog.create({
          data: {
            userId: ctx.uid,
            schoolId: ctx.schoolId,
            action: "start",
            entity: "academic-year",
            entityId: year.id,
            beforeJson: { startedAt: null },
            afterJson: { startedAt: startedAt.toISOString() },
          },
        });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  } catch (error) {
    if (isAcademicSetupConflict(error)) return go(path, "The year changed at the same time. Please try again.");
    throw error;
  }
  revalidatePath(basePath);
  return go(path);
}

export async function setCurrentAcademicYear(id: string, fd: FormData) {
  const ctx = await superAdmin();
  const path = viewPath(fd);
  try {
    await prisma.$transaction(
      async (tx) => {
        const year = await tx.academicYear.findFirst({ where: { id, schoolId: ctx.schoolId } });
        if (!year) return go(path, "Academic year not found.");
        await tx.academicYear.updateMany({
          where: { schoolId: ctx.schoolId, campusId: null, programmeId: year.programmeId, current: true },
          data: { current: false },
        });
        await tx.academicYear.update({ where: { id: year.id }, data: { current: true } });
        await tx.auditLog.create({
          data: {
            userId: ctx.uid,
            schoolId: ctx.schoolId,
            action: "update",
            entity: "academic-year",
            entityId: year.id,
          },
        });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  } catch (error) {
    if (
      (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") ||
      isAcademicSetupConflict(error)
    ) {
      return go(path, "The current year changed at the same time. Please try again.");
    }
    throw error;
  }
  revalidatePath(basePath);
  return go(path);
}

export async function clearProgrammeYear(id: string, fd: FormData) {
  const ctx = await superAdmin();
  const path = viewPath(fd);
  await prisma.$transaction(async (tx) => {
    const year = await tx.academicYear.findFirst({
      where: { id, schoolId: ctx.schoolId, current: true, programmeId: { not: null } },
    });
    if (!year) return go(path, "Current programme year not found.");
    await tx.academicYear.update({ where: { id: year.id }, data: { current: false } });
    await tx.auditLog.create({
      data: { userId: ctx.uid, schoolId: ctx.schoolId, action: "update", entity: "academic-year", entityId: year.id },
    });
  });
  revalidatePath(basePath);
  return go(path);
}

export async function createAcademicTerm(yearId: string, fd: FormData) {
  const ctx = await superAdmin();
  const path = viewPath(fd);
  const data = inputs(fd);
  if (!data) return go(path, "Enter a name and a valid start and end date.");
  try {
    await prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT "id" FROM "AcademicYear" WHERE "id" = ${yearId} AND "schoolId" = ${ctx.schoolId} FOR UPDATE`;
        const year = await tx.academicYear.findFirst({ where: { id: yearId, schoolId: ctx.schoolId } });
        if (!year) return go(path, "Academic year not found.");
        const reason = year.startedAt ? correction(fd) : null;
        if (year.startedAt && !reason) return go(path, correctionError);
        if (data.startDate < year.startDate || data.endDate > year.endDate) {
          return go(path, "Term dates must fall within the academic year.");
        }
        const overlap = await tx.academicTerm.findFirst({
          where: { academicYearId: year.id, startDate: { lte: data.endDate }, endDate: { gte: data.startDate } },
        });
        if (overlap) return go(path, "Terms in the same year cannot overlap.");
        const term = await tx.academicTerm.create({ data: { ...data, academicYearId: year.id } });
        await tx.auditLog.create({
          data: {
            userId: ctx.uid,
            schoolId: ctx.schoolId,
            action: "create",
            entity: "academic-term",
            entityId: term.id,
            afterJson: {
              name: term.name,
              startDate: term.startDate.toISOString(),
              endDate: term.endDate.toISOString(),
              ...(reason ? { correctionReason: reason } : {}),
            },
          },
        });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002")
      return go(path, "A term with that name already exists.");
    if (isAcademicSetupConflict(error)) return go(path, "The year changed at the same time. Please try again.");
    throw error;
  }
  revalidatePath(basePath);
  return go(path);
}

export async function updateAcademicYear(yearId: string, fd: FormData) {
  const ctx = await superAdmin();
  const path = viewPath(fd);
  const data = inputs(fd);
  if (!data) return go(path, "Enter a name and a valid start and end date.");
  try {
    await prisma.$transaction(
      async (tx) => {
        await lockAcademicSetup(tx, ctx.schoolId);
        await tx.$queryRaw`SELECT "id" FROM "AcademicYear" WHERE "id" = ${yearId} AND "schoolId" = ${ctx.schoolId} FOR UPDATE`;
        const year = await tx.academicYear.findFirst({ where: { id: yearId, schoolId: ctx.schoolId } });
        if (!year) return go(path, "Academic year not found.");
        const datesChanged =
          data.startDate.getTime() !== year.startDate.getTime() || data.endDate.getTime() !== year.endDate.getTime();
        const reason = year.startedAt && datesChanged ? correction(fd) : null;
        if (year.startedAt && datesChanged && !reason) return go(path, correctionError);
        const outside = await tx.academicTerm.findFirst({
          where: {
            academicYearId: year.id,
            OR: [{ startDate: { lt: data.startDate } }, { endDate: { gt: data.endDate } }],
          },
        });
        if (outside) return go(path, "The academic year must include all existing terms.");
        const afterEnd = new Date(data.endDate);
        afterEnd.setUTCDate(afterEnd.getUTCDate() + 1);
        const outsideDate = { lt: data.startDate };
        const afterDate = { gte: afterEnd };
        const [enrollment, section] = await Promise.all([
          tx.studentYearEnrollment.findFirst({
            where: {
              academicYearId: year.id,
              OR: [
                { startDate: outsideDate },
                { startDate: afterDate },
                { endDate: outsideDate },
                { endDate: afterDate },
              ],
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
          return go(path, "The academic year must include its existing enrollments and class activities.");
        await tx.academicYear.update({ where: { id: year.id }, data });
        await tx.auditLog.create({
          data: {
            userId: ctx.uid,
            schoolId: ctx.schoolId,
            action: "update",
            entity: "academic-year",
            entityId: year.id,
            beforeJson: {
              name: year.name,
              startDate: year.startDate.toISOString(),
              endDate: year.endDate.toISOString(),
            },
            afterJson: {
              name: data.name,
              startDate: data.startDate.toISOString(),
              endDate: data.endDate.toISOString(),
              ...(reason ? { correctionReason: reason } : {}),
            },
          },
        });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  } catch (error) {
    if (isAcademicSetupConflict(error)) return go(path, "The year changed at the same time. Please try again.");
    throw error;
  }
  revalidatePath(basePath);
  return go(path);
}

export async function updateAcademicTerm(termId: string, fd: FormData) {
  const ctx = await superAdmin();
  const path = viewPath(fd);
  const data = inputs(fd);
  if (!data) return go(path, "Enter a name and a valid start and end date.");
  try {
    await prisma.$transaction(
      async (tx) => {
        const identity = await tx.academicTerm.findFirst({
          where: { id: termId, academicYear: { schoolId: ctx.schoolId } },
          select: { academicYearId: true },
        });
        if (!identity) return go(path, "Academic term not found.");
        await tx.$queryRaw`SELECT "id" FROM "AcademicYear" WHERE "id" = ${identity.academicYearId} AND "schoolId" = ${ctx.schoolId} FOR UPDATE`;
        const term = await tx.academicTerm.findFirst({
          where: { id: termId, academicYear: { schoolId: ctx.schoolId } },
          include: { academicYear: true },
        });
        if (!term) return go(path, "Academic term not found.");
        const year = term.academicYear;
        const datesChanged =
          data.startDate.getTime() !== term.startDate.getTime() || data.endDate.getTime() !== term.endDate.getTime();
        const reason = year.startedAt && datesChanged ? correction(fd) : null;
        if (year.startedAt && datesChanged && !reason) return go(path, correctionError);
        if (data.startDate < year.startDate || data.endDate > year.endDate)
          return go(path, "Term dates must fall within the academic year.");
        const overlap = await tx.academicTerm.findFirst({
          where: {
            id: { not: term.id },
            academicYearId: year.id,
            startDate: { lte: data.endDate },
            endDate: { gte: data.startDate },
          },
        });
        if (overlap) return go(path, "Terms in the same year cannot overlap.");
        const afterEnd = new Date(data.endDate);
        afterEnd.setUTCDate(afterEnd.getUTCDate() + 1);
        const outside = await tx.academicTask.findFirst({
          where: { academicTermId: term.id, OR: [{ dueAt: { lt: data.startDate } }, { dueAt: { gte: afterEnd } }] },
        });
        if (outside) return go(path, "The term must include due dates of its linked tasks.");
        await tx.academicTerm.update({ where: { id: term.id }, data });
        await tx.auditLog.create({
          data: {
            userId: ctx.uid,
            schoolId: ctx.schoolId,
            action: "update",
            entity: "academic-term",
            entityId: term.id,
            beforeJson: {
              name: term.name,
              startDate: term.startDate.toISOString(),
              endDate: term.endDate.toISOString(),
            },
            afterJson: {
              name: data.name,
              startDate: data.startDate.toISOString(),
              endDate: data.endDate.toISOString(),
              ...(reason ? { correctionReason: reason } : {}),
            },
          },
        });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002")
      return go(path, "A term with that name already exists.");
    if (isAcademicSetupConflict(error)) return go(path, "The term changed at the same time. Please try again.");
    throw error;
  }
  revalidatePath(basePath);
  return go(path);
}
