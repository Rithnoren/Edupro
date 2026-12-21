 
import { prisma } from "@/lib/db";
import { lockAcademicSetup } from "@/lib/academic/setup-lock";
import { availableCampusProgramme } from "@/lib/academic/programme-availability";
import type { Prisma } from "@prisma/client";
import { type Resource } from "@/shared/types";
import { opt } from "@/shared/helpers";
import { teacherOptions, gradeOptions, programmeOptions } from "@/shared/options";

async function validateProgrammeGrade(tx: Prisma.TransactionClient, programmeId: string | null, gradeId: string, campusId: string, schoolId: string) {
  if (!programmeId) return;
  await tx.$queryRaw`SELECT "id" FROM "Programme" WHERE "id" = ${programmeId} FOR SHARE`;
  await tx.$queryRaw`SELECT "id" FROM "Grade" WHERE "id" = ${gradeId} FOR SHARE`;
  const [programme, grade] = await Promise.all([
    availableCampusProgramme(tx, schoolId, campusId, programmeId),
    tx.grade.findFirst({ where: { id: gradeId, campusId } }),
  ]);
  if (!programme || !grade || grade.level < programme.gradeFrom || grade.level > programme.gradeTo) {
    throw new Error("You cannot assign a class to a grade outside its active programme's range.");
  }
  const mappings = await tx.programmeGrade.findMany({
    where: { programmeId, campusId },
    select: { gradeId: true },
  });
  if (mappings.length && !mappings.some((mapping) => mapping.gradeId === gradeId)) {
    throw new Error("You cannot assign a class to a grade that is not configured for this programme and campus.");
  }
}

export const classes: Resource = {
  key: "classes", label: "Classes", singular: "Class", model: "class",
  include: { grade: true, supervisor: { include: { user: true } }, programme: { include: { curriculum: true } }, _count: { select: { students: { where: { archivedAt: null } } } } },
  sorts: [{ key: "grade", label: "Grade", orderBy: [{ grade: { level: "asc" } }, { name: "asc" }] }, { key: "name", label: "Name", orderBy: { name: "asc" } }],
  search: [["name"]],
  campusFrom: "gradeId",
  columns: [
    { label: "Class", cell: (r) => <span className="font-semibold">{r.name}</span> },
    { label: "Capacity", cell: (r) => `${r._count.students} / ${r.capacity}`, className: "hidden md:table-cell" },
    { label: "Grade", cell: (r) => r.grade.name, className: "hidden md:table-cell" },
    { label: "Curriculum", cell: (r) => (r.programme ? `${r.programme.curriculum.code} ${r.programme.code}` : "-"), className: "hidden md:table-cell" },
    { label: "Supervisor", cell: (r) => r.supervisor?.user.name ?? "-", className: "hidden lg:table-cell" },
  ],
  fields: [
    { name: "name", label: "Class name", type: "text", required: true, half: true },
    { name: "capacity", label: "Capacity", type: "number", required: true, half: true },
    opt({ name: "gradeId", label: "Grade", type: "select", required: true, half: true }, "grades", gradeOptions),
    opt({ name: "programmeId", label: "Curriculum programme", type: "select", half: true }, "programmes", programmeOptions),
    opt({ name: "supervisorId", label: "Supervisor", type: "select", half: true }, "teachers", teacherOptions),
  ],
  initial: (r) => ({ name: r.name, capacity: r.capacity, gradeId: r.gradeId, programmeId: r.programmeId ?? "", supervisorId: r.supervisorId ?? "" }),
  async create(ctx, v, campusId) {
    await prisma.$transaction(async (tx) => {
      await lockAcademicSetup(tx, ctx.schoolId);
      await validateProgrammeGrade(tx, v.programmeId || null, v.gradeId, campusId, ctx.schoolId);
      await tx.class.create({ data: { campusId, name: v.name, capacity: v.capacity, gradeId: v.gradeId, programmeId: v.programmeId || null, supervisorId: v.supervisorId || null } });
    });
  },
  async update(ctx, row, v) {
    await prisma.$transaction(async (tx) => {
      await lockAcademicSetup(tx, ctx.schoolId);
      const current = await tx.class.findFirstOrThrow({ where: { id: row.id, campusId: row.campusId } });
      if (current.gradeId !== v.gradeId || current.programmeId !== (v.programmeId || null)) {
        await validateProgrammeGrade(tx, v.programmeId || null, v.gradeId, row.campusId, ctx.schoolId);
      }
      await tx.class.update({ where: { id: row.id }, data: { name: v.name, capacity: v.capacity, gradeId: v.gradeId, programmeId: v.programmeId || null, supervisorId: v.supervisorId || null } });
      await tx.student.updateMany({ where: { classId: row.id }, data: { gradeId: v.gradeId } });
    });
  },
  async remove(_c, row) {
    await prisma.class.delete({ where: { id: row.id } });
  },
};
