 
import { prisma } from "@/lib/db";
import { type Resource } from "@/shared/types";
import { opt } from "@/shared/helpers";
import { classOptions, teacherOptions, subjectOptions } from "@/shared/options";

const timeRe = /^([01]\d|2[0-3]):[0-5]\d$/;
export const lessons: Resource = {
  key: "lessons", label: "Lessons", singular: "Lesson", model: "lesson",
  include: { subject: true, class: true, teacher: { include: { user: true } } },
  sorts: [{ key: "name", label: "Name", orderBy: { name: "asc" } }, { key: "class", label: "Class", orderBy: { class: { name: "asc" } } }],
  search: [["name"], ["subject", "name"], ["class", "name"]],
  campusFrom: "classId",
  columns: [
    { label: "Lesson", cell: (r) => <span className="font-semibold">{r.name}</span> },
    { label: "Subject", cell: (r) => r.subject.name, className: "hidden md:table-cell" },
    { label: "Class", cell: (r) => r.class.name },
    { label: "Teacher", cell: (r) => r.teacher.user.name, className: "hidden md:table-cell" },
    { label: "When", cell: (r) => `${r.day.slice(0, 3)} ${r.startTime}-${r.endTime}`, className: "hidden lg:table-cell" },
  ],
  fields: [
    { name: "name", label: "Lesson name", type: "text", required: true, half: true },
    { name: "day", label: "Day", type: "select", required: true, half: true, options: () => ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY"].map((d) => ({ value: d, label: d[0] + d.slice(1).toLowerCase() })) },
    { name: "startTime", label: "Start", type: "time", required: true, half: true },
    { name: "endTime", label: "End", type: "time", required: true, half: true },
    opt({ name: "subjectId", label: "Subject", type: "select", required: true, half: true }, "subjects", subjectOptions),
    opt({ name: "classId", label: "Class", type: "select", required: true, half: true }, "classes", classOptions),
    opt({ name: "teacherId", label: "Teacher", type: "select", required: true, half: true }, "teachers", teacherOptions),
  ],
  initial: (r) => ({ name: r.name, day: r.day, startTime: r.startTime, endTime: r.endTime, subjectId: r.subjectId, classId: r.classId, teacherId: r.teacherId }),
  async validate(_c, v, campusId, row) {
    if (!timeRe.test(v.startTime) || !timeRe.test(v.endTime)) return "Times must be HH:mm.";
    if (v.startTime >= v.endTime) return "End time must be after start time.";
    const clash = await prisma.lesson.findFirst({
      where: {
        campusId, day: v.day, id: row ? { not: row.id } : undefined,
        startTime: { lt: v.endTime }, endTime: { gt: v.startTime },
        OR: [{ teacherId: v.teacherId }, { classId: v.classId }],
      },
    });
    return clash ? `Time clash with "${clash.name}" (same teacher or class).` : null;
  },
  async create(_c, v, campusId) {
    await prisma.lesson.create({ data: { campusId, name: v.name, day: v.day, startTime: v.startTime, endTime: v.endTime, subjectId: v.subjectId, classId: v.classId, teacherId: v.teacherId } });
  },
  async update(_c, row, v) {
    await prisma.lesson.update({ where: { id: row.id }, data: { name: v.name, day: v.day, startTime: v.startTime, endTime: v.endTime, subjectId: v.subjectId, classId: v.classId, teacherId: v.teacherId } });
  },
  async remove(_c, row) {
    await prisma.lesson.delete({ where: { id: row.id } });
  },
};
