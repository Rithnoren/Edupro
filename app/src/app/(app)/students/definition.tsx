 
import { prisma } from "@/lib/db";
import { type Resource } from "@/shared/types";
import { fmtDate, nextCode, person, personFields, sexField, newUser, patchUser, personInitial, opt } from "@/shared/helpers";
import { classOptions, parentOptions } from "@/shared/options";

export const students: Resource = {
  key: "students", label: "Students", singular: "Student", model: "student",
  include: { user: true, class: true, grade: true, parent: { include: { user: true } } },
  sorts: [{ key: "name", label: "Name", orderBy: { user: { name: "asc" } } }, { key: "code", label: "Student ID", orderBy: { code: "asc" } }, { key: "grade", label: "Grade", orderBy: { grade: { level: "asc" } } }],
  search: [["user", "name"], ["user", "email"], ["code"], ["class", "name"]],
  campusFrom: "classId",
  href: (r) => `/students/${r.id}`,
  columns: [
    { label: "Info", cell: (r) => person(r, `/students/${r.id}`) },
    { label: "Student ID", cell: (r) => r.code, className: "hidden md:table-cell" },
    { label: "Grade", cell: (r) => r.grade.name, className: "hidden md:table-cell" },
    { label: "Class", cell: (r) => r.class.name, className: "hidden md:table-cell" },
    { label: "Status", cell: (r) => r.archivedAt ? "Archived" : "Active", className: "hidden md:table-cell" },
    { label: "Phone", cell: (r) => r.phone ?? "-", className: "hidden lg:table-cell" },
    { label: "Address", cell: (r) => r.address ?? "-", className: "hidden xl:table-cell" },
  ],
  fields: [
    ...personFields("Student ID"), sexField,
    { name: "birthday", label: "Birthday", type: "date", half: true },
    opt({ name: "classId", label: "Class", type: "select", required: true, half: true }, "classes", classOptions),
    opt({ name: "parentId", label: "Parent / guardian", type: "select", half: true }, "parents", parentOptions),
  ],
  initial: (r) => ({ ...personInitial(r), birthday: r.birthday ? fmtDate(r.birthday) : "", classId: r.classId, parentId: r.parentId ?? "" }),
  async create(ctx, v, campusId) {
    const cls = await prisma.class.findFirstOrThrow({ where: { id: v.classId, campusId } });
    const user = await newUser(ctx, v, "STUDENT", campusId);
    try {
      await prisma.student.create({
        data: {
          userId: user.id, campusId, code: v.code || (await nextCode("student", "STU", campusId)),
          phone: v.phone, address: v.address, sex: v.sex, birthday: v.birthday,
          classId: cls.id, gradeId: cls.gradeId, parentId: v.parentId || null,
        },
      });
    } catch (e) {
      await prisma.user.delete({ where: { id: user.id } });
      throw e;
    }
  },
  async update(ctx, row, v) {
    await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${row.userId} FOR UPDATE`;
      await tx.$queryRaw`SELECT "id" FROM "Student" WHERE "id" = ${row.id} FOR UPDATE`;
      const current = await tx.student.findUniqueOrThrow({ where: { id: row.id } });
      if (current.campusId !== row.campusId || current.archivedAt) throw new Error("You cannot edit a student that has moved or been archived.");
      if (ctx.role === "CAMPUS_ADMIN" && current.parentId && current.parentId !== (v.parentId || null)) {
        const parent = await tx.parent.findUniqueOrThrow({ where: { id: current.parentId },
          select: { campusId: true, guardianLinks: { select: { student: { select: { campusId: true } } } } } });
        if ([parent.campusId, ...parent.guardianLinks.map((link) => link.student.campusId)]
          .some((campusId) => !ctx.allowedCampusIds.includes(campusId))) {
          throw new Error("You cannot change this cross-campus guardian. Ask a school-wide administrator.");
        }
      }
      const cls = await tx.class.findFirstOrThrow({ where: { id: v.classId, campusId: current.campusId } });
      if (cls.id !== current.classId) {
        const today = new Date();
        today.setUTCHours(0, 0, 0, 0);
        const active = await tx.studentYearEnrollment.findFirst({ where: {
          studentId: row.id, status: "ENROLLED", startDate: { lte: new Date() },
          OR: [{ endDate: null }, { endDate: { gte: new Date() } }],
          academicYear: { endDate: { gte: today } },
        } });
        if (active) throw new Error("You cannot change homeroom while the student has an active year enrollment. End the enrollment first.");
      }
      await patchUser(row, v, tx);
      await tx.student.update({
        where: { id: row.id },
        data: { code: v.code || row.code, phone: v.phone ?? null, address: v.address ?? null, sex: v.sex, birthday: v.birthday ?? null, classId: cls.id, gradeId: cls.gradeId, parentId: v.parentId || null },
      });
    });
  },
  async remove() {
    throw new Error("You cannot delete a student. Archive the student instead.");
  },
};
