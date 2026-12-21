/* eslint-disable @typescript-eslint/no-explicit-any */
import { prisma } from "@/lib/db";
import { type Resource } from "@/shared/types";
import { nextCode, person, personFields, sexField, newUser, patchUser, personInitial, opt } from "@/shared/helpers";
import { subjectOptions } from "@/shared/options";

export const teachers: Resource = {
  key: "teachers", label: "Teachers", singular: "Teacher", model: "teacher",
  include: { user: true, subjects: true, classes: true, lessons: { include: { class: true } } },
  sorts: [{ key: "name", label: "Name", orderBy: { user: { name: "asc" } } }, { key: "code", label: "Teacher ID", orderBy: { code: "asc" } }],
  search: [["user", "name"], ["user", "email"], ["code"]],
  href: (r) => `/teachers/${r.id}`,
  columns: [
    { label: "Info", cell: (r) => person(r, `/teachers/${r.id}`) },
    { label: "Teacher ID", cell: (r) => r.code, className: "hidden md:table-cell" },
    { label: "Subjects", cell: (r) => r.subjects.map((s: any) => s.name).join(", ") || "-", className: "hidden md:table-cell" },
    { label: "Classes", cell: (r) => [...new Set([...r.classes, ...r.lessons.map((l: any) => l.class)].map((c: any) => c.name))].join(", ") || "-", className: "hidden lg:table-cell" },
    { label: "Phone", cell: (r) => r.phone ?? "-", className: "hidden lg:table-cell" },
    { label: "Address", cell: (r) => r.address ?? "-", className: "hidden xl:table-cell" },
  ],
  fields: [
    ...personFields("Teacher ID"), sexField,
    opt({ name: "subjectIds", label: "Subjects", type: "multiselect" }, "subjects", subjectOptions),
  ],
  initial: (r) => ({ ...personInitial(r), subjectIds: r.subjects?.map((s: any) => s.id) ?? [] }),
  async create(ctx, v, campusId) {
    const user = await newUser(ctx, v, "TEACHER", campusId);
    try {
      await prisma.teacher.create({
        data: {
          userId: user.id, campusId, code: v.code || (await nextCode("teacher", "TCH", campusId)),
          phone: v.phone, address: v.address, sex: v.sex,
          subjects: { connect: (v.subjectIds ?? []).map((id: string) => ({ id })) },
        },
      });
    } catch (e) {
      await prisma.user.delete({ where: { id: user.id } });
      throw e;
    }
  },
  async update(_ctx, row, v) {
    await patchUser(row, v);
    await prisma.teacher.update({
      where: { id: row.id },
      data: { code: v.code || row.code, phone: v.phone ?? null, address: v.address ?? null, sex: v.sex, subjects: { set: (v.subjectIds ?? []).map((id: string) => ({ id })) } },
    });
  },
  async remove(_ctx, row) {
    await prisma.user.delete({ where: { id: row.userId } });
  },
};
