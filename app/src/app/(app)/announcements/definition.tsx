 
import { prisma } from "@/lib/db";
import { type Resource } from "@/shared/types";
import { fmtDate, opt } from "@/shared/helpers";
import { classOptions } from "@/shared/options";

export const announcements: Resource = {
  key: "announcements", label: "Announcements", singular: "Announcement", model: "announcement",
  include: { class: true },
  sorts: [{ key: "date", label: "Date", orderBy: { date: "desc" } }],
  search: [["title"], ["description"]],
  columns: [
    { label: "Title", cell: (r) => <span className="font-semibold">{r.title}</span> },
    { label: "Class", cell: (r) => r.class?.name ?? "All", className: "hidden md:table-cell" },
    { label: "Date", cell: (r) => fmtDate(r.date) },
  ],
  fields: [
    { name: "title", label: "Title", type: "text", required: true, half: true },
    opt({ name: "classId", label: "Class (optional)", type: "select", half: true }, "classes", classOptions),
    { name: "date", label: "Date", type: "date", required: true, half: true },
    { name: "description", label: "Description", type: "textarea", required: true },
  ],
  initial: (r) => ({ title: r.title, classId: r.classId ?? "", date: fmtDate(r.date), description: r.description }),
  async create(_c, v, campusId) {
    await prisma.announcement.create({ data: { campusId, title: v.title, description: v.description, date: v.date, classId: v.classId || null } });
  },
  async update(_c, row, v) {
    await prisma.announcement.update({ where: { id: row.id }, data: { title: v.title, description: v.description, date: v.date, classId: v.classId || null } });
  },
  async remove(_c, row) {
    await prisma.announcement.delete({ where: { id: row.id } });
  },
};
