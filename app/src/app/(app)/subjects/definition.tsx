/* eslint-disable @typescript-eslint/no-explicit-any */
import { prisma } from "@/lib/db";
import { type Resource } from "@/shared/types";
import { opt } from "@/shared/helpers";
import { teacherOptions, programmeOptions } from "@/shared/options";
import { availableCampusProgramme } from "@/lib/academic/programme-availability";
import { lockAcademicSetup } from "@/lib/academic/setup-lock";

export const subjects: Resource = {
  key: "subjects", label: "Subjects", singular: "Subject", model: "subject",
  include: { teachers: { include: { user: true } }, programme: { include: { curriculum: true } } },
  sorts: [{ key: "name", label: "Name", orderBy: { name: "asc" } }],
  search: [["name"]],
  columns: [
    { label: "Subject", cell: (r) => <span className="font-semibold">{r.name}</span> },
    { label: "Curriculum", cell: (r) => (r.programme ? `${r.programme.curriculum.code} ${r.programme.code}` : "-"), className: "hidden md:table-cell" },
    { label: "Teachers", cell: (r) => r.teachers.map((t: any) => t.user.name).join(", ") || "-" },
  ],
  fields: [
    { name: "name", label: "Subject name", type: "text", required: true, half: true },
    opt({ name: "programmeId", label: "Programme", type: "select", half: true }, "programmes", programmeOptions),
    opt({ name: "teacherIds", label: "Teachers", type: "multiselect" }, "teachers", teacherOptions),
  ],
  initial: (r) => ({ name: r.name, programmeId: r.programmeId ?? "", teacherIds: r.teachers?.map((t: any) => t.id) ?? [] }),
  async create(ctx, v, campusId) {
    await prisma.$transaction(async (tx) => {
      await lockAcademicSetup(tx, ctx.schoolId);
      if (v.programmeId && !await availableCampusProgramme(tx, ctx.schoolId, campusId, v.programmeId)) {
        throw new Error("You cannot assign an unavailable programme to this campus.");
      }
      await tx.subject.create({ data: { campusId, name: v.name, programmeId: v.programmeId || null, teachers: { connect: (v.teacherIds ?? []).map((id: string) => ({ id })) } } });
    });
  },
  async update(ctx, row, v) {
    await prisma.$transaction(async (tx) => {
      await lockAcademicSetup(tx, ctx.schoolId);
      const current = await tx.subject.findFirstOrThrow({ where: { id: row.id, campusId: row.campusId } });
      if (current.programmeId !== (v.programmeId || null) && v.programmeId &&
          !await availableCampusProgramme(tx, ctx.schoolId, row.campusId, v.programmeId)) {
        throw new Error("You cannot assign an unavailable programme to this campus.");
      }
      await tx.subject.update({ where: { id: row.id }, data: { name: v.name, programmeId: v.programmeId || null, teachers: { set: (v.teacherIds ?? []).map((id: string) => ({ id })) } } });
    });
  },
  async remove(_c, row) {
    await prisma.subject.delete({ where: { id: row.id } });
  },
};
