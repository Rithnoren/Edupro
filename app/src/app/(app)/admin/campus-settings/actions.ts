"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { isAcademicSetupConflict, lockAcademicSetup } from "@/lib/academic/setup-lock";
import { getCtx, audit } from "@/lib/auth/context";
import { jsonObject } from "@/lib/school-settings";
import { go, str } from "../shared";

const path = "/admin/campus-settings";
const gradesPath = "/admin/grades-levels";
const contactKeys = ["principal", "email", "address2", "city", "state", "postalCode", "country"];

async function schoolCampus(id: string, returnPath = path) {
  const ctx = await getCtx();
  if (!["SUPER_ADMIN", "CAMPUS_ADMIN"].includes(ctx.role)) redirect("/?denied=1");
  if (!ctx.activeCampusId || ctx.activeCampusId !== id) return go(returnPath, "Campus not found.");
  const campus = await prisma.campus.findFirst({ where: { id, schoolId: ctx.schoolId, active: true } });
  if (!campus) return go(returnPath, "Campus not found or inactive.");
  return { ctx, campus };
}

export async function saveCampusSettings(id: string, fd: FormData) {
  const { ctx, campus } = await schoolCampus(id);
  const name = str(fd, "name");
  if (!name || name.length > 200) return go(path, "Enter a name of up to 200 characters.");
  if (str(fd, "address").length > 200 || str(fd, "phone").length > 200) return go(path, "Address and phone must be at most 200 characters.");
  const email = str(fd, "email");
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return go(path, "Enter a valid email address.");
  const settings = jsonObject(campus.settings);
  for (const key of contactKeys) {
    const value = str(fd, key);
    if (value.length > 200) return go(path, `${key} is too long.`);
    settings[key] = value;
  }
  await prisma.campus.update({
    where: { id },
    data: { name, address: str(fd, "address") || null, phone: str(fd, "phone") || null, settings },
  });
  await audit(ctx, "update", "campus-settings", id);
  revalidatePath("/", "layout");
  return go(`${path}?saved=1`);
}

export async function saveYearGroup(campusId: string, gradeId: string | null, fd: FormData) {
  const { ctx } = await schoolCampus(campusId, gradesPath);
  const name = str(fd, "name"), rawLevel = str(fd, "level"), level = Number(rawLevel);
  if (!name || name.length > 100 || !rawLevel || !Number.isInteger(level) || level < -2 || level > 99) {
    return go(gradesPath, "Enter a year-group name and a unique order between -2 and 99.");
  }
  try {
    await prisma.$transaction(async (tx) => {
      await lockAcademicSetup(tx, ctx.schoolId);
      if (!gradeId) {
        await tx.grade.create({ data: { campusId, name, level } });
        return;
      }
      const grade = await tx.grade.findFirst({ where: { id: gradeId, campusId } });
      if (!grade) return go(gradesPath, "Year group not found.");
      if (grade.level !== level) {
        const programmes = await tx.programme.findMany({ where: { curriculum: { schoolId: ctx.schoolId }, OR: [
          { gradeMappings: { some: { gradeId } } },
          { subjectSections: { some: { grades: { some: { gradeId } } } } },
          { studentEnrollments: { some: { gradeId } } },
          { classes: { some: { gradeId } } },
        ] } });
        if (programmes.some((programme) => level < programme.gradeFrom || level > programme.gradeTo)) {
          return go(gradesPath, "The order must remain within the range of its linked programmes.");
        }
      }
      await tx.grade.update({ where: { id: gradeId }, data: { name, level } });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "P2002") return go(gradesPath, "That year-group order is already in use.");
    if (isAcademicSetupConflict(error)) return go(gradesPath, "The year group changed at the same time. Please try again.");
    throw error;
  }
  await audit(ctx, gradeId ? "update" : "create", "grade", gradeId ?? undefined);
  revalidatePath(gradesPath);
  return go(`${gradesPath}?saved=1`);
}
