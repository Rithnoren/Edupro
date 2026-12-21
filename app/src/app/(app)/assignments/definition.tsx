 
import { prisma } from "@/lib/db";
import { type Resource } from "@/shared/types";
import { fmtDate, opt, lessonCols, lessonInclude } from "@/shared/helpers";
import { lessonOptions } from "@/shared/options";

export const assignments: Resource = {
  key: "assignments", label: "Assignments", singular: "Assignment", model: "assignment",
  include: lessonInclude,
  sorts: [{ key: "due", label: "Due date", orderBy: { dueDate: "desc" } }, { key: "title", label: "Title", orderBy: { title: "asc" } }],
  search: [["title"], ["lesson", "subject", "name"], ["lesson", "class", "name"]],
  campusFrom: "lessonId",
  columns: [
    { label: "Title", cell: (r) => <span className="font-semibold">{r.title}</span> },
    ...lessonCols(),
    { label: "Due", cell: (r) => fmtDate(r.dueDate), className: "hidden lg:table-cell" },
    { label: "Max", cell: (r) => r.maxScore, className: "hidden lg:table-cell" },
  ],
  fields: [
    { name: "title", label: "Title", type: "text", required: true, half: true },
    opt({ name: "lessonId", label: "Lesson", type: "select", required: true, half: true }, "lessons", lessonOptions),
    { name: "startDate", label: "Start date", type: "date", required: true, half: true },
    { name: "dueDate", label: "Due date", type: "date", required: true, half: true },
    { name: "maxScore", label: "Max score", type: "number", required: true, half: true },
  ],
  initial: (r) => ({ title: r.title, lessonId: r.lessonId, startDate: fmtDate(r.startDate), dueDate: fmtDate(r.dueDate), maxScore: r.maxScore }),
  async validate(_c, v) {
    return v.dueDate < v.startDate ? "Due date must not be before the start date." : v.maxScore <= 0 ? "Max score must be positive." : null;
  },
  async create(_c, v, campusId) {
    await prisma.assignment.create({ data: { campusId, title: v.title, lessonId: v.lessonId, startDate: v.startDate, dueDate: v.dueDate, maxScore: v.maxScore } });
  },
  async update(_c, row, v) {
    await prisma.assignment.update({ where: { id: row.id }, data: { title: v.title, lessonId: v.lessonId, startDate: v.startDate, dueDate: v.dueDate, maxScore: v.maxScore } });
  },
  async remove(_c, row) {
    await prisma.assignment.delete({ where: { id: row.id } });
  },
};
