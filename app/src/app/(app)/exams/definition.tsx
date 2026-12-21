 
import { prisma } from "@/lib/db";
import { type Resource } from "@/shared/types";
import { fmtDateTime, show, opt, lessonCols, lessonInclude } from "@/shared/helpers";
import { lessonOptions } from "@/shared/options";

export const exams: Resource = {
  key: "exams", label: "Exams", singular: "Exam", model: "exam",
  include: lessonInclude,
  sorts: [{ key: "date", label: "Date", orderBy: { startTime: "desc" } }, { key: "title", label: "Title", orderBy: { title: "asc" } }],
  search: [["title"], ["lesson", "subject", "name"], ["lesson", "class", "name"]],
  campusFrom: "lessonId",
  columns: [
    { label: "Title", cell: (r) => <span className="font-semibold">{r.title}</span> },
    ...lessonCols(),
    { label: "Date", cell: (r) => show(r.startTime), className: "hidden lg:table-cell" },
    { label: "Max", cell: (r) => r.maxScore, className: "hidden lg:table-cell" },
  ],
  fields: [
    { name: "title", label: "Title", type: "text", required: true, half: true },
    opt({ name: "lessonId", label: "Lesson", type: "select", required: true, half: true }, "lessons", lessonOptions),
    { name: "startTime", label: "Starts", type: "datetime", required: true, half: true },
    { name: "endTime", label: "Ends", type: "datetime", required: true, half: true },
    { name: "maxScore", label: "Max score", type: "number", required: true, half: true },
  ],
  initial: (r) => ({ title: r.title, lessonId: r.lessonId, startTime: fmtDateTime(r.startTime), endTime: fmtDateTime(r.endTime), maxScore: r.maxScore }),
  async validate(_c, v) {
    return v.endTime <= v.startTime ? "End must be after start." : v.maxScore <= 0 ? "Max score must be positive." : null;
  },
  async create(_c, v, campusId) {
    await prisma.exam.create({ data: { campusId, title: v.title, lessonId: v.lessonId, startTime: v.startTime, endTime: v.endTime, maxScore: v.maxScore } });
  },
  async update(_c, row, v) {
    await prisma.exam.update({ where: { id: row.id }, data: { title: v.title, lessonId: v.lessonId, startTime: v.startTime, endTime: v.endTime, maxScore: v.maxScore } });
  },
  async remove(_c, row) {
    await prisma.exam.delete({ where: { id: row.id } });
  },
};
