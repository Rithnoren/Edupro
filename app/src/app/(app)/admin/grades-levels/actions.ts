"use server";

import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { getCtx } from "@/lib/auth/context";
import { AcademicError, setProgrammeGrades } from "@/lib/academic/commands";
import { EARLY_YEARS } from "@/lib/academic/early-years-grades";
import { isAcademicSetupConflict, lockAcademicSetup } from "@/lib/academic/setup-lock";
import { prisma } from "@/lib/db";
import { go } from "../shared";

const path = "/admin/grades-levels";

export async function saveGradeLevels(campusId: string, fd: FormData) {
  const ctx = await getCtx();
  if (!["SUPER_ADMIN", "CAMPUS_ADMIN"].includes(ctx.role)) {
    go(path, "Administrator access is required.");
  }
  if (!ctx.activeCampusId || ctx.activeCampusId !== campusId || !ctx.allowedCampusIds.includes(campusId)) {
    go(path, "The selected campus changed. Select it again before saving.");
  }

  const submittedProgrammes = fd.getAll("programmeId");
  if (submittedProgrammes.some((value) => typeof value !== "string" || !value) ||
      new Set(submittedProgrammes).size !== submittedProgrammes.length) {
    return go(path, "Invalid programme selection. Refresh and try again.");
  }
  const programmeIds = new Set(submittedProgrammes);
  const selections = new Map<string, string[]>();

  for (const value of fd.getAll("mapping")) {
    if (typeof value !== "string") return go(path, "Invalid grade selection.");
    const [programmeId, gradeId, extra] = value.split(":");
    if (!programmeId || !gradeId || extra !== undefined || !programmeIds.has(programmeId)) {
      return go(path, "Invalid grade selection. Refresh and try again.");
    }
    selections.set(programmeId, [...(selections.get(programmeId) ?? []), gradeId]);
  }

  try {
    await prisma.$transaction(async (tx) => {
      await lockAcademicSetup(tx, ctx.schoolId);
      const allProgrammes = await tx.programme.findMany({
        where: { curriculum: { schoolId: ctx.schoolId, active: true }, active: true },
        select: { id: true, name: true, gradeFrom: true, gradeTo: true },
        orderBy: { id: "asc" },
      });
      const programmes = allProgrammes;
      if (programmes.length !== programmeIds.size || programmes.some((programme) => !programmeIds.has(programme.id))) {
        throw new AcademicError("Programmes changed. Refresh and try again.", 409);
      }
      const grades = await tx.grade.findMany({
        where: { campusId },
        select: { id: true, level: true, programmes: { select: { programmeId: true } } },
      });
      for (const programme of programmes) {
        const gradeIds = selections.get(programme.id) ?? [];
        if (grades.some((grade) =>
          grade.programmes.some((mapping) => mapping.programmeId === programme.id) &&
          (grade.level < programme.gradeFrom || grade.level > programme.gradeTo))) {
          throw new AcademicError(`${programme.name} has saved grades outside its effective range. Correct the range before changing its grades.`, 409);
        }
        const eligibleGrades = grades.filter((grade) =>
          grade.level >= programme.gradeFrom && grade.level <= programme.gradeTo);
        if (eligibleGrades.length === 0 && gradeIds.length === 0) continue;
        if (gradeIds.length === 0) {
          throw new AcademicError(`Select at least one grade for ${programme.name}. An empty selection would allow all eligible grades.`);
        }
        const hasSavedMappings = grades.some((grade) =>
          grade.programmes.some((mapping) => mapping.programmeId === programme.id));
        const selected = new Set(gradeIds);
        const inheritsRange = !hasSavedMappings && selected.size === gradeIds.length &&
          selected.size === eligibleGrades.length && eligibleGrades.every((grade) => selected.has(grade.id));
        await setProgrammeGrades(tx, ctx, {
          action: "set-programme-grades", campusId, programmeId: programme.id,
          gradeIds: inheritsRange ? [] : gradeIds,
        });
      }
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  } catch (error) {
    if (error instanceof AcademicError) return go(path, error.message);
    if (isAcademicSetupConflict(error)) return go(path, "The academic setup changed. Refresh and try again.");
    throw error;
  }

  revalidatePath(path);
  revalidatePath("/admin/curricula");
  go(`${path}?saved=1`);
}

export async function addEarlyYearGroups(campusId: string) {
  const ctx = await getCtx();
  if (!["SUPER_ADMIN", "CAMPUS_ADMIN"].includes(ctx.role)) {
    go(path, "Administrator access is required.");
  }
  if (!ctx.activeCampusId || ctx.activeCampusId !== campusId || !ctx.allowedCampusIds.includes(campusId)) {
    go(path, "The selected campus changed. Select it again before saving.");
  }
  await prisma.$transaction(async (tx) => {
    for (const group of EARLY_YEARS) {
      await tx.grade.upsert({
        where: { campusId_level: { campusId, level: group.level } },
        create: { campusId, ...group },
        update: {},
      });
    }
  });
  revalidatePath(path);
  go(`${path}?saved=1`);
}
