"use server";

import { prisma } from "@/lib/db";
import { str, go, superAdmin } from "../shared";
import { lockAcademicSetup } from "@/lib/academic/setup-lock";
import { parseGradeBoundaries, type GradeBoundary } from "@/lib/academic/grading-policy";
import { programmeDefaults } from "@/lib/academic/programme-defaults";

export async function saveCurriculum(fd: FormData) {
  const ctx = await superAdmin();
  const code = str(fd, "code").toUpperCase().replace(/\s+/g, "_"),
    name = str(fd, "name");
  if (!code || !name) return go("/admin/curricula", "Code and name are required.");
  try {
    await prisma.curriculum.create({ data: { schoolId: ctx.schoolId, code, name } });
  } catch {
    return go("/admin/curricula", "Curriculum code already exists.");
  }
  return go("/admin/curricula");
}

export async function saveProgramme(fd: FormData) {
  const ctx = await superAdmin();
  const cur = await prisma.curriculum.findFirst({ where: { id: str(fd, "curriculumId"), schoolId: ctx.schoolId } });
  const code = str(fd, "code").toUpperCase().replace(/\s+/g, "_"),
    name = str(fd, "name");
  const from = str(fd, "gradeFrom"),
    to = str(fd, "gradeTo");
  const gradeFrom = Number(from),
    gradeTo = Number(to);
  if (
    !cur ||
    !code ||
    !name ||
    !from ||
    !to ||
    !Number.isInteger(gradeFrom) ||
    !Number.isInteger(gradeTo) ||
    gradeFrom < -2 ||
    gradeTo > 99 ||
    gradeTo < gradeFrom
  )
    return go("/admin/curricula", "Check programme fields (levels -2 to 99).");
  try {
    const { levelTerm } = programmeDefaults(cur.code, code);
    await prisma.programme.create({ data: { curriculumId: cur.id, code, name, gradeFrom, gradeTo, levelTerm } });
  } catch {
    return go("/admin/curricula", "Programme code already exists in this curriculum.");
  }
  return go("/admin/curricula");
}

export async function saveBoundaries(programmeId: string, fd: FormData) {
  const ctx = await superAdmin();
  const prog = await prisma.programme.findFirst({ where: { id: programmeId, curriculum: { schoolId: ctx.schoolId } } });
  if (!prog) return go("/admin/curricula", "Programme not found.");
  let rows: GradeBoundary[];
  try {
    rows = parseGradeBoundaries(str(fd, "boundaries"));
  } catch (error) {
    return go("/admin/curricula", error instanceof Error ? error.message : "Invalid grade boundaries.");
  }
  await prisma.$transaction(async (tx) => {
    await lockAcademicSetup(tx, ctx.schoolId);
    await tx.gradeBoundary.deleteMany({ where: { programmeId } });
    await tx.gradeBoundary.createMany({ data: rows.map((row) => ({ ...row, programmeId })) });
    await tx.auditLog.create({
      data: {
        userId: ctx.uid,
        schoolId: ctx.schoolId,
        action: "update",
        entity: "gradeBoundaries",
        entityId: programmeId,
      },
    });
  });
  return go("/admin/curricula");
}

export async function toggleCurriculum(id: string) {
  const ctx = await superAdmin();
  await prisma.$transaction(async (tx) => {
    await lockAcademicSetup(tx, ctx.schoolId);
    const c = await tx.curriculum.findFirst({ where: { id, schoolId: ctx.schoolId } });
    if (c) await tx.curriculum.update({ where: { id }, data: { active: !c.active } });
  });
  return go("/admin/curricula");
}
