/* eslint-disable @typescript-eslint/no-explicit-any */
import { prisma } from "@/lib/db";
import { type Resource } from "@/shared/types";
import { person, personFields, newUser, patchUser, personInitial } from "@/shared/helpers";

export const parents: Resource = {
  key: "parents", label: "Parents", singular: "Parent", model: "parent",
  include: { user: true, guardianLinks: { include: { student: { include: { user: true } } } } },
  sorts: [{ key: "name", label: "Name", orderBy: { user: { name: "asc" } } }],
  search: [["user", "name"], ["user", "email"]],
  columns: [
    { label: "Info", cell: (r) => person(r) },
    { label: "Students", cell: (r) => r.guardianLinks.map((link: any) => link.student.user.name).join(", ") || "-", className: "hidden md:table-cell" },
    { label: "Phone", cell: (r) => r.phone ?? "-", className: "hidden md:table-cell" },
    { label: "Address", cell: (r) => r.address ?? "-", className: "hidden lg:table-cell" },
  ],
  fields: personFields(""),
  initial: personInitial,
  async create(ctx, v, campusId) {
    const user = await newUser(ctx, v, "PARENT", campusId);
    try {
      await prisma.parent.create({ data: { userId: user.id, campusId, phone: v.phone, address: v.address } });
    } catch (e) {
      await prisma.user.delete({ where: { id: user.id } });
      throw e;
    }
  },
  async update(_ctx, row, v) {
    await patchUser(row, v);
    await prisma.parent.update({ where: { id: row.id }, data: { phone: v.phone ?? null, address: v.address ?? null } });
  },
  async remove(_ctx, row) {
    await prisma.user.delete({ where: { id: row.userId } });
  },
};
