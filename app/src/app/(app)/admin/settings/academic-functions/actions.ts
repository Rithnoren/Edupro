"use server";

import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { programmeCatalog } from "@/lib/academic/programme-catalog";
import { cambridgeGradeRange } from "@/lib/academic/cambridge-grades";
import { EARLY_YEARS, earlyYearsGradeRange } from "@/lib/academic/early-years-grades";
import { ibGradeRange } from "@/lib/academic/ib-grades";
import { isAcademicSetupConflict, lockAcademicSetup } from "@/lib/academic/setup-lock";
import { programmeRangeConflict } from "@/lib/academic/programme-availability";
import { go, str, superAdmin } from "../../shared";

const path = "/admin/settings/academic-functions";

function names(fd: FormData) {
  const shortName = str(fd, "shortName");
  const name = str(fd, "name");
  if (!shortName || shortName.length > 50 || !name || name.length > 200) return null;
  return { shortName, name };
}

function gradeRange(fd: FormData) {
  const from = str(fd, "gradeFrom"), to = str(fd, "gradeTo");
  const gradeFrom = Number(from), gradeTo = Number(to);
  if (!from || !to || !Number.isInteger(gradeFrom) || !Number.isInteger(gradeTo) || gradeFrom < -2 || gradeTo > 99 || gradeFrom > gradeTo) return null;
  return { gradeFrom, gradeTo };
}

export async function saveProgrammeSettings(id: string, fd: FormData) {
  const ctx = await superAdmin();
  const labels = names(fd);
  if (!labels) return go(path, "Enter a short name (up to 50 characters) and a full title (up to 200 characters).");
  const active = fd.get("active") === "on";
  const range = gradeRange(fd);
  if ((fd.has("gradeFrom") || fd.has("gradeTo")) && !range) return go(path, "Choose a valid grade range from -2 to 99.");
  let error: string | null;
  try {
    error = await prisma.$transaction(async (tx) => {
      await lockAcademicSetup(tx, ctx.schoolId);
      await tx.$queryRaw`SELECT "id" FROM "Programme" WHERE "id" = ${id} FOR UPDATE`;
      const programme = await tx.programme.findFirst({ where: { id, curriculum: { schoolId: ctx.schoolId } }, include: { curriculum: true } });
      if (!programme) return "Programme not found.";
      if (active && !programme.active && !programme.curriculum.active) return "Activate the curriculum in Curricula & Grading before enabling this programme.";
      const changed = range && (range.gradeFrom !== programme.gradeFrom || range.gradeTo !== programme.gradeTo);
      const started = changed && await tx.academicYear.findFirst({ where: { schoolId: ctx.schoolId, startedAt: { not: null } }, select: { id: true } });
      const reason = str(fd, "correctionReason");
      if (started && (fd.get("correction") !== "on" || reason.length < 10 || reason.length > 500)) {
        return "A started year locks programme ranges. Confirm a correction and give a reason of 10–500 characters.";
      }
      if (changed) {
        const campuses = await tx.campus.findMany({ where: { schoolId: ctx.schoolId }, select: { id: true } });
        for (const campus of campuses) {
          if (await programmeRangeConflict(tx, campus.id, id, range)) {
            return "The range cannot exclude grades linked to this programme's classes, mappings, sections or enrollments.";
          }
        }
      }
      const updated = await tx.programme.update({ where: { id }, data: { ...labels, active, ...(range ?? {}) } });
      if (active && programme.curriculum.code === "EARLY_YEARS") {
        const campuses = await tx.campus.findMany({ where: { schoolId: ctx.schoolId, active: true }, select: { id: true } });
        await tx.grade.createMany({
          data: campuses.flatMap((campus) =>
            EARLY_YEARS.map((group) => ({ campusId: campus.id, ...group }))
          ),
          skipDuplicates: true,
        });
      }
      await tx.auditLog.create({ data: {
        userId: ctx.uid, schoolId: ctx.schoolId, action: "update", entity: "programmeSettings", entityId: id,
        beforeJson: { name: programme.name, shortName: programme.shortName, active: programme.active, gradeFrom: programme.gradeFrom, gradeTo: programme.gradeTo },
        afterJson: { name: updated.name, shortName: updated.shortName, active: updated.active, gradeFrom: updated.gradeFrom, gradeTo: updated.gradeTo,
          ...(started ? { correctionReason: reason } : {}) },
      } });
      return null;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  } catch (error) {
    if (isAcademicSetupConflict(error)) return go(path, "Settings changed at the same time. Please try again.");
    throw error;
  }
  if (error) return go(path, error);
  return go(`${path}?saved=1`);
}

export async function createCatalogueProgramme(curriculumCode: string, programmeCode: string, fd: FormData) {
  const ctx = await superAdmin();
  const curriculum = programmeCatalog.find((item) => item.code === curriculumCode);
  const template = curriculum?.programmes.find((item) => item.code === programmeCode);
  const labels = names(fd);
  if (!curriculum || !template) return go(path, "Programme not found.");
  if (!labels) return go(path, "Enter a short name (up to 50 characters) and a full title (up to 200 characters).");
  const range = (curriculumCode === "EARLY_YEARS" ? earlyYearsGradeRange(programmeCode)
    : curriculumCode === "CAMBRIDGE" ? cambridgeGradeRange(programmeCode)
      : curriculumCode === "IB" ? ibGradeRange(programmeCode) : null)
    ?? { gradeFrom: 1, gradeTo: 13 };
  try {
    const error = await prisma.$transaction(async (tx) => {
      const parent = await tx.curriculum.upsert({
        where: { schoolId_code: { schoolId: ctx.schoolId, code: curriculum.code } },
        create: { schoolId: ctx.schoolId, code: curriculum.code, name: curriculum.name }, update: {},
      });
      if (!parent.active) return "Activate the curriculum in Curricula & Grading before enabling this programme.";
      const exists = await tx.programme.findUnique({ where: { curriculumId_code: { curriculumId: parent.id, code: template.code } } });
      if (exists) return "This programme already exists. Refresh the page to edit it.";
      const programme = await tx.programme.create({ data: {
        curriculumId: parent.id, code: template.code, ...labels, ...range,
      } });
      if (curriculumCode === "EARLY_YEARS") {
        const campuses = await tx.campus.findMany({ where: { schoolId: ctx.schoolId, active: true }, select: { id: true } });
        await tx.grade.createMany({
          data: campuses.flatMap((campus) =>
            EARLY_YEARS.map((group) => ({ campusId: campus.id, ...group }))
          ),
          skipDuplicates: true,
        });
      }
      await tx.auditLog.create({ data: {
        userId: ctx.uid, schoolId: ctx.schoolId, action: "create", entity: "programmeSettings", entityId: programme.id,
        afterJson: { curriculumCode, code: programme.code, name: programme.name, shortName: programme.shortName,
          active: programme.active, ...range },
      } });
      return null;
    });
    if (error) return go(path, error);
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return go(path, "This programme already exists. Refresh the page to edit it.");
    }
    throw error;
  }
  return go(`${path}?saved=1`);
}
