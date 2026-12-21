 
import { prisma } from "@/lib/db";
import { type Resource } from "@/shared/types";
import { fmtDateTime, show, opt } from "@/shared/helpers";
import { classOptions } from "@/shared/options";

export const events: Resource = {
  key: "events", label: "Events", singular: "Event", model: "event",
  include: { class: true },
  sorts: [{ key: "date", label: "Date", orderBy: { startTime: "desc" } }],
  search: [["title"], ["description"]],
  columns: [
    { label: "Title", cell: (r) => <span className="font-semibold">{r.title}</span> },
    { label: "Class", cell: (r) => r.class?.name ?? "All", className: "hidden md:table-cell" },
    { label: "Starts", cell: (r) => show(r.startTime) },
    { label: "Ends", cell: (r) => show(r.endTime), className: "hidden md:table-cell" },
  ],
  fields: [
    { name: "title", label: "Title", type: "text", required: true, half: true },
    opt({ name: "classId", label: "Class (optional)", type: "select", half: true }, "classes", classOptions),
    { name: "startTime", label: "Starts", type: "datetime", required: true, half: true },
    { name: "endTime", label: "Ends", type: "datetime", required: true, half: true },
    { name: "description", label: "Description", type: "textarea", required: true },
  ],
  initial: (r) => ({ title: r.title, classId: r.classId ?? "", startTime: fmtDateTime(r.startTime), endTime: fmtDateTime(r.endTime), description: r.description }),
  async validate(_c, v) {
    return v.endTime <= v.startTime ? "End must be after start." : null;
  },
  async create(_c, v, campusId) {
    await prisma.event.create({ data: { campusId, title: v.title, description: v.description, startTime: v.startTime, endTime: v.endTime, classId: v.classId || null } });
  },
  async update(_c, row, v) {
    await prisma.event.update({ where: { id: row.id }, data: { title: v.title, description: v.description, startTime: v.startTime, endTime: v.endTime, classId: v.classId || null } });
  },
  async remove(_c, row) {
    await prisma.event.delete({ where: { id: row.id } });
  },
};
