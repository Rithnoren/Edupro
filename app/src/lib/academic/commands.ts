import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import type { Ctx } from "@/lib/auth/context";
import type { AcademicCommand } from "./contracts";
import { makeGradeSnapshot, readGradeSnapshot, reviseGradeSnapshot } from "./grade-snapshot";
import { resolveCurrentYear } from "./calendar";
import { availableCampusProgramme, offeringConflict } from "./programme-availability";
import { effectiveOffering, validateOfferingRange } from "./campus-offering";
import { lockAcademicSetup } from "./setup-lock";
import { programmeWithGrading } from "./effective-grading";

type Tx = Prisma.TransactionClient;

export class AcademicError extends Error {
  constructor(
    message: string,
    public readonly status = 400,
  ) {
    super(message);
  }
}

function withinYear(date: Date, year: { startDate: Date; endDate: Date }) {
  const end = new Date(year.endDate);
  end.setUTCDate(end.getUTCDate() + 1);
  return date >= year.startDate && date < end;
}

export function yearEndCutoff(now = new Date()) {
  const cutoff = new Date(now);
  cutoff.setUTCDate(cutoff.getUTCDate() - 1);
  return cutoff;
}

function admin(ctx: Ctx) {
  if (ctx.role !== "SUPER_ADMIN" && ctx.role !== "CAMPUS_ADMIN") {
    throw new AcademicError("Administrator access required.", 403);
  }
}

async function campus(tx: Tx, ctx: Ctx, id: string) {
  const row = await tx.campus.findFirst({
    where: { id: { equals: id, in: ctx.allowedCampusIds }, schoolId: ctx.schoolId, active: true },
  });
  if (!row) throw new AcademicError("Campus not found or unavailable.", 404);
  return row;
}

async function yearInCampus(tx: Tx, ctx: Ctx, yearId: string, programmeId: string) {
  const year = await tx.academicYear.findFirst({
    where: { id: yearId, schoolId: ctx.schoolId, campusId: null, OR: [{ programmeId: null }, { programmeId }] },
  });
  if (!year) throw new AcademicError("Academic year is not available for this programme.");
  if (year.current || withinYear(new Date(), year)) {
    const currentYears = await tx.academicYear.findMany({
      where: { schoolId: ctx.schoolId, current: true, campusId: null, OR: [{ programmeId: null }, { programmeId }] },
      select: { id: true, current: true, programmeId: true },
    });
    const effective = resolveCurrentYear(currentYears, programmeId);
    if (effective && effective.id !== year.id) {
      throw new AcademicError("Select the current academic year for this programme.");
    }
  }
  return year;
}

async function sectionForWrite(tx: Tx, ctx: Ctx, sectionId: string, teachersAllowed: boolean) {
  const section = await tx.subjectSection.findFirst({
    where: { id: sectionId, campusId: { in: ctx.allowedCampusIds }, campus: { schoolId: ctx.schoolId, active: true } },
    include: { academicYear: true },
  });
  if (!section) throw new AcademicError("Section not found.", 404);
  if (ctx.role === "SUPER_ADMIN" || ctx.role === "CAMPUS_ADMIN") return section;
  if (teachersAllowed && ctx.role === "TEACHER" && ctx.profileId) {
    if (section.academicYear.endDate <= yearEndCutoff()) throw new AcademicError("This academic year has ended.", 403);
    const now = new Date();
    const assigned = await tx.sectionTeacher.findFirst({
      where: {
        sectionId,
        teacherId: ctx.profileId,
        startDate: { lte: now },
        OR: [{ endDate: null }, { endDate: { gt: now } }],
      },
    });
    if (assigned) return section;
  }
  throw new AcademicError("You cannot edit this section.", 403);
}

async function audit(
  tx: Tx,
  ctx: Ctx,
  command: AcademicCommand,
  entityId: string,
  campusId: string,
  changes?: { beforeJson: Prisma.InputJsonObject; afterJson: Prisma.InputJsonObject },
) {
  await tx.auditLog.create({
    data: {
      userId: ctx.uid,
      schoolId: ctx.schoolId,
      action: command.action,
      entity: "academic-structure",
      entityId,
      campusId,
      ...changes,
    },
  });
}

async function lockStudent(tx: Tx, studentId: string) {
  await tx.$queryRaw`SELECT "id" FROM "Student" WHERE "id" = ${studentId} FOR UPDATE`;
}

async function validateGrades(
  tx: Tx,
  gradeIds: string[],
  campusId: string,
  programme: { gradeFrom: number; gradeTo: number },
) {
  if (new Set(gradeIds).size !== gradeIds.length) throw new AcademicError("Duplicate grades are not allowed.");
  const grades = await tx.grade.findMany({ where: { id: { in: gradeIds }, campusId } });
  if (
    grades.length !== gradeIds.length ||
    grades.some((grade) => grade.level < programme.gradeFrom || grade.level > programme.gradeTo)
  ) {
    throw new AcademicError("Every grade must belong to this campus and be within the programme's range.");
  }
}

export async function setProgrammeGrades(
  tx: Tx,
  ctx: Ctx,
  command: Extract<AcademicCommand, { action: "set-programme-grades" }>,
) {
  admin(ctx);
  await campus(tx, ctx, command.campusId);
  await tx.$queryRaw`SELECT "id" FROM "Programme" WHERE "id" = ${command.programmeId} FOR SHARE`;
  const programme = await availableCampusProgramme(tx, ctx.schoolId, command.campusId, command.programmeId);
  if (!programme) throw new AcademicError("Programme not found.", 404);
  await validateGrades(tx, command.gradeIds, command.campusId, programme);
  if (command.gradeIds.length) {
    const [enrollment, sectionGrade, existingClass] = await Promise.all([
      tx.studentYearEnrollment.findFirst({
        where: {
          campusId: command.campusId,
          programmeId: programme.id,
          gradeId: { notIn: command.gradeIds },
          academicYear: { endDate: { gt: yearEndCutoff() } },
          OR: [{ endDate: null }, { endDate: { gt: new Date() } }],
        },
      }),
      tx.sectionGrade.findFirst({
        where: {
          campusId: command.campusId,
          gradeId: { notIn: command.gradeIds },
          section: { programmeId: programme.id, academicYear: { endDate: { gt: yearEndCutoff() } } },
        },
      }),
      tx.class.findFirst({
        where: {
          campusId: command.campusId,
          programmeId: programme.id,
          gradeId: { notIn: command.gradeIds },
        },
        select: { id: true },
      }),
    ]);
    if (enrollment || sectionGrade || existingClass) {
      throw new AcademicError(
        "Selected grades must include existing classes and current or future enrollments and section grade selections.",
        409,
      );
    }
  }
  await tx.programmeGrade.deleteMany({ where: { programmeId: programme.id, campusId: command.campusId } });
  if (command.gradeIds.length)
    await tx.programmeGrade.createMany({
      data: command.gradeIds.map((gradeId) => ({
        programmeId: programme.id,
        campusId: command.campusId,
        gradeId,
      })),
    });
  await audit(tx, ctx, command, programme.id, command.campusId);
  return { programmeId: programme.id, campusId: command.campusId, gradeIds: command.gradeIds };
}

async function loadSchoolProgramme(tx: Tx, ctx: Ctx, programmeId: string) {
  const programme = await tx.programme.findFirst({
    where: { id: programmeId, curriculum: { schoolId: ctx.schoolId } },
  });
  if (!programme) throw new AcademicError("Programme not found.", 404);
  return programme;
}

async function changeCampusProgramme(
  tx: Tx,
  ctx: Ctx,
  command: Extract<AcademicCommand, { action: "set-campus-programme" | "clear-campus-programme" }>,
) {
  admin(ctx);
  await campus(tx, ctx, command.campusId);
  const programme = await loadSchoolProgramme(tx, ctx, command.programmeId);
  const year = await tx.academicYear.findFirst({
    where: {
      id: command.academicYearId,
      schoolId: ctx.schoolId,
      campusId: null,
      OR: [{ programmeId: null }, { programmeId: programme.id }],
    },
  });
  if (!year) throw new AcademicError("Academic year is not available for this programme.", 404);
  const where = {
    campusId_programmeId_academicYearId: {
      campusId: command.campusId,
      programmeId: programme.id,
      academicYearId: year.id,
    },
  };
  const existing = await tx.campusProgramme.findUnique({ where });
  if (!existing) throw new AcademicError("Programme offering not found for this academic year.", 404);
  if (existing.locked || year.offeringsLocked || year.endDate <= yearEndCutoff()) {
    throw new AcademicError("This academic year's offerings are locked.", 409);
  }
  const school = {
    active: existing.schoolActive,
    gradeFrom: existing.schoolGradeFrom,
    gradeTo: existing.schoolGradeTo,
  };
  const active = command.action === "clear-campus-programme" ? true : command.active;
  const range =
    command.action === "clear-campus-programme" || !active
      ? { gradeFrom: null, gradeTo: null }
      : { gradeFrom: command.gradeFrom, gradeTo: command.gradeTo };
  if (active && !school.active && command.action === "set-campus-programme") {
    throw new AcademicError("The school has switched this programme off.", 409);
  }
  const invalid = validateOfferingRange(school, range);
  if (invalid) throw new AcademicError(invalid);
  const before = effectiveOffering(school, existing);
  const next = effectiveOffering(school, { active, ...range });
  const restricts = next.offered
    ? !before.offered || next.gradeFrom > before.gradeFrom || next.gradeTo < before.gradeTo
    : before.offered;
  if (restricts) {
    const conflict = await offeringConflict(tx, command.campusId, programme.id, year.id, next);
    if (conflict) throw new AcademicError(conflict, 409);
  }
  await tx.campusProgramme.update({ where, data: { active, ...range, updatedById: ctx.uid } });
  await audit(tx, ctx, command, programme.id, command.campusId, {
    beforeJson: { ...before, academicYearId: year.id },
    afterJson: { ...next, academicYearId: year.id },
  });
  return { campusId: command.campusId, programmeId: programme.id, academicYearId: year.id, ...next };
}

async function ensureMembershipEnd(tx: Tx, studentId: string, sectionId: string, end: Date) {
  const nextDay = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate() + 1));
  const [attendance, submission] = await Promise.all([
    tx.sectionAttendance.findFirst({ where: { studentId, sectionId, date: { gte: nextDay } }, select: { id: true } }),
    tx.taskSubmission.findFirst({
      where: { studentId, task: { sectionId }, submittedAt: { gt: end } },
      select: { id: true },
    }),
  ]);
  if (attendance || submission)
    throw new AcademicError("The end date cannot be before recorded attendance or submitted work.");
}

export async function executeAcademicCommand(ctx: Ctx, command: AcademicCommand) {
  return prisma.$transaction(
    async (tx) => {
      if (
        [
          "set-programme-grades",
          "set-campus-programme",
          "clear-campus-programme",
          "set-section-grades",
          "create-year-enrollment",
          "create-section",
          "enroll-student",
        ].includes(command.action)
      ) {
        await lockAcademicSetup(tx, ctx.schoolId);
      }
      if (command.action === "link-guardian" || command.action === "unlink-guardian") {
        admin(ctx);
        await lockStudent(tx, command.studentId);
        const student = await tx.student.findFirst({
          where: {
            id: command.studentId,
            campusId: { in: ctx.allowedCampusIds },
            user: { schoolId: ctx.schoolId },
          },
        });
        if (!student) throw new AcademicError("Student not found.", 404);
        await campus(tx, ctx, student.campusId);
        const parent = await tx.parent.findFirst({
          where: { id: command.parentId, user: { schoolId: ctx.schoolId } },
          include: { guardianLinks: { select: { student: { select: { campusId: true } } } } },
        });
        if (!parent) throw new AcademicError("Guardian not found.", 404);
        if (
          ctx.role === "CAMPUS_ADMIN" &&
          [parent.campusId, ...parent.guardianLinks.map((link) => link.student.campusId)].some(
            (campusId) => !ctx.allowedCampusIds.includes(campusId),
          )
        ) {
          throw new AcademicError("A school-wide administrator must manage this cross-campus guardian.", 403);
        }
        const existing = await tx.studentGuardian.findUnique({
          where: {
            studentId_parentId: { studentId: student.id, parentId: parent.id },
          },
        });
        if (command.action === "link-guardian") {
          if (existing) throw new AcademicError("Guardian is already linked.", 409);
          const row = await tx.studentGuardian.create({
            data: {
              studentId: student.id,
              parentId: parent.id,
              studentUserId: student.userId,
              parentUserId: parent.userId,
              schoolId: ctx.schoolId,
            },
          });
          if (!student.parentId) await tx.student.update({ where: { id: student.id }, data: { parentId: parent.id } });
          await audit(tx, ctx, command, student.id, student.campusId, {
            beforeJson: { parentId: parent.id, linked: false },
            afterJson: { parentId: parent.id, linked: true },
          });
          return row;
        }
        if (!existing) throw new AcademicError("Guardian link not found.", 404);
        if (student.parentId === parent.id) {
          const replacement = await tx.studentGuardian.findFirst({
            where: { studentId: student.id, parentId: { not: parent.id } },
            select: { parentId: true },
            orderBy: [{ createdAt: "asc" }, { parentId: "asc" }],
          });
          await tx.student.update({ where: { id: student.id }, data: { parentId: replacement?.parentId ?? null } });
        } else {
          await tx.studentGuardian.delete({
            where: { studentId_parentId: { studentId: student.id, parentId: parent.id } },
          });
        }
        await audit(tx, ctx, command, student.id, student.campusId, {
          beforeJson: { parentId: parent.id, linked: true },
          afterJson: { parentId: parent.id, linked: false },
        });
        return { studentId: student.id, parentId: parent.id };
      }

      if (command.action === "set-programme-grades") {
        return setProgrammeGrades(tx, ctx, command);
      }
      if (command.action === "set-campus-programme" || command.action === "clear-campus-programme") {
        return changeCampusProgramme(tx, ctx, command);
      }

      if (command.action === "set-section-grades") {
        admin(ctx);
        const section = await sectionForWrite(tx, ctx, command.sectionId, false);
        const programme = await availableCampusProgramme(
          tx,
          ctx.schoolId,
          section.campusId,
          section.programmeId,
          section.academicYearId,
        );
        if (!programme) throw new AcademicError("This programme is unavailable for the academic year.");
        await validateGrades(tx, command.gradeIds, section.campusId, programme);
        if (command.gradeIds.length) {
          const configured = await tx.programmeGrade.findMany({
            where: { programmeId: programme.id, campusId: section.campusId },
            select: { gradeId: true },
          });
          const allowed = new Set(configured.map((item) => item.gradeId));
          if (allowed.size && command.gradeIds.some((gradeId) => !allowed.has(gradeId))) {
            throw new AcademicError("Class grades must be allowed by the programme.");
          }
          const memberships = await tx.sectionEnrollment.findMany({
            where: { sectionId: section.id, OR: [{ leftAt: null }, { leftAt: { gt: new Date() } }] },
            select: {
              joinedAt: true,
              student: {
                select: {
                  yearEnrollments: {
                    where: {
                      campusId: section.campusId,
                      programmeId: programme.id,
                      academicYearId: section.academicYearId,
                    },
                    select: { gradeId: true, startDate: true, endDate: true },
                  },
                },
              },
            },
          });
          if (
            memberships.some(
              (membership) =>
                !membership.student.yearEnrollments.some(
                  (year) =>
                    command.gradeIds.includes(year.gradeId) &&
                    year.startDate <= membership.joinedAt &&
                    (year.endDate === null || year.endDate >= membership.joinedAt),
                ),
            )
          ) {
            throw new AcademicError("Selected grades must include all active and future class enrollments.", 409);
          }
        }
        await tx.sectionGrade.deleteMany({ where: { sectionId: section.id } });
        if (command.gradeIds.length)
          await tx.sectionGrade.createMany({
            data: command.gradeIds.map((gradeId) => ({
              sectionId: section.id,
              campusId: section.campusId,
              gradeId,
            })),
          });
        await audit(tx, ctx, command, section.id, section.campusId);
        return { sectionId: section.id, gradeIds: command.gradeIds };
      }

      if (command.action === "create-year-enrollment") {
        admin(ctx);
        await lockStudent(tx, command.studentId);
        await campus(tx, ctx, command.campusId);
        await tx.$queryRaw`SELECT "id" FROM "Programme" WHERE "id" = ${command.programmeId} FOR SHARE`;
        const year = await yearInCampus(tx, ctx, command.academicYearId, command.programmeId);
        const [student, programme, grade, homeroom] = await Promise.all([
          tx.student.findFirst({
            where: {
              id: command.studentId,
              campusId: command.campusId,
              archivedAt: null,
              user: { schoolId: ctx.schoolId },
            },
            include: { class: true },
          }),
          availableCampusProgramme(tx, ctx.schoolId, command.campusId, command.programmeId, year.id),
          tx.grade.findFirst({ where: { id: command.gradeId, campusId: command.campusId } }),
          command.homeroomId
            ? tx.class.findFirst({
                where: { id: command.homeroomId, campusId: command.campusId, gradeId: command.gradeId },
              })
            : null,
        ]);
        if (!student || !programme || !grade || (command.homeroomId && !homeroom))
          throw new AcademicError("Student, programme, grade or homeroom is invalid.");
        if (grade.level < programme.gradeFrom || grade.level > programme.gradeTo)
          throw new AcademicError("Grade is outside the programme's range.");
        const allowed = await tx.programmeGrade.findMany({
          where: { programmeId: programme.id, campusId: command.campusId },
          select: { gradeId: true },
        });
        if (allowed.length && !allowed.some((item) => item.gradeId === grade.id)) {
          throw new AcademicError("Grade is not configured for this programme and campus.");
        }
        if (homeroom?.programmeId && homeroom.programmeId !== programme.id)
          throw new AcademicError("Homeroom has a different programme.");
        if (!withinYear(command.startDate, year))
          throw new AcademicError("Enrollment must start during the academic year.");
        const now = new Date();
        if (
          command.startDate <= now &&
          withinYear(now, year) &&
          (student.gradeId !== grade.id ||
            (homeroom && student.classId !== homeroom.id) ||
            (student.class.programmeId && student.class.programmeId !== programme.id))
        ) {
          throw new AcademicError("Current enrollment must match the student's current grade, homeroom and programme.");
        }
        const overlap = await tx.studentYearEnrollment.findFirst({
          where: {
            studentId: student.id,
            academicYearId: year.id,
            OR: [{ endDate: null }, { endDate: { gte: command.startDate } }],
          },
        });
        if (overlap) throw new AcademicError("Student already has an overlapping year enrollment.", 409);
        const row = await tx.studentYearEnrollment.create({
          data: {
            campusId: command.campusId,
            studentId: student.id,
            academicYearId: year.id,
            programmeId: programme.id,
            gradeId: grade.id,
            homeroomId: homeroom?.id ?? null,
            startDate: command.startDate,
          },
        });
        await audit(tx, ctx, command, row.id, row.campusId);
        return row;
      }

      if (command.action === "create-section") {
        admin(ctx);
        await campus(tx, ctx, command.campusId);
        await tx.$queryRaw`SELECT "id" FROM "Programme" WHERE "id" = ${command.programmeId} FOR SHARE`;
        const year = await yearInCampus(tx, ctx, command.academicYearId, command.programmeId);
        if (!(await availableCampusProgramme(tx, ctx.schoolId, command.campusId, command.programmeId, year.id))) {
          throw new AcademicError("This programme is unavailable.");
        }
        const subject = await tx.subject.findFirst({
          where: {
            id: command.subjectId,
            campusId: command.campusId,
            programmeId: command.programmeId,
            programme: { curriculum: { schoolId: ctx.schoolId } },
            active: true,
          },
        });
        if (!subject) throw new AcademicError("Subject and programme must belong to this campus and school.");
        const row = await tx.subjectSection.create({
          data: {
            campusId: command.campusId,
            academicYearId: year.id,
            subjectId: subject.id,
            programmeId: command.programmeId,
            name: command.name,
          },
        });
        await audit(tx, ctx, command, row.id, row.campusId);
        return row;
      }

      if (command.action === "end-enrollment") {
        admin(ctx);
        const row = await tx.sectionEnrollment.findUnique({ where: { id: command.enrollmentId } });
        if (!row) throw new AcademicError("Enrollment not found.", 404);
        await lockStudent(tx, row.studentId);
        const section = await sectionForWrite(tx, ctx, row.sectionId, false);
        if (row.leftAt || command.leftAt < row.joinedAt || !withinYear(command.leftAt, section.academicYear)) {
          throw new AcademicError("Invalid enrollment end date.");
        }
        await ensureMembershipEnd(tx, row.studentId, row.sectionId, command.leftAt);
        const updated = await tx.sectionEnrollment.update({ where: { id: row.id }, data: { leftAt: command.leftAt } });
        await audit(tx, ctx, command, row.id, section.campusId);
        return updated;
      }

      if (command.action === "end-teacher-assignment") {
        admin(ctx);
        const row = await tx.sectionTeacher.findUnique({ where: { id: command.assignmentId } });
        if (!row) throw new AcademicError("Assignment not found.", 404);
        const section = await sectionForWrite(tx, ctx, row.sectionId, false);
        if (row.endDate || command.endDate < row.startDate || !withinYear(command.endDate, section.academicYear)) {
          throw new AcademicError("Invalid assignment end date.");
        }
        const updated = await tx.sectionTeacher.update({ where: { id: row.id }, data: { endDate: command.endDate } });
        await audit(tx, ctx, command, row.id, section.campusId);
        return updated;
      }

      if (command.action === "end-year-enrollment") {
        admin(ctx);
        const current = await tx.studentYearEnrollment.findUnique({ where: { id: command.enrollmentId } });
        if (!current) throw new AcademicError("Year enrollment not found.", 404);
        await lockStudent(tx, current.studentId);
        const row = await tx.studentYearEnrollment.findUniqueOrThrow({
          where: { id: current.id },
          include: { academicYear: true },
        });
        await campus(tx, ctx, row.campusId);
        if (
          row.status !== "ENROLLED" ||
          row.endDate ||
          command.endDate < row.startDate ||
          !withinYear(command.endDate, row.academicYear)
        ) {
          throw new AcademicError("Invalid year enrollment end date.");
        }
        const memberships = await tx.sectionEnrollment.findMany({
          where: {
            studentId: row.studentId,
            OR: [{ leftAt: null }, { leftAt: { gt: command.endDate } }],
            section: { campusId: row.campusId, academicYearId: row.academicYearId },
          },
        });
        if (memberships.some((membership) => membership.joinedAt > command.endDate)) {
          throw new AcademicError("End future class enrollments before ending this year enrollment.");
        }
        for (const membership of memberships) {
          await ensureMembershipEnd(tx, row.studentId, membership.sectionId, command.endDate);
        }
        await tx.sectionEnrollment.updateMany({
          where: { id: { in: memberships.map((membership) => membership.id) } },
          data: { leftAt: command.endDate },
        });
        const updated = await tx.studentYearEnrollment.update({
          where: { id: row.id },
          data: { endDate: command.endDate, status: command.status },
        });
        await audit(tx, ctx, command, row.id, row.campusId);
        return updated;
      }

      if (command.action === "submit-task") {
        if (ctx.role !== "STUDENT" || !ctx.profileId) throw new AcademicError("Student access required.", 403);
        await lockStudent(tx, ctx.profileId);
        const now = new Date();
        const task = await tx.academicTask.findFirst({
          where: {
            id: command.taskId,
            sectionId: command.sectionId,
            published: true,
            section: {
              campusId: { in: ctx.allowedCampusIds },
              campus: { schoolId: ctx.schoolId, active: true },
              enrollments: {
                some: {
                  studentId: ctx.profileId,
                  joinedAt: { lte: now },
                  OR: [{ leftAt: null }, { leftAt: { gt: now } }],
                  student: { archivedAt: null },
                },
              },
            },
          },
          include: { section: { include: { academicYear: true } } },
        });
        if (!task || !withinYear(now, task.section.academicYear))
          throw new AcademicError("Task is not available.", 404);
        const previous = await tx.taskSubmission.findUnique({
          where: { taskId_studentId: { taskId: task.id, studentId: ctx.profileId } },
        });
        if (previous?.score !== null && previous?.score !== undefined)
          throw new AcademicError("A graded submission cannot be changed.", 409);
        const data = {
          content: command.content,
          submittedAt: now,
          status: task.dueAt && now > task.dueAt ? ("LATE" as const) : ("SUBMITTED" as const),
        };
        const row = await tx.taskSubmission.upsert({
          where: { taskId_studentId: { taskId: task.id, studentId: ctx.profileId } },
          create: { taskId: task.id, studentId: ctx.profileId, ...data },
          update: data,
        });
        await audit(tx, ctx, command, row.id, task.section.campusId);
        return row;
      }

      const content = [
        "create-unit",
        "rename-unit",
        "create-lesson",
        "update-lesson",
        "create-task",
        "update-task",
        "record-score",
        "record-attendance",
      ].includes(command.action);
      const section = await sectionForWrite(tx, ctx, command.sectionId, content);
      let row: { id: string };
      let changes: { beforeJson: Prisma.InputJsonObject; afterJson: Prisma.InputJsonObject } | undefined;
      switch (command.action) {
        case "enroll-student": {
          admin(ctx);
          await lockStudent(tx, command.studentId);
          await tx.$queryRaw`SELECT "id" FROM "Programme" WHERE "id" = ${section.programmeId} FOR SHARE`;
          await yearInCampus(tx, ctx, section.academicYearId, section.programmeId);
          const programme = await availableCampusProgramme(
            tx,
            ctx.schoolId,
            section.campusId,
            section.programmeId,
            section.academicYearId,
          );
          if (!programme) throw new AcademicError("This programme is inactive and cannot accept new enrollments.");
          const student = await tx.student.findFirst({
            where: {
              id: command.studentId,
              campusId: section.campusId,
              archivedAt: null,
              user: { schoolId: ctx.schoolId },
            },
          });
          const enrollment =
            student &&
            (await tx.studentYearEnrollment.findFirst({
              where: {
                studentId: student.id,
                campusId: section.campusId,
                academicYearId: section.academicYearId,
                programmeId: section.programmeId,
                status: "ENROLLED",
                startDate: { lte: command.joinedAt },
                endDate: null,
              },
            }));
          if (!enrollment || !withinYear(command.joinedAt, section.academicYear)) {
            throw new AcademicError("Student needs a matching year enrollment for this date.");
          }
          const gradeMappings = await tx.sectionGrade.findMany({
            where: { sectionId: section.id },
            select: { gradeId: true },
          });
          if (gradeMappings.length && !gradeMappings.some((item) => item.gradeId === enrollment.gradeId)) {
            throw new AcademicError("Student's grade is not allowed in this class.");
          }
          const overlap = await tx.sectionEnrollment.findFirst({
            where: {
              sectionId: section.id,
              studentId: command.studentId,
              OR: [{ leftAt: null }, { leftAt: { gte: command.joinedAt } }],
            },
          });
          if (overlap) throw new AcademicError("Student already has an overlapping class enrollment.", 409);
          row = await tx.sectionEnrollment.create({
            data: { sectionId: section.id, studentId: command.studentId, joinedAt: command.joinedAt },
          });
          break;
        }
        case "assign-teacher": {
          admin(ctx);
          const teacher = await tx.teacher.findFirst({
            where: {
              id: command.teacherId,
              user: {
                schoolId: ctx.schoolId,
                active: true,
                OR: [{ campusId: section.campusId }, { campusAssignments: { some: { campusId: section.campusId } } }],
              },
            },
          });
          if (!teacher || !withinYear(command.startDate, section.academicYear))
            throw new AcademicError("Teacher or start date is invalid.");
          const overlap = await tx.sectionTeacher.findFirst({
            where: {
              sectionId: section.id,
              teacherId: teacher.id,
              OR: [{ endDate: null }, { endDate: { gte: command.startDate } }],
            },
          });
          if (overlap) throw new AcademicError("Teacher already has an overlapping assignment.", 409);
          row = await tx.sectionTeacher.create({
            data: { sectionId: section.id, teacherId: teacher.id, startDate: command.startDate },
          });
          break;
        }
        case "create-unit":
          row = await tx.teachingUnit.create({ data: { sectionId: section.id, title: command.title } });
          break;
        case "rename-section":
          admin(ctx);
          row = await tx.subjectSection.update({ where: { id: section.id }, data: { name: command.name } });
          break;
        case "rename-unit": {
          const unit = await tx.teachingUnit.findFirst({ where: { id: command.unitId, sectionId: section.id } });
          if (!unit) throw new AcademicError("Unit not found.", 404);
          row = await tx.teachingUnit.update({ where: { id: unit.id }, data: { title: command.title } });
          break;
        }
        case "create-lesson":
        case "update-lesson": {
          if (
            (command.startsAt === null) !== (command.endsAt === null) ||
            (command.startsAt &&
              command.endsAt &&
              (command.endsAt <= command.startsAt ||
                !withinYear(command.startsAt, section.academicYear) ||
                !withinYear(command.endsAt, section.academicYear)))
          ) {
            throw new AcademicError("Lesson dates are invalid.");
          }
          if (
            command.unitId &&
            !(await tx.teachingUnit.findFirst({ where: { id: command.unitId, sectionId: section.id } }))
          ) {
            throw new AcademicError("Unit does not belong to this section.");
          }
          const data = {
            unitId: command.unitId,
            title: command.title,
            startsAt: command.startsAt,
            endsAt: command.endsAt,
          };
          if (command.action === "update-lesson") {
            const lesson = await tx.teachingLesson.findFirst({
              where: { id: command.lessonId, sectionId: section.id },
            });
            if (!lesson) throw new AcademicError("Lesson not found.", 404);
            row = await tx.teachingLesson.update({ where: { id: lesson.id }, data });
          } else {
            row = await tx.teachingLesson.create({ data: { sectionId: section.id, ...data } });
          }
          break;
        }
        case "create-task":
        case "update-task": {
          if (
            command.unitId &&
            !(await tx.teachingUnit.findFirst({ where: { id: command.unitId, sectionId: section.id } }))
          ) {
            throw new AcademicError("Unit does not belong to this section.");
          }
          if (
            command.teachingLessonId &&
            !(await tx.teachingLesson.findFirst({
              where: {
                id: command.teachingLessonId,
                sectionId: section.id,
                ...(command.unitId ? { unitId: command.unitId } : {}),
              },
            }))
          )
            throw new AcademicError("Lesson does not belong to this section and unit.");
          const term = command.academicTermId
            ? await tx.academicTerm.findFirst({
                where: { id: command.academicTermId, academicYearId: section.academicYearId },
              })
            : null;
          if (command.academicTermId && !term) throw new AcademicError("Term does not belong to the section's year.");
          if (command.dueAt && !withinYear(command.dueAt, section.academicYear))
            throw new AcademicError("Task due date must be in the section's year.");
          if (command.dueAt && term && !withinYear(command.dueAt, term))
            throw new AcademicError("Task due date must be in its term.");
          const data = {
            unitId: command.unitId,
            teachingLessonId: command.teachingLessonId,
            academicTermId: command.academicTermId,
            title: command.title,
            type: command.type,
            maxScore: command.maxScore,
            dueAt: command.dueAt,
            published: command.published,
          };
          if (command.action === "update-task") {
            const task = await tx.academicTask.findFirst({ where: { id: command.taskId, sectionId: section.id } });
            if (!task) throw new AcademicError("Task not found.", 404);
            const submissions = await tx.taskSubmission.count({ where: { taskId: task.id } });
            if (
              submissions &&
              (task.maxScore !== command.maxScore ||
                task.dueAt?.getTime() !== command.dueAt?.getTime() ||
                !command.published)
            ) {
              throw new AcademicError(
                "A task with submissions cannot be unpublished or have its maximum score or due date changed.",
              );
            }
            row = await tx.academicTask.update({ where: { id: task.id }, data });
          } else {
            row = await tx.academicTask.create({ data: { sectionId: section.id, ...data } });
          }
          break;
        }
        case "create-timetable-slot":
        case "update-timetable-slot":
          if (command.endTime <= command.startTime) throw new AcademicError("End time must follow start time.");
          if (command.action === "update-timetable-slot") {
            const slot = await tx.sectionTimetableSlot.findFirst({
              where: { id: command.slotId, sectionId: section.id },
            });
            if (!slot) throw new AcademicError("Timetable slot not found.", 404);
            row = await tx.sectionTimetableSlot.update({
              where: { id: slot.id },
              data: { day: command.day, startTime: command.startTime, endTime: command.endTime },
            });
          } else {
            row = await tx.sectionTimetableSlot.create({
              data: {
                sectionId: section.id,
                day: command.day,
                startTime: command.startTime,
                endTime: command.endTime,
              },
            });
          }
          break;
        case "delete-timetable-slot": {
          const slot = await tx.sectionTimetableSlot.findFirst({
            where: { id: command.slotId, sectionId: section.id },
          });
          if (!slot) throw new AcademicError("Timetable slot not found.", 404);
          row = await tx.sectionTimetableSlot.delete({ where: { id: slot.id } });
          break;
        }
        case "record-score": {
          const submission = await tx.taskSubmission.findFirst({
            where: {
              taskId: command.taskId,
              studentId: command.studentId,
              task: { sectionId: section.id },
              student: { sectionEnrollments: { some: { sectionId: section.id } } },
            },
            include: { task: true },
          });
          if (!submission || !submission.submittedAt) throw new AcademicError("Submitted work not found.", 404);
          const previous = readGradeSnapshot(submission.gradeSnapshot);
          const maximum = previous?.maxScore ?? submission.task.maxScore;
          if (maximum === null || command.score > maximum)
            throw new AcademicError("Score exceeds the assessment maximum or no maximum is set.");
          const snapshot = previous
            ? reviseGradeSnapshot(submission.gradeSnapshot, command.score)
            : makeGradeSnapshot(
                command.score,
                maximum,
                await programmeWithGrading(tx, ctx.schoolId, section.programmeId),
              );
          row = await tx.taskSubmission.update({
            where: { id: submission.id },
            data: {
              score: command.score,
              gradeLabel: snapshot.grade,
              comment: command.comment,
              gradeSnapshot: snapshot,
            },
          });
          changes = {
            beforeJson: { score: submission.score, gradeLabel: submission.gradeLabel },
            afterJson: { score: command.score, gradeLabel: snapshot.grade },
          };
          break;
        }
        case "record-attendance": {
          await lockStudent(tx, command.studentId);
          const nextDay = new Date(command.date);
          nextDay.setUTCDate(nextDay.getUTCDate() + 1);
          const now = new Date();
          const tomorrow = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
          if (command.date >= tomorrow) throw new AcademicError("Attendance cannot be recorded in the future.");
          const memberships = await tx.sectionEnrollment.findMany({
            where: {
              sectionId: section.id,
              studentId: command.studentId,
              joinedAt: { lt: nextDay },
              OR: [{ leftAt: null }, { leftAt: { gte: command.date } }],
            },
          });
          if (
            !memberships.some((membership) => !membership.leftAt || membership.leftAt > membership.joinedAt) ||
            !withinYear(command.date, section.academicYear)
          ) {
            throw new AcademicError("Student was not enrolled in this class on that date.");
          }
          if (
            command.teachingLessonId &&
            !(await tx.teachingLesson.findFirst({
              where: {
                id: command.teachingLessonId,
                sectionId: section.id,
              },
            }))
          )
            throw new AcademicError("Lesson does not belong to this section.");
          const data = {
            teachingLessonId: command.teachingLessonId,
            status: command.status,
            note: command.note,
            recordedById: ctx.uid,
          };
          const previous = await tx.sectionAttendance.findUnique({
            where: {
              sectionId_studentId_date_period: {
                sectionId: section.id,
                studentId: command.studentId,
                date: command.date,
                period: command.period,
              },
            },
            select: { status: true, teachingLessonId: true },
          });
          row = await tx.sectionAttendance.upsert({
            where: {
              sectionId_studentId_date_period: {
                sectionId: section.id,
                studentId: command.studentId,
                date: command.date,
                period: command.period,
              },
            },
            create: {
              sectionId: section.id,
              studentId: command.studentId,
              date: command.date,
              period: command.period,
              ...data,
            },
            update: data,
          });
          changes = {
            beforeJson: { status: previous?.status ?? null, teachingLessonId: previous?.teachingLessonId ?? null },
            afterJson: { status: command.status, teachingLessonId: command.teachingLessonId },
          };
          break;
        }
      }
      await audit(tx, ctx, command, row.id, section.campusId, changes);
      return row;
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
  );
}
